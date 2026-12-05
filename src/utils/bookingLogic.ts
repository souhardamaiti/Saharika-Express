import {
  BookingRecord,
  BookingStatus,
  BusService,
  CoachCategory,
  FareBreakdown,
  PassengerFormEntry,
  PaymentMethod,
  PaymentPayload,
  RideStatus,
  SeatDefinition,
  SeatPreference,
  SortOption,
} from '../types/booking';

export const MAX_SEATS_PER_BOOKING = 6;
export const GST_RATE = 0.05;
export const PASSENGER_CANCEL_DEDUCTION_RATE = 0.02;
export const PASSENGER_CANCEL_REFUND_RATE = 0.98;
export const OWNER_DIRECT_REFUND_RATE = 1.0;
export const REFUND_RATE = PASSENGER_CANCEL_REFUND_RATE;

export const MERCHANT_UPI_ID = '9547048385-1@naviaxis';
export const MERCHANT_UPI_NAME = 'Sagarika Express';

export type CancellationInitiator =
  | 'owner_direct'
  | 'passenger_request'
  | 'owner_after_boarding';

/**
 * Builds an NPCI-compliant UPI payment URI that any Indian UPI app
 * (Google Pay, PhonePe, Paytm, BHIM, Navi) can scan directly with exact ₹ amount.
 */
export function buildUpiPaymentUri(params: {
  amount: number;
  note?: string;
  upiId?: string;
  payeeName?: string;
}): string {
  const pa = (params.upiId || MERCHANT_UPI_ID).trim();
  const pn = encodeURIComponent((params.payeeName || MERCHANT_UPI_NAME).trim());
  const safeAmount = Math.max(0, Number.isFinite(params.amount) ? params.amount : 0);
  const am = safeAmount.toFixed(2);
  const cleanNote = (params.note || 'Sagarika Express Payment')
    .replace(/[\r\n&=?]/g, ' ')
    .trim()
    .slice(0, 60);
  const tn = encodeURIComponent(cleanNote);
  return `upi://pay?pa=${pa}&pn=${pn}&am=${am}&cu=INR&tn=${tn}`;
}

// SHA-256 digest of "sgk-owner-v1:<ownerPhone>:<ownerPassword>"
const OWNER_CREDENTIAL_SHA256 =
  'e4c26130783438ab51a8db0be2edcfad0ceda109ede592c765c15763628b5f46';

export function getTripSeatKey(busId: string, journeyDate: string): string {
  return `${busId}__${journeyDate}`;
}

export function isValidIndianPhone(phone: string): boolean {
  const cleaned = phone.replace(/\D/g, '');
  return /^[6-9]\d{9}$/.test(cleaned);
}

/**
 * Verifies Owner portal credentials using Web Crypto SHA-256 constant-time digest check.
 */
export async function verifyOwnerCredentials(
  phone: string,
  password: string
): Promise<boolean> {
  const cleanedPhone = phone.replace(/\D/g, '');
  const trimmedPass = password.trim();
  if (!cleanedPhone || !trimmedPass) return false;

  const data = new TextEncoder().encode(`sgk-owner-v1:${cleanedPhone}:${trimmedPass}`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashHex = Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  // Constant-time string comparison
  if (hashHex.length !== OWNER_CREDENTIAL_SHA256.length) return false;
  let diff = 0;
  for (let i = 0; i < hashHex.length; i++) {
    diff |= hashHex.charCodeAt(i) ^ OWNER_CREDENTIAL_SHA256.charCodeAt(i);
  }
  return diff === 0;
}

export function canDownloadTicket(status: BookingStatus): boolean {
  return status === 'confirmed' || status === 'cancelled';
}

export function canPassengerRequestCancel(
  status: BookingStatus,
  rideStatus?: RideStatus
): boolean {
  if (rideStatus && rideStatus !== 'not_boarded') {
    return false;
  }
  return status === 'pending_confirmation' || status === 'confirmed';
}

export function resolveCancellationInitiator(
  booking: Pick<BookingRecord, 'status' | 'rideStatus'>
): CancellationInitiator {
  const currentRide: RideStatus = booking.rideStatus ?? 'not_boarded';
  if (currentRide !== 'not_boarded') {
    return 'owner_after_boarding';
  }
  if (booking.status === 'cancel_requested') {
    return 'passenger_request';
  }
  return 'owner_direct';
}

export function getBookedSeatsForTrip(
  bus: BusService,
  journeyDate: string,
  extraBookedMap: Record<string, string[]>
): string[] {
  const key = `${bus.id}::${journeyDate}`;
  const dynamicSeats = extraBookedMap[key] ?? [];
  return Array.from(new Set([...bus.defaultBookedSeats, ...dynamicSeats]));
}

export function getAvailableSeatCount(
  bus: BusService,
  journeyDate: string,
  extraBookedMap: Record<string, string[]>
): number {
  const booked = getBookedSeatsForTrip(bus, journeyDate, extraBookedMap);
  return Math.max(0, bus.seats.length - booked.length);
}

export function toggleSeatSelection(
  currentSelected: string[],
  seatId: string,
  bookedSeats: string[],
  maxSeats: number = MAX_SEATS_PER_BOOKING
): { selected: string[]; error: string | null } {
  if (bookedSeats.includes(seatId)) {
    return {
      selected: currentSelected,
      error: 'This seat is already booked.',
    };
  }
  if (currentSelected.includes(seatId)) {
    return {
      selected: currentSelected.filter((id) => id !== seatId),
      error: null,
    };
  }
  if (currentSelected.length >= maxSeats) {
    return {
      selected: currentSelected,
      error: `You can book up to ${maxSeats} seats in a single transaction.`,
    };
  }
  return {
    selected: [...currentSelected, seatId],
    error: null,
  };
}

export function calculateFare(
  baseFarePerSeat: number,
  selectedSeatIds: string[],
  seats: SeatDefinition[]
): FareBreakdown {
  const seatLookup = new Map(seats.map((s) => [s.id, s]));
  const baseFare = selectedSeatIds.reduce((sum, id) => {
    const def = seatLookup.get(id);
    return sum + baseFarePerSeat + (def?.priceDelta ?? 0);
  }, 0);
  const gstAmount = Math.round(baseFare * GST_RATE);
  const convenienceFee = 0;
  return {
    seatCount: selectedSeatIds.length,
    baseFare,
    gstAmount,
    convenienceFee,
    totalPayable: baseFare + gstAmount + convenienceFee,
  };
}

export function calculateRefundAmount(
  totalPayable: number,
  paymentMethod: PaymentMethod = 'upi',
  initiator: CancellationInitiator = 'passenger_request'
): number {
  if (paymentMethod === 'cash') {
    return 0;
  }
  const safeTotal = Math.max(0, totalPayable);
  if (initiator === 'owner_direct') {
    return Math.round(safeTotal * OWNER_DIRECT_REFUND_RATE);
  }
  // Both passenger-requested cancellations and owner cancellations after boarding deduct 2% (98% refund)
  return Math.round(safeTotal * PASSENGER_CANCEL_REFUND_RATE);
}

export interface RefundSummaryDetails {
  initiator: CancellationInitiator;
  refundAmount: number;
  deductionAmount: number;
  refundPercent: number;
  deductionPercent: number;
  policyLabel: string;
}

export function getRefundSummaryDetails(
  booking: Pick<BookingRecord, 'status' | 'rideStatus' | 'paymentMethod' | 'fare'>,
  explicitInitiator?: CancellationInitiator
): RefundSummaryDetails {
  const initiator = explicitInitiator ?? resolveCancellationInitiator(booking);
  const total = Math.max(0, Math.round(booking.fare.totalPayable));
  if (booking.paymentMethod === 'cash') {
    return {
      initiator,
      refundAmount: 0,
      deductionAmount: 0,
      refundPercent: 0,
      deductionPercent: 0,
      policyLabel: 'Cash at Boarding (₹0 online refund)',
    };
  }
  const refundAmount = calculateRefundAmount(total, booking.paymentMethod, initiator);
  const deductionAmount = Math.max(0, total - refundAmount);
  if (initiator === 'owner_direct') {
    return {
      initiator,
      refundAmount,
      deductionAmount: 0,
      refundPercent: 100,
      deductionPercent: 0,
      policyLabel: '100% Full Refund (Owner Direct Cancel)',
    };
  }
  if (initiator === 'owner_after_boarding') {
    return {
      initiator,
      refundAmount,
      deductionAmount,
      refundPercent: 98,
      deductionPercent: 2,
      policyLabel: '98% Refund (2% Deduction · Post-Boarding Cancel)',
    };
  }
  return {
    initiator,
    refundAmount,
    deductionAmount,
    refundPercent: 98,
    deductionPercent: 2,
    policyLabel: '98% Refund (2% Deduction · Passenger Cancel)',
  };
}

export function parseTimeToMinutes(timeStr: string): number {
  const [hStr, mStr] = timeStr.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function filterAndSortBuses(
  buses: BusService[],
  options: {
    from: string;
    to: string;
    showAllRoutes: boolean;
    category: CoachCategory;
    sortBy: SortOption;
    journeyDate: string;
    extraBookedMap: Record<string, string[]>;
  }
): BusService[] {
  const filtered = buses.filter((bus) => {
    if (!options.showAllRoutes) {
      if (options.from && bus.from !== options.from) return false;
      if (options.to && bus.to !== options.to) return false;
    }
    if (options.category !== 'all' && bus.category !== options.category) {
      return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (options.sortBy === 'cheapest') {
      return a.baseFare - b.baseFare;
    }
    if (options.sortBy === 'seats') {
      const aAvail = getAvailableSeatCount(a, options.journeyDate, options.extraBookedMap);
      const bAvail = getAvailableSeatCount(b, options.journeyDate, options.extraBookedMap);
      return bAvail - aAvail;
    }
    return parseTimeToMinutes(a.departureTime) - parseTimeToMinutes(b.departureTime);
  });
}

export interface PassengerValidationResult {
  valid: boolean;
  contactPhoneError?: string;
  contactEmailError?: string;
  passengerErrors: Record<string, { name?: string; age?: string }>;
}

export function validatePassengerForm(
  contactPhone: string,
  contactEmail: string,
  passengers: PassengerFormEntry[]
): PassengerValidationResult {
  let contactPhoneError: string | undefined;
  let contactEmailError: string | undefined;
  const passengerErrors: Record<string, { name?: string; age?: string }> = {};

  if (!isValidIndianPhone(contactPhone)) {
    contactPhoneError = 'Enter a valid 10-digit Indian mobile number.';
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim())) {
    contactEmailError = 'Enter a valid email address for e-ticket delivery.';
  }

  for (const p of passengers) {
    const errs: { name?: string; age?: string } = {};
    if (p.name.trim().length < 2) {
      errs.name = 'Enter passenger full name.';
    }
    const ageNum = Number(p.age);
    if (!p.age.trim() || !Number.isInteger(ageNum) || ageNum < 1 || ageNum > 110) {
      errs.age = 'Age must be 1–110.';
    }
    if (errs.name || errs.age) {
      passengerErrors[p.seatId] = errs;
    }
  }

  const valid =
    !contactPhoneError &&
    !contactEmailError &&
    Object.keys(passengerErrors).length === 0 &&
    passengers.length > 0;

  return { valid, contactPhoneError, contactEmailError, passengerErrors };
}

export interface PaymentValidationResult {
  valid: boolean;
  error?: string;
  detailLabel: string;
}

export function formatCardNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function formatCardExpiry(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export function validatePaymentInput(
  method: PaymentMethod,
  payload: PaymentPayload
): PaymentValidationResult {
  if (method === 'cash') {
    return {
      valid: true,
      detailLabel: 'Cash · Pay at Boarding Counter',
    };
  }

  if (method === 'upi') {
    if (payload.upiMode === 'qr') {
      const cleanRef = (payload.upiRef ?? '').replace(/[\r\n]/g, '').trim().slice(0, 24);
      return {
        valid: true,
        detailLabel: cleanRef
          ? `UPI QR (${MERCHANT_UPI_ID} · Ref ${cleanRef})`
          : `UPI QR (${MERCHANT_UPI_ID})`,
      };
    }
    const upi = (payload.upiId ?? '').trim();
    if (!/^[a-zA-Z0-9._-]{2,}@[a-zA-Z]{2,}$/.test(upi)) {
      return {
        valid: false,
        error: 'Enter a valid UPI ID (for example, name@okicici or mobile@ybl).',
        detailLabel: '',
      };
    }
    return {
      valid: true,
      detailLabel: `UPI · ${upi}`,
    };
  }

  if (method === 'card') {
    const digits = (payload.cardNumber ?? '').replace(/\D/g, '');
    if (digits.length !== 16) {
      return {
        valid: false,
        error: 'Enter a valid 16-digit debit or credit card number.',
        detailLabel: '',
      };
    }
    if ((payload.cardHolder ?? '').trim().length < 2) {
      return {
        valid: false,
        error: 'Enter the cardholder name as printed on the card.',
        detailLabel: '',
      };
    }
    const expiry = (payload.cardExpiry ?? '').trim();
    const expiryMatch = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(expiry);
    if (!expiryMatch) {
      return {
        valid: false,
        error: 'Enter expiry in MM/YY format.',
        detailLabel: '',
      };
    }
    const cvv = (payload.cardCvv ?? '').replace(/\D/g, '');
    if (cvv.length < 3 || cvv.length > 4) {
      return {
        valid: false,
        error: 'Enter a valid 3 or 4-digit CVV.',
        detailLabel: '',
      };
    }
    return {
      valid: true,
      detailLabel: `Card ·••• ${digits.slice(-4)}`,
    };
  }

  if (!payload.bankName || payload.bankName.trim().length === 0) {
    return {
      valid: false,
      error: 'Select your bank to authorize Net Banking.',
      detailLabel: '',
    };
  }
  return {
    valid: true,
    detailLabel: `Net Banking · ${payload.bankName}`,
  };
}

export function generatePnr(seed: number = Date.now()): string {
  const num = Math.abs(Math.floor(seed * 2654435761) % 900000) + 100000;
  return `SGK-${num}`;
}

export function generateTransactionId(method: PaymentMethod, seed: number = Date.now()): string {
  const prefix =
    method === 'upi' ? 'UPI' : method === 'card' ? 'CRD' : method === 'cash' ? 'CSH' : 'NBK';
  const tail = String(Math.abs(seed)).slice(-10).padStart(10, '4');
  return `${prefix}${tail}`;
}

export function generateQrMatrix(value: string): boolean[][] {
  const size = 21;
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const drawFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[r0 + r][c0 + c] = isBorder || isCenter;
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  for (let i = 8; i < size - 8; i++) {
    grid[6][i] = i % 2 === 0;
    grid[i][6] = i % 2 === 0;
  }

  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const isReserved = (r: number, c: number) => {
    const inTopLeft = r < 8 && c < 8;
    const inTopRight = r < 8 && c >= size - 8;
    const inBottomLeft = r >= size - 8 && c < 8;
    const inTiming = r === 6 || c === 6;
    return inTopLeft || inTopRight || inBottomLeft || inTiming;
  };

  let state = hash >>> 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (isReserved(r, c)) continue;
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      grid[r][c] = (state >>> 24) % 2 === 0;
    }
  }

  return grid;
}

export function formatCurrencyINR(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function matchesSeatPreference(
  seat: Pick<SeatDefinition, 'isWindow'>,
  preference: SeatPreference
): boolean {
  if (preference === 'any') return true;
  if (preference === 'window') return seat.isWindow;
  return !seat.isWindow;
}

export function getAvailableSeatsByPreference(
  seats: SeatDefinition[],
  bookedSeats: string[],
  preference: SeatPreference
): SeatDefinition[] {
  return seats.filter(
    (seat) => !bookedSeats.includes(seat.id) && matchesSeatPreference(seat, preference)
  );
}

export function pickBestSeatForPreference(
  seats: SeatDefinition[],
  bookedSeats: string[],
  selectedSeats: string[],
  preference: SeatPreference
): SeatDefinition | null {
  const candidates = seats.filter(
    (seat) =>
      !bookedSeats.includes(seat.id) &&
      !selectedSeats.includes(seat.id) &&
      matchesSeatPreference(seat, preference)
  );
  if (candidates.length === 0) return null;
  // Prefer lower-row non-ladies general seats first, then ladies seats if needed
  const general = candidates.find((s) => !s.isLadiesReserved);
  return general ?? candidates[0];
}
