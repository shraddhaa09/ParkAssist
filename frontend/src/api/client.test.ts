import { beforeEach, describe, expect, it } from 'vitest';
import { AxiosError, AxiosHeaders } from 'axios';
import { getErrorMessage } from './client';

describe('API client error normalization', () => {
  beforeEach(() => {
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  });

  it('normalizes gateway 502/503/504 HTML pages without exposing HTML or AxiosError', () => {
    for (const status of [502, 503, 504]) {
      const err = new AxiosError('Bad Gateway', 'ERR_BAD_RESPONSE', undefined, undefined, {
        status,
        statusText: 'Bad Gateway',
        headers: new AxiosHeaders(),
        config: { headers: new AxiosHeaders() },
        data: '<html><body>502 Bad Gateway</body></html>',
      });
      const msg = getErrorMessage(err);
      expect(msg).toBe('The server is temporarily unavailable. Please try again.');
      expect(msg).not.toContain('<html>');
      expect(msg).not.toContain('AxiosError');
    }
  });

  it('normalizes request timeout and offline states', () => {
    const timeoutErr = new AxiosError('timeout of 20000ms exceeded', 'ECONNABORTED');
    expect(getErrorMessage(timeoutErr)).toBe('The request timed out. Please try again.');

    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    const offlineErr = new AxiosError('Network Error', 'ERR_NETWORK');
    expect(getErrorMessage(offlineErr)).toBe('You appear to be offline. Check your internet connection.');
  });

  it('preserves server business validation messages', () => {
    const err = new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', undefined, undefined, {
      status: 401,
      statusText: 'Unauthorized',
      headers: new AxiosHeaders(),
      config: { headers: new AxiosHeaders() },
      data: { status: 401, code: 'INVALID_CREDENTIALS', message: 'Invalid username or password.' },
    });
    expect(getErrorMessage(err)).toBe('Invalid username or password.');
  });
});
