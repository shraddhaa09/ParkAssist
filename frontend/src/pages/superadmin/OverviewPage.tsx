import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  Activity, Building2, CircleParking, ClipboardCheck, IndianRupee, PauseCircle, RefreshCw, UserCog, Car, ParkingSquare,
} from 'lucide-react';
import { platformApi } from '../../platform/api';
import type { Overview } from '../../platform/types';
import { actionLabel } from '../../platform/labels';
import { getErrorMessage } from '../../api/client';
import { Banner, Button, Card, EmptyState, PageHeader, Skeleton, StatCard, StatusPill } from '../../components/ui';
import { AXIS_TICK, ChartTooltip, GRID, SERIES } from '../../components/charts/theme';
import { browserTimeZone, count, dateTime, money, moneyCompact, moneyShort } from '../../lib/format';
import { tr, trNode } from '../../i18n';

export const OverviewPage: React.FC = () => {
  const tz = useMemo(browserTimeZone, []);
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    platformApi.overview(tz)
      .then((result) => { setData(result); setError(null); })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [tz]);

  useEffect(() => { load(); }, [load]);

  const k = data?.kpis;
  const busy = loading && !data;

  return (
    <div className="space-y-6">
      <PageHeader
        title={tr('Platform overview')}
        subtitle={data ? tr('Live figures across all facilities · updated {0}', { 0: dateTime(data.generatedAt) }) : tr('Live figures across all facilities')}
        actions={<Button variant="secondary" size="sm" icon={<RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />} onClick={load}>{tr('Refresh')}</Button>}
      />
      {error && <Banner tone="danger" title={tr('Overview could not be loaded')} action={<Button size="sm" variant="secondary" onClick={load}>{tr('Retry')}</Button>}>{error}</Banner>}

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
        <StatCard label={tr('Registered facilities')} icon={<Building2 className="h-4 w-4" />} loading={busy} value={count(k?.totalFacilities)} hint={k ? tr('{0} active', { 0: count(k.activeFacilities) }) : undefined} />
        <StatCard label={tr('Pending approvals')} icon={<ClipboardCheck className="h-4 w-4" />} tone={k && k.pendingApprovals > 0 ? 'warning' : 'neutral'} loading={busy} value={count(k?.pendingApprovals)} hint={<Link to="/super-admin/registrations" className="text-brand-700 hover:underline">{tr('Review')}</Link>} />
        <StatCard label={tr('Suspended facilities')} icon={<PauseCircle className="h-4 w-4" />} tone={k && k.suspendedFacilities > 0 ? 'danger' : 'neutral'} loading={busy} value={count(k?.suspendedFacilities)} hint={k ? tr('{0} deactivated', { 0: count(k.deactivatedFacilities) }) : undefined} />
        <StatCard label={tr('Facility admins')} icon={<UserCog className="h-4 w-4" />} loading={busy} value={count(k?.facilityAdmins)} hint={k ? tr('{0} active', { 0: count(k.activeFacilityAdmins) }) : undefined} />
        <StatCard label={tr('Verified revenue')} icon={<IndianRupee className="h-4 w-4" />} tone="success" loading={busy} value={moneyShort(k?.totalRevenue)} hint={k ? tr('{0} in the last 30 days', { 0: moneyShort(k.revenueLast30Days) }) : undefined} />
        <StatCard label={tr('Parking slots')} icon={<ParkingSquare className="h-4 w-4" />} loading={busy} value={count(k?.parkingSlots)} hint={k ? tr('{0} spaces incl. open bays', { 0: count(k.totalCapacity) }) : undefined} />
        <StatCard label={tr('Occupied now')} icon={<Car className="h-4 w-4" />} tone="info" loading={busy} value={count(k?.occupied)} hint={k && k.totalCapacity ? tr('{0}% of capacity', { 0: Math.round((k.occupied / k.totalCapacity) * 100) }) : undefined} />
        <StatCard label={tr('Available now')} icon={<CircleParking className="h-4 w-4" />} tone="success" loading={busy} value={count(k?.available)} />
        <StatCard label={tr('Active sessions')} icon={<Activity className="h-4 w-4" />} loading={busy} value={count(k?.activeSessions)} hint={tr('Vehicles currently parked')} />
        <StatCard label={tr('Active facilities')} icon={<Building2 className="h-4 w-4" />} tone="success" loading={busy} value={count(k?.activeFacilities)} hint={k ? tr('of {0}', { 0: count(k.totalFacilities) }) : undefined} />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card title={tr('Facility registrations')} subtitle={tr('New facilities per month, last 12 months')} className="xl:col-span-2">
          {busy ? <Skeleton className="h-56" /> : !data || data.registrationsByMonth.every((p) => p.count === 0) ? (
            <EmptyState title={tr('No registrations in the last 12 months')} />
          ) : (
            <div className="h-56">
              <ResponsiveContainer>
                <BarChart data={data.registrationsByMonth} margin={{ top: 16, right: 4, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} stroke={GRID} />
                  <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} interval="preserveStartEnd" />
                  <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={32} allowDecimals={false} />
                  <Tooltip cursor={{ fill: 'rgba(148,163,184,0.12)' }} content={<ChartTooltip format={(v) => `${count(v)} facilities`} />} />
                  <Bar dataKey="count" name={tr('Registrations')} fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={32} label={{ position: 'top', fill: '#475569', fontSize: 11 }} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card title={tr('Top facilities')} subtitle={tr('Verified revenue, last 30 days')}>
          {busy ? <Skeleton className="h-56" /> : !data || data.topFacilitiesByRevenue.length === 0 ? (
            <EmptyState title={tr('No revenue in the last 30 days')} />
          ) : (
            <ul className="space-y-3">
              {data.topFacilitiesByRevenue.map((item) => {
                const max = data.topFacilitiesByRevenue[0].value || 1;
                return (
                  <li key={item.name}>
                    <div className="mb-1 flex justify-between gap-2 text-sm">
                      <span className="truncate font-medium text-slate-800">{item.name}</span>
                      <span className="font-semibold tabular-nums">{moneyCompact(item.value)}</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full" style={{ width: `${(item.value / max) * 100}%`, background: SERIES[0] }} /></div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title={tr('Waiting for approval')} actions={<Link to="/super-admin/registrations" className="text-sm font-medium text-brand-700 hover:underline">{tr('All registrations')}</Link>} bodyClassName="p-0">
          {busy ? <div className="p-5"><Skeleton className="h-32" /></div> : !data || data.pendingRegistrations.length === 0 ? (
            <EmptyState icon={<ClipboardCheck className="h-6 w-6" />} title={tr('Nothing to review')} />
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.pendingRegistrations.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">{r.facilityName}</p>
                    <p className="text-xs text-slate-500">{trNode('{0} · by {1} · {2}', { 0: [r.city, r.state].filter(Boolean).join(', ') || tr('No city'), 1: r.adminName, 2: dateTime(r.submittedAt) })}</p>
                  </div>
                  <Link to={`/super-admin/registrations?review=${r.id}`}><Button size="sm" variant="secondary">{tr('Review')}</Button></Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title={tr('Recent platform activity')} actions={<Link to="/super-admin/audit" className="text-sm font-medium text-brand-700 hover:underline">{tr('Audit log')}</Link>} bodyClassName="p-0">
          {busy ? <div className="p-5"><Skeleton className="h-32" /></div> : !data || data.recentActivity.length === 0 ? (
            <EmptyState title={tr('No activity recorded yet')} />
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.recentActivity.map((item, index) => (
                <li key={index} className="px-5 py-2.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-900">{actionLabel(item.action)}</span>
                    <StatusPill tone={item.source === 'SUCCESS' ? 'success' : item.source === 'FAILURE' ? 'danger' : 'warning'}>{tr(item.source.charAt(0) + item.source.slice(1).toLowerCase())}</StatusPill>
                  </div>
                  <p className="truncate text-xs text-slate-500">{item.actor ?? 'system'} · {dateTime(item.at)}{item.details ? ` · ${item.details}` : ''}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      {data && <p className="text-xs text-slate-400">{trNode('Revenue counts completed payments minus refunds. Unverified bank transfers and failed payments are excluded. Totals: {0}.', { 0: money(data.kpis.totalRevenue) })}</p>}
    </div>
  );
};
