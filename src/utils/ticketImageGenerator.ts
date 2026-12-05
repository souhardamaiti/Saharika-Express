import QRCode from 'qrcode';
import { BookingRecord } from '../types/booking';
import { formatCurrencyINR } from './bookingLogic';
import { buildTicketQrPayload } from './qrRideLogic';

/**
 * Generates a high-resolution PNG boarding pass image (with embedded QR code,
 * route timings, passenger list, and CONFIRMED / CANCELLED status banner) and
 * downloads it directly to the user's phone or computer files.
 */
export async function downloadTicketAsPng(booking: BookingRecord): Promise<void> {
  const width = 1000;
  const passengerBlockHeight = Math.max(1, booking.passengers.length) * 52;
  const height = 1036 + passengerBlockHeight;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable.');
  }

  const isCancelled = booking.status === 'cancelled';

  // Background canvas
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, width, height);

  // Outer Ticket Card
  const pad = 36;
  const cardX = pad;
  const cardY = pad;
  const cardW = width - pad * 2;
  const cardH = height - pad * 2;

  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 20);
  ctx.fill();
  ctx.stroke();

  // Top Header Band
  const headerH = 136;
  ctx.fillStyle = isCancelled ? '#991B1B' : '#1D4ED8';
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, headerH, [20, 20, 0, 0]);
  ctx.fill();

  // Brand Title
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 34px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('SAGARIKA EXPRESS', cardX + 36, cardY + 56);

  ctx.fillStyle = isCancelled ? '#FECACA' : '#DBEAFE';
  ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    isCancelled
      ? 'CANCELLED BUS E-TICKET · REFUND RECEIPT'
      : 'CONFIRMED DIGITAL BOARDING PASS',
    cardX + 36,
    cardY + 94
  );

  // PNR Box on Right of Header
  ctx.textAlign = 'right';
  ctx.fillStyle = isCancelled ? '#FECACA' : '#BFDBFE';
  ctx.font = '600 15px "JetBrains Mono", monospace';
  ctx.fillText('PNR NUMBER', cardX + cardW - 36, cardY + 48);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 32px "JetBrains Mono", monospace';
  ctx.fillText(booking.pnr, cardX + cardW - 36, cardY + 90);
  ctx.textAlign = 'left';

  // Route & Schedule Section + QR Code
  let cursorY = cardY + headerH + 46;

  // Left side details (width 590)
  ctx.fillStyle = '#64748B';
  ctx.font = '600 15px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('FROM', cardX + 36, cursorY);
  ctx.fillText('TO', cardX + 330, cursorY);

  cursorY += 34;
  ctx.fillStyle = '#0F172A';
  ctx.font = '800 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(booking.from.slice(0, 22), cardX + 36, cursorY);
  ctx.fillText(booking.to.slice(0, 22), cardX + 330, cursorY);

  cursorY += 32;
  ctx.fillStyle = isCancelled ? '#B91C1C' : '#1D4ED8';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText(booking.departureTime, cardX + 36, cursorY);
  ctx.fillStyle = '#334155';
  ctx.fillText(booking.arrivalTime, cardX + 330, cursorY);

  cursorY += 26;
  ctx.fillStyle = '#475569';
  ctx.font = '500 15px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(booking.boardingPoint.name.slice(0, 32), cardX + 36, cursorY);
  ctx.fillText(booking.droppingPoint.name.slice(0, 32), cardX + 330, cursorY);

  cursorY += 42;
  ctx.fillStyle = '#64748B';
  ctx.font = '600 14px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('JOURNEY DATE', cardX + 36, cursorY);
  ctx.fillText('COACH & BUS NUMBER', cardX + 220, cursorY);

  cursorY += 28;
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText(booking.journeyDate, cardX + 36, cursorY);
  ctx.font = '700 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `${booking.serviceCode} · ${booking.registrationNumber}`,
    cardX + 220,
    cursorY
  );

  cursorY += 28;
  ctx.fillStyle = '#475569';
  ctx.font = '500 15px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`${booking.busName} (${booking.categoryLabel})`, cardX + 36, cursorY);

  // Embedded Real ISO-Standard High-Contrast Scannable QR Code on Right
  const qrPayload = buildTicketQrPayload(booking);
  const qrObj = QRCode.create(qrPayload, { errorCorrectionLevel: 'M' });
  const qrModules = qrObj.modules;
  const qrCount = qrModules.size;
  const qrPixelSize = 216;
  const qrBoxX = cardX + cardW - qrPixelSize - 44;
  const qrBoxY = cardY + headerH + 34;

  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(qrBoxX - 16, qrBoxY - 16, qrPixelSize + 32, qrPixelSize + 32, 14);
  ctx.fill();
  ctx.stroke();

  const cellSize = qrPixelSize / qrCount;
  ctx.fillStyle = '#0F172A';
  for (let r = 0; r < qrCount; r++) {
    for (let c = 0; c < qrCount; c++) {
      if (qrModules.get(r, c)) {
        ctx.fillRect(
          Math.floor(qrBoxX + c * cellSize),
          Math.floor(qrBoxY + r * cellSize),
          Math.ceil(cellSize),
          Math.ceil(cellSize)
        );
      }
    }
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#334155';
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.fillText(
    `SEATS: ${booking.seats.join(', ')}`,
    qrBoxX + qrPixelSize / 2,
    qrBoxY + qrPixelSize + 36
  );
  ctx.fillStyle = '#64748B';
  ctx.font = '500 13px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    isCancelled ? 'VOID / CANCELLED QR' : 'SCAN AT BOARDING',
    qrBoxX + qrPixelSize / 2,
    qrBoxY + qrPixelSize + 58
  );
  ctx.textAlign = 'left';

  // Horizontal Divider
  cursorY = Math.max(cursorY + 54, qrBoxY + qrPixelSize + 84);
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(cardX + 36, cursorY);
  ctx.lineTo(cardX + cardW - 36, cursorY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Passenger Manifest Section
  cursorY += 40;
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`PASSENGER DETAILS (${booking.passengers.length})`, cardX + 36, cursorY);

  cursorY += 20;
  for (const p of booking.passengers) {
    ctx.fillStyle = '#F8FAFC';
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(cardX + 36, cursorY, cardW - 72, 44, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isCancelled ? '#B91C1C' : '#1D4ED8';
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.fillText(`Seat ${p.seatId}`, cardX + 54, cursorY + 29);

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 18px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(p.name, cardX + 185, cursorY + 29);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#475569';
    ctx.font = '600 16px "JetBrains Mono", monospace';
    ctx.fillText(`${p.age} yrs · ${p.gender}`, cardX + cardW - 54, cursorY + 29);
    ctx.textAlign = 'left';

    cursorY += 52;
  }

  // Payment & Fare Summary Box
  cursorY += 24;
  ctx.fillStyle = isCancelled ? '#FEF2F2' : '#F8FAFC';
  ctx.strokeStyle = isCancelled ? '#FECACA' : '#E2E8F0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(cardX + 36, cursorY, cardW - 72, 180, 14);
  ctx.fill();
  ctx.stroke();

  const payY = cursorY + 36;
  ctx.fillStyle = '#475569';
  ctx.font = '600 15px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`Payment Method: ${booking.paymentDetailLabel}`, cardX + 60, payY);
  ctx.fillText(`Transaction Ref: ${booking.transactionId}`, cardX + 60, payY + 30);
  ctx.fillText(
    `Contact: ${booking.contactPhone} · ${booking.contactEmail}`,
    cardX + 60,
    payY + 60
  );
  ctx.fillText(
    `Status: ${isCancelled ? 'CANCELLED BY OWNER' : 'CONFIRMED BY OWNER'}`,
    cardX + 60,
    payY + 95
  );
  if (isCancelled && booking.cancelledAt) {
    ctx.fillStyle = '#B91C1C';
    ctx.font = '700 16px "JetBrains Mono", monospace';
    const refundText =
      booking.paymentMethod === 'cash'
        ? 'Refund: ₹0 (Cash at Boarding Cancelled)'
        : `Refund Processed: ${formatCurrencyINR(booking.refundAmount ?? 0)}`;
    ctx.fillText(refundText, cardX + 60, payY + 126);
  }

  // Right side Fare Numbers
  ctx.textAlign = 'right';
  ctx.fillStyle = '#475569';
  ctx.font = '600 16px "JetBrains Mono", monospace';
  ctx.fillText(
    `Base Fare: ${formatCurrencyINR(booking.fare.baseFare)}`,
    cardX + cardW - 60,
    payY
  );
  ctx.fillText(
    `GST (5%): ${formatCurrencyINR(booking.fare.gstAmount)}`,
    cardX + cardW - 60,
    payY + 30
  );
  ctx.fillStyle = '#0F172A';
  ctx.font = '800 24px "JetBrains Mono", monospace';
  ctx.fillText(
    `Total: ${formatCurrencyINR(booking.fare.totalPayable)}`,
    cardX + cardW - 60,
    payY + 76
  );
  ctx.textAlign = 'left';

  // Happy Journey Footer Strip
  const happyBoxY = cardY + cardH - 102;
  ctx.fillStyle = isCancelled ? '#FEF2F2' : '#EFF6FF';
  ctx.strokeStyle = isCancelled ? '#FECACA' : '#BFDBFE';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(cardX + 36, happyBoxY, cardW - 72, 46, 12);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = isCancelled ? '#B91C1C' : '#1D4ED8';
  ctx.font = '800 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Happy Journey  ·  শুভ যাত্রা', cardX + cardW / 2, happyBoxY + 30);
  ctx.textAlign = 'left';

  // Helpline Footer
  const footerY = cardY + cardH - 26;
  ctx.fillStyle = '#64748B';
  ctx.font = '500 14px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    'Sagarika Express · Esplanade Bus Terminus, Kolkata · 24×7 Helpline: 1800-345-8420',
    cardX + 36,
    footerY
  );

  // Export PNG Blob and trigger file download
  const blob: Blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Failed to generate ticket PNG image.'));
    }, 'image/png');
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = isCancelled
    ? `Sagarika-Cancelled-Ticket-${booking.pnr}.png`
    : `Sagarika-Ticket-${booking.pnr}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
