import { tr } from '../i18n';

/**
 * Clear, translated messages for the browser's built-in form checks (required, min/max, length,
 * email, pattern) on every page, plus a summary listing every field that still needs attention
 * when a form cannot be submitted.
 */

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const isControl = (el: EventTarget | null): el is Control =>
  el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement;

const clean = (text: string | null | undefined) => (text ?? '').replace(/\*/g, '').replace(/\s+/g, ' ').trim();

/** The visible name of a field: its <label>, a nearby label, aria-label, or placeholder. */
export function controlLabel(el: Control): string {
  const own = el.labels && el.labels.length ? clean(el.labels[0].textContent) : '';
  if (own) return own;
  const aria = clean(el.getAttribute('aria-label'));
  if (aria) return aria;
  // Labels that are not linked with htmlFor: look for the closest label above the field.
  let node: HTMLElement | null = el.parentElement;
  for (let depth = 0; node && depth < 3; depth++, node = node.parentElement) {
    const label = node.querySelector('label');
    if (label && !label.contains(el) && label.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) {
      const text = clean(label.textContent);
      if (text) return text;
    }
  }
  return clean(el.getAttribute('placeholder')) || clean(el.getAttribute('name'));
}

/** A specific message for why the field is invalid. */
export function problemFor(el: Control): string {
  const v = el.validity;
  const label = controlLabel(el);
  const named = (withLabel: string, without: string, vars: Record<string, string | number> = {}) =>
    label ? tr(withLabel, { ...vars, 0: label }) : tr(without, vars);
  if (v.valueMissing) {
    if (el instanceof HTMLSelectElement) return named('Select {0}', 'Select an option');
    if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) return named('{0} must be selected', 'Select an option');
    return named('{0} is required', 'This field is required');
  }
  if (v.typeMismatch) {
    if (el instanceof HTMLInputElement && el.type === 'email') return tr('Enter a valid email address');
    if (el instanceof HTMLInputElement && el.type === 'url') return tr('Enter a valid web address');
    return named('{0} has an invalid format', 'This value has an invalid format');
  }
  if (v.tooShort && 'minLength' in el) return named('{0} must be at least {1} characters', 'Enter at least {1} characters', { 1: el.minLength });
  if (v.tooLong && 'maxLength' in el) return named('{0} must be at most {1} characters', 'Enter at most {1} characters', { 1: el.maxLength });
  if (v.rangeUnderflow && el instanceof HTMLInputElement) return named('{0} must be at least {1}', 'Enter {1} or more', { 1: el.min });
  if (v.rangeOverflow && el instanceof HTMLInputElement) return named('{0} must be at most {1}', 'Enter {1} or less', { 1: el.max });
  if (v.stepMismatch) return named('{0} must be a whole number', 'Enter a whole number');
  if (v.badInput) return named('{0} must be a number', 'Enter a number');
  if (v.patternMismatch) {
    const hint = clean(el.getAttribute('title'));
    return hint ? (label ? `${label}: ${tr(hint)}` : tr(hint)) : named('{0} has an invalid format', 'This value has an invalid format');
  }
  return el.validationMessage;
}

let toast: HTMLDivElement | null = null;
let toastTimer: number | undefined;
let pendingForm: HTMLFormElement | null = null;

function showSummary(form: HTMLFormElement) {
  const invalid = Array.from(form.querySelectorAll<Control>('input, select, textarea')).filter(
    (c) => !c.disabled && c.willValidate && !c.validity.valid,
  );
  if (!invalid.length) return;
  const lines = invalid.slice(0, 8).map((c) => problemFor(c));
  if (invalid.length > 8) lines.push(tr('…and {0} more', { 0: invalid.length - 8 }));

  toast?.remove();
  toast = document.createElement('div');
  toast.setAttribute('role', 'alert');
  toast.style.zIndex = '2147483000';
  toast.className =
    'fixed inset-x-0 bottom-4 z-[100] mx-auto w-[min(92vw,28rem)] animate-fade-in-up rounded-2xl border border-rose-200 bg-white p-4 text-sm shadow-2xl shadow-rose-900/15 no-print';
  const title = document.createElement('p');
  title.className = 'mb-1.5 flex items-center gap-2 font-semibold text-rose-800';
  title.textContent = tr('Please correct the following:');
  const list = document.createElement('ul');
  list.className = 'list-disc space-y-0.5 pl-5 text-slate-700';
  lines.forEach((line) => {
    const li = document.createElement('li');
    li.textContent = line;
    list.appendChild(li);
  });
  const bar = document.createElement('div');
  bar.className = 'absolute inset-x-0 top-0 h-1 rounded-t-2xl bg-gradient-to-r from-rose-500 to-pink-500';
  toast.append(bar, title, list);
  toast.addEventListener('click', () => toast?.remove());
  document.body.appendChild(toast);
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast?.remove(), 7000);
}

export function installFormValidationMessages() {
  if (typeof document === 'undefined') return;

  document.addEventListener(
    'invalid',
    (event) => {
      const el = event.target;
      if (!isControl(el)) return;
      // Clear any earlier custom message first so the browser's own check is evaluated again.
      el.setCustomValidity('');
      if (!el.validity.valid) el.setCustomValidity(problemFor(el));
      el.setAttribute('aria-invalid', 'true');
      const form = el.form;
      if (form && pendingForm !== form) {
        pendingForm = form;
        queueMicrotask(() => {
          if (pendingForm) showSummary(pendingForm);
          pendingForm = null;
        });
      }
    },
    true,
  );

  const reset = (event: Event) => {
    const el = event.target;
    if (!isControl(el)) return;
    el.setCustomValidity('');
    if (el.validity.valid) el.removeAttribute('aria-invalid');
  };
  document.addEventListener('input', reset, true);
  document.addEventListener('change', reset, true);
  document.addEventListener('submit', () => toast?.remove(), true);

  // Values can also change without typing (preset buttons, pickers), so custom messages are cleared
  // just before the browser checks the form again.
  const clearForm = (form: HTMLFormElement | null) => {
    form?.querySelectorAll<Control>('input, select, textarea').forEach((c) => c.setCustomValidity(''));
  };
  document.addEventListener(
    'click',
    (event) => {
      const button = (event.target as Element | null)?.closest?.('button, input[type=submit]') as HTMLButtonElement | HTMLInputElement | null;
      if (button && button.type === 'submit') clearForm(button.form);
    },
    true,
  );
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Enter' && isControl(event.target)) clearForm(event.target.form);
    },
    true,
  );
}
