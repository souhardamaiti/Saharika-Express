import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  KeyRound,
  Lock,
  LogOut,
  MailCheck,
  MessageCircle,
  Phone,
  QrCode,
  Search,
  ShieldCheck,
  Ticket,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { TranslationKeys } from '../i18n/translations';
import {
  ownerCancelBooking,
  ownerConfirmBooking,
  ownerConfirmFoodDelivery,
  ownerDeleteBooking,
  ownerDeleteFoodOrder,
  ownerUpdateRideStatusInFirestore,
  subscribeAllBookings,
  subscribeAllFoodOrders,
} from '../lib/firebase';
import { BookingRecord, BookingStatus, FoodOrderRecord } from '../types/booking';
import {
  formatCurrencyINR,
  getRefundSummaryDetails,
  verifyOwnerCredentials,
} from '../utils/bookingLogic';
import {
  dispatchFast2SmsConfirmation,
  dispatchFoodDeliveredEmailNotification,
  dispatchOwnerWhatsAppConfirmation,
  dispatchRideStatusEmailNotification,
  dispatchTicketEmailNotification,
  WhatsAppDispatchResult,
} from '../utils/notificationService';
import { BoardingPassCard } from './BoardingPassCard';
import { ConductorScannerView } from './ConductorScannerView';

interface OwnerDashboardViewProps {
  t: TranslationKeys;
  isOwnerAuthenticated: boolean;
  onOwnerAuthChange: (authed: boolean) => void;
}

type StatusFilter = 'all' | BookingStatus;
type OwnerWorkspaceTab = 'bookings' | 'food' | 'scanner';

export function OwnerDashboardView({
  t,
  isOwnerAuthenticated,
  onOwnerAuthChange,
}: OwnerDashboardViewProps) {
  const [phoneInput, setPhoneInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  const [workspaceTab, setWorkspaceTab] = useState<OwnerWorkspaceTab>('bookings');
  const [allBookings, setAllBookings] = useState<BookingRecord[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(false);
  const [allFoodOrders, setAllFoodOrders] = useState<FoodOrderRecord[]>([]);
  const [loadingFoodOrders, setLoadingFoodOrders] = useState(false);
  const [foodBusyId, setFoodBusyId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [whatsAppDispatch, setWhatsAppDispatch] = useState<WhatsAppDispatchResult | null>(null);
  const [waCopied, setWaCopied] = useState(false);

  // Subscribe to ALL bookings & ALL onboard food orders ONLY when owner is verified
  useEffect(() => {
    if (!isOwnerAuthenticated) {
      setAllBookings([]);
      setAllFoodOrders([]);
      return;
    }
    setLoadingBookings(true);
    setLoadingFoodOrders(true);
    const unsubBookings = subscribeAllBookings(
      (list) => {
        setAllBookings(list);
        setLoadingBookings(false);
      },
      (err) => {
        setActionError(err.message);
        setLoadingBookings(false);
      }
    );
    const unsubFood = subscribeAllFoodOrders(
      (list) => {
        setAllFoodOrders(list);
        setLoadingFoodOrders(false);
      },
      (err) => {
        setActionError(err.message);
        setLoadingFoodOrders(false);
      }
    );
    return () => {
      unsubBookings();
      unsubFood();
    };
  }, [isOwnerAuthenticated]);

  const counts = useMemo(() => {
    return {
      all: allBookings.length,
      pending_confirmation: allBookings.filter((b) => b.status === 'pending_confirmation').length,
      confirmed: allBookings.filter((b) => b.status === 'confirmed').length,
      cancel_requested: allBookings.filter((b) => b.status === 'cancel_requested').length,
      cancelled: allBookings.filter((b) => b.status === 'cancelled').length,
    };
  }, [allBookings]);

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allBookings.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (!q) return true;
      return (
        b.pnr.toLowerCase().includes(q) ||
        b.contactPhone.includes(q) ||
        b.from.toLowerCase().includes(q) ||
        b.to.toLowerCase().includes(q) ||
        b.busName.toLowerCase().includes(q) ||
        b.passengers.some((p) => p.name.toLowerCase().includes(q))
      );
    });
  }, [allBookings, statusFilter, searchQuery]);

  const handleOwnerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setVerifying(true);
    try {
      const ok = await verifyOwnerCredentials(phoneInput, passwordInput);
      if (!ok) {
        setAuthError(t.ownerAccessDenied);
        return;
      }
      setPasswordInput('');
      onOwnerAuthChange(true);
    } finally {
      setVerifying(false);
    }
  };

  const handleConfirm = async (booking: BookingRecord) => {
    setActionError(null);
    setActionNotice(null);
    setWhatsAppDispatch(null);
    try {
      const [emailRes, waRes, smsRes] = await Promise.all([
        dispatchTicketEmailNotification(booking, 'confirmed'),
        dispatchOwnerWhatsAppConfirmation(booking),
        booking.smsOptIn !== false
          ? dispatchFast2SmsConfirmation(booking)
          : Promise.resolve(null),
      ]);

      await ownerConfirmBooking(booking.pnr, {
        lastEmailEvent: 'confirmed',
        lastEmailSentAt: emailRes.sentAt,
        lastEmailDeliveryMode: emailRes.deliveryMode,
        lastEmailRef: emailRes.messageId,
        smsNotificationRef: smsRes?.refId ?? booking.smsNotificationRef,
      });

      setWhatsAppDispatch(waRes);

      const modeTag =
        emailRes.provider === 'brevo'
          ? 'Brevo Live Email'
          : emailRes.deliveryMode === 'smtp'
          ? t.emailModeSmtp
          : t.emailModePreview;
      const waSuffix =
        waRes.deliveryMode === 'api'
          ? ` · WhatsApp sent from +91 ${waRes.ownerWhatsApp} to +91 ${waRes.passengerWhatsApp}`
          : ` · WhatsApp message ready for +91 ${waRes.passengerWhatsApp} (from +91 ${waRes.ownerWhatsApp})`;
      const smsSuffix = smsRes
        ? smsRes.deliveryMode === 'fast2sms'
          ? ` · Fast2SMS Live SMS sent to +91 ${smsRes.phone} ("${smsRes.message}", Ref ${smsRes.refId})`
          : ` · SMS preview ("${smsRes.message}", Ref ${smsRes.refId})${smsRes.providerNote ? ` [${smsRes.providerNote}]` : ''}`
        : '';
      const brevoHint = emailRes.providerNote
        ? ` — Note: ${emailRes.providerNote}`
        : '';
      setActionNotice(
        `Ticket ${booking.pnr} confirmed — Confirmation email dispatched to ${emailRes.recipient} (${modeTag}, Ref ${emailRes.messageId})${waSuffix}${smsSuffix}.${brevoHint}`
      );
    } catch {
      setActionError('Failed to confirm ticket. Please retry.');
    }
  };

  const handleCancel = async (booking: BookingRecord) => {
    setActionError(null);
    setActionNotice(null);
    try {
      const refundDetails = getRefundSummaryDetails(booking);
      const refundAmount = refundDetails.refundAmount;
      const emailRes = await dispatchTicketEmailNotification(
        booking,
        'cancelled',
        refundAmount
      );

      await ownerCancelBooking(booking, {
        lastEmailEvent: 'cancelled',
        lastEmailSentAt: emailRes.sentAt,
        lastEmailDeliveryMode: emailRes.deliveryMode,
        lastEmailRef: emailRes.messageId,
      });

      const modeTag =
        emailRes.provider === 'brevo'
          ? 'Brevo Live Email'
          : emailRes.deliveryMode === 'smtp'
          ? t.emailModeSmtp
          : t.emailModePreview;
      const refundNote =
        booking.paymentMethod === 'cash'
          ? 'Cash booking (₹0 refund)'
          : `${refundDetails.policyLabel}: ${formatCurrencyINR(refundAmount)}`;
      const brevoHint = emailRes.providerNote
        ? ` — Note: ${emailRes.providerNote}`
        : '';
      setActionNotice(
        `Ticket ${booking.pnr} cancelled & seats released (${refundNote}) — Cancellation email dispatched to ${emailRes.recipient} (${modeTag}, Ref ${emailRes.messageId}).${brevoHint}`
      );
    } catch {
      setActionError('Failed to cancel ticket and release seats. Please retry.');
    }
  };

  const handleDelete = async (booking: BookingRecord) => {
    setActionError(null);
    setActionNotice(null);
    try {
      await ownerDeleteBooking(booking);
      setActionNotice(`Ticket ${booking.pnr} permanently deleted from cloud database.`);
    } catch {
      setActionError('Failed to delete ticket. Please retry.');
    }
  };

  const handleOwnerRideStatus = async (
    booking: BookingRecord,
    targetStatus: 'boarded' | 'completed'
  ) => {
    setActionError(null);
    setActionNotice(null);
    try {
      const updated = await ownerUpdateRideStatusInFirestore(booking.pnr, targetStatus);
      if (!updated) {
        setActionError('Unable to update ride status for this booking.');
        return;
      }
      const mailRes = await dispatchRideStatusEmailNotification(updated, targetStatus);
      const eventLabel = targetStatus === 'boarded' ? 'Boarded (Scan 1/2)' : 'Ride Complete (Scan 2/2)';
      const emailPart = mailRes
        ? ` — Automatic email sent to ${mailRes.recipient} (${
            mailRes.provider === 'brevo' ? 'Brevo Live Email' : 'Queued'
          }, Ref ${mailRes.messageId})`
        : '';
      setActionNotice(`Ticket ${booking.pnr} marked ${eventLabel}${emailPart}.`);
    } catch {
      setActionError('Failed to update boarding / ride completion status. Please retry.');
    }
  };

  const handleConfirmFoodDelivery = async (order: FoodOrderRecord) => {
    setActionError(null);
    setActionNotice(null);
    setFoodBusyId(order.orderId);
    try {
      await ownerConfirmFoodDelivery(order.orderId);
      const matchedBooking = allBookings.find(
        (b) =>
          (order.pnr && b.pnr === order.pnr) ||
          b.contactPhone === order.passengerPhone
      );
      const recipientEmail = order.passengerEmail || matchedBooking?.contactEmail || '';
      const mailRes = recipientEmail
        ? await dispatchFoodDeliveredEmailNotification(order, recipientEmail)
        : null;
      const emailNote = mailRes
        ? ` — Delivery confirmation email sent to ${mailRes.recipient} (Ref ${mailRes.messageId}).`
        : ' (No passenger email found on order/booking).';
      setActionNotice(
        `Food order ${order.orderId} marked DELIVERED for Seat ${order.seatNumber} (Bus ${order.busNumber})${emailNote}`
      );
    } catch {
      setActionError('Failed to confirm food order delivery. Please retry.');
    } finally {
      setFoodBusyId(null);
    }
  };

  const handleDeleteFoodOrder = async (order: FoodOrderRecord) => {
    setActionError(null);
    setActionNotice(null);
    setFoodBusyId(order.orderId);
    try {
      await ownerDeleteFoodOrder(order.orderId);
      setActionNotice(`Food order ${order.orderId} deleted from cloud database.`);
    } catch {
      setActionError('Failed to delete food order. Please retry.');
    } finally {
      setFoodBusyId(null);
    }
  };

  const pendingFoodCount = useMemo(
    () => allFoodOrders.filter((o) => o.status === 'ordered').length,
    [allFoodOrders]
  );

  // STRICT OWNER LOGIN GATE
  if (!isOwnerAuthenticated) {
    return (
      <section id="owner" className="max-w-lg mx-auto px-4 sm:px-6 py-14">
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700">
              <Lock className="w-4 h-4" />
              <span>Authorized Operator Access</span>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              {t.ownerLoginTitle}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {t.ownerLoginSubtitle}
            </p>
          </div>

          <form onSubmit={handleOwnerLogin} noValidate className="space-y-4">
            <div>
              <label
                htmlFor="owner-phone-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {t.ownerPhoneLabel}
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="owner-phone-input"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  autoComplete="username"
                  placeholder="10-digit owner phone"
                  value={phoneInput}
                  onChange={(e) => {
                    setPhoneInput(e.target.value.replace(/\D/g, '').slice(0, 10));
                    if (authError) setAuthError(null);
                  }}
                  className="w-full h-12 pl-10 pr-4 bg-white border border-slate-300 rounded-lg text-sm font-mono tabular-nums text-slate-900 focus:border-blue-700 focus:ring-2 focus:ring-blue-100 outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="owner-password-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {t.ownerPasswordLabel}
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="owner-password-input"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Enter owner password"
                  value={passwordInput}
                  onChange={(e) => {
                    setPasswordInput(e.target.value);
                    if (authError) setAuthError(null);
                  }}
                  className="w-full h-12 pl-10 pr-4 bg-white border border-slate-300 rounded-lg text-sm font-mono text-slate-900 focus:border-blue-700 focus:ring-2 focus:ring-blue-100 outline-none"
                />
              </div>
            </div>

            {authError && (
              <p
                role="alert"
                className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{authError}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={verifying}
              className="w-full h-12 px-5 bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              {t.ownerLoginBtn}
            </button>
          </form>
        </div>
      </section>
    );
  }

  // AUTHENTICATED OWNER DASHBOARD
  const filterTabs: Array<{ id: StatusFilter; label: string; count: number }> = [
    { id: 'all', label: 'All Bookings', count: counts.all },
    { id: 'pending_confirmation', label: 'Pending Confirm', count: counts.pending_confirmation },
    { id: 'confirmed', label: 'Confirmed', count: counts.confirmed },
    { id: 'cancel_requested', label: 'Cancel Requests', count: counts.cancel_requested },
    { id: 'cancelled', label: 'Cancelled', count: counts.cancelled },
  ];

  return (
    <section id="owner" className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <p className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            <span>Verified Owner Session · Auto-Email &amp; Cloud Sync Active</span>
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 mt-1">
            {t.ownerDashTitle}
          </h1>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl">{t.ownerDashSubtitle}</p>
        </div>

        <button
          type="button"
          onClick={() => onOwnerAuthChange(false)}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:border-slate-400 rounded-lg cursor-pointer self-start md:self-auto whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Lock Owner Portal</span>
        </button>
      </div>

      {/* Owner Workspace Switcher: Ticket Bookings | Onboard Food Orders | Conductor QR Scanner */}
      <div
        role="tablist"
        aria-label="Owner management sections"
        className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-4"
      >
        <button
          type="button"
          role="tab"
          aria-selected={workspaceTab === 'bookings'}
          onClick={() => setWorkspaceTab('bookings')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
            workspaceTab === 'bookings'
              ? 'bg-blue-700 text-white border-blue-700'
              : 'bg-white text-slate-700 border-slate-300 hover:border-slate-400'
          }`}
        >
          <Ticket className="w-4 h-4" />
          <span>Ticket Bookings ({counts.all})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={workspaceTab === 'food'}
          onClick={() => setWorkspaceTab('food')}
          data-testid="owner-food-tab"
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
            workspaceTab === 'food'
              ? 'bg-blue-700 text-white border-blue-700'
              : 'bg-white text-slate-700 border-slate-300 hover:border-slate-400'
          }`}
        >
          <UtensilsCrossed className="w-4 h-4" />
          <span>
            Food Orders ({allFoodOrders.length}
            {pendingFoodCount > 0 ? ` · ${pendingFoodCount} pending` : ''})
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={workspaceTab === 'scanner'}
          onClick={() => setWorkspaceTab('scanner')}
          data-testid="owner-scanner-tab"
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
            workspaceTab === 'scanner'
              ? 'bg-blue-700 text-white border-blue-700'
              : 'bg-white text-slate-700 border-slate-300 hover:border-slate-400'
          }`}
        >
          <QrCode className="w-4 h-4" />
          <span>Conductor QR Scanner</span>
        </button>
      </div>

      {actionNotice && (
        <div
          role="status"
          data-testid="owner-notification-banner"
          className="text-xs font-medium text-emerald-950 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3 flex items-start gap-2.5"
        >
          <MailCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <span>{actionNotice}</span>
        </div>
      )}

      {whatsAppDispatch && (
        <div
          role="region"
          aria-label="Owner WhatsApp confirmation dispatch"
          data-testid="owner-whatsapp-card"
          className="bg-emerald-50/90 border border-emerald-300 rounded-xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <MessageCircle className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div className="text-xs space-y-0.5 min-w-0">
              <p className="font-bold text-emerald-950">
                {whatsAppDispatch.deliveryMode === 'api'
                  ? `WhatsApp Confirmed Message Sent Automatically (${whatsAppDispatch.pnr})`
                  : `Send Ticket Confirmation on WhatsApp (${whatsAppDispatch.pnr})`}
              </p>
              <p className="text-emerald-900">
                From Owner WhatsApp{' '}
                <strong className="font-mono">+91 {whatsAppDispatch.ownerWhatsApp}</strong> →
                Passenger{' '}
                <strong className="font-mono">+91 {whatsAppDispatch.passengerWhatsApp}</strong>
                {whatsAppDispatch.messageId ? ` · Ref: ${whatsAppDispatch.messageId}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={whatsAppDispatch.waMeUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="owner-whatsapp-send-link"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>
                {whatsAppDispatch.deliveryMode === 'api'
                  ? 'Open WhatsApp Chat'
                  : 'Send via WhatsApp (9547048385)'}
              </span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(whatsAppDispatch.message);
                setWaCopied(true);
                window.setTimeout(() => setWaCopied(false), 1800);
              }}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-emerald-900 bg-white hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{waCopied ? 'Copied!' : 'Copy Message'}</span>
            </button>
          </div>
        </div>
      )}

      {actionError && (
        <p
          role="alert"
          className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3 flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{actionError}</span>
        </p>
      )}

      {/* TAB 1: TICKET BOOKINGS */}
      {workspaceTab === 'bookings' && (
        <>
          {/* Filter Segmented Bar & Search */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div
              role="group"
              aria-label="Filter bookings by status"
              className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
            >
              {filterTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  aria-pressed={statusFilter === tab.id}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              ))}
            </div>

            <div className="relative w-full lg:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <label htmlFor="owner-search-input" className="sr-only">
                Search all bookings by PNR, phone, or passenger name
              </label>
              <input
                id="owner-search-input"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search PNR, phone, passenger..."
                className="w-full h-10 pl-10 pr-4 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:border-blue-700 outline-none"
              />
            </div>
          </div>

          {/* Owner Bookings List */}
          {loadingBookings ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Loading live bookings from cloud database...
            </div>
          ) : filteredBookings.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <h2 className="text-base font-bold text-slate-900">No bookings in this view</h2>
              <p className="text-sm text-slate-500 mt-1">
                New passenger bookings appear here automatically in real time from any phone or computer.
              </p>
            </div>
          ) : (
            <div className="space-y-5" data-testid="owner-bookings-list">
              {filteredBookings.map((booking) => (
                <BoardingPassCard
                  key={booking.pnr}
                  t={t}
                  booking={booking}
                  isOwnerView
                  onOwnerConfirm={handleConfirm}
                  onOwnerCancel={handleCancel}
                  onOwnerDelete={handleDelete}
                  onOwnerUpdateRideStatus={handleOwnerRideStatus}
                />
              ))}
            </div>
          )}
        </>
      )}

      {/* TAB 2: ONBOARD FOOD ORDERS */}
      {workspaceTab === 'food' && (
        <div className="space-y-4">
          {loadingFoodOrders ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Loading onboard food orders...
            </div>
          ) : allFoodOrders.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <UtensilsCrossed className="w-8 h-8 text-slate-400 mx-auto mb-3" />
              <h2 className="text-base font-bold text-slate-900">No onboard food orders yet</h2>
              <p className="text-sm text-slate-500 mt-1">
                When passengers order food during a ride with their phone, seat number, and bus number, orders appear here instantly.
              </p>
            </div>
          ) : (
            <div className="space-y-4" data-testid="owner-food-orders-list">
              {allFoodOrders.map((order) => (
                <div
                  key={order.orderId}
                  data-testid={`owner-food-order-${order.orderId}`}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden"
                >
                  <div
                    className={`px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-3 ${
                      order.status === 'delivered'
                        ? 'bg-emerald-50/75 border-emerald-200'
                        : 'bg-amber-50/80 border-amber-200'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      {order.status === 'delivered' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                      ) : (
                        <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                      )}
                      <span
                        className={`text-sm font-bold ${
                          order.status === 'delivered' ? 'text-emerald-900' : 'text-amber-950'
                        }`}
                      >
                        {order.status === 'delivered'
                          ? 'Delivered (Confirmed by Owner)'
                          : 'Pending Delivery to Seat'}
                      </span>
                    </div>
                    <span className="font-mono text-xs font-bold text-slate-900">
                      Order {order.orderId}
                      {order.pnr ? ` · PNR ${order.pnr}` : ''}
                    </span>
                  </div>

                  <div className="p-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
                    <div className="md:col-span-5 space-y-2 text-xs">
                      <p className="font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
                        Delivery Seat &amp; Bus Info
                      </p>
                      <p className="text-sm font-bold text-slate-900">
                        {order.passengerName}
                      </p>
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <p className="text-[11px] text-slate-500">Bus / Car No</p>
                          <p className="font-mono font-bold text-slate-900 mt-0.5">
                            {order.busNumber}
                          </p>
                        </div>
                        <div className="p-2.5 rounded-lg bg-blue-50/70 border border-blue-200">
                          <p className="text-[11px] text-blue-700">Seat Number</p>
                          <p className="font-mono font-bold text-blue-900 mt-0.5">
                            {order.seatNumber}
                          </p>
                        </div>
                      </div>
                      <p className="text-slate-600 pt-1">
                        Phone:{' '}
                        <strong className="font-mono text-slate-900">
                          +91 {order.passengerPhone}
                        </strong>
                      </p>
                      <p className="text-slate-500">
                        {order.busName} · {order.journeyDate}
                      </p>
                      {order.notes && (
                        <p className="text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                          Note: {order.notes}
                        </p>
                      )}
                    </div>

                    <div className="md:col-span-7 space-y-3">
                      <p className="font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
                        Ordered Items
                      </p>
                      <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                        {order.items.map((item) => (
                          <div
                            key={item.id}
                            className="px-4 py-2.5 flex items-center justify-between gap-2 text-sm"
                          >
                            <span className="font-medium text-slate-900">
                              {item.name}{' '}
                              <span className="font-mono text-xs text-slate-500">
                                × {item.qty}
                              </span>
                            </span>
                            <span className="font-mono font-semibold text-slate-900">
                              {formatCurrencyINR(item.unitPrice * item.qty)}
                            </span>
                          </div>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-extrabold text-slate-900 pt-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span>
                            {order.paymentMethod === 'upi' || order.paymentStatus === 'paid_upi'
                              ? 'Paid Online via UPI'
                              : 'Collect Cash at Seat'}
                          </span>
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                              order.paymentMethod === 'upi' || order.paymentStatus === 'paid_upi'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-amber-50 text-amber-900 border-amber-200'
                            }`}
                          >
                            {order.paymentMethod === 'upi' || order.paymentStatus === 'paid_upi'
                              ? `UPI Paid${order.upiRef ? ` · Ref ${order.upiRef}` : ''}`
                              : 'Cash on Delivery'}
                          </span>
                        </div>
                        <span className="font-mono">
                          {formatCurrencyINR(order.totalAmount)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
                    {order.status === 'ordered' && (
                      <button
                        type="button"
                        disabled={foodBusyId === order.orderId}
                        onClick={() => handleConfirmFoodDelivery(order)}
                        aria-label={`Confirm delivery for food order ${order.orderId}`}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-emerald-400 rounded-lg transition-colors cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {foodBusyId === order.orderId
                            ? 'Confirming...'
                            : 'Confirm Food Delivery'}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={foodBusyId === order.orderId}
                      onClick={() => handleDeleteFoodOrder(order)}
                      aria-label={`Delete food order ${order.orderId}`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Order</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: CONDUCTOR QR SCANNER */}
      {workspaceTab === 'scanner' && (
        <ConductorScannerView
          t={t}
          isAuthorized={isOwnerAuthenticated}
          onAuthChange={onOwnerAuthChange}
          embedded
        />
      )}
    </section>
  );
}
