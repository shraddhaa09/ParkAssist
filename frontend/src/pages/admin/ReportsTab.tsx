import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Area,
  AreaChart,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  Clock,
  Download,
  Gauge,
  Hourglass,
  IndianRupee,
  LogIn,
  RefreshCw,
  Search,
  ShieldAlert,
  Table2,
  TrendingUp,
} from 'lucide-react';
import { reportApi } from '../../api/reportApi';
import { parkingApi } from '../../api/parkingApi';
import { getErrorMessage } from '../../api/client';
import type {
  AnalyticsQuery,
  AnalyticsResponse,
  Granularity,
  ParkingArea,
  ParkingSessionStatus,
  PaymentMethod,
  SessionReportResponse,
  VehicleCategory,
} from '../../types';
import { Banner, Button, Card, EmptyState, Input, Segmented, Select, Skeleton, StatCard, StatusPill } from '../../components/ui';
import { AXIS_TICK, ChartTooltip, EMPTY_FILL, GRID, InlineLegend, LegendList, NEUTRAL_FILL, SEQUENTIAL, SERIES } from '../../components/charts/theme';
import {
  METHOD_LABELS,
  VEHICLE_LABELS,
  browserTimeZone,
  count,
  dateTime,
  downloadCsv,
  duration,
  hourLabel,
  localIsoDate,
  money,
  moneyCompact,
  moneyShort,
} from '../../lib/format';
import { localized, tr, trNode } from '../../i18n';

type Preset = 'TODAY' | '7D' | '30D' | '90D' | 'CUSTOM';
const DAYS: Record<Exclude<Preset, 'CUSTOM'>, number> = { TODAY: 1, '7D': 7, '30D': 30, '90D': 90 };
const WEEKDAYS = localized(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
const CATEGORY_ORDER: VehicleCategory[] = ['FOUR_WHEELER', 'TWO_WHEELER', 'COMMERCIAL'];

const rangeFor = (preset: Exclude<Preset, 'CUSTOM'>) => {
  const to = new Date();
  const from = new Date();
  from.setDate(to.getDate() - (DAYS[preset] - 1));
  return { from: localIsoDate(from), to: localIsoDate(to) };
};

const pctChange = (current: number, previous: number) => (previous > 0 ? ((current - previous) / previous) * 100 : null);

const ChartCard: React.FC<{
  title: string;
  subtitle?: string;
  loading: boolean;
  empty: boolean;
  height?: number;
  legend?: React.ReactNode;
  table?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, subtitle, loading, empty, height = 260, legend, table, children }) => {
  const [showTable, setShowTable] = useState(false);
  return (
    <Card
      title={title}
      subtitle={subtitle}
      actions={
        table && !loading && !empty ? (
          <Button size="sm" variant="ghost" icon={showTable ? <BarChart3 className="h-4 w-4" /> : <Table2 className="h-4 w-4" />} onClick={() => setShowTable(!showTable)}>
            {showTable ? tr('Chart') : tr('Table')}
          </Button>
        ) : undefined
      }
    >
      {loading ? (
        <div style={{ height }}><Skeleton className="h-full w-full" /></div>
      ) : empty ? (
        <div style={{ minHeight: height }} className="flex items-center justify-center">
          <EmptyState icon={<BarChart3 className="h-6 w-6" />} title={tr('No activity in this period')}>
            {tr('Try a wider date range or clear a filter.')}
          </EmptyState>
        </div>
      ) : showTable && table ? (
        <div className="max-h-80 overflow-auto">{table}</div>
      ) : (
        <>
          {legend && <div className="mb-3">{legend}</div>}
          <div style={{ height }}>{children}</div>
        </>
      )}
    </Card>
  );
};

const SimpleTable: React.FC<{ head: string[]; rows: (string | number)[][]; alignRight?: number[] }> = ({ head, rows, alignRight = [] }) => (
  <table className="w-full text-sm">
    <thead className="sticky top-0 bg-white text-left text-xs text-slate-500">
      <tr>{head.map((h, i) => <th key={h} className={`py-1.5 pr-3 font-medium ${alignRight.includes(i) ? 'text-right' : ''}`}>{tr(h)}</th>)}</tr>
    </thead>
    <tbody className="divide-y divide-slate-100">
      {rows.map((row, r) => (
        <tr key={r}>{row.map((cell, i) => <td key={i} className={`py-1.5 pr-3 tabular-nums ${alignRight.includes(i) ? 'text-right' : ''}`}>{cell}</td>)}</tr>
      ))}
    </tbody>
  </table>
);

export const ReportsTab: React.FC = () => {
  const tz = useMemo(browserTimeZone, []);
  const [preset, setPreset] = useState<Preset>('30D');
  const [range, setRange] = useState(() => rangeFor('30D'));
  const [granularity, setGranularity] = useState<Granularity>('AUTO');
  const [areaId, setAreaId] = useState('');
  const [vehicleCategory, setVehicleCategory] = useState<VehicleCategory | ''>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>('');
  const [areas, setAreas] = useState<ParkingArea[]>([]);

  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [exporting, setExporting] = useState(false);

  const query: AnalyticsQuery = useMemo(
    () => ({ from: range.from, to: range.to, tz, granularity, areaId, vehicleCategory, paymentMethod }),
    [range, tz, granularity, areaId, vehicleCategory, paymentMethod],
  );

  useEffect(() => {
    parkingApi.listAreas().then(setAreas).catch(() => setAreas([]));
  }, []);

  useEffect(() => {
    if (range.from > range.to) {
      setError(tr('The start date must be on or before the end date.'));
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    reportApi
      .getAnalytics(query, controller.signal)
      .then((result) => setData(result))
      .catch((err) => {
        if (!controller.signal.aborted) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [query, reloadKey, range]);

  const choosePreset = (value: Preset) => {
    setPreset(value);
    if (value !== 'CUSTOM') setRange(rangeFor(value));
  };

  const k = data?.kpis;
  const noActivity = !!data && data.kpis.entries === 0 && data.kpis.exits === 0 && data.kpis.netRevenue === 0;
  const busy = loading && !data;

  const categoryData = useMemo(
    () => CATEGORY_ORDER.map((category, index) => {
      const row = data?.categoryMix.find((c) => c.category === category);
      return { name: VEHICLE_LABELS[category], entries: row?.entries ?? 0, revenue: row?.revenue ?? 0, color: SERIES[index] };
    }),
    [data],
  );
  const categoryTotal = categoryData.reduce((sum, c) => sum + c.entries, 0);
  const paymentTotal = (data?.paymentMix ?? []).reduce((sum, m) => sum + m.amount, 0);
  const heatMax = Math.max(1, ...(data?.heatmap.map((c) => c.entries) ?? [1]));

  const exportSummary = () => {
    if (!data) return;
    const rows: (string | number)[][] = [
      [tr('ParkAssist analytics'), `${data.filters.from} to ${data.filters.to}`, data.filters.timezone],
      [],
      ['Metric', 'Value'],
      [tr('Net revenue (INR)'), data.kpis.netRevenue],
      [tr('Gross revenue (INR)'), data.kpis.grossRevenue],
      [tr('Refunds (INR)'), data.kpis.refunds],
      ['Transactions', data.kpis.transactions],
      ['Entries', data.kpis.entries],
      ['Exits', data.kpis.exits],
      [tr('Average stay (minutes)'), data.kpis.averageDurationMinutes],
      [tr('Pending verification (INR)'), data.kpis.pendingVerificationAmount],
      [tr('Waived at override exits (INR)'), data.kpis.waivedAmount],
      [],
      ['Period', tr('Revenue (INR)'), 'Transactions', 'Entries', 'Exits'],
      ...data.series.map((p) => [p.bucketStart, p.revenue, p.transactions, p.entries, p.exits]),
      [],
      ['Area', 'Sessions', tr('Revenue (INR)'), tr('Avg stay (min)'), tr('Utilisation now (%)')],
      ...data.areaPerformance.map((a) => [a.areaName, a.sessions, a.revenue, a.averageDurationMinutes, a.utilizationNow]),
      [],
      [tr('Payment method'), 'Payments', tr('Amount (INR)')],
      ...data.paymentMix.map((m) => [METHOD_LABELS[m.method], m.count, m.amount]),
    ];
    downloadCsv(`parkassist-summary-${data.filters.from}-to-${data.filters.to}.csv`, rows);
  };

  const exportSessions = async () => {
    setExporting(true);
    try {
      const all: SessionReportResponse['items'] = [];
      for (let page = 0; page < 20; page++) {
        const res = await reportApi.getSessions({ ...query, page, size: 5000 });
        all.push(...res.items);
        if (all.length >= res.total || res.items.length === 0) break;
      }
      downloadCsv(`parkassist-sessions-${range.from}-to-${range.to}.csv`, [
        ['Ticket', 'Registration', 'Vehicle', 'EV', 'Area', 'Slot', 'Entry', 'Exit', tr('Duration (min)'), 'Status', tr('Charge (INR)'), tr('Paid (INR)'), tr('Waived (INR)'), 'Methods'],
        ...all.map((r) => [r.ticketNumber, r.licensePlate, VEHICLE_LABELS[r.vehicleCategory], r.electric ? 'Yes' : 'No', r.areaName, r.slotNumber, r.entryTime, r.exitTime, r.durationMinutes, r.status, r.charge, r.paid, r.waived, r.paymentMethods]),
      ]);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{tr('Reports & analytics')}</h2>
          <p className="text-sm text-slate-500">
            {data ? tr('{0} to {1} · {2} · grouped by {3}', { 0: data.filters.from, 1: data.filters.to, 2: data.filters.timezone, 3: tr(data.filters.granularity.toLowerCase()) }) : tr('Loading…')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" icon={<RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />} onClick={() => setReloadKey((n) => n + 1)}>
            {tr('Refresh')}
          </Button>
          <Button variant="secondary" size="sm" icon={<Download className="h-4 w-4" />} disabled={!data} onClick={exportSummary}>{tr('Summary CSV')}</Button>
          <Button variant="secondary" size="sm" icon={<Download className="h-4 w-4" />} loading={exporting} disabled={!data} onClick={exportSessions}>{tr('Sessions CSV')}</Button>
        </div>
      </div>

      {/* Filters: one row above the charts */}
      <Card bodyClassName="p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <p className="mb-1.5 text-xs font-semibold text-slate-700">{tr('Period')}</p>
            <Segmented<Preset>
              size="sm"
              ariaLabel={tr('Period')}
              value={preset}
              onChange={choosePreset}
              options={[
                { value: 'TODAY', label: tr('Today') },
                { value: '7D', label: tr('7 days') },
                { value: '30D', label: tr('30 days') },
                { value: '90D', label: tr('90 days') },
                { value: 'CUSTOM', label: tr('Custom') },
              ]}
            />
          </div>
          {preset === 'CUSTOM' && (
            <div className="flex items-end gap-2">
              <label className="text-xs font-semibold text-slate-700">{tr('From')}
                <Input type="date" className="mt-1.5 h-9 w-40" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })} />
              </label>
              <label className="text-xs font-semibold text-slate-700">{tr('To')}
                <Input type="date" className="mt-1.5 h-9 w-40" value={range.to} min={range.from} max={localIsoDate(new Date())} onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })} />
              </label>
            </div>
          )}
          <label className="text-xs font-semibold text-slate-700">{tr('Group by')}
            <Select className="mt-1.5 h-9 w-32" value={granularity} onChange={(e) => setGranularity(e.target.value as Granularity)}>
              <option value="AUTO">{tr('Auto')}</option>
              <option value="DAY">{tr('Day')}</option>
              <option value="WEEK">{tr('Week')}</option>
              <option value="MONTH">{tr('Month')}</option>
            </Select>
          </label>
          <label className="text-xs font-semibold text-slate-700">{tr('Area')}
            <Select className="mt-1.5 h-9 w-44" value={areaId} onChange={(e) => setAreaId(e.target.value)}>
              <option value="">{tr('All areas')}</option>
              {areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}
            </Select>
          </label>
          <label className="text-xs font-semibold text-slate-700">{tr('Vehicle')}
            <Select className="mt-1.5 h-9 w-36" value={vehicleCategory} onChange={(e) => setVehicleCategory(e.target.value as VehicleCategory | '')}>
              <option value="">{tr('All vehicles')}</option>
              {CATEGORY_ORDER.map((c) => <option key={c} value={c}>{VEHICLE_LABELS[c]}</option>)}
            </Select>
          </label>
          <label className="text-xs font-semibold text-slate-700">{tr('Payment')}
            <Select className="mt-1.5 h-9 w-36" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod | '')}>
              <option value="">{tr('All methods')}</option>
              {(Object.keys(METHOD_LABELS) as PaymentMethod[]).map((m) => <option key={m} value={m}>{METHOD_LABELS[m]}</option>)}
            </Select>
          </label>
          {(areaId || vehicleCategory || paymentMethod) && (
            <Button size="sm" variant="ghost" onClick={() => { setAreaId(''); setVehicleCategory(''); setPaymentMethod(''); }}>{tr('Clear filters')}</Button>
          )}
        </div>
      </Card>

      {error && (
        <Banner tone="danger" title={tr('Analytics could not be loaded')} action={<Button size="sm" variant="secondary" onClick={() => setReloadKey((n) => n + 1)}>{tr('Retry')}</Button>}>
          {error}
        </Banner>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard
          label={tr('Net revenue')}
          icon={<IndianRupee className="h-4 w-4" />}
          tone="success"
          loading={busy}
          value={moneyShort(k?.netRevenue)}
          delta={k ? (() => { const v = pctChange(k.netRevenue, k.previousNetRevenue); return v == null ? null : { value: v, label: tr('vs prior period') }; })() : null}
          hint={k ? tr('{0} payments', { 0: count(k.transactions) }) : undefined}
        />
        <StatCard
          label={tr('Vehicles entered')}
          icon={<LogIn className="h-4 w-4" />}
          tone="info"
          loading={busy}
          value={count(k?.entries)}
          delta={k ? (() => { const v = pctChange(k.entries, k.previousEntries); return v == null ? null : { value: v, label: tr('vs prior period') }; })() : null}
          hint={k ? tr('{0} exits', { 0: count(k.exits) }) : undefined}
        />
        <StatCard label={tr('Average stay')} icon={<Clock className="h-4 w-4" />} loading={busy} value={duration(k?.averageDurationMinutes)} hint={k ? tr('{0} per exit', { 0: money(k.averageRevenuePerExit) }) : undefined} />
        <StatCard
          label={tr('Occupancy now')}
          icon={<Gauge className="h-4 w-4" />}
          tone={k && k.occupancyNowPercent >= 90 ? 'danger' : k && k.occupancyNowPercent >= 75 ? 'warning' : 'neutral'}
          loading={busy}
          value={`${k?.occupancyNowPercent ?? 0}%`}
          hint={k ? tr('{0} of {1} spaces · {2} parked', { 0: count(k.occupiedNow), 1: count(k.capacity), 2: count(k.activeNow) }) : undefined}
        />
        <StatCard label={tr('Peak entry hour')} icon={<TrendingUp className="h-4 w-4" />} loading={busy} value={k?.peakHour != null ? `${hourLabel(k.peakHour)}–${hourLabel((k.peakHour + 1) % 24)}` : '—'} hint={tr('Most arrivals in this period')} />
        <StatCard label={tr('Gross / refunds')} icon={<IndianRupee className="h-4 w-4" />} loading={busy} value={moneyShort(k?.grossRevenue)} hint={k ? tr('{0} refunded', { 0: money(k.refunds) }) : undefined} />
        <StatCard
          label={tr('Awaiting verification')}
          icon={<Hourglass className="h-4 w-4" />}
          tone={k && k.pendingVerificationCount > 0 ? 'warning' : 'neutral'}
          loading={busy}
          value={money(k?.pendingVerificationAmount)}
          hint={k ? (k.pendingVerificationCount === 1 ? tr('1 bank transfer · not counted as revenue') : tr('{0} bank transfers · not counted as revenue', { 0: count(k.pendingVerificationCount) })) : undefined}
        />
        <StatCard
          label={tr('Waived at override')}
          icon={<ShieldAlert className="h-4 w-4" />}
          tone={k && k.overrideExits > 0 ? 'danger' : 'neutral'}
          loading={busy}
          value={money(k?.waivedAmount)}
          hint={k ? (k.overrideExits === 1 ? tr('1 admin-authorised exit') : tr('{0} admin-authorised exits', { 0: count(k.overrideExits) })) : undefined}
        />
      </div>

      {/* Revenue and traffic over time */}
      <div className="grid gap-6 xl:grid-cols-2">
        <ChartCard
          title={tr('Revenue')}
          subtitle={tr('Settled payments minus refunds')}
          loading={busy}
          empty={noActivity}
          table={data && <SimpleTable head={['Period', 'Revenue', 'Payments']} alignRight={[1, 2]} rows={data.series.map((p) => [p.label, money(p.revenue), p.transactions])} />}
        >
          <ResponsiveContainer>
            <BarChart data={data?.series} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barCategoryGap="20%">
              <CartesianGrid vertical={false} stroke={GRID} />
              <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={16} />
              <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={56} tickFormatter={(v) => moneyCompact(v)} />
              <Tooltip cursor={{ fill: 'rgba(148,163,184,0.12)' }} content={<ChartTooltip format={(v, key) => (key === 'revenue' ? money(v) : count(v))} />} />
              <Bar dataKey="revenue" name={tr('Revenue')} fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={36} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title={tr('Vehicle traffic')}
          subtitle={tr('Entries and exits')}
          loading={busy}
          empty={noActivity}
          legend={<InlineLegend items={[{ label: tr('Entries'), color: SERIES[0] }, { label: tr('Exits'), color: SERIES[1] }]} />}
          table={data && <SimpleTable head={['Period', 'Entries', 'Exits']} alignRight={[1, 2]} rows={data.series.map((p) => [p.label, p.entries, p.exits])} />}
        >
          <ResponsiveContainer>
            <LineChart data={data?.series} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke={GRID} />
              <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={16} />
              <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={40} allowDecimals={false} />
              <Tooltip content={<ChartTooltip format={(v) => count(v)} />} />
              <Line type="monotone" dataKey="entries" name={tr('Entries')} stroke={SERIES[0]} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} />
              <Line type="monotone" dataKey="exits" name={tr('Exits')} stroke={SERIES[1]} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Occupancy and mix */}
      <div className="grid gap-6 xl:grid-cols-3">
        <ChartCard
          title={tr('Occupancy by area')}
          subtitle={tr('Right now')}
          loading={busy}
          empty={!data || data.occupancyByArea.length === 0}
          height={Math.max(160, (data?.occupancyByArea.length ?? 3) * 44)}
          legend={<InlineLegend items={[{ label: tr('Occupied'), color: SERIES[0] }, { label: tr('On hold'), color: SERIES[3] }, { label: tr('Blocked'), color: NEUTRAL_FILL }, { label: tr('Free'), color: EMPTY_FILL }]} />}
          table={data && <SimpleTable head={['Area', 'Occupied', 'Held', 'Blocked', 'Free', 'Use']} alignRight={[1, 2, 3, 4, 5]} rows={data.occupancyByArea.map((a) => [a.areaName, a.occupied, a.held, a.blocked, a.available, `${a.utilization}%`])} />}
        >
          <ResponsiveContainer>
            <BarChart data={data?.occupancyByArea} layout="vertical" margin={{ top: 0, right: 8, bottom: 0, left: 0 }} barCategoryGap="28%">
              <XAxis type="number" hide allowDecimals={false} />
              <YAxis type="category" dataKey="areaName" tick={AXIS_TICK} tickLine={false} axisLine={false} width={110} />
              <Tooltip cursor={{ fill: 'rgba(148,163,184,0.12)' }} content={<ChartTooltip format={(v) => `${count(v)} spaces`} />} />
              <Bar dataKey="occupied" name={tr('Occupied')} stackId="a" fill={SERIES[0]} stroke="#fff" strokeWidth={2} />
              <Bar dataKey="held" name={tr('On hold')} stackId="a" fill={SERIES[3]} stroke="#fff" strokeWidth={2} />
              <Bar dataKey="blocked" name={tr('Blocked')} stackId="a" fill={NEUTRAL_FILL} stroke="#fff" strokeWidth={2} />
              <Bar dataKey="available" name={tr('Free')} stackId="a" fill={EMPTY_FILL} stroke="#fff" strokeWidth={2} radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <Card title={tr('Vehicle mix')} subtitle={tr('Entries by vehicle type')}>
          {busy ? <Skeleton className="h-56" /> : categoryTotal === 0 ? (
            <EmptyState title={tr('No entries in this period')} />
          ) : (
            <div className="flex flex-col items-center gap-4 sm:flex-row xl:flex-col 2xl:flex-row">
              <div className="h-40 w-40 shrink-0">
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={categoryData} dataKey="entries" nameKey="name" innerRadius="62%" outerRadius="100%" paddingAngle={1.5} stroke="#fff" strokeWidth={2}>
                      {categoryData.map((c) => <Cell key={c.name} fill={c.color} />)}
                    </Pie>
                    <Tooltip content={<ChartTooltip format={(v) => `${count(v)} vehicles`} />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="w-full">
                <LegendList items={categoryData.map((c) => ({ label: c.name, color: c.color, value: count(c.entries), detail: `${Math.round((c.entries / categoryTotal) * 100)}%` }))} />
                <p className="mt-3 border-t border-slate-100 pt-2 text-xs text-slate-500">{trNode('Revenue: {0}', { 0: categoryData.map((c) => `${c.name} ${moneyShort(c.revenue)}`).join(' · ') })}
                </p>
              </div>
            </div>
          )}
        </Card>

        <Card title={tr('Payment methods')} subtitle={tr('Share of settled revenue')}>
          {busy ? <Skeleton className="h-56" /> : !data || data.paymentMix.length === 0 ? (
            <EmptyState title={tr('No payments in this period')} />
          ) : (
            <ul className="space-y-3">
              {data.paymentMix.map((m) => {
                const share = paymentTotal > 0 ? (m.amount / paymentTotal) * 100 : 0;
                return (
                  <li key={m.method}>
                    <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                      <span className="font-medium text-slate-800">{METHOD_LABELS[m.method]}</span>
                      <span className="tabular-nums text-slate-900"><span className="font-semibold">{moneyShort(m.amount)}</span> <span className="text-xs text-slate-500">· {share.toFixed(0)}% · {count(m.count)}</span></span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100" title={`${METHOD_LABELS[m.method]}: ${money(m.amount)}`}>
                      <div className="h-2 rounded-full" style={{ width: `${share}%`, background: SERIES[0] }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {/* Usage patterns */}
      <div className="grid gap-6 xl:grid-cols-2">
        <ChartCard
          title={tr('Arrivals and departures by hour')}
          subtitle={tr('Total over the selected period')}
          loading={busy}
          empty={noActivity}
          legend={<InlineLegend items={[{ label: tr('Entries'), color: SERIES[0] }, { label: tr('Exits'), color: SERIES[1] }]} />}
          table={data && <SimpleTable head={['Hour', 'Entries', 'Exits', tr('Avg parked')]} alignRight={[1, 2, 3]} rows={data.hourly.map((h) => [hourLabel(h.hour), h.entries, h.exits, h.averageOccupancy])} />}
        >
          <ResponsiveContainer>
            <BarChart data={data?.hourly} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barGap={2} barCategoryGap="18%">
              <CartesianGrid vertical={false} stroke={GRID} />
              <XAxis dataKey="hour" tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={hourLabel} interval={2} />
              <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={40} allowDecimals={false} />
              <Tooltip cursor={{ fill: 'rgba(148,163,184,0.12)' }} content={<ChartTooltip labelFormat={(l) => `${hourLabel(Number(l))}–${hourLabel((Number(l) + 1) % 24)}`} format={(v) => count(v)} />} />
              <Bar dataKey="entries" name={tr('Entries')} fill={SERIES[0]} radius={[4, 4, 0, 0]} />
              <Bar dataKey="exits" name={tr('Exits')} fill={SERIES[1]} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title={tr('Average vehicles parked by hour')} subtitle={tr('Typical occupancy across the day')} loading={busy} empty={noActivity}>
          <ResponsiveContainer>
            <AreaChart data={data?.hourly} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id="occFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={SERIES[0]} stopOpacity={0.25} />
                  <stop offset="100%" stopColor={SERIES[0]} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke={GRID} />
              <XAxis dataKey="hour" tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={hourLabel} interval={2} />
              <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={40} />
              <Tooltip content={<ChartTooltip labelFormat={(l) => hourLabel(Number(l))} format={(v) => `${v} vehicles`} />} />
              <Area type="monotone" dataKey="averageOccupancy" name={tr('Avg parked')} stroke={SERIES[0]} strokeWidth={2} fill="url(#occFill)" activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card title={tr('Busiest times')} subtitle={tr('Entries by weekday and hour')} className="xl:col-span-2">
          {busy ? <Skeleton className="h-56" /> : noActivity ? (
            <EmptyState title={tr('No entries in this period')} />
          ) : (
            <div className="overflow-x-auto">
              <div className="min-w-[620px]">
                <div className="grid grid-cols-[40px_repeat(24,minmax(0,1fr))] gap-[2px]">
                  <span />
                  {Array.from({ length: 24 }, (_, h) => (
                    <span key={h} className="text-center text-[10px] text-slate-500">{h % 3 === 0 ? hourLabel(h) : ''}</span>
                  ))}
                  {WEEKDAYS.map((day, d) => (
                    <React.Fragment key={day}>
                      <span className="pr-1 text-right text-xs leading-6 text-slate-500">{day}</span>
                      {Array.from({ length: 24 }, (_, h) => {
                        const cell = data?.heatmap.find((c) => c.dayOfWeek === d + 1 && c.hour === h);
                        const value = cell?.entries ?? 0;
                        const step = value === 0 ? 0 : Math.min(SEQUENTIAL.length - 1, 1 + Math.floor((value / heatMax) * (SEQUENTIAL.length - 2)));
                        return (
                          <span
                            key={h}
                            title={tr('{0} {1}–{2}: {3} entries', { 0: day, 1: hourLabel(h), 2: hourLabel((h + 1) % 24), 3: value })}
                            className="h-6 rounded-[3px] outline-offset-1 hover:outline hover:outline-2 hover:outline-slate-900"
                            style={{ background: SEQUENTIAL[step] }}
                          />
                        );
                      })}
                    </React.Fragment>
                  ))}
                </div>
                <div className="mt-3 flex items-center justify-end gap-1 text-[11px] text-slate-500">
                  {tr('Fewer')}
                  {SEQUENTIAL.map((color) => <span key={color} className="h-3 w-5 rounded-sm" style={{ background: color }} />)}
                  {tr('More')}
                </div>
              </div>
            </div>
          )}
        </Card>

        <ChartCard
          title={tr('Length of stay')}
          subtitle={tr('Completed visits')}
          loading={busy}
          empty={noActivity}
          table={data && <SimpleTable head={['Stay', 'Visits']} alignRight={[1]} rows={data.durationDistribution.map((b) => [b.label, b.sessions])} />}
        >
          <ResponsiveContainer>
            <BarChart data={data?.durationDistribution} margin={{ top: 16, right: 4, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke={GRID} />
              <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} />
              <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={40} allowDecimals={false} />
              <Tooltip cursor={{ fill: 'rgba(148,163,184,0.12)' }} content={<ChartTooltip format={(v) => `${count(v)} visits`} />} />
              <Bar dataKey="sessions" name={tr('Visits')} fill={SERIES[0]} radius={[4, 4, 0, 0]} label={{ position: 'top', fill: '#475569', fontSize: 11 }} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <Card title={tr('Area performance')} subtitle={tr('Sessions and revenue by parking area in the selected period')} bodyClassName="p-0">
        {busy ? <div className="p-5"><Skeleton className="h-32" /></div> : !data || data.areaPerformance.length === 0 ? (
          <EmptyState title={tr('No parking areas')} />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table w-full text-sm">
              <thead>
                <tr>
                  <th className="px-5 py-2 font-medium">{tr('Area')}</th>
                  <th className="px-5 py-2 text-right font-medium">{tr('Sessions')}</th>
                  <th className="px-5 py-2 font-medium">{tr('Revenue')}</th>
                  <th className="px-5 py-2 text-right font-medium">{tr('Avg stay')}</th>
                  <th className="px-5 py-2 text-right font-medium">{tr('In use now')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(() => {
                  const max = Math.max(1, ...data.areaPerformance.map((a) => a.revenue));
                  return data.areaPerformance.map((area) => (
                    <tr key={area.areaId}>
                      <td className="px-5 py-2.5 font-medium text-slate-900">{area.areaName}</td>
                      <td className="px-5 py-2.5 text-right tabular-nums">{count(area.sessions)}</td>
                      <td className="px-5 py-2.5">
                        <div className="flex items-center gap-3">
                          <div className="h-2 w-32 rounded-full bg-slate-100"><div className="h-2 rounded-full" style={{ width: `${(area.revenue / max) * 100}%`, background: SERIES[0] }} /></div>
                          <span className="tabular-nums">{money(area.revenue)}</span>
                        </div>
                      </td>
                      <td className="px-5 py-2.5 text-right tabular-nums">{duration(area.averageDurationMinutes)}</td>
                      <td className="px-5 py-2.5 text-right tabular-nums">{area.utilizationNow}%</td>
                    </tr>
                  ));
                })()}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <SessionsTable query={query} />
    </div>
  );
};

const SessionsTable: React.FC<{ query: AnalyticsQuery }> = ({ query }) => {
  const [status, setStatus] = useState<ParkingSessionStatus | ''>('');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState<SessionReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const size = 25;
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setDebounced(search), 300);
    return () => window.clearTimeout(timer.current);
  }, [search]);

  useEffect(() => setPage(0), [query, status, debounced]);

  const load = useCallback((signal: AbortSignal) => {
    setLoading(true);
    reportApi
      .getSessions({ ...query, status, search: debounced, page, size }, signal)
      .then((res) => { setData(res); setError(null); })
      .catch((err) => { if (!signal.aborted) setError(getErrorMessage(err)); })
      .finally(() => { if (!signal.aborted) setLoading(false); });
  }, [query, status, debounced, page]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const pages = data ? Math.max(1, Math.ceil(data.total / size)) : 1;

  return (
    <Card
      title={tr('Parking sessions')}
      subtitle={data ? tr('{0} sessions match the filters above', { 0: count(data.total) }) : undefined}
      bodyClassName="p-0"
      actions={
        <div className="flex flex-wrap gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input aria-label={tr('Search ticket or registration')} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tr('Ticket or registration')} className="h-9 w-52 pl-8" />
          </div>
          <Select aria-label={tr('Session status')} className="h-9 w-32" value={status} onChange={(e) => setStatus(e.target.value as ParkingSessionStatus | '')}>
            <option value="">{tr('All')}</option>
            <option value="ACTIVE">{tr('Parked')}</option>
            <option value="COMPLETED">{tr('Exited')}</option>
          </Select>
        </div>
      }
    >
      {error && <div className="p-4"><Banner tone="danger">{error}</Banner></div>}
      <div className="overflow-x-auto">
        <table className="data-table w-full text-sm">
          <thead>
            <tr>
              <th className="px-5 py-2 font-medium">{tr('Vehicle')}</th>
              <th className="px-5 py-2 font-medium">{tr('Location')}</th>
              <th className="px-5 py-2 font-medium">{tr('Entry')}</th>
              <th className="px-5 py-2 font-medium">{tr('Exit')}</th>
              <th className="px-5 py-2 text-right font-medium">{tr('Stay')}</th>
              <th className="px-5 py-2 text-right font-medium">{tr('Charge')}</th>
              <th className="px-5 py-2 text-right font-medium">{tr('Paid')}</th>
              <th className="px-5 py-2 font-medium">{tr('Status')}</th>
            </tr>
          </thead>
          <tbody className={`divide-y divide-slate-100 ${loading ? 'opacity-60' : ''}`}>
            {data?.items.map((row) => (
              <tr key={row.sessionId}>
                <td className="px-5 py-2.5">
                  <span className="font-mono font-semibold text-slate-900">{row.licensePlate ?? '—'}</span>
                  <span className="block font-mono text-xs text-slate-500">{row.ticketNumber}</span>
                </td>
                <td className="px-5 py-2.5 text-slate-700">{row.areaName}{row.slotNumber && <span className="text-slate-500"> · {row.slotNumber}</span>}<span className="block text-xs text-slate-500">{VEHICLE_LABELS[row.vehicleCategory]}{row.electric ? tr(' · EV') : ''}</span></td>
                <td className="px-5 py-2.5 whitespace-nowrap text-slate-700">{dateTime(row.entryTime)}</td>
                <td className="px-5 py-2.5 whitespace-nowrap text-slate-700">{row.exitTime ? dateTime(row.exitTime) : '—'}</td>
                <td className="px-5 py-2.5 text-right tabular-nums">{duration(row.durationMinutes)}</td>
                <td className="px-5 py-2.5 text-right tabular-nums">{row.charge != null ? money(row.charge) : '—'}</td>
                <td className="px-5 py-2.5 text-right tabular-nums">{money(row.paid)}{row.paymentMethods && <span className="block text-xs text-slate-500">{row.paymentMethods.split(' + ').map((m) => METHOD_LABELS[m as PaymentMethod] ?? m).join(' + ')}</span>}</td>
                <td className="px-5 py-2.5">
                  {row.overridden ? <StatusPill tone="danger">{tr('Override')}</StatusPill> : row.status === 'ACTIVE' ? <StatusPill tone="info">{tr('Parked')}</StatusPill> : <StatusPill tone="success">{tr('Exited')}</StatusPill>}
                </td>
              </tr>
            ))}
            {data && data.items.length === 0 && (
              <tr><td colSpan={8}><EmptyState title={tr('No sessions found')}>{tr('Change the search or filters.')}</EmptyState></td></tr>
            )}
          </tbody>
        </table>
      </div>
      {data && data.total > size && (
        <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-sm text-slate-600">
          <span>{trNode('Page {0} of {1}', { 0: page + 1, 1: pages })}</span>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" disabled={page === 0 || loading} onClick={() => setPage(page - 1)}>{tr('Previous')}</Button>
            <Button size="sm" variant="secondary" disabled={page + 1 >= pages || loading} onClick={() => setPage(page + 1)}>{tr('Next')}</Button>
          </div>
        </div>
      )}
    </Card>
  );
};
