import type { AuditOutcome, FacilityStatus, PlatformAuditAction, RegistrationSource, RegistrationStatus } from './types';
import { localized } from '../i18n';

export const FACILITY_TYPE_LABELS: Record<string, string> = localized({
  MALL: 'Mall',
  PRIVATE: 'Private',
  COMMERCIAL: 'Commercial',
  OTHER: 'Other',
});

export const FACILITY_STATUS: Record<FacilityStatus, { label: string; tone: 'success' | 'warning' | 'neutral' }> = localized({
  ACTIVE: { label: 'Active', tone: 'success' },
  SUSPENDED: { label: 'Suspended', tone: 'warning' },
  DEACTIVATED: { label: 'Deactivated', tone: 'neutral' },
});

export const REGISTRATION_STATUS: Record<RegistrationStatus, { label: string; tone: 'warning' | 'success' | 'danger' }> = localized({
  PENDING: { label: 'Pending', tone: 'warning' },
  APPROVED: { label: 'Approved', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'danger' },
});

export const SOURCE_LABELS: Record<RegistrationSource, string> = localized({
  LEGACY: 'Existing',
  INITIAL_SETUP: 'Initial setup',
  SUPER_ADMIN: 'Platform admin',
  INVITATION: 'Invitation',
});

export const OUTCOME_TONE: Record<AuditOutcome, 'success' | 'danger' | 'warning'> = {
  SUCCESS: 'success',
  FAILURE: 'danger',
  DENIED: 'warning',
};

export const ACTION_LABELS: Record<PlatformAuditAction, string> = localized({
  SUPER_ADMIN_BOOTSTRAPPED: 'Super Admin provisioned',
  LOGIN_SUCCEEDED: 'Signed in',
  LOGIN_FAILED: 'Sign-in failed',
  LOGOUT: 'Signed out',
  PASSWORD_CHANGED: 'Password changed',
  FACILITY_REGISTERED: 'Facility registered',
  FACILITY_UPDATED: 'Facility updated',
  FACILITY_STATUS_CHANGED: 'Facility status changed',
  REGISTRATION_SUBMITTED: 'Registration submitted',
  REGISTRATION_APPROVED: 'Registration approved',
  REGISTRATION_REJECTED: 'Registration rejected',
  INVITATION_CREATED: 'Invitation created',
  INVITATION_REVOKED: 'Invitation revoked',
  INVITATION_USE_DENIED: 'Invitation refused',
  FACILITY_ADMIN_CREATED: 'Facility admin created',
  FACILITY_ADMIN_ASSIGNMENTS_CHANGED: 'Admin assignments changed',
  FACILITY_ADMIN_STATUS_CHANGED: 'Admin access changed',
  FACILITY_SWITCHED: 'Switched facility',
  PLATFORM_SETTINGS_UPDATED: 'Settings updated',
});

export const actionLabel = (action: string) =>
  (ACTION_LABELS as Record<string, string>)[action] ?? action.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
