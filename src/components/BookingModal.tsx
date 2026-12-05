import confetti from 'canvas-confetti';
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  Building2,
  Check,
  Copy,
  CreditCard,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  QrCode,
  Smartphone,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { INDIAN_BANKS } from '../data/fleetData';
import { TranslationKeys } from '../i18n/translations';
import { createBookingInFirestore } from '../lib/firebase';
import {
  BookingRecord,
  BusService,
  PassengerFormEntry,
  PaymentMethod,
  SeatDeck,
  SeatPreference,
} from '../types/booking';
import {
  buildUpiPaymentUri,
  calculateFare,
  formatCardExpiry,
  formatCardNumber,
  formatCurrencyINR,
  generatePnr,
  generateTransactionId,
  getAvailableSeatsByPreference,
  getBookedSeatsForTrip,
  matchesSeatPreference,
  MERCHANT_UPI_ID,
  pickBestSeatForPreference,
  toggleSeatSelection,
  validatePassengerForm,
  validatePaymentInput,
} from '../utils/bookingLogic';
import { scheduleServerDepartureReminder } from '../utils/departureReminder';
import {
  buildOwnerConfirmedSmsMessage,
  dispatchOperatorNewBookingAlert,
  dispatchTicketEmailNotification,
  EmailDispatchResult,
} from '../utils/notificationService';
import {
  isVoiceAnnouncementSupported,
  speakOwnerVerificationNotice,
  stopVoiceAnnouncement,
} from '../utils/voiceAnnouncement';
import { BoardingPassCard } from './BoardingPassCard';
import { QrCodeSvg } from './QrCodeSvg';

interface BookingModalProps {
  t: TranslationKeys;
  bus: BusService;
  journeyDate: string;
  extraBookedMap: Record<string, string[]>;
  loggedInPhone: string | null;
  liveBookings: BookingRecord[];
  onClose: () => void;
  onBookingCreated: (record: BookingRecord) => void;
  onGoToMyTickets: () => void;
}

type ModalStep = 'seats' | 'passengers' | 'payment' | 'confirmed';

function triggerBookingConfetti(): void {
  if (typeof window === 'undefined') return;
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion) return;

  const colors = ['#1D4ED8', '#059669', '#F59E0B', '#38BDF8', '#FFFFFF'];
  void confetti({
    particleCount: 80,
    spread: 72,
    origin: { y: 0.58 },
    colors,
    zIndex: 9999,
  });
  window.setTimeout(() => {
    void confetti({
      particleCount: 45,
      angle: 60,
      spread: 55,
      origin: { x: 0.12, y: 0.65 },
      colors,
      zIndex: 9999,
    });
    void confetti({
      particleCount: 45,
      angle: 120,
      spread: 55,
      origin: { x: 0.88, y: 0.65 },
      colors,
      zIndex: 9999,
    });
  }, 220);
}

export function BookingModal({
  t,
  bus,
  journeyDate,
  extraBookedMap,
  loggedInPhone,
  liveBookings,
  onClose,
  onBookingCreated,
  onGoToMyTickets,
}: BookingModalProps) {
  const [step, setStep] = useState<ModalStep>('seats');
  const [activeDeck, setActiveDeck] = useState<SeatDeck>('lower');
  const [seatPreference, setSeatPreference] = useState<SeatPreference>('any');
  const [selectedSeats, setSelectedSeats] = useState<string[]>([]);
  const [seatError, setSeatError] = useState<string | null>(null);
  const [boardingId, setBoardingId] = useState<string>(bus.boardingPoints[0]?.id ?? '');
  const [droppingId, setDroppingId] = useState<string>(bus.droppingPoints[0]?.id ?? '');

  // Passenger form state (pre-fills logged-in phone when available)
  const [contactPhone, setContactPhone] = useState(loggedInPhone ?? '');
  const [contactEmail, setContactEmail] = useState('');
  const [smsOptIn, setSmsOptIn] = useState<boolean>(true);
  const [emailReceipt, setEmailReceipt] = useState<EmailDispatchResult | null>(null);
  const [passengers, setPassengers] = useState<PassengerFormEntry[]>([]);
  const [passengerValidation, setPassengerValidation] = useState<ReturnType<
    typeof validatePassengerForm
  > | null>(null);

  // Payment state (UPI, Card, Net Banking, Cash)
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [upiMode, setUpiMode] = useState<'id' | 'qr'>('qr');
  const [upiId, setUpiId] = useState('');
  const [upiRef, setUpiRef] = useState('');
  const [upiCopied, setUpiCopied] = useState(false);
  const [cardNumber, setCardNumber] = useState('');
  const [cardHolder, setCardHolder] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [bankName, setBankName] = useState(INDIAN_BANKS[0]);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [holdSeconds, setHoldSeconds] = useState(600);
  const [createdBooking, setCreatedBooking] = useState<BookingRecord | null>(null);
  const [isVoicePlaying, setIsVoicePlaying] = useState(false);

  // Stop any voice announcement cleanly when the booking modal closes
  useEffect(() => {
    return () => {
      stopVoiceAnnouncement();
    };
  }, []);

  const bookedSeats = useMemo(
    () => getBookedSeatsForTrip(bus, journeyDate, extraBookedMap),
    [bus, journeyDate, extraBookedMap]
  );

  // Automatically deselect any seat that just got booked live by someone else
  useEffect(() => {
    if (step !== 'seats') return;
    setSelectedSeats((prev) => prev.filter((s) => !bookedSeats.includes(s)));
  }, [bookedSeats, step]);

  // Keep post-booking ticket card live-synced if Owner confirms it while modal is open
  const liveCreatedBooking = useMemo(() => {
    if (!createdBooking) return null;
    return liveBookings.find((b) => b.pnr === createdBooking.pnr) ?? createdBooking;
  }, [createdBooking, liveBookings]);

  const hasUpperDeck = useMemo(
    () => bus.seats.some((s) => s.deck === 'upper'),
    [bus.seats]
  );

  const fare = useMemo(
    () => calculateFare(bus.baseFare, selectedSeats, bus.seats),
    [bus.baseFare, selectedSeats, bus.seats]
  );

  const visibleSeats = useMemo(
    () => bus.seats.filter((s) => s.deck === activeDeck),
    [bus.seats, activeDeck]
  );

  const preferenceCounts = useMemo(() => {
    return {
      any: getAvailableSeatsByPreference(visibleSeats, bookedSeats, 'any').length,
      window: getAvailableSeatsByPreference(visibleSeats, bookedSeats, 'window').length,
      aisle: getAvailableSeatsByPreference(visibleSeats, bookedSeats, 'aisle').length,
    };
  }, [visibleSeats, bookedSeats]);

  const seatById = useMemo(
    () => new Map(bus.seats.map((s) => [s.id, s])),
    [bus.seats]
  );

  const maxRow = useMemo(
    () => visibleSeats.reduce((m, s) => Math.max(m, s.row), 0),
    [visibleSeats]
  );

  useEffect(() => {
    if (step !== 'payment' || isProcessing) return;
    const timer = window.setInterval(() => {
      setHoldSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [step, isProcessing]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isProcessing) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, isProcessing]);

  const handleSeatClick = (seatId: string) => {
    const result = toggleSeatSelection(selectedSeats, seatId, bookedSeats);
    setSelectedSeats(result.selected);
    setSeatError(result.error);
  };

  const handleQuickPickPreferredSeat = () => {
    const candidate = pickBestSeatForPreference(
      visibleSeats,
      bookedSeats,
      selectedSeats,
      seatPreference
    );
    if (!candidate) {
      setSeatError(
        seatPreference === 'window'
          ? 'No more available Window seats on this deck.'
          : seatPreference === 'aisle'
          ? 'No more available Aisle seats on this deck.'
          : 'No more available seats on this deck.'
      );
      return;
    }
    const result = toggleSeatSelection(selectedSeats, candidate.id, bookedSeats);
    setSelectedSeats(result.selected);
    setSeatError(result.error);
  };

  const handleProceedToPassengers = () => {
    if (selectedSeats.length === 0) {
      setSeatError(t.noSeatSelectedHint);
      return;
    }
    setSeatError(null);
    setPassengers((prev) => {
      const existing = new Map(prev.map((p) => [p.seatId, p]));
      return selectedSeats.map(
        (seatId) =>
          existing.get(seatId) ?? {
            seatId,
            name: '',
            age: '',
            gender: 'Male',
          }
      );
    });
    setPassengerValidation(null);
    setStep('passengers');
  };

  const handlePassengerFieldChange = (
    seatId: string,
    field: keyof Omit<PassengerFormEntry, 'seatId'>,
    value: string
  ) => {
    setPassengers((prev) =>
      prev.map((p) => (p.seatId === seatId ? { ...p, [field]: value } : p))
    );
  };

  const handleProceedToPayment = (e: React.FormEvent) => {
    e.preventDefault();
    const result = validatePassengerForm(contactPhone, contactEmail, passengers);
    setPassengerValidation(result);
    if (!result.valid) return;
    setPaymentError(null);
    setStep('payment');
  };

  const handleSubmitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validatePaymentInput(paymentMethod, {
      upiMode,
      upiId,
      upiRef,
      cardNumber,
      cardHolder,
      cardExpiry,
      cardCvv,
      bankName,
    });
    if (!validation.valid) {
      setPaymentError(validation.error ?? 'Check your payment details.');
      return;
    }

    setPaymentError(null);
    setIsProcessing(true);

    const now = Date.now();
    const boardingPoint =
      bus.boardingPoints.find((b) => b.id === boardingId) ?? bus.boardingPoints[0];
    const droppingPoint =
      bus.droppingPoints.find((d) => d.id === droppingId) ?? bus.droppingPoints[0];

    const record: BookingRecord = {
      pnr: generatePnr(now),
      transactionId: generateTransactionId(paymentMethod, now),
      status: 'pending_confirmation',
      bookedAt: new Date(now).toISOString(),
      busId: bus.id,
      busName: bus.name,
      serviceCode: bus.serviceCode,
      registrationNumber: bus.registrationNumber,
      categoryLabel: bus.categoryLabel,
      from: bus.from,
      to: bus.to,
      journeyDate,
      departureTime: boardingPoint.time,
      arrivalTime: droppingPoint.time,
      boardingPoint,
      droppingPoint,
      seats: [...selectedSeats],
      passengers: passengers.map((p) => ({
        seatId: p.seatId,
        name: p.name.trim(),
        age: Number(p.age),
        gender: p.gender,
      })),
      contactPhone: contactPhone.replace(/\D/g, ''),
      contactEmail: contactEmail.trim(),
      paymentMethod,
      paymentDetailLabel: validation.detailLabel,
      fare,
      smsOptIn,
    };

    try {
      await createBookingInFirestore(record);
      // Automatically send passenger ticket receipt email via Brevo + immediate operator alert + 2h departure reminder
      void dispatchOperatorNewBookingAlert(record);
      void scheduleServerDepartureReminder(record);
      const passengerEmailRes = await dispatchTicketEmailNotification(record, 'booked');
      setEmailReceipt(passengerEmailRes);
      setCreatedBooking(record);
      onBookingCreated(record);
      setStep('confirmed');
      triggerBookingConfetti();
      speakOwnerVerificationNotice(record.pnr, {
        onStart: () => setIsVoicePlaying(true),
        onEnd: () => setIsVoicePlaying(false),
        onError: () => setIsVoicePlaying(false),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save booking.';
      if (msg.startsWith('SEAT_CONFLICT:')) {
        setPaymentError(msg.replace('SEAT_CONFLICT:', '').trim());
      } else {
        setPaymentError('Could not complete booking right now. Please try again.');
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const minutesLeft = String(Math.floor(holdSeconds / 60)).padStart(2, '0');
  const secondsLeft = String(holdSeconds % 60).padStart(2, '0');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
    >
      <div className="bg-white w-full max-w-5xl rounded-xl border border-slate-200 shadow-2xl my-auto max-h-[94vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0 no-print">
          <div className="min-w-0">
            <h2
              id="booking-modal-title"
              className="text-lg sm:text-xl font-bold text-slate-900 truncate"
            >
              {bus.name}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 flex flex-wrap items-center gap-x-2">
              <span>
                {bus.from} → {bus.to}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{journeyDate}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {bus.departureTime} – {bus.arrivalTime}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isProcessing}
            aria-label="Close booking window"
            className="w-10 h-10 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step Indicator */}
        {step !== 'confirmed' && (
          <div className="px-5 sm:px-6 py-3 bg-slate-50 border-b border-slate-200 flex items-center gap-6 overflow-x-auto text-xs font-semibold shrink-0 no-print">
            <span
              className={`whitespace-nowrap shrink-0 ${
                step === 'seats' ? 'text-blue-700' : 'text-emerald-700'
              }`}
            >
              {t.stepSeats}
            </span>
            <span className="text-slate-300" aria-hidden="true">/</span>
            <span
              className={`whitespace-nowrap shrink-0 ${
                step === 'passengers'
                  ? 'text-blue-700'
                  : step === 'payment'
                  ? 'text-emerald-700'
                  : 'text-slate-400'
              }`}
            >
              {t.stepPassengers}
            </span>
            <span className="text-slate-300" aria-hidden="true">/</span>
            <span
              className={`whitespace-nowrap shrink-0 ${
                step === 'payment' ? 'text-blue-700' : 'text-slate-400'
              }`}
            >
              {t.stepPayment}
            </span>
          </div>
        )}

        {/* Scrollable Modal Body */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1">
          {/* STEP 1: INTERACTIVE SEAT MAP */}
          {step === 'seats' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-4 h-4 rounded border border-slate-300 bg-white inline-block" />
                      {t.legendAvailable}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-4 h-4 rounded bg-blue-700 text-white inline-flex items-center justify-center">
                        <Check className="w-3 h-3" />
                      </span>
                      {t.legendSelected}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-4 h-4 rounded bg-slate-200 border border-slate-300 text-slate-400 inline-flex items-center justify-center text-[9px] font-bold">
                        ×
                      </span>
                      {t.legendBooked}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-4 h-4 rounded border-2 border-rose-300 bg-rose-50 inline-block" />
                      {t.legendLadies}
                    </span>
                  </div>

                  {hasUpperDeck && (
                    <div
                      role="group"
                      aria-label="Deck selector"
                      className="inline-flex p-1 bg-slate-100 rounded-lg"
                    >
                      <button
                        type="button"
                        onClick={() => setActiveDeck('lower')}
                        aria-pressed={activeDeck === 'lower'}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                          activeDeck === 'lower'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {t.lowerDeck}
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveDeck('upper')}
                        aria-pressed={activeDeck === 'upper'}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                          activeDeck === 'upper'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {t.upperDeck}
                      </button>
                    </div>
                  )}
                </div>

                {/* Visual Seat Preference Selector (Any / Window / Aisle) */}
                <div
                  className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5"
                  data-testid="seat-preference-selector"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">
                      {t.seatPrefTitle}
                    </span>
                    {seatPreference !== 'any' && (
                      <button
                        type="button"
                        onClick={handleQuickPickPreferredSeat}
                        data-testid="quick-pick-preferred-seat"
                        className="text-xs font-semibold text-blue-700 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2.5 py-1 rounded-md transition-colors cursor-pointer"
                      >
                        +{' '}
                        {seatPreference === 'window'
                          ? t.seatPrefQuickPickWindow
                          : t.seatPrefQuickPickAisle}
                      </button>
                    )}
                  </div>

                  <div
                    role="radiogroup"
                    aria-label={t.seatPrefTitle}
                    className="grid grid-cols-3 gap-2"
                  >
                    {(
                      [
                        {
                          id: 'any' as const,
                          label: t.seatPrefAny,
                          sub: t.seatPrefAnySub,
                          count: preferenceCounts.any,
                        },
                        {
                          id: 'window' as const,
                          label: t.seatPrefWindow,
                          sub: t.seatPrefWindowSub,
                          count: preferenceCounts.window,
                        },
                        {
                          id: 'aisle' as const,
                          label: t.seatPrefAisle,
                          sub: t.seatPrefAisleSub,
                          count: preferenceCounts.aisle,
                        },
                      ] as const
                    ).map((opt) => {
                      const active = seatPreference === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          data-testid={`seat-pref-${opt.id}`}
                          onClick={() => setSeatPreference(opt.id)}
                          className={`flex flex-col items-center text-center gap-1.5 sm:flex-row sm:items-center sm:text-left sm:gap-2.5 px-2 py-2.5 sm:p-2.5 rounded-lg border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-700 ${
                            active
                              ? 'bg-blue-50/90 border-blue-600 text-blue-950 ring-1 ring-blue-600'
                              : 'bg-slate-50/70 border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-white'
                          }`}
                        >
                          {/* Architectural Schematic Icon: Window / Aisle / Both */}
                          <span
                            aria-hidden="true"
                            className={`w-9 h-9 rounded-md border flex items-center justify-center shrink-0 ${
                              active
                                ? 'bg-white border-blue-300'
                                : 'bg-white border-slate-200'
                            }`}
                          >
                            {opt.id === 'window' ? (
                              <svg viewBox="0 0 28 24" className="w-6 h-5">
                                <rect
                                  x="1"
                                  y="2"
                                  width="3"
                                  height="20"
                                  rx="1.5"
                                  fill="#38BDF8"
                                />
                                <rect
                                  x="7"
                                  y="4"
                                  width="8"
                                  height="16"
                                  rx="2"
                                  fill={active ? '#1D4ED8' : '#334155'}
                                />
                                <rect
                                  x="18"
                                  y="4"
                                  width="8"
                                  height="16"
                                  rx="2"
                                  fill="#E2E8F0"
                                />
                              </svg>
                            ) : opt.id === 'aisle' ? (
                              <svg viewBox="0 0 28 24" className="w-6 h-5">
                                <rect
                                  x="2"
                                  y="4"
                                  width="8"
                                  height="16"
                                  rx="2"
                                  fill="#E2E8F0"
                                />
                                <rect
                                  x="13"
                                  y="4"
                                  width="8"
                                  height="16"
                                  rx="2"
                                  fill={active ? '#1D4ED8' : '#334155'}
                                />
                                <line
                                  x1="25"
                                  y1="3"
                                  x2="25"
                                  y2="21"
                                  stroke="#94A3B8"
                                  strokeWidth="2"
                                  strokeDasharray="3 2"
                                />
                              </svg>
                            ) : (
                              <svg viewBox="0 0 28 24" className="w-6 h-5">
                                <rect
                                  x="3"
                                  y="4"
                                  width="9"
                                  height="16"
                                  rx="2"
                                  fill={active ? '#1D4ED8' : '#64748B'}
                                />
                                <rect
                                  x="16"
                                  y="4"
                                  width="9"
                                  height="16"
                                  rx="2"
                                  fill={active ? '#2563EB' : '#94A3B8'}
                                />
                              </svg>
                            )}
                          </span>
                          <span className="min-w-0 w-full sm:w-auto">
                            <span className="block text-xs font-bold leading-tight">
                              {opt.label}
                            </span>
                            <span className="block text-[10px] text-slate-500 font-mono tabular-nums whitespace-nowrap mt-0.5">
                              {opt.count} left
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Bus Cabin Outline */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 sm:p-5">
                  <div className="flex items-center justify-between pb-3 mb-4 border-b border-dashed border-slate-300 text-xs font-medium text-slate-500">
                    <span>{t.entryDoor}</span>
                    <span className="font-semibold text-slate-700">{t.driverFront}</span>
                  </div>

                  <div
                    className="space-y-2.5 max-w-sm mx-auto"
                    data-testid="bus-seat-grid"
                  >
                    {Array.from({ length: maxRow + 1 }).map((_, rowIndex) => {
                      const rowSeats = visibleSeats.filter((s) => s.row === rowIndex);
                      return (
                        <div
                          key={rowIndex}
                          className="grid grid-cols-5 gap-2 items-center"
                        >
                          {[0, 1, 2, 3, 4].map((colIndex) => {
                            if (colIndex === 2) {
                              return (
                                <div
                                  key={`aisle-${rowIndex}-${colIndex}`}
                                  aria-hidden="true"
                                  className="h-10 flex items-center justify-center text-[10px] text-slate-400 font-mono"
                                >
                                  {rowIndex === 0 ? t.aisleLabel : ''}
                                </div>
                              );
                            }

                            const seat = rowSeats.find((s) => s.col === colIndex);
                            if (!seat) {
                              return <div key={`empty-${rowIndex}-${colIndex}`} />;
                            }

                            const isBooked = bookedSeats.includes(seat.id);
                            const isSelected = selectedSeats.includes(seat.id);
                            const matchesPref = matchesSeatPreference(seat, seatPreference);
                            const isHighlightedPref =
                              seatPreference !== 'any' && matchesPref && !isBooked && !isSelected;
                            const isDimmedPref =
                              seatPreference !== 'any' && !matchesPref && !isBooked && !isSelected;
                            const seatFare = bus.baseFare + (seat.priceDelta ?? 0);
                            const statusWord = isBooked
                              ? 'Booked'
                              : isSelected
                              ? 'Selected'
                              : 'Available';

                            return (
                              <button
                                key={seat.id}
                                type="button"
                                disabled={isBooked}
                                aria-pressed={isSelected}
                                aria-label={`Seat ${seat.label}, ${
                                  seat.isWindow ? 'Window' : 'Aisle'
                                }, ${statusWord}, ${formatCurrencyINR(seatFare)}`}
                                onClick={() => handleSeatClick(seat.id)}
                                className={`relative w-full ${
                                  seat.kind === 'sleeper' ? 'h-16' : 'h-11'
                                } rounded-lg font-mono tabular-nums text-xs font-bold flex flex-col items-center justify-center transition-all focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-700 ${
                                  isBooked
                                    ? 'bg-slate-200 border border-slate-300 text-slate-400 cursor-not-allowed'
                                    : isSelected
                                    ? 'bg-blue-700 hover:bg-blue-800 border border-blue-800 text-white cursor-pointer'
                                    : isHighlightedPref
                                    ? seat.isLadiesReserved
                                      ? 'bg-rose-50 border-2 border-rose-400 ring-2 ring-blue-500/40 text-rose-900 hover:border-blue-600 cursor-pointer'
                                      : 'bg-sky-50 border-2 border-blue-500 text-blue-950 hover:bg-blue-50 cursor-pointer'
                                    : seat.isLadiesReserved
                                    ? `bg-rose-50 border-2 border-rose-300 text-rose-900 hover:border-blue-600 cursor-pointer ${
                                        isDimmedPref ? 'opacity-45' : ''
                                      }`
                                    : `bg-white border border-slate-300 text-slate-800 hover:border-blue-600 hover:text-blue-700 cursor-pointer ${
                                        isDimmedPref ? 'opacity-45' : ''
                                      }`
                                }`}
                              >
                                <span>{seat.label}</span>
                                {isBooked ? (
                                  <span className="text-[10px] font-normal">×</span>
                                ) : isSelected ? (
                                  <Check className="w-3 h-3 mt-0.5" />
                                ) : (
                                  <span className="text-[10px] font-normal opacity-70">
                                    ₹{seatFare}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {seatError && (
                  <p
                    role="alert"
                    className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 flex items-center gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{seatError}</span>
                  </p>
                )}
              </div>

              {/* Right Contiguous Booking Summary */}
              <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-5">
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="boarding-point-select"
                      className="block text-xs font-semibold text-slate-600 mb-1.5"
                    >
                      {t.boardingPoint}
                    </label>
                    <select
                      id="boarding-point-select"
                      value={boardingId}
                      onChange={(e) => setBoardingId(e.target.value)}
                      className="w-full h-11 px-3 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:border-blue-700 outline-none"
                    >
                      {bus.boardingPoints.map((bp) => (
                        <option key={bp.id} value={bp.id}>
                          {bp.time} · {bp.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="dropping-point-select"
                      className="block text-xs font-semibold text-slate-600 mb-1.5"
                    >
                      {t.droppingPoint}
                    </label>
                    <select
                      id="dropping-point-select"
                      value={droppingId}
                      onChange={(e) => setDroppingId(e.target.value)}
                      className="w-full h-11 px-3 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:border-blue-700 outline-none"
                    >
                      {bus.droppingPoints.map((dp) => (
                        <option key={dp.id} value={dp.id}>
                          {dp.time} · {dp.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-200 space-y-2.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-600">{t.selectedSeatsLabel}</span>
                    <span
                      className="font-mono tabular-nums font-bold text-slate-900 text-right"
                      data-testid="selected-seats-summary"
                    >
                      {selectedSeats.length > 0
                        ? selectedSeats
                            .map((id) => {
                              const def = seatById.get(id);
                              return def ? `${id} (${def.isWindow ? 'W' : 'A'})` : id;
                            })
                            .join(', ')
                        : '—'}
                    </span>
                  </div>

                  {selectedSeats.length === 0 ? (
                    <p className="text-xs text-slate-500 pt-1">{t.noSeatSelectedHint}</p>
                  ) : (
                    <>
                      <div className="flex items-center justify-between text-slate-600">
                        <span>
                          {t.baseFare} ({fare.seatCount})
                        </span>
                        <span className="font-mono tabular-nums">
                          {formatCurrencyINR(fare.baseFare)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-slate-600">
                        <span>{t.gstLabel}</span>
                        <span className="font-mono tabular-nums">
                          {formatCurrencyINR(fare.gstAmount)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-emerald-700">
                        <span>{t.convenienceFee}</span>
                        <span className="font-mono tabular-nums font-semibold">
                          {t.freeLabel}
                        </span>
                      </div>
                      <div className="pt-3 mt-2 border-t border-slate-200 flex items-center justify-between text-base font-extrabold text-slate-900">
                        <span>{t.totalPayable}</span>
                        <span
                          className="font-mono tabular-nums"
                          data-testid="fare-total-amount"
                        >
                          {formatCurrencyINR(fare.totalPayable)}
                        </span>
                      </div>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleProceedToPassengers}
                  className="w-full h-12 px-5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  {t.continuePassengers}
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: PASSENGER DETAILS */}
          {step === 'passengers' && (
            <form onSubmit={handleProceedToPayment} noValidate className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-8 space-y-6">
                  <div className="space-y-4">
                    <h3 className="text-base font-bold text-slate-900">
                      {t.contactDetailsTitle}
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="contact-phone"
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          {t.mobileLabel}
                        </label>
                        <input
                          id="contact-phone"
                          type="tel"
                          inputMode="numeric"
                          maxLength={10}
                          placeholder="9830123456"
                          value={contactPhone}
                          onChange={(e) =>
                            setContactPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                          }
                          className="w-full h-11 px-3.5 bg-white border border-slate-300 rounded-lg text-sm font-mono tabular-nums text-slate-900 focus:border-blue-700 outline-none"
                        />
                        {passengerValidation?.contactPhoneError && (
                          <p role="alert" className="text-xs text-red-700 mt-1">
                            {passengerValidation.contactPhoneError}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="contact-email"
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          {t.emailLabel}
                        </label>
                        <input
                          id="contact-email"
                          type="email"
                          placeholder="passenger@example.com"
                          value={contactEmail}
                          onChange={(e) => setContactEmail(e.target.value)}
                          className="w-full h-11 px-3.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:border-blue-700 outline-none"
                        />
                        {passengerValidation?.contactEmailError && (
                          <p role="alert" className="text-xs text-red-700 mt-1">
                            {passengerValidation.contactEmailError}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* SMS Ticket Confirmation Opt-In */}
                    <label
                      htmlFor="sms-opt-in-checkbox"
                      className="flex items-start gap-3 p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 cursor-pointer hover:bg-blue-50 transition-colors"
                    >
                      <input
                        id="sms-opt-in-checkbox"
                        type="checkbox"
                        checked={smsOptIn}
                        onChange={(e) => setSmsOptIn(e.target.checked)}
                        className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer shrink-0"
                      />
                      <div className="min-w-0">
                        <span className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-slate-900">
                          <MessageSquare className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                          <span>{t.smsOptInLabel}</span>
                        </span>
                        <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                          {t.smsOptInHint}
                          {contactPhone.length === 10 && (
                            <span className="font-mono tabular-nums font-semibold text-slate-800 ml-1">
                              (+91 {contactPhone})
                            </span>
                          )}
                        </p>
                      </div>
                    </label>
                  </div>

                  {/* Per-Seat Passenger Fields */}
                  <div className="space-y-4 pt-4 border-t border-slate-200">
                    <h3 className="text-base font-bold text-slate-900">
                      {t.passengerDetailsTitle}
                    </h3>
                    <div className="space-y-4">
                      {passengers.map((p, idx) => {
                        const rowErr = passengerValidation?.passengerErrors[p.seatId];
                        return (
                          <div
                            key={p.seatId}
                            className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3"
                          >
                            <p className="text-xs font-bold text-slate-700 font-mono tabular-nums">
                              Passenger {idx + 1} · Seat {p.seatId}
                              {seatById.get(p.seatId)
                                ? ` · ${seatById.get(p.seatId)?.isWindow ? 'Window' : 'Aisle'}`
                                : ''}
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                              <div className="sm:col-span-6">
                                <label
                                  htmlFor={`passenger-name-${p.seatId}`}
                                  className="block text-xs font-medium text-slate-600 mb-1"
                                >
                                  {t.fullNameLabel}
                                </label>
                                <input
                                  id={`passenger-name-${p.seatId}`}
                                  type="text"
                                  placeholder="Full name as on ID"
                                  value={p.name}
                                  onChange={(e) =>
                                    handlePassengerFieldChange(p.seatId, 'name', e.target.value)
                                  }
                                  className="w-full h-11 px-3 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:border-blue-700 outline-none"
                                />
                                {rowErr?.name && (
                                  <p role="alert" className="text-xs text-red-700 mt-1">
                                    {rowErr.name}
                                  </p>
                                )}
                              </div>

                              <div className="sm:col-span-3">
                                <label
                                  htmlFor={`passenger-age-${p.seatId}`}
                                  className="block text-xs font-medium text-slate-600 mb-1"
                                >
                                  {t.ageLabel}
                                </label>
                                <input
                                  id={`passenger-age-${p.seatId}`}
                                  type="number"
                                  min={1}
                                  max={110}
                                  placeholder="28"
                                  value={p.age}
                                  onChange={(e) =>
                                    handlePassengerFieldChange(p.seatId, 'age', e.target.value)
                                  }
                                  className="w-full h-11 px-3 bg-white border border-slate-300 rounded-lg text-sm font-mono tabular-nums text-slate-900 focus:border-blue-700 outline-none"
                                />
                                {rowErr?.age && (
                                  <p role="alert" className="text-xs text-red-700 mt-1">
                                    {rowErr.age}
                                  </p>
                                )}
                              </div>

                              <div className="sm:col-span-3">
                                <label
                                  htmlFor={`passenger-gender-${p.seatId}`}
                                  className="block text-xs font-medium text-slate-600 mb-1"
                                >
                                  {t.genderLabel}
                                </label>
                                <select
                                  id={`passenger-gender-${p.seatId}`}
                                  value={p.gender}
                                  onChange={(e) =>
                                    handlePassengerFieldChange(p.seatId, 'gender', e.target.value)
                                  }
                                  className="w-full h-11 px-3 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:border-blue-700 outline-none"
                                >
                                  <option value="Male">{t.male}</option>
                                  <option value="Female">{t.female}</option>
                                  <option value="Other">{t.other}</option>
                                </select>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Sticky Fare Summary Column */}
                <div className="lg:col-span-4 bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4">
                  <h4 className="text-sm font-bold text-slate-900">{t.tripSummary}</h4>
                  <div className="space-y-2 text-xs text-slate-600">
                    <p className="font-semibold text-slate-900">
                      {bus.from} → {bus.to}
                    </p>
                    <p className="font-mono tabular-nums">
                      {journeyDate} · {bus.departureTime}
                    </p>
                    <p className="font-mono tabular-nums">
                      Seats: <strong className="text-slate-900">{selectedSeats.join(', ')}</strong>
                    </p>
                  </div>
                  <div className="pt-3 border-t border-slate-200 space-y-2 text-sm">
                    <div className="flex justify-between text-slate-600">
                      <span>{t.baseFare}</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrencyINR(fare.baseFare)}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>{t.gstLabel}</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrencyINR(fare.gstAmount)}
                      </span>
                    </div>
                    <div className="flex justify-between font-extrabold text-slate-900 pt-2 border-t border-slate-200">
                      <span>{t.totalPayable}</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrencyINR(fare.totalPayable)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full h-12 px-5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
                  >
                    {t.continuePayment}
                  </button>

                  <button
                    type="button"
                    onClick={() => setStep('seats')}
                    className="w-full py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>{t.backToSeats}</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* STEP 3: ONLINE OR CASH PAYMENT */}
          {step === 'payment' && (
            <form
              onSubmit={handleSubmitBooking}
              noValidate
              className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
            >
              <div className="lg:col-span-7 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-slate-900">{t.paymentTitle}</h3>
                  <span className="text-xs font-mono tabular-nums text-slate-600">
                    Seats held for {minutesLeft}:{secondsLeft}
                  </span>
                </div>

                {/* 4-Option Payment Method Segmented Tabs: UPI | Card | Net Banking | Cash */}
                <div
                  role="tablist"
                  aria-label="Payment method"
                  className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-slate-100 rounded-lg"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={paymentMethod === 'upi'}
                    onClick={() => {
                      setPaymentMethod('upi');
                      setPaymentError(null);
                    }}
                    className={`py-2.5 px-2.5 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      paymentMethod === 'upi'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.payUpi}</span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={paymentMethod === 'card'}
                    onClick={() => {
                      setPaymentMethod('card');
                      setPaymentError(null);
                    }}
                    className={`py-2.5 px-2.5 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      paymentMethod === 'card'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <CreditCard className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.payCard}</span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={paymentMethod === 'netbanking'}
                    onClick={() => {
                      setPaymentMethod('netbanking');
                      setPaymentError(null);
                    }}
                    className={`py-2.5 px-2.5 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      paymentMethod === 'netbanking'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Building2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.payNetbanking}</span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={paymentMethod === 'cash'}
                    onClick={() => {
                      setPaymentMethod('cash');
                      setPaymentError(null);
                    }}
                    className={`py-2.5 px-2.5 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      paymentMethod === 'cash'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Banknote className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.payCash}</span>
                  </button>
                </div>

                {/* UPI Payment Form */}
                {paymentMethod === 'upi' && (
                  <div className="p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setUpiMode('qr')}
                        aria-pressed={upiMode === 'qr'}
                        data-testid="booking-upi-qr-tab"
                        className={`px-3.5 py-2 text-xs font-semibold rounded-lg border inline-flex items-center gap-1.5 cursor-pointer ${
                          upiMode === 'qr'
                            ? 'bg-blue-700 border-blue-700 text-white'
                            : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400'
                        }`}
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>{t.upiQrTab}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setUpiMode('id')}
                        aria-pressed={upiMode === 'id'}
                        data-testid="booking-upi-id-tab"
                        className={`px-3.5 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                          upiMode === 'id'
                            ? 'bg-blue-700 border-blue-700 text-white'
                            : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400'
                        }`}
                      >
                        {t.upiIdTab}
                      </button>
                    </div>

                    {upiMode === 'qr' ? (
                      <div
                        className="bg-white border border-slate-200 rounded-xl p-4 space-y-4"
                        data-testid="booking-upi-qr-panel"
                      >
                        <div className="flex flex-col sm:flex-row items-center gap-5">
                          <QrCodeSvg
                            value={buildUpiPaymentUri({
                              amount: fare.totalPayable,
                              note: `Sagarika Ticket ${bus.serviceCode} ${selectedSeats.join(',')}`,
                            })}
                            size={152}
                            label={`Auto-generated UPI QR code to pay ${formatCurrencyINR(fare.totalPayable)} to ${MERCHANT_UPI_ID}`}
                          />
                          <div className="space-y-2 text-center sm:text-left min-w-0 flex-1">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                              Auto-Generated UPI Payment QR
                            </p>
                            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                              <span
                                data-testid="booking-merchant-upi-id"
                                className="font-mono text-sm font-extrabold text-slate-900 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-md select-all"
                              >
                                {MERCHANT_UPI_ID}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  void navigator.clipboard?.writeText(MERCHANT_UPI_ID);
                                  setUpiCopied(true);
                                  window.setTimeout(() => setUpiCopied(false), 1800);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md cursor-pointer"
                              >
                                <Copy className="w-3 h-3" />
                                <span>{upiCopied ? 'Copied!' : 'Copy UPI ID'}</span>
                              </button>
                            </div>
                            <p className="text-xs text-slate-600 leading-relaxed">
                              {t.upiQrHint}
                            </p>
                            <p className="text-sm font-mono tabular-nums font-extrabold text-blue-700">
                              Pay Exact Amount: {formatCurrencyINR(fare.totalPayable)}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Scan with Google Pay · PhonePe · Paytm · Navi · BHIM
                            </p>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-slate-100">
                          <label
                            htmlFor="booking-upi-ref-input"
                            className="block text-xs font-semibold text-slate-700 mb-1"
                          >
                            UPI Transaction / UTR Reference (optional)
                          </label>
                          <input
                            id="booking-upi-ref-input"
                            type="text"
                            maxLength={24}
                            placeholder="e.g. 432610987654"
                            value={upiRef}
                            onChange={(e) => setUpiRef(e.target.value)}
                            className="w-full h-10 px-3 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono text-slate-900 focus:bg-white focus:border-blue-700 outline-none"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div>
                          <label
                            htmlFor="upi-id-input"
                            className="block text-xs font-semibold text-slate-700 mb-1.5"
                          >
                            {t.upiIdLabel}
                          </label>
                          <input
                            id="upi-id-input"
                            type="text"
                            placeholder="yourname@okicici"
                            value={upiId}
                            onChange={(e) => setUpiId(e.target.value)}
                            className="w-full h-11 px-3.5 bg-white border border-slate-300 rounded-lg text-sm font-mono text-slate-900 focus:border-blue-700 outline-none"
                          />
                        </div>
                        <p className="text-xs text-slate-500">
                          Payment settles to official Sagarika Express UPI:{' '}
                          <strong className="font-mono text-slate-700">{MERCHANT_UPI_ID}</strong>
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* Card Payment Form */}
                {paymentMethod === 'card' && (
                  <div className="p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
                    <div>
                      <label
                        htmlFor="card-number-input"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        {t.cardNumberLabel}
                      </label>
                      <input
                        id="card-number-input"
                        type="text"
                        inputMode="numeric"
                        placeholder="4532 8910 2341 5678"
                        value={cardNumber}
                        onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
                        className="w-full h-11 px-3.5 bg-white border border-slate-300 rounded-lg text-sm font-mono tabular-nums text-slate-900 focus:border-blue-700 outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="card-holder-input"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        {t.cardHolderLabel}
                      </label>
                      <input
                        id="card-holder-input"
                        type="text"
                        placeholder="Name printed on card"
                        value={cardHolder}
                        onChange={(e) => setCardHolder(e.target.value)}
                        className="w-full h-11 px-3.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:border-blue-700 outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="card-expiry-input"
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          {t.cardExpiryLabel}
                        </label>
                        <input
                          id="card-expiry-input"
                          type="text"
                          inputMode="numeric"
                          placeholder="08/29"
                          value={cardExpiry}
                          onChange={(e) => setCardExpiry(formatCardExpiry(e.target.value))}
                          className="w-full h-11 px-3.5 bg-white border border-slate-300 rounded-lg text-sm font-mono tabular-nums text-slate-900 focus:border-blue-700 outline-none"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="card-cvv-input"
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          {t.cardCvvLabel}
                        </label>
                        <input
                          id="card-cvv-input"
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          placeholder="123"
                          value={cardCvv}
                          onChange={(e) =>
                            setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4))
                          }
                          className="w-full h-11 px-3.5 bg-white border border-slate-300 rounded-lg text-sm font-mono tabular-nums text-slate-900 focus:border-blue-700 outline-none"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Net Banking Form */}
                {paymentMethod === 'netbanking' && (
                  <div className="p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                    <label
                      htmlFor="netbanking-select"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      {t.selectBankLabel}
                    </label>
                    <select
                      id="netbanking-select"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      className="w-full h-11 px-3.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:border-blue-700 outline-none"
                    >
                      {INDIAN_BANKS.map((bank) => (
                        <option key={bank} value={bank}>
                          {bank}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Cash Payment Option */}
                {paymentMethod === 'cash' && (
                  <div className="p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                    <div className="flex items-center gap-2 text-slate-900">
                      <Banknote className="w-5 h-5 text-emerald-700 shrink-0" />
                      <h4 className="text-sm font-bold">{t.cashTitle}</h4>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{t.cashHint}</p>
                    <p className="text-sm font-mono tabular-nums font-bold text-slate-900 pt-1">
                      Cash payable at counter: {formatCurrencyINR(fare.totalPayable)}
                    </p>
                  </div>
                )}

                {paymentError && (
                  <p
                    role="alert"
                    className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 flex items-center gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{paymentError}</span>
                  </p>
                )}
              </div>

              {/* Payment Summary & Confirm CTA */}
              <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4">
                <h4 className="text-sm font-bold text-slate-900">{t.orderSummary}</h4>
                <div className="space-y-1.5 text-xs text-slate-600">
                  <p className="font-semibold text-slate-900">{bus.name}</p>
                  <p>
                    {bus.from} → {bus.to} · {journeyDate}
                  </p>
                  <p className="font-mono tabular-nums">
                    Seats: <strong className="text-slate-900">{selectedSeats.join(', ')}</strong>
                  </p>
                  <p>
                    Passengers: {passengers.map((p) => p.name).join(', ')}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-200 space-y-2 text-sm">
                  <div className="flex justify-between text-slate-600">
                    <span>{t.baseFare}</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrencyINR(fare.baseFare)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>{t.gstLabel}</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrencyINR(fare.gstAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between font-extrabold text-base text-slate-900 pt-2 border-t border-slate-200">
                    <span>{t.totalPayable}</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrencyINR(fare.totalPayable)}
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isProcessing}
                  className="w-full h-12 px-5 bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white text-sm font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isProcessing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{t.processingPayment}</span>
                    </>
                  ) : paymentMethod === 'cash' ? (
                    <>
                      <Banknote className="w-4 h-4" />
                      <span>
                        {t.confirmCashBtn} ({formatCurrencyINR(fare.totalPayable)})
                      </span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-4 h-4" />
                      <span>
                        {t.payNowPrefix} {formatCurrencyINR(fare.totalPayable)}
                      </span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => setStep('passengers')}
                  className="w-full py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{t.backToPassengers}</span>
                </button>
              </div>
            </form>
          )}

          {/* STEP 4: BOOKING SUBMITTED (PENDING OWNER CONFIRMATION + CONFETTI + VOICE ALERT) */}
          {step === 'confirmed' && liveCreatedBooking && (
            <div className="space-y-4">
              {/* Automatic Voice Alert Banner */}
              <div
                role="status"
                data-testid="voice-announcement-banner"
                className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-3 no-print"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Volume2
                    className={`w-5 h-5 text-amber-700 shrink-0 ${
                      isVoicePlaying ? 'animate-pulse' : ''
                    }`}
                  />
                  <div className="text-xs min-w-0">
                    <p className="font-bold text-amber-950">
                      Voice Notice: Your ticket is sent for owner verification
                    </p>
                    <p className="text-amber-900 mt-0.5">
                      Automated 2-hour pre-departure email reminder has also been scheduled for{' '}
                      <span className="font-mono font-semibold">
                        {liveCreatedBooking.journeyDate} · {liveCreatedBooking.departureTime}
                      </span>
                      .
                    </p>
                  </div>
                </div>

                {isVoiceAnnouncementSupported() && (
                  <button
                    type="button"
                    data-testid="replay-voice-notice-btn"
                    onClick={() => {
                      if (isVoicePlaying) {
                        stopVoiceAnnouncement();
                        setIsVoicePlaying(false);
                      } else {
                        speakOwnerVerificationNotice(liveCreatedBooking.pnr, {
                          onStart: () => setIsVoicePlaying(true),
                          onEnd: () => setIsVoicePlaying(false),
                          onError: () => setIsVoicePlaying(false),
                        });
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-950 bg-white hover:bg-amber-100 border border-amber-300 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {isVoicePlaying ? (
                      <>
                        <VolumeX className="w-3.5 h-3.5" />
                        <span>Stop Voice</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>Replay Voice</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {emailReceipt && (
                <div
                  role="status"
                  data-testid="email-receipt-banner"
                  className="p-4 rounded-xl bg-blue-50 border border-blue-200 flex items-start gap-3"
                >
                  <Mail className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
                  <div className="min-w-0 space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-bold text-blue-950">
                        {emailReceipt.deliveryMode === 'smtp'
                          ? 'Ticket Receipt Emailed via Brevo'
                          : 'Ticket Receipt Queued'}
                      </span>
                      <span className="font-mono text-blue-800">{emailReceipt.recipient}</span>
                      <span aria-hidden="true" className="text-blue-400">·</span>
                      <span className="font-mono tabular-nums text-blue-700">
                        ID: {emailReceipt.messageId}
                      </span>
                    </div>
                    <p className="text-blue-900 leading-relaxed">
                      Booking receipt with passenger name, route, seat number, fare, and Booking ID ({liveCreatedBooking.pnr}) has been sent to your email.
                    </p>
                  </div>
                </div>
              )}

              {liveCreatedBooking.smsOptIn && (
                <div
                  role="status"
                  data-testid="sms-dispatch-receipt"
                  className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-3"
                >
                  <MessageSquare className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                  <div className="min-w-0 space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-bold text-emerald-950">Fast2SMS Confirmation Enabled</span>
                      <span className="font-mono tabular-nums text-emerald-800">
                        +91 {liveCreatedBooking.contactPhone}
                      </span>
                    </div>
                    <p className="text-emerald-900 leading-relaxed">
                      Once the owner confirms, you will receive an SMS:{' '}
                      <span className="font-semibold">
                        &ldquo;{buildOwnerConfirmedSmsMessage(liveCreatedBooking.passengers[0]?.name)}&rdquo;
                      </span>
                    </p>
                  </div>
                </div>
              )}

              <BoardingPassCard
                t={t}
                booking={liveCreatedBooking}
                showPostBookingActions
                onBookAnother={onClose}
                onViewMyTickets={() => {
                  onClose();
                  onGoToMyTickets();
                }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
