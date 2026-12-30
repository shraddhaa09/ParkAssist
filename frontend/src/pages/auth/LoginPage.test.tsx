import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import axios, { AxiosError, AxiosHeaders } from 'axios';
import { LoginPage } from './LoginPage';
import type { DemoPreset } from '../../config/demoConfig';
import { setLanguage } from '../../i18n';
import { LanguageProvider } from '../../context/LanguageContext';
import { backendHealthService } from '../../services/backendHealthService';

const mockEstablish = vi.fn();
const mockClearNotice = vi.fn();
const mockLoginApi = vi.fn();
const mockVerifyMfaApi = vi.fn();

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    establish: mockEstablish,
    notice: null,
    clearNotice: mockClearNotice,
  }),
}));

vi.mock('../../api/authApi', () => ({
  authApi: {
    login: (...args: unknown[]) => mockLoginApi(...args),
    verifyMfa: (...args: unknown[]) => mockVerifyMfaApi(...args),
  },
}));

const PUBLIC_PRESETS: DemoPreset[] = [
  { role: 'ADMIN', label: 'Admin', username: 'demo_admin', password: 'DummyAdmin!1' },
  { role: 'STAFF_ENTRY', label: 'Entry Staff', username: 'demo_entry', password: 'DummyEntry!2' },
  { role: 'STAFF_EXIT', label: 'Exit Staff', username: 'demo_exit', password: 'DummyExit!3' },
];

function renderLogin(presets: DemoPreset[] = PUBLIC_PRESETS) {
  return render(
    <LanguageProvider>
      <LoginPage onNavigateToOnboarding={vi.fn()} publicDemoPresets={presets} />
    </LanguageProvider>
  );
}

describe('LoginPage Public Demo Autofill & Auth Flow', () => {
  let healthGetSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    backendHealthService.resetForTests();
    healthGetSpy = vi.spyOn(axios, 'get').mockResolvedValue({ status: 200, data: { status: 'UP' } });
    setLanguage('en');
  });

  afterEach(() => {
    backendHealthService.resetForTests();
    healthGetSpy.mockRestore();
  });

  it('hides the public demo section when presets are empty', () => {
    renderLogin([]);
    expect(screen.queryByText('Explore ParkAssist')).not.toBeInTheDocument();
  });

  it('renders public demo buttons as type="button" and autofills without submitting or calling API', () => {
    renderLogin();

    const adminBtn = screen.getByRole('button', { name: /fill demo credentials for admin/i });
    const entryBtn = screen.getByRole('button', { name: /fill demo credentials for entry staff/i });
    const exitBtn = screen.getByRole('button', { name: /fill demo credentials for exit staff/i });

    expect(adminBtn).toHaveAttribute('type', 'button');
    expect(entryBtn).toHaveAttribute('type', 'button');
    expect(exitBtn).toHaveAttribute('type', 'button');

    const usernameInput = document.getElementById('login-username') as HTMLInputElement;
    const passwordInput = document.getElementById('login-password') as HTMLInputElement;

    // Password remains masked by default
    expect(passwordInput.type).toBe('password');

    // Click Admin
    fireEvent.click(adminBtn);
    expect(usernameInput.value).toBe('demo_admin');
    expect(passwordInput.value).toBe('DummyAdmin!1');
    expect(adminBtn).toHaveAttribute('aria-pressed', 'true');
    expect(mockLoginApi).not.toHaveBeenCalled();
    expect(mockEstablish).not.toHaveBeenCalled();

    // Rapidly switch Entry -> Exit -> Admin
    fireEvent.click(entryBtn);
    expect(usernameInput.value).toBe('demo_entry');
    expect(passwordInput.value).toBe('DummyEntry!2');
    expect(entryBtn).toHaveAttribute('aria-pressed', 'true');
    expect(adminBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(exitBtn);
    expect(usernameInput.value).toBe('demo_exit');
    expect(passwordInput.value).toBe('DummyExit!3');

    fireEvent.click(adminBtn);
    expect(usernameInput.value).toBe('demo_admin');
    expect(passwordInput.value).toBe('DummyAdmin!1');
    expect(mockLoginApi).not.toHaveBeenCalled();
  });

  it('clears demo password and selected indicator when username is manually changed', () => {
    renderLogin();
    const adminBtn = screen.getByRole('button', { name: /fill demo credentials for admin/i });
    fireEvent.click(adminBtn);

    const usernameInput = document.getElementById('login-username') as HTMLInputElement;
    const passwordInput = document.getElementById('login-password') as HTMLInputElement;
    expect(passwordInput.value).toBe('DummyAdmin!1');

    fireEvent.change(usernameInput, { target: { value: 'other_user' } });
    expect(usernameInput.value).toBe('other_user');
    expect(passwordInput.value).toBe('');
    expect(adminBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('preserves password visibility toggle and manual login', async () => {
    mockLoginApi.mockResolvedValueOnce({ token: 'jwt-1', user: { id: '1', role: 'ADMIN', username: 'manual' } });
    renderLogin();

    const usernameInput = document.getElementById('login-username') as HTMLInputElement;
    const passwordInput = document.getElementById('login-password') as HTMLInputElement;
    const toggleBtn = screen.getByRole('button', { name: /show password/i });
    fireEvent.click(toggleBtn);
    expect(passwordInput.type).toBe('text');
    fireEvent.click(screen.getByRole('button', { name: /hide password/i }));
    expect(passwordInput.type).toBe('password');

    fireEvent.change(usernameInput, { target: { value: 'manual' } });
    fireEvent.change(passwordInput, { target: { value: 'ManualPass!1' } });
    fireEvent.submit(passwordInput.closest('form')!);

    await waitFor(() => {
      expect(mockLoginApi).toHaveBeenCalledWith('manual', 'ManualPass!1', undefined, undefined);
      expect(mockEstablish).toHaveBeenCalled();
    });
  });

  it('disables role buttons during loading and prevents duplicate submissions', async () => {
    let resolveLogin!: (val: unknown) => void;
    mockLoginApi.mockImplementation(() => new Promise((res) => { resolveLogin = res; }));
    renderLogin();

    const adminBtn = screen.getByRole('button', { name: /fill demo credentials for admin/i });
    fireEvent.click(adminBtn);

    const form = (document.getElementById('login-password') as HTMLInputElement).closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(mockLoginApi).toHaveBeenCalledTimes(1);
    expect(adminBtn).toBeDisabled();

    resolveLogin({ token: 'jwt-ok', user: { id: '1', role: 'ADMIN', username: 'demo_admin' } });
    await waitFor(() => expect(adminBtn).not.toBeDisabled());
  });

  it('handles CAPTCHA error, clears stale CAPTCHA on role switch, and hides demo buttons during MFA', async () => {
    const captchaErr = new AxiosError(
      'Bad Request',
      '400',
      undefined,
      undefined,
      {
        status: 400,
        statusText: 'Bad Request',
        headers: new AxiosHeaders(),
        config: { headers: new AxiosHeaders() },
        data: {
          code: 'CAPTCHA_REQUIRED',
          message: 'Security verification required.',
          details: { challengeId: 'c-123', question: 'What is 2 + 3?' },
        },
      }
    );
    mockLoginApi.mockRejectedValueOnce(captchaErr);
    renderLogin();

    fireEvent.click(screen.getByRole('button', { name: /fill demo credentials for admin/i }));
    const form = (document.getElementById('login-password') as HTMLInputElement).closest('form')!;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(screen.getByLabelText('What is 2 + 3?')).toBeInTheDocument();
    });

    // Switching to another demo role clears stale CAPTCHA and outdated error
    fireEvent.click(screen.getByRole('button', { name: /fill demo credentials for entry staff/i }));
    expect(screen.queryByLabelText('What is 2 + 3?')).not.toBeInTheDocument();
    expect(screen.queryByText('Security verification required.')).not.toBeInTheDocument();

    // Active MFA hides demo buttons
    mockLoginApi.mockResolvedValueOnce({ mfaRequired: true, mfaToken: 'mfa-xyz' });
    fireEvent.submit(form);
    await waitFor(() => {
      expect(screen.getByLabelText(/authenticator code/i)).toBeInTheDocument();
      expect(screen.queryByText('Explore ParkAssist')).not.toBeInTheDocument();
    });
  });

  it.each(['RATE_LIMIT_EXCEEDED', undefined])('shows Retry-After for 429 (code %s) and permits manual recovery', async (code) => {
    const response = {
      status: 429,
      statusText: 'Too Many Requests',
      headers: new AxiosHeaders({ 'retry-after': '45' }),
      config: { headers: new AxiosHeaders() },
      data: { status: 429, code, message: 'Please wait a moment.' },
    };
    mockLoginApi.mockRejectedValueOnce(new AxiosError('Too Many Requests', '429', undefined, undefined, response));
    renderLogin();
    fireEvent.click(screen.getByRole('button', { name: /fill demo credentials for admin/i }));
    const form = (document.getElementById('login-password') as HTMLInputElement).closest('form')!;
    fireEvent.submit(form);

    expect(await screen.findByText(/45 seconds/i)).toBeInTheDocument();
    expect(mockLoginApi).toHaveBeenCalledTimes(1);
    expect(mockEstablish).not.toHaveBeenCalled();

    mockLoginApi.mockResolvedValueOnce({ token: 'test-token', user: { role: 'ADMIN', username: 'demo_admin' } });
    fireEvent.submit(form);
    await waitFor(() => expect(mockEstablish).toHaveBeenCalledTimes(1));
    expect(mockLoginApi).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/45 seconds/i)).not.toBeInTheDocument();
  });

  it.each([undefined, '0', '-1', '45invalid'])('falls back to the server message for Retry-After %s', async (value) => {
    const headers = new AxiosHeaders();
    if (value !== undefined) headers.set('retry-after', value);
    mockLoginApi.mockRejectedValueOnce(new AxiosError('Too Many Requests', '429', undefined, undefined, {
      status: 429,
      statusText: 'Too Many Requests',
      headers,
      config: { headers: new AxiosHeaders() },
      data: { status: 429, code: 'RATE_LIMIT_EXCEEDED', message: 'Please wait a moment.' },
    }));
    renderLogin();
    fireEvent.click(screen.getByRole('button', { name: /fill demo credentials for admin/i }));
    fireEvent.submit(document.getElementById('login-password')!.closest('form')!);
    expect(await screen.findByText('Please wait a moment.')).toBeInTheDocument();
    expect(mockLoginApi).toHaveBeenCalledTimes(1);
    expect(mockEstablish).not.toHaveBeenCalled();
  });

  it('renders localized Hindi and Marathi strings for the public demo section', () => {
    const { rerender } = renderLogin();
    expect(screen.getByText('Explore ParkAssist')).toBeInTheDocument();

    act(() => setLanguage('hi'));
    rerender(
      <LanguageProvider>
        <LoginPage onNavigateToOnboarding={vi.fn()} publicDemoPresets={PUBLIC_PRESETS} />
      </LanguageProvider>
    );
    expect(screen.getByText('ParkAssist एक्सप्लोर करें')).toBeInTheDocument();

    act(() => setLanguage('mr'));
    rerender(
      <LanguageProvider>
        <LoginPage onNavigateToOnboarding={vi.fn()} publicDemoPresets={PUBLIC_PRESETS} />
      </LanguageProvider>
    );
    expect(screen.getByText('ParkAssist एक्सप्लोर करा')).toBeInTheDocument();
  });

  it('shows cold-start feedback, allows demo autofill during startup, and enables Sign In without auto-submit when ready', async () => {
    healthGetSpy.mockRejectedValueOnce(
      new AxiosError('Bad Gateway', 'ERR_BAD_RESPONSE', undefined, undefined, {
        status: 502,
        statusText: 'Bad Gateway',
        headers: new AxiosHeaders(),
        config: { headers: new AxiosHeaders() },
        data: '<html>502</html>',
      }),
    );

    renderLogin();

    expect(await screen.findByText(/preparing your workspace/i)).toBeInTheDocument();
    const signInBtn = screen.getByRole('button', { name: /sign in/i });
    expect(signInBtn).toBeDisabled();

    // Demo autofill still works during startup and keeps credentials populated
    fireEvent.click(screen.getByRole('button', { name: /fill demo credentials for admin/i }));
    const usernameInput = document.getElementById('login-username') as HTMLInputElement;
    const passwordInput = document.getElementById('login-password') as HTMLInputElement;
    expect(usernameInput.value).toBe('demo_admin');
    expect(passwordInput.value).toBe('DummyAdmin!1');
    expect(mockLoginApi).not.toHaveBeenCalled();

    // Manual retry succeeds -> server ready, Sign In enabled, no auto-submit
    healthGetSpy.mockResolvedValueOnce({ status: 200, data: { status: 'UP' } });
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));

    expect(await screen.findByText('Server ready.')).toBeInTheDocument();
    expect(signInBtn).not.toBeDisabled();
    expect(usernameInput.value).toBe('demo_admin');
    expect(passwordInput.value).toBe('DummyAdmin!1');
    expect(mockLoginApi).not.toHaveBeenCalled();
  });

  it('does not permanently block Sign In when /health is unavailable (e.g. HTTP 500)', async () => {
    healthGetSpy.mockRejectedValueOnce(
      new AxiosError('Internal Error', 'ERR_BAD_RESPONSE', undefined, undefined, {
        status: 500,
        statusText: 'Internal Server Error',
        headers: new AxiosHeaders(),
        config: { headers: new AxiosHeaders() },
        data: {},
      }),
    );

    renderLogin();
    expect(await screen.findByText(/temporarily unavailable/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in/i })).not.toBeDisabled();
  });

  it('preserves entered credentials and never shows invalid password on 502 or network failure during login', async () => {
    renderLogin();
    await screen.findByText('Server ready.');

    const usernameInput = document.getElementById('login-username') as HTMLInputElement;
    const passwordInput = document.getElementById('login-password') as HTMLInputElement;
    fireEvent.change(usernameInput, { target: { value: 'demo_admin' } });
    fireEvent.change(passwordInput, { target: { value: 'MySecret!1' } });

    mockLoginApi.mockRejectedValueOnce(
      new AxiosError('Bad Gateway', 'ERR_BAD_RESPONSE', undefined, undefined, {
        status: 502,
        statusText: 'Bad Gateway',
        headers: new AxiosHeaders(),
        config: { headers: new AxiosHeaders() },
        data: '<html>502</html>',
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText(/server is temporarily unavailable/i)).toBeInTheDocument();
    expect(screen.queryByText(/invalid username or password/i)).not.toBeInTheDocument();
    expect(mockLoginApi).toHaveBeenCalledTimes(1);
    expect(usernameInput.value).toBe('demo_admin');
    expect(passwordInput.value).toBe('MySecret!1');
  });
});
