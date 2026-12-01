import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Building2, ChevronRight, Plus, Search } from 'lucide-react';
import { platformApi } from '../../platform/api';
import type { FacilityStatus, FacilitySummary, PageResponse, Registration } from '../../platform/types';
import type { FacilityType } from '../../types';
import { FACILITY_STATUS, FACILITY_TYPE_LABELS, REGISTRATION_STATUS, SOURCE_LABELS } from '../../platform/labels';
import { getErrorMessage } from '../../api/client';
import { Banner, Button, Card, EmptyState, Input, PageHeader, ProgressBar, Select, Skeleton, StatusPill } from '../../components/ui';
import { count, dateOnly } from '../../lib/format';
import { tr, trNode } from '../../i18n';

type StatusFilter = FacilityStatus | 'PENDING' | 'REJECTED' | '';
const PAGE_SIZE = 15;

export const FacilitiesPage: React.FC = () => {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [type, setType] = useState<FacilityType | ''>('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [status, setStatus] = useState<StatusFilter>('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(0);
  const [options, setOptions] = useState<{ cities: string[]; states: string[] }>({ cities: [], states: [] });
  const [facilities, setFacilities] = useState<PageResponse<FacilitySummary> | null>(null);
  const [requests, setRequests] = useState<PageResponse<Registration> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const registrationView = status === 'PENDING' || status === 'REJECTED';

  useEffect(() => {
    platformApi.facilityFilters().then(setOptions).catch(() => undefined);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query), 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => setPage(0), [debounced, type, city, state, status, sort]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const load = registrationView
      ? platformApi.registrations(status as 'PENDING' | 'REJECTED', page, PAGE_SIZE).then((r) => { if (!cancelled) { setRequests(r); setFacilities(null); } })
      : platformApi.facilities({ q: debounced, type, city, state, status: status as FacilityStatus | '', sort, page, size: PAGE_SIZE })
          .then((r) => { if (!cancelled) { setFacilities(r); setRequests(null); } });
    load.then(() => !cancelled && setError(null)).catch((err) => !cancelled && setError(getErrorMessage(err))).finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [debounced, type, city, state, status, sort, page, registrationView]);

  const total = registrationView ? requests?.total ?? 0 : facilities?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtersActive = query || type || city || state || status;

  return (
    <div className="space-y-6">
      <PageHeader
        title={tr('Facilities')}
        subtitle={registrationView ? tr('{0} registration requests match', { 0: count(total) }) : tr('{0} facilities match', { 0: count(total) })}
        actions={<Button icon={<Plus className="h-4 w-4" />} onClick={() => navigate('/super-admin/facilities/new')}>{tr('Register facility')}</Button>}
      />

      <Card bodyClassName="p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input aria-label={tr('Search by name or code')} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tr('Search by name or code')} className="pl-9" disabled={registrationView} />
          </div>
          <Select aria-label={tr('Status')} className="w-40" value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)}>
            <option value="">{tr('All statuses')}</option>
            <option value="ACTIVE">{tr('Active')}</option>
            <option value="SUSPENDED">{tr('Suspended')}</option>
            <option value="DEACTIVATED">{tr('Deactivated')}</option>
            <option value="PENDING">{tr('Pending approval')}</option>
            <option value="REJECTED">{tr('Rejected')}</option>
          </Select>
          <Select aria-label={tr('Facility type')} className="w-36" value={type} onChange={(e) => setType(e.target.value as FacilityType | '')} disabled={registrationView}>
            <option value="">{tr('All types')}</option>
            {Object.entries(FACILITY_TYPE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </Select>
          <Select aria-label={tr('City')} className="w-36" value={city} onChange={(e) => setCity(e.target.value)} disabled={registrationView}>
            <option value="">{tr('All cities')}</option>
            {options.cities.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
          <Select aria-label={tr('State')} className="w-36" value={state} onChange={(e) => setState(e.target.value)} disabled={registrationView}>
            <option value="">{tr('All states')}</option>
            {options.states.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
          <Select aria-label={tr('Sort')} className="w-36" value={sort} onChange={(e) => setSort(e.target.value)} disabled={registrationView}>
            <option value="newest">{tr('Newest first')}</option>
            <option value="oldest">{tr('Oldest first')}</option>
            <option value="name">{tr('Name A–Z')}</option>
          </Select>
          {filtersActive && <Button variant="ghost" size="sm" onClick={() => { setQuery(''); setType(''); setCity(''); setState(''); setStatus(''); }}>{tr('Clear')}</Button>}
        </div>
      </Card>

      {error && <Banner tone="danger" title={tr('Facilities could not be loaded')}>{error}</Banner>}

      <Card bodyClassName="p-0">
        {loading && !facilities && !requests ? (
          <div className="space-y-2 p-5">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : registrationView ? (
          !requests || requests.items.length === 0 ? (
            <EmptyState icon={<Building2 className="h-6 w-6" />} title={tr('No {0} registrations', { 0: status === 'PENDING' ? 'pending' : 'rejected' })} />
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table w-full text-sm">
                <thead>
                  <tr><th className="px-5 py-2.5 font-medium">{tr('Facility')}</th><th className="px-5 py-2.5 font-medium">{tr('Location')}</th><th className="px-5 py-2.5 font-medium">{tr('Requested admin')}</th><th className="px-5 py-2.5 font-medium">{tr('Submitted')}</th><th className="px-5 py-2.5 font-medium">{tr('Status')}</th><th /></tr>
                </thead>
                <tbody className={`divide-y divide-slate-100 ${loading ? 'opacity-60' : ''}`}>
                  {requests.items.map((r) => (
                    <tr key={r.id}>
                      <td className="px-5 py-3"><p className="font-medium text-slate-900">{r.facilityName}</p><p className="text-xs text-slate-500">{FACILITY_TYPE_LABELS[r.facilityType]}</p></td>
                      <td className="px-5 py-3 text-slate-600">{[r.city, r.state].filter(Boolean).join(', ') || '—'}</td>
                      <td className="px-5 py-3 text-slate-600">{r.adminName}<span className="block text-xs text-slate-500">{r.adminUsername}</span></td>
                      <td className="px-5 py-3 text-slate-600">{dateOnly(r.submittedAt)}</td>
                      <td className="px-5 py-3"><StatusPill tone={REGISTRATION_STATUS[r.status].tone}>{REGISTRATION_STATUS[r.status].label}</StatusPill></td>
                      <td className="px-5 py-3 text-right"><Link to={`/super-admin/registrations?review=${r.id}`} className="text-sm font-medium text-brand-700 hover:underline">{tr('Open')}</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : !facilities || facilities.items.length === 0 ? (
          <EmptyState icon={<Building2 className="h-6 w-6" />} title={tr('No facilities found')} action={<Button variant="secondary" onClick={() => navigate('/super-admin/facilities/new')}>{tr('Register a facility')}</Button>}>
            {filtersActive ? tr('Try clearing a filter.') : tr('Register the first facility to get started.')}
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table w-full text-sm">
              <thead>
                <tr>
                  <th className="px-5 py-2.5 font-medium">{tr('Facility')}</th>
                  <th className="px-5 py-2.5 font-medium">{tr('Location')}</th>
                  <th className="px-5 py-2.5 font-medium">{tr('Administrators')}</th>
                  <th className="px-5 py-2.5 font-medium">{tr('Occupancy')}</th>
                  <th className="px-5 py-2.5 text-right font-medium">{tr('Active sessions')}</th>
                  <th className="px-5 py-2.5 font-medium">{tr('Registered')}</th>
                  <th className="px-5 py-2.5 font-medium">{tr('Status')}</th>
                  <th />
                </tr>
              </thead>
              <tbody className={`divide-y divide-slate-100 ${loading ? 'opacity-60' : ''}`}>
                {facilities.items.map((f) => (
                  <tr key={f.id} className="cursor-pointer" onClick={() => navigate(`/super-admin/facilities/${f.id}`)}>
                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-900">{f.name}</p>
                      <p className="text-xs text-slate-500"><span className="font-mono">{f.code ?? '—'}</span> · {FACILITY_TYPE_LABELS[f.facilityType]}</p>
                    </td>
                    <td className="px-5 py-3 text-slate-600">{[f.city, f.state].filter(Boolean).join(', ') || '—'}</td>
                    <td className="px-5 py-3 text-slate-600">
                      {f.admins.length === 0 ? <span className="text-amber-700">{tr('None assigned')}</span> : f.admins.slice(0, 2).map((a) => a.name).join(', ')}
                      {f.admins.length > 2 && <span className="text-xs text-slate-500"> +{f.admins.length - 2}</span>}
                    </td>
                    <td className="w-44 px-5 py-3">
                      {f.capacity === 0 ? <span className="text-xs text-slate-500">{tr('No spaces configured')}</span> : (
                        <>
                          <div className="mb-1 flex justify-between text-xs text-slate-600"><span>{count(f.occupied)} / {count(f.capacity)}</span><span>{f.occupancyPercent}%</span></div>
                          <ProgressBar value={f.occupied} max={f.capacity} tone={f.occupancyPercent >= 95 ? 'danger' : f.occupancyPercent >= 80 ? 'warning' : 'brand'} label={tr('{0} occupancy', { 0: f.name })} />
                        </>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums">{count(f.activeSessions)}</td>
                    <td className="px-5 py-3 text-slate-600">{dateOnly(f.createdAt)}<span className="block text-xs text-slate-500">{SOURCE_LABELS[f.registrationSource]}</span></td>
                    <td className="px-5 py-3"><StatusPill tone={FACILITY_STATUS[f.status].tone}>{FACILITY_STATUS[f.status].label}</StatusPill></td>
                    <td className="px-3 py-3 text-slate-400"><ChevronRight className="h-4 w-4" aria-hidden /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {total > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-sm text-slate-600">
            <span>{trNode('Page {0} of {1}', { 0: page + 1, 1: pages })}</span>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" disabled={page === 0 || loading} onClick={() => setPage(page - 1)}>{tr('Previous')}</Button>
              <Button size="sm" variant="secondary" disabled={page + 1 >= pages || loading} onClick={() => setPage(page + 1)}>{tr('Next')}</Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
};
