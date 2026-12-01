import React from 'react';
import { Languages } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type { Language } from '../../i18n';
import { tr } from '../../i18n';

const OPTIONS: { value: Language; short: string; name: string }[] = [
  { value: 'en', short: 'EN', name: 'English' },
  { value: 'hi', short: 'हिं', name: 'हिन्दी' },
  { value: 'mr', short: 'म', name: 'मराठी' },
];

/**
 * One language for the whole project. Changing it here switches every page, including the
 * Super Admin app and the public pages, and is remembered on this device.
 */
export const LanguageSwitcher: React.FC<{ variant?: 'light' | 'dark'; className?: string }> = ({ variant = 'light', className }) => {
  const { language, setLanguage } = useLanguage();
  const dark = variant === 'dark';
  return (
    <div
      role="radiogroup"
      aria-label={tr('Language / भाषा')}
      className={`inline-flex items-center gap-0.5 rounded-xl p-0.5 ${dark ? 'bg-white/10 ring-1 ring-inset ring-white/15 backdrop-blur' : 'bg-gradient-to-r from-brand-50 to-indigo-50 ring-1 ring-inset ring-indigo-100'} ${className ?? ''}`}
    >
      <Languages className={`mx-1 h-4 w-4 ${dark ? 'text-white/70' : 'text-indigo-500'}`} aria-hidden />
      {OPTIONS.map((option) => {
        const active = language === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            lang={option.value}
            title={option.name}
            onClick={() => setLanguage(option.value)}
            className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-all duration-150 cursor-pointer active:scale-95 ${
              active
                ? dark ? 'bg-white text-indigo-900 shadow' : 'bg-white text-brand-700 shadow ring-1 ring-indigo-100'
                : dark ? 'text-white/75 hover:bg-white/10 hover:text-white' : 'text-slate-600 hover:bg-white/70 hover:text-brand-700'
            }`}
          >
            <span aria-hidden>{option.short}</span>
            <span className="sr-only">{option.name}</span>
          </button>
        );
      })}
    </div>
  );
};
