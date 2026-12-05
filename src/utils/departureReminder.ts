import { BookingRecord } from '../types/booking';

export const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PATTERN = /^(\d{1,2}):(\d{2})$/;
const LOCAL_PUSH_STORAGE_KEY = 'sagarika_departure_push_sent_v1';

export type DepartureReminderState = 'upcoming' | 'within_2h' | 'departed' | 'invalid';

export interface DepartureReminderWindow {
  departureMs: number | null;
  reminderAtMs: number | null;
  msUntilDeparture: number;
  msUntilReminder: number;
  state: DepartureReminderState;
  shouldTrigger2HourReminder: boolean;
}

export interface ServerReminderScheduleResult {
  ok: boolean;
  pnr: string;
  status: 'scheduled' | 'sent_immediately' | 'already_sent' | 'departed';
  reminderAtIso: string | null;
  departureIso: string | null;
  minutesUntilDeparture: number;
  deliveryMode?: 'smtp' | 'simulated';
  messageId?: string;
}

/**
 * Parses a journey date (`YYYY-MM-DD`) and 24-hour IST departure time (`HH:MM`)
 * into a UTC epoch timestamp (ms) using India Standard Time (+05:30).
 */
export function computeDepartureTimestampMs(
  journeyDate: string,
  departureTime: string
): number | null {
  const dateMatch = DATE_PATTERN.exec(String(journeyDate || '').trim());
  const timeMatch = TIME_PATTERN.exec(String(departureTime || '').trim());
  if (!dateMatch || !timeMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hours = Number(timeMatch[1]);
  const minutes = Number(timeMatch[2]);

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }

  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  const iso = `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}T${hh}:${mm}:00+05:30`;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Evaluates whether a trip is upcoming (> 2h away), inside the automated 2-hour
 * reminder window (0 < timeLeft <= 2h), or already departed.
 */
export function evaluateDepartureReminderWindow(
  journeyDate: string,
  departureTime: string,
  nowMs: number = Date.now()
): DepartureReminderWindow {
  const departureMs = computeDepartureTimestampMs(journeyDate, departureTime);
  if (departureMs === null) {
    return {
      departureMs: null,
      reminderAtMs: null,
      msUntilDeparture: 0,
      msUntilReminder: 0,
      state: 'invalid',
      shouldTrigger2HourReminder: false,
    };
  }

  const reminderAtMs = departureMs - TWO_HOURS_MS;
  const msUntilDeparture = departureMs - nowMs;
  const msUntilReminder = reminderAtMs - nowMs;

  if (msUntilDeparture <= 0) {
    return {
      departureMs,
      reminderAtMs,
      msUntilDeparture,
      msUntilReminder,
      state: 'departed',
      shouldTrigger2HourReminder: false,
    };
  }

  if (msUntilDeparture <= TWO_HOURS_MS) {
    return {
      departureMs,
      reminderAtMs,
      msUntilDeparture,
      msUntilReminder: 0,
      state: 'within_2h',
      shouldTrigger2HourReminder: true,
    };
  }

  return {
    departureMs,
    reminderAtMs,
    msUntilDeparture,
    msUntilReminder,
    state: 'upcoming',
    shouldTrigger2HourReminder: false,
  };
}

/**
 * Formats a remaining duration in ms into a compact, human-readable string (e.g. `1h 45m`, `2d 3h`).
 */
export function formatCountdownShort(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return 'Departed';
  const totalMinutes = Math.max(1, Math.round(ms / 60000));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  }
  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  return `${minutes}m`;
}

// ============================================================================
// Browser Push / Web Notification Helpers (Safe for SSR & Non-Supported Browsers)
// ============================================================================

export function isBrowserNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isBrowserNotificationSupported()) return 'unsupported';
  return window.Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (!isBrowserNotificationSupported()) return 'unsupported';
  if (window.Notification.permission === 'granted') return 'granted';
  try {
    return await window.Notification.requestPermission();
  } catch {
    return window.Notification.permission;
  }
}

function readSentPushMap(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_PUSH_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function hasLocalPushBeenSent(pnr: string): boolean {
  const map = readSentPushMap();
  return Boolean(map[pnr]);
}

export function markLocalPushSent(pnr: string): void {
  if (typeof window === 'undefined') return;
  try {
    const map = readSentPushMap();
    map[pnr] = new Date().toISOString();
    window.localStorage.setItem(LOCAL_PUSH_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function sendBrowserDepartureNotification(booking: BookingRecord): boolean {
  if (!isBrowserNotificationSupported()) return false;
  if (window.Notification.permission !== 'granted') return false;

  try {
    const seats = booking.seats.join(', ');
    const title = `Bus Departure in 2 Hours · ${booking.from} → ${booking.to}`;
    const body = `PNR ${booking.pnr} | ${booking.busName} (${booking.registrationNumber}) departs at ${booking.departureTime} from ${booking.boardingPoint.name}. Seat(s): ${seats}. Happy Journey!`;
    new window.Notification(title, {
      body,
      tag: `sagarika-departure-${booking.pnr}`,
    });
    markLocalPushSent(booking.pnr);
    return true;
  } catch {
    return false;
  }
}

// ============================================================================
// Server-Side 2-Hour Brevo Email Reminder Scheduler API Client
// ============================================================================

function buildReminderPayload(booking: BookingRecord) {
  return {
    pnr: booking.pnr,
    to: booking.contactEmail,
    busName: booking.busName,
    serviceCode: booking.serviceCode,
    registrationNumber: booking.registrationNumber,
    from: booking.from,
    toCity: booking.to,
    journeyDate: booking.journeyDate,
    departureTime: booking.departureTime,
    arrivalTime: booking.arrivalTime,
    boardingPointName: booking.boardingPoint.name,
    seats: booking.seats,
    passengers: booking.passengers,
  };
}

export async function scheduleServerDepartureReminder(
  booking: BookingRecord
): Promise<ServerReminderScheduleResult | null> {
  if (booking.status === 'cancelled' || booking.rideStatus === 'completed') return null;
  try {
    const res = await fetch('/api/reminders/schedule', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildReminderPayload(booking)),
    });
    if (res.ok) {
      return (await res.json()) as ServerReminderScheduleResult;
    }
  } catch {
    // Non-blocking
  }
  return null;
}

export async function sendDepartureReminderEmailNow(
  booking: BookingRecord
): Promise<{
  ok: boolean;
  deliveryMode?: 'smtp' | 'simulated';
  messageId?: string;
  recipient?: string;
} | null> {
  try {
    const res = await fetch('/api/notifications/departure-reminder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildReminderPayload(booking)),
    });
    if (res.ok) {
      return (await res.json()) as {
        ok: boolean;
        deliveryMode?: 'smtp' | 'simulated';
        messageId?: string;
        recipient?: string;
      };
    }
  } catch {
    // Non-blocking
  }
  return null;
}
