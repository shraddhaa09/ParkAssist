import { tr } from '../i18n';

/**
 * Human-readable names for request fields the server may report. Anything not listed is derived from
 * the field name itself ("holdTimeoutSeconds" -> "Hold timeout seconds").
 */
const FIELD_LABELS: Record<string, string> = {
  adminName: 'Full name',
  name: 'Name',
  username: 'Username',
  password: 'Password',
  confirmPassword: 'Confirm password',
  currentPassword: 'Current password',
  newPassword: 'New password',
  facilityName: 'Facility name',
  facilityType: 'Facility type',
  address: 'Address',
  city: 'City',
  state: 'State',
  postalCode: 'Postal code',
  contactPhone: 'Contact number',
  contactEmail: 'Facility email',
  totalCapacity: 'Total capacity',
  floors: 'Number of floors',
  operatingHours: 'Operating hours',
  description: 'Description',
  holdTimeoutSeconds: 'Hold timeout (seconds)',
  invitationCode: 'Invitation code',
  licensePlate: 'Registration number',
  plate: 'Registration number',
  vehicleCategory: 'Vehicle type',
  shiftZone: 'Shift Zone',
  role: 'Role',
  accountHolderName: 'Account holder name',
  accountNumber: 'Account number',
  bankName: 'Bank name',
  ifscCode: 'IFSC code',
  upiId: 'UPI ID',
  transactionReference: 'Transaction reference (UTR)',
  amount: 'Amount',
  method: 'Payment method',
  reason: 'Reason',
  note: 'Note (optional)',
  baseRate: 'Base Rate (₹)',
  hourlyRate: 'Hourly Rate (₹)',
  dailyRate: 'Daily Rate',
  maxCapacity: 'Maximum Capacity',
  slotNumber: 'Slot Number',
  featureName: 'Name',
  category: 'Category',
  position: 'Location',
  identifier: 'Identifier',
  expiresInHours: 'Valid for (hours)',
  maxUses: 'Maximum uses',
  intendedFor: 'Intended facility or organisation',
  defaultInvitationExpiryHours: 'Default invitation validity (hours)',
  maxInvitationUses: 'Maximum uses per invitation',
  supportEmail: 'Support email',
  facilityIds: 'Facilities',
  status: 'Status',
};

const humanize = (key: string) => {
  const words = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** "facility.contactEmail" -> "Facility email", "locations[1].position" -> "Location 2 · Location". */
export function fieldLabel(path: string): string {
  if (!path || path === 'request') return '';
  const parts = path.split('.');
  const last = parts[parts.length - 1].replace(/\[\d+\]$/, '');
  const parent = parts.length > 1 ? parts[parts.length - 2] : '';
  let label: string;
  if (last === 'name' && /^facility/i.test(parent)) label = tr('Facility name');
  else if (last === 'name' && /admin|account/i.test(parent)) label = tr('Full name');
  else label = tr(FIELD_LABELS[last] ?? humanize(last));
  const index = parts.map((p) => /\[(\d+)\]$/.exec(p)).find(Boolean);
  if (index && !/\[\d+\]$/.test(parts[parts.length - 1])) label = `${tr('Location {0}', { 0: Number(index[1]) + 1 })} · ${label}`;
  return label;
}

/** Turns the server's standard validation wording into plain, translated text. */
export function describeProblem(message: string): string {
  const m = message.trim();
  let r: RegExpExecArray | null;
  if (/^(must not be (blank|null|empty)|may not be (blank|null|empty))\.?$/i.test(m)) return tr('is required');
  if ((r = /^size must be between (\d+) and (\d+)$/i.exec(m))) {
    return r[1] === '0' ? tr('must be at most {0} characters', { 0: r[2] }) : tr('must be {0}–{1} characters', { 0: r[1], 1: r[2] });
  }
  if ((r = /^must be greater than or equal to (\S+)$/i.exec(m))) return tr('must be at least {0}', { 0: r[1] });
  if ((r = /^must be less than or equal to (\S+)$/i.exec(m))) return tr('must be at most {0}', { 0: r[1] });
  if ((r = /^must be greater than (\S+)$/i.exec(m))) return tr('must be more than {0}', { 0: r[1] });
  if (/^must be a well-formed email address$/i.test(m)) return tr('must be a valid email address');
  if (/^must match ".*"$/i.test(m)) return tr('has an invalid format');
  if (/^must be (a )?(positive|greater than 0)/i.test(m)) return tr('must be more than {0}', { 0: 0 });
  if (/^must be a future date$/i.test(m)) return tr('must be in the future');
  return tr(m);
}

export interface ServerFieldProblem {
  field: string;
  label: string;
  problem: string;
}

/** Field problems in a server error response (400 INVALID_REQUEST), in display form. */
export function serverFieldProblems(details: unknown): ServerFieldProblem[] {
  if (!Array.isArray(details)) return [];
  return details.flatMap((d: unknown) => {
    if (typeof d !== 'object' || d === null || !('message' in d)) return [];
    const field = 'field' in d && typeof d.field === 'string' ? d.field : '';
    const message = typeof d.message === 'string' ? d.message : '';
    return message ? [{ field, label: fieldLabel(field), problem: describeProblem(message) }] : [];
  });
}

/** "Full name: is required" lines, one per problem. */
export function problemLines(problems: ServerFieldProblem[]): string[] {
  return problems.map((p) => (p.label ? `${p.label}: ${p.problem}` : p.problem.charAt(0).toUpperCase() + p.problem.slice(1)));
}
