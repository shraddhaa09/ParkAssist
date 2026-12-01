import axios, { type AxiosError } from 'axios';
import type { ApiError } from '../types';
import { getLanguage, tr } from '../i18n';
import { problemLines, serverFieldProblems } from '../lib/validation';

export const API_BASE_URL = import.meta.env.VITE_API_URL || '';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

/** Sign-in, refresh, registration and public calls never carry a token (a stale one would only get them rejected). */
const PUBLIC_PATH = /^\/(auth\/(login|super-admin\/login|refresh|onboarding|mfa\/verify|password-reset)|public\/|availability\/public\/)/;

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('parkassist_jwt');
  if (token && !PUBLIC_PATH.test(config.url ?? '')) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export const SESSION_KEYS = {
  token: 'parkassist_jwt',
  refresh: 'parkassist_refresh',
  user: 'parkassist_user',
  notice: 'parkassist_notice',
} as const;

/** Errors after which the stored session can never be refreshed. */
const REVOKED_CODES = new Set(['ACCOUNT_DISABLED', 'FACILITY_ACCESS_REVOKED', 'FACILITY_UNAVAILABLE', 'ROLE_CHANGED']);

export function clearSession(notice?: string) {
  localStorage.removeItem(SESSION_KEYS.token);
  localStorage.removeItem(SESSION_KEYS.refresh);
  localStorage.removeItem(SESSION_KEYS.user);
  if (notice) localStorage.setItem(SESSION_KEYS.notice, notice);
}

export function storeTokens(token: string, refreshToken?: string | null) {
  localStorage.setItem(SESSION_KEYS.token, token);
  if (refreshToken) localStorage.setItem(SESSION_KEYS.refresh, refreshToken);
}

let refreshing: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = localStorage.getItem(SESSION_KEYS.refresh);
  if (!refreshToken) return null;
  try {
    const res = await axios.post<{ token: string | null; refreshToken: string | null }>(`${API_BASE_URL}/auth/refresh`, { refreshToken });
    if (!res.data.token) return null;
    storeTokens(res.data.token, res.data.refreshToken);
    return res.data.token;
  } catch {
    return null;
  }
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiError>) => {
    const original = error.config as (typeof error.config & { _retried?: boolean }) | undefined;
    const url = original?.url ?? '';
    const isAuthCall = PUBLIC_PATH.test(url);
    if (error.response?.status === 401 && original && !isAuthCall && localStorage.getItem(SESSION_KEYS.token)) {
      const code = error.response.data?.code;
      if (!REVOKED_CODES.has(code ?? '') && !original._retried) {
        original._retried = true;
        refreshing ??= refreshAccessToken().finally(() => { refreshing = null; });
        const token = await refreshing;
        if (token) {
          original.headers.Authorization = `Bearer ${token}`;
          return apiClient(original);
        }
      }
      clearSession(error.response.data?.message ? localizeServerMessage(error.response.data.code, error.response.data.message) : tr('Your session has expired. Please sign in again.'));
      window.location.assign('/');
    }
    return Promise.reject(error);
  }
);

/** Server messages that include names or times are matched by their error code instead. */
const CODE_MESSAGES: Record<string, string> = {
  FACILITY_UNAVAILABLE: 'This facility is currently unavailable.',
  RATE_LIMIT_EXCEEDED: 'Your account is temporarily locked after repeated failed sign-ins. Try again later.',
};

export function localizeServerMessage(code: string | undefined, message: string): string {
  const translated = tr(message);
  if (translated !== message || getLanguage() === 'en') return translated;
  return code && CODE_MESSAGES[code] ? tr(CODE_MESSAGES[code]) : message;
}

export function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error) && error.response?.data) {
    const data = error.response.data as ApiError;
    const lines = problemLines(serverFieldProblems(data.details));
    if (lines.length) {
      const generic = !data.message || /^(The request is invalid\.|Invalid request\.|Validation failed.*)$/i.test(data.message);
      const intro = generic ? tr('Please correct the following:') : localizeServerMessage(data.code, data.message);
      return `${intro}\n${lines.map((line) => `• ${line}`).join('\n')}`;
    }
    if (data.message) {
      return localizeServerMessage(data.code, data.message);
    }
    if (data.code) {
      return `Error (${data.code}): ${data.status}`;
    }
  }
  if (error instanceof Error) {
    return error.message;
  }
  return tr('An unexpected error occurred. Please try again.');
}

/** Server validation problems keyed by field name (last path segment), for showing next to inputs. */
export function getFieldErrors(error: unknown): Record<string, string> {
  if (!axios.isAxiosError(error) || !error.response?.data) return {};
  const result: Record<string, string> = {};
  for (const p of serverFieldProblems((error.response.data as ApiError).details)) {
    const key = p.field.split('.').pop()?.replace(/\[\d+\]$/, '') ?? p.field;
    if (key && !result[key]) result[key] = p.label ? `${p.label} ${p.problem}` : p.problem;
  }
  return result;
}
