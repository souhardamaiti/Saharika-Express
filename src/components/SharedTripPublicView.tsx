import { ArrowLeft, Bus, Calendar, CheckCircle2, Clock, MapPin, XCircle } from 'lucide-react';
import { formatCurrencyINR } from '../utils/bookingLogic';
import { SharedTripPayload } from '../utils/tripShare';

interface SharedTripPublicViewProps {
  trip: SharedTripPayload;
  onBackToBooking: () => void;
}

export function SharedTripPublicView({
  trip,
  onBackToBooking,
}: SharedTripPublicViewProps) {
  const statusInfo =
    trip.status === 'confirmed'
      ? {
          header: 'bg-gradient-to-r from-slate-900 to-blue-800',
          pill: 'bg-emerald-500/20 text-emerald-100 border-emerald-300/30',
          label: 'Confirmed Trip',
          icon: <CheckCircle2 className="w-4 h-4 text-emerald-300" />,
        }
      : trip.status === 'cancelled'
      ? {
          header: 'bg-gradient-to-r from-red-900 to-red-700',
          pill: 'bg-red-200/20 text-red-100 border-red-200/30',
          label: 'Cancelled',
          icon: <XCircle className="w-4 h-4 text-red-200" />,
        }
      : {
          header: 'bg-gradient-to-r from-amber-800 to-amber-600',
          pill: 'bg-amber-200/20 text-amber-50 border-amber-200/30',
          label: 'Pending Owner Verification',
          icon: <Clock className="w-4 h-4 text-amber-200" />,
        };

  return (
    <section
      data-testid="shared-trip-public-view"
      className="max-w-xl mx-auto px-4 sm:px-6 py-10 space-y-5"
    >
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToBooking}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Book a Bus on Sagarika Express</span>
        </button>
        <span className="text-[11px] font-semibold text-slate-500">
          Shared Trip Card
        </span>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-lg overflow-hidden">
        <div className={`${statusInfo.header} text-white px-6 py-5`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-widest text-blue-200 leading-tight">
              Sagarika Express · Shared Itinerary
            </span>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-md border whitespace-nowrap shrink-0 ${statusInfo.pill}`}
            >
              {statusInfo.icon}
              <span>{statusInfo.label}</span>
            </span>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight mt-3">
            {trip.from} → {trip.to}
          </h1>
          <p className="text-sm font-mono tabular-nums text-blue-100 mt-1.5 flex flex-wrap items-center gap-x-2">
            <Calendar className="w-4 h-4 inline shrink-0" />
            <span>{trip.journeyDate}</span>
            <span aria-hidden="true">·</span>
            <span>
              {trip.departureTime} – {trip.arrivalTime}
            </span>
          </p>
        </div>

        <div className="p-6 space-y-5">
          <div className="grid grid-cols-2 gap-4 pb-4 border-b border-slate-100">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
                Booking PNR
              </p>
              <p className="text-base font-mono font-extrabold text-slate-900 tabular-nums mt-0.5">
                {trip.pnr}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
                Seat Number(s)
              </p>
              <p className="text-base font-mono font-extrabold text-blue-700 tabular-nums mt-0.5">
                {trip.seats.join(', ')}
              </p>
            </div>
          </div>

          <div className="space-y-3 text-sm">
            <div className="flex items-start gap-2.5">
              <Bus className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
              <div>
                <p className="font-bold text-slate-900">{trip.busName}</p>
                <p className="text-xs font-mono text-slate-500">
                  {trip.serviceCode} · {trip.registrationNumber}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <MapPin className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
              <div className="space-y-1 text-xs text-slate-700">
                <p>
                  <strong className="text-slate-900">Boarding:</strong>{' '}
                  {trip.boardingPointName} ({trip.departureTime})
                </p>
                <p>
                  <strong className="text-slate-900">Dropping:</strong>{' '}
                  {trip.droppingPointName} ({trip.arrivalTime})
                </p>
              </div>
            </div>
          </div>

          {trip.passengerNames.length > 0 && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs">
              <div>
                <p className="text-slate-500 font-semibold">Traveller(s)</p>
                <p className="text-slate-900 font-bold mt-0.5">
                  {trip.passengerNames.join(', ')}
                </p>
              </div>
              <div className="text-right">
                <p className="text-slate-500 font-semibold">Total Fare</p>
                <p className="font-mono font-extrabold text-slate-900 mt-0.5 tabular-nums">
                  {formatCurrencyINR(trip.totalPayable)}
                </p>
              </div>
            </div>
          )}

          <p className="text-[11px] text-slate-500 text-center">
            Private passenger contact details (phone &amp; email) are hidden on shared trip cards.
          </p>
        </div>

        <div className="px-6 py-4 bg-blue-50 border-t border-blue-100 text-center space-y-1">
          <p className="text-sm font-extrabold text-blue-800 tracking-wide">
            Happy Journey · শুভ যাত্রা
          </p>
          <p className="text-[11px] text-slate-600">
            Sagarika Express · Kolkata Esplanade · 24×7 Helpline: 1800-345-8420
          </p>
        </div>
      </div>

      <div className="text-center">
        <button
          type="button"
          onClick={onBackToBooking}
          className="px-6 py-3 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl cursor-pointer transition-colors"
        >
          Book Your Own Sagarika Express Ticket
        </button>
      </div>
    </section>
  );
}
