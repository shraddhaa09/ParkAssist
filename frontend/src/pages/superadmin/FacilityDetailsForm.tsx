import React from 'react';
import type { FacilityType } from '../../types';
import type { FacilityDetailsInput } from '../../platform/types';
import { FACILITY_TYPE_LABELS } from '../../platform/labels';
import { Field, Input, Select, Textarea } from '../../components/ui';
import { tr } from '../../i18n';

export const emptyFacility = (): FacilityDetailsInput => ({
  name: '', facilityType: 'COMMERCIAL', address: '', holdTimeoutSeconds: 120, city: '', state: '', postalCode: '',
  contactPhone: '', contactEmail: '', totalCapacity: null, floors: null, operatingHours: '', description: '',
});

/** Client-side mirror of the server's validation, for immediate feedback. */
export function validateFacility(f: FacilityDetailsInput): Record<string, string> {
  const e: Record<string, string> = {};
  if (!f.name.trim()) e.name = tr('Facility name is required');
  else if (f.name.length > 150) e.name = tr('At most 150 characters');
  if (f.address.trim().length < 3) e.address = tr('Enter the street address');
  if (f.holdTimeoutSeconds != null && (f.holdTimeoutSeconds < 30 || f.holdTimeoutSeconds > 600)) e.holdTimeoutSeconds = tr('Between 30 and 600 seconds');
  if (f.postalCode && !/^[A-Za-z0-9 -]{3,12}$/.test(f.postalCode)) e.postalCode = tr('3–12 letters or digits');
  if (f.contactPhone && !/^[+0-9 ()-]{7,20}$/.test(f.contactPhone)) e.contactPhone = tr('7–20 digits');
  if (f.contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.contactEmail)) e.contactEmail = tr('Enter a valid email address');
  if (f.totalCapacity != null && (f.totalCapacity < 1 || f.totalCapacity > 100000)) e.totalCapacity = tr('Between 1 and 100,000');
  if (f.floors != null && (f.floors < 1 || f.floors > 200)) e.floors = tr('Between 1 and 200');
  return e;
}

/** Converts blank strings to null before sending. */
export const normaliseFacility = (f: FacilityDetailsInput): FacilityDetailsInput => {
  const blank = (v: string | null) => (v == null || v.trim() === '' ? null : v.trim());
  return {
    ...f, name: f.name.trim(), address: f.address.trim(), city: blank(f.city), state: blank(f.state), postalCode: blank(f.postalCode),
    contactPhone: blank(f.contactPhone), contactEmail: blank(f.contactEmail), operatingHours: blank(f.operatingHours), description: blank(f.description),
  };
};

export const FacilityDetailsForm: React.FC<{
  value: FacilityDetailsInput;
  onChange: (value: FacilityDetailsInput) => void;
  errors: Record<string, string>;
  showErrors: boolean;
}> = ({ value, onChange, errors, showErrors }) => {
  const err = (key: string) => (showErrors ? errors[key] : undefined);
  const set = (patch: Partial<FacilityDetailsInput>) => onChange({ ...value, ...patch });
  const num = (text: string) => (text.trim() === '' ? null : Number(text));
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={tr('Facility name')} required error={err('name')} className="sm:col-span-2">
        {(id) => <Input id={id} maxLength={150} value={value.name} onChange={(e) => set({ name: e.target.value })} invalid={!!err('name')} placeholder={tr('e.g. Phoenix Mall Parking')} />}
      </Field>
      <Field label={tr('Facility type')} required>
        {(id) => (
          <Select id={id} value={value.facilityType} onChange={(e) => set({ facilityType: e.target.value as FacilityType })}>
            {Object.entries(FACILITY_TYPE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </Select>
        )}
      </Field>
      <Field label={tr('Hold timeout (seconds)')} hint={tr('How long a slot stays reserved while a ticket is issued')} error={err('holdTimeoutSeconds')}>
        {(id) => <Input id={id} type="number" min={30} max={600} value={value.holdTimeoutSeconds ?? ''} onChange={(e) => set({ holdTimeoutSeconds: num(e.target.value) })} invalid={!!err('holdTimeoutSeconds')} />}
      </Field>
      <Field label={tr('Address')} required error={err('address')} className="sm:col-span-2">
        {(id) => <Input id={id} maxLength={255} value={value.address} onChange={(e) => set({ address: e.target.value })} invalid={!!err('address')} placeholder={tr('Street and area')} />}
      </Field>
      <Field label={tr('City')}>
        {(id) => <Input id={id} maxLength={100} value={value.city ?? ''} onChange={(e) => set({ city: e.target.value })} />}
      </Field>
      <Field label={tr('State')}>
        {(id) => <Input id={id} maxLength={100} value={value.state ?? ''} onChange={(e) => set({ state: e.target.value })} />}
      </Field>
      <Field label={tr('Postal code')} error={err('postalCode')}>
        {(id) => <Input id={id} maxLength={12} value={value.postalCode ?? ''} onChange={(e) => set({ postalCode: e.target.value })} invalid={!!err('postalCode')} />}
      </Field>
      <Field label={tr('Contact number')} error={err('contactPhone')}>
        {(id) => <Input id={id} type="tel" maxLength={20} value={value.contactPhone ?? ''} onChange={(e) => set({ contactPhone: e.target.value })} invalid={!!err('contactPhone')} placeholder="+91 98200 12345" />}
      </Field>
      <Field label={tr('Facility email')} error={err('contactEmail')} className="sm:col-span-2">
        {(id) => <Input id={id} type="email" maxLength={150} value={value.contactEmail ?? ''} onChange={(e) => set({ contactEmail: e.target.value })} invalid={!!err('contactEmail')} placeholder={tr('operations@example.com')} />}
      </Field>
      <Field label={tr('Total capacity')} hint={tr('Declared spaces; live capacity comes from configured areas')} error={err('totalCapacity')}>
        {(id) => <Input id={id} type="number" min={1} value={value.totalCapacity ?? ''} onChange={(e) => set({ totalCapacity: num(e.target.value) })} invalid={!!err('totalCapacity')} />}
      </Field>
      <Field label={tr('Number of floors')} error={err('floors')}>
        {(id) => <Input id={id} type="number" min={1} value={value.floors ?? ''} onChange={(e) => set({ floors: num(e.target.value) })} invalid={!!err('floors')} />}
      </Field>
      <Field label={tr('Operating hours')} className="sm:col-span-2">
        {(id) => <Input id={id} maxLength={100} value={value.operatingHours ?? ''} onChange={(e) => set({ operatingHours: e.target.value })} placeholder={tr('e.g. 6 am – 11 pm, all days')} />}
      </Field>
      <Field label={tr('Description')} className="sm:col-span-2">
        {(id) => <Textarea id={id} rows={3} maxLength={1000} value={value.description ?? ''} onChange={(e) => set({ description: e.target.value })} />}
      </Field>
    </div>
  );
};
