import { tr } from '../i18n';
import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type { ApiError, FacilityType } from '../types';
import type {
  AuditEntry, AuditOutcome, FacilityAdmin, FacilityAdminDetail, FacilityDetail, FacilityDetailsInput, FacilityStatus,
  FacilitySummary, Invitation, NewAdminAccount, Overview, PageResponse, PlatformAnalytics, PlatformAuditAction,
  PlatformLoginResponse, PlatformSettings, Registration, RegistrationStatus,
} from './types';

/**
 * Platform administrator session. Stored under its own keys so a Super Admin session never mixes with a
 * facility session in the same browser.
 */
export const PLATFORM_KEYS = {
  token: 'parkassist_platform_jwt',
  refresh: 'parkassist_platform_refresh',
  user: 'parkassist_platform_user',
  notice: 'parkassist_platform_notice',
} as const;

const base = import.meta.env.VITE_API_URL || '';
export const platformClient = axios.create({ baseURL: base, timeout: 20_000, headers: { 'Content-Type': 'application/json' } });

/** Sign-in, refresh, registration and public calls never carry a token (a stale one would only get them rejected). */
export const PUBLIC_AUTH_PATH = /^\/(auth\/(login|super-admin\/login|refresh|onboarding|mfa\/verify|password-reset)|public\/|availability\/public\/)/;

platformClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(PLATFORM_KEYS.token);
  if (token && !PUBLIC_AUTH_PATH.test(config.url ?? '')) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

type PlatformRefreshResult =
  | { status: 'ok'; token: string }
  | { status: 'revoked' }
  | { status: 'transient' };

let refreshing: Promise<PlatformRefreshResult> | null = null;

async function refreshAccessToken(): Promise<PlatformRefreshResult> {
  const refreshToken = localStorage.getItem(PLATFORM_KEYS.refresh);
  if (!refreshToken) return { status: 'revoked' };
  try {
    const res = await axios.post<PlatformLoginResponse>(`${base}/auth/refresh`, { refreshToken }, { timeout: 15_000 });
    if (!res.data.token || res.data.user?.role !== 'SUPER_ADMIN') return { status: 'revoked' };
    localStorage.setItem(PLATFORM_KEYS.token, res.data.token);
    if (res.data.refreshToken) localStorage.setItem(PLATFORM_KEYS.refresh, res.data.refreshToken);
    return { status: 'ok', token: res.data.token };
  } catch (err) {
    if (axios.isAxiosError(err) && err.response && (err.response.status === 401 || err.response.status === 403)) {
      return { status: 'revoked' };
    }
    return { status: 'transient' };
  }
}

export function clearPlatformSession(notice?: string) {
  localStorage.removeItem(PLATFORM_KEYS.token);
  localStorage.removeItem(PLATFORM_KEYS.refresh);
  localStorage.removeItem(PLATFORM_KEYS.user);
  if (notice) sessionStorage.setItem(PLATFORM_KEYS.notice, notice);
}

platformClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiError>) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;
    const isAuthCall = PUBLIC_AUTH_PATH.test(original?.url ?? '');
    if (error.response?.status === 401 && original && !original._retried && !isAuthCall) {
      original._retried = true;
      refreshing = refreshing ?? refreshAccessToken().finally(() => { refreshing = null; });
      const result = await refreshing;
      if (result.status === 'ok') {
        original.headers.Authorization = `Bearer ${result.token}`;
        return platformClient(original);
      }
      if (result.status === 'transient') {
        return Promise.reject(error);
      }
      const message = tr(error.response.data?.message ?? 'Your session has expired. Please sign in again.');
      clearPlatformSession(message);
      if (!window.location.pathname.startsWith('/super-admin/login')) window.location.assign('/super-admin/login');
    }
    return Promise.reject(error);
  },
);

const get = async <T>(url: string, params?: Record<string, unknown>) =>
  (await platformClient.get<T>(url, { params: clean(params) })).data;
const post = async <T>(url: string, body?: unknown) => (await platformClient.post<T>(url, body)).data;
const put = async <T>(url: string, body?: unknown) => (await platformClient.put<T>(url, body)).data;

function clean(params?: Record<string, unknown>) {
  if (!params) return undefined;
  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0)));
}

export const platformAuth = {
  login: (username: string, password: string, captchaId?: string, captchaAnswer?: string) =>
    post<PlatformLoginResponse>('/auth/super-admin/login', { username, password, captchaId, captchaAnswer }),
  verifyMfa: (mfaToken: string, code: string) => post<PlatformLoginResponse>('/auth/mfa/verify', { mfaToken, code }),
  logout: () => post<{ message: string }>('/auth/logout'),
  me: () => get<PlatformLoginResponse['user']>('/auth/me'),
  changePassword: (currentPassword: string, newPassword: string, confirmPassword: string) =>
    post<{ message: string }>('/auth/change-password', { currentPassword, newPassword, confirmPassword }),
};

export const platformApi = {
  overview: (tz: string) => get<Overview>('/platform/overview', { tz }),

  facilities: (params: { q?: string; type?: FacilityType | ''; city?: string; state?: string; status?: FacilityStatus | ''; sort?: string; page: number; size: number }) =>
    get<PageResponse<FacilitySummary>>('/platform/facilities', params),
  facilityFilters: () => get<{ cities: string[]; states: string[] }>('/platform/facilities/filters'),
  facility: (id: string) => get<FacilityDetail>(`/platform/facilities/${id}`),
  registerFacility: (facility: FacilityDetailsInput, newAdmin: NewAdminAccount | null, existingAdminIds: string[]) =>
    post<FacilityDetail>('/platform/facilities', { facility, newAdmin, existingAdminIds }),
  updateFacility: (id: string, facility: FacilityDetailsInput) => put<FacilityDetail>(`/platform/facilities/${id}`, facility),
  changeFacilityStatus: (id: string, status: FacilityStatus, reason?: string) =>
    post<FacilitySummary>(`/platform/facilities/${id}/status`, { status, reason }),

  registrations: (status: RegistrationStatus | '', page: number, size: number) =>
    get<PageResponse<Registration>>('/platform/registrations', { status, page, size }),
  approveRegistration: (id: string, note?: string) => post<Registration>(`/platform/registrations/${id}/approve`, { note }),
  rejectRegistration: (id: string, reason: string) => post<Registration>(`/platform/registrations/${id}/reject`, { reason }),

  invitations: (page: number, size: number) => get<PageResponse<Invitation>>('/platform/invitations', { page, size }),
  createInvitation: (body: { intendedFor?: string; expiresInHours: number; maxUses: number; requiresApproval: boolean }) =>
    post<Invitation>('/platform/invitations', { ...body, role: 'ADMIN' }),
  revokeInvitation: (id: string) => post<Invitation>(`/platform/invitations/${id}/revoke`),

  admins: (params: { q?: string; facilityId?: string; active?: boolean | ''; page: number; size: number }) =>
    get<PageResponse<FacilityAdmin>>('/platform/admins', params),
  admin: (id: string) => get<FacilityAdminDetail>(`/platform/admins/${id}`),
  createAdmin: (account: NewAdminAccount, facilityIds: string[]) => post<FacilityAdminDetail>('/platform/admins', { account, facilityIds }),
  updateAssignments: (id: string, facilityIds: string[], homeFacilityId?: string) =>
    put<FacilityAdminDetail>(`/platform/admins/${id}/assignments`, { facilityIds, homeFacilityId }),
  setAdminActive: (id: string, active: boolean, reason?: string) => post<FacilityAdminDetail>(`/platform/admins/${id}/status`, { active, reason }),

  analytics: (params: { from: string; to: string; tz: string; granularity: string; facilityIds: string[] }) =>
    (async () => {
      const search = new URLSearchParams();
      Object.entries(params).forEach(([key, value]) => {
        if (Array.isArray(value)) value.forEach((v) => search.append(key, v));
        else if (value) search.set(key, String(value));
      });
      return (await platformClient.get<PlatformAnalytics>(`/platform/analytics?${search.toString()}`)).data;
    })(),

  audit: (params: { from?: string; to?: string; tz: string; action?: PlatformAuditAction | ''; actor?: string; facilityId?: string; outcome?: AuditOutcome | ''; page: number; size: number }) =>
    get<PageResponse<AuditEntry>>('/platform/audit-logs', params),

  settings: () => get<PlatformSettings>('/platform/settings'),
  updateSettings: (body: { invitationRegistrationEnabled: boolean; defaultInvitationExpiryHours: number; maxInvitationUses: number; supportEmail: string | null }) =>
    put<PlatformSettings>('/platform/settings', body),

  /** All facilities (for pickers), fetched page by page. */
  allFacilities: async (): Promise<FacilitySummary[]> => {
    const all: FacilitySummary[] = [];
    for (let page = 0; page < 50; page++) {
      const res = await platformApi.facilities({ page, size: 100, sort: 'name' });
      all.push(...res.items);
      if (all.length >= res.total || res.items.length === 0) break;
    }
    return all;
  },
};
