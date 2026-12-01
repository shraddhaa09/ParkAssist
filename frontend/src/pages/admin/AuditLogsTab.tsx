import React, { useState, useEffect } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { reportApi } from '../../api/reportApi';
import { getErrorMessage } from '../../api/client';
import type { AuditLogResponse } from '../../types';
import { Alert } from '../../components/common/Alert';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import {
  ShieldAlert,
  Search,
  RefreshCw,
  User,
  ArrowRight,
} from 'lucide-react';
import { tr, trNode } from '../../i18n';

export const AuditLogsTab: React.FC = () => {
  const { t } = useLanguage();
  const [logs, setLogs] = useState<AuditLogResponse[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchLogs = async () => {
    try {
      const data = await reportApi.getStaffActivity();
      setLogs(data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  if (loading) return <LoadingSpinner />;

  const filteredLogs = logs.filter((log) => {
    const q = searchTerm.toLowerCase();
    return (
      log.action.toLowerCase().includes(q) ||
      log.actorName.toLowerCase().includes(q) ||
      (log.notes && log.notes.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-purple-600" />
            {t('auditLogsTitle')}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {tr('Immutable server-generated trail of staff overrides, assignments, and administrative actions')}
          </p>
        </div>

        <button
          onClick={fetchLogs}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold hover:bg-slate-200 transition-colors cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          {t('refresh')}
        </button>
      </div>

      {error && <Alert type="error" message={error} onClose={() => setError(null)} />}

      {/* Audit Log Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900">{trNode('Audit Events ({0})', { 0: filteredLogs.length })}</h4>
            <p className="text-xs text-slate-500">{tr('Chronological activity record')}</p>
          </div>

          <div className="relative rounded-xl shadow-xs w-full sm:w-64">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
              <Search className="w-3.5 h-3.5" />
            </div>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={tr('Search action or operator...')}
              className="block w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-gradient-to-r from-brand-50 via-indigo-50/70 to-sky-50/60 text-indigo-900/80 uppercase font-bold tracking-wider border-b border-indigo-100">
              <tr>
                <th className="px-4 py-3">{t('timestamp')}</th>
                <th className="px-4 py-3">{t('actor')}</th>
                <th className="px-4 py-3">{t('action')}</th>
                <th className="px-4 py-3">{t('notes')}</th>
                <th className="px-4 py-3 text-right">{tr('Location Transition')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center py-8 text-slate-400">
                    {tr('No audit records recorded yet.')}
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => {
                  const isOverride = log.action === 'MANUAL_OVERRIDE' || log.action === 'EXIT_OVERRIDE' || log.action === 'PAYMENT_REJECTED';
                  return (
                    <tr
                      key={log.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        isOverride ? 'bg-amber-50/30' : ''
                      }`}
                    >
                      <td className="px-4 py-3 font-mono text-slate-500 whitespace-nowrap">
                        {new Date(log.timestamp).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-900">
                        <div className="flex items-center gap-1.5">
                          <User className="w-3.5 h-3.5 text-slate-400" />
                          <span>{log.actorName}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2.5 py-1 rounded-full font-bold text-[11px] uppercase tracking-wider ${
                            isOverride
                              ? 'bg-amber-100 text-amber-900 border border-amber-300'
                              : log.action.includes('EXIT')
                              ? 'bg-blue-100 text-blue-800'
                              : log.action.includes('PAYMENT')
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {log.action.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-700 font-medium max-w-md break-words">
                        {log.notes || '-'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-[11px]">
                        {log.originalSlotId || log.selectedSlotId ? (
                          <div className="flex items-center justify-end gap-1 font-semibold text-slate-700">
                            <span className="text-slate-400">{tr('Rec:')}</span>
                            <span className="truncate max-w-[80px]" title={log.originalSlotId || tr('None')}>
                              {log.originalSlotId ? log.originalSlotId.slice(0, 8) : tr('Auto')}
                            </span>
                            <ArrowRight className="w-3 h-3 text-amber-600" />
                            <span className="text-slate-400">{tr('Chose:')}</span>
                            <span className="truncate max-w-[80px]" title={log.selectedSlotId || tr('None')}>
                              {log.selectedSlotId ? log.selectedSlotId.slice(0, 8) : '-'}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
