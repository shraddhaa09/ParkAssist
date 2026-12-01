import React, { useState, useEffect } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { parkingApi } from '../../api/parkingApi';
import { getErrorMessage } from '../../api/client';
import type {
  ParkingArea,
  ParkingSlot,
  ParkingFeature,
  ParkingAreaType,
  VehicleCategory,
  SlotStatusHistory,
} from '../../types';
import { Alert } from '../../components/common/Alert';
import { Modal } from '../../components/common/Modal';
import { Badge } from '../../components/common/Badge';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { ParkingMap } from '../../components/map/ParkingMap';
import {
  Plus,
  Zap,
  Warehouse,
  Ban,
  Unlock,
  Sparkles,
  Edit2,
  Trash2,
  History,
  Filter,
  Info,
} from 'lucide-react';
import { tr, trNode } from '../../i18n';

export const AreasAndSlotsTab: React.FC = () => {
  const { t } = useLanguage();
  const [areas, setAreas] = useState<ParkingArea[]>([]);
  const [slots, setSlots] = useState<ParkingSlot[]>([]);
  const [features, setFeatures] = useState<ParkingFeature[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Filters
  const [selectedAreaFilter, setSelectedAreaFilter] = useState<string>('ALL');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('ALL');

  // Modal states
  const [isAreaModalOpen, setIsAreaModalOpen] = useState(false);
  const [isEditAreaModalOpen, setIsEditAreaModalOpen] = useState(false);
  const [isSlotModalOpen, setIsSlotModalOpen] = useState(false);
  const [isBatchSlotModalOpen, setIsBatchSlotModalOpen] = useState(false);
  const [isBlockModalOpen, setIsBlockModalOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);

  // Selected item states
  const [editingArea, setEditingArea] = useState<ParkingArea | null>(null);
  const [blockingSlot, setBlockingSlot] = useState<ParkingSlot | null>(null);
  const [blockReason, setBlockReason] = useState<string>('Under maintenance');
  const [historySlot, setHistorySlot] = useState<ParkingSlot | null>(null);
  const [slotHistories, setSlotHistories] = useState<SlotStatusHistory[]>([]);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(false);

  // New Area Form State
  const [newArea, setNewArea] = useState<{
    name: string;
    areaType: ParkingAreaType;
    maxCapacity: number;
    supportsEv: boolean;
    supportedCategories: VehicleCategory[];
    featureIds: string[];
  }>({
    name: '',
    areaType: 'SLOT_BASED',
    maxCapacity: 20,
    supportsEv: false,
    supportedCategories: ['FOUR_WHEELER'],
    featureIds: [],
  });

  // Edit Area Form State
  const [editAreaData, setEditAreaData] = useState<{
    name: string;
    maxCapacity: number;
    supportsEv: boolean;
    supportedCategories: VehicleCategory[];
    featureIds: string[];
  }>({
    name: '',
    maxCapacity: 20,
    supportsEv: false,
    supportedCategories: ['FOUR_WHEELER'],
    featureIds: [],
  });

  // New Slot Form State
  const [newSlot, setNewSlot] = useState<{
    areaId: string;
    slotNumber: string;
    supportsEv: boolean;
    supportedCategories: VehicleCategory[];
    featureIds: string[];
  }>({
    areaId: '',
    slotNumber: '',
    supportsEv: false,
    supportedCategories: ['FOUR_WHEELER'],
    featureIds: [],
  });

  // Batch Slot Form State
  const [batchSlot, setBatchSlot] = useState<{
    areaId: string;
    prefix: string;
    count: number;
    startNumber: number;
    supportsEv: boolean;
    supportedCategories: VehicleCategory[];
    featureIds: string[];
  }>({
    areaId: '',
    prefix: 'S-',
    count: 10,
    startNumber: 1,
    supportsEv: false,
    supportedCategories: ['FOUR_WHEELER'],
    featureIds: [],
  });

  const fetchData = async () => {
    try {
      const [areasData, slotsData, featuresData] = await Promise.all([
        parkingApi.listAreas(),
        parkingApi.listSlots(),
        parkingApi.listFeatures(),
      ]);
      setAreas(areasData);
      setSlots(slotsData);
      setFeatures(featuresData);
      if (areasData.length > 0) {
        if (!newSlot.areaId) setNewSlot((prev) => ({ ...prev, areaId: areasData[0].id }));
        if (!batchSlot.areaId) setBatchSlot((prev) => ({ ...prev, areaId: areasData[0].id }));
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // 1. Create Area
  const handleCreateArea = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    try {
      await parkingApi.createArea({
        name: newArea.name.trim(),
        areaType: newArea.areaType,
        maxCapacity: newArea.areaType === 'CAPACITY_BASED' ? newArea.maxCapacity : undefined,
        supportsEv: newArea.supportsEv,
        supportedCategories: newArea.supportedCategories,
        featureIds: newArea.featureIds,
      });
      setIsAreaModalOpen(false);
      setSuccess(tr('Parking area "{0}" created successfully!', { 0: newArea.name }));
      setNewArea({
        name: '',
        areaType: 'SLOT_BASED',
        maxCapacity: 20,
        supportsEv: false,
        supportedCategories: ['FOUR_WHEELER'],
        featureIds: [],
      });
      await fetchData();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  // 2. Open Edit Area
  const handleOpenEditArea = (area: ParkingArea) => {
    setEditingArea(area);
    setEditAreaData({
      name: area.name,
      maxCapacity: area.maxCapacity || 20,
      supportsEv: area.supportsEv,
      supportedCategories: ['FOUR_WHEELER'], // Default or existing
      featureIds: features.filter((f) => area.features?.includes(f.featureName)).map((f) => f.id),
    });
    setIsEditAreaModalOpen(true);
  };

  // 3. Update Area
  const handleUpdateArea = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingArea) return;
    setError(null);
    setSuccess(null);

    try {
      await parkingApi.updateArea(editingArea.id, {
        name: editAreaData.name.trim(),
        areaType: editingArea.areaType, // Type is immutable
        maxCapacity: editingArea.areaType === 'CAPACITY_BASED' ? editAreaData.maxCapacity : undefined,
        supportsEv: editAreaData.supportsEv,
        supportedCategories: editAreaData.supportedCategories,
        featureIds: editAreaData.featureIds,
      });
      setIsEditAreaModalOpen(false);
      setSuccess(tr('Parking area "{0}" updated successfully!', { 0: editAreaData.name }));
      await fetchData();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  // 4. Toggle Area Active / Deactivated
  const handleToggleAreaStatus = async (area: ParkingArea) => {
    setError(null);
    setSuccess(null);
    try {
      if (area.status === 'BLOCKED') {
        await parkingApi.activateArea(area.id);
        setSuccess(tr('Area "{0}" activated successfully.', { 0: area.name }));
      } else {
        await parkingApi.deactivateArea(area.id);
        setSuccess(tr('Area "{0}" deactivated (set to BLOCKED).', { 0: area.name }));
      }
      await fetchData();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  // 5. Delete Area
  const handleDeleteArea = async (area: ParkingArea) => {
    if (!window.confirm(tr('Are you sure you want to delete parking area "{0}"? This action cannot be undone.', { 0: area.name }))) {
      return;
    }
    setError(null);
    setSuccess(null);

    try {
      await parkingApi.deleteArea(area.id);
      setSuccess(tr('Parking area "{0}" deleted successfully.', { 0: area.name }));
      await fetchData();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  // 6. Create Slot
  const handleCreateSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    try {
      await parkingApi.createSlot({
        areaId: newSlot.areaId,
        slotNumber: newSlot.slotNumber.trim(),
        supportsEv: newSlot.supportsEv,
        supportedCategories: newSlot.supportedCategories,
        featureIds: newSlot.featureIds,
      });
      setIsSlotModalOpen(false);
      setSuccess(tr('Slot "{0}" created successfully!', { 0: newSlot.slotNumber }));
      setNewSlot((prev) => ({ ...prev, slotNumber: '' }));
      await fetchData();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  // 7. Batch Create Slots
  const handleBatchCreateSlots = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    try {
      const res = await parkingApi.generateSlots({
        areaId: batchSlot.areaId,
        prefix: batchSlot.prefix.trim(),
        count: batchSlot.count,
        startNumber: batchSlot.startNumber,
        supportsEv: batchSlot.supportsEv,
        supportedCategories: batchSlot.supportedCategories,
        featureIds: batchSlot.featureIds,
      });
      setIsBatchSlotModalOpen(false);
      setSuccess(tr('Successfully generated {0} slots automatically!', { 0: res.createdCount }));
      await fetchData();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  // 8. Open Block Slot Modal
  const handleOpenBlockModal = (slot: ParkingSlot) => {
    setBlockingSlot(slot);
    setBlockReason(tr('Under maintenance'));
    setIsBlockModalOpen(true);
  };

  // 9. Confirm Block Slot
  const handleConfirmBlockSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockingSlot) return;
    setError(null);
    setSuccess(null);

    try {
      await parkingApi.updateSlotStatus(blockingSlot.id, 'BLOCKED', blockReason.trim());
      setIsBlockModalOpen(false);
      setSuccess(tr('Slot {0} blocked: "{1}"', { 0: blockingSlot.slotNumber, 1: blockReason }));
      await fetchData();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  // 10. Reopen Slot
  const handleReopenSlot = async (slot: ParkingSlot) => {
    setError(null);
    setSuccess(null);

    try {
      await parkingApi.updateSlotStatus(slot.id, 'AVAILABLE');
      setSuccess(tr('Slot {0} reopened and is now AVAILABLE.', { 0: slot.slotNumber }));
      await fetchData();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  // 11. View Slot History
  const handleOpenSlotHistory = async (slot: ParkingSlot) => {
    setHistorySlot(slot);
    setIsHistoryModalOpen(true);
    setLoadingHistory(true);
    try {
      const history = await parkingApi.getSlotHistory(slot.id);
      setSlotHistories(history);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoadingHistory(false);
    }
  };

  if (loading) return <LoadingSpinner />;

  const slotBasedAreas = areas.filter((a) => a.areaType === 'SLOT_BASED');

  const filteredSlots = slots.filter((slot) => {
    const matchesArea = selectedAreaFilter === 'ALL' || slot.areaId === selectedAreaFilter;
    const matchesStatus = selectedStatusFilter === 'ALL' || slot.status === selectedStatusFilter;
    return matchesArea && matchesStatus;
  });

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Warehouse className="w-5 h-5 text-brand-600" />
            {t('parkingAreas')} & {t('slotsAndCapacity')}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {tr('Manage smart parking zones, automated slot generation, capacity thresholds and slot lifecycle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => setIsAreaModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-bold shadow-md hover:bg-brand-700 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {tr('Add Parking Area')}
          </button>

          {slotBasedAreas.length > 0 && (
            <>
              <button
                onClick={() => setIsSlotModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold shadow-md hover:bg-slate-800 transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {tr('Add Single Slot')}
              </button>
              <button
                onClick={() => setIsBatchSlotModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-50 text-purple-800 border border-purple-200 text-xs font-bold hover:bg-purple-100 transition-all cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-purple-600" />
                {tr('Auto Slot Generator')}
              </button>
            </>
          )}
        </div>
      </div>

      {error && <Alert type="error" message={error} onClose={() => setError(null)} />}
      {success && <Alert type="success" message={success} onClose={() => setSuccess(null)} />}

      {/* 1. SMART PARKING AREAS INVENTORY & UTILIZATION */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Warehouse className="w-4 h-4 text-brand-600" />
              {tr('Parking Areas & Capacity Utilization')}
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              {tr('Live capacity breakdown, occupancy tier, and area management controls')}
            </p>
          </div>
          <span className="text-xs font-semibold bg-slate-200 text-slate-700 px-2.5 py-1 rounded-full">
            {trNode('{0} Total Areas', { 0: areas.length })}</span>
        </div>

        {areas.length === 0 ? (
          <div className="text-center py-12 text-slate-400">
            <Warehouse className="w-10 h-10 mx-auto text-slate-300 mb-2" />
            <p className="font-semibold text-sm text-slate-600">{tr('No parking areas created yet.')}</p>
            <p className="text-xs text-slate-400 mt-1">{tr('Click "Add Parking Area" above to create your first parking zone.')}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 p-5">
            {areas.map((area) => {
              const total = area.totalSpaces ?? (area.areaType === 'CAPACITY_BASED' ? (area.maxCapacity || 0) : slots.filter((s) => s.areaId === area.id).length);
              const occupied = area.occupiedSpaces ?? area.currentOccupancy;
              const held = area.heldSpaces ?? slots.filter((s) => s.areaId === area.id && s.status === 'HELD').length;
              const available = area.availableSpaces ?? (area.status === 'BLOCKED' ? 0 : Math.max(0, total - occupied - held));
              const blocked = area.blockedSpaces ?? (area.status === 'BLOCKED' ? total : slots.filter((s) => s.areaId === area.id && s.status === 'BLOCKED').length);
              const utilPct = total > 0 ? Math.round((occupied / total) * 1000) / 10 : 0;

              const isHigh = utilPct >= 80;
              const isMed = utilPct >= 40 && utilPct < 80;
              const occupancyBadge = isHigh
                ? 'bg-red-100 text-red-800 border-red-200'
                : isMed
                ? 'bg-amber-100 text-amber-800 border-amber-200'
                : 'bg-emerald-100 text-emerald-800 border-emerald-200';
              const progressColor = isHigh ? 'bg-red-500' : isMed ? 'bg-amber-500' : 'bg-emerald-500';

              return (
                <div
                  key={area.id}
                  className={`rounded-2xl border p-4.5 flex flex-col justify-between transition-all ${
                    area.status === 'BLOCKED'
                      ? 'bg-slate-50 border-slate-300 opacity-90'
                      : 'bg-white border-slate-200 shadow-xs hover:border-slate-300'
                  }`}
                >
                  <div>
                    {/* Header: Area Name & Status */}
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div>
                        <h5 className="text-sm font-bold text-slate-900">{area.name}</h5>
                        <div className="flex items-center gap-1.5 mt-1">
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                            {area.areaType === 'SLOT_BASED' ? tr('Slot-Based') : tr('Capacity-Based')}
                          </span>
                          {area.supportsEv && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <Zap className="w-3 h-3 fill-emerald-500" />{' '}{tr('EV Ready')}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1">
                        {area.status === 'BLOCKED' ? (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-red-100 text-red-700 border border-red-200">
                            {tr('DEACTIVATED')}
                          </span>
                        ) : (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-700 border border-emerald-200">
                            {tr('ACTIVE')}
                          </span>
                        )}
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${occupancyBadge}`}>
                          {isHigh ? tr('High Occupancy') : isMed ? tr('Med Occupancy') : tr('Low Occupancy')}
                        </span>
                      </div>
                    </div>

                    {/* Utilization Bar */}
                    <div className="space-y-1 mb-4">
                      <div className="flex justify-between text-xs font-bold">
                        <span className="text-slate-600">{tr('Utilization')}</span>
                        <span className="text-slate-900 font-mono">{utilPct}%</span>
                      </div>
                      <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                        <div className={`h-full rounded-full transition-all duration-300 ${progressColor}`} style={{ width: `${Math.min(100, utilPct)}%` }} />
                      </div>
                    </div>

                    {/* 5-Metric Grid */}
                    <div className="grid grid-cols-5 gap-1.5 py-2.5 px-2 bg-slate-50/80 rounded-xl border border-slate-100 mb-3 text-center">
                      <div>
                        <div className="text-[10px] font-bold text-slate-500 uppercase">{tr('Total')}</div>
                        <div className="text-sm font-black text-slate-900">{total}</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold text-emerald-600 uppercase">{tr('Avail')}</div>
                        <div className="text-sm font-black text-emerald-600">{available}</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold text-amber-600 uppercase">{tr('Held')}</div>
                        <div className="text-sm font-black text-amber-600">{held}</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold text-red-600 uppercase">{tr('Occ')}</div>
                        <div className="text-sm font-black text-red-600">{occupied}</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold text-slate-600 uppercase">{tr('Block')}</div>
                        <div className="text-sm font-black text-slate-700">{blocked}</div>
                      </div>
                    </div>

                    {/* Features Tags */}
                    {area.features && area.features.length > 0 && (
                      <div className="flex flex-wrap gap-1 mb-3">
                        {area.features.map((f, i) => (
                          <span key={i} className="px-1.5 py-0.5 bg-purple-50 text-purple-700 rounded-sm text-[10px] font-medium border border-purple-100">
                            {f}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Area Action Buttons */}
                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 mt-2">
                    <button
                      onClick={() => handleOpenEditArea(area)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold transition-colors cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      {tr('Edit')}
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => handleToggleAreaStatus(area)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                          area.status === 'BLOCKED'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                            : 'bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100'
                        }`}
                      >
                        {area.status === 'BLOCKED' ? (
                          <>
                            <Unlock className="w-3.5 h-3.5" />{' '}{tr('Activate')}
                          </>
                        ) : (
                          <>
                            <Ban className="w-3.5 h-3.5" />{' '}{tr('Deactivate')}
                          </>
                        )}
                      </button>

                      <button
                        onClick={() => handleDeleteArea(area)}
                        title={tr('Delete parking area (only allowed if no active sessions exist)')}
                        className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 border border-red-200 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Visual Interactive Map */}
      <ParkingMap
        areas={areas}
        slots={slots}
        interactive={true}
        onSelectSlot={(slot) => {
          if (slot.status === 'AVAILABLE') handleOpenBlockModal(slot);
          else if (slot.status === 'BLOCKED') handleReopenSlot(slot);
        }}
      />

      {/* 2. CONFIGURABLE SLOTS INVENTORY WITH STATUS & HISTORY */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900">{tr('Configured Slots Inventory')}</h4>
            <p className="text-xs text-slate-500 mt-0.5">
              {tr('Filter by zone or status, manage lockouts with reasons, and inspect complete status change histories')}
            </p>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={selectedAreaFilter}
                onChange={(e) => setSelectedAreaFilter(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-xl text-xs font-semibold bg-white text-slate-700"
              >
                <option value="ALL">{tr('All Areas')}</option>
                {slotBasedAreas.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </div>

            <select
              value={selectedStatusFilter}
              onChange={(e) => setSelectedStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 rounded-xl text-xs font-semibold bg-white text-slate-700"
            >
              <option value="ALL">{tr('All Statuses')}</option>
              <option value="AVAILABLE">{tr('Available')}</option>
              <option value="HELD">{tr('Held')}</option>
              <option value="OCCUPIED">{tr('Occupied')}</option>
              <option value="BLOCKED">{tr('Blocked')}</option>
            </select>

            <span className="text-xs font-semibold bg-slate-200 text-slate-700 px-2.5 py-1 rounded-full">
              {trNode('{0} Slots', { 0: filteredSlots.length })}</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-gradient-to-r from-brand-50 via-indigo-50/70 to-sky-50/60 text-indigo-900/80 uppercase font-bold tracking-wider border-b border-indigo-100">
              <tr>
                <th className="px-4 py-3">{tr('Slot Number')}</th>
                <th className="px-4 py-3">{tr('Area')}</th>
                <th className="px-4 py-3">{tr('Status')}</th>
                <th className="px-4 py-3">{tr('EV Support')}</th>
                <th className="px-4 py-3">{tr('Features')}</th>
                <th className="px-4 py-3 text-right">{tr('Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSlots.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-8 text-slate-400">
                    {tr('No matching parking slots found.')}
                  </td>
                </tr>
              ) : (
                filteredSlots.map((slot) => {
                  const area = areas.find((a) => a.id === slot.areaId);
                  return (
                    <tr key={slot.id} className="transition-colors hover:bg-brand-50/50">
                      <td className="px-4 py-3 font-bold text-slate-900 font-mono">
                        {slot.slotNumber}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-700">
                        {area?.name || tr('Area')}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <Badge status={slot.status} size="sm" />
                          {slot.status === 'BLOCKED' && slot.blockedReason && (
                            <span
                              className="text-[10px] text-red-600 bg-red-50 border border-red-200 px-1.5 py-0.5 rounded font-medium max-w-[180px] truncate"
                              title={slot.blockedReason}
                            >
                              {slot.blockedReason}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {slot.supportsEv ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                            <Zap className="w-3.5 h-3.5 fill-emerald-500" />{' '}{tr('Yes')}
                          </span>
                        ) : (
                          <span className="text-slate-400">{tr('No')}</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {slot.features && slot.features.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {slot.features.map((f, i) => (
                              <span
                                key={i}
                                className="px-1.5 py-0.5 bg-slate-100 rounded-sm text-[11px] font-medium text-slate-700 border border-slate-200"
                              >
                                {f}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {slot.status === 'AVAILABLE' && (
                            <button
                              onClick={() => handleOpenBlockModal(slot)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 font-medium text-xs transition-colors cursor-pointer"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              {tr('Block')}
                            </button>
                          )}
                          {slot.status === 'BLOCKED' && (
                            <button
                              onClick={() => handleReopenSlot(slot)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 font-medium text-xs transition-colors cursor-pointer"
                            >
                              <Unlock className="w-3.5 h-3.5" />
                              {tr('Reopen')}
                            </button>
                          )}
                          {(slot.status === 'OCCUPIED' || slot.status === 'HELD') && (
                            <span className="text-slate-400 text-xs italic px-1">{tr('In use')}</span>
                          )}

                          {/* History inspection button */}
                          <button
                            onClick={() => handleOpenSlotHistory(slot)}
                            title={tr('Inspect status change timeline')}
                            className="p-1 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 transition-colors cursor-pointer"
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* CREATE AREA MODAL */}
      <Modal
        isOpen={isAreaModalOpen}
        onClose={() => setIsAreaModalOpen(false)}
        title={tr('Create New Parking Area')}
        maxWidth="lg"
      >
        <form onSubmit={handleCreateArea} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              {tr('Area Name')}
            </label>
            <input
              type="text"
              required
              value={newArea.name}
              onChange={(e) => setNewArea({ ...newArea, name: e.target.value })}
              placeholder={tr('e.g. Basement 1, Level 2, Open Two-Wheeler Lot')}
              className="block w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              {tr('Area Type')}
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setNewArea({ ...newArea, areaType: 'SLOT_BASED' })}
                className={`p-3 rounded-xl border text-left flex flex-col justify-between cursor-pointer ${
                  newArea.areaType === 'SLOT_BASED'
                    ? 'border-brand-600 bg-brand-50/50 text-brand-900 ring-2 ring-brand-500/20'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <div className="font-bold text-xs">{tr('Slot-Based')}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {tr('Discrete individual numbered spots with precise assignment')}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setNewArea({ ...newArea, areaType: 'CAPACITY_BASED' })}
                className={`p-3 rounded-xl border text-left flex flex-col justify-between cursor-pointer ${
                  newArea.areaType === 'CAPACITY_BASED'
                    ? 'border-brand-600 bg-brand-50/50 text-brand-900 ring-2 ring-brand-500/20'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <div className="font-bold text-xs">{tr('Capacity-Based')}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {tr('Open lot with maximum capacity counter (no individual slots)')}
                </div>
              </button>
            </div>
          </div>

          {newArea.areaType === 'CAPACITY_BASED' && (
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                {tr('Maximum Capacity')}
              </label>
              <input
                type="number"
                min="1"
                required
                value={newArea.maxCapacity}
                onChange={(e) => setNewArea({ ...newArea, maxCapacity: parseInt(e.target.value) || 1 })}
                className="block w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white"
              />
            </div>
          )}

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="areaEv"
              checked={newArea.supportsEv}
              onChange={(e) => setNewArea({ ...newArea, supportsEv: e.target.checked })}
              className="w-4 h-4 text-brand-600 rounded-sm"
            />
            <label htmlFor="areaEv" className="text-sm font-semibold text-slate-800 flex items-center gap-1">
              <Zap className="w-4 h-4 text-emerald-600" />
              {tr('Supports EV Charging')}
            </label>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              {tr('Supported Vehicle Categories')}
            </label>
            <div className="flex gap-2">
              {(['TWO_WHEELER', 'FOUR_WHEELER', 'COMMERCIAL'] as VehicleCategory[]).map((cat) => {
                const isSelected = newArea.supportedCategories.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      const updated = isSelected
                        ? newArea.supportedCategories.filter((c) => c !== cat)
                        : [...newArea.supportedCategories, cat];
                      setNewArea({ ...newArea, supportedCategories: updated });
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-brand-600 text-white border-brand-700'
                        : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {cat.replace('_', ' ')}
                  </button>
                );
              })}
            </div>
          </div>

          {features.length > 0 && (
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                {tr('Area Features')}
              </label>
              <div className="flex flex-wrap gap-2">
                {features.map((f) => {
                  const isSelected = newArea.featureIds.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        const updated = isSelected
                          ? newArea.featureIds.filter((id) => id !== f.id)
                          : [...newArea.featureIds, f.id];
                        setNewArea({ ...newArea, featureIds: updated });
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-purple-600 text-white border-purple-700'
                          : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {f.featureName}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setIsAreaModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              {tr('Cancel')}
            </button>
            <button
              type="submit"
              disabled={!newArea.name.trim() || newArea.supportedCategories.length === 0}
              className="px-5 py-2 rounded-xl bg-brand-600 text-white text-xs font-bold hover:bg-brand-700 shadow-md disabled:opacity-50"
            >
              {tr('Save Area')}
            </button>
          </div>
        </form>
      </Modal>

      {/* EDIT AREA MODAL (AREA TYPE IMMUTABLE) */}
      <Modal
        isOpen={isEditAreaModalOpen}
        onClose={() => setIsEditAreaModalOpen(false)}
        title={tr('Edit Parking Area: {0}', { 0: editingArea?.name || '' })}
        maxWidth="lg"
      >
        <form onSubmit={handleUpdateArea} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              {tr('Area Name')}
            </label>
            <input
              type="text"
              required
              value={editAreaData.name}
              onChange={(e) => setEditAreaData({ ...editAreaData, name: e.target.value })}
              className="block w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              {tr('Area Type (Immutable)')}
            </label>
            <div className="p-3 bg-slate-100 rounded-xl border border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">
                {editingArea?.areaType === 'SLOT_BASED' ? tr('Slot-Based') : tr('Capacity-Based')}
              </span>
              <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                <Info className="w-3.5 h-3.5" />{' '}{tr('Type cannot be changed after creation')}
              </span>
            </div>
          </div>

          {editingArea?.areaType === 'CAPACITY_BASED' && (
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                {tr('Maximum Capacity')}
              </label>
              <input
                type="number"
                min={editingArea?.currentOccupancy || 1}
                required
                value={editAreaData.maxCapacity}
                onChange={(e) => setEditAreaData({ ...editAreaData, maxCapacity: parseInt(e.target.value) || 1 })}
                className="block w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white"
              />
              <span className="text-[11px] text-slate-500 mt-1 block">{trNode('Cannot be set lower than current occupancy ({0})', { 0: editingArea?.currentOccupancy || 0 })}</span>
            </div>
          )}

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="editAreaEv"
              checked={editAreaData.supportsEv}
              onChange={(e) => setEditAreaData({ ...editAreaData, supportsEv: e.target.checked })}
              className="w-4 h-4 text-brand-600 rounded-sm"
            />
            <label htmlFor="editAreaEv" className="text-sm font-semibold text-slate-800 flex items-center gap-1">
              <Zap className="w-4 h-4 text-emerald-600" />
              {tr('Supports EV Charging')}
            </label>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              {tr('Supported Vehicle Categories')}
            </label>
            <div className="flex gap-2">
              {(['TWO_WHEELER', 'FOUR_WHEELER', 'COMMERCIAL'] as VehicleCategory[]).map((cat) => {
                const isSelected = editAreaData.supportedCategories.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      const updated = isSelected
                        ? editAreaData.supportedCategories.filter((c) => c !== cat)
                        : [...editAreaData.supportedCategories, cat];
                      setEditAreaData({ ...editAreaData, supportedCategories: updated });
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-brand-600 text-white border-brand-700'
                        : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {cat.replace('_', ' ')}
                  </button>
                );
              })}
            </div>
          </div>

          {features.length > 0 && (
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                {tr('Area Features')}
              </label>
              <div className="flex flex-wrap gap-2">
                {features.map((f) => {
                  const isSelected = editAreaData.featureIds.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        const updated = isSelected
                          ? editAreaData.featureIds.filter((id) => id !== f.id)
                          : [...editAreaData.featureIds, f.id];
                        setEditAreaData({ ...editAreaData, featureIds: updated });
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-purple-600 text-white border-purple-700'
                          : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {f.featureName}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setIsEditAreaModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              {tr('Cancel')}
            </button>
            <button
              type="submit"
              disabled={!editAreaData.name.trim() || editAreaData.supportedCategories.length === 0}
              className="px-5 py-2 rounded-xl bg-brand-600 text-white text-xs font-bold hover:bg-brand-700 shadow-md disabled:opacity-50"
            >
              {tr('Update Area')}
            </button>
          </div>
        </form>
      </Modal>

      {/* CREATE SINGLE SLOT MODAL */}
      <Modal
        isOpen={isSlotModalOpen}
        onClose={() => setIsSlotModalOpen(false)}
        title={tr('Create Single Parking Slot')}
      >
        <form onSubmit={handleCreateSlot} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              {tr('Parking Area')}
            </label>
            <select
              value={newSlot.areaId}
              onChange={(e) => setNewSlot({ ...newSlot, areaId: e.target.value })}
              className="block w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white font-medium"
            >
              {slotBasedAreas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              {tr('Slot Number / Identifier')}
            </label>
            <input
              type="text"
              required
              value={newSlot.slotNumber}
              onChange={(e) => setNewSlot({ ...newSlot, slotNumber: e.target.value })}
              placeholder="e.g. S-01, A-102"
              className="block w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono font-bold focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white"
            />
          </div>

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="slotEv"
              checked={newSlot.supportsEv}
              onChange={(e) => setNewSlot({ ...newSlot, supportsEv: e.target.checked })}
              className="w-4 h-4 text-brand-600 rounded-sm"
            />
            <label htmlFor="slotEv" className="text-sm font-semibold text-slate-800 flex items-center gap-1">
              <Zap className="w-4 h-4 text-emerald-600" />
              {tr('Slot Supports EV Charging')}
            </label>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              {tr('Supported Vehicle Categories')}
            </label>
            <div className="flex gap-2">
              {(['TWO_WHEELER', 'FOUR_WHEELER', 'COMMERCIAL'] as VehicleCategory[]).map((cat) => {
                const isSelected = newSlot.supportedCategories.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      const updated = isSelected
                        ? newSlot.supportedCategories.filter((c) => c !== cat)
                        : [...newSlot.supportedCategories, cat];
                      setNewSlot({ ...newSlot, supportedCategories: updated });
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-brand-600 text-white border-brand-700'
                        : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {cat.replace('_', ' ')}
                  </button>
                );
              })}
            </div>
          </div>

          {features.length > 0 && (
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                {tr('Slot Features')}
              </label>
              <div className="flex flex-wrap gap-2">
                {features.map((f) => {
                  const isSelected = newSlot.featureIds.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        const updated = isSelected
                          ? newSlot.featureIds.filter((id) => id !== f.id)
                          : [...newSlot.featureIds, f.id];
                        setNewSlot({ ...newSlot, featureIds: updated });
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-purple-600 text-white border-purple-700'
                          : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {f.featureName}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setIsSlotModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              {tr('Cancel')}
            </button>
            <button
              type="submit"
              disabled={!newSlot.slotNumber.trim() || newSlot.supportedCategories.length === 0}
              className="px-5 py-2 rounded-xl bg-brand-600 text-white text-xs font-bold hover:bg-brand-700 shadow-md disabled:opacity-50"
            >
              {tr('Save Slot')}
            </button>
          </div>
        </form>
      </Modal>

      {/* AUTOMATED BATCH SLOT GENERATOR MODAL */}
      <Modal
        isOpen={isBatchSlotModalOpen}
        onClose={() => setIsBatchSlotModalOpen(false)}
        title={tr('Automatic Batch Slot Generator')}
      >
        <form onSubmit={handleBatchCreateSlots} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              {tr('Target Parking Area')}
            </label>
            <select
              value={batchSlot.areaId}
              onChange={(e) => setBatchSlot({ ...batchSlot, areaId: e.target.value })}
              className="block w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white font-medium"
            >
              {slotBasedAreas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                {tr('Prefix')}
              </label>
              <input
                type="text"
                required
                value={batchSlot.prefix}
                onChange={(e) => setBatchSlot({ ...batchSlot, prefix: e.target.value })}
                placeholder="e.g. A, S-, B"
                className="block w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                {tr('Start Number')}
              </label>
              <input
                type="number"
                min="1"
                required
                value={batchSlot.startNumber}
                onChange={(e) => setBatchSlot({ ...batchSlot, startNumber: parseInt(e.target.value) || 1 })}
                className="block w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                {tr('Total Count')}
              </label>
              <input
                type="number"
                min="1"
                max="200"
                required
                value={batchSlot.count}
                onChange={(e) => setBatchSlot({ ...batchSlot, count: parseInt(e.target.value) || 10 })}
                className="block w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="batchEv"
              checked={batchSlot.supportsEv}
              onChange={(e) => setBatchSlot({ ...batchSlot, supportsEv: e.target.checked })}
              className="w-4 h-4 text-brand-600 rounded-sm"
            />
            <label htmlFor="batchEv" className="text-sm font-semibold text-slate-800 flex items-center gap-1">
              <Zap className="w-4 h-4 text-emerald-600" />
              {tr('Enable EV Charging on all generated slots')}
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setIsBatchSlotModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              {tr('Cancel')}
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-purple-600 text-white text-xs font-bold hover:bg-purple-700 shadow-md"
            >{trNode('Generate {0} Slots', { 0: batchSlot.count })}</button>
          </div>
        </form>
      </Modal>

      {/* BLOCK SLOT WITH REASON MODAL */}
      <Modal
        isOpen={isBlockModalOpen}
        onClose={() => setIsBlockModalOpen(false)}
        title={tr('Block Parking Slot: {0}', { 0: blockingSlot?.slotNumber || '' })}
      >
        <form onSubmit={handleConfirmBlockSlot} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              {tr('Reason for Blocking Slot')}
            </label>
            <input
              type="text"
              required
              value={blockReason}
              onChange={(e) => setBlockReason(e.target.value)}
              placeholder={tr('e.g. EV charger broken, Floor cleaning, Reserved for VIP')}
              className="block w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-500 bg-white"
            />
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">{tr('Quick Suggestions:')}</span>
            <div className="flex flex-wrap gap-1.5">
              {[
                tr('Under maintenance'),
                tr('EV charger undergoing repair'),
                tr('Reserved for VIP / Events'),
                tr('Area surface cleaning'),
                tr('Sensor calibration'),
              ].map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => setBlockReason(suggestion)}
                  className="px-2 py-1 text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg border border-slate-200 cursor-pointer"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setIsBlockModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              {tr('Cancel')}
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 shadow-md"
            >
              {tr('Confirm Block')}
            </button>
          </div>
        </form>
      </Modal>

      {/* SLOT STATUS HISTORY MODAL */}
      <Modal
        isOpen={isHistoryModalOpen}
        onClose={() => setIsHistoryModalOpen(false)}
        title={tr('Slot Status Change History: {0}', { 0: historySlot?.slotNumber || '' })}
        maxWidth="lg"
      >
        <div className="space-y-4">
          {loadingHistory ? (
            <div className="py-8"><LoadingSpinner /></div>
          ) : slotHistories.length === 0 ? (
            <p className="text-center py-6 text-sm text-slate-400">{tr('No status change history recorded yet.')}</p>
          ) : (
            <div className="overflow-x-auto max-h-[350px] overflow-y-auto">
              <table className="w-full text-left text-xs text-slate-600">
                <thead className="bg-gradient-to-r from-brand-50 via-indigo-50/70 to-sky-50/60 text-indigo-900/80 uppercase font-bold sticky top-0 border-b border-indigo-100">
                  <tr>
                    <th className="px-3 py-2.5">{tr('Date & Time')}</th>
                    <th className="px-3 py-2.5">{tr('Transition')}</th>
                    <th className="px-3 py-2.5">{tr('Changed By')}</th>
                    <th className="px-3 py-2.5">{tr('Reason / Note')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {slotHistories.map((h) => (
                    <tr key={h.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5 font-mono text-slate-500 whitespace-nowrap">
                        {new Date(h.changedAt).toLocaleString()}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="inline-flex items-center gap-1 font-bold">
                          <span className="text-slate-500">{h.previousStatus || tr('INIT')}</span>
                          <span>→</span>
                          <span className={h.newStatus === 'BLOCKED' ? 'text-red-600' : h.newStatus === 'AVAILABLE' ? 'text-emerald-600' : 'text-slate-800'}>
                            {h.newStatus}
                          </span>
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-medium text-slate-800">
                        {h.changedByUsername}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">
                        {h.reason || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex justify-end pt-3 border-t border-slate-200">
            <button
              onClick={() => setIsHistoryModalOpen(false)}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
            >
              {tr('Close')}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
