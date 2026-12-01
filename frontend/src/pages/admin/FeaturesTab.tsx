import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Accessibility,
  ArrowUpDown,
  Camera,
  Car,
  Droplets,
  KeyRound,
  MapPin,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Umbrella,
  Zap,
  Bath,
} from 'lucide-react';
import { parkingApi } from '../../api/parkingApi';
import { getErrorMessage } from '../../api/client';
import type {
  AttributeValue,
  FeatureCategory,
  FeatureLocationRequest,
  FeatureLocationStatus,
  FeatureStatus,
  ParkingArea,
  ParkingFeature,
  ParkingFeatureRequest,
} from '../../types';
import { Banner, Button, Card, Dialog, EmptyState, Field, Input, Select, Skeleton, StatusPill, Textarea, Toggle, FormErrorSummary } from '../../components/ui';
import { dateTime } from '../../lib/format';
import { localized } from '../../i18n';
import { tr, trNode } from '../../i18n';

type AttrSpec =
  | { key: string; label: string; kind: 'text'; placeholder?: string; required?: boolean }
  | { key: string; label: string; kind: 'number'; unit?: string; min?: number; max?: number; step?: number; required?: boolean }
  | { key: string; label: string; kind: 'boolean' }
  | { key: string; label: string; kind: 'select'; options: { value: string; label: string }[]; required?: boolean };

interface CategorySpec {
  label: string;
  icon: React.ReactNode;
  identifierLabel: string;
  identifierRequired?: boolean;
  identifierPlaceholder: string;
  locationAttributes: AttrSpec[];
  hint: string;
}

const EV_CONNECTORS = localized([
  { value: 'CCS2', label: 'CCS2 (DC fast)' },
  { value: 'TYPE_2', label: 'Type 2 (AC)' },
  { value: 'CHADEMO', label: 'CHAdeMO (DC)' },
  { value: 'BHARAT_AC001', label: 'Bharat AC-001' },
  { value: 'BHARAT_DC001', label: 'Bharat DC-001' },
  { value: 'GB_T', label: 'GB/T' },
  { value: 'TYPE_1', label: 'Type 1 (AC)' },
]);

const CATEGORIES: Record<FeatureCategory, CategorySpec> = localized({
  EV_CHARGING: {
    label: 'EV charging',
    icon: <Zap className="h-4 w-4" aria-hidden />,
    identifierLabel: 'Charger ID',
    identifierRequired: true,
    identifierPlaceholder: 'EV-01',
    hint: 'Add one location per charging point with its connector and power.',
    locationAttributes: [
      { key: 'connectorType', label: 'Connector', kind: 'select', options: EV_CONNECTORS, required: true },
      { key: 'powerKw', label: 'Power', kind: 'number', unit: 'kW', min: 1, max: 400, step: 0.1, required: true },
    ],
  },
  ACCESSIBLE_PARKING: {
    label: 'Accessible parking',
    icon: <Accessibility className="h-4 w-4" aria-hidden />,
    identifierLabel: 'Bay reference',
    identifierPlaceholder: 'ACC-L1',
    hint: 'Designated wide bays and how many there are.',
    locationAttributes: [
      { key: 'spaces', label: 'Spaces', kind: 'number', min: 1, max: 500, step: 1 },
      { key: 'nearElevator', label: 'Next to elevator', kind: 'boolean' },
    ],
  },
  COVERED_PARKING: {
    label: 'Covered parking',
    icon: <Umbrella className="h-4 w-4" aria-hidden />,
    identifierLabel: 'Zone name',
    identifierPlaceholder: 'Deck B',
    hint: 'Covered floors or zones and their clearance height.',
    locationAttributes: [{ key: 'clearanceHeightM', label: 'Clearance', kind: 'number', unit: 'm', min: 1, max: 10, step: 0.1 }],
  },
  SECURITY_CAMERA: {
    label: 'Security camera',
    icon: <Camera className="h-4 w-4" aria-hidden />,
    identifierLabel: 'Camera ID',
    identifierPlaceholder: 'CAM-01',
    hint: 'Where each camera is installed and what it covers.',
    locationAttributes: [
      { key: 'coverage', label: 'Coverage', kind: 'text', placeholder: 'Entry ramp and barrier' },
      { key: 'recording24x7', label: 'Records 24×7', kind: 'boolean' },
    ],
  },
  ELEVATOR: {
    label: 'Elevator',
    icon: <ArrowUpDown className="h-4 w-4" aria-hidden />,
    identifierLabel: 'Lift ID',
    identifierPlaceholder: 'LIFT-A',
    hint: 'Lift lobbies customers should be directed to.',
    locationAttributes: [{ key: 'capacityPersons', label: 'Capacity', kind: 'number', unit: 'people', min: 1, max: 50, step: 1 }],
  },
  RESTROOM: {
    label: 'Restroom',
    icon: <Bath className="h-4 w-4" aria-hidden />,
    identifierLabel: 'Name',
    identifierPlaceholder: 'Restroom L1',
    hint: 'Restroom locations.',
    locationAttributes: [{ key: 'accessible', label: 'Wheelchair accessible', kind: 'boolean' }],
  },
  CAR_WASH: {
    label: 'Car wash',
    icon: <Droplets className="h-4 w-4" aria-hidden />,
    identifierLabel: 'Bay',
    identifierPlaceholder: 'WASH-1',
    hint: 'Wash bays and their opening hours.',
    locationAttributes: [{ key: 'hours', label: 'Hours', kind: 'text', placeholder: '9 am – 8 pm' }],
  },
  VALET: {
    label: 'Valet',
    icon: <KeyRound className="h-4 w-4" aria-hidden />,
    identifierLabel: 'Desk',
    identifierPlaceholder: 'Valet desk',
    hint: 'Valet drop-off and pick-up points.',
    locationAttributes: [{ key: 'hours', label: 'Hours', kind: 'text', placeholder: '10 am – 11 pm' }],
  },
  OTHER: {
    label: 'Other',
    icon: <Sparkles className="h-4 w-4" aria-hidden />,
    identifierLabel: 'Identifier',
    identifierPlaceholder: 'Optional',
    hint: 'Any other amenity. Describe it and where it is.',
    locationAttributes: [],
  },
});

const STATUS_LABEL: Record<FeatureStatus, string> = localized({ ACTIVE: 'Active', MAINTENANCE: 'Maintenance', INACTIVE: 'Inactive' });
const STATUS_TONE: Record<FeatureStatus, 'success' | 'warning' | 'neutral'> = { ACTIVE: 'success', MAINTENANCE: 'warning', INACTIVE: 'neutral' };
const LOCATION_LABEL: Record<FeatureLocationStatus, string> = localized({ AVAILABLE: 'Available', IN_USE: 'In use', OUT_OF_SERVICE: 'Out of service' });
const LOCATION_TONE: Record<FeatureLocationStatus, 'success' | 'warning' | 'danger'> = { AVAILABLE: 'success', IN_USE: 'warning', OUT_OF_SERVICE: 'danger' };

interface LocationDraft extends FeatureLocationRequest {
  key: string;
  attributes: Record<string, AttributeValue>;
}

interface Draft {
  id: string | null;
  featureName: string;
  category: FeatureCategory;
  description: string;
  status: FeatureStatus;
  locations: LocationDraft[];
}

let draftCounter = 0;
const newLocation = (): LocationDraft => ({ key: `loc-${++draftCounter}`, status: 'AVAILABLE', attributes: {} });

const toDraft = (feature: ParkingFeature | null): Draft =>
  feature
    ? {
        id: feature.id,
        featureName: feature.featureName,
        category: feature.category,
        description: feature.description ?? '',
        status: feature.status,
        locations: feature.locations.map((location) => ({
          key: location.id,
          identifier: location.identifier,
          areaId: location.areaId,
          floorLevel: location.floorLevel,
          zone: location.zone,
          slotReference: location.slotReference,
          description: location.description,
          status: location.status,
          attributes: { ...location.attributes },
        })),
      }
    : { id: null, featureName: '', category: 'EV_CHARGING', description: '', status: 'ACTIVE', locations: [newLocation()] };

function validate(draft: Draft): Record<string, string> {
  const errors: Record<string, string> = {};
  const spec = CATEGORIES[draft.category];
  if (!draft.featureName.trim()) errors.featureName = tr('Name is required');
  const seen = new Set<string>();
  draft.locations.forEach((location, index) => {
    const id = location.identifier?.trim() ?? '';
    if (spec.identifierRequired && !id) errors[`${index}.identifier`] = tr('{0} is required', { 0: spec.identifierLabel });
    if (id) {
      if (seen.has(id.toUpperCase())) errors[`${index}.identifier`] = tr('Used twice');
      seen.add(id.toUpperCase());
    }
    const placed = location.areaId || location.floorLevel?.trim() || location.zone?.trim() || location.slotReference?.trim() || location.description?.trim();
    if (!placed) errors[`${index}.place`] = tr('Give an area, floor, zone, slot or description');
    spec.locationAttributes.forEach((attr) => {
      const value = location.attributes[attr.key];
      if ('required' in attr && attr.required && (value === undefined || value === '')) errors[`${index}.${attr.key}`] = tr('{0} is required', { 0: attr.label });
      if (attr.kind === 'number' && value !== undefined && value !== '') {
        const n = Number(value);
        if (!Number.isFinite(n) || (attr.min != null && n < attr.min) || (attr.max != null && n > attr.max)) {
          errors[`${index}.${attr.key}`] = tr('Between {0} and {1}', { 0: attr.min, 1: attr.max });
        }
      }
    });
  });
  if (draft.category === 'EV_CHARGING' && draft.status === 'ACTIVE' && draft.locations.length === 0) {
    errors.locations = tr('Add at least one charging point');
  }
  return errors;
}

export const FeaturesTab: React.FC = () => {
  const [features, setFeatures] = useState<ParkingFeature[]>([]);
  const [areas, setAreas] = useState<ParkingArea[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<ParkingFeature | null>(null);

  const load = useCallback(async () => {
    try {
      const [featureList, areaList] = await Promise.all([parkingApi.listFeatures(), parkingApi.listAreas()]);
      setFeatures(featureList);
      setAreas(areaList);
      setError(null);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const errors = useMemo(() => (draft ? validate(draft) : {}), [draft]);
  const show = (key: string) => (touched ? errors[key] : undefined);

  const updateLocation = (index: number, patch: Partial<LocationDraft>) =>
    setDraft((current) => current && { ...current, locations: current.locations.map((loc, i) => (i === index ? { ...loc, ...patch } : loc)) });
  const updateAttr = (index: number, key: string, value: AttributeValue | undefined) =>
    setDraft((current) => {
      if (!current) return current;
      const locations = current.locations.map((loc, i) => {
        if (i !== index) return loc;
        const attributes = { ...loc.attributes };
        if (value === undefined || value === '') delete attributes[key];
        else attributes[key] = value;
        return { ...loc, attributes };
      });
      return { ...current, locations };
    });

  const save = async () => {
    if (!draft) return;
    setTouched(true);
    if (Object.keys(errors).length > 0) return;
    const spec = CATEGORIES[draft.category];
    const allowed = new Set(spec.locationAttributes.map((attr) => attr.key));
    const payload: ParkingFeatureRequest = {
      featureName: draft.featureName.trim(),
      category: draft.category,
      description: draft.description.trim() || null,
      status: draft.status,
      locations: draft.locations.map((location) => ({
        identifier: location.identifier?.trim() || null,
        areaId: location.areaId || null,
        floorLevel: location.floorLevel?.trim() || null,
        zone: location.zone?.trim() || null,
        slotReference: location.slotReference?.trim() || null,
        description: location.description?.trim() || null,
        status: location.status,
        attributes: Object.fromEntries(
          Object.entries(location.attributes)
            .filter(([key]) => allowed.has(key))
            .map(([key, value]) => {
              const attr = spec.locationAttributes.find((a) => a.key === key);
              return [key, attr?.kind === 'number' ? Number(value) : value];
            }),
        ),
      })),
    };
    setSaving(true);
    try {
      if (draft.id) await parkingApi.updateFeature(draft.id, payload);
      else await parkingApi.createFeature(payload);
      setSuccess(tr('{0} saved.', { 0: payload.featureName }));
      setDraft(null);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setSaving(true);
    try {
      await parkingApi.deleteFeature(deleting.id);
      setSuccess(tr('{0} deleted.', { 0: deleting.featureName }));
      setDeleting(null);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
      setDeleting(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{tr('Parking features')}</h2>
          <p className="text-sm text-slate-500">{tr('Amenities and where they are, shown to entry staff and on tickets.')}</p>
        </div>
        <Button icon={<Plus className="h-4 w-4" />} onClick={() => { setDraft(toDraft(null)); setTouched(false); }}>
          {tr('Add feature')}
        </Button>
      </div>

      {error && <Banner tone="danger" onClose={() => setError(null)}>{error}</Banner>}
      {success && <Banner tone="success" onClose={() => setSuccess(null)}>{success}</Banner>}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2"><Skeleton className="h-40" /><Skeleton className="h-40" /></div>
      ) : features.length === 0 ? (
        <Card>
          <EmptyState icon={<Sparkles className="h-6 w-6" />} title={tr('No features yet')} action={<Button onClick={() => { setDraft(toDraft(null)); setTouched(false); }}>{tr('Add the first feature')}</Button>}>
            {tr('Add EV chargers, accessible bays, cameras and other amenities with their exact locations.')}
          </EmptyState>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {features.map((feature) => {
            const spec = CATEGORIES[feature.category];
            return (
              <Card
                key={feature.id}
                title={
                  <span className="flex items-center gap-2">
                    <span className="rounded-lg bg-brand-50 p-1.5 text-brand-700">{spec.icon}</span>
                    {feature.featureName}
                  </span>
                }
                subtitle={feature.locations.length ? tr('{0} · {1} of {2} available', { 0: spec.label, 1: feature.availableLocations, 2: feature.locations.length }) : spec.label}
                actions={
                  <>
                    <StatusPill tone={STATUS_TONE[feature.status]}>{STATUS_LABEL[feature.status]}</StatusPill>
                    <Button size="sm" variant="ghost" aria-label={tr('Edit {0}', { 0: feature.featureName })} icon={<Pencil className="h-4 w-4" />} onClick={() => { setDraft(toDraft(feature)); setTouched(false); }} />
                    <Button size="sm" variant="ghost" aria-label={tr('Delete {0}', { 0: feature.featureName })} icon={<Trash2 className="h-4 w-4 text-rose-600" />} onClick={() => setDeleting(feature)} />
                  </>
                }
              >
                {feature.description && <p className="mb-3 text-sm text-slate-600">{feature.description}</p>}
                {feature.locations.length === 0 ? (
                  <p className="text-sm text-slate-500">{tr('No locations recorded.')}</p>
                ) : (
                  <ul className="space-y-2">
                    {feature.locations.map((location) => (
                      <li key={location.id} className="flex items-start gap-2 text-sm">
                        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                        <div className="min-w-0 flex-1">
                          <p className="text-slate-800">{location.position || tr('Unspecified')}</p>
                          {Object.keys(location.attributes).length > 0 && (
                            <p className="text-xs text-slate-500">
                              {spec.locationAttributes
                                .filter((attr) => location.attributes[attr.key] !== undefined)
                                .map((attr) => {
                                  const value = location.attributes[attr.key];
                                  if (attr.kind === 'boolean') return value ? attr.label : null;
                                  if (attr.kind === 'select') return attr.options.find((o) => o.value === value)?.label ?? String(value);
                                  return `${attr.label}: ${value}${attr.kind === 'number' && attr.unit ? ` ${attr.unit}` : ''}`;
                                })
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                        </div>
                        <StatusPill tone={LOCATION_TONE[location.status]}>{LOCATION_LABEL[location.status]}</StatusPill>
                      </li>
                    ))}
                  </ul>
                )}
                {feature.updatedAt && <p className="mt-3 text-xs text-slate-400">{trNode('Updated {0}', { 0: dateTime(feature.updatedAt) })}</p>}
              </Card>
            );
          })}
        </div>
      )}

      <Dialog
        open={!!draft}
        wide
        title={draft?.id ? tr('Edit feature') : tr('Add feature')}
        description={draft ? CATEGORIES[draft.category].hint : undefined}
        onClose={() => setDraft(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDraft(null)}>{tr('Cancel')}</Button>
            <Button loading={saving} onClick={save}>{tr('Save feature')}</Button>
          </>
        }
      >
        {draft && (
          <div className="space-y-5">
            <FormErrorSummary
              show={touched}
              errors={Object.entries(errors).map(([key, message]) => (/^\d+\./.test(key) ? `${tr('Location {0}', { 0: Number(key.split('.')[0]) + 1 })}: ${message}` : message))}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={tr('Name')} required error={show('featureName')}>
                {(id) => <Input id={id} value={draft.featureName} maxLength={80} onChange={(e) => setDraft({ ...draft, featureName: e.target.value })} placeholder={tr('e.g. EV Charging')} invalid={!!show('featureName')} />}
              </Field>
              <Field label={tr('Category')} required>
                {(id) => (
                  <Select id={id} value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as FeatureCategory })}>
                    {(Object.keys(CATEGORIES) as FeatureCategory[]).map((key) => <option key={key} value={key}>{CATEGORIES[key].label}</option>)}
                  </Select>
                )}
              </Field>
              <Field label={tr('Status')}>
                {(id) => (
                  <Select id={id} value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as FeatureStatus })}>
                    {(Object.keys(STATUS_LABEL) as FeatureStatus[]).map((key) => <option key={key} value={key}>{STATUS_LABEL[key]}</option>)}
                  </Select>
                )}
              </Field>
              <Field label={tr('Description')} className="sm:col-span-2">
                {(id) => <Textarea id={id} rows={2} maxLength={500} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder={tr('What customers should know')} />}
              </Field>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-900">{tr('Locations')}</p>
                <Button size="sm" variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => setDraft({ ...draft, locations: [...draft.locations, newLocation()] })}>
                  {tr('Add location')}
                </Button>
              </div>
              {show('locations') && <p className="mb-2 text-xs font-medium text-rose-600">{show('locations')}</p>}
              <div className="space-y-3">
                {draft.locations.map((location, index) => {
                  const spec = CATEGORIES[draft.category];
                  return (
                    <div key={location.key} className="rounded-xl border border-slate-200 p-4">
                      <div className="mb-3 flex items-center justify-between">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{trNode('Location {0}', { 0: index + 1 })}</p>
                        <Button size="sm" variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={() => setDraft({ ...draft, locations: draft.locations.filter((_, i) => i !== index) })}>
                          {tr('Remove')}
                        </Button>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-3">
                        <Field label={spec.identifierLabel} required={spec.identifierRequired} error={show(`${index}.identifier`)}>
                          {(id) => <Input id={id} maxLength={40} value={location.identifier ?? ''} onChange={(e) => updateLocation(index, { identifier: e.target.value })} placeholder={spec.identifierPlaceholder} invalid={!!show(`${index}.identifier`)} />}
                        </Field>
                        <Field label={tr('Parking area')}>
                          {(id) => (
                            <Select id={id} value={location.areaId ?? ''} onChange={(e) => updateLocation(index, { areaId: e.target.value || null })}>
                              <option value="">{tr('Not in a parking area')}</option>
                              {areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}
                            </Select>
                          )}
                        </Field>
                        <Field label={tr('Status')}>
                          {(id) => (
                            <Select id={id} value={location.status ?? 'AVAILABLE'} onChange={(e) => updateLocation(index, { status: e.target.value as FeatureLocationStatus })}>
                              {(Object.keys(LOCATION_LABEL) as FeatureLocationStatus[]).map((key) => <option key={key} value={key}>{LOCATION_LABEL[key]}</option>)}
                            </Select>
                          )}
                        </Field>
                        <Field label={tr('Floor / level')}>
                          {(id) => <Input id={id} maxLength={40} value={location.floorLevel ?? ''} onChange={(e) => updateLocation(index, { floorLevel: e.target.value })} placeholder={tr('Level 1')} />}
                        </Field>
                        <Field label={tr('Zone / section')}>
                          {(id) => <Input id={id} maxLength={60} value={location.zone ?? ''} onChange={(e) => updateLocation(index, { zone: e.target.value })} placeholder={tr('Zone A')} />}
                        </Field>
                        <Field label={tr('Near slot')}>
                          {(id) => <Input id={id} maxLength={60} value={location.slotReference ?? ''} onChange={(e) => updateLocation(index, { slotReference: e.target.value })} placeholder="C1-04" />}
                        </Field>
                        <Field label={tr('Directions')} className="sm:col-span-3" error={show(`${index}.place`)}>
                          {(id) => <Input id={id} maxLength={255} value={location.description ?? ''} onChange={(e) => updateLocation(index, { description: e.target.value })} placeholder={tr('e.g. Left of the lift lobby')} invalid={!!show(`${index}.place`)} />}
                        </Field>
                        {spec.locationAttributes.map((attr) => {
                          const value = location.attributes[attr.key];
                          const err = show(`${index}.${attr.key}`);
                          if (attr.kind === 'boolean') {
                            return (
                              <div key={attr.key} className="flex items-end pb-2">
                                <Toggle checked={value === true} onChange={(checked) => updateAttr(index, attr.key, checked ? true : undefined)} label={attr.label} />
                              </div>
                            );
                          }
                          return (
                            <Field key={attr.key} label={attr.kind === 'number' && attr.unit ? `${attr.label} (${attr.unit})` : attr.label} required={'required' in attr && attr.required} error={err}>
                              {(id) =>
                                attr.kind === 'select' ? (
                                  <Select id={id} value={(value as string) ?? ''} onChange={(e) => updateAttr(index, attr.key, e.target.value || undefined)} invalid={!!err}>
                                    <option value="">{tr('Select…')}</option>
                                    {attr.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                                  </Select>
                                ) : (
                                  <Input
                                    id={id}
                                    type={attr.kind === 'number' ? 'number' : 'text'}
                                    inputMode={attr.kind === 'number' ? 'decimal' : undefined}
                                    min={attr.kind === 'number' ? attr.min : undefined}
                                    max={attr.kind === 'number' ? attr.max : undefined}
                                    step={attr.kind === 'number' ? attr.step : undefined}
                                    maxLength={attr.kind === 'text' ? 120 : undefined}
                                    value={value === undefined ? '' : String(value)}
                                    onChange={(e) => updateAttr(index, attr.key, e.target.value)}
                                    placeholder={attr.kind === 'text' ? attr.placeholder : undefined}
                                    invalid={!!err}
                                  />
                                )
                              }
                            </Field>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
                {draft.locations.length === 0 && (
                  <p className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">
                    <Car className="mx-auto mb-1 h-5 w-5 text-slate-400" aria-hidden />{' '}{tr('No locations. Add where this feature is found.')}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </Dialog>

      <Dialog
        open={!!deleting}
        title={tr('Delete {0}?', { 0: deleting?.featureName ?? 'feature' })}
        description={tr('Its locations are removed and it is detached from parking areas and slots. Features used in past parking requests cannot be deleted — set them to Inactive instead.')}
        onClose={() => setDeleting(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleting(null)}>{tr('Cancel')}</Button>
            <Button variant="danger" loading={saving} onClick={confirmDelete}>{tr('Delete')}</Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">{tr('This cannot be undone.')}</p>
      </Dialog>
    </div>
  );
};
