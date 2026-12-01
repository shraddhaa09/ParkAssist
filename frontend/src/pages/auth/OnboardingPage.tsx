import { LanguageSwitcher } from '../../components/common/LanguageSwitcher';
import { AuthBackground } from '../../components/common/AuthBackground';
import React, { useEffect, useState } from 'react';
import { ArrowLeft, Building2, CheckCircle2, Clock3 } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { authApi } from '../../api/authApi';
import { getErrorMessage } from '../../api/client';
import type { FacilityDetailsInput } from '../../platform/types';
import { Banner, Button, Card, Field, Input, FormErrorSummary } from '../../components/ui';
import { FacilityDetailsForm, emptyFacility, normaliseFacility, validateFacility } from '../superadmin/FacilityDetailsForm';
import { tr, trNode } from '../../i18n';

interface OnboardingPageProps {
  onNavigateToLogin: () => void;
}

type Result = { status: string; facilityName: string; username: string; message: string | null };

export const OnboardingPage: React.FC<OnboardingPageProps> = ({ onNavigateToLogin }) => {
  const { t } = useLanguage();
  const [facility, setFacility] = useState<FacilityDetailsInput>(emptyFacility);
  const [account, setAccount] = useState({ adminName: '', username: '', password: '', confirmPassword: '' });
  const [invitationCode, setInvitationCode] = useState('');
  const [initialSetup, setInitialSetup] = useState<boolean | null>(null);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    authApi.onboardingStatus().then((s) => setInitialSetup(s.initialSetupRequired)).catch(() => setInitialSetup(false));
  }, []);

  const errors: Record<string, string> = { ...validateFacility(facility) };
  if (!account.adminName.trim()) errors.adminName = tr('Full name is required');
  if (!/^[A-Za-z0-9._-]{3,100}$/.test(account.username)) errors.username = tr('Username must be 3–100 letters, digits, dots, hyphens or underscores');
  if (account.password.length < 8 || !/[A-Za-z]/.test(account.password) || !/\d/.test(account.password)) errors.password = tr('At least 8 characters with letters and digits');
  if (account.confirmPassword !== account.password) errors.confirmPassword = tr('Passwords do not match');
  if (initialSetup === false && !invitationCode.trim()) errors.invitationCode = tr('An invitation code is required');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setTouched(true);
    setError(null);
    if (Object.keys(errors).length) return;
    setLoading(true);
    try {
      const f = normaliseFacility(facility);
      const response = await authApi.onboard({
        facilityName: f.name, facilityType: f.facilityType, address: f.address, holdTimeoutSeconds: f.holdTimeoutSeconds ?? 120,
        city: f.city, state: f.state, postalCode: f.postalCode, contactPhone: f.contactPhone, contactEmail: f.contactEmail,
        totalCapacity: f.totalCapacity, floors: f.floors, operatingHours: f.operatingHours, description: f.description,
        adminName: account.adminName.trim(), username: account.username.trim(), password: account.password,
        confirmPassword: account.confirmPassword, invitationCode: invitationCode.trim() || undefined,
      });
      setResult({ status: response.status, facilityName: response.facilityName, username: response.username, message: response.message });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const show = (key: string) => (touched ? errors[key] ?? null : null);

  return (
    <div className="relative isolate min-h-screen px-4 py-10">
      <AuthBackground />
      <div className="fixed right-4 top-4 z-40"><LanguageSwitcher variant="dark" /></div>
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="rounded-2xl bg-brand-600 p-3.5 text-white shadow-xl ring-4 ring-brand-500/30"><Building2 className="h-8 w-8" /></span>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-white drop-shadow-lg sm:text-3xl">{t('onboardTitle')}</h1>
          <p className="mt-1 text-sm text-white/85 drop-shadow">
            {initialSetup ? tr('First-time setup: this creates the first facility and its administrator.') : tr('Register your facility with the invitation code you received.')}
          </p>
        </div>

        {result ? (
          <Card>
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              {result.status === 'PENDING_APPROVAL' ? <Clock3 className="h-10 w-10 text-amber-500" /> : <CheckCircle2 className="h-10 w-10 text-emerald-600" />}
              <h2 className="text-lg font-semibold text-slate-900">
                {result.status === 'PENDING_APPROVAL' ? tr('Registration submitted for approval') : tr('Facility registered')}
              </h2>
              <p className="max-w-md text-sm text-slate-600">
                {result.message ?? (result.status === 'PENDING_APPROVAL'
                  ? tr('The platform administrator will review it. You can sign in once it is approved.')
                  : tr('You can sign in now.'))}
              </p>
              <p className="text-sm text-slate-500">{trNode('{0} · username', { 0: result.facilityName })}{' '}<span className="font-mono">{result.username}</span></p>
              <Button className="mt-2" onClick={onNavigateToLogin}>{tr('Go to sign in')}</Button>
            </div>
          </Card>
        ) : (
          <form onSubmit={submit} noValidate className="space-y-6">
            {error && <Banner tone="danger" onClose={() => setError(null)}>{error}</Banner>}
            {initialSetup === false && (
              <Card title={tr('Invitation')}>
                <Field label={tr('Invitation code')} required error={show('invitationCode')} hint={tr('Codes are issued by the ParkAssist platform administrator.')}>
                  {(id) => <Input id={id} maxLength={40} autoComplete="off" className="font-mono" value={invitationCode} onChange={(e) => setInvitationCode(e.target.value)} />}
                </Field>
              </Card>
            )}
            <Card title={tr('Facility')}>
              <FacilityDetailsForm value={facility} onChange={setFacility} errors={errors} showErrors={touched} />
            </Card>
            <Card title={tr('Administrator account')}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={tr('Full name')} required error={show('adminName')}>{(id) => <Input id={id} maxLength={150} autoComplete="name" value={account.adminName} onChange={(e) => setAccount({ ...account, adminName: e.target.value })} />}</Field>
                <Field label={tr('Username')} required error={show('username')}>{(id) => <Input id={id} maxLength={100} autoComplete="username" value={account.username} onChange={(e) => setAccount({ ...account, username: e.target.value })} />}</Field>
                <Field label={tr('Password')} required error={show('password')} hint={tr('8+ characters with letters and digits.')}>{(id) => <Input id={id} type="password" autoComplete="new-password" value={account.password} onChange={(e) => setAccount({ ...account, password: e.target.value })} />}</Field>
                <Field label={tr('Confirm password')} required error={show('confirmPassword')}>{(id) => <Input id={id} type="password" autoComplete="new-password" value={account.confirmPassword} onChange={(e) => setAccount({ ...account, confirmPassword: e.target.value })} />}</Field>
              </div>
            </Card>
            <FormErrorSummary errors={errors} show={touched} labels={{ name: tr('Facility name') }} />
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
              <Button variant="secondary" icon={<ArrowLeft className="h-4 w-4" />} onClick={onNavigateToLogin}>{tr('Back to sign in')}</Button>
              <Button type="submit" loading={loading}>{initialSetup ? tr('Create facility') : tr('Submit registration')}</Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
