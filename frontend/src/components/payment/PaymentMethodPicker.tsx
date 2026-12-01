import React from 'react';
import { Banknote, Building2, Copy, CreditCard, QrCode, Receipt } from 'lucide-react';
import type { AvailablePaymentMethod, PaymentMethod } from '../../types';
import { Field, Input, cx } from '../ui';
import { tr } from '../../i18n';

export const METHOD_ICONS: Record<PaymentMethod, React.ReactNode> = {
  CASH: <Banknote className="h-5 w-5" aria-hidden />,
  UPI: <QrCode className="h-5 w-5" aria-hidden />,
  CARD: <CreditCard className="h-5 w-5" aria-hidden />,
  OTHER: <Receipt className="h-5 w-5" aria-hidden />,
  BANK_TRANSFER: <Building2 className="h-5 w-5" aria-hidden />,
};

const copy = (text: string | null) => {
  if (text && navigator.clipboard) navigator.clipboard.writeText(text).catch(() => undefined);
};

export const PayeeDetailsCard: React.FC<{ method: AvailablePaymentMethod }> = ({ method }) => {
  const payee = method.payee;
  if (!payee && !method.instructions) return null;
  const rows: [string, string | null][] = payee
    ? [
        [tr('Account name'), payee.accountHolderName],
        ['Bank', payee.bankName],
        [tr('Account no.'), payee.accountNumber],
        ['IFSC', payee.ifscCode],
        ['Branch', payee.branchName],
        [tr('UPI ID'), payee.upiId],
      ]
    : [];
  return (
    <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 text-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-sky-800">{tr('Pay to')}</p>
      {rows.filter(([, value]) => value).length > 0 && (
        <dl className="mt-2 grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1">
          {rows.filter(([, value]) => value).map(([label, value]) => (
            <React.Fragment key={label}>
              <dt className="text-slate-500">{label}</dt>
              <dd className="font-mono font-semibold text-slate-900 break-all">{value}</dd>
              <button type="button" onClick={() => copy(value)} className="rounded p-1 text-slate-400 hover:bg-white hover:text-slate-700 cursor-pointer" aria-label={tr('Copy {0}', { 0: label })}>
                <Copy className="h-3.5 w-3.5" />
              </button>
            </React.Fragment>
          ))}
        </dl>
      )}
      {method.instructions && <p className="mt-2 text-slate-700">{method.instructions}</p>}
    </div>
  );
};

export const PaymentMethodPicker: React.FC<{
  methods: AvailablePaymentMethod[];
  value: PaymentMethod | null;
  onChange: (method: PaymentMethod) => void;
  reference: string;
  onReferenceChange: (value: string) => void;
  referenceError?: string | null;
  disabled?: boolean;
}> = ({ methods, value, onChange, reference, onReferenceChange, referenceError, disabled }) => {
  const selected = methods.find((method) => method.method === value) ?? null;
  return (
    <div className="space-y-3">
      <div role="radiogroup" aria-label={tr('Payment method')} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {methods.map((method) => {
          const active = method.method === value;
          return (
            <button
              key={method.method}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              onClick={() => onChange(method.method)}
              className={cx(
                'flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm font-medium transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50',
                active ? 'border-brand-600 bg-brand-50 text-brand-900 ring-1 ring-brand-600' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50',
              )}
            >
              <span className={active ? 'text-brand-700' : 'text-slate-400'}>{METHOD_ICONS[method.method]}</span>
              <span className="min-w-0">
                <span className="block truncate">{method.label}</span>
                {method.requiresVerification && <span className="block text-[11px] font-normal text-slate-500">{tr('Needs verification')}</span>}
              </span>
            </button>
          );
        })}
      </div>
      {selected && (selected.payee || selected.instructions) && <PayeeDetailsCard method={selected} />}
      {selected?.requiresVerification && (
        <Field label={tr('Transaction reference (UTR)')} required error={referenceError} hint={tr('Shown in the customer\'s banking app after the transfer.')}>
          {(id, describedBy) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              value={reference}
              onChange={(event) => onReferenceChange(event.target.value.toUpperCase())}
              placeholder={tr('e.g. HDFCN52026113012345')}
              maxLength={30}
              invalid={!!referenceError}
              className="font-mono uppercase"
              disabled={disabled}
            />
          )}
        </Field>
      )}
    </div>
  );
};

export const referenceError = (reference: string): string | null =>
  /^[A-Za-z0-9-]{6,30}$/.test(reference.trim()) ? null : tr('Enter 6–30 letters or digits');
