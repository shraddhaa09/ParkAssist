import React, { useEffect, useId, useState } from 'react';
import { tr } from '../../i18n';
import { fieldLabel } from '../../lib/validation';
import { AlertTriangle, CheckCircle2, Eye, EyeOff, Info, Loader2, X, XCircle } from 'lucide-react';
import { twMerge } from 'tailwind-merge';

/** Joins class names; later utilities win over conflicting earlier ones (e.g. w-32 over w-full). */
const cx = (...classes: (string | false | null | undefined)[]) => twMerge(classes.filter(Boolean).join(' '));

/* ------------------------------------------------------------------------------------------------ */
/* Layout                                                                                            */
/* ------------------------------------------------------------------------------------------------ */

export const PageHeader: React.FC<{
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
}> = ({ title, subtitle, icon, actions }) => (
  <div className="flex animate-fade-in-up flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
    <div className="flex items-center gap-3 min-w-0">
      {icon && (
        <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 via-indigo-500 to-violet-500 text-white shadow-lg shadow-indigo-500/25">
          {icon}
        </span>
      )}
      <div className="min-w-0">
        <h1 className="bg-gradient-to-r from-slate-900 via-indigo-900 to-brand-800 bg-clip-text text-xl font-bold tracking-tight text-transparent sm:text-2xl">{title}</h1>
        {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
      </div>
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
);

export const Card: React.FC<{
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}> = ({ title, subtitle, actions, className, bodyClassName, children }) => (
  <section className={cx('relative animate-fade-in-up overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm shadow-indigo-950/[0.03] transition-shadow duration-300 hover:shadow-lg hover:shadow-indigo-950/[0.06]', className)}>
    {(title || actions) && (
      <header className="relative flex items-start justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-indigo-50/60 via-white to-white px-5 py-4">
        <span className="absolute inset-y-3 left-0 w-1 rounded-r-full bg-gradient-to-b from-brand-500 to-violet-500" aria-hidden />
        <div className="min-w-0">
          {title && <h2 className="text-sm font-semibold text-slate-900">{title}</h2>}
          {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </header>
    )}
    <div className={cx('p-5', bodyClassName)}>{children}</div>
  </section>
);

/* ------------------------------------------------------------------------------------------------ */
/* Buttons                                                                                           */
/* ------------------------------------------------------------------------------------------------ */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'warning';
type ButtonSize = 'sm' | 'md' | 'lg';

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-gradient-to-r from-brand-600 to-indigo-600 text-white hover:from-brand-700 hover:to-indigo-700 focus-visible:ring-brand-500 shadow-md shadow-brand-600/25 hover:shadow-lg hover:shadow-brand-600/30',
  secondary: 'bg-white text-slate-700 border border-slate-300 hover:border-brand-300 hover:bg-brand-50/60 hover:text-brand-800 focus-visible:ring-brand-400',
  ghost: 'text-slate-600 hover:bg-brand-50 hover:text-brand-800 focus-visible:ring-brand-400',
  danger: 'bg-gradient-to-r from-rose-600 to-pink-600 text-white hover:from-rose-700 hover:to-pink-700 focus-visible:ring-rose-500 shadow-md shadow-rose-600/25',
  success: 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white hover:from-emerald-700 hover:to-teal-700 focus-visible:ring-emerald-500 shadow-md shadow-emerald-600/25',
  warning: 'bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950 hover:from-amber-500 hover:to-orange-500 focus-visible:ring-amber-500 shadow-md shadow-amber-500/25',
};
const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
  lg: 'h-12 px-6 text-base gap-2',
};

export const Button: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: ButtonVariant;
    size?: ButtonSize;
    loading?: boolean;
    icon?: React.ReactNode;
    block?: boolean;
  }
> = ({ variant = 'primary', size = 'md', loading, icon, block, className, children, disabled, type = 'button', ...rest }) => (
  <button
    type={type}
    disabled={disabled || loading}
    className={cx(
      'inline-flex items-center justify-center rounded-xl font-semibold transition-all duration-150 active:scale-[0.97] disabled:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer',
      BUTTON_VARIANTS[variant],
      BUTTON_SIZES[size],
      block && 'w-full',
      className,
    )}
    {...rest}
  >
    {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : icon}
    {children}
  </button>
);

/* ------------------------------------------------------------------------------------------------ */
/* Form controls                                                                                     */
/* ------------------------------------------------------------------------------------------------ */

export const Field: React.FC<{
  label: string;
  required?: boolean;
  hint?: React.ReactNode;
  error?: string | null;
  className?: string;
  children: (id: string, describedBy: string | undefined) => React.ReactNode;
}> = ({ label, required, hint, error, className, children }) => {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-xs font-semibold text-slate-700">
        {label}
        {required && <span className="ml-0.5 text-rose-600" aria-hidden>*</span>}
      </label>
      {children(id, describedBy)}
      {error ? (
        <p id={`${id}-error`} className="mt-1 flex items-center gap-1 text-xs font-medium text-rose-600">
          <XCircle className="h-3.5 w-3.5" aria-hidden /> {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1 text-xs text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
};

const CONTROL =
  'block w-full rounded-xl border bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm transition focus:outline-none focus:ring-2 disabled:bg-slate-50 disabled:text-slate-500';
const controlState = (invalid?: boolean) =>
  invalid ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200' : 'border-slate-300 focus:border-brand-500 focus:ring-brand-100';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  ({ invalid, className, type, ...rest }, ref) => {
    // Extra classes style the field itself (e.g. left padding for an icon), as for any other input.
    if (type === 'password') return <PasswordInput ref={ref} invalid={invalid} inputClassName={cx(CONTROL, 'h-10 pr-10', controlState(invalid), className)} {...rest} />;
    return <input ref={ref} type={type} aria-invalid={invalid || undefined} className={cx(CONTROL, 'h-10', controlState(invalid), className)} {...rest} />;
  },
);
Input.displayName = 'Input';

/** Password field with a show/hide (eye) button. `inputClassName` styles the field itself. */
export const PasswordInput = React.forwardRef<
  HTMLInputElement,
  Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> & { invalid?: boolean; inputClassName?: string }
>(({ invalid, className, inputClassName, ...rest }, ref) => {
  const [visible, setVisible] = useState(false);
  return (
    <div className={cx('relative', className)}>
      <input
        ref={ref}
        type={visible ? 'text' : 'password'}
        aria-invalid={invalid || undefined}
        className={inputClassName ?? cx(CONTROL, 'h-10 pr-10', controlState(invalid))}
        {...rest}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-xl text-slate-400 transition-colors hover:text-brand-600 focus-visible:outline-none focus-visible:text-brand-600 cursor-pointer"
        aria-label={visible ? tr('Hide password') : tr('Show password')}
        aria-pressed={visible}
        title={visible ? tr('Hide password') : tr('Show password')}
        tabIndex={0}
      >
        {visible ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
      </button>
    </div>
  );
});
PasswordInput.displayName = 'PasswordInput';

export const Select: React.FC<React.SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }> = ({ invalid, className, children, ...rest }) => (
  <select aria-invalid={invalid || undefined} className={cx(CONTROL, 'h-10 pr-8', controlState(invalid), className)} {...rest}>
    {children}
  </select>
);

export const Textarea: React.FC<React.TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }> = ({ invalid, className, ...rest }) => (
  <textarea aria-invalid={invalid || undefined} className={cx(CONTROL, 'py-2', controlState(invalid), className)} {...rest} />
);

export const Toggle: React.FC<{ checked: boolean; onChange: (value: boolean) => void; label: string; description?: string; disabled?: boolean }> = ({
  checked,
  onChange,
  label,
  description,
  disabled,
}) => (
  <label className={cx('flex items-start gap-3', disabled ? 'opacity-60' : 'cursor-pointer')}>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative mt-0.5 inline-flex h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2',
        checked ? 'bg-gradient-to-r from-brand-500 to-indigo-600 shadow-inner' : 'bg-slate-300',
      )}
    >
      <span className={cx('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-5' : 'translate-x-0.5')} />
    </button>
    <span>
      <span className="block text-sm font-medium text-slate-900">{label}</span>
      {description && <span className="block text-xs text-slate-500">{description}</span>}
    </span>
  </label>
);

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  size = 'md',
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: React.ReactNode; icon?: React.ReactNode; disabled?: boolean }[];
  ariaLabel: string;
  size?: 'sm' | 'md';
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="inline-flex flex-wrap gap-1 rounded-xl bg-gradient-to-r from-brand-50 to-indigo-50 p-1 ring-1 ring-inset ring-indigo-100">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={option.disabled}
            onClick={() => onChange(option.value)}
            className={cx(
              'inline-flex items-center gap-1.5 rounded-lg font-medium transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-40',
              size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-sm',
              active ? 'bg-white text-brand-700 shadow-md shadow-indigo-500/10 ring-1 ring-indigo-100' : 'text-slate-600 hover:bg-white/60 hover:text-brand-700',
            )}
          >
            {option.icon}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------------------------------------ */
/* Feedback                                                                                          */
/* ------------------------------------------------------------------------------------------------ */

type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

const PILL_TONES: Record<Tone, string> = {
  neutral: 'bg-slate-100 text-slate-700 ring-slate-200',
  info: 'bg-sky-50 text-sky-800 ring-sky-200',
  success: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  warning: 'bg-amber-50 text-amber-900 ring-amber-200',
  danger: 'bg-rose-50 text-rose-800 ring-rose-200',
};

export const StatusPill: React.FC<{ tone?: Tone; icon?: React.ReactNode; children: React.ReactNode; className?: string }> = ({
  tone = 'neutral',
  icon,
  children,
  className,
}) => (
  <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset', PILL_TONES[tone], className)}>
    {icon}
    {children}
  </span>
);

const BANNER: Record<Exclude<Tone, 'neutral'>, { box: string; icon: React.ReactNode }> = {
  info: { box: 'bg-sky-50 border-sky-200 text-sky-900', icon: <Info className="h-5 w-5 text-sky-600" aria-hidden /> },
  success: { box: 'bg-emerald-50 border-emerald-200 text-emerald-900', icon: <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden /> },
  warning: { box: 'bg-amber-50 border-amber-200 text-amber-900', icon: <AlertTriangle className="h-5 w-5 text-amber-600" aria-hidden /> },
  danger: { box: 'bg-rose-50 border-rose-200 text-rose-900', icon: <XCircle className="h-5 w-5 text-rose-600" aria-hidden /> },
};

export const Banner: React.FC<{
  tone: Exclude<Tone, 'neutral'>;
  title?: string;
  children?: React.ReactNode;
  onClose?: () => void;
  action?: React.ReactNode;
  className?: string;
}> = ({ tone, title, children, onClose, action, className }) => (
  <div role={tone === 'danger' ? 'alert' : 'status'} className={cx('flex animate-fade-in-up items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-sm', BANNER[tone].box, className)}>
    <span className="mt-0.5 shrink-0">{BANNER[tone].icon}</span>
    <div className="min-w-0 flex-1">
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={cx(title && 'mt-0.5', 'whitespace-pre-line leading-relaxed')}>{children}</div>}
    </div>
    {action}
    {onClose && (
      <button type="button" onClick={onClose} className="shrink-0 rounded-md p-0.5 opacity-60 hover:opacity-100 cursor-pointer" aria-label={tr('Dismiss')}>
        <X className="h-4 w-4" />
      </button>
    )}
  </div>
);

export const Skeleton: React.FC<{ className?: string }> = ({ className }) => (
  <div className={cx('animate-pulse rounded-lg bg-slate-200/70', className)} aria-hidden />
);

export const EmptyState: React.FC<{ icon?: React.ReactNode; title: string; children?: React.ReactNode; action?: React.ReactNode }> = ({
  icon,
  title,
  children,
  action,
}) => (
  <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
    {icon && <div className="mb-3 rounded-2xl bg-gradient-to-br from-brand-50 to-violet-100 p-3 text-indigo-600 ring-1 ring-inset ring-indigo-100">{icon}</div>}
    <p className="text-sm font-semibold text-slate-900">{title}</p>
    {children && <p className="mt-1 max-w-sm text-sm text-slate-500">{children}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const Spinner: React.FC<{ label?: string }> = ({ label = 'Loading…' }) => (
  <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500" role="status">
    <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> {label}
  </div>
);

/* ------------------------------------------------------------------------------------------------ */
/* Data display                                                                                      */
/* ------------------------------------------------------------------------------------------------ */

export const StatCard: React.FC<{
  label: string;
  value: React.ReactNode;
  icon?: React.ReactNode;
  hint?: React.ReactNode;
  delta?: { value: number; label?: string } | null;
  tone?: Tone;
  loading?: boolean;
}> = ({ label, value, icon, hint, delta, tone = 'neutral', loading }) => {
  const toneRing: Record<Tone, string> = {
    neutral: 'bg-gradient-to-br from-brand-500 to-indigo-600 text-white shadow-indigo-500/30',
    info: 'bg-gradient-to-br from-sky-400 to-cyan-600 text-white shadow-sky-500/30',
    success: 'bg-gradient-to-br from-emerald-400 to-teal-600 text-white shadow-emerald-500/30',
    warning: 'bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-amber-500/30',
    danger: 'bg-gradient-to-br from-rose-400 to-pink-600 text-white shadow-rose-500/30',
  };
  const toneSurface: Record<Tone, string> = {
    neutral: 'from-indigo-50/80 border-indigo-100',
    info: 'from-sky-50 border-sky-100',
    success: 'from-emerald-50 border-emerald-100',
    warning: 'from-amber-50 border-amber-100',
    danger: 'from-rose-50 border-rose-100',
  };
  return (
    <div className={cx('group animate-fade-in-up rounded-2xl border bg-gradient-to-br to-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-indigo-950/[0.06]', toneSurface[tone])}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-slate-600">{label}</p>
        {icon && <span className={cx('rounded-xl p-2 shadow-md transition-transform duration-200 group-hover:scale-110', toneRing[tone])}>{icon}</span>}
      </div>
      {loading ? (
        <Skeleton className="mt-2 h-7 w-24" />
      ) : (
        <p className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">{value}</p>
      )}
      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
        {delta && Number.isFinite(delta.value) && !loading && (
          <span className={cx('font-medium', delta.value >= 0 ? 'text-emerald-700' : 'text-rose-700')}>
            {delta.value >= 0 ? '▲' : '▼'} {Math.abs(delta.value).toFixed(1)}%
            {delta.label && <span className="ml-1 font-normal text-slate-500">{delta.label}</span>}
          </span>
        )}
        {hint && <span>{hint}</span>}
      </div>
    </div>
  );
};

export const KeyValue: React.FC<{ label: string; value: React.ReactNode; mono?: boolean; strong?: boolean }> = ({ label, value, mono, strong }) => (
  <div className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
    <span className="text-slate-500">{label}</span>
    <span className={cx('text-right text-slate-900', mono && 'font-mono', strong ? 'font-semibold' : 'font-medium')}>{value}</span>
  </div>
);

export const ProgressBar: React.FC<{ value: number; max: number; tone?: 'brand' | 'warning' | 'danger'; label?: string }> = ({
  value,
  max,
  tone = 'brand',
  label,
}) => {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  const color = tone === 'danger' ? 'bg-gradient-to-r from-rose-400 to-pink-600' : tone === 'warning' ? 'bg-gradient-to-r from-amber-400 to-orange-500' : 'bg-gradient-to-r from-brand-500 to-indigo-500';
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className={cx('h-full rounded-full transition-all duration-700 ease-out', color)} style={{ width: `${pct}%` }} />
    </div>
  );
};

/* ------------------------------------------------------------------------------------------------ */
/* Dialog                                                                                            */
/* ------------------------------------------------------------------------------------------------ */

export const Dialog: React.FC<{
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}> = ({ open, title, description, onClose, children, footer, wide }) => {
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex animate-fade-in items-end justify-center bg-indigo-950/40 p-0 backdrop-blur-sm sm:items-center sm:p-4 no-print" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(event) => event.stopPropagation()}
        className={cx('flex max-h-[92vh] w-full animate-scale-in flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl shadow-indigo-950/30 sm:rounded-2xl', wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')}
      >
        <div className="h-1 bg-gradient-to-r from-brand-500 via-indigo-500 to-violet-500" aria-hidden />
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 bg-gradient-to-r from-indigo-50/60 to-white px-5 py-4">
          <div>
            <h2 id={titleId} className="text-base font-semibold text-slate-900">{title}</h2>
            {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer" aria-label={tr('Close')}>
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
};

export { cx };

/**
 * Lists every problem in a form after a submit attempt, so users see at once what is missing.
 * Pass the same error map the fields use; empty entries are ignored.
 */
export const FormErrorSummary: React.FC<{
  errors: Record<string, string | null | undefined> | (string | null | undefined)[];
  show?: boolean;
  /** Field names for the summary, when the message alone does not say which field it is about. */
  labels?: Record<string, string>;
  className?: string;
}> = ({ errors, show = true, labels, className }) => {
  const entries: [string, string][] = Array.isArray(errors)
    ? errors.filter((m): m is string => !!m).map((m) => ['', m])
    : Object.entries(errors).filter((e): e is [string, string] => !!e[1]);
  const messages = Array.from(new Set(entries.map(([key, message]) => {
    const label = key ? labels?.[key] ?? fieldLabel(key) : '';
    return label && !message.toLowerCase().includes(label.toLowerCase()) ? `${label}: ${message}` : message;
  })));
  if (!show || messages.length === 0) return null;
  return (
    <Banner tone="danger" title={tr('Please correct the following:')} className={className}>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {messages.map((m) => <li key={m}>{m}</li>)}
      </ul>
    </Banner>
  );
};

/** Explains why a confirm button is still disabled: how many more characters a reason needs. */
export const MinLengthHint: React.FC<{ value: string; min: number; className?: string }> = ({ value, min, className }) => {
  const missing = min - value.trim().length;
  return (
    <span className={cx('mr-auto self-center text-xs font-medium', missing > 0 ? 'text-amber-700' : 'text-emerald-700', className)} aria-live="polite">
      {missing > 0
        ? (missing === 1 ? tr('1 more character needed') : tr('{0} more characters needed', { 0: missing }))
        : tr('Looks good')}
    </span>
  );
};
