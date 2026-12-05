import { BookingRecord, FoodOrderItem, FoodOrderRecord } from '../types/booking';
import {
  calculateRefundAmount,
  formatCurrencyINR,
  MERCHANT_UPI_ID,
  resolveCancellationInitiator,
} from './bookingLogic';

export type SmsEventType = 'booked' | 'confirmed' | 'cancelled';
export type EmailEventType =
  | 'booked'
  | 'confirmed'
  | 'cancelled'
  | 'new_booking_operator_alert'
  | 'food_order_alert'
  | 'food_order_receipt'
  | 'food_order_delivered'
  | 'ride_boarded'
  | 'ride_completed'
  | 'departure_reminder';

export interface SmsDispatchReceipt {
  refId: string;
  phone: string;
  senderId: string;
  message: string;
  dispatchedAt: string;
  eventType: SmsEventType;
  deliveryMode?: 'fast2sms' | 'simulated';
  providerNote?: string;
}

export interface Fast2SmsPayload {
  route: 'q';
  message: string;
  language: 'english';
  flash: 0;
  numbers: string;
}

export interface TicketEmailTemplateInput {
  eventType: 'booked' | 'confirmed' | 'cancelled';
  pnr: string;
  busName: string;
  serviceCode: string;
  from: string;
  toCity: string;
  journeyDate: string;
  departureTime: string;
  arrivalTime: string;
  seats: string[];
  passengers: {
    seatId: string;
    name: string;
    age: number;
    gender: string;
  }[];
  totalPayable: number;
  paymentDetailLabel: string;
  paymentMethod: string;
  refundAmount?: number;
}

export interface TicketEmailContent {
  subject: string;
  text: string;
  html: string;
}

export interface EmailDispatchResult {
  ok: boolean;
  deliveryMode: 'smtp' | 'simulated';
  provider?: 'brevo' | 'smtp' | 'simulated';
  providerNote?: string;
  recipient: string;
  eventType: EmailEventType;
  messageId: string;
  subject: string;
  sentAt: string;
}

export interface FoodOrderEmailDispatchResponse {
  ok: boolean;
  operatorEmail: EmailDispatchResult;
  passengerEmail?: EmailDispatchResult | null;
}

export interface BrevoEmailPayload {
  sender: {
    name: string;
    email: string;
  };
  to: Array<{ email: string }>;
  subject: string;
  htmlContent: string;
  textContent: string;
}

const SAFE_EMAIL_PATTERN = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

/**
 * Validates and sanitizes an email address, rejecting CRLF header-injection characters.
 */
export function sanitizeEmailAddress(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  if (/[\r\n\0]/.test(raw)) return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed.length > 120) return null;
  if (!SAFE_EMAIL_PATTERN.test(trimmed)) return null;
  return trimmed;
}

/**
 * Escapes HTML metacharacters so passenger-provided text can never inject markup or scripts.
 */
export function escapeHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface CompactEmailSummaryRow {
  label: string;
  valueHtml: string;
}

/**
 * Renders a compact, mobile-safe transactional email card (max-width: 420px, table-layout: fixed,
 * strict word wrapping) so text is never clipped on small phone screens or Gmail apps.
 */
function renderCompactEmailHtml(params: {
  accentBg: string;
  kicker: string;
  title: string;
  introHtml: string;
  summaryRows: CompactEmailSummaryRow[];
  detailTable?: {
    headers: [string, string, string];
    colWidths: [string, string, string];
    rowsHtml: string;
  };
  footerNote?: string;
}): string {
  const summaryHtml = params.summaryRows
    .map(
      (row) =>
        `<tr>
          <td style="width:36%;padding:4px 6px 4px 0;color:#64748b;vertical-align:top;word-break:break-word;">${escapeHtml(row.label)}</td>
          <td style="width:64%;padding:4px 0;color:#0f172a;font-weight:600;vertical-align:top;word-break:break-word;overflow-wrap:anywhere;">${row.valueHtml}</td>
        </tr>`
    )
    .join('');

  const detailTableHtml = params.detailTable
    ? `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="width:100%;table-layout:fixed;border-collapse:collapse;font-size:11px;line-height:1.35;border:1px solid #e2e8f0;margin-top:10px;">
        <thead>
          <tr style="background:#f8fafc;text-align:left;">
            <th style="width:${params.detailTable.colWidths[0]};padding:6px;border-bottom:1px solid #e2e8f0;color:#334155;">${escapeHtml(params.detailTable.headers[0])}</th>
            <th style="width:${params.detailTable.colWidths[1]};padding:6px;border-bottom:1px solid #e2e8f0;color:#334155;">${escapeHtml(params.detailTable.headers[1])}</th>
            <th style="width:${params.detailTable.colWidths[2]};padding:6px;border-bottom:1px solid #e2e8f0;color:#334155;text-align:right;">${escapeHtml(params.detailTable.headers[2])}</th>
          </tr>
        </thead>
        <tbody>${params.detailTable.rowsHtml}</tbody>
      </table>`
    : '';

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
</head>
<body style="margin:0;padding:8px;background:#f8fafc;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#0f172a;-webkit-text-size-adjust:100%;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="width:100%;max-width:420px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;border-collapse:collapse;">
    <tr>
      <td style="background:${params.accentBg};color:#ffffff;padding:12px 14px;">
        <p style="margin:0;font-size:10px;letter-spacing:0.05em;text-transform:uppercase;opacity:0.9;">${escapeHtml(params.kicker)}</p>
        <h1 style="margin:4px 0 0;font-size:15px;line-height:1.25;font-weight:700;">${escapeHtml(params.title)}</h1>
      </td>
    </tr>
    <tr>
      <td style="padding:12px 14px;">
        <p style="margin:0 0 10px;font-size:12px;line-height:1.45;color:#334155;word-break:break-word;">${params.introHtml}</p>
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="width:100%;table-layout:fixed;border-collapse:collapse;font-size:11.5px;line-height:1.35;">
          ${summaryHtml}
        </table>
        ${detailTableHtml}
        ${
          params.footerNote
            ? `<p style="margin:10px 0 0;font-size:11px;line-height:1.4;color:#475569;word-break:break-word;">${escapeHtml(params.footerNote)}</p>`
            : ''
        }
        <p style="margin:8px 0 0;font-size:10.5px;line-height:1.35;color:#64748b;border-top:1px solid #f1f5f9;padding-top:8px;">Sagarika Express · Kolkata Esplanade · Helpline: 1800-345-8420</p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildCompactPassengerRowsHtml(
  passengers: { seatId: string; name: string; age: number; gender: string }[]
): string {
  return passengers
    .map(
      (p) =>
        `<tr>
          <td style="padding:6px;border-bottom:1px solid #e2e8f0;font-family:monospace;font-weight:700;color:#1d4ed8;vertical-align:top;word-break:break-word;">${escapeHtml(p.seatId)}</td>
          <td style="padding:6px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#0f172a;vertical-align:top;word-break:break-word;overflow-wrap:anywhere;">${escapeHtml(p.name)}</td>
          <td style="padding:6px;border-bottom:1px solid #e2e8f0;color:#475569;text-align:right;vertical-align:top;word-break:break-word;">${escapeHtml(String(p.age))}y · ${escapeHtml(p.gender)}</td>
        </tr>`
    )
    .join('');
}

/**
 * Builds both plain-text and compact mobile-safe HTML email templates for Booked, Owner Confirm,
 * and Owner Cancel events. Isomorphic: imported by both Express server (`server.ts`) and unit tests.
 */
export function buildTicketEmailContent(input: TicketEmailTemplateInput): TicketEmailContent {
  const seatStr = input.seats.join(', ');
  const passengerTextLines = input.passengers
    .map((p) => `  - Seat ${p.seatId}: ${p.name} (${p.age} yrs, ${p.gender})`)
    .join('\n');
  const passengerHtmlRows = buildCompactPassengerRowsHtml(input.passengers);

  if (input.eventType === 'booked') {
    const passengerNames =
      input.passengers.map((p) => p.name).filter(Boolean).join(', ') || 'Passenger';
    const subject = `Sagarika Express — Bus Ticket Booking Receipt | Booking ID ${input.pnr}`;
    const text = [
      'Namaskar,',
      '',
      'Thank you for booking with Sagarika Express! Here is your bus ticket booking receipt.',
      'সাগরিকা এক্সপ্রেসে বুকিং করার জন্য ধন্যবাদ! নিচে আপনার টিকিট বুকিং রসিদ দেওয়া হলো।',
      '',
      `Booking ID (PNR): ${input.pnr}`,
      `Passenger Name(s): ${passengerNames}`,
      `Coach: ${input.busName} (${input.serviceCode})`,
      `Route: ${input.from} -> ${input.toCity}`,
      `Journey Date: ${input.journeyDate}`,
      `Timings: ${input.departureTime} - ${input.arrivalTime}`,
      `Seat Number(s): ${seatStr}`,
      `Total Fare: ${formatCurrencyINR(input.totalPayable)}`,
      `Payment Method: ${input.paymentDetailLabel}`,
      '',
      'Passenger & Seat Details:',
      passengerTextLines,
      '',
      'Status: Booking Received (Awaiting Owner Confirmation for QR Boarding Pass unlock).',
      'You can check live ticket status anytime under My Tickets using your registered mobile number.',
      '',
      'Happy Journey · শুভ যাত্রা!',
      'Sagarika Express · Helpline: 1800-345-8420',
    ].join('\n');

    const html = renderCompactEmailHtml({
      accentBg: '#1d4ed8',
      kicker: 'Sagarika Express · Booking Receipt',
      title: 'Bus Ticket Booking Receipt',
      introHtml: `Thank you, <strong>${escapeHtml(passengerNames)}</strong>! Booking <strong>${escapeHtml(input.pnr)}</strong> is received.`,
      summaryRows: [
        {
          label: 'Booking ID',
          valueHtml: `<span style="font-family:monospace;font-weight:700;">${escapeHtml(input.pnr)}</span>`,
        },
        { label: 'Passenger', valueHtml: escapeHtml(passengerNames) },
        {
          label: 'Route',
          valueHtml: `${escapeHtml(input.from)} → ${escapeHtml(input.toCity)}`,
        },
        {
          label: 'Coach',
          valueHtml: `${escapeHtml(input.busName)} (${escapeHtml(input.serviceCode)})`,
        },
        {
          label: 'Journey',
          valueHtml: `${escapeHtml(input.journeyDate)} · ${escapeHtml(input.departureTime)}–${escapeHtml(input.arrivalTime)}`,
        },
        {
          label: 'Seats',
          valueHtml: `<span style="font-family:monospace;font-weight:700;color:#1d4ed8;">${escapeHtml(seatStr)}</span>`,
        },
        {
          label: 'Fare',
          valueHtml: `<span style="font-weight:700;color:#047857;">${escapeHtml(formatCurrencyINR(input.totalPayable))}</span> <span style="font-weight:400;color:#475569;">(${escapeHtml(input.paymentDetailLabel)})</span>`,
        },
      ],
      detailTable: {
        headers: ['Seat', 'Passenger', 'Info'],
        colWidths: ['20%', '50%', '30%'],
        rowsHtml: passengerHtmlRows,
      },
      footerNote:
        'Once the bus owner confirms your ticket, your QR Boarding Pass unlocks automatically in My Tickets. Happy Journey · শুভ যাত্রা!',
    });

    return { subject, text, html };
  }

  if (input.eventType === 'confirmed') {
    const subject = `Sagarika Express — Ticket Confirmed | PNR ${input.pnr}`;
    const text = [
      'Namaskar,',
      '',
      'Your Sagarika Express bus ticket has been CONFIRMED by the bus owner.',
      'আপনার সাগরিকা এক্সপ্রেস বাস টিকিটটি ওনার কনফার্ম করেছেন।',
      '',
      `PNR: ${input.pnr}`,
      `Coach: ${input.busName} (${input.serviceCode})`,
      `Route: ${input.from} -> ${input.toCity}`,
      `Journey Date: ${input.journeyDate}`,
      `Timings: ${input.departureTime} - ${input.arrivalTime}`,
      `Seats: ${seatStr}`,
      '',
      'Passengers:',
      passengerTextLines,
      '',
      `Payment: ${input.paymentDetailLabel}`,
      `Total Fare: ${formatCurrencyINR(input.totalPayable)}`,
      '',
      'You can now sign in to My Tickets with your mobile number to download your QR Boarding Pass PNG.',
      '',
      'Happy Journey · শুভ যাত্রা!',
      'Sagarika Express · Helpline: 1800-345-8420',
    ].join('\n');

    const html = renderCompactEmailHtml({
      accentBg: '#047857',
      kicker: 'Sagarika Express · Digital Ticket',
      title: 'Ticket Confirmed by Owner',
      introHtml: `Your ticket <strong>${escapeHtml(input.pnr)}</strong> is confirmed. Download your QR Boarding Pass from My Tickets.`,
      summaryRows: [
        {
          label: 'Booking ID',
          valueHtml: `<span style="font-family:monospace;font-weight:700;">${escapeHtml(input.pnr)}</span>`,
        },
        {
          label: 'Route',
          valueHtml: `${escapeHtml(input.from)} → ${escapeHtml(input.toCity)}`,
        },
        {
          label: 'Coach',
          valueHtml: `${escapeHtml(input.busName)} (${escapeHtml(input.serviceCode)})`,
        },
        {
          label: 'Journey',
          valueHtml: `${escapeHtml(input.journeyDate)} · ${escapeHtml(input.departureTime)}–${escapeHtml(input.arrivalTime)}`,
        },
        {
          label: 'Seats',
          valueHtml: `<span style="font-family:monospace;font-weight:700;color:#1d4ed8;">${escapeHtml(seatStr)}</span>`,
        },
        {
          label: 'Total Fare',
          valueHtml: `<span style="font-weight:700;">${escapeHtml(formatCurrencyINR(input.totalPayable))}</span> <span style="font-weight:400;color:#475569;">(${escapeHtml(input.paymentDetailLabel)})</span>`,
        },
      ],
      detailTable: {
        headers: ['Seat', 'Passenger', 'Info'],
        colWidths: ['20%', '50%', '30%'],
        rowsHtml: passengerHtmlRows,
      },
      footerNote: 'Happy Journey · শুভ যাত্রা! Please reach your boarding point 15 minutes before departure.',
    });

    return { subject, text, html };
  }

  const refundAmount =
    typeof input.refundAmount === 'number' && Number.isFinite(input.refundAmount)
      ? Math.max(0, Math.round(input.refundAmount))
      : input.paymentMethod === 'cash'
      ? 0
      : Math.round(input.totalPayable * 0.98);

  const isFullRefund =
    input.paymentMethod !== 'cash' && refundAmount >= input.totalPayable && input.totalPayable > 0;
  const refundLine =
    input.paymentMethod === 'cash'
      ? 'Cash at Boarding booking cancelled (₹0 online refund applicable).'
      : isFullRefund
      ? `Full Refund (100% · Owner Cancellation): ${formatCurrencyINR(refundAmount)} — Refund Processed.`
      : `Eligible Refund (98% after 2% cancellation charge): ${formatCurrencyINR(refundAmount)} — Refund Processed.`;

  const subject = `Sagarika Express — Ticket Cancelled & Refund Update | PNR ${input.pnr}`;
  const text = [
    'Namaskar,',
    '',
    'Your Sagarika Express bus ticket has been CANCELLED by the bus owner and your seat(s) have been released.',
    'আপনার সাগরিকা এক্সপ্রেস বাস টিকিটটি ক্যান্সেল করা হয়েছে।',
    '',
    `PNR: ${input.pnr}`,
    `Coach: ${input.busName} (${input.serviceCode})`,
    `Route: ${input.from} -> ${input.toCity}`,
    `Journey Date: ${input.journeyDate} (${input.departureTime})`,
    `Released Seats: ${seatStr}`,
    '',
    'Passengers:',
    passengerTextLines,
    '',
    `Original Fare: ${formatCurrencyINR(input.totalPayable)}`,
    `Refund Status: ${refundLine}`,
    '',
    'You can download your Cancelled Ticket & Refund Receipt PNG anytime from My Tickets.',
    '',
    'Regards,',
    'Sagarika Express · Helpline: 1800-345-8420',
  ].join('\n');

  const html = renderCompactEmailHtml({
    accentBg: '#b91c1c',
    kicker: 'Sagarika Express · Cancellation Notice',
    title: 'Ticket Cancelled & Seat Released',
    introHtml: `Your ticket <strong>${escapeHtml(input.pnr)}</strong> has been cancelled and seats released.`,
    summaryRows: [
      {
        label: 'Booking ID',
        valueHtml: `<span style="font-family:monospace;font-weight:700;">${escapeHtml(input.pnr)}</span>`,
      },
      {
        label: 'Route',
        valueHtml: `${escapeHtml(input.from)} → ${escapeHtml(input.toCity)}`,
      },
      {
        label: 'Coach',
        valueHtml: `${escapeHtml(input.busName)} (${escapeHtml(input.serviceCode)})`,
      },
      {
        label: 'Journey',
        valueHtml: `${escapeHtml(input.journeyDate)} · ${escapeHtml(input.departureTime)}`,
      },
      {
        label: 'Seats',
        valueHtml: `<span style="font-family:monospace;font-weight:700;color:#b91c1c;">${escapeHtml(seatStr)}</span>`,
      },
      {
        label: 'Refund',
        valueHtml: `<span style="font-weight:700;color:#047857;">${escapeHtml(refundLine)}</span>`,
      },
    ],
    detailTable: {
      headers: ['Seat', 'Passenger', 'Info'],
      colWidths: ['20%', '50%', '30%'],
      rowsHtml: passengerHtmlRows,
    },
  });

  return { subject, text, html };
}

export interface OperatorBookingAlertInput {
  pnr: string;
  busName: string;
  serviceCode: string;
  registrationNumber: string;
  from: string;
  toCity: string;
  journeyDate: string;
  departureTime: string;
  arrivalTime: string;
  seats: string[];
  passengers: {
    seatId: string;
    name: string;
    age: number;
    gender: string;
  }[];
  contactPhone: string;
  contactEmail: string;
  totalPayable: number;
  paymentDetailLabel: string;
  paymentMethod: string;
}

/**
 * Builds plain-text and compact mobile-safe HTML operator alert email whenever a passenger creates a new booking.
 * Sent strictly to server-side BREVO_SENDER_EMAIL for immediate bus operator visibility.
 */
export function buildOperatorNewBookingEmailContent(
  input: OperatorBookingAlertInput
): TicketEmailContent {
  const seatStr = input.seats.join(', ');
  const passengerTextLines = input.passengers
    .map((p) => `  - Seat ${p.seatId}: ${p.name} (${p.age} yrs, ${p.gender})`)
    .join('\n');
  const passengerHtmlRows = buildCompactPassengerRowsHtml(input.passengers);

  const subject = `New Booking Alert — PNR ${input.pnr} | ${input.from} → ${input.toCity} (${seatStr})`;

  const text = [
    'Sagarika Express — New Passenger Booking Alert',
    'নতুন টিকিট বুকিং হয়েছে — ওনার পেজ থেকে কনফার্ম করুন।',
    '',
    `PNR: ${input.pnr}`,
    `Status: Pending Owner Confirmation`,
    `Coach: ${input.busName} (${input.serviceCode} · ${input.registrationNumber})`,
    `Route: ${input.from} -> ${input.toCity}`,
    `Journey Date: ${input.journeyDate} (${input.departureTime} - ${input.arrivalTime})`,
    `Seats: ${seatStr}`,
    '',
    'Passenger Contact:',
    `  Phone: +91 ${input.contactPhone}`,
    `  Email: ${input.contactEmail}`,
    '',
    'Passengers:',
    passengerTextLines,
    '',
    `Payment Method: ${input.paymentDetailLabel}`,
    `Total Payable: ${formatCurrencyINR(input.totalPayable)}`,
    '',
    'Action Required: Open the Sagarika Express Owner Portal to confirm or review this booking.',
  ].join('\n');

  const html = renderCompactEmailHtml({
    accentBg: '#1d4ed8',
    kicker: 'Sagarika Express · Operator Alert',
    title: 'New Bus Ticket Booking Received',
    introHtml: `New booking <strong>${escapeHtml(input.pnr)}</strong> is waiting for your confirmation in the Owner Portal.`,
    summaryRows: [
      {
        label: 'Coach',
        valueHtml: `${escapeHtml(input.busName)} (${escapeHtml(input.serviceCode)} · ${escapeHtml(input.registrationNumber)})`,
      },
      {
        label: 'Route',
        valueHtml: `${escapeHtml(input.from)} → ${escapeHtml(input.toCity)}`,
      },
      {
        label: 'Journey',
        valueHtml: `${escapeHtml(input.journeyDate)} · ${escapeHtml(input.departureTime)}–${escapeHtml(input.arrivalTime)}`,
      },
      {
        label: 'Seats',
        valueHtml: `<span style="font-family:monospace;font-weight:700;color:#1d4ed8;">${escapeHtml(seatStr)}</span>`,
      },
      {
        label: 'Contact',
        valueHtml: `+91 ${escapeHtml(input.contactPhone)}<br/><span style="font-weight:400;color:#475569;">${escapeHtml(input.contactEmail)}</span>`,
      },
      {
        label: 'Total Fare',
        valueHtml: `<span style="font-weight:700;color:#047857;">${escapeHtml(formatCurrencyINR(input.totalPayable))}</span> <span style="font-weight:400;color:#475569;">(${escapeHtml(input.paymentDetailLabel)})</span>`,
      },
    ],
    detailTable: {
      headers: ['Seat', 'Passenger', 'Info'],
      colWidths: ['20%', '50%', '30%'],
      rowsHtml: passengerHtmlRows,
    },
    footerNote:
      'Open the Sagarika Express Owner Portal to approve this booking and unlock the QR Boarding Pass.',
  });

  return { subject, text, html };
}

export interface FoodOrderEmailInput {
  audience: 'operator' | 'passenger';
  orderId: string;
  pnr?: string;
  passengerName: string;
  passengerPhone: string;
  seatNumber: string;
  busNumber: string;
  busName: string;
  journeyDate: string;
  items: FoodOrderItem[];
  totalAmount: number;
  paymentMethod: 'upi' | 'cash';
  upiRef?: string;
  notes?: string;
}

/**
 * Builds compact, mobile-safe plain-text and HTML emails for Onboard Food Orders
 * (Operator Delivery Alert & Passenger Order Receipt).
 */
export function buildFoodOrderEmailContent(input: FoodOrderEmailInput): TicketEmailContent {
  const isOperator = input.audience === 'operator';
  const paymentSummary =
    input.paymentMethod === 'upi'
      ? `Paid Online via UPI (${MERCHANT_UPI_ID})${input.upiRef ? ` · Ref: ${input.upiRef}` : ''}`
      : 'Cash at Seat (Collect on Delivery)';

  const itemsTextLines = input.items
    .map(
      (i) =>
        `  - ${i.name} × ${i.qty} = ${formatCurrencyINR(i.unitPrice * i.qty)}`
    )
    .join('\n');

  const itemsHtmlRows = input.items
    .map(
      (i) =>
        `<tr>
          <td style="padding:6px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#0f172a;vertical-align:top;word-break:break-word;overflow-wrap:anywhere;">${escapeHtml(i.name)}</td>
          <td style="padding:6px;border-bottom:1px solid #e2e8f0;font-family:monospace;color:#475569;vertical-align:top;text-align:center;">×${escapeHtml(String(i.qty))}</td>
          <td style="padding:6px;border-bottom:1px solid #e2e8f0;font-family:monospace;font-weight:700;color:#0f172a;text-align:right;vertical-align:top;">${escapeHtml(formatCurrencyINR(i.unitPrice * i.qty))}</td>
        </tr>`
    )
    .join('');

  const subject = isOperator
    ? `New Onboard Food Order ${input.orderId} | Seat ${input.seatNumber} · ${input.busNumber} (${formatCurrencyINR(input.totalAmount)})`
    : `Sagarika Express — Food Order Confirmed | ${input.orderId} (Seat ${input.seatNumber})`;

  const text = [
    isOperator
      ? 'Sagarika Express — New Onboard Food Order Alert'
      : 'Sagarika Express — Onboard Food Order Receipt',
    isOperator
      ? 'প্যাসেঞ্জার নতুন খাবার অর্ডার করেছেন — সিটে ডেলিভারি দিয়ে ওনার পেজ থেকে কনফার্ম করুন।'
      : 'আপনার খাবারের অর্ডার গ্রহণ করা হয়েছে — শীঘ্রই আপনার সিটে পৌঁছে দেওয়া হবে।',
    '',
    `Order ID: ${input.orderId}`,
    ...(input.pnr ? [`Ticket PNR: ${input.pnr}`] : []),
    `Passenger: ${input.passengerName} (+91 ${input.passengerPhone})`,
    `Seat Number: ${input.seatNumber}`,
    `Bus Number: ${input.busNumber} (${input.busName})`,
    `Journey Date: ${input.journeyDate}`,
    '',
    'Ordered Items:',
    itemsTextLines,
    '',
    `Total Amount: ${formatCurrencyINR(input.totalAmount)}`,
    `Payment Status: ${paymentSummary}`,
    ...(input.notes ? [`Special Notes: ${input.notes}`] : []),
    '',
    'Sagarika Express · Helpline: 1800-345-8420',
  ].join('\n');

  const summaryRows: CompactEmailSummaryRow[] = [
    {
      label: 'Order ID',
      valueHtml: `<span style="font-family:monospace;font-weight:700;">${escapeHtml(input.orderId)}</span>`,
    },
    ...(input.pnr
      ? [
          {
            label: 'Ticket PNR',
            valueHtml: `<span style="font-family:monospace;font-weight:700;">${escapeHtml(input.pnr)}</span>`,
          },
        ]
      : []),
    {
      label: 'Seat & Bus',
      valueHtml: `<span style="font-family:monospace;font-weight:700;color:#1d4ed8;">Seat ${escapeHtml(input.seatNumber)}</span> · ${escapeHtml(input.busNumber)}`,
    },
    {
      label: 'Passenger',
      valueHtml: `${escapeHtml(input.passengerName)}<br/><span style="font-weight:400;color:#475569;">+91 ${escapeHtml(input.passengerPhone)}</span>`,
    },
    {
      label: 'Total',
      valueHtml: `<span style="font-weight:700;color:#047857;">${escapeHtml(formatCurrencyINR(input.totalAmount))}</span>`,
    },
    {
      label: 'Payment',
      valueHtml:
        input.paymentMethod === 'upi'
          ? `<span style="color:#047857;font-weight:700;">${escapeHtml(paymentSummary)}</span>`
          : `<span style="color:#b45309;font-weight:700;">${escapeHtml(paymentSummary)}</span>`,
    },
    ...(input.notes
      ? [{ label: 'Notes', valueHtml: escapeHtml(input.notes) }]
      : []),
  ];

  const html = renderCompactEmailHtml({
    accentBg: isOperator ? '#b45309' : '#047857',
    kicker: isOperator
      ? 'Sagarika Express · Onboard Food Alert'
      : 'Sagarika Express · Food Order Receipt',
    title: isOperator
      ? `New Food Order — Seat ${input.seatNumber}`
      : `Food Order Booked (${input.orderId})`,
    introHtml: isOperator
      ? `Passenger <strong>${escapeHtml(input.passengerName)}</strong> placed an onboard food order for <strong>Seat ${escapeHtml(input.seatNumber)}</strong> on bus <strong>${escapeHtml(input.busNumber)}</strong>.`
      : `Thank you, <strong>${escapeHtml(input.passengerName)}</strong>! Your onboard food order will be delivered to <strong>Seat ${escapeHtml(input.seatNumber)}</strong> (${escapeHtml(input.busNumber)}).`,
    summaryRows,
    detailTable: {
      headers: ['Item', 'Qty', 'Price'],
      colWidths: ['60%', '16%', '24%'],
      rowsHtml: itemsHtmlRows,
    },
    footerNote: isOperator
      ? 'Mark this order as Delivered in the Owner Portal Food Orders tab once served at the passenger seat.'
      : 'Track live delivery confirmation anytime on the Food Order page using your mobile number.',
  });

  return { subject, text, html };
}

export interface FoodDeliveredEmailInput {
  orderId: string;
  pnr?: string;
  passengerName: string;
  passengerPhone: string;
  seatNumber: string;
  busNumber: string;
  busName: string;
  journeyDate: string;
  items: FoodOrderItem[];
  totalAmount: number;
  deliveredAt?: string;
}

/**
 * Builds compact, mobile-safe plain-text and HTML email notifying the passenger
 * when the bus owner confirms their onboard food order has been delivered to their seat.
 */
export function buildFoodDeliveredEmailContent(
  input: FoodDeliveredEmailInput
): TicketEmailContent {
  const itemsTextLines = input.items
    .map((i) => `  - ${i.name} × ${i.qty} = ${formatCurrencyINR(i.unitPrice * i.qty)}`)
    .join('\n');

  const itemsHtmlRows = input.items
    .map(
      (i) =>
        `<tr>
          <td style="padding:6px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#0f172a;vertical-align:top;word-break:break-word;overflow-wrap:anywhere;">${escapeHtml(i.name)}</td>
          <td style="padding:6px;border-bottom:1px solid #e2e8f0;font-family:monospace;color:#475569;vertical-align:top;text-align:center;">×${escapeHtml(String(i.qty))}</td>
          <td style="padding:6px;border-bottom:1px solid #e2e8f0;font-family:monospace;font-weight:700;color:#0f172a;text-align:right;vertical-align:top;">${escapeHtml(formatCurrencyINR(i.unitPrice * i.qty))}</td>
        </tr>`
    )
    .join('');

  const subject = `Sagarika Express — Food Order Delivered to Seat ${input.seatNumber} | ${input.orderId}`;
  const text = [
    'Namaskar,',
    '',
    `Your onboard food order (${input.orderId}) has been DELIVERED to Seat ${input.seatNumber} on Bus ${input.busNumber}.`,
    'আপনার অর্ডার করা খাবার আপনার সিটে পৌঁছে দেওয়া হয়েছে — আশা করি খাবারটি আপনার ভালো লাগবে!',
    '',
    `Order ID: ${input.orderId}`,
    ...(input.pnr ? [`Ticket PNR: ${input.pnr}`] : []),
    `Passenger: ${input.passengerName} (+91 ${input.passengerPhone})`,
    `Bus & Seat: ${input.busNumber} (${input.busName}) · Seat ${input.seatNumber}`,
    `Journey Date: ${input.journeyDate}`,
    '',
    'Delivered Items:',
    itemsTextLines,
    '',
    `Order Total: ${formatCurrencyINR(input.totalAmount)}`,
    'Status: Delivered & Confirmed by Bus Owner',
    '',
    'Enjoy your meal · Happy Journey · শুভ যাত্রা!',
    'Sagarika Express · Helpline: 1800-345-8420',
  ].join('\n');

  const html = renderCompactEmailHtml({
    accentBg: '#047857',
    kicker: 'Sagarika Express · Food Delivered',
    title: `Food Delivered to Seat ${input.seatNumber}`,
    introHtml: `Namaskar <strong>${escapeHtml(input.passengerName)}</strong>! Your onboard food order <strong>${escapeHtml(input.orderId)}</strong> has been delivered to <strong>Seat ${escapeHtml(input.seatNumber)}</strong> (${escapeHtml(input.busNumber)}).`,
    summaryRows: [
      {
        label: 'Order ID',
        valueHtml: `<span style="font-family:monospace;font-weight:700;">${escapeHtml(input.orderId)}</span>`,
      },
      ...(input.pnr
        ? [
            {
              label: 'Ticket PNR',
              valueHtml: `<span style="font-family:monospace;font-weight:700;">${escapeHtml(input.pnr)}</span>`,
            },
          ]
        : []),
      {
        label: 'Bus & Seat',
        valueHtml: `<span style="font-family:monospace;font-weight:700;color:#1d4ed8;">Seat ${escapeHtml(input.seatNumber)}</span> · ${escapeHtml(input.busNumber)}`,
      },
      {
        label: 'Total',
        valueHtml: `<span style="font-weight:700;color:#047857;">${escapeHtml(formatCurrencyINR(input.totalAmount))}</span>`,
      },
      {
        label: 'Status',
        valueHtml: '<span style="font-weight:700;color:#047857;">Delivered · Confirmed by Owner</span>',
      },
    ],
    detailTable: {
      headers: ['Item', 'Qty', 'Price'],
      colWidths: ['60%', '16%', '24%'],
      rowsHtml: itemsHtmlRows,
    },
    footerNote: 'Enjoy your meal onboard! Happy Journey · শুভ যাত্রা!',
  });

  return { subject, text, html };
}

export interface RideStatusEmailInput {
  rideEvent: 'boarded' | 'completed';
  pnr: string;
  busName: string;
  serviceCode: string;
  registrationNumber: string;
  from: string;
  toCity: string;
  journeyDate: string;
  departureTime: string;
  arrivalTime: string;
  seats: string[];
  passengers: {
    seatId: string;
    name: string;
    age: number;
    gender: string;
  }[];
  eventAt?: string;
}

/**
 * Builds compact, mobile-safe plain-text and HTML email notifying the passenger
 * when they board the bus (Scan 1/2) or complete their ride (Scan 2/2).
 */
export function buildRideStatusEmailContent(
  input: RideStatusEmailInput
): TicketEmailContent {
  const isBoarded = input.rideEvent === 'boarded';
  const seatStr = input.seats.join(', ');
  const passengerNames =
    input.passengers.map((p) => p.name).filter(Boolean).join(', ') || 'Passenger';
  const passengerHtmlRows = buildCompactPassengerRowsHtml(input.passengers);

  const subject = isBoarded
    ? `Sagarika Express — Boarding Confirmed | PNR ${input.pnr} (${input.from} → ${input.toCity})`
    : `Sagarika Express — Ride Completed | PNR ${input.pnr} (${input.from} → ${input.toCity})`;

  const text = isBoarded
    ? [
        'Namaskar,',
        '',
        `Welcome aboard! Your boarding on Sagarika Express (${input.busName}, ${input.registrationNumber}) has been verified.`,
        'সাগরিকা এক্সপ্রেসে স্বাগতম! আপনার বোর্ডিং সফলভাবে সম্পন্ন হয়েছে। শুভ যাত্রা!',
        '',
        `Booking ID (PNR): ${input.pnr}`,
        `Passenger(s): ${passengerNames}`,
        `Route: ${input.from} -> ${input.toCity}`,
        `Coach: ${input.busName} (${input.serviceCode} · ${input.registrationNumber})`,
        `Journey Date: ${input.journeyDate} (${input.departureTime} - ${input.arrivalTime})`,
        `Seat(s): ${seatStr}`,
        'Ride Status: BOARDED (Scan 1/2 Verified)',
        '',
        'Track your live bus location and luggage tags anytime in My Tickets, or order snacks straight to your seat.',
        'Happy Journey · শুভ যাত্রা!',
        'Sagarika Express · Helpline: 1800-345-8420',
      ].join('\n')
    : [
        'Namaskar,',
        '',
        `Your Sagarika Express journey (${input.from} -> ${input.toCity}) is now marked RIDE COMPLETE.`,
        'আপনার সাগরিকা এক্সপ্রেস যাত্রা সফলভাবে সম্পন্ন হয়েছে! আমাদের সাথে ভ্রমণের জন্য অসংখ্য ধন্যবাদ।',
        '',
        `Booking ID (PNR): ${input.pnr}`,
        `Passenger(s): ${passengerNames}`,
        `Route: ${input.from} -> ${input.toCity}`,
        `Coach: ${input.busName} (${input.serviceCode} · ${input.registrationNumber})`,
        `Journey Date: ${input.journeyDate}`,
        `Seat(s): ${seatStr}`,
        'Ride Status: RIDE COMPLETED (Scan 2/2 Verified — Single-Use QR Closed)',
        '',
        'Please remember to collect all your luggage from the coach baggage bay.',
        'Thank you for travelling with Sagarika Express! Happy Journey · শুভ যাত্রা!',
        'Sagarika Express · Helpline: 1800-345-8420',
      ].join('\n');

  const html = renderCompactEmailHtml({
    accentBg: isBoarded ? '#047857' : '#1d4ed8',
    kicker: isBoarded
      ? 'Sagarika Express · Boarding Confirmed'
      : 'Sagarika Express · Ride Completed',
    title: isBoarded
      ? `Welcome Aboard (${input.from} → ${input.toCity})`
      : `Journey Completed (${input.from} → ${input.toCity})`,
    introHtml: isBoarded
      ? `Welcome aboard, <strong>${escapeHtml(passengerNames)}</strong>! Your ticket <strong>${escapeHtml(input.pnr)}</strong> is now marked <strong>Boarded</strong> on <strong>${escapeHtml(input.busName)}</strong>.`
      : `Thank you for travelling with us, <strong>${escapeHtml(passengerNames)}</strong>! Your journey under PNR <strong>${escapeHtml(input.pnr)}</strong> is now marked <strong>Ride Completed</strong>.`,
    summaryRows: [
      {
        label: 'Booking ID',
        valueHtml: `<span style="font-family:monospace;font-weight:700;">${escapeHtml(input.pnr)}</span>`,
      },
      {
        label: 'Route',
        valueHtml: `${escapeHtml(input.from)} → ${escapeHtml(input.toCity)}`,
      },
      {
        label: 'Coach',
        valueHtml: `${escapeHtml(input.busName)} (${escapeHtml(input.registrationNumber)})`,
      },
      {
        label: 'Journey',
        valueHtml: `${escapeHtml(input.journeyDate)} · ${escapeHtml(input.departureTime)}–${escapeHtml(input.arrivalTime)}`,
      },
      {
        label: 'Seats',
        valueHtml: `<span style="font-family:monospace;font-weight:700;color:#1d4ed8;">${escapeHtml(seatStr)}</span>`,
      },
      {
        label: 'Status',
        valueHtml: isBoarded
          ? '<span style="font-weight:700;color:#047857;">Boarded · Onboard Verified (1/2)</span>'
          : '<span style="font-weight:700;color:#1d4ed8;">Ride Complete · Drop-Off Verified (2/2)</span>',
      },
    ],
    detailTable:
      input.passengers.length > 0
        ? {
            headers: ['Seat', 'Passenger', 'Info'],
            colWidths: ['20%', '50%', '30%'],
            rowsHtml: passengerHtmlRows,
          }
        : undefined,
    footerNote: isBoarded
      ? 'Sit back and relax! You can order onboard food or track live GPS location from My Tickets. Happy Journey · শুভ যাত্রা!'
      : 'Please collect your luggage from the coach hold before leaving the terminal. We look forward to welcoming you again! শুভ যাত্রা!',
  });

  return { subject, text, html };
}

export interface DepartureReminderEmailInput {
  pnr: string;
  busName: string;
  serviceCode: string;
  registrationNumber: string;
  from: string;
  toCity: string;
  journeyDate: string;
  departureTime: string;
  arrivalTime: string;
  boardingPointName: string;
  seats: string[];
  passengers: {
    seatId: string;
    name: string;
    age: number;
    gender: string;
  }[];
}

/**
 * Builds a compact, mobile-safe 2-hour bus departure reminder email for passengers.
 */
export function buildDepartureReminderEmailContent(
  input: DepartureReminderEmailInput
): TicketEmailContent {
  const seatStr = input.seats.join(', ');
  const passengerNames =
    input.passengers.map((p) => p.name).filter(Boolean).join(', ') || 'Passenger';
  const passengerHtmlRows = buildCompactPassengerRowsHtml(input.passengers);
  const subject = `2-Hour Departure Reminder — ${input.from} → ${input.toCity} at ${input.departureTime} | PNR ${input.pnr}`;

  const text = [
    'Namaskar,',
    '',
    'Your Sagarika Express bus is scheduled to depart in about 2 hours!',
    'আপনার সাগরিকা এক্সপ্রেস বাসটি প্রায় ২ ঘণ্টা পর ছাড়বে — অনুগ্রহ করে সময়মতো বোর্ডিং পয়েন্টে পৌঁছান।',
    '',
    `Booking ID (PNR): ${input.pnr}`,
    `Passenger(s): ${passengerNames}`,
    `Route: ${input.from} -> ${input.toCity}`,
    `Coach: ${input.busName} (${input.serviceCode} · ${input.registrationNumber})`,
    `Journey Date: ${input.journeyDate}`,
    `Departure Time: ${input.departureTime} (Arrival: ${input.arrivalTime})`,
    `Boarding Point: ${input.boardingPointName}`,
    `Seat(s): ${seatStr}`,
    '',
    'Please carry your digital QR Boarding Pass from My Tickets and arrive 15 minutes early.',
    'Happy Journey · শুভ যাত্রা!',
    'Sagarika Express · Helpline: 1800-345-8420',
  ].join('\n');

  const html = renderCompactEmailHtml({
    accentBg: '#0f172a',
    kicker: 'Sagarika Express · 2-Hour Departure Reminder',
    title: `Bus Departs at ${input.departureTime} (${input.from} → ${input.toCity})`,
    introHtml: `Reminder for <strong>${escapeHtml(passengerNames)}</strong>: your coach <strong>${escapeHtml(input.busName)}</strong> departs shortly. Please reach <strong>${escapeHtml(input.boardingPointName)}</strong> at least 15 minutes early.`,
    summaryRows: [
      {
        label: 'Booking ID',
        valueHtml: `<span style="font-family:monospace;font-weight:700;">${escapeHtml(input.pnr)}</span>`,
      },
      {
        label: 'Route',
        valueHtml: `${escapeHtml(input.from)} → ${escapeHtml(input.toCity)}`,
      },
      {
        label: 'Departure',
        valueHtml: `<span style="font-family:monospace;font-weight:700;color:#1d4ed8;">${escapeHtml(input.journeyDate)} · ${escapeHtml(input.departureTime)}</span>`,
      },
      {
        label: 'Boarding',
        valueHtml: escapeHtml(input.boardingPointName),
      },
      {
        label: 'Coach',
        valueHtml: `${escapeHtml(input.busName)} (${escapeHtml(input.registrationNumber)})`,
      },
      {
        label: 'Seats',
        valueHtml: `<span style="font-family:monospace;font-weight:700;color:#047857;">${escapeHtml(seatStr)}</span>`,
      },
    ],
    detailTable:
      input.passengers.length > 0
        ? {
            headers: ['Seat', 'Passenger', 'Info'],
            colWidths: ['20%', '50%', '30%'],
            rowsHtml: passengerHtmlRows,
          }
        : undefined,
    footerNote:
      'Keep your QR Boarding Pass ready for conductor scan. Happy Journey · শুভ যাত্রা!',
  });

  return { subject, text, html };
}

/**
 * Pure builder for Brevo Transactional Email API v3 payload.
 * Ensures sanitized sender/recipient emails and header-safe sender name.
 */
export function buildBrevoEmailPayload(params: {
  senderName: string;
  senderEmail: string;
  toEmail: string;
  content: TicketEmailContent;
}): BrevoEmailPayload | null {
  const cleanSenderEmail = sanitizeEmailAddress(params.senderEmail);
  const cleanToEmail = sanitizeEmailAddress(params.toEmail);
  if (!cleanSenderEmail || !cleanToEmail) return null;

  const cleanSenderName =
    params.senderName.replace(/[\r\n\0]/g, ' ').trim().slice(0, 70) || 'Sagarika Express';

  return {
    sender: {
      name: cleanSenderName,
      email: cleanSenderEmail,
    },
    to: [{ email: cleanToEmail }],
    subject: params.content.subject.replace(/[\r\n]/g, ' ').trim().slice(0, 160),
    htmlContent: params.content.html,
    textContent: params.content.text,
  };
}

// ============================================================================
// Fast2SMS Owner-Confirmation SMS Service (Minimal Name + Confirmation Copy)
// ============================================================================

const INDIAN_MOBILE_PATTERN = /^[6-9][0-9]{9}$/;

/**
 * Builds the strictly minimal owner-confirmed SMS body:
 * "<Passenger Name>, your ticket booking confirmed by owner."
 * Contains ONLY the passenger name and confirmation line — no extra details.
 */
export function buildOwnerConfirmedSmsMessage(passengerName?: string): string {
  const cleanName = (passengerName ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  const displayName = cleanName || 'Passenger';
  return `${displayName}, your ticket booking confirmed by owner.`;
}

/**
 * Pure, unit-tested Fast2SMS Quick SMS (route: 'q') payload builder.
 * Validates a 10-digit Indian mobile number and constructs the minimal SMS text.
 */
export function buildFast2SmsPayload(params: {
  phone: string;
  passengerName?: string;
}): Fast2SmsPayload | null {
  const normalizedPhone = params.phone.replace(/\D/g, '').slice(-10);
  if (!INDIAN_MOBILE_PATTERN.test(normalizedPhone)) {
    return null;
  }
  return {
    route: 'q',
    message: buildOwnerConfirmedSmsMessage(params.passengerName),
    language: 'english',
    flash: 0,
    numbers: normalizedPhone,
  };
}

export function buildSmsMessage(
  booking: Pick<
    BookingRecord,
    'pnr' | 'from' | 'to' | 'journeyDate' | 'departureTime' | 'seats' | 'fare' | 'paymentMethod' | 'refundAmount'
  > & { passengers?: Array<{ name?: string }> },
  eventType: SmsEventType
): string {
  const primaryName = booking.passengers?.[0]?.name;
  if (eventType === 'confirmed') {
    return buildOwnerConfirmedSmsMessage(primaryName);
  }
  const seatStr = booking.seats.join(', ');
  if (eventType === 'cancelled') {
    const refund =
      typeof booking.refundAmount === 'number'
        ? booking.refundAmount
        : calculateRefundAmount(booking.fare.totalPayable, booking.paymentMethod);
    const refundText =
      booking.paymentMethod === 'cash'
        ? 'Cash booking cancelled (₹0 refund).'
        : `Refund of ${formatCurrencyINR(refund)} processed.`;
    return `Sagarika Express: Ticket CANCELLED. PNR ${booking.pnr} | Seats ${seatStr} released. ${refundText}`;
  }
  return `Sagarika Express: Booking received! PNR ${booking.pnr} | ${booking.from} to ${booking.to} on ${booking.journeyDate} (${booking.departureTime}) | Seats: ${seatStr}. Waiting for owner confirmation.`;
}

/**
 * Pure, deterministic builder for SMS gateway receipts (unit-tested).
 */
export function createMockSmsReceipt(
  booking: Pick<
    BookingRecord,
    'pnr' | 'contactPhone' | 'from' | 'to' | 'journeyDate' | 'departureTime' | 'seats' | 'fare' | 'paymentMethod' | 'refundAmount'
  > & { passengers?: Array<{ name?: string }> },
  eventType: SmsEventType,
  nowMs: number = Date.now()
): SmsDispatchReceipt {
  const tag = eventType === 'booked' ? 'BKG' : eventType === 'confirmed' ? 'CNF' : 'CXL';
  const pnrDigits = booking.pnr.replace(/[^0-9]/g, '').slice(-4) || '0000';
  const suffix = String(nowMs).slice(-4);
  return {
    refId: `SGK-SMS-${tag}-${pnrDigits}${suffix}`,
    phone: booking.contactPhone,
    senderId: 'FSTSMS',
    message: buildSmsMessage(booking, eventType),
    dispatchedAt: new Date(nowMs).toISOString(),
    eventType,
    deliveryMode: 'simulated',
  };
}

export async function dispatchMockSmsNotification(
  booking: Pick<
    BookingRecord,
    'pnr' | 'contactPhone' | 'from' | 'to' | 'journeyDate' | 'departureTime' | 'seats' | 'fare' | 'paymentMethod' | 'refundAmount'
  > & { passengers?: Array<{ name?: string }> },
  eventType: SmsEventType
): Promise<SmsDispatchReceipt> {
  await new Promise((resolve) => setTimeout(resolve, 140));
  return createMockSmsReceipt(booking, eventType, Date.now());
}

/**
 * Dispatches the short owner-confirmed SMS through server-side Fast2SMS proxy (/api/notifications/sms).
 * Sends strictly: "<Name>, your ticket booking confirmed by owner."
 */
export async function dispatchFast2SmsConfirmation(
  booking: Pick<BookingRecord, 'pnr' | 'contactPhone' | 'passengers'>
): Promise<SmsDispatchReceipt> {
  const primaryName = booking.passengers?.[0]?.name || 'Passenger';
  const fallbackMessage = buildOwnerConfirmedSmsMessage(primaryName);
  const normalizedPhone = booking.contactPhone.replace(/\D/g, '').slice(-10);

  try {
    const res = await fetch('/api/notifications/sms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pnr: booking.pnr,
        phone: normalizedPhone,
        passengerName: primaryName,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as Partial<SmsDispatchReceipt>;
      return {
        refId: typeof data.refId === 'string' && data.refId ? data.refId : `F2S-${Date.now().toString().slice(-6)}`,
        phone: typeof data.phone === 'string' && data.phone ? data.phone : normalizedPhone,
        senderId: typeof data.senderId === 'string' && data.senderId ? data.senderId : 'FSTSMS',
        message: typeof data.message === 'string' && data.message ? data.message : fallbackMessage,
        dispatchedAt: typeof data.dispatchedAt === 'string' ? data.dispatchedAt : new Date().toISOString(),
        eventType: 'confirmed',
        deliveryMode: data.deliveryMode === 'fast2sms' ? 'fast2sms' : 'simulated',
        providerNote: typeof data.providerNote === 'string' ? data.providerNote : undefined,
      };
    }
  } catch {
    // Graceful fallback if server route is temporarily unreachable
  }

  return {
    refId: `SGK-SMS-CNF-${booking.pnr.replace(/[^0-9]/g, '').slice(-4) || '0000'}${String(Date.now()).slice(-4)}`,
    phone: normalizedPhone,
    senderId: 'FSTSMS',
    message: fallbackMessage,
    dispatchedAt: new Date().toISOString(),
    eventType: 'confirmed',
    deliveryMode: 'simulated',
    providerNote: 'Fast2SMS server route unreachable; recorded local receipt.',
  };
}

// ============================================================================
// Automatic Server-Side Email Dispatch (Booked, Owner Confirm, Owner Cancel, Food Order)
// ============================================================================

export async function dispatchTicketEmailNotification(
  booking: BookingRecord,
  eventType: 'booked' | 'confirmed' | 'cancelled',
  explicitRefundAmount?: number
): Promise<EmailDispatchResult> {
  const refundAmount =
    typeof explicitRefundAmount === 'number'
      ? explicitRefundAmount
      : calculateRefundAmount(
          booking.fare.totalPayable,
          booking.paymentMethod,
          resolveCancellationInitiator(booking)
        );

  const payload = {
    to: booking.contactEmail,
    eventType,
    pnr: booking.pnr,
    busName: booking.busName,
    serviceCode: booking.serviceCode,
    from: booking.from,
    toCity: booking.to,
    journeyDate: booking.journeyDate,
    departureTime: booking.departureTime,
    arrivalTime: booking.arrivalTime,
    seats: booking.seats,
    passengers: booking.passengers,
    totalPayable: booking.fare.totalPayable,
    paymentDetailLabel: booking.paymentDetailLabel,
    paymentMethod: booking.paymentMethod,
    refundAmount,
  };

  try {
    const res = await fetch('/api/notifications/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const data = (await res.json()) as EmailDispatchResult;
      return data;
    }
  } catch {
    // Fall back cleanly if API route is temporarily unreachable
  }

  const fallbackTag =
    eventType === 'booked' ? 'BKG' : eventType === 'confirmed' ? 'CNF' : 'CXL';
  const content = buildTicketEmailContent({
    eventType,
    pnr: booking.pnr,
    busName: booking.busName,
    serviceCode: booking.serviceCode,
    from: booking.from,
    toCity: booking.to,
    journeyDate: booking.journeyDate,
    departureTime: booking.departureTime,
    arrivalTime: booking.arrivalTime,
    seats: booking.seats,
    passengers: booking.passengers,
    totalPayable: booking.fare.totalPayable,
    paymentDetailLabel: booking.paymentDetailLabel,
    paymentMethod: booking.paymentMethod,
    refundAmount,
  });

  return {
    ok: true,
    deliveryMode: 'simulated',
    recipient: booking.contactEmail,
    eventType,
    messageId: `MAIL-${fallbackTag}-${String(Date.now()).slice(-7)}`,
    subject: content.subject,
    sentAt: new Date().toISOString(),
  };
}

/**
 * Triggers an immediate server-side email alert to the operator (BREVO_SENDER_EMAIL)
 * whenever a new bus ticket booking is created.
 */
export async function dispatchOperatorNewBookingAlert(
  booking: BookingRecord
): Promise<EmailDispatchResult | null> {
  const payload = {
    pnr: booking.pnr,
    busName: booking.busName,
    serviceCode: booking.serviceCode,
    registrationNumber: booking.registrationNumber,
    from: booking.from,
    toCity: booking.to,
    journeyDate: booking.journeyDate,
    departureTime: booking.departureTime,
    arrivalTime: booking.arrivalTime,
    seats: booking.seats,
    passengers: booking.passengers,
    contactPhone: booking.contactPhone,
    contactEmail: booking.contactEmail,
    totalPayable: booking.fare.totalPayable,
    paymentDetailLabel: booking.paymentDetailLabel,
    paymentMethod: booking.paymentMethod,
  };

  try {
    const res = await fetch('/api/notifications/owner-booking-alert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      return (await res.json()) as EmailDispatchResult;
    }
  } catch {
    // Non-blocking: never fail a confirmed booking save if email server is unreachable
  }
  return null;
}

/**
 * Automatically dispatches Brevo email notification when an onboard food order is placed:
 * - Always notifies the bus owner (BREVO_SENDER_EMAIL)
 * - Also emails a compact food receipt to the passenger when passengerEmail is available.
 */
export async function dispatchFoodOrderEmailNotification(
  order: FoodOrderRecord,
  passengerEmail?: string
): Promise<FoodOrderEmailDispatchResponse | null> {
  const payload = {
    orderId: order.orderId,
    ...(order.pnr ? { pnr: order.pnr } : {}),
    passengerName: order.passengerName,
    passengerPhone: order.passengerPhone,
    ...(passengerEmail?.trim() ? { passengerEmail: passengerEmail.trim() } : {}),
    seatNumber: order.seatNumber,
    busNumber: order.busNumber,
    busName: order.busName,
    journeyDate: order.journeyDate,
    items: order.items,
    totalAmount: order.totalAmount,
    paymentMethod: order.paymentMethod ?? 'cash',
    ...(order.upiRef ? { upiRef: order.upiRef } : {}),
    ...(order.notes ? { notes: order.notes } : {}),
  };

  try {
    const res = await fetch('/api/notifications/food-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      return (await res.json()) as FoodOrderEmailDispatchResponse;
    }
  } catch {
    // Non-blocking: never fail a saved food order if email server is unreachable
  }
  return null;
}

/**
 * Automatically dispatches a Brevo email to the passenger when the bus owner
 * marks their onboard food order as Delivered.
 */
export async function dispatchFoodDeliveredEmailNotification(
  order: FoodOrderRecord,
  passengerEmail?: string
): Promise<EmailDispatchResult | null> {
  const targetEmail = sanitizeEmailAddress(passengerEmail || order.passengerEmail || '');
  if (!targetEmail) return null;

  const payload = {
    to: targetEmail,
    orderId: order.orderId,
    ...(order.pnr ? { pnr: order.pnr } : {}),
    passengerName: order.passengerName,
    passengerPhone: order.passengerPhone,
    seatNumber: order.seatNumber,
    busNumber: order.busNumber,
    busName: order.busName,
    journeyDate: order.journeyDate,
    items: order.items,
    totalAmount: order.totalAmount,
    deliveredAt: new Date().toISOString(),
  };

  try {
    const res = await fetch('/api/notifications/food-delivered', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      return (await res.json()) as EmailDispatchResult;
    }
  } catch {
    // Non-blocking fallback
  }

  return {
    ok: true,
    deliveryMode: 'simulated',
    provider: 'simulated',
    recipient: targetEmail,
    eventType: 'food_order_delivered',
    messageId: `MAIL-FDLV-${String(Date.now()).slice(-7)}`,
    subject: `Sagarika Express — Food Order Delivered to Seat ${order.seatNumber} | ${order.orderId}`,
    sentAt: new Date().toISOString(),
  };
}

/**
 * Automatically dispatches a Brevo email to the passenger when their ticket
 * is marked Boarded (Scan 1/2) or Ride Complete (Scan 2/2).
 */
export async function dispatchRideStatusEmailNotification(
  booking: BookingRecord,
  rideEvent: 'boarded' | 'completed'
): Promise<EmailDispatchResult | null> {
  const targetEmail = sanitizeEmailAddress(booking.contactEmail);
  if (!targetEmail) return null;

  const payload = {
    to: targetEmail,
    rideEvent,
    pnr: booking.pnr,
    busName: booking.busName,
    serviceCode: booking.serviceCode,
    registrationNumber: booking.registrationNumber,
    from: booking.from,
    toCity: booking.to,
    journeyDate: booking.journeyDate,
    departureTime: booking.departureTime,
    arrivalTime: booking.arrivalTime,
    seats: booking.seats,
    passengers: booking.passengers,
    eventAt: new Date().toISOString(),
  };

  try {
    const res = await fetch('/api/notifications/ride-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      return (await res.json()) as EmailDispatchResult;
    }
  } catch {
    // Non-blocking fallback
  }

  return {
    ok: true,
    deliveryMode: 'simulated',
    provider: 'simulated',
    recipient: targetEmail,
    eventType: rideEvent === 'boarded' ? 'ride_boarded' : 'ride_completed',
    messageId: `MAIL-${rideEvent === 'boarded' ? 'BRD' : 'CMP'}-${String(Date.now()).slice(-7)}`,
    subject:
      rideEvent === 'boarded'
        ? `Sagarika Express — Boarding Confirmed | PNR ${booking.pnr}`
        : `Sagarika Express — Ride Completed | PNR ${booking.pnr}`,
    sentAt: new Date().toISOString(),
  };
}

// ============================================================================
// Owner WhatsApp Confirmation Notification (From Owner 9547048385 -> Passenger)
// ============================================================================

export const OWNER_WHATSAPP_NUMBER = '9547048385';

export interface WhatsAppDispatchResult {
  ok: boolean;
  deliveryMode: 'api' | 'wa_me_link';
  ownerWhatsApp: string;
  passengerWhatsApp: string;
  pnr: string;
  message: string;
  waMeUrl: string;
  messageId?: string;
  sentAt: string;
}

export interface WhatsAppTicketMessageInput {
  pnr: string;
  busName: string;
  serviceCode: string;
  registrationNumber?: string;
  from: string;
  to: string;
  journeyDate: string;
  departureTime: string;
  arrivalTime: string;
  seats: string[];
  passengers: { seatId: string; name: string }[];
  totalPayable: number;
  paymentDetailLabel: string;
  ownerWhatsApp?: string;
}

/**
 * Builds a clean, mobile-friendly bilingual WhatsApp ticket confirmation message
 * sent from Sagarika Express Owner WhatsApp (+91 9547048385) to the passenger.
 */
export function buildWhatsAppConfirmationMessage(
  input: WhatsAppTicketMessageInput
): string {
  const ownerNum = (input.ownerWhatsApp || OWNER_WHATSAPP_NUMBER).replace(/\D/g, '').slice(-10) || OWNER_WHATSAPP_NUMBER;
  const passengerNames =
    input.passengers.map((p) => p.name.trim()).filter(Boolean).join(', ') || 'Passenger';
  const seatsStr = input.seats.join(', ');
  const busLine = input.registrationNumber
    ? `${input.busName} (${input.serviceCode} · ${input.registrationNumber})`
    : `${input.busName} (${input.serviceCode})`;

  return [
    '*Sagarika Express — Ticket Confirmed*',
    'আপনার সাগরিকা এক্সপ্রেস বাস টিকিটটি কনফার্ম করা হয়েছে।',
    '',
    `Booking ID (PNR): *${input.pnr}*`,
    `Passenger: ${passengerNames}`,
    `Route: ${input.from} → ${input.to}`,
    `Coach: ${busLine}`,
    `Journey: ${input.journeyDate} · ${input.departureTime} – ${input.arrivalTime}`,
    `Seat(s): *${seatsStr}*`,
    `Fare: *${formatCurrencyINR(input.totalPayable)}* (${input.paymentDetailLabel})`,
    '',
    'Your QR Boarding Pass is now unlocked under *My Tickets* on the Sagarika Express website.',
    `Owner WhatsApp Desk: +91 ${ownerNum}`,
  ].join('\n');
}

/**
 * Builds a verified https://wa.me/91<10-digit-phone>?text=... URL for sending
 * the confirmation message directly from the owner's WhatsApp app.
 */
export function buildWhatsAppShareUrl(passengerPhone: string, message: string): string | null {
  const digits = String(passengerPhone).replace(/\D/g, '').slice(-10);
  if (!/^[6-9][0-9]{9}$/.test(digits)) return null;
  return `https://wa.me/91${digits}?text=${encodeURIComponent(message)}`;
}

/**
 * Dispatches owner ticket confirmation to the passenger's WhatsApp via backend
 * Meta WhatsApp Cloud API (if configured) or returns a ready 1-tap wa.me link
 * from the owner's WhatsApp number (9547048385).
 */
export async function dispatchOwnerWhatsAppConfirmation(
  booking: BookingRecord
): Promise<WhatsAppDispatchResult> {
  const message = buildWhatsAppConfirmationMessage({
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
  });
  const fallbackUrl =
    buildWhatsAppShareUrl(booking.contactPhone, message) ??
    `https://wa.me/91${booking.contactPhone.replace(/\D/g, '').slice(-10)}`;

  try {
    const res = await fetch('/api/notifications/whatsapp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pnr: booking.pnr,
        passengerPhone: booking.contactPhone,
        busName: booking.busName,
        serviceCode: booking.serviceCode,
        registrationNumber: booking.registrationNumber,
        from: booking.from,
        toCity: booking.to,
        journeyDate: booking.journeyDate,
        departureTime: booking.departureTime,
        arrivalTime: booking.arrivalTime,
        seats: booking.seats,
        passengers: booking.passengers,
        totalPayable: booking.fare.totalPayable,
        paymentDetailLabel: booking.paymentDetailLabel,
      }),
    });
    if (res.ok) {
      return (await res.json()) as WhatsAppDispatchResult;
    }
  } catch {
    // Fall back cleanly to direct wa.me link
  }

  return {
    ok: true,
    deliveryMode: 'wa_me_link',
    ownerWhatsApp: OWNER_WHATSAPP_NUMBER,
    passengerWhatsApp: booking.contactPhone.replace(/\D/g, '').slice(-10),
    pnr: booking.pnr,
    message,
    waMeUrl: fallbackUrl,
    sentAt: new Date().toISOString(),
  };
}

