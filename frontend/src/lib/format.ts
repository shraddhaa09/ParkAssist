import type { PaymentMethod, VehicleCategory } from '../types';
import { dateLocale, localized, tr } from '../i18n';

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const inrShort = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat('en-IN');

export const money = (value: number | null | undefined) => inr.format(value ?? 0);
export const moneyShort = (value: number | null | undefined) => inrShort.format(value ?? 0);
export const moneyCompact = (value: number | null | undefined) => `₹${compact.format(value ?? 0)}`;
export const count = (value: number | null | undefined) => integer.format(value ?? 0);

export function duration(minutes: number | null | undefined): string {
  const total = Math.max(0, Math.round(minutes ?? 0));
  const days = Math.floor(total / 1440);
  const hours = Math.floor((total % 1440) / 60);
  const mins = total % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins.toString().padStart(2, '0')}m`;
  return `${mins}m`;
}

export const dateTime = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString(dateLocale(), { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', numberingSystem: 'latn' }) : '—';
export const dateOnly = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString(dateLocale(), { day: '2-digit', month: 'short', year: 'numeric', numberingSystem: 'latn' }) : '—';
export const timeOnly = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit', numberingSystem: 'latn' }) : '—';

export const VEHICLE_LABELS: Record<VehicleCategory, string> = localized({
  TWO_WHEELER: '2-wheeler',
  FOUR_WHEELER: '4-wheeler',
  COMMERCIAL: 'Commercial',
});

export const METHOD_LABELS: Record<PaymentMethod, string> = localized({
  CASH: 'Cash',
  UPI: 'UPI',
  CARD: 'Card',
  OTHER: 'Other',
  BANK_TRANSFER: 'Bank transfer',
});

export const hourLabel = (hour: number) => {
  const suffix = hour < 12 ? 'am' : 'pm';
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h}${suffix}`;
};

/** Mirrors the backend rule: 4–12 letters/digits after removing spaces and hyphens, at least one of each. */
export function plateError(raw: string): string | null {
  const value = raw.trim().toUpperCase();
  if (!value) return tr('Registration number is required');
  if (!/^[A-Z0-9][A-Z0-9 -]*[A-Z0-9]$/.test(value)) return tr('Use letters, digits, spaces or hyphens only');
  const key = value.replace(/[^A-Z0-9]/g, '');
  if (key.length < 4 || key.length > 12) return tr('Must contain 4–12 letters and digits');
  if (!/[A-Z]/.test(key) || !/[0-9]/.test(key)) return tr('Must contain both letters and digits');
  return null;
}

export const localIsoDate = (date: Date) => {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
};

export const browserTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const escape = (cell: string | number | null | undefined) => {
    const text = cell == null ? '' : String(cell);
    // Neutralise spreadsheet formula injection and quote every cell.
    const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const csv = rows.map((row) => row.map(escape).join(',')).join('\r\n');
  const blob = new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
