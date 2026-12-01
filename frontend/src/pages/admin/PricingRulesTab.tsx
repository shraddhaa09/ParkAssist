import React, { useState, useEffect } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { pricingApi } from '../../api/pricingApi';
import { parkingApi } from '../../api/parkingApi';
import { getErrorMessage } from '../../api/client';
import type {
  PricingRule,
  PricingModel,
  PaymentTiming,
  VehicleCategory,
  PricingSlab,
  ParkingArea,
} from '../../types';
import { Alert } from '../../components/common/Alert';
import { Modal } from '../../components/common/Modal';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import {
  Banknote,
  Plus,
  Zap,
  Trash2,
  CheckCircle2,
} from 'lucide-react';
import { tr, trNode } from '../../i18n';

export const PricingRulesTab: React.FC = () => {
  const { t } = useLanguage();
  const [rules, setRules] = useState<PricingRule[]>([]);
  const [areas, setAreas] = useState<ParkingArea[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  // New Rule Form State
  const [formData, setFormData] = useState<{
    areaId: string;
    vehicleCategory: VehicleCategory;
    supportsEv: boolean;
    pricingModel: PricingModel;
    baseRate: number;
    hourlyRate: number;
    paymentTiming: PaymentTiming;
    slabs: PricingSlab[];
  }>({
    areaId: '',
    vehicleCategory: 'FOUR_WHEELER',
    supportsEv: false,
    pricingModel: 'HOURLY',
    baseRate: 30,
    hourlyRate: 20,
    paymentTiming: 'PAY_AT_EXIT',
    slabs: [
      { minDurationMinutes: 0, maxDurationMinutes: 60, amount: 30 },
      { minDurationMinutes: 60, maxDurationMinutes: 180, amount: 60 },
      { minDurationMinutes: 180, maxDurationMinutes: null, amount: 120 },
    ],
  });

  const fetchData = async () => {
    try {
      const [rulesData, areasData] = await Promise.all([
        pricingApi.listRules(),
        parkingApi.listAreas(),
      ]);
      setRules(rulesData);
      setAreas(areasData);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleAddSlab = () => {
    const lastSlab = formData.slabs[formData.slabs.length - 1];
    const nextMin = lastSlab ? (lastSlab.maxDurationMinutes || 120) : 0;
    setFormData({
      ...formData,
      slabs: [
        ...formData.slabs,
        { minDurationMinutes: nextMin, maxDurationMinutes: nextMin + 60, amount: 50 },
      ],
    });
  };

  const handleRemoveSlab = (index: number) => {
    setFormData({
      ...formData,
      slabs: formData.slabs.filter((_, i) => i !== index),
    });
  };

  const handleSlabChange = (index: number, field: keyof PricingSlab, val: any) => {
    const updated = [...formData.slabs];
    updated[index] = { ...updated[index], [field]: val };
    setFormData({ ...formData, slabs: updated });
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    try {
      await pricingApi.createRule({
        areaId: formData.areaId ? formData.areaId : null,
        vehicleCategory: formData.vehicleCategory,
        supportsEv: formData.supportsEv,
        pricingModel: formData.pricingModel,
        baseRate: formData.baseRate,
        hourlyRate: formData.hourlyRate,
        paymentTiming: formData.paymentTiming,
        slabs: formData.pricingModel === 'SLAB' ? formData.slabs : undefined,
      });

      setIsModalOpen(false);
      setSuccess(tr('Pricing rule created successfully!'));
      await fetchData();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Banknote className="w-5 h-5 text-brand-600" />
            {t('pricingRules')}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {tr('Configure Flat, Hourly, Daily, and Slab-based pricing for different vehicle categories & areas')}
          </p>
        </div>

        <button
          onClick={() => setIsModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-bold shadow-md hover:bg-brand-700 transition-all cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {tr('Add Pricing Rule')}
        </button>
      </div>

      {error && <Alert type="error" message={error} onClose={() => setError(null)} />}
      {success && <Alert type="success" message={success} onClose={() => setSuccess(null)} />}

      {/* Rules Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex justify-between items-center">
          <h4 className="text-sm font-bold text-slate-900">{tr('Active Pricing Policies')}</h4>
          <span className="text-xs font-semibold bg-slate-200 text-slate-700 px-2 py-0.5 rounded-full">
            {trNode('{0} Policies', { 0: rules.length })}</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-gradient-to-r from-brand-50 via-indigo-50/70 to-sky-50/60 text-indigo-900/80 uppercase font-bold tracking-wider border-b border-indigo-100">
              <tr>
                <th className="px-4 py-3">{tr('Vehicle Category')}</th>
                <th className="px-4 py-3">{tr('Scope / Area')}</th>
                <th className="px-4 py-3">{tr('Pricing Model')}</th>
                <th className="px-4 py-3">{tr('Rates')}</th>
                <th className="px-4 py-3">{tr('Payment Timing')}</th>
                <th className="px-4 py-3">{tr('EV Specific')}</th>
                <th className="px-4 py-3 text-right">{tr('Status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rules.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-8 text-slate-400">
                    {tr('No pricing rules configured. Add a default pricing rule.')}
                  </td>
                </tr>
              ) : (
                rules.map((rule) => {
                  const area = areas.find((a) => a.id === rule.areaId);
                  return (
                    <tr key={rule.id} className="transition-colors hover:bg-brand-50/50">
                      <td className="px-4 py-3 font-bold text-slate-900">
                        {t(rule.vehicleCategory)}
                      </td>
                      <td className="px-4 py-3">
                        {area ? (
                          <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 font-semibold border border-blue-200">
                            {trNode('{0} (Area-Specific)', { 0: area.name })}</span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold border border-slate-200">
                            {tr('Facility-Wide Default')}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-800">
                        {t(rule.pricingModel)}
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-slate-900">
                        {rule.pricingModel === 'FLAT' && tr('₹{0} flat', { 0: rule.baseRate })}
                        {rule.pricingModel === 'HOURLY' && tr('₹{0} base + (₹{1} × hrs)', { 0: rule.baseRate, 1: rule.hourlyRate })}
                        {rule.pricingModel === 'DAILY' && tr('₹{0}/day', { 0: rule.baseRate })}
                        {rule.pricingModel === 'SLAB' && tr('Slab Matrix (Base ₹{0})', { 0: rule.baseRate })}
                      </td>
                      <td className="px-4 py-3 font-medium">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            rule.paymentTiming === 'PAY_AT_ENTRY'
                              ? 'bg-purple-100 text-purple-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {t(rule.paymentTiming)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {rule.supportsEv ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                            <Zap className="w-3.5 h-3.5 fill-emerald-500" />{' '}{tr('Yes')}
                          </span>
                        ) : (
                          <span className="text-slate-400">{tr('No')}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className="inline-flex items-center gap-1 text-emerald-600 font-bold text-xs">
                          <CheckCircle2 className="w-3.5 h-3.5" />{' '}{tr('Active')}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* CREATE PRICING RULE MODAL */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={tr('Create New Pricing Policy')}
        maxWidth="lg"
      >
        <form onSubmit={handleCreateRule} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                {tr('Vehicle Category')}
              </label>
              <select
                value={formData.vehicleCategory}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    vehicleCategory: e.target.value as VehicleCategory,
                  })
                }
                className="block w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white font-medium"
              >
                <option value="TWO_WHEELER">{t('TWO_WHEELER')}</option>
                <option value="FOUR_WHEELER">{t('FOUR_WHEELER')}</option>
                <option value="COMMERCIAL">{t('COMMERCIAL')}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                {tr('Area Scope')}
              </label>
              <select
                value={formData.areaId}
                onChange={(e) => setFormData({ ...formData, areaId: e.target.value })}
                className="block w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white font-medium"
              >
                <option value="">{tr('Facility-Wide Default (All Areas)')}</option>
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {trNode('{0} (Area-Specific Override)', { 0: a.name })}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                {tr('Pricing Strategy')}
              </label>
              <select
                value={formData.pricingModel}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    pricingModel: e.target.value as PricingModel,
                  })
                }
                className="block w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white font-medium"
              >
                <option value="HOURLY">{tr('Hourly Rate (Base + Per Hour)')}</option>
                <option value="FLAT">{tr('Flat Fee')}</option>
                <option value="DAILY">{tr('Daily Rate')}</option>
                <option value="SLAB">{tr('Slab-Based Tiers')}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                {tr('Payment Timing')}
              </label>
              <select
                value={formData.paymentTiming}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    paymentTiming: e.target.value as PaymentTiming,
                  })
                }
                className="block w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white font-medium"
              >
                <option value="PAY_AT_EXIT">{tr('Pay at Exit (Standard)')}</option>
                <option value="PAY_AT_ENTRY">{tr('Pay at Entry (Prepaid)')}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                {tr('Base Rate (₹)')}
              </label>
              <input
                type="number"
                min="0.1"
                step="0.5"
                required
                value={formData.baseRate}
                onChange={(e) => setFormData({ ...formData, baseRate: parseFloat(e.target.value) || 0 })}
                className="block w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 font-mono font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                {tr('Hourly Rate (₹)')}
              </label>
              <input
                type="number"
                min="0.1"
                step="0.5"
                required
                value={formData.hourlyRate}
                onChange={(e) => setFormData({ ...formData, hourlyRate: parseFloat(e.target.value) || 0 })}
                className="block w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 font-mono font-bold"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 pt-2">
            <input
              type="checkbox"
              id="pricingEv"
              checked={formData.supportsEv}
              onChange={(e) => setFormData({ ...formData, supportsEv: e.target.checked })}
              className="w-4 h-4 text-brand-600 rounded-sm"
            />
            <label htmlFor="pricingEv" className="text-sm font-semibold text-slate-800 flex items-center gap-1">
              <Zap className="w-4 h-4 text-emerald-600" />
              {tr('Rule applies specifically to Electric Vehicles (EV)')}
            </label>
          </div>

          {/* HOURLY FORMULA INFO & PREVIEW */}
          {formData.pricingModel === 'HOURLY' && (
            <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/70 space-y-2 text-xs">
              <div className="flex items-center justify-between font-bold text-blue-900">
                <span className="uppercase tracking-wider">{tr('Hourly Calculation Formula')}</span>
                <span className="font-mono bg-blue-100 text-blue-800 px-2 py-0.5 rounded">
                  {tr('Total = BaseRate + (HourlyRate × BilledHours)')}
                </span>
              </div>
              <ul className="text-blue-800/90 list-disc list-inside space-y-0.5 text-[11px]">
                <li>{tr('Base rate is charged for every parking stay.')}</li>
                <li>{tr('Every started hour is counted as a full billed hour (rounded up).')}</li>
                <li>{tr('Minimum charge is 1 hour.')}</li>
              </ul>
              <div className="mt-2 pt-2 border-t border-blue-200/80 bg-white/70 p-2.5 rounded-lg flex items-center justify-between font-mono">
                <span className="text-slate-600 font-sans text-[11px]">{tr('Example (2h 10m = 3 billed hrs):')}</span>
                <span className="font-bold text-slate-900">
                  ₹{formData.baseRate} + (₹{formData.hourlyRate} × 3) = ₹{formData.baseRate + formData.hourlyRate * 3}
                </span>
              </div>
            </div>
          )}

          {/* SLAB BUILDER IF SLAB SELECTED */}
          {formData.pricingModel === 'SLAB' && (
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  {tr('Duration Slabs Configuration')}
                </span>
                <button
                  type="button"
                  onClick={handleAddSlab}
                  className="text-xs font-bold text-brand-600 hover:text-brand-800 flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />{' '}{tr('Add Slab Tier')}
                </button>
              </div>

              <div className="space-y-2">
                {formData.slabs.map((slab, index) => (
                  <div key={index} className="flex items-center gap-2 bg-white p-2.5 rounded-lg border border-slate-200">
                    <span className="text-xs font-bold text-slate-500">{trNode('Tier {0}:', { 0: index + 1 })}</span>
                    <input
                      type="number"
                      placeholder={tr('Min mins')}
                      value={slab.minDurationMinutes}
                      onChange={(e) =>
                        handleSlabChange(index, 'minDurationMinutes', parseInt(e.target.value) || 0)
                      }
                      className="w-20 px-2 py-1 text-xs border rounded-md"
                    />
                    <span className="text-xs text-slate-400">{tr('to')}</span>
                    <input
                      type="number"
                      placeholder={tr('Max mins (or empty)')}
                      value={slab.maxDurationMinutes === null ? '' : slab.maxDurationMinutes}
                      onChange={(e) =>
                        handleSlabChange(
                          index,
                          'maxDurationMinutes',
                          e.target.value ? parseInt(e.target.value) : null
                        )
                      }
                      className="w-20 px-2 py-1 text-xs border rounded-md"
                    />
                    <span className="text-xs font-bold text-slate-600">{tr('mins = ₹')}</span>
                    <input
                      type="number"
                      placeholder={tr('Amount')}
                      value={slab.amount}
                      onChange={(e) =>
                        handleSlabChange(index, 'amount', parseFloat(e.target.value) || 0)
                      }
                      className="w-20 px-2 py-1 text-xs border rounded-md font-bold text-brand-700"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveSlab(index)}
                      className="p-1 text-red-500 hover:text-red-700 ml-auto"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              {tr('Cancel')}
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-brand-600 text-white text-xs font-bold hover:bg-brand-700 shadow-md"
            >
              {tr('Save Policy')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
