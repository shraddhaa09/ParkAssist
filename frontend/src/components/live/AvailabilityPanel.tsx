import React from 'react';
import { Radio, RefreshCw, Zap } from 'lucide-react';
import type { LiveAvailabilityResponse } from '../../types';
import type { LiveStatus } from '../../hooks/useLiveAvailability';
import { Card, ProgressBar, Skeleton, StatusPill } from '../ui';
import { tr, trNode } from '../../i18n';

export const LiveIndicator: React.FC<{ status: LiveStatus }> = ({ status }) =>
  status === 'live' ? (
    <StatusPill tone="success" icon={<span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />}>{tr('Live')}</StatusPill>
  ) : status === 'polling' ? (
    <StatusPill tone="warning" icon={<RefreshCw className="h-3 w-3" aria-hidden />}>{tr('Auto-refresh')}</StatusPill>
  ) : (
    <StatusPill tone="neutral" icon={<Radio className="h-3 w-3" aria-hidden />}>{tr('Connecting')}</StatusPill>
  );

export const AvailabilityPanel: React.FC<{
  data: LiveAvailabilityResponse | null;
  status: LiveStatus;
  error?: string | null;
  highlightAreaId?: string | null;
}> = ({ data, status, error, highlightAreaId }) => {
  const summary = data?.facilitySummary;
  return (
    <Card title={tr('Live availability')} actions={<LiveIndicator status={status} />} bodyClassName="p-0">
      {error && <p className="border-b border-amber-100 bg-amber-50 px-5 py-2 text-xs text-amber-900">{error}</p>}
      {!data ? (
        <div className="space-y-3 p-5">
          <Skeleton className="h-12" />
          <Skeleton className="h-8" />
          <Skeleton className="h-8" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 divide-x divide-slate-100 border-b border-slate-100">
            {[
              [tr('Free'), summary?.availableCapacity ?? 0, 'text-emerald-700'],
              [tr('Occupied'), summary?.occupiedCapacity ?? 0, 'text-slate-900'],
              [tr('On hold'), summary?.heldSlots ?? 0, 'text-amber-700'],
            ].map(([label, value, color]) => (
              <div key={label as string} className="px-4 py-3 text-center">
                <p className={`text-2xl font-semibold tabular-nums ${color}`}>{value}</p>
                <p className="text-xs text-slate-500">{label}</p>
              </div>
            ))}
          </div>
          <ul className="divide-y divide-slate-100">
            {data.areas.map((area) => {
              const total = area.totalSpaces ?? area.maxCapacity ?? 0;
              const used = (area.occupiedSpaces ?? area.currentOccupancy) + (area.heldSpaces ?? 0);
              const free = Math.max(0, total - used - (area.blockedSpaces ?? 0));
              const ratio = total > 0 ? used / total : 0;
              return (
                <li key={area.id} className={`px-5 py-3 ${highlightAreaId === area.id ? 'bg-brand-50/60' : ''}`}>
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
                    <span className="flex min-w-0 items-center gap-1.5 font-medium text-slate-800">
                      <span className="truncate">{area.name}</span>
                      {area.supportsEv && <Zap className="h-3.5 w-3.5 shrink-0 text-amber-500" aria-label={tr('EV capable')} />}
                    </span>
                    {area.status === 'BLOCKED' ? (
                      <StatusPill tone="danger">{tr('Closed')}</StatusPill>
                    ) : (
                      <span className="tabular-nums text-slate-600">
                        <span className={free === 0 ? 'font-semibold text-rose-700' : 'font-semibold text-slate-900'}>{free}</span>{' '}{trNode('/ {0} free', { 0: total })}</span>
                    )}
                  </div>
                  <ProgressBar value={used} max={total} tone={ratio >= 0.95 ? 'danger' : ratio >= 0.8 ? 'warning' : 'brand'} label={tr('{0} occupancy', { 0: area.name })} />
                </li>
              );
            })}
            {data.areas.length === 0 && <li className="px-5 py-6 text-center text-sm text-slate-500">{tr('No parking areas configured yet.')}</li>}
          </ul>
        </>
      )}
    </Card>
  );
};
