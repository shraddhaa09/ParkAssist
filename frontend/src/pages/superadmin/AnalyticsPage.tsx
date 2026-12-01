import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { Activity, Building2, Car, Clock, Download, Gauge, IndianRupee, RefreshCw, Undo2 } from 'lucide-react';
import { platformApi } from '../../platform/api';
import type { FacilitySummary, PlatformAnalytics } from '../../platform/types';
import { FACILITY_STATUS } from '../../platform/labels';
import { getErrorMessage } from '../../api/client';
import { Banner, Button, Card, EmptyState, Field, Input, PageHeader, Segmented, Select, Skeleton, StatCard } from '../../components/ui';
import { AXIS_TICK, ChartTooltip, GRID, InlineLegend, LegendList, SERIES } from '../../components/charts/theme';
import { METHOD_LABELS, VEHICLE_LABELS, browserTimeZone, count, downloadCsv, duration, hourLabel, localIsoDate, money, moneyCompact, moneyShort } from '../../lib/format';
import { tr, trNode } from '../../i18n';

type Preset = '7' | '30' | '90' | '365' | 'custom';
type Granularity = 'DAY' | 'WEEK' | 'MONTH';

const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return localIsoDate(d); };

export const AnalyticsPage: React.FC = () => {
  const tz = useMemo(browserTimeZone, []);
  const [preset, setPreset] = useState<Preset>('30');
  const [from, setFrom] = useState(daysAgo(29));
  const [to, setTo] = useState(localIsoDate(new Date()));
  const [granularity, setGranularity] = useState<Granularity>('DAY');
  const [facilityIds, setFacilityIds] = useState<string[]>([]);
  const [facilities, setFacilities] = useState<FacilitySummary[]>([]);
  const [data, setData] = useState<PlatformAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { platformApi.allFacilities().then(setFacilities).catch(() => undefined); }, []);

  const applyPreset = (p: Preset) => {
    setPreset(p);
    if (p === 'custom') return;
    const days = Number(p);
    setFrom(daysAgo(days - 1));
    setTo(localIsoDate(new Date()));
    setGranularity(days > 120 ? 'MONTH' : days > 31 ? 'WEEK' : 'DAY');
  };

  const rangeError = from > to ? tr('Start date must be on or before the end date') : null;

  const load = useCallback(() => {
    if (from > to) return;
    setLoading(true);
    platformApi.analytics({ from, to, tz, granularity, facilityIds })
      .then((r) => { setData(r); setError(null); })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [from, to, tz, granularity, facilityIds]);
  useEffect(() => { load(); }, [load]);

  const k = data?.kpis;
  const busy = loading && !data;
  const comparison = useMemo(() => [...(data?.facilityComparison ?? [])].sort((a, b) => b.revenue - a.revenue), [data]);
  const topRevenue = comparison.slice(0, 10).map((f) => ({ name: f.name, revenue: f.revenue }));
  const occupancy = [...comparison].sort((a, b) => b.averageUtilizationPercent - a.averageUtilizationPercent).slice(0, 10)
    .map((f) => ({ name: f.name, utilisation: Number(f.averageUtilizationPercent.toFixed(1)), now: Number(f.occupancyNowPercent.toFixed(1)) }));
  const hasActivity = !!data && data.series.some((p) => p.entries > 0 || p.exits > 0 || p.revenue > 0);

  const exportCsv = () => {
    if (!data) return;
    const rows: (string | number | null)[][] = [
      [tr('ParkAssist platform analytics')], ['From', data.filters.from, 'To', data.filters.to, tr('Time zone'), data.filters.timezone],
      [],
      ['Facility', 'Code', 'City', 'Status', tr('Net revenue (INR)'), 'Entries', 'Exits', tr('Avg duration (min)'), 'Capacity', tr('Occupied now'), tr('Occupancy now %'), tr('Avg utilisation %')],
      ...comparison.map((f) => [f.name, f.code, f.city, f.status, f.revenue, f.entries, f.exits, Math.round(f.averageDurationMinutes), f.capacity, f.occupiedNow, f.occupancyNowPercent.toFixed(1), f.averageUtilizationPercent.toFixed(1)]),
      [],
      ['Period', tr('Net revenue (INR)'), 'Entries', 'Exits', tr('Utilisation %')],
      ...data.series.map((p) => [p.label, p.revenue, p.entries, p.exits, p.utilizationPercent == null ? '' : p.utilizationPercent.toFixed(1)]),
    ];
    downloadCsv(`parkassist-platform-${data.filters.from}-to-${data.filters.to}.csv`, rows);
  };

  return (
    <div className="space-y-6">
      <PageHeader title={tr('Platform analytics')} subtitle={tr('Revenue counts completed payments minus refunds. Pending and failed payments are excluded.')}
        actions={<>
          <Button variant="secondary" size="sm" icon={<RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />} onClick={load}>{tr('Refresh')}</Button>
          <Button size="sm" icon={<Download className="h-4 w-4" />} disabled={!data} onClick={exportCsv}>{tr('Export CSV')}</Button>
        </>} />

      <Card bodyClassName="space-y-4">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <p className="mb-1.5 text-xs font-semibold text-slate-700">{tr('Period')}</p>
            <Segmented<Preset> ariaLabel={tr('Period')} value={preset} onChange={applyPreset}
              options={[{ value: '7', label: tr('7 days') }, { value: '30', label: tr('30 days') }, { value: '90', label: tr('90 days') }, { value: '365', label: tr('12 months') }, { value: 'custom', label: tr('Custom') }]} />
          </div>
          {preset === 'custom' && <>
            <Field label={tr('From')} error={rangeError}>{(id) => <Input id={id} type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />}</Field>
            <Field label={tr('To')}>{(id) => <Input id={id} type="date" value={to} min={from} max={localIsoDate(new Date())} onChange={(e) => setTo(e.target.value)} />}</Field>
          </>}
          <div>
            <p className="mb-1.5 text-xs font-semibold text-slate-700">{tr('Group by')}</p>
            <Segmented<Granularity> ariaLabel={tr('Group by')} value={granularity} onChange={setGranularity}
              options={[{ value: 'DAY', label: tr('Day') }, { value: 'WEEK', label: tr('Week') }, { value: 'MONTH', label: tr('Month') }]} />
          </div>
          <Field label={tr('Facilities')} className="min-w-56 flex-1">
            {(id) => (
              <Select id={id} value="" onChange={(e) => { const v = e.target.value; if (v && !facilityIds.includes(v)) setFacilityIds([...facilityIds, v]); }}>
                <option value="">{facilityIds.length ? tr('Add another facility…') : tr('All facilities (add to narrow)')}</option>
                {facilities.filter((f) => !facilityIds.includes(f.id)).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </Select>
            )}
          </Field>
        </div>
        {facilityIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {facilityIds.map((id) => (
              <button key={id} type="button" onClick={() => setFacilityIds(facilityIds.filter((x) => x !== id))}
                className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-3 py-1 text-xs font-medium text-brand-800 ring-1 ring-brand-200 hover:bg-brand-100 cursor-pointer" aria-label={tr('Remove facility filter')}>
                {facilities.find((f) => f.id === id)?.name ?? tr('Facility')} ×
              </button>
            ))}
            <Button size="sm" variant="ghost" icon={<Undo2 className="h-3.5 w-3.5" />} onClick={() => setFacilityIds([])}>{tr('All facilities')}</Button>
          </div>
        )}
      </Card>

      {error && <Banner tone="danger" title={tr('Analytics could not be loaded')} action={<Button size="sm" variant="secondary" onClick={load}>{tr('Retry')}</Button>}>{error}</Banner>}

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label={tr('Net revenue')} icon={<IndianRupee className="h-4 w-4" />} tone="success" loading={busy} value={moneyShort(k?.netRevenue)} hint={k ? tr('{0} payments · {1} refunded', { 0: count(k.transactions), 1: moneyShort(k.refunds) }) : undefined} />
        <StatCard label={tr('Entries')} icon={<Car className="h-4 w-4" />} loading={busy} value={count(k?.entries)} hint={k ? tr('{0} exits', { 0: count(k.exits) }) : undefined} />
        <StatCard label={tr('Average stay')} icon={<Clock className="h-4 w-4" />} loading={busy} value={duration(k?.averageDurationMinutes)} />
        <StatCard label={tr('Average utilisation')} icon={<Gauge className="h-4 w-4" />} tone="info" loading={busy} value={`${(k?.averageUtilizationPercent ?? 0).toFixed(1)}%`} hint={tr('Of capacity over the period')} />
        <StatCard label={tr('Occupied now')} icon={<Activity className="h-4 w-4" />} loading={busy} value={`${(k?.occupancyNowPercent ?? 0).toFixed(1)}%`} hint={k ? `${count(k.occupiedNow)} of ${count(k.capacity)}` : undefined} />
        <StatCard label={tr('Facilities in scope')} icon={<Building2 className="h-4 w-4" />} loading={busy} value={count(k?.facilitiesInScope)} hint={k ? tr('{0} new in period', { 0: count(k.newFacilities) }) : undefined} />
      </div>
      {k && k.pendingVerificationAmount > 0 && (
        <Banner tone="info">{trNode('{0} in bank transfers is awaiting verification and is not counted as revenue yet.', { 0: money(k.pendingVerificationAmount) })}</Banner>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title={tr('Revenue over time')} subtitle={tr('Net revenue per {0}', { 0: tr(granularity.toLowerCase()) })}>
          {busy ? <Skeleton className="h-64" /> : !hasActivity ? <EmptyState title={tr('No activity in this period')} /> : (
            <div className="h-64"><ResponsiveContainer>
              <AreaChart data={data!.series} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke={GRID} />
                <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} />
                <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={56} tickFormatter={(v) => moneyCompact(Number(v))} />
                <Tooltip content={<ChartTooltip format={(v) => money(v)} />} />
                <Area type="monotone" dataKey="revenue" name={tr('Net revenue')} stroke={SERIES[0]} strokeWidth={2} fill={SERIES[0]} fillOpacity={0.12} activeDot={{ r: 4 }} />
              </AreaChart>
            </ResponsiveContainer></div>
          )}
        </Card>

        <Card title={tr('Entries and exits')} subtitle={tr('Vehicles per {0}', { 0: tr(granularity.toLowerCase()) })} actions={<InlineLegend items={[{ label: tr('Entries'), color: SERIES[0] }, { label: tr('Exits'), color: SERIES[1] }]} />}>
          {busy ? <Skeleton className="h-64" /> : !hasActivity ? <EmptyState title={tr('No activity in this period')} /> : (
            <div className="h-64"><ResponsiveContainer>
              <LineChart data={data!.series} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke={GRID} />
                <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} />
                <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={40} allowDecimals={false} />
                <Tooltip content={<ChartTooltip format={(v) => count(v)} />} />
                <Line type="monotone" dataKey="entries" name={tr('Entries')} stroke={SERIES[0]} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
                <Line type="monotone" dataKey="exits" name={tr('Exits')} stroke={SERIES[1]} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer></div>
          )}
        </Card>

        <Card title={tr('Revenue by facility')} subtitle={tr('Top 10 in the period')}>
          {busy ? <Skeleton className="h-72" /> : topRevenue.length === 0 || topRevenue.every((r) => r.revenue === 0) ? <EmptyState title={tr('No revenue in this period')} /> : (
            <div style={{ height: Math.max(180, topRevenue.length * 34) }}><ResponsiveContainer>
              <BarChart data={topRevenue} layout="vertical" margin={{ top: 0, right: 56, bottom: 0, left: 0 }}>
                <CartesianGrid horizontal={false} stroke={GRID} />
                <XAxis type="number" tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={(v) => moneyCompact(Number(v))} />
                <YAxis type="category" dataKey="name" tick={AXIS_TICK} tickLine={false} axisLine={false} width={130} />
                <Tooltip cursor={{ fill: 'rgba(148,163,184,0.12)' }} content={<ChartTooltip format={(v) => money(v)} />} />
                <Bar dataKey="revenue" name={tr('Net revenue')} fill={SERIES[0]} radius={[0, 4, 4, 0]} maxBarSize={20} label={{ position: 'right', fill: '#475569', fontSize: 11, formatter: (v: unknown) => moneyCompact(Number(v)) }} />
              </BarChart>
            </ResponsiveContainer></div>
          )}
        </Card>

        <Card title={tr('Occupancy comparison')} subtitle={tr('Average utilisation in the period and occupancy right now')} actions={<InlineLegend items={[{ label: tr('Average'), color: SERIES[0] }, { label: tr('Now'), color: SERIES[1] }]} />}>
          {busy ? <Skeleton className="h-72" /> : occupancy.length === 0 ? <EmptyState title={tr('No facilities in scope')} /> : (
            <div style={{ height: Math.max(180, occupancy.length * 40) }}><ResponsiveContainer>
              <BarChart data={occupancy} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }} barGap={2}>
                <CartesianGrid horizontal={false} stroke={GRID} />
                <XAxis type="number" domain={[0, 100]} tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}%`} />
                <YAxis type="category" dataKey="name" tick={AXIS_TICK} tickLine={false} axisLine={false} width={130} />
                <Tooltip cursor={{ fill: 'rgba(148,163,184,0.12)' }} content={<ChartTooltip format={(v) => `${v.toFixed(1)}%`} />} />
                <Bar dataKey="utilisation" name={tr('Average')} fill={SERIES[0]} radius={[0, 4, 4, 0]} maxBarSize={12} />
                <Bar dataKey="now" name={tr('Now')} fill={SERIES[1]} radius={[0, 4, 4, 0]} maxBarSize={12} />
              </BarChart>
            </ResponsiveContainer></div>
          )}
        </Card>

        <Card title={tr('Utilisation trend')} subtitle={tr('Share of capacity in use')}>
          {busy ? <Skeleton className="h-56" /> : !data || data.series.every((p) => p.utilizationPercent == null) ? <EmptyState title={tr('No utilisation data')} /> : (
            <div className="h-56"><ResponsiveContainer>
              <LineChart data={data.series} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke={GRID} />
                <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} />
                <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={40} tickFormatter={(v) => `${v}%`} />
                <Tooltip content={<ChartTooltip format={(v) => `${v.toFixed(1)}%`} />} />
                <Line type="monotone" dataKey="utilizationPercent" name={tr('Utilisation')} stroke={SERIES[2]} strokeWidth={2} dot={false} connectNulls activeDot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer></div>
          )}
        </Card>

        <Card title={tr('Peak hours')} subtitle={tr('Entries by hour of day')} actions={<InlineLegend items={[{ label: tr('Entries'), color: SERIES[0] }, { label: tr('Exits'), color: SERIES[1] }]} />}>
          {busy ? <Skeleton className="h-56" /> : !data || data.hourly.every((h) => h.entries === 0 && h.exits === 0) ? <EmptyState title={tr('No entries in this period')} /> : (
            <div className="h-56"><ResponsiveContainer>
              <BarChart data={data.hourly} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2}>
                <CartesianGrid vertical={false} stroke={GRID} />
                <XAxis dataKey="hour" tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={(h) => hourLabel(Number(h))} interval={2} />
                <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={40} allowDecimals={false} />
                <Tooltip cursor={{ fill: 'rgba(148,163,184,0.12)' }} content={<ChartTooltip format={(v) => count(v)} labelFormat={(h) => hourLabel(Number(h))} />} />
                <Bar dataKey="entries" name={tr('Entries')} fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={14} />
                <Bar dataKey="exits" name={tr('Exits')} fill={SERIES[1]} radius={[4, 4, 0, 0]} maxBarSize={14} />
              </BarChart>
            </ResponsiveContainer></div>
          )}
        </Card>

        <Card title={tr('Vehicle mix')} subtitle={tr('Entries by category')}>
          {busy ? <Skeleton className="h-40" /> : !data || data.categoryMix.length === 0 ? <EmptyState title={tr('No entries in this period')} /> : (() => {
            const total = data.categoryMix.reduce((s, c) => s + c.entries, 0) || 1;
            return (
              <div className="space-y-3">
                <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full">
                  {data.categoryMix.map((c, i) => <div key={c.category} style={{ width: `${(c.entries / total) * 100}%`, background: SERIES[i % SERIES.length] }} title={`${VEHICLE_LABELS[c.category] ?? c.category}: ${count(c.entries)}`} />)}
                </div>
                <LegendList items={data.categoryMix.map((c, i) => ({ label: VEHICLE_LABELS[c.category] ?? c.category, color: SERIES[i % SERIES.length], value: count(c.entries), detail: `${((c.entries / total) * 100).toFixed(1)}%` }))} />
              </div>
            );
          })()}
        </Card>

        <Card title={tr('Payment methods')} subtitle={tr('Completed payments in the period')}>
          {busy ? <Skeleton className="h-40" /> : !data || data.paymentMix.length === 0 ? <EmptyState title={tr('No payments in this period')} /> : (() => {
            const total = data.paymentMix.reduce((s, c) => s + c.amount, 0) || 1;
            return (
              <div className="space-y-3">
                <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full">
                  {data.paymentMix.map((m, i) => <div key={m.method} style={{ width: `${(m.amount / total) * 100}%`, background: SERIES[i % SERIES.length] }} title={`${METHOD_LABELS[m.method] ?? m.method}: ${money(m.amount)}`} />)}
                </div>
                <LegendList items={data.paymentMix.map((m, i) => ({ label: `${METHOD_LABELS[m.method] ?? m.method} (${count(m.count)})`, color: SERIES[i % SERIES.length], value: moneyShort(m.amount), detail: `${((m.amount / total) * 100).toFixed(1)}%` }))} />
              </div>
            );
          })()}
        </Card>

        <Card title={tr('Facility registrations')} subtitle={tr('New facilities over time')}>
          {busy ? <Skeleton className="h-56" /> : !data || data.registrations.every((p) => p.count === 0) ? <EmptyState title={tr('No new facilities in this period')} /> : (
            <div className="h-56"><ResponsiveContainer>
              <BarChart data={data.registrations} margin={{ top: 16, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke={GRID} />
                <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} interval="preserveStartEnd" />
                <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={32} allowDecimals={false} />
                <Tooltip cursor={{ fill: 'rgba(148,163,184,0.12)' }} content={<ChartTooltip format={(v) => `${count(v)} facilities`} />} />
                <Bar dataKey="count" name={tr('Registrations')} fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer></div>
          )}
        </Card>

        <Card title={tr('Facilities by status')} subtitle={tr('Across the platform')}>
          {busy ? <Skeleton className="h-40" /> : !data ? null : (
            <LegendList items={(['ACTIVE', 'SUSPENDED', 'DEACTIVATED'] as const).map((s, i) => ({
              label: FACILITY_STATUS[s].label, color: [SERIES[2], SERIES[3], '#94a3b8'][i], value: count(data.facilitiesByStatus[s] ?? 0),
            })).concat(data.facilitiesByStatus.PENDING != null ? [{ label: tr('Pending approval'), color: SERIES[1], value: count(data.facilitiesByStatus.PENDING) }] : [])} />
          )}
        </Card>
      </div>

      <Card title={tr('Facility comparison')} subtitle={tr('Sorted by net revenue')} bodyClassName="p-0">
        {busy ? <div className="p-5"><Skeleton className="h-40" /></div> : comparison.length === 0 ? <EmptyState title={tr('No facilities in scope')} /> : (
          <div className="overflow-x-auto">
            <table className="data-table w-full text-sm">
              <thead>
                <tr><th className="px-5 py-2.5 font-medium">{tr('Facility')}</th><th className="px-5 py-2.5 text-right font-medium">{tr('Net revenue')}</th><th className="px-5 py-2.5 text-right font-medium">{tr('Entries')}</th><th className="px-5 py-2.5 text-right font-medium">{tr('Exits')}</th><th className="px-5 py-2.5 text-right font-medium">{tr('Avg stay')}</th><th className="px-5 py-2.5 text-right font-medium">{tr('Avg utilisation')}</th><th className="px-5 py-2.5 text-right font-medium">{tr('Now')}</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {comparison.map((f) => (
                  <tr key={f.facilityId}>
                    <td className="px-5 py-2.5"><span className="font-medium text-slate-900">{f.name}</span> <span className="text-xs text-slate-500">{f.code}{f.status !== 'ACTIVE' ? ` · ${FACILITY_STATUS[f.status].label}` : ''}</span></td>
                    <td className="px-5 py-2.5 text-right">{money(f.revenue)}</td>
                    <td className="px-5 py-2.5 text-right">{count(f.entries)}</td>
                    <td className="px-5 py-2.5 text-right">{count(f.exits)}</td>
                    <td className="px-5 py-2.5 text-right">{duration(f.averageDurationMinutes)}</td>
                    <td className="px-5 py-2.5 text-right">{f.averageUtilizationPercent.toFixed(1)}%</td>
                    <td className="px-5 py-2.5 text-right">{count(f.occupiedNow)} / {count(f.capacity)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
};
