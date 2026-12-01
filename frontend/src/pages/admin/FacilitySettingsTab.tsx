import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { facilityApi } from '../../api/facilityApi';
import { getErrorMessage } from '../../api/client';
import { Alert } from '../../components/common/Alert';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { Building2, Save, Clock, MapPin, Tag } from 'lucide-react';
import { tr } from '../../i18n';

export const FacilitySettingsTab: React.FC = () => {
  const { facility, refreshFacility } = useAuth();
  const { t } = useLanguage();

  const [formData, setFormData] = useState({
    name: '',
    facilityType: 'COMMERCIAL' as 'MALL' | 'PRIVATE' | 'COMMERCIAL' | 'OTHER',
    address: '',
    holdTimeoutSeconds: 120,
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (facility) {
      setFormData({
        name: facility.name,
        facilityType: facility.facilityType,
        address: facility.address,
        holdTimeoutSeconds: facility.holdTimeoutSeconds,
      });
    }
  }, [facility]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setLoading(true);

    try {
      await facilityApi.updateMyFacility(formData);
      await refreshFacility();
      setSuccess(tr('Facility configuration updated successfully!'));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  if (!facility && loading) {
    return <LoadingSpinner />;
  }

  return (
    <div className="max-w-3xl mx-auto bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
      <div className="p-5 sm:p-6 border-b border-slate-200 bg-slate-50/70">
        <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <Building2 className="w-5 h-5 text-brand-600" />
          {t('facilitySettings')}
        </h3>
        <p className="text-xs text-slate-500 mt-0.5">
          {tr('Configure facility profile, address, and temporary parking hold timeouts')}
        </p>
      </div>

      <div className="p-6">
        {error && <Alert type="error" message={error} className="mb-5" onClose={() => setError(null)} />}
        {success && <Alert type="success" message={success} className="mb-5" onClose={() => setSuccess(null)} />}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                {t('facilityName')}
              </label>
              <div className="relative rounded-xl shadow-xs">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Building2 className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="block w-full pl-10 pr-3 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 font-medium"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                {t('facilityType')}
              </label>
              <div className="relative rounded-xl shadow-xs">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Tag className="w-4 h-4" />
                </div>
                <select
                  value={formData.facilityType}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      facilityType: e.target.value as 'MALL' | 'PRIVATE' | 'COMMERCIAL' | 'OTHER',
                    })
                  }
                  className="block w-full pl-10 pr-3 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white font-medium"
                >
                  <option value="MALL">{tr('Mall')}</option>
                  <option value="PRIVATE">{tr('Private Pay & Park')}</option>
                  <option value="COMMERCIAL">{tr('Commercial / Office')}</option>
                  <option value="OTHER">{tr('Other')}</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                {t('holdTimeout')}
              </label>
              <div className="relative rounded-xl shadow-xs">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Clock className="w-4 h-4" />
                </div>
                <input
                  type="number"
                  min="30"
                  max="600"
                  required
                  value={formData.holdTimeoutSeconds}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      holdTimeoutSeconds: parseInt(e.target.value) || 120,
                    })
                  }
                  className="block w-full pl-10 pr-3 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 font-medium"
                />
              </div>
              <p className="text-[11px] text-slate-400 mt-1">{tr('Default is 120 seconds.')}</p>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                {t('facilityAddress')}
              </label>
              <div className="relative rounded-xl shadow-xs">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <MapPin className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  required
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  className="block w-full pl-10 pr-3 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 font-medium"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-4 border-t border-slate-200">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-600 text-white font-bold text-sm shadow-md hover:bg-brand-700 transition-all disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {loading ? t('loading') : t('save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
