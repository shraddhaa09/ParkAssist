import React from 'react';
import type { ParkingSlot } from '../../types';
import { Zap, Check, Lock, Clock, Sparkles } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { tr } from '../../i18n';

interface SlotItemProps {
  slot: ParkingSlot;
  isRecommended?: boolean;
  isSelected?: boolean;
  onSelect?: (slot: ParkingSlot) => void;
  disabled?: boolean;
}

export const SlotItem: React.FC<SlotItemProps> = ({
  slot,
  isRecommended = false,
  isSelected = false,
  onSelect,
  disabled = false,
}) => {
  const { t } = useLanguage();

  const getStatusDisplay = () => {
    if (isSelected) {
      return {
        bg: 'bg-blue-600 text-white ring-4 ring-blue-200 border-blue-700 shadow-md transform scale-105',
        badge: 'Selected',
        badgeBg: 'bg-blue-800 text-white',
        icon: <Check className="w-3.5 h-3.5" />,
      };
    }
    if (isRecommended) {
      return {
        bg: 'bg-blue-500 text-white ring-4 ring-blue-200 border-blue-600 animate-pulse shadow-md',
        badge: 'Recommended',
        badgeBg: 'bg-blue-700 text-white',
        icon: <Sparkles className="w-3.5 h-3.5" />,
      };
    }
    switch (slot.status) {
      case 'AVAILABLE':
        return {
          bg: 'bg-emerald-50 text-emerald-900 border-emerald-300 hover:bg-emerald-100 hover:border-emerald-400 hover:shadow-xs cursor-pointer',
          badge: t('AVAILABLE'),
          badgeBg: 'bg-emerald-200 text-emerald-800',
          icon: null,
        };
      case 'OCCUPIED':
        return {
          bg: 'bg-red-50 text-red-900 border-red-200 opacity-90 cursor-not-allowed',
          badge: t('OCCUPIED'),
          badgeBg: 'bg-red-200 text-red-800',
          icon: null,
        };
      case 'HELD':
        return {
          bg: 'bg-amber-50 text-amber-900 border-amber-300 animate-pulse cursor-not-allowed',
          badge: t('HELD'),
          badgeBg: 'bg-amber-200 text-amber-800',
          icon: <Clock className="w-3 h-3" />,
        };
      case 'BLOCKED':
        return {
          bg: 'bg-slate-100 text-slate-500 border-slate-300 cursor-not-allowed opacity-60',
          badge: t('BLOCKED'),
          badgeBg: 'bg-slate-300 text-slate-700',
          icon: <Lock className="w-3 h-3" />,
        };
      default:
        return {
          bg: 'bg-slate-50 text-slate-800 border-slate-200',
          badge: slot.status,
          badgeBg: 'bg-slate-200 text-slate-700',
          icon: null,
        };
    }
  };

  const display = getStatusDisplay();
  const isClickable = !disabled && (slot.status === 'AVAILABLE' || isRecommended || isSelected) && onSelect;

  const handleClick = () => {
    if (isClickable && onSelect) {
      onSelect(slot);
    }
  };

  return (
    <div
      onClick={handleClick}
      role={isClickable ? 'button' : undefined}
      tabIndex={isClickable ? 0 : undefined}
      className={`relative flex flex-col justify-between p-3 rounded-xl border transition-all duration-150 min-h-[90px] select-none ${display.bg} ${
        !isClickable && !disabled ? 'cursor-default' : ''
      }`}
      title={tr('Slot {0} - {1}{2}', { 0: slot.slotNumber, 1: slot.status, 2: slot.supportsEv ? ' (EV Supported)' : '' })}
    >
      {/* Top Header: Slot Number + EV / Features */}
      <div className="flex items-start justify-between gap-1">
        <span className="font-extrabold text-sm tracking-tight truncate">
          {slot.slotNumber}
        </span>
        <div className="flex items-center gap-1">
          {slot.supportsEv && (
            <span
              className="p-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-300"
              title={tr('EV Charging Available')}
            >
              <Zap className="w-3 h-3 fill-emerald-500 text-emerald-600" />
            </span>
          )}
          {display.icon}
        </div>
      </div>

      {/* Feature tags if any */}
      {slot.features && slot.features.length > 0 && (
        <div className="flex flex-wrap gap-0.5 my-1">
          {slot.features.slice(0, 2).map((feat, idx) => (
            <span
              key={idx}
              className="text-[10px] px-1 py-0.2 bg-white/70 rounded-xs font-medium truncate max-w-[70px] border border-slate-200"
            >
              {feat}
            </span>
          ))}
        </div>
      )}

      {/* Bottom status badge */}
      <div className="mt-1">
        <span
          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-sm uppercase tracking-wider inline-block ${display.badgeBg}`}
        >
          {display.badge}
        </span>
      </div>
    </div>
  );
};
