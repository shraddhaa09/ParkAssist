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
import { Car, Lock, User, LogIn, ArrowRight } from 'lucide-react';
import { tr } from '../../i18n';

interface LoginPageProps {
  onNavigateToOnboarding: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onNavigateToOnboarding }) => {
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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
      if (axios.isAxiosError(err) && err.response?.data?.code === 'USE_PLATFORM_LOGIN') setPlatformAccount(true);
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handleDemoPreset = (u: string, p: string) => {
    setUsername(u);
    setPassword(p);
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
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="block w-full pl-10 pr-3 py-2.5 border border-slate-300 rounded-xl text-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 transition-colors"
                  placeholder={tr('admin')}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                {t('password')}
              </label>
              <div className="relative rounded-xl shadow-xs">
                <div className="absolute inset-y-0 left-0 z-10 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4" />
                </div>
                <PasswordInput
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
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

            <button
              type="submit"
              disabled={loading}
              className="w-full flex justify-center items-center gap-2 py-3 px-4 border border-transparent rounded-xl shadow-md text-sm font-bold text-white bg-brand-600 hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-brand-500 transition-all cursor-pointer disabled:opacity-50 mt-2"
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

          {import.meta.env.DEV && (
            <div className="mt-6 pt-5 border-t border-slate-200">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 text-center mb-2">
                {tr('Quick Test Credentials')}
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => handleDemoPreset('admin', 'Password@123')}
                  className="p-2 rounded-lg bg-purple-50 hover:bg-purple-100 border border-purple-200 text-purple-900 font-semibold text-center transition-colors text-[11px]"
                >
                  {tr('Admin')}
                </button>
                <button
                  type="button"
                  onClick={() => handleDemoPreset('entry_staff_001', 'Staff@12345')}
                  className="p-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 font-semibold text-center transition-colors text-[11px]"
                >
                  {tr('Entry Staff')}
                </button>
                <button
                  type="button"
                  onClick={() => handleDemoPreset('exit_staff_001', 'Staff@12345')}
                  className="p-2 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-900 font-semibold text-center transition-colors text-[11px]"
                >
                  {tr('Exit Staff')}
                </button>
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
