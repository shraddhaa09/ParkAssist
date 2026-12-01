import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, ClipboardCheck, XCircle } from 'lucide-react';
import { platformApi } from '../../platform/api';
import type { PageResponse, Registration, RegistrationStatus } from '../../platform/types';
import { FACILITY_TYPE_LABELS, REGISTRATION_STATUS, SOURCE_LABELS } from '../../platform/labels';
import { getErrorMessage } from '../../api/client';
import { Banner, Button, Card, Dialog, EmptyState, Field, KeyValue, PageHeader, Segmented, Skeleton, StatusPill, Textarea, MinLengthHint } from '../../components/ui';
import { dateTime } from '../../lib/format';
import { tr, trNode } from '../../i18n';

const PAGE_SIZE = 20;

export const RegistrationsPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState<RegistrationStatus | ''>('PENDING');
  const [page, setPage] = useState(0);
  const [data, setData] = useState<PageResponse<Registration> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selected, setSelected] = useState<Registration | null>(null);
  const [decision, setDecision] = useState<'approve' | 'reject' | null>(null);
  const [note, setNote] = useState('');
  const [working, setWorking] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const load = useCallback(() => {
    platformApi.registrations(status, page, PAGE_SIZE).then((r) => { setData(r); setError(null); }).catch((err) => setError(getErrorMessage(err)));
  }, [status, page]);
  useEffect(() => { load(); }, [load]);

  // Deep link: /super-admin/registrations?review=<id>
  useEffect(() => {
    const id = params.get('review');
    if (!id) return;
    platformApi.registrations('', 0, 100).then((r) => {
      const found = r.items.find((x) => x.id === id);
      if (found) setSelected(found);
    }).catch(() => undefined);
  }, [params]);

  const close = () => {
    setSelected(null);
    setDecision(null);
    setNote('');
    setDialogError(null);
    if (params.get('review')) setParams({});
  };

  const decide = async () => {
    if (!selected || !decision) return;
    setWorking(true);
    setDialogError(null);
    try {
      const result = decision === 'approve'
        ? await platformApi.approveRegistration(selected.id, note.trim() || undefined)
        : await platformApi.rejectRegistration(selected.id, note.trim());
      setNotice(decision === 'approve'
        ? tr('{0} approved. Facility {1} and account {2} are active.', { 0: result.facilityName, 1: result.facilityCode, 2: result.adminUsername })
        : tr('{0} rejected.', { 0: result.facilityName }));
      close();
      load();
    } catch (err) {
      setDialogError(getErrorMessage(err));
    } finally {
      setWorking(false);
    }
  };

  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div className="space-y-6">
      <PageHeader title={tr('Registrations')} subtitle={tr('Facilities registered with invitation codes wait here. Nothing is created until you approve.')} />
      {notice && <Banner tone="success" onClose={() => setNotice(null)}>{notice}</Banner>}
      {error && <Banner tone="danger">{error}</Banner>}
      <Segmented<RegistrationStatus | ''> ariaLabel={tr('Status')} value={status} onChange={(v) => { setStatus(v); setPage(0); }}
        options={[{ value: 'PENDING', label: tr('Pending') }, { value: 'APPROVED', label: tr('Approved') }, { value: 'REJECTED', label: tr('Rejected') }, { value: '', label: tr('All') }]} />
      <Card bodyClassName="p-0">
        {!data ? <div className="space-y-2 p-5"><Skeleton className="h-12" /><Skeleton className="h-12" /></div> : data.items.length === 0 ? (
          <EmptyState icon={<ClipboardCheck className="h-6 w-6" />} title={status === 'PENDING' ? tr('No registrations waiting') : tr('No registrations')}>
            {status === 'PENDING' ? tr('Issue an invitation code to let a facility register itself.') : undefined}
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table w-full text-sm">
              <thead>
                <tr><th className="px-5 py-2.5 font-medium">{tr('Facility')}</th><th className="px-5 py-2.5 font-medium">{tr('Location')}</th><th className="px-5 py-2.5 font-medium">{tr('Administrator')}</th><th className="px-5 py-2.5 font-medium">{tr('Source')}</th><th className="px-5 py-2.5 font-medium">{tr('Submitted')}</th><th className="px-5 py-2.5 font-medium">{tr('Status')}</th><th /></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((r) => (
                  <tr key={r.id}>
                    <td className="px-5 py-3"><p className="font-medium text-slate-900">{r.facilityName}</p><p className="text-xs text-slate-500">{FACILITY_TYPE_LABELS[r.facilityType]}{r.invitationIntendedFor ? tr(' · for {0}', { 0: r.invitationIntendedFor }) : ''}</p></td>
                    <td className="px-5 py-3 text-slate-600">{[r.city, r.state].filter(Boolean).join(', ') || '—'}</td>
                    <td className="px-5 py-3 text-slate-600">{r.adminName}<span className="block text-xs text-slate-500">{r.adminUsername}</span></td>
                    <td className="px-5 py-3 text-slate-600">{SOURCE_LABELS[r.source]}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-slate-600">{dateTime(r.submittedAt)}</td>
                    <td className="px-5 py-3"><StatusPill tone={REGISTRATION_STATUS[r.status].tone}>{REGISTRATION_STATUS[r.status].label}</StatusPill></td>
                    <td className="px-5 py-3 text-right"><Button size="sm" variant={r.status === 'PENDING' ? 'primary' : 'secondary'} onClick={() => setSelected(r)}>{r.status === 'PENDING' ? tr('Review') : tr('View')}</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && data.total > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-sm text-slate-600">
            <span>{trNode('Page {0} of {1}', { 0: page + 1, 1: pages })}</span>
            <div className="flex gap-2"><Button size="sm" variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>{tr('Previous')}</Button><Button size="sm" variant="secondary" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>{tr('Next')}</Button></div>
          </div>
        )}
      </Card>

      <Dialog open={!!selected} wide title={selected?.facilityName ?? ''} description={selected ? tr('Submitted {0} · {1}', { 0: dateTime(selected.submittedAt), 1: SOURCE_LABELS[selected.source] }) : undefined} onClose={close}
        footer={selected?.status === 'PENDING' ? (decision ? (
          <>{decision === 'reject' && <MinLengthHint value={note} min={5} />}
            <Button variant="secondary" onClick={() => { setDecision(null); setDialogError(null); }}>{tr('Back')}</Button>
            <Button variant={decision === 'approve' ? 'success' : 'danger'} loading={working} disabled={decision === 'reject' && note.trim().length < 5} onClick={decide}>
              {decision === 'approve' ? tr('Approve and create') : tr('Reject registration')}
            </Button>
          </>
        ) : (
          <>
            <Button variant="danger" icon={<XCircle className="h-4 w-4" />} onClick={() => setDecision('reject')}>{tr('Reject')}</Button>
            <Button variant="success" icon={<CheckCircle2 className="h-4 w-4" />} onClick={() => setDecision('approve')}>{tr('Approve')}</Button>
          </>
        )) : <Button variant="secondary" onClick={close}>{tr('Close')}</Button>}>
        {selected && (
          <div className="space-y-4">
            {dialogError && <Banner tone="danger">{dialogError}</Banner>}
            <div className="grid gap-x-8 sm:grid-cols-2">
              <div>
                <KeyValue label={tr('Type')} value={FACILITY_TYPE_LABELS[selected.facilityType]} />
                <KeyValue label={tr('Address')} value={selected.address} />
                <KeyValue label={tr('City / state')} value={[selected.city, selected.state].filter(Boolean).join(', ') || '—'} />
                <KeyValue label={tr('Postal code')} value={selected.postalCode ?? '—'} />
                <KeyValue label={tr('Capacity / floors')} value={`${selected.declaredCapacity ?? '—'} / ${selected.floorCount ?? '—'}`} />
                <KeyValue label={tr('Hours')} value={selected.operatingHours ?? '—'} />
              </div>
              <div>
                <KeyValue label={tr('Administrator')} value={selected.adminName} />
                <KeyValue label={tr('Username')} value={selected.adminUsername} mono />
                <KeyValue label={tr('Phone')} value={selected.contactPhone ?? '—'} />
                <KeyValue label={tr('Email')} value={selected.contactEmail ?? '—'} />
                <KeyValue label={tr('Invitation for')} value={selected.invitationIntendedFor ?? '—'} />
                <KeyValue label={tr('Status')} value={<StatusPill tone={REGISTRATION_STATUS[selected.status].tone}>{REGISTRATION_STATUS[selected.status].label}</StatusPill>} />
              </div>
            </div>
            {selected.description && <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">{selected.description}</p>}
            {selected.status !== 'PENDING' && (
              <Banner tone={selected.status === 'APPROVED' ? 'success' : 'warning'}>
                {trNode('{0} {1} by {2}.', { 0: selected.status === 'APPROVED' ? tr('Approved') : tr('Rejected'), 1: selected.reviewedAt && dateTime(selected.reviewedAt), 2: selected.reviewedBy ?? 'system' })}{selected.reviewNote && <> “{selected.reviewNote}”</>}
                {selected.facilityId && <> <Link className="font-medium underline" to={`/super-admin/facilities/${selected.facilityId}`}>{tr('Open facility')}</Link></>}
              </Banner>
            )}
            {decision && (
              <Field label={decision === 'approve' ? tr('Note (optional)') : tr('Reason for rejection')} required={decision === 'reject'}
                hint={decision === 'approve' ? tr('Creates the facility and the administrator account with the password the applicant chose.') : tr('At least 5 characters. Recorded in the audit log.')}>
                {(id) => <Textarea id={id} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} autoFocus />}
              </Field>
            )}
          </div>
        )}
      </Dialog>
    </div>
  );
};
