import {
  AlertCircle,
  Banknote,
  Bus,
  CheckCircle2,
  Clock,
  Copy,
  Mail,
  Minus,
  Phone,
  Plus,
  QrCode,
  ShoppingBag,
  Sparkles,
  UtensilsCrossed,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { BUS_FLEET, getDefaultJourneyDate } from '../data/fleetData';
import { ONBOARD_FOOD_MENU } from '../data/foodMenuData';
import { TranslationKeys } from '../i18n/translations';
import {
  createFoodOrderInFirestore,
  subscribeFoodOrdersByPhone,
} from '../lib/firebase';
import {
  BookingRecord,
  FoodOrderItem,
  FoodOrderRecord,
  FoodPaymentMethod,
  Language,
} from '../types/booking';
import {
  buildUpiPaymentUri,
  formatCurrencyINR,
  isValidIndianPhone,
  MERCHANT_UPI_ID,
} from '../utils/bookingLogic';
import {
  dispatchFoodOrderEmailNotification,
  FoodOrderEmailDispatchResponse,
} from '../utils/notificationService';
import {
  calculateFoodOrderTotal,
  generateFoodOrderId,
  validateFoodOrderInput,
} from '../utils/qrRideLogic';
import { QrCodeSvg } from './QrCodeSvg';

interface OnboardFoodOrderViewProps {
  t: TranslationKeys;
  language: Language;
  passengerPhone: string | null;
  myBookings: BookingRecord[];
  prefillBooking?: BookingRecord | null;
  onPassengerLogin: (phone: string) => void;
}

type MenuCategory = 'all' | 'snacks' | 'meals' | 'beverages';

export function OnboardFoodOrderView({
  t,
  language,
  passengerPhone,
  myBookings,
  prefillBooking,
  onPassengerLogin,
}: OnboardFoodOrderViewProps) {
  const activeBookings = useMemo(
    () =>
      myBookings.filter(
        (b) => b.status === 'confirmed' || b.status === 'pending_confirmation'
      ),
    [myBookings]
  );

  const initialTicket = prefillBooking ?? activeBookings[0] ?? null;

  const [phone, setPhone] = useState(
    initialTicket?.contactPhone ?? passengerPhone ?? ''
  );
  const [seatNumber, setSeatNumber] = useState(
    initialTicket?.seats.join(', ') ?? ''
  );
  const [busNumber, setBusNumber] = useState(
    initialTicket?.registrationNumber ?? ''
  );
  const [passengerName, setPassengerName] = useState(
    initialTicket?.passengers[0]?.name ?? ''
  );
  const [passengerEmail, setPassengerEmail] = useState(
    initialTicket?.contactEmail ?? ''
  );
  const [matchedPnr, setMatchedPnr] = useState(initialTicket?.pnr ?? '');
  const [matchedBusName, setMatchedBusName] = useState(
    initialTicket?.busName ?? ''
  );
  const [matchedDate, setMatchedDate] = useState(
    initialTicket?.journeyDate ?? getDefaultJourneyDate()
  );
  const [notes, setNotes] = useState('');

  const [category, setCategory] = useState<MenuCategory>('all');
  const [cartQty, setCartQty] = useState<Record<string, number>>({});
  const [paymentMethod, setPaymentMethod] = useState<FoodPaymentMethod>('upi');
  const [upiPaidConfirmed, setUpiPaidConfirmed] = useState(false);
  const [upiRef, setUpiRef] = useState('');
  const [upiCopied, setUpiCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [orderSuccess, setOrderSuccess] = useState<FoodOrderRecord | null>(null);
  const [emailStatus, setEmailStatus] = useState<FoodOrderEmailDispatchResponse | null>(null);

  const [myFoodOrders, setMyFoodOrders] = useState<FoodOrderRecord[]>([]);

  // Apply prefill booking whenever user clicks "Order Food to Seat" from a ticket card
  useEffect(() => {
    if (!prefillBooking) return;
    setPhone(prefillBooking.contactPhone);
    setSeatNumber(prefillBooking.seats.join(', '));
    setBusNumber(prefillBooking.registrationNumber);
    setPassengerName(prefillBooking.passengers[0]?.name ?? '');
    setPassengerEmail(prefillBooking.contactEmail ?? '');
    setMatchedPnr(prefillBooking.pnr);
    setMatchedBusName(prefillBooking.busName);
    setMatchedDate(prefillBooking.journeyDate);
  }, [prefillBooking]);

  // Live subscription to passenger's own food orders whenever phone is a valid 10-digit Indian number
  const cleanPhone = phone.replace(/\D/g, '');
  useEffect(() => {
    if (!isValidIndianPhone(cleanPhone)) {
      setMyFoodOrders([]);
      return;
    }
    const unsub = subscribeFoodOrdersByPhone(
      cleanPhone,
      (orders) => setMyFoodOrders(orders),
      (err) => console.error('Food orders sync warning:', err.message)
    );
    return () => unsub();
  }, [cleanPhone]);

  const applyTicketPrefill = (booking: BookingRecord) => {
    setPhone(booking.contactPhone);
    setSeatNumber(booking.seats.join(', '));
    setBusNumber(booking.registrationNumber);
    setPassengerName(booking.passengers[0]?.name ?? '');
    setPassengerEmail(booking.contactEmail ?? '');
    setMatchedPnr(booking.pnr);
    setMatchedBusName(booking.busName);
    setMatchedDate(booking.journeyDate);
    setFormError(null);
  };

  const visibleMenu = useMemo(() => {
    if (category === 'all') return ONBOARD_FOOD_MENU;
    return ONBOARD_FOOD_MENU.filter((m) => m.category === category);
  }, [category]);

  const selectedItems: FoodOrderItem[] = useMemo(() => {
    return ONBOARD_FOOD_MENU.filter((m) => (cartQty[m.id] ?? 0) > 0).map((m) => ({
      id: m.id,
      name: m.name,
      qty: cartQty[m.id],
      unitPrice: m.price,
    }));
  }, [cartQty]);

  const orderTotal = useMemo(
    () => calculateFoodOrderTotal(selectedItems),
    [selectedItems]
  );

  const adjustQty = (id: string, delta: number) => {
    setCartQty((prev) => {
      const next = Math.max(0, Math.min(10, (prev[id] ?? 0) + delta));
      const updated = { ...prev, [id]: next };
      if (next === 0) delete updated[id];
      return updated;
    });
    if (formError) setFormError(null);
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setOrderSuccess(null);

    const validation = validateFoodOrderInput({
      passengerPhone: phone,
      seatNumber,
      busNumber,
      items: selectedItems,
      paymentMethod,
      upiPaidConfirmed,
    });
    if (!validation.valid) {
      setFormError(validation.error);
      return;
    }

    // Match coach name from bus number if user typed it manually
    const normalizedBusInput = busNumber.trim().toUpperCase();
    const matchedFleet = BUS_FLEET.find(
      (b) =>
        b.registrationNumber.toUpperCase() === normalizedBusInput ||
        b.serviceCode.toUpperCase() === normalizedBusInput
    );

    const cleanUpiRef = upiRef.trim().slice(0, 60);
    const matchedTicketEmail =
      passengerEmail.trim() ||
      activeBookings.find((b) => b.contactPhone === cleanPhone)?.contactEmail ||
      '';
    const record: FoodOrderRecord = {
      orderId: generateFoodOrderId(Date.now()),
      ...(matchedPnr ? { pnr: matchedPnr } : {}),
      passengerName: passengerName.trim() || `Passenger (${seatNumber.trim().toUpperCase()})`,
      passengerPhone: cleanPhone,
      ...(matchedTicketEmail ? { passengerEmail: matchedTicketEmail } : {}),
      seatNumber: seatNumber.trim().toUpperCase(),
      busNumber: normalizedBusInput,
      busName: matchedBusName || matchedFleet?.name || 'Sagarika Express Coach',
      journeyDate: matchedDate || getDefaultJourneyDate(),
      items: selectedItems,
      totalAmount: orderTotal,
      paymentMethod,
      paymentStatus: paymentMethod === 'upi' ? 'paid_upi' : 'cash_on_delivery',
      ...(paymentMethod === 'upi' && cleanUpiRef ? { upiRef: cleanUpiRef } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      status: 'ordered',
      orderedAt: new Date().toISOString(),
    };

    setSubmitting(true);
    setEmailStatus(null);
    try {
      await createFoodOrderInFirestore(record);
      // Automatically send Brevo email alert to owner (+ receipt to passenger if email is known)
      const mailRes = await dispatchFoodOrderEmailNotification(record, matchedTicketEmail);
      setEmailStatus(mailRes);
      if (!passengerPhone) {
        onPassengerLogin(cleanPhone);
      }
      setCartQty({});
      setNotes('');
      setUpiRef('');
      setUpiPaidConfirmed(false);
      setOrderSuccess(record);
    } catch {
      setFormError('Could not submit your food order right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="food-order" className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <p className="text-xs font-semibold text-blue-700 inline-flex items-center gap-1.5">
            <UtensilsCrossed className="w-4 h-4" />
            <span>{t.foodKicker}</span>
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 mt-1">
            {t.foodTitle}
          </h1>
          <p className="text-sm text-slate-600 mt-1.5 max-w-2xl leading-relaxed">
            {t.foodSubtitle}
          </p>
        </div>
      </div>

      {/* Quick Autofill from Passenger's Active Tickets */}
      {activeBookings.length > 0 && (
        <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-semibold text-blue-900 inline-flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-blue-700" />
            <span>Auto-fill from your ticket:</span>
          </span>
          {activeBookings.map((b) => (
            <button
              key={b.pnr}
              type="button"
              onClick={() => applyTicketPrefill(b)}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold border transition-colors cursor-pointer ${
                matchedPnr === b.pnr
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white text-slate-800 border-slate-300 hover:border-blue-500'
              }`}
            >
              {b.pnr} · Seat {b.seats.join(',')} · {b.registrationNumber}
            </button>
          ))}
        </div>
      )}

      {orderSuccess && (
        <div
          role="status"
          data-testid="food-order-success-banner"
          className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-start gap-3 text-emerald-950"
        >
          <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm space-y-1">
            <p className="font-bold">
              Order {orderSuccess.orderId} sent to Bus Owner &amp; Attendant!
            </p>
            <p className="text-emerald-900">
              Delivering to <strong>Seat {orderSuccess.seatNumber}</strong> on Bus{' '}
              <strong className="font-mono">{orderSuccess.busNumber}</strong> (Phone{' '}
              <span className="font-mono">{orderSuccess.passengerPhone}</span>) · Total{' '}
              <strong className="font-mono">
                {formatCurrencyINR(orderSuccess.totalAmount)}
              </strong>{' '}
              (
              {orderSuccess.paymentMethod === 'upi'
                ? `UPI Paid to ${MERCHANT_UPI_ID}${orderSuccess.upiRef ? ` · Ref ${orderSuccess.upiRef}` : ''}`
                : 'Cash at Seat'}
              ). Live status will update below once the owner confirms delivery.
            </p>
            {emailStatus && (
              <p
                data-testid="food-order-email-status"
                className="text-xs font-medium text-emerald-800 flex flex-wrap items-center gap-1.5 pt-0.5"
              >
                <Mail className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Email alert sent to bus owner
                  {emailStatus.passengerEmail?.recipient
                    ? ` & receipt emailed to ${emailStatus.passengerEmail.recipient}`
                    : ''}
                  .
                </span>
              </p>
            )}
          </div>
        </div>
      )}

      <form
        onSubmit={handlePlaceOrder}
        noValidate
        className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
      >
        {/* Left: Menu + Ticket Details */}
        <div className="lg:col-span-8 space-y-6">
          {/* Passenger Ticket Details Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              1. Enter Ticket Details (Phone, Seat &amp; Bus Number)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="food-phone-input"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Phone Number (on ticket)
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="food-phone-input"
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="9830123456"
                    value={phone}
                    onChange={(e) =>
                      setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                    }
                    className="w-full h-11 pl-9 pr-3 bg-white border border-slate-300 rounded-lg text-sm font-mono tabular-nums text-slate-900 focus:border-blue-700 outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="food-seat-input"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Seat Number (on ticket)
                </label>
                <input
                  id="food-seat-input"
                  type="text"
                  maxLength={15}
                  placeholder="e.g. A1 or L2"
                  value={seatNumber}
                  onChange={(e) => setSeatNumber(e.target.value)}
                  className="w-full h-11 px-3 bg-white border border-slate-300 rounded-lg text-sm font-mono uppercase text-slate-900 focus:border-blue-700 outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="food-bus-input"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Bus / Car Number (on ticket)
                </label>
                <div className="relative">
                  <Bus className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="food-bus-input"
                    type="text"
                    maxLength={40}
                    list="sagarika-bus-numbers"
                    placeholder="e.g. WB-01-A-4820"
                    value={busNumber}
                    onChange={(e) => setBusNumber(e.target.value)}
                    className="w-full h-11 pl-9 pr-3 bg-white border border-slate-300 rounded-lg text-sm font-mono uppercase text-slate-900 focus:border-blue-700 outline-none"
                  />
                  <datalist id="sagarika-bus-numbers">
                    {BUS_FLEET.map((b) => (
                      <option
                        key={b.id}
                        value={b.registrationNumber}
                      >{`${b.registrationNumber} — ${b.name}`}</option>
                    ))}
                  </datalist>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="food-name-input"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Passenger Name (optional)
                </label>
                <input
                  id="food-name-input"
                  type="text"
                  maxLength={80}
                  placeholder="Your name"
                  value={passengerName}
                  onChange={(e) => setPassengerName(e.target.value)}
                  className="w-full h-11 px-3 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:border-blue-700 outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="food-email-input"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Email for Receipt (optional)
                </label>
                <input
                  id="food-email-input"
                  type="email"
                  maxLength={120}
                  placeholder="you@example.com"
                  value={passengerEmail}
                  onChange={(e) => setPassengerEmail(e.target.value)}
                  className="w-full h-11 px-3 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:border-blue-700 outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="food-notes-input"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Special Instructions (optional)
                </label>
                <input
                  id="food-notes-input"
                  type="text"
                  maxLength={160}
                  placeholder="e.g. Less spicy, extra cups"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full h-11 px-3 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:border-blue-700 outline-none"
                />
              </div>
            </div>
          </div>

          {/* Onboard Menu Selection */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">
                2. Choose Onboard Food &amp; Beverages
              </h2>
              <div
                role="group"
                aria-label="Filter menu category"
                className="inline-flex p-1 bg-slate-100 rounded-lg text-xs font-semibold"
              >
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'snacks', label: 'Snacks' },
                    { id: 'meals', label: 'Meals' },
                    { id: 'beverages', label: 'Tea & Drinks' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCategory(tab.id)}
                    aria-pressed={category === tab.id}
                    className={`px-3 py-1.5 rounded-md cursor-pointer transition-colors ${
                      category === tab.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5" data-testid="food-menu-grid">
              {visibleMenu.map((item) => {
                const qty = cartQty[item.id] ?? 0;
                return (
                  <div
                    key={item.id}
                    className={`p-4 rounded-xl border transition-colors flex flex-col justify-between gap-3 ${
                      qty > 0
                        ? 'border-blue-600 bg-blue-50/40'
                        : 'border-slate-200 bg-slate-50/50'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            aria-label={item.isVeg ? 'Vegetarian' : 'Non-vegetarian'}
                            className={`w-3.5 h-3.5 rounded-xs border-2 flex items-center justify-center shrink-0 ${
                              item.isVeg ? 'border-emerald-700' : 'border-red-700'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                item.isVeg ? 'bg-emerald-700' : 'bg-red-700'
                              }`}
                            />
                          </span>
                          <h3 className="text-sm font-bold text-slate-900 truncate">
                            {language === 'bn' ? item.nameBn : item.name}
                          </h3>
                        </div>
                        <span className="font-mono tabular-nums text-sm font-extrabold text-slate-900 shrink-0">
                          {formatCurrencyINR(item.price)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {item.description}
                      </p>
                    </div>

                    <div className="flex items-center justify-end">
                      {qty === 0 ? (
                        <button
                          type="button"
                          onClick={() => adjustQty(item.id, 1)}
                          aria-label={`Add ${item.name} to order`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-white border border-blue-300 hover:bg-blue-700 hover:text-white rounded-lg transition-colors cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add</span>
                        </button>
                      ) : (
                        <div className="inline-flex items-center gap-2 bg-white border border-blue-600 rounded-lg p-0.5">
                          <button
                            type="button"
                            onClick={() => adjustQty(item.id, -1)}
                            aria-label={`Decrease quantity of ${item.name}`}
                            className="w-7 h-7 inline-flex items-center justify-center text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="font-mono tabular-nums text-xs font-bold text-slate-900 w-5 text-center">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => adjustQty(item.id, 1)}
                            aria-label={`Increase quantity of ${item.name}`}
                            className="w-7 h-7 inline-flex items-center justify-center text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Order Cart Summary */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4 lg:sticky lg:top-20">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-blue-700" />
              <span>Your Seat Food Tray</span>
            </h2>
            {seatNumber && (
              <span className="font-mono text-xs font-bold text-blue-700">
                Seat {seatNumber.toUpperCase()}
              </span>
            )}
          </div>

          {selectedItems.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">
              Tap <strong>+ Add</strong> on any snack, meal box, tea, or water bottle from the menu.
            </p>
          ) : (
            <div className="space-y-2.5">
              {selectedItems.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <span className="text-slate-800 font-medium">
                    {item.name}{' '}
                    <span className="font-mono text-slate-500">× {item.qty}</span>
                  </span>
                  <span className="font-mono tabular-nums font-bold text-slate-900 shrink-0">
                    {formatCurrencyINR(item.unitPrice * item.qty)}
                  </span>
                </div>
              ))}
              <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-base font-extrabold text-slate-900">
                <span>Total Payable</span>
                <span className="font-mono tabular-nums" data-testid="food-order-total">
                  {formatCurrencyINR(orderTotal)}
                </span>
              </div>
            </div>
          )}

          {/* Food Order Payment Selection (Cash or UPI Auto QR) */}
          <div className="pt-3 border-t border-slate-200 space-y-3" data-testid="food-payment-section">
            <p className="text-xs font-bold text-slate-800">
              3. Payment Method (Required to Book Order)
            </p>
            <div role="radiogroup" aria-label="Food payment method" className="grid grid-cols-2 gap-2">
              <button
                type="button"
                role="radio"
                aria-checked={paymentMethod === 'upi'}
                data-testid="food-pay-upi"
                onClick={() => {
                  setPaymentMethod('upi');
                  setFormError(null);
                }}
                className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                  paymentMethod === 'upi'
                    ? 'bg-blue-700 border-blue-700 text-white'
                    : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-white'
                }`}
              >
                <QrCode className="w-3.5 h-3.5 shrink-0" />
                <span>UPI Auto QR</span>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={paymentMethod === 'cash'}
                data-testid="food-pay-cash"
                onClick={() => {
                  setPaymentMethod('cash');
                  setFormError(null);
                }}
                className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                  paymentMethod === 'cash'
                    ? 'bg-blue-700 border-blue-700 text-white'
                    : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-white'
                }`}
              >
                <Banknote className="w-3.5 h-3.5 shrink-0" />
                <span>Cash at Seat</span>
              </button>
            </div>

            {paymentMethod === 'upi' ? (
              <div
                className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3"
                data-testid="food-upi-qr-box"
              >
                {orderTotal > 0 ? (
                  <>
                    <div className="flex flex-col items-center text-center gap-2.5">
                      <QrCodeSvg
                        value={buildUpiPaymentUri({
                          amount: orderTotal,
                          note: `Sagarika Food Seat ${seatNumber || 'Bus'} ${busNumber || ''}`.trim(),
                        })}
                        size={148}
                        label={`Auto-generated UPI QR for ${formatCurrencyINR(orderTotal)} to ${MERCHANT_UPI_ID}`}
                      />
                      <div className="space-y-1">
                        <p className="text-[11px] font-bold text-blue-700 uppercase tracking-wider">
                          Scan &amp; Pay {formatCurrencyINR(orderTotal)} via UPI
                        </p>
                        <div className="flex flex-wrap items-center justify-center gap-1.5">
                          <span
                            data-testid="food-merchant-upi-id"
                            className="font-mono text-xs font-bold text-slate-900 bg-white border border-slate-200 px-2 py-0.5 rounded select-all"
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
                            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                            <span>{upiCopied ? 'Copied!' : 'Copy'}</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="food-upi-ref-input"
                        className="block text-[11px] font-semibold text-slate-700 mb-1"
                      >
                        UPI UTR / Transaction Ref (optional)
                      </label>
                      <input
                        id="food-upi-ref-input"
                        type="text"
                        maxLength={32}
                        placeholder="e.g. 432610987654"
                        value={upiRef}
                        onChange={(e) => setUpiRef(e.target.value)}
                        className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900 focus:border-blue-700 outline-none"
                      />
                    </div>

                    <label className="flex items-start gap-2 text-xs text-slate-800 cursor-pointer select-none bg-white border border-blue-200 rounded-lg p-2.5">
                      <input
                        type="checkbox"
                        checked={upiPaidConfirmed}
                        onChange={(e) => {
                          setUpiPaidConfirmed(e.target.checked);
                          if (formError) setFormError(null);
                        }}
                        data-testid="food-upi-paid-checkbox"
                        className="mt-0.5 w-4 h-4 accent-blue-700 rounded cursor-pointer shrink-0"
                      />
                      <span>
                        I have completed <strong>{formatCurrencyINR(orderTotal)}</strong> UPI payment to{' '}
                        <strong className="font-mono">{MERCHANT_UPI_ID}</strong>
                      </span>
                    </label>
                  </>
                ) : (
                  <p className="text-xs text-slate-600 text-center py-2">
                    Add food items to auto-generate your UPI payment QR for{' '}
                    <strong className="font-mono text-slate-900">{MERCHANT_UPI_ID}</strong>.
                  </p>
                )}
              </div>
            ) : (
              <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-3 text-xs text-emerald-950">
                <p className="font-semibold">Cash Payment at Your Seat</p>
                <p className="text-emerald-900 mt-0.5">
                  Pay{' '}
                  <strong className="font-mono">
                    {formatCurrencyINR(orderTotal)}
                  </strong>{' '}
                  in cash directly to the bus attendant when your order is delivered.
                </p>
              </div>
            )}
          </div>

          {formError && (
            <p
              role="alert"
              className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2.5 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            data-testid="food-order-submit-btn"
            className="w-full h-12 px-5 bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
          >
            {submitting
              ? 'Booking Your Paid Food Order...'
              : orderTotal > 0
              ? paymentMethod === 'upi'
                ? `Pay ${formatCurrencyINR(orderTotal)} via UPI & Book Order`
                : `Confirm Cash (${formatCurrencyINR(orderTotal)}) & Book Order`
              : t.foodSubmitBtn}
          </button>

          <p className="text-[11px] text-slate-500 leading-relaxed">
            Your order appears live on the Sagarika Express Owner Portal with your payment mode, seat number &amp; bus number.
          </p>
        </div>
      </form>

      {/* Passenger's Live Food Order History */}
      {isValidIndianPhone(cleanPhone) && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">
              Live Food Order Status (+91 {cleanPhone})
            </h2>
            <span className="text-xs text-slate-500">
              Updates automatically when owner confirms delivery
            </span>
          </div>

          {myFoodOrders.length === 0 ? (
            <p className="text-xs text-slate-500">
              No onboard food orders placed with this phone number yet.
            </p>
          ) : (
            <div className="space-y-3" data-testid="passenger-food-orders-list">
              {myFoodOrders.map((order) => (
                <div
                  key={order.orderId}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-xs text-slate-900">
                        {order.orderId}
                      </span>
                      <span className="text-xs text-slate-500">·</span>
                      <span className="text-xs font-mono font-semibold text-blue-700">
                        Bus {order.busNumber} · Seat {order.seatNumber}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700">
                      {order.items.map((i) => `${i.name} × ${i.qty}`).join(', ')}
                    </p>
                    <p className="text-xs font-mono font-bold text-slate-900 flex flex-wrap items-center gap-2">
                      <span>Total: {formatCurrencyINR(order.totalAmount)}</span>
                      <span
                        className={`font-sans text-[11px] font-semibold px-2 py-0.5 rounded border ${
                          order.paymentMethod === 'upi' || order.paymentStatus === 'paid_upi'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {order.paymentMethod === 'upi' || order.paymentStatus === 'paid_upi'
                          ? `UPI Paid${order.upiRef ? ` · ${order.upiRef}` : ''}`
                          : 'Cash at Seat'}
                      </span>
                    </p>
                  </div>

                  <div className="shrink-0">
                    {order.status === 'delivered' ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Delivered (Confirmed by Owner)</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold">
                        <Clock className="w-3.5 h-3.5" />
                        <span>Ordered · Preparing for Seat</span>
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
