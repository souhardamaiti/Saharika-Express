import {
  Bell,
  BellRing,
  CheckCircle2,
  Clock,
  LogOut,
  Mail,
  Search,
  Send,
  Ticket,
  UtensilsCrossed,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { TranslationKeys } from '../i18n/translations';
import { updateBookingLuggageTags } from '../lib/firebase';
import { BookingRecord, FoodOrderRecord, LuggageTagItem } from '../types/booking';
import { formatCurrencyINR } from '../utils/bookingLogic';
import {
  evaluateDepartureReminderWindow,
  formatCountdownShort,
  getBrowserNotificationPermission,
  hasLocalPushBeenSent,
  isBrowserNotificationSupported,
  requestBrowserNotificationPermission,
  scheduleServerDepartureReminder,
  sendBrowserDepartureNotification,
  sendDepartureReminderEmailNow,
} from '../utils/departureReminder';
import { BoardingPassCard } from './BoardingPassCard';
import { LiveBusTrackingModal } from './LiveBusTrackingModal';
import { PassengerLoginView } from './PassengerLoginView';
import { ShareTripModal } from './ShareTripModal';

interface MyTicketsViewProps {
  t: TranslationKeys;
  passengerPhone: string | null;
  bookings: BookingRecord[];
  foodOrders: FoodOrderRecord[];
  isLoading: boolean;
  onLogin: (phone: string) => void;
  onLogout: () => void;
  onRequestCancel: (pnr: string) => Promise<void>;
  onOrderFood: (booking: BookingRecord) => void;
  onBookNew: () => void;
}

export function MyTicketsView({
  t,
  passengerPhone,
  bookings,
  foodOrders,
  isLoading,
  onLogin,
  onLogout,
  onRequestCancel,
  onOrderFood,
  onBookNew,
}: MyTicketsViewProps) {
  const [query, setQuery] = useState('');
  const [shareBooking, setShareBooking] = useState<BookingRecord | null>(null);
  const [trackingBooking, setTrackingBooking] = useState<BookingRecord | null>(null);
  const [pushPermission, setPushPermission] = useState<
    NotificationPermission | 'unsupported'
  >(getBrowserNotificationPermission);
  const [sendingReminderNow, setSendingReminderNow] = useState(false);
  const [reminderBannerMsg, setReminderBannerMsg] = useState<string | null>(null);
  const scheduledPnrsRef = useRef<Set<string>>(new Set());

  const upcomingTrips = useMemo(() => {
    return bookings
      .filter((b) => b.status !== 'cancelled' && b.rideStatus !== 'completed')
      .map((b) => ({
        booking: b,
        window: evaluateDepartureReminderWindow(b.journeyDate, b.departureTime),
      }))
      .filter((x) => x.window.state === 'upcoming' || x.window.state === 'within_2h')
      .sort((a, b) => a.window.msUntilDeparture - b.window.msUntilDeparture);
  }, [bookings]);

  const nextUpcomingTrip = upcomingTrips[0] ?? null;

  // Automatically register upcoming trips with the server-side 2-hour Brevo reminder scheduler
  useEffect(() => {
    for (const item of upcomingTrips) {
      if (scheduledPnrsRef.current.has(item.booking.pnr)) continue;
      scheduledPnrsRef.current.add(item.booking.pnr);
      void scheduleServerDepartureReminder(item.booking);
    }
  }, [upcomingTrips]);

  // Live client-side 2-hour browser Push Notification checker (every 60s)
  useEffect(() => {
    if (pushPermission !== 'granted' || upcomingTrips.length === 0) return;

    const checkAndNotify = () => {
      for (const item of upcomingTrips) {
        const currentWindow = evaluateDepartureReminderWindow(
          item.booking.journeyDate,
          item.booking.departureTime
        );
        if (
          currentWindow.shouldTrigger2HourReminder &&
          !hasLocalPushBeenSent(item.booking.pnr)
        ) {
          sendBrowserDepartureNotification(item.booking);
        }
      }
    };

    checkAndNotify();
    const timer = window.setInterval(checkAndNotify, 60_000);
    return () => window.clearInterval(timer);
  }, [pushPermission, upcomingTrips]);

  const handleEnablePush = async () => {
    const result = await requestBrowserNotificationPermission();
    setPushPermission(result);
    if (result === 'granted') {
      setReminderBannerMsg(
        'Push notifications enabled! You will receive an automatic alert 2 hours before departure.'
      );
      // Immediately notify if a trip is already inside the 2-hour window
      if (
        nextUpcomingTrip &&
        nextUpcomingTrip.window.shouldTrigger2HourReminder &&
        !hasLocalPushBeenSent(nextUpcomingTrip.booking.pnr)
      ) {
        sendBrowserDepartureNotification(nextUpcomingTrip.booking);
      }
    } else if (result === 'denied') {
      setReminderBannerMsg(
        'Browser notifications are blocked in browser settings — automatic 2-hour Email reminders via Brevo remain active.'
      );
    }
  };

  const handleSendReminderNow = async () => {
    if (!nextUpcomingTrip) return;
    setSendingReminderNow(true);
    setReminderBannerMsg(null);
    try {
      const res = await sendDepartureReminderEmailNow(nextUpcomingTrip.booking);
      if (pushPermission === 'granted') {
        sendBrowserDepartureNotification(nextUpcomingTrip.booking);
      }
      if (res?.ok) {
        setReminderBannerMsg(
          `2-hour departure reminder sent to ${nextUpcomingTrip.booking.contactEmail} (${
            res.deliveryMode === 'smtp' ? 'Brevo Email' : 'Queued'
          } · Ref ${res.messageId ?? nextUpcomingTrip.booking.pnr}).`
        );
      } else {
        setReminderBannerMsg('Could not send departure reminder right now. Please try again.');
      }
    } finally {
      setSendingReminderNow(false);
    }
  };

  const filteredBookings = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return bookings;
    return bookings.filter(
      (b) =>
        b.pnr.toLowerCase().includes(trimmed) ||
        b.from.toLowerCase().includes(trimmed) ||
        b.to.toLowerCase().includes(trimmed) ||
        b.passengers.some((p) => p.name.toLowerCase().includes(trimmed))
    );
  }, [bookings, query]);

  // Require passenger phone login so nobody can browse other passengers' tickets
  if (!passengerPhone) {
    return (
      <PassengerLoginView
        t={t}
        passengerPhone={null}
        onLogin={onLogin}
        onLogout={onLogout}
        onGoToMyTickets={() => undefined}
      />
    );
  }

  return (
    <section id="my-tickets" className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200 no-print">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            {t.myTicketsTitle}
          </h1>
          <p className="text-sm text-slate-600 mt-1.5 max-w-2xl">
            {t.myTicketsSubtitle}
          </p>
          <p className="text-xs text-slate-500 mt-2 font-mono tabular-nums">
            {t.loggedInAs}: <strong className="text-slate-900">+91 {passengerPhone}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:border-slate-400 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t.logoutButton}</span>
          </button>

          <button
            type="button"
            onClick={onBookNew}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t.bookAnother}
          </button>
        </div>
      </div>

      {/* Automated 2-Hour Departure Reminder Bar (Push Notification + Brevo Email) */}
      <div
        data-testid="departure-reminder-bar"
        className="bg-white border border-blue-200 rounded-xl p-4 sm:p-5 space-y-3 no-print"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5 text-blue-700" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900">
                Automated 2-Hour Departure Reminders (Push &amp; Email)
              </h2>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                {nextUpcomingTrip ? (
                  <>
                    Next bus:{' '}
                    <strong className="text-slate-900">
                      {nextUpcomingTrip.booking.from} → {nextUpcomingTrip.booking.to}
                    </strong>{' '}
                    ({nextUpcomingTrip.booking.journeyDate} at{' '}
                    <span className="font-mono font-semibold text-blue-700">
                      {nextUpcomingTrip.booking.departureTime}
                    </span>
                    , in {formatCountdownShort(nextUpcomingTrip.window.msUntilDeparture)}). Email
                    reminder is auto-scheduled 2 hours before departure.
                  </>
                ) : (
                  'Every upcoming booking automatically schedules a Brevo email reminder and browser push alert 2 hours before bus departure.'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isBrowserNotificationSupported() && (
              <button
                type="button"
                onClick={handleEnablePush}
                disabled={pushPermission === 'granted'}
                data-testid="enable-push-reminders-btn"
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                  pushPermission === 'granted'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 cursor-default'
                    : pushPermission === 'denied'
                    ? 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100 cursor-pointer'
                    : 'bg-blue-700 hover:bg-blue-800 text-white border-blue-700 cursor-pointer'
                }`}
              >
                <Bell className="w-3.5 h-3.5" />
                <span>
                  {pushPermission === 'granted'
                    ? 'Push Alerts Active'
                    : pushPermission === 'denied'
                    ? 'Push Blocked (Email Active)'
                    : 'Enable 2h Push Alerts'}
                </span>
              </button>
            )}

            {nextUpcomingTrip && (
              <button
                type="button"
                disabled={sendingReminderNow}
                onClick={handleSendReminderNow}
                data-testid="send-reminder-now-btn"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {sendingReminderNow ? (
                  <Mail className="w-3.5 h-3.5 text-blue-700 animate-pulse" />
                ) : (
                  <Send className="w-3.5 h-3.5 text-blue-700" />
                )}
                <span>{sendingReminderNow ? 'Sending...' : 'Send Reminder Email Now'}</span>
              </button>
            )}
          </div>
        </div>

        {reminderBannerMsg && (
          <p
            role="status"
            data-testid="departure-reminder-status-msg"
            className="text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2"
          >
            {reminderBannerMsg}
          </p>
        )}
      </div>

      {/* Filter your own tickets */}
      <div className="flex flex-col sm:flex-row gap-3 no-print">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <label htmlFor="ticket-lookup-input" className="sr-only">
            {t.lookupPlaceholder}
          </label>
          <input
            id="ticket-lookup-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.lookupPlaceholder}
            className="w-full h-11 pl-10 pr-4 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:border-blue-700 outline-none"
          />
        </div>
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            className="h-11 px-4 text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:border-slate-400 rounded-lg cursor-pointer"
          >
            {t.lookupClear}
          </button>
        )}
      </div>

      {/* Bookings List */}
      {isLoading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Syncing your tickets from cloud...
        </div>
      ) : filteredBookings.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <Ticket className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h2 className="text-base font-bold text-slate-900">{t.noTicketsFound}</h2>
          <p className="text-sm text-slate-500 mt-1">
            Book a seat using +91 {passengerPhone} to see your ticket here in real time.
          </p>
        </div>
      ) : (
        <div className="space-y-5" data-testid="tickets-list">
          {filteredBookings.map((booking) => (
            <BoardingPassCard
              key={booking.pnr}
              t={t}
              booking={booking}
              onPassengerRequestCancel={onRequestCancel}
              onOrderFood={onOrderFood}
              onShare={(b) => setShareBooking(b)}
              onTrackBus={(b) => setTrackingBooking(b)}
              onUpdateLuggageTags={async (pnr: string, tags: LuggageTagItem[]) => {
                await updateBookingLuggageTags(pnr, tags);
              }}
            />
          ))}
        </div>
      )}

      {/* Passenger's Live Onboard Food Orders */}
      {foodOrders.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 no-print">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
              <UtensilsCrossed className="w-4 h-4 text-blue-700" />
              <span>Your Onboard Food Orders ({foodOrders.length})</span>
            </h2>
            <span className="text-xs text-slate-500">Live delivery updates</span>
          </div>

          <div className="space-y-3" data-testid="my-tickets-food-orders">
            {foodOrders.map((order) => (
              <div
                key={order.orderId}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <p className="text-xs font-mono font-bold text-slate-900">
                    {order.orderId} · Bus {order.busNumber} · Seat {order.seatNumber}
                  </p>
                  <p className="text-xs text-slate-700">
                    {order.items.map((i) => `${i.name} × ${i.qty}`).join(', ')}
                  </p>
                  <p className="text-xs font-mono font-bold text-slate-900">
                    Total: {formatCurrencyINR(order.totalAmount)}
                  </p>
                </div>

                {order.status === 'delivered' ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Delivered (Confirmed by Owner)</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold shrink-0">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Preparing · Delivering to Seat</span>
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {shareBooking && (
        <ShareTripModal
          booking={shareBooking}
          onClose={() => setShareBooking(null)}
        />
      )}

      {trackingBooking && (
        <LiveBusTrackingModal
          booking={trackingBooking}
          onClose={() => setTrackingBooking(null)}
        />
      )}
    </section>
  );
}
