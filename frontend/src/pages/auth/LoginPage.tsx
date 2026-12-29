import { PasswordInput } from '../../components/ui';
import { LanguageSwitcher } from '../../components/common/LanguageSwitcher';
import { AuthBackground } from '../../components/common/AuthBackground';
import React, { useState } from 'react';
import axios from 'axios';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { authApi } from '../../api/authApi';
import { getErrorMessage } from '../../api/client';
import { Alert } from '../../components/common/Alert';
import { BackendStatus } from '../../components/common/BackendStatus';
import { useBackendStatus } from '../../hooks/useBackendStatus';
import { Car, Lock, User, LogIn, ArrowRight, Sparkles, Check } from 'lucide-react';
import { tr } from '../../i18n';
import {
  DEV_DEMO_PRESETS,
  getPublicDemoPresets,
  type DemoPreset,
  type DemoRoleKey,
} from '../../config/demoConfig';

interface LoginPageProps {
  onNavigateToOnboarding: () => void;
  publicDemoPresets?: DemoPreset[];
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onNavigateToOnboarding,
  publicDemoPresets,
}) => {
  const { establish, notice, clearNotice } = useAuth();
  const { t } = useLanguage();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [captcha, setCaptcha] = useState<{ challengeId: string; question: string } | null>(null);
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [platformAccount, setPlatformAccount] = useState(false);
  const [selectedDemo, setSelectedDemo] = useState<{
    role: DemoRoleKey;
    source: 'public' | 'dev';
  } | null>(null);

  const resolvedPublicPresets = publicDemoPresets ?? getPublicDemoPresets();
  const backendStatus = useBackendStatus();
  const isServerBlocked =
    backendStatus.status === 'starting' ||
    backendStatus.status === 'retrying' ||
    backendStatus.status === 'offline';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || isServerBlocked) return;
    setError(null);
    setPlatformAccount(false);
    setLoading(true);

    try {
      const response = mfaToken
        ? await authApi.verifyMfa(mfaToken, mfaCode.trim())
        : await authApi.login(username.trim(), password, captcha?.challengeId, captcha ? captchaAnswer.trim() : undefined);
      if (response.mfaRequired && response.mfaToken) {
        setMfaToken(response.mfaToken);
        return;
      }
      if (response.captchaRequired && response.captchaChallenge) {
        setCaptcha(response.captchaChallenge);
        setCaptchaAnswer('');
        setError(tr('Answer the security question to continue.'));
        return;
      }
      await establish(response, username.trim());
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const data = err.response?.data as {
          code?: string;
          challenge?: { challengeId: string; question: string };
          details?: { challengeId?: string; question?: string } | unknown[];
        } | undefined;
        if (data?.code === 'USE_PLATFORM_LOGIN') setPlatformAccount(true);
        const challenge = data?.challenge ?? (!Array.isArray(data?.details) ? data?.details : undefined);
        if (data?.code === 'CAPTCHA_REQUIRED' && challenge?.challengeId) {
          setCaptcha({ challengeId: challenge.challengeId, question: challenge.question ?? '' });
          setCaptchaAnswer('');
        }
        if (err.response?.status === 429) {
          const retryHeader = String(err.response.headers?.['retry-after'] ?? '').trim();
          const retrySeconds = /^\d+$/.test(retryHeader) ? Number(retryHeader) : NaN;
          if (Number.isSafeInteger(retrySeconds) && retrySeconds > 0) {
            setError(tr('Too many attempts. Please wait {seconds} seconds before trying again.', { seconds: retrySeconds }));
            return;
          }
        }
      }
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handleDemoPreset = (
    u: string,
    p: string,
    role?: DemoRoleKey,
    source: 'public' | 'dev' = 'dev',
  ) => {
    if (loading || mfaToken) return;
    setUsername(u);
    setPassword(p);
    setError(null);
    setPlatformAccount(false);
    setCaptcha(null);
    setCaptchaAnswer('');
    setSelectedDemo(role ? { role, source } : null);
  };

  return (
    <div className="relative isolate min-h-screen overflow-hidden bg-slate-950 flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <AuthBackground />
      <div className="fixed right-4 top-4 z-40"><LanguageSwitcher variant="dark" /></div>
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="flex justify-center">
          <div className="bg-brand-600 text-white p-3.5 rounded-2xl shadow-xl ring-4 ring-brand-500/30">
            <Car className="w-9 h-9" />
          </div>
        </div>
        <h2 className="mt-4 text-center text-3xl font-black tracking-tight text-white drop-shadow-lg">
          {t('appName')}
        </h2>
        <p className="mt-1 text-center text-xs font-medium text-white/85 drop-shadow">
          {t('tagline')}
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md px-4 sm:px-0">
        <div className="bg-white py-8 px-6 shadow-2xl rounded-3xl sm:px-10 border border-slate-100">
          <div className="mb-6">
            <h3 className="text-lg font-bold text-slate-900">{t('loginTitle')}</h3>
            <p className="text-xs text-slate-500 mt-0.5">{t('loginSubtitle')}</p>
          </div>

          {notice && <Alert type="warning" message={notice} className="mb-5" onClose={clearNotice} />}
          {error && <Alert type="error" message={error} className="mb-5" onClose={() => setError(null)} />}
          {platformAccount && (
            <a href="/super-admin/login" className="mb-5 block rounded-xl bg-slate-900 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-slate-800">
              {tr('Go to the Super Admin sign-in')}
            </a>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                {t('username')}
              </label>
              <div className="relative rounded-xl shadow-xs">
                <div className="absolute inset-y-0 left-0 z-10 pl-3 flex items-center pointer-events-none text-slate-400">
                  <User className="w-4 h-4" />
                </div>
                <input
                  id="login-username"
                  type="text"
                  required
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (selectedDemo) {
                      setSelectedDemo(null);
                      setPassword('');
                    }
                  }}
                  className="block w-full pl-10 pr-3 py-2.5 border border-slate-300 rounded-xl text-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 transition-colors"
                  placeholder={tr('admin')}
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                {t('password')}
              </label>
              <div className="relative rounded-xl shadow-xs">
                <div className="absolute inset-y-0 left-0 z-10 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4" />
                </div>
                <PasswordInput
                  id="login-password"
                  required
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (selectedDemo) setSelectedDemo(null);
                  }}
                  inputClassName="block w-full pl-10 pr-10 py-2.5 border border-slate-300 rounded-xl text-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 transition-colors"
                  placeholder="••••••••"
                />
              </div>
            </div>

            {mfaToken && (
              <div>
                <label htmlFor="mfa-code" className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">{tr('Authenticator code')}</label>
                <input id="mfa-code" inputMode="numeric" autoComplete="one-time-code" required maxLength={8} value={mfaCode} onChange={(e) => setMfaCode(e.target.value)}
                  className="block w-full px-3 py-2.5 border border-slate-300 rounded-xl text-sm tracking-widest focus:outline-none focus:ring-2 focus:ring-brand-500" placeholder="123456" autoFocus />
                <p className="mt-1 text-xs text-slate-500">{tr('Enter the 6-digit code from your authenticator app.')}</p>
              </div>
            )}
            {captcha && !mfaToken && (
              <div>
                <label htmlFor="captcha" className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">{captcha.question}</label>
                <input id="captcha" required value={captchaAnswer} onChange={(e) => setCaptchaAnswer(e.target.value)}
                  className="block w-full px-3 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
              </div>
            )}

            <BackendStatus
              status={backendStatus.status}
              withinGracePeriod={backendStatus.withinGracePeriod}
              onRetry={backendStatus.retry}
            />

            <button
              type="submit"
              disabled={loading || isServerBlocked}
              className="w-full flex justify-center items-center gap-2 py-3 px-4 border border-transparent rounded-xl shadow-md text-sm font-bold text-white bg-brand-600 hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-brand-500 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed mt-2"
            >
              {loading ? (
                t('loading')
              ) : (
                <>
                  <LogIn className="w-4 h-4" />
                  {t('signIn')}
                </>
              )}
            </button>
          </form>

          {!mfaToken && resolvedPublicPresets.length > 0 && (
            <section
              aria-label={tr('Explore ParkAssist')}
              className="mt-6 pt-5 border-t border-slate-200"
            >
              <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-slate-800">
                <Sparkles className="w-3.5 h-3.5 text-brand-600 shrink-0" aria-hidden />
                <span>{tr('Explore ParkAssist')}</span>
              </div>
              <p className="mt-1 text-center text-[11px] text-slate-500">
                {tr('Choose a demo role to automatically fill the login credentials.')}
              </p>
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                {resolvedPublicPresets.map((preset) => {
                  const isSelected = selectedDemo?.source === 'public' && selectedDemo.role === preset.role;
                  return (
                    <button
                      key={preset.role}
                      type="button"
                      disabled={loading}
                      aria-pressed={isSelected}
                      aria-label={tr('Fill demo credentials for {role}', { role: tr(preset.label) })}
                      onClick={() => handleDemoPreset(preset.username, preset.password, preset.role, 'public')}
                      className={`min-h-[38px] px-2.5 py-2 rounded-xl border text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-1 ${
                        isSelected
                          ? 'bg-brand-50 border-brand-500 text-brand-800 ring-1 ring-brand-500/40 shadow-xs'
                          : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5 text-brand-600 shrink-0" aria-hidden />}
                      <span className="truncate">{tr(preset.label)}</span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2.5 text-center text-[11px] text-slate-400">
                {tr('Shared demo environment. Please use sample data only.')}
              </p>
            </section>
          )}

          {import.meta.env.DEV && !mfaToken && (
            <div className="mt-6 pt-5 border-t border-slate-200">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 text-center mb-2">
                {tr('Quick Test Credentials')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                {DEV_DEMO_PRESETS.map((preset) => {
                  const isSelected = selectedDemo?.source === 'dev' && selectedDemo.role === preset.role;
                  return (
                    <button
                      key={preset.role}
                      type="button"
                      disabled={loading}
                      aria-pressed={isSelected}
                      onClick={() => handleDemoPreset(preset.username, preset.password, preset.role, 'dev')}
                      className={`p-2 rounded-lg border font-semibold text-center transition-colors text-[11px] cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                        isSelected
                          ? 'bg-brand-100 border-brand-400 text-brand-900'
                          : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-800'
                      }`}
                    >
                      {tr(preset.label)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-6 text-center">
            <button
              type="button"
              onClick={onNavigateToOnboarding}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-600 hover:text-brand-800 transition-colors"
            >
              <span>{t('needOnboarding')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <div className="mt-4 flex items-center justify-center gap-4 text-xs text-slate-500">
              <a href="/find-parking" className="font-medium hover:text-slate-900">{tr('Find parking')}</a>
              <span aria-hidden>·</span>
              <a href="/super-admin/login" className="font-medium hover:text-slate-900">{tr('Platform administration')}</a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
