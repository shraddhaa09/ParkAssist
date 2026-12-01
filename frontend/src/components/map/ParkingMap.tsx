import React, { useState } from 'react';
import type { ParkingArea, ParkingSlot } from '../../types';
import { SlotItem } from './SlotItem';
import { useLanguage } from '../../context/LanguageContext';
import { Layers, Warehouse, Zap, CheckCircle2 } from 'lucide-react';
import { tr, trNode } from '../../i18n';

interface ParkingMapProps {
  areas: ParkingArea[];
  slots: ParkingSlot[];
  recommendedSlotId?: string | null;
  recommendedAreaId?: string | null;
  selectedSlotId?: string | null;
  selectedAreaId?: string | null;
  onSelectSlot?: (slot: ParkingSlot, area: ParkingArea) => void;
  onSelectArea?: (area: ParkingArea) => void;
  interactive?: boolean;
}

export const ParkingMap: React.FC<ParkingMapProps> = ({
  areas,
  slots,
  recommendedSlotId,
  recommendedAreaId,
  selectedSlotId,
  selectedAreaId,
  onSelectSlot,
  onSelectArea,
  interactive = true,
}) => {
  const { t } = useLanguage();
  const [activeAreaId, setActiveAreaId] = useState<string>('ALL');

  const filteredAreas =
    activeAreaId === 'ALL'
      ? areas
      : areas.filter((a) => a.id === activeAreaId);

  // Group slots by areaId
  const slotsByArea = slots.reduce<Record<string, ParkingSlot[]>>((acc, slot) => {
    if (!acc[slot.areaId]) acc[slot.areaId] = [];
    acc[slot.areaId].push(slot);
    return acc;
  }, {});

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
      {/* Map Header & Controls */}
      <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Layers className="w-5 h-5 text-brand-600" />
              {t('mapTitle')}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">{t('mapSubtitle')}</p>
          </div>

          {/* Area Selector Filter Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            <button
              onClick={() => setActiveAreaId('ALL')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors ${
                activeAreaId === 'ALL'
                  ? 'bg-brand-600 text-white shadow-xs'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >{trNode('All Areas ({0})', { 0: areas.length })}</button>
            {areas.map((area) => (
              <button
                key={area.id}
                onClick={() => setActiveAreaId(area.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors flex items-center gap-1.5 ${
                  activeAreaId === area.id
                    ? 'bg-brand-600 text-white shadow-xs'
                    : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <span>{area.name}</span>
                <span className="text-[10px] opacity-80">
                  ({area.areaType === 'CAPACITY_BASED' ? tr('Capacity') : tr('Slots')})
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-3 sm:gap-5 mt-4 pt-3 border-t border-slate-200 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-emerald-500 inline-block border border-emerald-600"></span>
            <span className="text-slate-600 font-medium">{t('legendAvailable')}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-blue-500 inline-block border border-blue-600"></span>
            <span className="text-slate-600 font-medium">{trNode('{0} / Selected', { 0: t('legendRecommended') })}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-amber-400 inline-block border border-amber-500"></span>
            <span className="text-slate-600 font-medium">{t('legendHeld')}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-red-500 inline-block border border-red-600"></span>
            <span className="text-slate-600 font-medium">{t('legendOccupied')}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-slate-300 inline-block border border-slate-400"></span>
            <span className="text-slate-600 font-medium">{t('legendBlocked')}</span>
          </div>
        </div>
      </div>

      {/* Map Content: Areas */}
      <div className="p-4 sm:p-6 space-y-6">
        {filteredAreas.length === 0 ? (
          <div className="text-center py-12 text-slate-400 text-sm">
            {tr('No parking areas configured yet.')}
          </div>
        ) : (
          filteredAreas.map((area) => {
            const areaSlots = slotsByArea[area.id] || [];
            const isAreaRecommended = recommendedAreaId === area.id && !recommendedSlotId;
            const isAreaSelected = selectedAreaId === area.id && !selectedSlotId;

            return (
              <div
                key={area.id}
                className={`p-4 sm:p-5 rounded-xl border transition-all ${
                  isAreaSelected || isAreaRecommended
                    ? 'border-blue-500 bg-blue-50/20 ring-2 ring-blue-200'
                    : 'border-slate-200 bg-slate-50/30'
                }`}
              >
                {/* Area Title & Stats Bar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                  <div className="flex items-center gap-2">
                    <Warehouse className="w-5 h-5 text-slate-600" />
                    <div>
                      <h4 className="font-bold text-slate-900 text-base">{area.name}</h4>
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="uppercase font-semibold tracking-wider">
                          {area.areaType === 'SLOT_BASED' ? tr('Slot-Based Area') : tr('Open Capacity Area')}
                        </span>
                        {area.supportsEv && (
                          <span className="flex items-center gap-0.5 text-emerald-600 font-medium">
                            <Zap className="w-3 h-3" />{' '}{tr('EV Ready')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Capacity Summary Badge */}
                  <div className="flex items-center gap-3 text-xs">
                    {area.areaType === 'CAPACITY_BASED' ? (
                      <div className="bg-white px-3 py-1.5 rounded-lg border border-slate-200 font-medium shadow-2xs">
                        <span>{tr('Capacity:')}{' '}</span>
                        <strong className="text-slate-900 font-bold">{area.currentOccupancy}</strong>
                        <span className="text-slate-400"> / {area.maxCapacity}</span>
                        <span className="ml-2 text-emerald-600 font-bold">{trNode('({0} free)', { 0: area.availableCapacity })}</span>
                      </div>
                    ) : (
                      <div className="bg-white px-3 py-1.5 rounded-lg border border-slate-200 font-medium shadow-2xs">
                        <span>{tr('Slots:')}{' '}</span>
                        <strong className="text-slate-900 font-bold">{areaSlots.length}</strong>
                      </div>
                    )}
                  </div>
                </div>

                {/* CAPACITY BASED AREA VIEW */}
                {area.areaType === 'CAPACITY_BASED' && (
                  <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                      <span>{tr('Occupancy Progress')}</span>
                      <span>
                        {area.maxCapacity
                          ? tr('{0}% Occupied', { 0: Math.round((area.currentOccupancy / area.maxCapacity) * 100) })
                          : 'N/A'}
                      </span>
                    </div>

                    {/* Progress Bar */}
                    <div className="w-full bg-slate-100 rounded-full h-3.5 overflow-hidden border border-slate-200">
                      <div
                        className={`h-full transition-all duration-500 ${
                          area.status === 'FULL' || (area.maxCapacity && area.currentOccupancy >= area.maxCapacity)
                            ? 'bg-red-500'
                            : (area.maxCapacity && (area.currentOccupancy / area.maxCapacity) > 0.8)
                            ? 'bg-amber-500'
                            : 'bg-emerald-500'
                        }`}
                        style={{
                          width: `${
                            area.maxCapacity
                              ? Math.min(100, Math.round((area.currentOccupancy / area.maxCapacity) * 100))
                              : 0
                          }%`,
                        }}
                      />
                    </div>

                    {/* Selectable Area Button if interactive and in Entry mode */}
                    {interactive && onSelectArea && (
                      <div className="pt-2 flex justify-end">
                        <button
                          type="button"
                          onClick={() => onSelectArea(area)}
                          disabled={area.status === 'FULL' || (area.availableCapacity !== null && area.availableCapacity <= 0)}
                          className={`px-4 py-2 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 ${
                            isAreaSelected || isAreaRecommended
                              ? 'bg-blue-600 text-white shadow-xs'
                              : 'bg-brand-50 text-brand-700 border border-brand-200 hover:bg-brand-100'
                          } disabled:opacity-50 disabled:cursor-not-allowed`}
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          {isAreaSelected || isAreaRecommended
                            ? tr('Area Selected')
                            : tr('Select This Capacity Area')}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* SLOT BASED AREA VIEW */}
                {area.areaType === 'SLOT_BASED' && (
                  <div>
                    {areaSlots.length === 0 ? (
                      <div className="bg-white p-6 rounded-xl border border-dashed border-slate-300 text-center text-xs text-slate-400">
                        {tr('No individual slots created in this area yet.')}
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2.5">
                        {areaSlots.map((slot) => {
                          const isRecommended = recommendedSlotId === slot.id;
                          const isSelected = selectedSlotId === slot.id;

                          return (
                            <SlotItem
                              key={slot.id}
                              slot={slot}
                              isRecommended={isRecommended}
                              isSelected={isSelected}
                              onSelect={(s) => onSelectSlot && onSelectSlot(s, area)}
                              disabled={!interactive}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
