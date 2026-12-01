import React, { Fragment, createElement } from 'react';
import { translations, type Language } from './translations';
import { hi } from './hi';
import { mr } from './mr';

export type { Language };

const STORAGE_KEY = 'parkassist_lang';
const LANGUAGES: Language[] = ['en', 'hi', 'mr'];

/** English text -> translation. English is the source language, so it needs no dictionary. */
const PHRASES: Record<Language, Record<string, string>> = { en: {}, hi, mr };

function initialLanguage(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && (LANGUAGES as string[]).includes(saved)) return saved as Language;
  } catch {
    /* storage unavailable */
  }
  return 'en';
}

let current: Language = initialLanguage();
const listeners = new Set<() => void>();
if (typeof document !== 'undefined') document.documentElement.lang = current;

export const getLanguage = (): Language => current;

/** One language for the whole project: facility app, Super Admin app and public pages. */
export function setLanguage(language: Language) {
  if (language === current) return;
  current = language;
  try {
    localStorage.setItem(STORAGE_KEY, language);
  } catch {
    /* storage unavailable */
  }
  document.documentElement.lang = language;
  listeners.forEach((listener) => listener());
}

export function subscribeLanguage(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

type Vars = Record<string | number, string | number | null | undefined>;

/**
 * Translates English UI text (or a legacy translation key) into the current language.
 * Placeholders such as {0} or {name} are filled from `vars`. Unknown text is shown in English.
 */
export function tr(text: string, vars?: Vars): string {
  const legacy = (translations[current] as Record<string, string>)[text] ?? (translations.en as Record<string, string>)[text];
  let out = legacy ?? PHRASES[current][text] ?? text;
  if (vars) out = out.replace(/\{(\w+)\}/g, (match, key: string) => (key in vars ? String(vars[key] ?? '') : match));
  return out;
}

/** Locale for dates in the current language (numbers stay in Indian English formatting). */
export const dateLocale = () => (current === 'hi' ? 'hi-IN' : current === 'mr' ? 'mr-IN' : 'en-IN');

const proxyCache = new WeakMap<object, object>();

/**
 * Wraps a constant lookup table so its display text is translated when read, e.g.
 * `localized({ ACTIVE: 'Active' })` or `localized([{ label: 'Facilities' }])`.
 * Top-level string values and nested `label` / `description` / `title` strings are translated.
 */
export function localized<T extends object>(value: T, depth = 0): T {
  const cached = proxyCache.get(value);
  if (cached) return cached as T;
  const proxy = new Proxy(value, {
    get(target, key, receiver) {
      const v = Reflect.get(target, key, receiver);
      if (typeof v === 'string') {
        if (depth === 0 && !(typeof key === 'string' && key === 'length')) return tr(v);
        if (typeof key === 'string' && ['label', 'description', 'title', 'hint', 'subtitle', 'placeholder', 'identifierLabel', 'identifierPlaceholder'].includes(key)) return tr(v);
        return v;
      }
      if (v && typeof v === 'object' && !(v instanceof Date) && !('$$typeof' in v)) return localized(v as object, depth + 1);
      return v;
    },
  });
  proxyCache.set(value, proxy);
  return proxy;
}

/**
 * Like `tr`, but placeholder values may be React nodes (links, badges, formatted values).
 * Used for sentences that mix text and values in JSX, so the whole sentence is translated as one unit.
 */
export function trNode(text: string, vars: Record<string | number, React.ReactNode>): React.ReactNode {
  const translated = tr(text);
  const parts = translated.split(/(\{\w+\})/g);
  if (parts.length === 1) return translated;
  return createElement(
    Fragment,
    null,
    ...parts.map((part) => {
      const m = /^\{(\w+)\}$/.exec(part);
      return m && m[1] in vars ? vars[m[1]] : part;
    }),
  );
}
