import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { BookingRecord } from '../types/booking';
import { buildTicketQrPayload } from './qrRideLogic';

export interface PdfReceiptSummary {
  fileName: string;
  headerTitle: string;
  statusText: string;
  pnr: string;
  transactionId: string;
  routeText: string;
  coachText: string;
  scheduleText: string;
  boardingText: string;
  droppingText: string;
  contactText: string;
  paymentText: string;
  lineItems: Array<{ label: string; amountFormatted: string }>;
  totalFormatted: string;
  passengers: Array<{ seatId: string; name: string; meta: string }>;
  luggageSummary: string;
  qrPayload: string;
}

function formatInrAscii(amount: number): string {
  return `INR ${Math.max(0, Math.round(amount)).toLocaleString('en-IN')}`;
}

/**
 * Pure builder for structured PDF receipt content (unit-testable without DOM/browser).
 */
export function buildReceiptLineItems(booking: BookingRecord): PdfReceiptSummary {
  const seatCount = booking.fare.seatCount || booking.seats.length;
  const lineItems: Array<{ label: string; amountFormatted: string }> = [
    {
      label: `Base Fare (${seatCount} seat${seatCount > 1 ? 's' : ''}: ${booking.seats.join(', ')})`,
      amountFormatted: formatInrAscii(booking.fare.baseFare),
    },
    {
      label: 'GST (5% Statutory Tax)',
      amountFormatted: formatInrAscii(booking.fare.gstAmount),
    },
    {
      label: 'Convenience / Platform Fee',
      amountFormatted: formatInrAscii(booking.fare.convenienceFee),
    },
  ];

  const luggageTags = booking.luggageTags ?? [];
  const luggageSummary =
    luggageTags.length > 0
      ? luggageTags.map((bag) => `${bag.tagCode}${bag.label ? ` (${bag.label})` : ''} [${bag.status.replace('_', ' ')}]`).join(', ')
      : 'No luggage tags registered';

  return {
    fileName: `Sagarika-Express-Receipt-${booking.pnr}.pdf`,
    headerTitle: 'SAGARIKA EXPRESS — CONFIRMED E-TICKET RECEIPT',
    statusText: 'CONFIRMED · VALID FOR BOARDING',
    pnr: booking.pnr,
    transactionId: booking.transactionId,
    routeText: `${booking.from}  ->  ${booking.to}`,
    coachText: `${booking.busName} (${booking.serviceCode} | ${booking.registrationNumber})`,
    scheduleText: `Date: ${booking.journeyDate}  |  Departure: ${booking.departureTime}  |  Arrival: ${booking.arrivalTime}`,
    boardingText: `${booking.boardingPoint.name} (${booking.boardingPoint.time}) — ${booking.boardingPoint.landmark}`,
    droppingText: `${booking.droppingPoint.name} (${booking.droppingPoint.time}) — ${booking.droppingPoint.landmark}`,
    contactText: `+91 ${booking.contactPhone}  |  ${booking.contactEmail}`,
    paymentText: booking.paymentDetailLabel,
    lineItems,
    totalFormatted: formatInrAscii(booking.fare.totalPayable),
    passengers: booking.passengers.map((p) => ({
      seatId: p.seatId,
      name: p.name,
      meta: `${p.age} yrs · ${p.gender}`,
    })),
    luggageSummary,
    qrPayload: buildTicketQrPayload(booking),
  };
}

/**
 * Generates and downloads an official A4 PDF receipt with embedded QR code
 * for a confirmed Sagarika Express booking.
 */
export async function downloadBookingReceiptPdf(booking: BookingRecord): Promise<string> {
  if (booking.status !== 'confirmed') {
    throw new Error('PDF receipt download is available only for confirmed bookings.');
  }

  const summary = buildReceiptLineItems(booking);
  const qrDataUrl = await QRCode.toDataURL(summary.qrPayload, {
    width: 240,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const marginX = 16;
  const contentWidth = pageWidth - marginX * 2;

  // Cobalt Header Band
  pdf.setFillColor(29, 78, 216); // #1D4ED8
  pdf.rect(0, 0, pageWidth, 34, 'F');

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(17);
  pdf.text('SAGARIKA EXPRESS', marginX, 14);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.text('Official Confirmed Bus Ticket & Payment Receipt', marginX, 21);
  pdf.text('Kolkata Esplanade Terminus  |  24x7 Helpline: 1800-345-8420', marginX, 27);

  // Confirmed Status Box on Header Right
  pdf.setFillColor(4, 120, 87); // #047857
  pdf.roundedRect(pageWidth - marginX - 54, 9, 54, 15, 2, 2, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.text('STATUS: CONFIRMED', pageWidth - marginX - 27, 15.5, { align: 'center' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.text(`PNR: ${summary.pnr}`, pageWidth - marginX - 27, 21, { align: 'center' });

  // Route & QR Top Card
  let y = 44;
  pdf.setDrawColor(203, 213, 225);
  pdf.setFillColor(248, 250, 252);
  pdf.roundedRect(marginX, y, contentWidth, 48, 3, 3, 'FD');

  // Left side details inside card
  pdf.setTextColor(100, 116, 139);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.text('JOURNEY CORRIDOR', marginX + 6, y + 8);

  pdf.setTextColor(15, 23, 42);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(13.5);
  pdf.text(summary.routeText, marginX + 6, y + 16);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.setTextColor(51, 65, 85);
  pdf.text(summary.scheduleText, marginX + 6, y + 23.5);
  pdf.text(`Coach: ${summary.coachText}`, marginX + 6, y + 30);
  pdf.text(`Transaction Ref: ${summary.transactionId}`, marginX + 6, y + 36.5);
  pdf.text(`Booked On: ${booking.bookedAt.slice(0, 16).replace('T', ' ')} UTC`, marginX + 6, y + 43);

  // QR Image on Right of Card
  const qrSize = 36;
  const qrX = pageWidth - marginX - qrSize - 6;
  const qrY = y + 4;
  pdf.setFillColor(255, 255, 255);
  pdf.roundedRect(qrX - 1.5, qrY - 1.5, qrSize + 3, qrSize + 3, 1.5, 1.5, 'F');
  pdf.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7);
  pdf.setTextColor(29, 78, 216);
  pdf.text(`SEATS: ${booking.seats.join(', ')}`, qrX + qrSize / 2, qrY + qrSize + 4.5, {
    align: 'center',
  });

  // Boarding & Dropping Points
  y += 56;
  pdf.setDrawColor(226, 232, 240);
  pdf.setFillColor(255, 255, 255);
  pdf.roundedRect(marginX, y, contentWidth, 26, 2.5, 2.5, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(29, 78, 216);
  pdf.text('BOARDING POINT', marginX + 6, y + 7);
  pdf.text('DROPPING POINT', marginX + contentWidth / 2 + 4, y + 7);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text(
    `${booking.boardingPoint.name} (${booking.boardingPoint.time})`,
    marginX + 6,
    y + 13.5,
    { maxWidth: contentWidth / 2 - 10 }
  );
  pdf.text(
    `${booking.droppingPoint.name} (${booking.droppingPoint.time})`,
    marginX + contentWidth / 2 + 4,
    y + 13.5,
    { maxWidth: contentWidth / 2 - 10 }
  );

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(100, 116, 139);
  pdf.text(booking.boardingPoint.landmark, marginX + 6, y + 21, {
    maxWidth: contentWidth / 2 - 10,
  });
  pdf.text(booking.droppingPoint.landmark, marginX + contentWidth / 2 + 4, y + 21, {
    maxWidth: contentWidth / 2 - 10,
  });

  // Passenger Manifest Table
  y += 34;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.setTextColor(15, 23, 42);
  pdf.text(`Passenger Manifest (${summary.passengers.length})`, marginX, y);

  y += 4;
  pdf.setFillColor(241, 245, 249);
  pdf.rect(marginX, y, contentWidth, 8, 'F');
  pdf.setFontSize(8.5);
  pdf.setTextColor(51, 65, 85);
  pdf.text('SEAT', marginX + 4, y + 5.5);
  pdf.text('PASSENGER NAME', marginX + 26, y + 5.5);
  pdf.text('AGE / GENDER', pageWidth - marginX - 4, y + 5.5, { align: 'right' });

  y += 8;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  for (const p of summary.passengers) {
    pdf.setDrawColor(226, 232, 240);
    pdf.line(marginX, y + 8, marginX + contentWidth, y + 8);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(29, 78, 216);
    pdf.text(p.seatId, marginX + 4, y + 5.5);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(15, 23, 42);
    pdf.text(p.name, marginX + 26, y + 5.5);
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(71, 85, 105);
    pdf.text(p.meta, pageWidth - marginX - 4, y + 5.5, { align: 'right' });
    y += 8;
  }

  // Fare Breakdown Box
  y += 8;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.setTextColor(15, 23, 42);
  pdf.text('Fare & Payment Breakdown', marginX, y);

  y += 4;
  const fareBoxHeight = summary.lineItems.length * 7 + 18;
  pdf.setDrawColor(203, 213, 225);
  pdf.setFillColor(248, 250, 252);
  pdf.roundedRect(marginX, y, contentWidth, fareBoxHeight, 2.5, 2.5, 'FD');

  let fy = y + 7;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  for (const item of summary.lineItems) {
    pdf.setTextColor(71, 85, 105);
    pdf.text(item.label, marginX + 6, fy);
    pdf.setTextColor(15, 23, 42);
    pdf.text(item.amountFormatted, pageWidth - marginX - 6, fy, { align: 'right' });
    fy += 7;
  }

  pdf.setDrawColor(203, 213, 225);
  pdf.line(marginX + 5, fy - 2.5, pageWidth - marginX - 5, fy - 2.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(4, 120, 87);
  pdf.text('TOTAL PAID', marginX + 6, fy + 4.5);
  pdf.text(summary.totalFormatted, pageWidth - marginX - 6, fy + 4.5, { align: 'right' });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(100, 116, 139);
  pdf.text(`Payment Mode: ${summary.paymentText}`, marginX + 6, fy + 10);

  // Contact & Luggage Metadata
  y += fareBoxHeight + 8;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(51, 65, 85);
  pdf.text('Passenger Contact & Registered Luggage', marginX, y);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(71, 85, 105);
  pdf.text(`Contact: ${summary.contactText}`, marginX, y + 5.5);
  pdf.text(`Luggage Tags: ${summary.luggageSummary}`, marginX, y + 11, {
    maxWidth: contentWidth,
  });

  // Important Boarding Instructions
  y += 22;
  pdf.setDrawColor(191, 219, 254);
  pdf.setFillColor(239, 246, 255);
  pdf.roundedRect(marginX, y, contentWidth, 24, 2.5, 2.5, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9.5);
  pdf.setTextColor(30, 64, 175);
  pdf.text('Happy Journey  |  Shubho Jatra — Sagarika Express', marginX + 6, y + 8);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(51, 65, 85);
  pdf.text(
    '1. Please arrive at your boarding point 15 minutes before scheduled departure.',
    marginX + 6,
    y + 14
  );
  pdf.text(
    '2. Present this PDF receipt or QR Boarding Pass on your phone for conductor scan (1 valid ride).',
    marginX + 6,
    y + 19.5
  );

  // Footer
  pdf.setFontSize(7.5);
  pdf.setTextColor(148, 163, 184);
  pdf.text(
    `Generated by Sagarika Express Digital Ticketing  |  PNR ${summary.pnr}  |  Helpline 1800-345-8420`,
    pageWidth / 2,
    286,
    { align: 'center' }
  );

  pdf.save(summary.fileName);
  return summary.fileName;
}
