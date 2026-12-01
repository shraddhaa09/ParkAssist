import React, { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { platformAuth, clearPlatformSession } from '../../platform/api';
import { usePlatformAuth } from '../../platform/PlatformAuthContext';
import { getErrorMessage } from '../../api/client';
import { Banner, Button, Card, Field, Input, KeyValue, PageHeader, FormErrorSummary } from '../../components/ui';
import { tr } from '../../i18n';

const policy = (p: string) => p.length >= 12 && /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p);

export const AccountPage: React.FC = () => {
  const { user } = usePlatformAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const errors = {
    current: current ? null : tr('Enter your current password'),
    next: policy(next) ? (next === current ? tr('Choose a password different from the current one') : null) : tr('At least 12 characters with upper and lower case letters, a number and a symbol'),
    confirm: confirm === next ? null : tr('Passwords do not match'),
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (Object.values(errors).some(Boolean)) return;
    setSaving(true); setError(null);
    try {
      await platformAuth.changePassword(current, next, confirm);
      clearPlatformSession(tr('Password changed. Sign in with your new password.'));
      window.location.assign('/super-admin/login');
    } catch (err) { setError(getErrorMessage(err)); } finally { setSaving(false); }
  };

  return (
    <div className="space-y-6">
      <PageHeader title={tr('My account')} />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title={tr('Profile')}>
          <KeyValue label={tr('Name')} value={user?.name ?? '—'} />
          <KeyValue label={tr('Username')} value={user?.username ?? '—'} mono />
          <KeyValue label={tr('Role')} value={tr('Super Admin')} />
        </Card>
        <Card title={tr('Change password')} subtitle={tr('All your sessions are signed out afterwards.')} className="lg:col-span-2">
          <form onSubmit={submit} className="space-y-4" noValidate>
            {error && <Banner tone="danger">{error}</Banner>}
            <FormErrorSummary errors={errors} show={touched} labels={{ current: tr('Current password'), next: tr('New password'), confirm: tr('Confirm new password') }} />
            <Field label={tr('Current password')} required error={touched ? errors.current : null}>{(id) => <Input id={id} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />}</Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={tr('New password')} required error={touched ? errors.next : null} hint={tr('12+ characters: upper, lower, number and symbol.')}>{(id) => <Input id={id} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />}</Field>
              <Field label={tr('Confirm new password')} required error={touched ? errors.confirm : null}>{(id) => <Input id={id} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />}</Field>
            </div>
            <div className="flex justify-end"><Button type="submit" icon={<KeyRound className="h-4 w-4" />} loading={saving}>{tr('Change password')}</Button></div>
          </form>
        </Card>
      </div>
    </div>
  );
};
