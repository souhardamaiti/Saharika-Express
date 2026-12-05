import QRCode from 'qrcode';
import { BookingRecord, BookingStatus } from '../types/booking';
import { formatCurrencyINR } from './bookingLogic';

/**
 * Strictly PII-free public trip snapshot encoded into sharable deep-links (`?trip=...`).
 * Never includes passenger phone numbers, email addresses, or payment identifiers.
 */
export interface SharedTripPayload {
  v: 1;
  pnr: string;
  from: string;
  to: string;
  journeyDate: string;
  departureTime: string;
  arrivalTime: string;
  busName: string;
  serviceCode: string;
  registrationNumber: string;
  seats: string[];
  passengerNames: string[];
  boardingPointName: string;
  droppingPointName: string;
  status: BookingStatus;
  totalPayable: number;
}

const VALID_STATUSES: ReadonlySet<string> = new Set([
  'pending_confirmation',
  'confirmed',
  'cancel_requested',
  'cancelled',
]);

const PNR_PATTERN = /^SGK-[0-9]{6}$/;

function utf8ToBase64Url(input: string): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(input, 'utf8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
  }
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToUtf8(encoded: string): string | null {
  if (!encoded || encoded.length > 2400 || !/^[A-Za-z0-9_-]+$/.test(encoded)) {
    return null;
  }
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (encoded.length % 4)) % 4);
  try {
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(padded, 'base64').toString('utf8');
    }
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\r\n\0]/g, ' ').trim().slice(0, maxLen);
}

/**
 * Extracts a strictly PII-free shareable payload from a BookingRecord.
 */
export function toSharedTripPayload(booking: BookingRecord): SharedTripPayload {
  return {
    v: 1,
    pnr: booking.pnr,
    from: booking.from,
    to: booking.to,
    journeyDate: booking.journeyDate,
    departureTime: booking.departureTime,
    arrivalTime: booking.arrivalTime,
    busName: booking.busName,
    serviceCode: booking.serviceCode,
    registrationNumber: booking.registrationNumber,
    seats: booking.seats.slice(0, 6),
    passengerNames: booking.passengers
      .slice(0, 6)
      .map((p) => p.name.trim())
      .filter(Boolean),
    boardingPointName: booking.boardingPoint.name,
    droppingPointName: booking.droppingPoint.name,
    status: booking.status,
    totalPayable: Math.max(0, Math.round(booking.fare.totalPayable)),
  };
}

/**
 * Encodes a BookingRecord into a URL-safe base64 token (zero phone/email PII).
 */
export function encodeSharedTripPayload(booking: BookingRecord): string {
  const payload = toSharedTripPayload(booking);
  return utf8ToBase64Url(JSON.stringify(payload));
}

/**
 * Decodes and strictly validates a `?trip=...` token from the URL.
 * Returns `null` for tampered, oversized, or malformed tokens.
 */
export function decodeSharedTripPayload(token: string): SharedTripPayload | null {
  const json = base64UrlToUtf8(token.trim());
  if (!json) return null;
  try {
    const raw = JSON.parse(json) as Record<string, unknown>;
    if (!raw || typeof raw !== 'object' || raw.v !== 1) return null;
    const pnr = cleanStr(raw.pnr, 20);
    if (!PNR_PATTERN.test(pnr)) return null;
    const from = cleanStr(raw.from, 60);
    const to = cleanStr(raw.to, 60);
    const journeyDate = cleanStr(raw.journeyDate, 20);
    const departureTime = cleanStr(raw.departureTime, 12);
    const arrivalTime = cleanStr(raw.arrivalTime, 12);
    const busName = cleanStr(raw.busName, 100);
    const serviceCode = cleanStr(raw.serviceCode, 20);
    const registrationNumber = cleanStr(raw.registrationNumber, 30);
    const boardingPointName = cleanStr(raw.boardingPointName, 120);
    const droppingPointName = cleanStr(raw.droppingPointName, 120);
    const statusRaw = cleanStr(raw.status, 30);
    if (!from || !to || !journeyDate || !VALID_STATUSES.has(statusRaw)) {
      return null;
    }

    const seats = Array.isArray(raw.seats)
      ? raw.seats
          .filter((s): s is string => typeof s === 'string')
          .slice(0, 6)
          .map((s) => cleanStr(s, 12))
          .filter(Boolean)
      : [];

    const passengerNames = Array.isArray(raw.passengerNames)
      ? raw.passengerNames
          .filter((n): n is string => typeof n === 'string')
          .slice(0, 6)
          .map((n) => cleanStr(n, 80))
          .filter(Boolean)
      : [];

    const totalPayable =
      typeof raw.totalPayable === 'number' && Number.isFinite(raw.totalPayable) && raw.totalPayable >= 0
        ? Math.round(raw.totalPayable)
        : 0;

    return {
      v: 1,
      pnr,
      from,
      to,
      journeyDate,
      departureTime,
      arrivalTime,
      busName,
      serviceCode,
      registrationNumber,
      seats,
      passengerNames,
      boardingPointName,
      droppingPointName,
      status: statusRaw as BookingStatus,
      totalPayable,
    };
  } catch {
    return null;
  }
}

export function buildSharedTripUrl(origin: string, booking: BookingRecord): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const token = encodeSharedTripPayload(booking);
  return `${cleanOrigin}/?trip=${token}`;
}

export function buildShareTripSummaryText(
  booking: BookingRecord,
  shareUrl: string
): string {
  const seats = booking.seats.join(', ');
  const passengers = booking.passengers.map((p) => p.name).filter(Boolean).join(', ');
  return [
    `Sagarika Express Trip Pass · ${booking.from} → ${booking.to}`,
    `PNR: ${booking.pnr} | Date: ${booking.journeyDate} (${booking.departureTime} – ${booking.arrivalTime})`,
    `Coach: ${booking.busName} (${booking.registrationNumber})`,
    `Seat(s): ${seats}${passengers ? ` | Passenger: ${passengers}` : ''}`,
    `Boarding: ${booking.boardingPoint.name}`,
    '',
    `View Live Trip Card: ${shareUrl}`,
    'Happy Journey · শুভ যাত্রা!',
  ].join('\n');
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Generates and downloads a crisp, screenshot-friendly vertical Trip Share Card PNG
 * (900x1140) suitable for WhatsApp Status / Instagram Stories / Family Sharing.
 */
export async function downloadShareCardPng(
  booking: BookingRecord,
  shareUrl: string
): Promise<void> {
  const width = 900;
  const height = 1140;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  // Outer soft slate backdrop
  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(0, 0, width, height);

  // Main Card Shell
  const pad = 42;
  const cardW = width - pad * 2;
  const cardH = height - pad * 2;
  ctx.save();
  drawRoundedRect(ctx, pad, pad, cardW, cardH, 28);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.clip();

  // Top Brand Header
  const headerGrad = ctx.createLinearGradient(pad, pad, pad + cardW, pad + 210);
  if (booking.status === 'cancelled') {
    headerGrad.addColorStop(0, '#991B1B');
    headerGrad.addColorStop(1, '#DC2626');
  } else if (booking.status === 'confirmed') {
    headerGrad.addColorStop(0, '#0F172A');
    headerGrad.addColorStop(1, '#1D4ED8');
  } else {
    headerGrad.addColorStop(0, '#92400E');
    headerGrad.addColorStop(1, '#D97706');
  }
  ctx.fillStyle = headerGrad;
  ctx.fillRect(pad, pad, cardW, 200);

  ctx.fillStyle = '#BFDBFE';
  ctx.font = '700 16px system-ui, -apple-system, sans-serif';
  ctx.fillText('SAGARIKA EXPRESS · TRIP SHARE CARD', pad + 44, pad + 56);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 38px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${booking.from} → ${booking.to}`, pad + 44, pad + 112);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '600 20px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(
    `${booking.journeyDate}  ·  ${booking.departureTime} – ${booking.arrivalTime}`,
    pad + 44,
    pad + 158
  );

  // Status + PNR Bar
  const stripY = pad + 200;
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(pad, stripY, cardW, 84);
  ctx.strokeStyle = '#E2E8F0';
  ctx.beginPath();
  ctx.moveTo(pad, stripY + 84);
  ctx.lineTo(pad + cardW, stripY + 84);
  ctx.stroke();

  ctx.fillStyle = '#64748B';
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillText('BOOKING PNR', pad + 44, stripY + 32);
  ctx.fillStyle = '#0F172A';
  ctx.font = '800 26px ui-monospace, monospace';
  ctx.fillText(booking.pnr, pad + 44, stripY + 64);

  const statusText =
    booking.status === 'confirmed'
      ? 'CONFIRMED'
      : booking.status === 'cancelled'
      ? 'CANCELLED'
      : 'PENDING OWNER CHECK';
  ctx.textAlign = 'right';
  ctx.fillStyle =
    booking.status === 'confirmed'
      ? '#047857'
      : booking.status === 'cancelled'
      ? '#B91C1C'
      : '#B45309';
  ctx.font = '800 20px system-ui, sans-serif';
  ctx.fillText(statusText, pad + cardW - 44, stripY + 52);
  ctx.textAlign = 'left';

  // Details Grid
  let y = stripY + 126;
  const drawRow = (label: string, value: string) => {
    ctx.fillStyle = '#64748B';
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillText(label, pad + 44, y);
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 22px system-ui, sans-serif';
    ctx.fillText(value.slice(0, 44), pad + 44, y + 32);
    y += 78;
  };

  drawRow('COACH & BUS NUMBER', `${booking.busName} (${booking.registrationNumber})`);
  drawRow('BOARDING POINT', `${booking.boardingPoint.name} (${booking.departureTime})`);
  drawRow('DROPPING POINT', `${booking.droppingPoint.name} (${booking.arrivalTime})`);
  drawRow(
    'SEAT(S) & PASSENGERS',
    `Seat ${booking.seats.join(', ')} · ${booking.passengers.map((p) => p.name).join(', ')}`
  );
  drawRow('TOTAL FARE', `${formatCurrencyINR(booking.fare.totalPayable)} (${booking.serviceCode})`);

  // Share Link QR Code Box
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, shareUrl, {
    width: 196,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: '#0F172A', light: '#FFFFFF' },
  });

  const qrBoxY = y + 6;
  drawRoundedRect(ctx, pad + 44, qrBoxY, cardW - 88, 224, 18);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.drawImage(qrCanvas, pad + 68, qrBoxY + 14, 196, 196);

  ctx.fillStyle = '#0F172A';
  ctx.font = '800 22px system-ui, sans-serif';
  ctx.fillText('Scan to Open Trip Details', pad + 292, qrBoxY + 76);
  ctx.fillStyle = '#475569';
  ctx.font = '500 17px system-ui, sans-serif';
  ctx.fillText('Share this card with family & friends', pad + 292, qrBoxY + 112);
  ctx.fillText('to track your route, coach & timings.', pad + 292, qrBoxY + 140);
  ctx.fillStyle = '#1D4ED8';
  ctx.font = '700 16px ui-monospace, monospace';
  ctx.fillText(`Helpline: 1800-345-8420`, pad + 292, qrBoxY + 182);

  // Happy Journey Footer Strip
  const footerY = pad + cardH - 86;
  ctx.fillStyle = '#EFF6FF';
  ctx.fillRect(pad, footerY, cardW, 86);
  ctx.strokeStyle = '#BFDBFE';
  ctx.beginPath();
  ctx.moveTo(pad, footerY);
  ctx.lineTo(pad + cardW, footerY);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#1D4ED8';
  ctx.font = '800 26px system-ui, -apple-system, sans-serif';
  ctx.fillText('Happy Journey  ·  শুভ যাত্রা', width / 2, footerY + 42);
  ctx.fillStyle = '#475569';
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillText('Sagarika Express · Kolkata Esplanade · Safe & Comfortable Travel', width / 2, footerY + 68);
  ctx.textAlign = 'left';

  ctx.restore();

  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `Sagarika-Trip-Share-${booking.pnr}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
