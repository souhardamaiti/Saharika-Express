import { BookingRecord, FoodOrderItem, RideStatus } from '../types/booking';
import { isValidIndianPhone } from './bookingLogic';

const PNR_EXTRACT_REGEX = /SGK-[0-9]{6}/i;

/**
 * Encodes a compact, high-reliability QR payload for Sagarika Express tickets.
 * Short alphanumeric strings scan reliably on phone cameras even at small sizes.
 */
export function buildTicketQrPayload(
  booking: Pick<BookingRecord, 'pnr' | 'journeyDate' | 'registrationNumber'>
): string {
  return `SGK|${booking.pnr}|${booking.journeyDate}|${booking.registrationNumber}`;
}

/**
 * Extracts a normalized Sagarika Express PNR (SGK-XXXXXX) from scanned QR text or manual input.
 */
export function parseQrTicketCode(rawText: string): { pnr: string } | null {
  if (typeof rawText !== 'string') return null;
  const trimmed = rawText.trim();
  if (!trimmed) return null;
  const match = trimmed.match(PNR_EXTRACT_REGEX);
  if (!match) return null;
  return { pnr: match[0].toUpperCase() };
}

/**
 * Returns local calendar date in YYYY-MM-DD format for date-expiry checks.
 */
export function getLocalIsoDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns true strictly when today's local date is AFTER the ticket's journeyDate.
 * Once the journey date passes, the ticket loses validity.
 */
export function isTicketDateExpired(
  journeyDate: string,
  todayIsoDate: string = getLocalIsoDateString()
): boolean {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(journeyDate)) return true;
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(todayIsoDate)) return false;
  return todayIsoDate > journeyDate;
}

export type ConductorScanOutcome =
  | {
      valid: true;
      action: 'board' | 'complete';
      nextRideStatus: Exclude<RideStatus, 'not_boarded'>;
      nextScanCount: 1 | 2;
      headline: string;
      detail: string;
    }
  | {
      valid: false;
      reason: 'cancelled' | 'not_confirmed' | 'already_used' | 'expired_date';
      headline: string;
      detail: string;
    };

/**
 * Pure state machine governing Conductor QR Code scans:
 * - Cancelled or unconfirmed tickets -> NOT VALID
 * - Single-use enforcement: already completed (2 scans) -> NOT VALID
 * - Journey date passed (today > journeyDate) -> NOT VALID (expired)
 * - Scan #1 on valid confirmed ticket -> BOARDED (scanCount = 1)
 * - Scan #2 on boarded ticket -> RIDE COMPLETED (scanCount = 2, permanently closed)
 */
export function evaluateConductorQrScan(
  booking: Pick<
    BookingRecord,
    'pnr' | 'status' | 'journeyDate' | 'rideStatus' | 'scanCount' | 'from' | 'to' | 'seats'
  >,
  todayIsoDate: string = getLocalIsoDateString()
): ConductorScanOutcome {
  if (booking.status === 'cancelled') {
    return {
      valid: false,
      reason: 'cancelled',
      headline: 'Ticket Not Valid — Cancelled',
      detail: `PNR ${booking.pnr} was cancelled and cannot be used for boarding.`,
    };
  }

  if (booking.status !== 'confirmed') {
    return {
      valid: false,
      reason: 'not_confirmed',
      headline: 'Ticket Not Valid — Not Confirmed',
      detail: `PNR ${booking.pnr} is currently "${booking.status.replace('_', ' ')}". Owner confirmation is required before boarding.`,
    };
  }

  const currentRideStatus: RideStatus = booking.rideStatus ?? 'not_boarded';
  const currentScans = booking.scanCount ?? (currentRideStatus === 'completed' ? 2 : currentRideStatus === 'boarded' ? 1 : 0);

  if (currentRideStatus === 'completed' || currentScans >= 2) {
    return {
      valid: false,
      reason: 'already_used',
      headline: 'Ticket Not Valid — Already Used (1 Ride Limit)',
      detail: `PNR ${booking.pnr} has already completed its single valid ride. This QR code cannot be reused.`,
    };
  }

  if (isTicketDateExpired(booking.journeyDate, todayIsoDate)) {
    return {
      valid: false,
      reason: 'expired_date',
      headline: 'Ticket Not Valid — Journey Date Expired',
      detail: `Journey date ${booking.journeyDate} has passed (today is ${todayIsoDate}). Ticket validity has expired.`,
    };
  }

  if (currentRideStatus === 'boarded' || currentScans === 1) {
    return {
      valid: true,
      action: 'complete',
      nextRideStatus: 'completed',
      nextScanCount: 2,
      headline: 'Ride Complete — Drop-off Verified (Scan 2/2)',
      detail: `Passenger on seat(s) ${booking.seats.join(', ')} has completed ${booking.from} → ${booking.to}. QR code is now permanently closed.`,
    };
  }

  return {
    valid: true,
    action: 'board',
    nextRideStatus: 'boarded',
    nextScanCount: 1,
    headline: 'Boarding Verified — Passenger Boarded (Scan 1/2)',
    detail: `Welcome aboard! Seat(s) ${booking.seats.join(', ')} checked in for ${booking.from} → ${booking.to}. Scan again at drop-off to complete ride.`,
  };
}

/**
 * Generates a unique food order ID (FD-XXXXXX).
 */
export function generateFoodOrderId(seed: number = Date.now()): string {
  const num = 100000 + (Math.abs(Math.floor(seed * 2654435761)) % 900000);
  return `FD-${num}`;
}

/**
 * Calculates total amount for selected onboard food items.
 */
export function calculateFoodOrderTotal(items: FoodOrderItem[]): number {
  return items.reduce((sum, item) => sum + Math.max(0, item.unitPrice) * Math.max(0, item.qty), 0);
}

export interface FoodOrderValidationResult {
  valid: boolean;
  error: string | null;
}

/**
 * Validates onboard food order submission using the passenger's phone number,
 * seat number, bus/car number printed on their ticket, and Cash or UPI payment confirmation.
 */
export function validateFoodOrderInput(params: {
  passengerPhone: string;
  seatNumber: string;
  busNumber: string;
  items: FoodOrderItem[];
  paymentMethod?: 'cash' | 'upi';
  upiPaidConfirmed?: boolean;
}): FoodOrderValidationResult {
  const cleanPhone = params.passengerPhone.replace(/\D/g, '');
  if (!isValidIndianPhone(cleanPhone)) {
    return { valid: false, error: 'Enter a valid 10-digit passenger mobile number.' };
  }
  const cleanSeat = params.seatNumber.trim();
  if (!cleanSeat || cleanSeat.length > 15 || !/^[A-Za-z0-9,\-\s]+$/.test(cleanSeat)) {
    return { valid: false, error: 'Enter the seat number written on your ticket (e.g. A1).' };
  }
  const cleanBus = params.busNumber.trim();
  if (!cleanBus || cleanBus.length < 4 || cleanBus.length > 40) {
    return { valid: false, error: 'Enter the bus / car number printed on your ticket (e.g. WB-01-A-4820).' };
  }
  const activeItems = params.items.filter((i) => i.qty > 0);
  if (activeItems.length === 0) {
    return { valid: false, error: 'Select at least one food or beverage item to order.' };
  }
  if (activeItems.length > 10) {
    return { valid: false, error: 'Maximum 10 distinct items per onboard food order.' };
  }
  if (params.paymentMethod === 'upi' && params.upiPaidConfirmed === false) {
    return {
      valid: false,
      error: 'Please scan the UPI QR code (9547048385-1@naviaxis) and tick payment confirmation to book your food order.',
    };
  }
  return { valid: true, error: null };
}
