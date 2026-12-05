import {
  AlertTriangle,
  BellRing,
  Bus,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Flag,
  Lock,
  Mail,
  MessageCircle,
  MessageSquare,
  Navigation,
  Printer,
  Share2,
  Trash2,
  UtensilsCrossed,
  XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { TranslationKeys } from '../i18n/translations';
import { BookingRecord, LuggageTagItem } from '../types/booking';
import {
  canDownloadTicket,
  canPassengerRequestCancel,
  formatCurrencyINR,
  getRefundSummaryDetails,
} from '../utils/bookingLogic';
import {
  buildWhatsAppConfirmationMessage,
  buildWhatsAppShareUrl,
  OWNER_WHATSAPP_NUMBER,
} from '../utils/notificationService';
import {
  evaluateDepartureReminderWindow,
  formatCountdownShort,
} from '../utils/departureReminder';
import { downloadBookingReceiptPdf } from '../utils/pdfReceiptGenerator';
import { buildTicketQrPayload, isTicketDateExpired } from '../utils/qrRideLogic';
import { downloadTicketAsPng } from '../utils/ticketImageGenerator';
import { LuggageTrackerSection } from './LuggageTrackerSection';
import { QrCodeSvg } from './QrCodeSvg';

interface BoardingPassCardProps {
  t: TranslationKeys;
  booking: BookingRecord;
  isOwnerView?: boolean;
  onPassengerRequestCancel?: (pnr: string) => Promise<void> | void;
  onOwnerConfirm?: (booking: BookingRecord) => Promise<void> | void;
  onOwnerCancel?: (booking: BookingRecord) => Promise<void> | void;
  onOwnerDelete?: (booking: BookingRecord) => Promise<void> | void;
  onOwnerUpdateRideStatus?: (
    booking: BookingRecord,
    targetStatus: 'boarded' | 'completed'
  ) => Promise<void> | void;
  onOrderFood?: (booking: BookingRecord) => void;
  onShare?: (booking: BookingRecord) => void;
  onTrackBus?: (booking: BookingRecord) => void;
  onUpdateLuggageTags?: (pnr: string, tags: LuggageTagItem[]) => Promise<void>;
  onBookAnother?: () => void;
  onViewMyTickets?: () => void;
  showPostBookingActions?: boolean;
}

export function BoardingPassCard({
  t,
  booking,
  isOwnerView = false,
  onPassengerRequestCancel,
  onOwnerConfirm,
  onOwnerCancel,
  onOwnerDelete,
  onOwnerUpdateRideStatus,
  onOrderFood,
  onShare,
  onTrackBus,
  onUpdateLuggageTags,
  onBookAnother,
  onViewMyTickets,
  showPostBookingActions = false,
}: BoardingPassCardProps) {
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [confirmingOwnerConfirm, setConfirmingOwnerConfirm] = useState(false);
  const [confirmingOwnerCancel, setConfirmingOwnerCancel] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [isPrintTarget, setIsPrintTarget] = useState(false);

  const downloadable = canDownloadTicket(booking.status);
  const reminderWindow = evaluateDepartureReminderWindow(
    booking.journeyDate,
    booking.departureTime
  );
  const rideStatus = booking.rideStatus ?? 'not_boarded';
  const dateExpired =
    booking.status === 'confirmed' &&
    rideStatus !== 'completed' &&
    isTicketDateExpired(booking.journeyDate);
  const qrPayload = buildTicketQrPayload(booking);
  const formatShortTime = (iso?: string) => {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };
  const passengerRefundInfo = getRefundSummaryDetails(booking, 'passenger_request');
  const ownerRefundInfo = getRefundSummaryDetails(booking);

  const handleDownloadPng = async () => {
    if (!downloadable) return;
    setDownloadError(null);
    setBusyAction('download');
    try {
      await downloadTicketAsPng(booking);
    } catch {
      setDownloadError('Could not export ticket image. Please try again.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadPdf = async () => {
    if (booking.status !== 'confirmed') return;
    setDownloadError(null);
    setBusyAction('pdf');
    try {
      await downloadBookingReceiptPdf(booking);
    } catch {
      setDownloadError('Could not generate PDF receipt right now. Please try again.');
    } finally {
      setBusyAction(null);
    }
  };

  useEffect(() => {
    return () => {
      document.body.classList.remove('printing-single-ticket');
    };
  }, []);

  const handleDirectPrint = () => {
    if (typeof window === 'undefined') return;
    setIsPrintTarget(true);
    document.body.classList.add('printing-single-ticket');

    const cleanup = () => {
      document.body.classList.remove('printing-single-ticket');
      setIsPrintTarget(false);
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);

    // Give React one frame to apply .print-active-ticket before opening print dialog
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        window.print();
        // Safety fallback in browsers where afterprint does not fire cleanly
        window.setTimeout(cleanup, 1200);
      }, 40);
    });
  };

  const runAction = async (name: string, fn?: () => Promise<void> | void) => {
    if (!fn) return;
    setBusyAction(name);
    try {
      await fn();
    } finally {
      setBusyAction(null);
      setConfirmingCancel(false);
      setConfirmingOwnerConfirm(false);
      setConfirmingOwnerCancel(false);
      setConfirmingDelete(false);
    }
  };

  const statusVisual = (() => {
    if (booking.status === 'confirmed') {
      return {
        bg: 'bg-emerald-50/75 border-emerald-200',
        text: 'text-emerald-900',
        label: t.confirmedBadge,
        icon: <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />,
      };
    }
    if (booking.status === 'pending_confirmation') {
      return {
        bg: 'bg-amber-50/80 border-amber-200',
        text: 'text-amber-950',
        label: t.pendingBadge,
        icon: <Clock className="w-5 h-5 text-amber-700 shrink-0" />,
      };
    }
    if (booking.status === 'cancel_requested') {
      return {
        bg: 'bg-orange-50/85 border-orange-200',
        text: 'text-orange-950',
        label: t.cancelRequestedBadge,
        icon: <Clock className="w-5 h-5 text-orange-700 shrink-0" />,
      };
    }
    return {
      bg: 'bg-red-50/75 border-red-200',
      text: 'text-red-900',
      label: t.cancelledBadge,
      icon: <XCircle className="w-5 h-5 text-red-700 shrink-0" />,
    };
  })();

  return (
    <div
      className={`printable-ticket bg-white border border-slate-200 rounded-xl overflow-hidden ${
        isPrintTarget ? 'print-active-ticket' : ''
      }`}
      data-testid={`boarding-pass-${booking.pnr}`}
    >
      {/* Top Status Strip */}
      <div
        className={`px-6 py-4 border-b flex flex-wrap items-center justify-between gap-3 ${statusVisual.bg}`}
      >
        <div className="flex items-center gap-2.5">
          {statusVisual.icon}
          <div>
            <p className={`text-sm font-bold ${statusVisual.text}`}>
              {statusVisual.label}
            </p>
            <p className="text-xs text-slate-600">
              {t.boardingPassTitle} · {booking.serviceCode} · {booking.registrationNumber}
            </p>
          </div>
        </div>

        <div className="text-left sm:text-right">
          <p className="text-xs text-slate-500">PNR</p>
          <p className="text-base font-bold font-mono tabular-nums text-slate-900">
            {booking.pnr}
          </p>
        </div>
      </div>

      {/* Main Ticket Body */}
      <div className="p-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
        <div className="md:col-span-9 space-y-5">
          {/* Route & Timing */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-5 border-b border-slate-100">
            <div>
              <p className="text-xs text-slate-500">{t.fromLabel}</p>
              <p className="text-lg font-bold text-slate-900 mt-0.5">{booking.from}</p>
              <p className="text-sm font-mono tabular-nums font-semibold text-blue-700 mt-0.5">
                {booking.departureTime} · {booking.journeyDate}
              </p>
              <p className="text-xs text-slate-500 mt-1">{booking.boardingPoint.name}</p>
            </div>

            <div>
              <p className="text-xs text-slate-500">{t.toLabel}</p>
              <p className="text-lg font-bold text-slate-900 mt-0.5">{booking.to}</p>
              <p className="text-sm font-mono tabular-nums font-semibold text-slate-700 mt-0.5">
                {booking.arrivalTime}
              </p>
              <p className="text-xs text-slate-500 mt-1">{booking.droppingPoint.name}</p>
            </div>

            <div>
              <p className="text-xs text-slate-500">{t.coachAndPayment}</p>
              <p className="text-sm font-semibold text-slate-900 mt-0.5">{booking.busName}</p>
              <p className="text-xs text-slate-600 mt-1">{booking.paymentDetailLabel}</p>
              <p className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
                Ref: {booking.transactionId}
              </p>
            </div>
          </div>

          {/* Passenger Table */}
          <div>
            <p className="text-xs font-semibold text-slate-500 mb-2">
              {t.passengerDetailsTitle} ({booking.passengers.length})
            </p>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {booking.passengers.map((p) => (
                <div
                  key={p.seatId}
                  className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono tabular-nums font-bold text-blue-700 w-10">
                      {p.seatId}
                    </span>
                    <span className="font-semibold text-slate-900">{p.name}</span>
                  </div>
                  <span className="text-xs text-slate-500 font-mono tabular-nums">
                    {p.age} yrs · {p.gender}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Fare & Refund Summary */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 text-sm">
            <div className="text-xs text-slate-500 space-x-2">
              <span className="font-mono tabular-nums text-slate-700 font-semibold">
                {booking.contactPhone}
              </span>
              <span aria-hidden="true">·</span>
              <span>{booking.contactEmail}</span>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              {booking.status === 'cancelled' && (
                <span className="text-xs font-semibold text-emerald-700 font-mono tabular-nums">
                  {booking.paymentMethod === 'cash'
                    ? t.cashCancelledNote
                    : `${t.refundProcessed}: ${formatCurrencyINR(booking.refundAmount ?? 0)}`}
                </span>
              )}
              <span className="text-base font-extrabold font-mono tabular-nums text-slate-900">
                {t.totalPayable}: {formatCurrencyINR(booking.fare.totalPayable)}
              </span>
            </div>
          </div>

          {/* Notification Delivery Status (SMS Opt-in & Automatic Email) */}
          {(booking.smsOptIn || booking.lastEmailEvent) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 border-t border-slate-100 text-xs">
              {booking.smsOptIn && (
                <span className="inline-flex items-center gap-1.5 text-slate-700">
                  <MessageSquare className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                  <span>
                    SMS Alerts: <strong>Enabled</strong>
                    {booking.smsNotificationRef && (
                      <span className="font-mono tabular-nums text-slate-500 ml-1">
                        ({booking.smsNotificationRef})
                      </span>
                    )}
                  </span>
                </span>
              )}
              {booking.lastEmailEvent && (
                <span
                  data-testid={`email-status-${booking.pnr}`}
                  className="inline-flex items-center gap-1.5 text-emerald-800"
                >
                  <Mail className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>
                    {booking.lastEmailEvent === 'confirmed'
                      ? t.emailAutoConfirmed
                      : t.emailAutoCancelled}{' '}
                    <strong>{booking.contactEmail}</strong>{' '}
                    <span className="font-mono tabular-nums text-slate-500">
                      (
                      {booking.lastEmailDeliveryMode === 'smtp'
                        ? t.emailModeSmtp
                        : t.emailModePreview}
                      {booking.lastEmailRef ? ` · ${booking.lastEmailRef}` : ''})
                    </span>
                  </span>
                </span>
              )}
            </div>
          )}

          {/* Live Conductor Boarding / Ride Complete / Date-Expired Status Banner */}
          {booking.status === 'confirmed' && (
            <div data-testid={`ride-status-${booking.pnr}`}>
              {rideStatus === 'boarded' && (
                <div className="bg-emerald-50 border border-emerald-300 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950">
                  <span className="inline-flex items-center gap-2 font-bold">
                    <Bus className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>
                      {t.rideStatusBoarded}
                      {booking.boardedAt ? ` · ${formatShortTime(booking.boardedAt)}` : ''}
                    </span>
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-emerald-800">
                    Scan 1/2 Verified · Show QR again at drop-off
                  </span>
                </div>
              )}

              {rideStatus === 'completed' && (
                <div className="bg-blue-50 border border-blue-200 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-950">
                  <span className="inline-flex items-center gap-2 font-bold">
                    <Flag className="w-4 h-4 text-blue-700 shrink-0" />
                    <span>
                      {t.rideStatusCompleted}
                      {booking.rideCompletedAt
                        ? ` · ${formatShortTime(booking.rideCompletedAt)}`
                        : ''}
                    </span>
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-blue-800">
                    Used (2/2 Scans) · Not Valid for Reuse
                  </span>
                </div>
              )}

              {dateExpired && (
                <div className="bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-red-900">
                  <span className="inline-flex items-center gap-2 font-bold">
                    <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
                    <span>{t.rideStatusExpired}</span>
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-red-800">
                    Valid date was {booking.journeyDate}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Clear Pending / Cancel-Pending Guidance */}
          {booking.status === 'pending_confirmation' && !isOwnerView && (
            <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5 flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>{t.downloadLockedHint}</span>
            </p>
          )}
          {booking.status === 'cancel_requested' && !isOwnerView && (
            <p className="text-xs text-orange-900 bg-orange-50 border border-orange-200 rounded-lg px-3.5 py-2.5 flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>{t.cancelPendingHint}</span>
            </p>
          )}
          {downloadError && (
            <p role="alert" className="text-xs text-red-700">
              {downloadError}
            </p>
          )}
        </div>

        {/* QR Code Column */}
        <div className="md:col-span-3 flex flex-col items-center justify-center md:border-l border-slate-100 md:pl-6 text-center">
          <div
            className={
              !downloadable || rideStatus === 'completed' || dateExpired
                ? 'opacity-45 select-none'
                : ''
            }
          >
            <QrCodeSvg
              value={qrPayload}
              size={136}
              label={`QR boarding code for PNR ${booking.pnr}`}
            />
          </div>
          <p className="text-xs font-mono tabular-nums text-slate-700 font-semibold mt-2.5">
            {booking.seats.join(', ')}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {booking.status === 'cancelled'
              ? 'Cancelled Ticket QR'
              : rideStatus === 'completed'
              ? 'Ride Complete · QR Used'
              : dateExpired
              ? 'Expired · Not Valid'
              : rideStatus === 'boarded'
              ? 'Boarded · Scan at Drop-Off'
              : downloadable
              ? t.showQrHint
              : 'Unlocks after owner confirmation'}
          </p>
        </div>
      </div>

      {/* Printable Happy Journey Footer Strip (Visible on Screen & Printed Tickets) */}
      <div
        data-testid={`happy-journey-footer-${booking.pnr}`}
        className="px-6 py-3 bg-blue-50/75 border-t border-blue-100 flex flex-wrap items-center justify-between gap-2"
      >
        <div className="flex items-center gap-2">
          <span className="text-xs sm:text-sm font-extrabold text-blue-800 tracking-wide">
            Happy Journey · শুভ যাত্রা
          </span>
          <span className="text-[11px] text-slate-500 hidden sm:inline">
            · Sagarika Express Helpline: 1800-345-8420
          </span>
        </div>

        {booking.status !== 'cancelled' &&
          rideStatus !== 'completed' &&
          (reminderWindow.state === 'upcoming' || reminderWindow.state === 'within_2h') && (
            <span
              data-testid={`reminder-badge-${booking.pnr}`}
              className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-md border no-print ${
                reminderWindow.state === 'within_2h'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <BellRing className="w-3 h-3 text-blue-700 shrink-0" />
              <span>
                {reminderWindow.state === 'within_2h'
                  ? `Departing in ${formatCountdownShort(reminderWindow.msUntilDeparture)} · 2h Alert Active`
                  : `2h Reminder Auto-Scheduled (${formatCountdownShort(reminderWindow.msUntilDeparture)} left)`}
              </span>
            </span>
          )}
      </div>

      {/* Inline Luggage Tag & Bag Status Tracker in My Tickets */}
      {!isOwnerView && onUpdateLuggageTags && (
        <LuggageTrackerSection
          booking={booking}
          onUpdateLuggageTags={onUpdateLuggageTags}
        />
      )}

      {/* Inline Passenger Cancel Request Panel */}
      {confirmingCancel && !isOwnerView && rideStatus === 'not_boarded' && onPassengerRequestCancel && (
        <div className="px-6 py-4 bg-amber-50 border-t border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
          <div>
            <p className="text-sm font-bold text-amber-950">{t.confirmCancelTitle}</p>
            <p className="text-xs text-amber-900 mt-0.5">
              {t.confirmCancelBody}{' '}
              {booking.paymentMethod !== 'cash' && (
                <>
                  Refund (98% after 2% fee):{' '}
                  <strong className="font-mono tabular-nums">
                    {formatCurrencyINR(passengerRefundInfo.refundAmount)}
                  </strong>{' '}
                  <span className="text-amber-800">
                    (2% deduction: {formatCurrencyINR(passengerRefundInfo.deductionAmount)})
                  </span>
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmingCancel(false)}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              {t.keepTicketBtn}
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                runAction('cancel-req', () => onPassengerRequestCancel(booking.pnr))
              }
              className="px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {t.confirmCancelBtn}
            </button>
          </div>
        </div>
      )}

      {/* Inline Owner Confirm & Send Email Dialog */}
      {confirmingOwnerConfirm && isOwnerView && onOwnerConfirm && (
        <div
          role="region"
          aria-label="Confirm ticket and email dispatch"
          className="px-6 py-4 bg-emerald-50 border-t border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print"
        >
          <div>
            <p className="text-sm font-bold text-emerald-950">
              Confirm ticket {booking.pnr}, email &amp; WhatsApp passenger?
            </p>
            <p className="text-xs text-emerald-900 mt-0.5">
              This will unlock QR boarding pass download, send a confirmation email to{' '}
              <strong className="font-mono">{booking.contactEmail}</strong>, and prepare/send
              WhatsApp confirmation from{' '}
              <strong className="font-mono">+91 {OWNER_WHATSAPP_NUMBER}</strong> to{' '}
              <strong className="font-mono">+91 {booking.contactPhone}</strong>.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => setConfirmingOwnerConfirm(false)}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => runAction('confirm', () => onOwnerConfirm(booking))}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {busyAction === 'confirm' ? 'Sending & Confirming...' : 'Confirm & Send Email'}
            </button>
          </div>
        </div>
      )}

      {/* Inline Owner Cancel, Refund & Send Email Dialog */}
      {confirmingOwnerCancel && isOwnerView && onOwnerCancel && (
        <div
          role="region"
          aria-label="Cancel ticket and email dispatch"
          className="px-6 py-4 bg-amber-50 border-t border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print"
        >
          <div>
            <p className="text-sm font-bold text-amber-950">
              Cancel ticket {booking.pnr}, release seats &amp; email passenger?
            </p>
            <p className="text-xs text-amber-900 mt-0.5">
              Seats <strong className="font-mono">{booking.seats.join(', ')}</strong> will open immediately,{' '}
              {booking.paymentMethod === 'cash' ? (
                'cash booking will be marked cancelled (₹0 refund)'
              ) : (
                <>
                  <strong>{ownerRefundInfo.policyLabel}</strong>:{' '}
                  <strong className="font-mono tabular-nums">
                    {formatCurrencyINR(ownerRefundInfo.refundAmount)}
                  </strong>{' '}
                  {ownerRefundInfo.deductionAmount > 0
                    ? `(2% fee ${formatCurrencyINR(ownerRefundInfo.deductionAmount)} deducted)`
                    : '(100% full refund — ₹0 deducted)'}{' '}
                  will be recorded
                </>
              )}
              , and a cancellation email will be sent to{' '}
              <strong className="font-mono">{booking.contactEmail}</strong>.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => setConfirmingOwnerCancel(false)}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              Keep Ticket
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => runAction('owner-cancel', () => onOwnerCancel(booking))}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {busyAction === 'owner-cancel' ? 'Cancelling & Emailing...' : 'Cancel, Refund & Email'}
            </button>
          </div>
        </div>
      )}

      {/* Inline Owner Delete Confirmation Panel */}
      {confirmingDelete && isOwnerView && onOwnerDelete && (
        <div className="px-6 py-4 bg-red-50 border-t border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
          <div>
            <p className="text-sm font-bold text-red-950">{t.ownerConfirmDeleteTitle}</p>
            <p className="text-xs text-red-800 mt-0.5">
              PNR {booking.pnr} will be permanently removed from the cloud database and any held seats released.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmingDelete(false)}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              {t.keepTicketBtn}
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => runAction('delete', () => onOwnerDelete(booking))}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {t.ownerConfirmDeleteBtn}
            </button>
          </div>
        </div>
      )}

      {/* Action Footer */}
      <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!downloadable || busyAction === 'download'}
            onClick={handleDownloadPng}
            aria-label={
              booking.status === 'cancelled'
                ? `Download cancelled QR ticket ${booking.pnr}`
                : `Download QR ticket ${booking.pnr}`
            }
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
              downloadable
                ? 'text-white bg-blue-700 border-blue-700 hover:bg-blue-800 cursor-pointer'
                : 'text-slate-400 bg-slate-100 border-slate-200 cursor-not-allowed'
            }`}
          >
            {downloadable ? (
              <Download className="w-3.5 h-3.5" />
            ) : (
              <Lock className="w-3.5 h-3.5" />
            )}
            <span>
              {booking.status === 'cancelled'
                ? t.downloadCancelledReceipt
                : t.downloadReceipt}
            </span>
          </button>

          {booking.status === 'confirmed' && (
            <button
              type="button"
              disabled={busyAction === 'pdf'}
              onClick={handleDownloadPdf}
              data-testid={`download-pdf-btn-${booking.pnr}`}
              aria-label={`Download PDF receipt ${booking.pnr}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-emerald-400 border border-emerald-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{busyAction === 'pdf' ? 'Generating PDF...' : 'Download PDF Receipt'}</span>
            </button>
          )}

          {!isOwnerView && booking.status !== 'cancelled' && onTrackBus && (
            <button
              type="button"
              onClick={() => onTrackBus(booking)}
              data-testid={`track-bus-btn-${booking.pnr}`}
              aria-label={`Track live bus GPS for ${booking.pnr}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-300 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Navigation className="w-3.5 h-3.5 text-blue-700" />
              <span>Track Live Bus</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDirectPrint}
            data-testid={`print-ticket-btn-${booking.pnr}`}
            aria-label={`Print ticket ${booking.pnr}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:border-slate-400 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5 text-blue-700" />
            <span>{t.printTicket}</span>
          </button>

          {!isOwnerView && onShare && (
            <button
              type="button"
              onClick={() => onShare(booking)}
              data-testid={`share-ticket-btn-${booking.pnr}`}
              aria-label={`Share trip ${booking.pnr}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share Trip</span>
            </button>
          )}

          {!isOwnerView &&
            booking.status === 'confirmed' &&
            rideStatus !== 'completed' &&
            !dateExpired &&
            onOrderFood && (
              <button
                type="button"
                onClick={() => onOrderFood(booking)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <UtensilsCrossed className="w-3.5 h-3.5" />
                <span>{t.orderFoodForSeat}</span>
              </button>
            )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Owner Controls */}
          {isOwnerView && booking.status === 'pending_confirmation' && onOwnerConfirm && !confirmingOwnerConfirm && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => {
                setConfirmingOwnerCancel(false);
                setConfirmingDelete(false);
                setConfirmingOwnerConfirm(true);
              }}
              aria-label={`Confirm ticket ${booking.pnr}`}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{t.ownerConfirmBtn}</span>
            </button>
          )}

          {isOwnerView &&
            booking.status === 'confirmed' &&
            rideStatus === 'not_boarded' &&
            onOwnerUpdateRideStatus && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction('mark-boarded', () =>
                    onOwnerUpdateRideStatus(booking, 'boarded')
                  )
                }
                data-testid={`owner-mark-boarded-btn-${booking.pnr}`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Bus className="w-3.5 h-3.5" />
                <span>
                  {busyAction === 'mark-boarded' ? 'Marking & Emailing...' : 'Mark Boarded & Email'}
                </span>
              </button>
            )}

          {isOwnerView &&
            booking.status === 'confirmed' &&
            rideStatus === 'boarded' &&
            onOwnerUpdateRideStatus && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction('mark-completed', () =>
                    onOwnerUpdateRideStatus(booking, 'completed')
                  )
                }
                data-testid={`owner-mark-completed-btn-${booking.pnr}`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>
                  {busyAction === 'mark-completed'
                    ? 'Completing & Emailing...'
                    : 'Mark Ride Complete & Email'}
                </span>
              </button>
            )}

          {isOwnerView &&
            booking.status === 'confirmed' &&
            (() => {
              const waUrl = buildWhatsAppShareUrl(
                booking.contactPhone,
                buildWhatsAppConfirmationMessage({
                  pnr: booking.pnr,
                  busName: booking.busName,
                  serviceCode: booking.serviceCode,
                  registrationNumber: booking.registrationNumber,
                  from: booking.from,
                  to: booking.to,
                  journeyDate: booking.journeyDate,
                  departureTime: booking.departureTime,
                  arrivalTime: booking.arrivalTime,
                  seats: booking.seats,
                  passengers: booking.passengers,
                  totalPayable: booking.fare.totalPayable,
                  paymentDetailLabel: booking.paymentDetailLabel,
                })
              );
              if (!waUrl) return null;
              return (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid={`owner-whatsapp-btn-${booking.pnr}`}
                  aria-label={`Send WhatsApp confirmation to ${booking.contactPhone} from ${OWNER_WHATSAPP_NUMBER}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors whitespace-nowrap"
                >
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-700" />
                  <span>WhatsApp Passenger</span>
                </a>
              );
            })()}

          {isOwnerView && booking.status !== 'cancelled' && onOwnerCancel && !confirmingOwnerCancel && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => {
                setConfirmingOwnerConfirm(false);
                setConfirmingDelete(false);
                setConfirmingOwnerCancel(true);
              }}
              aria-label={`Cancel and refund ticket ${booking.pnr}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>
                {booking.status === 'cancel_requested'
                  ? t.ownerApproveCancelBtn
                  : t.ownerDirectCancelBtn}
              </span>
            </button>
          )}

          {isOwnerView && onOwnerDelete && !confirmingDelete && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => setConfirmingDelete(true)}
              aria-label={`Delete ticket ${booking.pnr}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t.ownerDeleteBtn}</span>
            </button>
          )}

          {/* Passenger Cancel Request Control (strictly disabled once boarded/completed) */}
          {!isOwnerView &&
            canPassengerRequestCancel(booking.status, rideStatus) &&
            onPassengerRequestCancel &&
            !confirmingCancel && (
              <button
                type="button"
                onClick={() => setConfirmingCancel(true)}
                aria-label={`Request cancellation for ticket ${booking.pnr}`}
                className="px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {t.requestCancelTicket}
              </button>
            )}

          {!isOwnerView &&
            booking.status === 'confirmed' &&
            rideStatus === 'boarded' && (
              <span
                data-testid={`cancel-locked-boarded-${booking.pnr}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 rounded-lg"
              >
                <Lock className="w-3 h-3 shrink-0" />
                <span>Boarded · Only Owner Can Cancel (2% Fee)</span>
              </span>
            )}

          {/* Post-booking modal controls */}
          {showPostBookingActions && onViewMyTickets && (
            <button
              type="button"
              onClick={onViewMyTickets}
              className="px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:border-slate-400 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {t.viewMyTickets}
            </button>
          )}

          {showPostBookingActions && onBookAnother && (
            <button
              type="button"
              onClick={onBookAnother}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {t.bookAnother}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
