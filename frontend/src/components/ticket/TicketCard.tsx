import React from 'react';
import { CheckCircle2, MapPin, Printer, RotateCcw, Zap } from 'lucide-react';
import type { EntryResponse } from '../../types';
import { METHOD_LABELS, VEHICLE_LABELS, dateOnly, money, timeOnly } from '../../lib/format';
import { Button, StatusPill } from '../ui';
import { tr, trNode } from '../../i18n';

/** Printable entry ticket. Every value comes from the server's entry response. */
export const TicketCard: React.FC<{ entry: EntryResponse; operatorName?: string; onNext: () => void }> = ({ entry, operatorName, onNext }) => {
  const payment = entry.payment;
  const payAtEntry = entry.paymentTiming === 'PAY_AT_ENTRY';
  return (
    <div className="mx-auto w-full max-w-md">
      <div id="printable-ticket" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg">
        <div className="bg-slate-900 px-6 py-5 text-white">
          <p className="text-xs font-medium uppercase tracking-widest text-slate-400">{tr('Parking ticket')}</p>
          <p className="mt-1 text-lg font-semibold">{entry.facilityName}</p>
          <p className="mt-3 font-mono text-2xl font-semibold tracking-wider">{entry.ticket.ticketNumber}</p>
        </div>

        <div className="space-y-4 px-6 py-5">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-xs text-slate-500">{tr('Vehicle')}</p>
              <p className="font-mono text-xl font-semibold tracking-wide text-slate-900">{entry.licensePlate}</p>
              <p className="text-sm text-slate-600">
                {VEHICLE_LABELS[entry.vehicleCategory]}
                {entry.electric && (
                  <span className="ml-1.5 inline-flex items-center gap-0.5 text-amber-700">
                    <Zap className="h-3.5 w-3.5" aria-hidden />{' '}{tr('EV')}
                  </span>
                )}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-500">{tr('Parking location')}</p>
              <p className="text-xl font-semibold text-brand-700">{entry.slotNumber ?? tr('Any space')}</p>
              <p className="text-sm text-slate-600">{entry.areaName}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-sm">
            <div>
              <p className="text-xs text-slate-500">{tr('Entry date')}</p>
              <p className="font-semibold text-slate-900">{dateOnly(entry.entryTime)}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">{tr('Entry time')}</p>
              <p className="font-semibold text-slate-900">{timeOnly(entry.entryTime)}</p>
            </div>
          </div>

          <div className="border-t border-dashed border-slate-300 pt-4 text-sm">
            <p className="text-xs text-slate-500">{tr('Tariff')}</p>
            <p className="font-medium text-slate-900">{entry.tariff}</p>
            {payAtEntry && (
              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="text-slate-600">{tr('Entry fee')}{' '}{entry.entryFee != null && <strong className="text-slate-900">{money(entry.entryFee)}</strong>}</span>
                {payment?.paymentStatus === 'COMPLETED' ? (
                  <StatusPill tone="success" icon={<CheckCircle2 className="h-3 w-3" aria-hidden />}>{trNode('Paid · {0}', { 0: METHOD_LABELS[payment.paymentMethod] })}</StatusPill>
                ) : payment?.paymentStatus === 'PENDING' ? (
                  <StatusPill tone="warning">{tr('Transfer pending verification')}</StatusPill>
                ) : (
                  <StatusPill tone="warning">{tr('Due — collect at exit')}</StatusPill>
                )}
              </div>
            )}
            <p className="mt-3 text-xs text-slate-500">
              {payAtEntry
                ? tr('Any additional time is charged at exit from this entry time.')
                : tr('Pay at exit. The fee is calculated from this entry time.')}
            </p>
          </div>

          {entry.requestedFeature && entry.featureLocations.length > 0 && (
            <div className="rounded-xl border border-brand-100 bg-brand-50/60 p-3 text-sm">
              <p className="flex items-center gap-1 text-xs font-semibold text-brand-800">
                <MapPin className="h-3.5 w-3.5" aria-hidden /> {entry.requestedFeature}
              </p>
              <ul className="mt-1 space-y-0.5 text-slate-700">
                {entry.featureLocations.map((location) => <li key={location}>{location}</li>)}
              </ul>
            </div>
          )}

          <p className="text-center text-xs text-slate-400">{trNode('Keep this ticket for exit{0}', { 0: operatorName ? tr(' · Issued by {0}', { 0: operatorName }) : '' })}
          </p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 no-print">
        <Button variant="secondary" icon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
          {tr('Print ticket')}
        </Button>
        <Button icon={<RotateCcw className="h-4 w-4" />} onClick={onNext} autoFocus>
          {tr('Next vehicle')}
        </Button>
      </div>
    </div>
  );
};
