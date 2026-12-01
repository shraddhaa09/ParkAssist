import React, { useCallback, useEffect, useState } from 'react';
import { Eye, EyeOff, Hourglass, Lock, ShieldCheck } from 'lucide-react';
import { paymentApi } from '../../api/paymentApi';
import { getErrorMessage } from '../../api/client';
import type { PaymentMethod, PaymentResponse, PaymentSetting, PaymentSettingRequest } from '../../types';
import { Banner, Button, Card, Dialog, Field, Input, Skeleton, StatusPill, Textarea, Toggle, FormErrorSummary, MinLengthHint } from '../../components/ui';
import { METHOD_ICONS } from '../../components/payment/PaymentMethodPicker';
import { METHOD_LABELS, dateTime, money } from '../../lib/format';
import { localized } from '../../i18n';
import { tr, trNode } from '../../i18n';

const DESCRIPTIONS: Record<PaymentMethod, string> = localized({
  CASH: 'Collected at the counter and recorded immediately.',
  UPI: 'Paid by scanning the facility QR / UPI ID; recorded when the operator sees the confirmation.',
  CARD: 'Paid on the card terminal; recorded when the terminal approves.',
  OTHER: 'Any other counter method (wallets, vouchers).',
  BANK_TRANSFER: 'Customer transfers to your bank account. Recorded as pending until an operator verifies the credit.',
});

const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const ACCOUNT = /^[0-9]{9,18}$/;
const UPI = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/;
const NAME = /^[\p{L} .'&()-]{2,120}$/u;

interface FormState {
  enabled: boolean;
  displayLabel: string;
  instructions: string;
  accountHolderName: string;
  accountNumber: string;
  confirmAccountNumber: string;
  bankName: string;
  ifscCode: string;
  branchName: string;
  upiId: string;
  changeAccount: boolean;
}

const toForm = (setting: PaymentSetting): FormState => ({
  enabled: setting.enabled,
  displayLabel: setting.configured ? setting.displayLabel : '',
  instructions: setting.instructions ?? '',
  accountHolderName: setting.accountHolderName ?? '',
  accountNumber: '',
  confirmAccountNumber: '',
  bankName: setting.bankName ?? '',
  ifscCode: setting.ifscCode ?? '',
  branchName: setting.branchName ?? '',
  upiId: setting.upiId ?? '',
  changeAccount: !setting.accountNumber,
});

function validate(method: PaymentMethod, form: FormState, setting: PaymentSetting): Record<string, string> {
  const errors: Record<string, string> = {};
  if (form.upiId && !UPI.test(form.upiId.trim())) errors.upiId = tr('Format: name@bank (e.g. parking@okhdfcbank)');
  if (method !== 'BANK_TRANSFER') return errors;
  const needsAll = form.enabled;
  if (form.accountHolderName && !NAME.test(form.accountHolderName.trim())) errors.accountHolderName = tr('Letters, spaces and . \' & ( ) - only');
  if (needsAll && !form.accountHolderName.trim()) errors.accountHolderName = tr('Required to enable bank transfer');
  if (needsAll && !form.bankName.trim()) errors.bankName = tr('Required to enable bank transfer');
  const ifsc = form.ifscCode.trim().toUpperCase();
  if (ifsc && !IFSC.test(ifsc)) errors.ifscCode = tr('11 characters: 4 letters, 0, then 6 letters/digits');
  if (needsAll && !ifsc) errors.ifscCode = tr('Required to enable bank transfer');
  if (form.changeAccount) {
    const account = form.accountNumber.replace(/\s/g, '');
    if (account && !ACCOUNT.test(account)) errors.accountNumber = tr('9 to 18 digits');
    if (needsAll && !account && !setting.accountNumber) errors.accountNumber = tr('Required to enable bank transfer');
    if (account && account !== form.confirmAccountNumber.replace(/\s/g, '')) errors.confirmAccountNumber = tr('Account numbers do not match');
  }
  return errors;
}

const MethodCard: React.FC<{ setting: PaymentSetting; onSaved: (setting: PaymentSetting) => void }> = ({ setting, onSaved }) => {
  const [form, setForm] = useState<FormState>(() => toForm(setting));
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [reveal, setReveal] = useState(false);
  const method = setting.method;
  const errors = validate(method, form, setting);
  const show = (key: string) => (touched ? errors[key] : undefined);
  const set = (patch: Partial<FormState>) => {
    setForm((current) => ({ ...current, ...patch }));
    setSaved(false);
  };

  const save = async () => {
    setTouched(true);
    if (Object.keys(errors).length) return;
    const payload: PaymentSettingRequest = {
      enabled: form.enabled,
      displayLabel: form.displayLabel.trim() || null,
      instructions: form.instructions.trim() || null,
      accountHolderName: form.accountHolderName.trim() || null,
      accountNumber: form.changeAccount ? form.accountNumber.replace(/\s/g, '') || null : null,
      bankName: form.bankName.trim() || null,
      ifscCode: form.ifscCode.trim().toUpperCase() || null,
      branchName: form.branchName.trim() || null,
      upiId: form.upiId.trim() || null,
    };
    setSaving(true);
    setError(null);
    try {
      const updated = await paymentApi.updateSetting(method, payload);
      onSaved(updated);
      setForm(toForm(updated));
      setTouched(false);
      setSaved(true);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <span className="rounded-lg bg-slate-100 p-1.5 text-slate-600">{METHOD_ICONS[method]}</span>
          {METHOD_LABELS[method]}
        </span>
      }
      subtitle={DESCRIPTIONS[method]}
      actions={<StatusPill tone={form.enabled ? 'success' : 'neutral'}>{form.enabled ? tr('Enabled') : tr('Disabled')}</StatusPill>}
    >
      <div className="space-y-4">
        {error && <Banner tone="danger" onClose={() => setError(null)}>{error}</Banner>}
        <FormErrorSummary errors={errors} show={touched} />
        <Toggle checked={form.enabled} onChange={(enabled) => set({ enabled })} label={tr('Accept this method')} description={tr('Disabled methods are hidden from the entry and exit consoles.')} />

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tr('Label shown to staff')}>
            {(id) => <Input id={id} maxLength={60} value={form.displayLabel} onChange={(e) => set({ displayLabel: e.target.value })} placeholder={METHOD_LABELS[method]} />}
          </Field>
          {(method === 'UPI' || method === 'BANK_TRANSFER') && (
            <Field label={tr('UPI ID')} hint={tr('Optional')} error={show('upiId')}>
              {(id) => <Input id={id} maxLength={100} value={form.upiId} onChange={(e) => set({ upiId: e.target.value })} placeholder={tr('parking@okhdfcbank')} invalid={!!show('upiId')} />}
            </Field>
          )}
        </div>

        {method === 'BANK_TRANSFER' && (
          <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Lock className="h-3.5 w-3.5" aria-hidden />{' '}{tr('Bank account — stored encrypted, visible only to administrators and to staff when a customer pays by transfer')}
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={tr('Account holder name')} required={form.enabled} error={show('accountHolderName')}>
                {(id) => <Input id={id} maxLength={120} value={form.accountHolderName} onChange={(e) => set({ accountHolderName: e.target.value })} placeholder={tr('As per bank records')} invalid={!!show('accountHolderName')} />}
              </Field>
              <Field label={tr('Bank name')} required={form.enabled} error={show('bankName')}>
                {(id) => <Input id={id} maxLength={120} value={form.bankName} onChange={(e) => set({ bankName: e.target.value })} placeholder={tr('HDFC Bank')} invalid={!!show('bankName')} />}
              </Field>
              {form.changeAccount ? (
                <>
                  <Field label={tr('Account number')} required={form.enabled && !setting.accountNumber} error={show('accountNumber')}>
                    {(id) => <Input id={id} inputMode="numeric" autoComplete="off" maxLength={22} value={form.accountNumber} onChange={(e) => set({ accountNumber: e.target.value.replace(/[^0-9 ]/g, '') })} placeholder={tr('9–18 digits')} invalid={!!show('accountNumber')} className="font-mono" />}
                  </Field>
                  <Field label={tr('Confirm account number')} required={!!form.accountNumber} error={show('confirmAccountNumber')}>
                    {(id) => <Input id={id} inputMode="numeric" autoComplete="off" maxLength={22} value={form.confirmAccountNumber} onChange={(e) => set({ confirmAccountNumber: e.target.value.replace(/[^0-9 ]/g, '') })} onPaste={(e) => e.preventDefault()} placeholder={tr('Re-type to confirm')} invalid={!!show('confirmAccountNumber')} className="font-mono" />}
                  </Field>
                </>
              ) : (
                <div className="sm:col-span-2">
                  <p className="mb-1.5 text-xs font-semibold text-slate-700">{tr('Account number')}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm">
                      {reveal ? setting.accountNumber : setting.accountNumberMasked}
                    </span>
                    <Button size="sm" variant="ghost" icon={reveal ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />} onClick={() => setReveal(!reveal)}>
                      {reveal ? tr('Hide') : tr('Show')}
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => set({ changeAccount: true })}>{tr('Change')}</Button>
                  </div>
                </div>
              )}
              {setting.accountNumberUnreadable && (
                <Banner tone="warning" className="sm:col-span-2">{tr('The stored account number can no longer be decrypted (the encryption key changed). Enter it again.')}</Banner>
              )}
              <Field label={tr('IFSC code')} required={form.enabled} error={show('ifscCode')}>
                {(id) => <Input id={id} maxLength={11} value={form.ifscCode} onChange={(e) => set({ ifscCode: e.target.value.toUpperCase() })} placeholder={tr('HDFC0001234')} invalid={!!show('ifscCode')} className="font-mono uppercase" />}
              </Field>
              <Field label={tr('Branch')} hint={tr('Optional')}>
                {(id) => <Input id={id} maxLength={120} value={form.branchName} onChange={(e) => set({ branchName: e.target.value })} placeholder={tr('Baner, Pune')} />}
              </Field>
            </div>
          </div>
        )}

        <Field label={tr('Instructions for customers')} hint={tr('Shown to staff when this method is selected.')}>
          {(id) => (
            <Textarea
              id={id}
              rows={2}
              maxLength={500}
              value={form.instructions}
              onChange={(e) => set({ instructions: e.target.value })}
              placeholder={method === 'BANK_TRANSFER' ? tr('Transfer the exact amount and show the UTR number to the exit operator.') : tr('Optional')}
            />
          )}
        </Field>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            {setting.updatedAt ? tr('Last updated {0}{1}', { 0: dateTime(setting.updatedAt), 1: setting.updatedBy ? ` by ${setting.updatedBy}` : '' }) : tr('Using default settings')}
          </p>
          <div className="flex items-center gap-2">
            {saved && <StatusPill tone="success">{tr('Saved')}</StatusPill>}
            <Button loading={saving} onClick={save}>{tr('Save')}</Button>
          </div>
        </div>
      </div>
    </Card>
  );
};

export const PaymentSettingsTab: React.FC = () => {
  const [settings, setSettings] = useState<PaymentSetting[] | null>(null);
  const [pending, setPending] = useState<PaymentResponse[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [rejecting, setRejecting] = useState<PaymentResponse | null>(null);
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    try {
      const [list, queue] = await Promise.all([paymentApi.listSettings(), paymentApi.pending()]);
      setSettings(list);
      setPending(queue);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const verify = async (payment: PaymentResponse, approved: boolean, note?: string) => {
    setWorking(true);
    try {
      await paymentApi.verify(payment.id, approved, note);
      setNotice(tr('Transfer {0} {1}.', { 0: payment.transactionReference, 1: approved ? 'confirmed' : 'rejected' }));
      setRejecting(null);
      setReason('');
      setPending(await paymentApi.pending());
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setWorking(false);
    }
  };

  const order: PaymentMethod[] = ['BANK_TRANSFER', 'UPI', 'CASH', 'CARD', 'OTHER'];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">{tr('Payments')}</h2>
        <p className="text-sm text-slate-500">{tr('Choose which payment methods this facility accepts and where bank transfers should be sent.')}</p>
      </div>
      {error && <Banner tone="danger" onClose={() => setError(null)}>{error}</Banner>}
      {notice && <Banner tone="success" onClose={() => setNotice(null)}>{notice}</Banner>}

      <Card
        title={<span className="flex items-center gap-2"><Hourglass className="h-4 w-4 text-amber-600" aria-hidden />{' '}{tr('Transfers awaiting verification')}</span>}
        subtitle={tr('Vehicles with a pending transfer cannot exit until it is confirmed or an administrator authorises the exit.')}
        bodyClassName="p-0"
      >
        {pending.length === 0 ? (
          <p className="px-5 py-5 text-sm text-slate-500">{tr('No pending transfers.')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table w-full text-sm">
              <thead>
                <tr>
                  <th className="px-5 py-2 font-medium">{tr('Vehicle')}</th>
                  <th className="px-5 py-2 font-medium">{tr('Reference')}</th>
                  <th className="px-5 py-2 text-right font-medium">{tr('Amount')}</th>
                  <th className="px-5 py-2 font-medium">{tr('Recorded')}</th>
                  <th className="px-5 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pending.map((payment) => (
                  <tr key={payment.id}>
                    <td className="px-5 py-2.5"><span className="font-mono font-semibold">{payment.licensePlate}</span><span className="block text-xs text-slate-500">{payment.ticketNumber}</span></td>
                    <td className="px-5 py-2.5 font-mono">{payment.transactionReference}</td>
                    <td className="px-5 py-2.5 text-right font-semibold tabular-nums">{money(payment.amount)}</td>
                    <td className="px-5 py-2.5 text-slate-600">{dateTime(payment.paymentTime)}{payment.recordedBy && <span className="block text-xs text-slate-500">{trNode('by {0}', { 0: payment.recordedBy })}</span>}</td>
                    <td className="px-5 py-2.5">
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="success" icon={<ShieldCheck className="h-4 w-4" />} disabled={working} onClick={() => verify(payment, true)}>{tr('Confirm')}</Button>
                        <Button size="sm" variant="secondary" disabled={working} onClick={() => setRejecting(payment)}>{tr('Reject')}</Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {!settings ? (
        <div className="grid gap-4 lg:grid-cols-2"><Skeleton className="h-72" /><Skeleton className="h-72" /></div>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {order.map((method) => {
            const setting = settings.find((s) => s.method === method);
            return setting ? (
              <div key={method} className={method === 'BANK_TRANSFER' ? 'lg:col-span-2' : undefined}>
                <MethodCard setting={setting} onSaved={(updated) => setSettings((list) => list?.map((s) => (s.method === updated.method ? updated : s)) ?? null)} />
              </div>
            ) : null;
          })}
        </div>
      )}

      <Dialog
        open={!!rejecting}
        title={tr('Reject bank transfer')}
        onClose={() => setRejecting(null)}
        footer={
          <><MinLengthHint value={reason} min={3} />
            <Button variant="secondary" onClick={() => setRejecting(null)}>{tr('Cancel')}</Button>
            <Button variant="danger" loading={working} disabled={reason.trim().length < 3} onClick={() => rejecting && verify(rejecting, false, reason.trim())}>{tr('Reject')}</Button>
          </>
        }
      >
        <Field label={tr('Reason')} required hint={tr('Recorded in the audit log.')}>
          {(id) => <Textarea id={id} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={tr('No matching credit in the statement')} />}
        </Field>
      </Dialog>
    </div>
  );
};
