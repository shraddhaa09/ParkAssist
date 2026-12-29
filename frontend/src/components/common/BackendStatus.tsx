import React from 'react';
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, WifiOff } from 'lucide-react';
import type { BackendAvailabilityStatus } from '../../services/backendHealthService';
import { tr } from '../../i18n';

interface BackendStatusProps {
  status: BackendAvailabilityStatus;
  withinGracePeriod: boolean;
  onRetry: () => void;
}

export const BackendStatus: React.FC<BackendStatusProps> = ({
  status,
  withinGracePeriod,
  onRetry,
}) => {
  if (status === 'idle' || withinGracePeriod) {
    return null;
  }

  if (status === 'ready') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-xs font-medium text-emerald-800"
      >
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
        <span>{tr('Server ready.')}</span>
      </div>
    );
  }

  if (status === 'offline') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900"
      >
        <div className="flex items-center gap-2 min-w-0">
          <WifiOff className="h-4 w-4 shrink-0 text-amber-600" aria-hidden />
          <span>{tr('You appear to be offline. Check your internet connection.')}</span>
        </div>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 cursor-pointer"
        >
          <RefreshCw className="h-3 w-3" aria-hidden />
          {tr('Retry')}
        </button>
      </div>
    );
  }

  if (status === 'unavailable') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-900"
      >
        <div className="flex items-center gap-2 min-w-0">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden />
          <span>{tr('The server is temporarily unavailable. Please try again.')}</span>
        </div>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-900 hover:bg-rose-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 cursor-pointer"
        >
          <RefreshCw className="h-3 w-3" aria-hidden />
          {tr('Retry')}
        </button>
      </div>
    );
  }

  const message =
    status === 'checking'
      ? tr('Checking server availability...')
      : status === 'retrying'
        ? tr('Reconnecting to the server...')
        : tr('Preparing your workspace. The server may take a few minutes to start after inactivity.');

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center justify-between gap-2 rounded-xl border border-brand-200 bg-brand-50/80 px-3 py-2 text-xs font-medium text-brand-900"
    >
      <div className="flex items-center gap-2 min-w-0">
        <Loader2 className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none text-brand-600" aria-hidden />
        <span>{message}</span>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-brand-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-brand-800 hover:bg-brand-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 cursor-pointer"
      >
        <RefreshCw className="h-3 w-3" aria-hidden />
        {tr('Retry')}
      </button>
    </div>
  );
};
