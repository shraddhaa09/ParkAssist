import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bike, Car, CheckCircle2, Clock, Info, LogIn, MapPin, ShieldAlert, Sparkles, Truck, Zap } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { entryApi } from '../../api/entryApi';
import { parkingApi } from '../../api/parkingApi';
import { paymentApi } from '../../api/paymentApi';
import { getErrorMessage } from '../../api/client';
import type {
  AllocationCandidate,
  AllocationResponse,
  AvailablePaymentMethod,
  EntryResponse,
  ParkingFeature,
  PaymentMethod,
  RequirementPreference,
  VehicleCategory,
} from '../../types';
import { Navbar } from '../../components/common/Navbar';
import { TicketCard } from '../../components/ticket/TicketCard';
import { AvailabilityPanel } from '../../components/live/AvailabilityPanel';
import { PaymentMethodPicker, referenceError } from '../../components/payment/PaymentMethodPicker';
import { useLiveAvailability } from '../../hooks/useLiveAvailability';
import { Banner, Button, Card, Field, Input, PageHeader, Segmented, Select, Skeleton, StatusPill, Toggle } from '../../components/ui';
import { VEHICLE_LABELS, money, plateError, timeOnly } from '../../lib/format';
import { localized } from '../../i18n';
import { tr, trNode } from '../../i18n';

interface RecentEntry {
  ticketNumber: string;
  licensePlate: string;
  location: string;
  category: VehicleCategory;
  time: string;
}

interface PendingHold {
  assignmentId: string;
  plateKey: string;
  candidate: AllocationCandidate;
  expiresAt: string;
}

const CATEGORY_OPTIONS: { value: VehicleCategory; label: string; icon: React.ReactNode }[] = localized([
  { value: 'TWO_WHEELER', label: '2-wheeler', icon: <Bike className="h-4 w-4" aria-hidden /> },
  { value: 'FOUR_WHEELER', label: '4-wheeler', icon: <Car className="h-4 w-4" aria-hidden /> },
  { value: 'COMMERCIAL', label: 'Commercial', icon: <Truck className="h-4 w-4" aria-hidden /> },
]);

const plateKey = (plate: string) => plate.toUpperCase().replace(/[^A-Z0-9]/g, '');

export const EntryStaffDashboard: React.FC = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const plateRef = useRef<HTMLInputElement>(null);

  const [plate, setPlate] = useState('');
  const [plateTouched, setPlateTouched] = useState(false);
  const [category, setCategory] = useState<VehicleCategory>('FOUR_WHEELER');
  const [electric, setElectric] = useState(false);
  const [preference, setPreference] = useState<RequirementPreference>('ANY');
  const [featureId, setFeatureId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null);
  const [reference, setReference] = useState('');
  const [referenceTouched, setReferenceTouched] = useState(false);

  const [features, setFeatures] = useState<ParkingFeature[]>([]);
  const [methods, setMethods] = useState<AvailablePaymentMethod[]>([]);
  const [preview, setPreview] = useState<AllocationResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issued, setIssued] = useState<EntryResponse | null>(null);
  const [recent, setRecent] = useState<RecentEntry[]>([]);
  const pendingHold = useRef<PendingHold | null>(null);
  const [previewTick, setPreviewTick] = useState(0);

  const live = useLiveAvailability((event) => {
    if (['VEHICLE_ENTERED', 'VEHICLE_EXITED', 'SLOT_UPDATED', 'HOLD_EXPIRED'].includes(event.type)) setPreviewTick((t) => t + 1);
  });

  useEffect(() => {
    parkingApi.listFeatures().then(setFeatures).catch(() => setFeatures([]));
    paymentApi.available().then((list) => {
      setMethods(list);
      setPaymentMethod((current) => current ?? list[0]?.method ?? null);
    }).catch(() => setMethods([]));
  }, []);

  const activeFeatures = useMemo(() => features.filter((feature) => feature.status === 'ACTIVE'), [features]);
  const selectedFeature = activeFeatures.find((feature) => feature.id === featureId) ?? null;

  // Non-binding preview of where the vehicle will go and what it costs. Nothing is reserved here.
  useEffect(() => {
    if (isAdmin || (preference === 'FEATURE' && !featureId)) {
      setPreview(null);
      return;
    }
    const controller = { cancelled: false };
    setPreviewLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const result = await entryApi.getRecommendation({
          vehicleCategory: category,
          electric,
          preference,
          requestedFeatureId: preference === 'FEATURE' ? featureId : null,
        });
        if (!controller.cancelled) setPreview(result);
      } catch (err) {
        if (!controller.cancelled) {
          setPreview(null);
          setError(getErrorMessage(err));
        }
      } finally {
        if (!controller.cancelled) setPreviewLoading(false);
      }
    }, 250);
    return () => {
      controller.cancelled = true;
      window.clearTimeout(timer);
    };
  }, [category, electric, preference, featureId, previewTick, isAdmin]);

  const plateProblem = plateError(plate);
  const recommendation = preview?.recommendation ?? null;
  const payAtEntry = recommendation?.paymentTiming === 'PAY_AT_ENTRY';
  const selectedMethod = methods.find((method) => method.method === paymentMethod) ?? null;
  const refProblem = payAtEntry && selectedMethod?.requiresVerification ? referenceError(reference) : null;

  const reset = useCallback(() => {
    setIssued(null);
    setPlate('');
    setPlateTouched(false);
    setElectric(false);
    setPreference('ANY');
    setFeatureId('');
    setReference('');
    setReferenceTouched(false);
    setError(null);
    pendingHold.current = null;
    setPreviewTick((t) => t + 1);
    window.setTimeout(() => plateRef.current?.focus(), 50);
  }, []);

  const issueTicket = async (candidate: AllocationCandidate, recommended: AllocationCandidate | null) => {
    setPlateTouched(true);
    setReferenceTouched(true);
    if (plateProblem) {
      plateRef.current?.focus();
      return;
    }
    const timing = candidate.paymentTiming;
    const needsPayment = timing === 'PAY_AT_ENTRY';
    if (needsPayment && !paymentMethod) {
      setError(tr('Choose how the customer is paying the entry fee.'));
      return;
    }
    if (needsPayment && selectedMethod?.requiresVerification && referenceError(reference)) return;

    setSubmitting(true);
    setError(null);
    try {
      const key = plateKey(plate);
      let hold = pendingHold.current;
      // A hold created by a previous attempt for the same vehicle is reused instead of placing a second one.
      if (!hold || hold.plateKey !== key || new Date(hold.expiresAt).getTime() < Date.now()) {
        const vehicle = await entryApi.createVehicle({ vehicleCategory: category, electric, licensePlate: plate.trim() });
        const assignment = await entryApi.assignParking({
          vehicleId: vehicle.id,
          areaId: candidate.areaId,
          slotId: candidate.slotId,
          recommendedAreaId: recommended?.areaId ?? null,
          recommendedSlotId: recommended?.slotId ?? null,
          preference,
          requestedFeatureId: preference === 'FEATURE' ? featureId : null,
        });
        hold = { assignmentId: assignment.assignmentId, plateKey: key, candidate, expiresAt: assignment.expiresAt };
        pendingHold.current = hold;
      }
      const entry = await entryApi.createSession(
        hold.assignmentId,
        needsPayment ? paymentMethod : null,
        needsPayment && selectedMethod?.requiresVerification ? reference.trim() : null,
      );
      pendingHold.current = null;
      setIssued(entry);
      setRecent((list) => [
        {
          ticketNumber: entry.ticket.ticketNumber,
          licensePlate: entry.licensePlate,
          location: entry.slotNumber ? `${entry.areaName} · ${entry.slotNumber}` : entry.areaName,
          category: entry.vehicleCategory,
          time: entry.entryTime,
        },
        ...list.slice(0, 5),
      ]);
      live.refresh();
    } catch (err) {
      setError(getErrorMessage(err));
      setPreviewTick((t) => t + 1);
    } finally {
      setSubmitting(false);
    }
  };

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (recommendation) issueTicket(recommendation, recommendation);
  };

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <PageHeader
          icon={<LogIn className="h-5 w-5" />}
          title={tr('Entry gate')}
          subtitle={tr('Register the vehicle — the system assigns the best slot and stamps the entry time.')}
          actions={issued && <Button variant="secondary" onClick={reset}>{tr('New entry')}</Button>}
        />

        {isAdmin && (
          <Banner tone="info" title={tr('Preview mode')}>
            {tr('Tickets can only be issued from an entry-staff account. Administrators can review availability and pricing here.')}
          </Banner>
        )}
        {error && <Banner tone="danger" onClose={() => setError(null)}>{error}</Banner>}

        {issued ? (
          <TicketCard entry={issued} operatorName={user?.username} onNext={reset} />
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form onSubmit={onSubmit} className="space-y-6 lg:col-span-7" noValidate>
              <Card title={tr('Vehicle')} subtitle={tr('Registration number is required for every entry.')}>
                <div className="space-y-5">
                  <Field label={tr('Registration number')} required error={plateTouched ? plateProblem : null} hint={tr('Letters and digits, e.g. MH 12 AB 1234')}>
                    {(id, describedBy) => (
                      <Input
                        id={id}
                        ref={plateRef}
                        aria-describedby={describedBy}
                        autoFocus
                        autoComplete="off"
                        spellCheck={false}
                        maxLength={20}
                        value={plate}
                        onChange={(event) => setPlate(event.target.value.toUpperCase())}
                        onBlur={() => setPlateTouched(true)}
                        invalid={plateTouched && !!plateProblem}
                        placeholder={tr('MH 12 AB 1234')}
                        className="h-14 font-mono text-2xl font-semibold tracking-widest uppercase"
                      />
                    )}
                  </Field>

                  <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                      <p className="mb-1.5 text-xs font-semibold text-slate-700">{tr('Vehicle type')}</p>
                      <Segmented ariaLabel={tr('Vehicle type')} value={category} onChange={setCategory} options={CATEGORY_OPTIONS} />
                    </div>
                    <Toggle
                      checked={electric}
                      onChange={setElectric}
                      label={tr('Electric vehicle')}
                      description={tr('Prefer EV-capable spaces')}
                      disabled={category === 'COMMERCIAL'}
                    />
                  </div>
                </div>
              </Card>

              <Card title={tr('Allocation preference')}>
                <div className="space-y-4">
                  <Segmented<RequirementPreference>
                    ariaLabel={tr('Allocation preference')}
                    value={preference}
                    onChange={(value) => {
                      setPreference(value);
                      if (value !== 'FEATURE') setFeatureId('');
                    }}
                    options={[
                      { value: 'ANY', label: tr('Best available') },
                      { value: 'LOWEST_PRICE', label: tr('Lowest price') },
                      { value: 'FEATURE', label: tr('Needs a feature'), disabled: activeFeatures.length === 0 },
                    ]}
                  />
                  {preference === 'FEATURE' && (
                    <Field label={tr('Required feature')} required>
                      {(id) => (
                        <Select id={id} value={featureId} onChange={(event) => setFeatureId(event.target.value)}>
                          <option value="">{tr('Select a feature…')}</option>
                          {activeFeatures.map((feature) => (
                            <option key={feature.id} value={feature.id}>{feature.featureName}</option>
                          ))}
                        </Select>
                      )}
                    </Field>
                  )}
                  {selectedFeature && selectedFeature.locations.length > 0 && (
                    <ul className="space-y-1 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
                      {selectedFeature.locations.map((location) => (
                        <li key={location.id} className="flex items-start gap-2">
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
                          <span className="flex-1">{location.position}</span>
                          {location.status !== 'AVAILABLE' && (
                            <StatusPill tone={location.status === 'IN_USE' ? 'warning' : 'danger'}>
                              {location.status === 'IN_USE' ? tr('In use') : tr('Out of service')}
                            </StatusPill>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Card>

              <Card title={tr('Assignment')} subtitle={tr('Updates live as availability changes. The slot is held only when you issue the ticket.')}>
                {previewLoading && !preview ? (
                  <Skeleton className="h-20" />
                ) : recommendation ? (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-brand-100 bg-brand-50/50 p-4">
                      <div>
                        <p className="text-xs font-medium text-brand-800">{tr('Assigned location')}</p>
                        <p className="text-2xl font-semibold text-slate-900">{recommendation.slotNumber ?? tr('Open bay')}</p>
                        <p className="text-sm text-slate-600">{recommendation.areaName}</p>
                      </div>
                      <div className="text-right">
                        <StatusPill tone={payAtEntry ? 'warning' : 'info'}>{payAtEntry ? tr('Pay at entry') : tr('Pay at exit')}</StatusPill>
                        {recommendation.estimatedPrice != null && (
                          <p className="mt-1 text-sm text-slate-600">
                            {payAtEntry ? tr('Entry fee ') : tr('From ')}
                            <span className="font-semibold text-slate-900">{money(recommendation.estimatedPrice)}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    {payAtEntry && (
                      <div>
                        <p className="mb-2 text-xs font-semibold text-slate-700">{tr('Entry fee payment')}</p>
                        {methods.length === 0 ? (
                          <Banner tone="warning">{tr('No payment methods are enabled. Ask an administrator to enable one.')}</Banner>
                        ) : (
                          <PaymentMethodPicker
                            methods={methods}
                            value={paymentMethod}
                            onChange={setPaymentMethod}
                            reference={reference}
                            onReferenceChange={setReference}
                            referenceError={referenceTouched ? refProblem : null}
                            disabled={submitting}
                          />
                        )}
                      </div>
                    )}

                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <p className="flex items-center gap-1.5 text-xs text-slate-500">
                        <Clock className="h-3.5 w-3.5" aria-hidden />{' '}{tr('Entry time is recorded by the server when the ticket is issued.')}
                      </p>
                      <Button type="submit" size="lg" loading={submitting} disabled={isAdmin || (plateTouched && !!plateProblem)} icon={<CheckCircle2 className="h-5 w-5" />}>
                        {payAtEntry ? tr('Collect fee & issue ticket') : tr('Issue ticket')}
                      </Button>
                    </div>
                  </div>
                ) : isAdmin ? (
                  <p className="text-sm text-slate-500">{tr('Slot assignment runs when entry staff register a vehicle.')}</p>
                ) : preference === 'FEATURE' && !featureId ? (
                  <p className="text-sm text-slate-500">{tr('Choose the required feature to see the assignment.')}</p>
                ) : (
                  <div className="space-y-4">
                    <Banner tone="warning" title={tr('No suitable slot')}>
                      {preview?.message || tr('No {0} space matches this request right now.', { 0: VEHICLE_LABELS[category] })}
                    </Banner>
                    {preview && preview.alternatives.length > 0 && (
                      <div>
                        <p className="mb-2 text-xs font-semibold text-slate-700">{tr('Alternatives you can offer')}</p>
                        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                          {preview.alternatives.slice(0, 5).map((alt) => (
                            <li key={`${alt.areaId}-${alt.slotId}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                              <div className="text-sm">
                                <p className="font-medium text-slate-900">{alt.slotNumber ? `${alt.areaName} · ${alt.slotNumber}` : alt.areaName}</p>
                                <p className="text-xs text-slate-500">{alt.reason}</p>
                              </div>
                              <Button size="sm" variant="secondary" loading={submitting} disabled={isAdmin} onClick={() => issueTicket(alt, null)}>
                                {tr('Use this space')}
                              </Button>
                            </li>
                          ))}
                        </ul>
                        <p className="mt-2 text-xs text-slate-500">{tr('Choosing an alternative is recorded as a manual override in the audit log.')}</p>
                      </div>
                    )}
                  </div>
                )}
              </Card>
            </form>

            <aside className="space-y-6 lg:col-span-5">
              <AvailabilityPanel data={live.data} status={live.status} error={live.error} highlightAreaId={recommendation?.areaId} />

              {activeFeatures.length > 0 && (
                <Card title={tr('Facility features')} subtitle={tr('Where to direct customers')}>
                  <ul className="space-y-3">
                    {activeFeatures.slice(0, 6).map((feature) => (
                      <li key={feature.id}>
                        <p className="flex items-center gap-1.5 text-sm font-medium text-slate-900">
                          {feature.category === 'EV_CHARGING' ? <Zap className="h-4 w-4 text-amber-500" aria-hidden /> : <Sparkles className="h-4 w-4 text-brand-600" aria-hidden />}
                          {feature.featureName}
                          {feature.locations.length > 0 && (
                            <span className="text-xs font-normal text-slate-500">{trNode('· {0}/{1} available', { 0: feature.availableLocations, 1: feature.locations.length })}</span>
                          )}
                        </p>
                        {feature.locations.slice(0, 3).map((location) => (
                          <p key={location.id} className="ml-5 text-xs text-slate-500">{location.position}</p>
                        ))}
                      </li>
                    ))}
                  </ul>
                </Card>
              )}

              <Card title={tr('Recent entries')} subtitle={tr('This session')}>
                {recent.length === 0 ? (
                  <p className="flex items-center gap-2 text-sm text-slate-500"><Info className="h-4 w-4" aria-hidden />{' '}{tr('Tickets you issue appear here.')}</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {recent.map((item) => (
                      <li key={item.ticketNumber} className="flex items-center justify-between gap-3 py-2 text-sm">
                        <div className="min-w-0">
                          <p className="font-mono font-semibold text-slate-900">{item.licensePlate}</p>
                          <p className="truncate text-xs text-slate-500">{item.location} · {VEHICLE_LABELS[item.category]}</p>
                        </div>
                        <div className="text-right text-xs text-slate-500">
                          <p className="font-mono">{item.ticketNumber}</p>
                          <p>{timeOnly(item.time)}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              {!isAdmin && (
                <p className="flex items-start gap-2 px-1 text-xs text-slate-500">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                  {tr('A vehicle that is already parked cannot be issued a second ticket. Process its exit first.')}
                </p>
              )}
            </aside>
          </div>
        )}
      </main>
    </div>
  );
};
