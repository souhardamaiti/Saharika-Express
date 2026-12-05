import test from 'node:test';
import assert from 'node:assert/strict';
import { BUS_FLEET } from '../data/fleetData';
import {
  buildUpiPaymentUri,
  calculateFare,
  calculateRefundAmount,
  canDownloadTicket,
  canPassengerRequestCancel,
  filterAndSortBuses,
  formatCardExpiry,
  formatCardNumber,
  generatePnr,
  generateQrMatrix,
  getAvailableSeatCount,
  getAvailableSeatsByPreference,
  getRefundSummaryDetails,
  matchesSeatPreference,
  MERCHANT_UPI_ID,
  pickBestSeatForPreference,
  resolveCancellationInitiator,
  toggleSeatSelection,
  validatePassengerForm,
  validatePaymentInput,
  verifyOwnerCredentials,
} from './bookingLogic';
import {
  computeDepartureTimestampMs,
  evaluateDepartureReminderWindow,
  formatCountdownShort,
} from './departureReminder';
import { buildDepartureReminderEmailContent } from './notificationService';
import {
  buildSharedTripUrl,
  decodeSharedTripPayload,
  encodeSharedTripPayload,
} from './tripShare';
import { buildPostBookingVoiceMessage } from './voiceAnnouncement';

test('all buses start with 100% empty seats (zero pre-booked seats)', () => {
  for (const bus of BUS_FLEET) {
    assert.equal(bus.defaultBookedSeats.length, 0);
    assert.equal(getAvailableSeatCount(bus, '2026-11-25', {}), bus.seats.length);
  }
});

test('calculateFare computes base fare, 5% GST, zero convenience fee, and sleeper berth delta', () => {
  const sleeperBus = BUS_FLEET.find((b) => b.category === 'ac-sleeper');
  assert.ok(sleeperBus);
  const result = calculateFare(sleeperBus.baseFare, ['L1', 'L2'], sleeperBus.seats);
  const expectedBase = sleeperBus.baseFare * 2 + 60;
  const expectedGst = Math.round(expectedBase * 0.05);
  assert.equal(result.seatCount, 2);
  assert.equal(result.baseFare, expectedBase);
  assert.equal(result.gstAmount, expectedGst);
  assert.equal(result.convenienceFee, 0);
  assert.equal(result.totalPayable, expectedBase + expectedGst);
});

test('toggleSeatSelection blocks already booked seats and enforces max 6 seats cap', () => {
  const booked = ['A3', 'A4'];
  const blocked = toggleSeatSelection([], 'A3', booked);
  assert.deepEqual(blocked.selected, []);
  assert.ok(blocked.error);

  const added = toggleSeatSelection(['A1'], 'A2', booked);
  assert.deepEqual(added.selected, ['A1', 'A2']);
  assert.equal(added.error, null);

  const removed = toggleSeatSelection(['A1', 'A2'], 'A1', booked);
  assert.deepEqual(removed.selected, ['A2']);
  assert.equal(removed.error, null);

  const capped = toggleSeatSelection(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], 'D1', booked, 6);
  assert.equal(capped.selected.length, 6);
  assert.ok(capped.error?.includes('6'));
});

test('filterAndSortBuses filters by route, coach category, and sorts correctly', () => {
  const date = '2026-11-22';
  const kolToDigha = filterAndSortBuses(BUS_FLEET, {
    from: 'Kolkata (Esplanade)',
    to: 'Digha',
    showAllRoutes: false,
    category: 'all',
    sortBy: 'cheapest',
    journeyDate: date,
    extraBookedMap: {},
  });
  assert.ok(kolToDigha.length >= 4);
  assert.ok(kolToDigha[0].baseFare <= kolToDigha[1].baseFare);

  const volvoOnly = filterAndSortBuses(BUS_FLEET, {
    from: 'Kolkata (Esplanade)',
    to: 'Digha',
    showAllRoutes: false,
    category: 'volvo-multi-axle',
    sortBy: 'earliest',
    journeyDate: date,
    extraBookedMap: {},
  });
  assert.ok(volvoOnly.length >= 1);
  assert.equal(volvoOnly[0].category, 'volvo-multi-axle');
});

test('getAvailableSeatCount decrements when dynamic bookings are added', () => {
  const bus = BUS_FLEET[0];
  const date = '2026-11-25';
  const before = getAvailableSeatCount(bus, date, {});
  const after = getAvailableSeatCount(bus, date, {
    [`${bus.id}::${date}`]: ['A1', 'A2'],
  });
  assert.equal(after, before - 2);
});

test('validatePassengerForm rejects invalid phone/email/names and accepts valid passenger data', () => {
  const bad = validatePassengerForm('12345', 'not-an-email', [
    { seatId: 'A1', name: 'A', age: '0', gender: 'Male' },
  ]);
  assert.equal(bad.valid, false);
  assert.ok(bad.contactPhoneError);
  assert.ok(bad.contactEmailError);
  assert.ok(bad.passengerErrors['A1']?.name);
  assert.ok(bad.passengerErrors['A1']?.age);

  const good = validatePassengerForm('9830123456', 'passenger@example.com', [
    { seatId: 'A1', name: 'Souharda Maiti', age: '26', gender: 'Male' },
  ]);
  assert.equal(good.valid, true);
  assert.equal(Object.keys(good.passengerErrors).length, 0);
});

test('validatePaymentInput validates UPI, Card, Net Banking, and Cash inputs accurately', () => {
  assert.equal(validatePaymentInput('upi', { upiMode: 'id', upiId: 'invalid' }).valid, false);
  assert.equal(validatePaymentInput('upi', { upiMode: 'id', upiId: 'souharda@okicici' }).valid, true);
  assert.equal(validatePaymentInput('upi', { upiMode: 'qr' }).valid, true);

  const cashRes = validatePaymentInput('cash', {});
  assert.equal(cashRes.valid, true);
  assert.match(cashRes.detailLabel, /Cash/i);

  assert.equal(
    validatePaymentInput('card', {
      cardNumber: '4111 1111 1111 111',
      cardHolder: 'Souharda Maiti',
      cardExpiry: '08/29',
      cardCvv: '123',
    }).valid,
    false
  );
  assert.equal(
    validatePaymentInput('card', {
      cardNumber: '4111 1111 1111 1111',
      cardHolder: 'Souharda Maiti',
      cardExpiry: '08/29',
      cardCvv: '123',
    }).valid,
    true
  );

  assert.equal(validatePaymentInput('netbanking', { bankName: '' }).valid, false);
  assert.equal(validatePaymentInput('netbanking', { bankName: 'HDFC Bank' }).valid, true);
});

test('verifyOwnerCredentials unlocks ONLY for exact owner phone and password', async () => {
  assert.equal(await verifyOwnerCredentials('9547048385', '721139'), true);
  assert.equal(await verifyOwnerCredentials('9547048385', '000000'), false);
  assert.equal(await verifyOwnerCredentials('9830123456', '721139'), false);
  assert.equal(await verifyOwnerCredentials('', ''), false);
});

test('ticket download gating and refund rules follow owner vs passenger & post-boarding lifecycle', () => {
  assert.equal(canDownloadTicket('pending_confirmation'), false);
  assert.equal(canDownloadTicket('cancel_requested'), false);
  assert.equal(canDownloadTicket('confirmed'), true);
  assert.equal(canDownloadTicket('cancelled'), true);

  assert.equal(canPassengerRequestCancel('pending_confirmation', 'not_boarded'), true);
  assert.equal(canPassengerRequestCancel('confirmed', 'not_boarded'), true);
  // Once boarded or completed, passenger CANNOT cancel anymore
  assert.equal(canPassengerRequestCancel('confirmed', 'boarded'), false);
  assert.equal(canPassengerRequestCancel('confirmed', 'completed'), false);
  assert.equal(canPassengerRequestCancel('cancel_requested'), false);
  assert.equal(canPassengerRequestCancel('cancelled'), false);

  // Owner direct pre-boarding cancel -> 100% full refund
  assert.equal(calculateRefundAmount(1000, 'upi', 'owner_direct'), 1000);
  // Passenger cancel request -> 2% deduction -> 98% refund
  assert.equal(calculateRefundAmount(1000, 'upi', 'passenger_request'), 980);
  // Owner cancel AFTER boarding -> 2% deduction -> 98% refund
  assert.equal(calculateRefundAmount(1000, 'upi', 'owner_after_boarding'), 980);
  // Cash booking -> ₹0 online refund
  assert.equal(calculateRefundAmount(1000, 'cash', 'owner_direct'), 0);
  assert.equal(calculateRefundAmount(1000, 'cash', 'passenger_request'), 0);

  assert.equal(
    resolveCancellationInitiator({ status: 'confirmed', rideStatus: 'not_boarded' }),
    'owner_direct'
  );
  assert.equal(
    resolveCancellationInitiator({ status: 'cancel_requested', rideStatus: 'not_boarded' }),
    'passenger_request'
  );
  assert.equal(
    resolveCancellationInitiator({ status: 'confirmed', rideStatus: 'boarded' }),
    'owner_after_boarding'
  );

  const ownerFull = getRefundSummaryDetails({
    status: 'confirmed',
    rideStatus: 'not_boarded',
    paymentMethod: 'upi',
    fare: { seatCount: 1, baseFare: 500, gstAmount: 25, convenienceFee: 0, totalPayable: 525 },
  });
  assert.equal(ownerFull.refundPercent, 100);
  assert.equal(ownerFull.deductionAmount, 0);
  assert.equal(ownerFull.refundAmount, 525);

  const ownerPostBoard = getRefundSummaryDetails({
    status: 'confirmed',
    rideStatus: 'boarded',
    paymentMethod: 'upi',
    fare: { seatCount: 1, baseFare: 952, gstAmount: 48, convenienceFee: 0, totalPayable: 1000 },
  });
  assert.equal(ownerPostBoard.refundPercent, 98);
  assert.equal(ownerPostBoard.deductionAmount, 20);
  assert.equal(ownerPostBoard.refundAmount, 980);
});

test('card formatters, PNR, and QR matrix are deterministic', () => {
  assert.equal(formatCardNumber('4111222233334444'), '4111 2222 3333 4444');
  assert.equal(formatCardExpiry('0928'), '09/28');
  assert.match(generatePnr(123456), /^SGK-\d{6}$/);

  const qr1 = generateQrMatrix('SGK-842910');
  const qr2 = generateQrMatrix('SGK-842910');
  assert.equal(qr1.length, 21);
  assert.equal(qr1[0].length, 21);
  assert.deepEqual(qr1, qr2);
});

import { suggestBusesForMapDestination } from './mapRouteMatcher';
import {
  buildBrevoEmailPayload,
  buildFast2SmsPayload,
  buildFoodOrderEmailContent,
  buildOperatorNewBookingEmailContent,
  buildOwnerConfirmedSmsMessage,
  buildTicketEmailContent,
  buildWhatsAppConfirmationMessage,
  buildWhatsAppShareUrl,
  createMockSmsReceipt,
  escapeHtml,
  OWNER_WHATSAPP_NUMBER,
  sanitizeEmailAddress,
} from './notificationService';
import {
  buildTicketQrPayload,
  calculateFoodOrderTotal,
  evaluateConductorQrScan,
  isTicketDateExpired,
  parseQrTicketCode,
  validateFoodOrderInput,
} from './qrRideLogic';

test('Kolkata to Puri buses exist in fleet and start 100% empty', () => {
  const puriBuses = filterAndSortBuses(BUS_FLEET, {
    from: 'Kolkata (Esplanade)',
    to: 'Puri',
    showAllRoutes: false,
    category: 'all',
    sortBy: 'earliest',
    journeyDate: '2026-11-28',
    extraBookedMap: {},
  });
  assert.ok(puriBuses.length >= 2);
  for (const bus of puriBuses) {
    assert.equal(bus.defaultBookedSeats.length, 0);
    assert.equal(getAvailableSeatCount(bus, '2026-11-28', {}), bus.seats.length);
  }
});

test('suggestBusesForMapDestination matches Puri, New Digha, Darjeeling corridor, and fallback gracefully', () => {
  const puri = suggestBusesForMapDestination(
    'Puri Beach, Odisha, India',
    'Kolkata (Esplanade)',
    BUS_FLEET
  );
  assert.equal(puri.matchedCity, 'Puri');
  assert.equal(puri.matchType, 'direct');
  assert.ok(puri.buses.length >= 2);

  const digha = suggestBusesForMapDestination(
    'New Digha Sea Beach',
    'Kolkata (Esplanade)',
    BUS_FLEET
  );
  assert.equal(digha.matchedCity, 'Digha');
  assert.equal(digha.matchType, 'direct');

  const hills = suggestBusesForMapDestination(
    'Darjeeling Mall Road',
    'Kolkata (Esplanade)',
    BUS_FLEET
  );
  assert.equal(hills.matchedCity, 'Darjeeling');
  assert.equal(hills.matchType, 'direct');
  assert.ok(hills.buses.length >= 3);

  const bbs = suggestBusesForMapDestination(
    'Bhubaneswar Barmunda ISBT',
    'Kolkata (Esplanade)',
    BUS_FLEET
  );
  assert.equal(bbs.matchedCity, 'Bhubaneswar');
  assert.equal(bbs.matchType, 'direct');
  assert.ok(bbs.buses.length >= 3);

  const fallback = suggestBusesForMapDestination(
    'Unknown Place XYZ',
    'Kolkata (Esplanade)',
    BUS_FLEET
  );
  assert.ok(fallback.buses.length >= 1);
});

test('sanitizeEmailAddress rejects CRLF/invalid emails and escapeHtml neutralizes XSS markup', () => {
  assert.equal(sanitizeEmailAddress('Passenger@Example.COM '), 'passenger@example.com');
  assert.equal(sanitizeEmailAddress('bad\r\nBcc: evil@attacker.com'), null);
  assert.equal(sanitizeEmailAddress('not-an-email'), null);

  const escaped = escapeHtml(`<script>alert("xss")</script> & 'quote'`);
  assert.equal(escaped.includes('<script>'), false);
  assert.ok(escaped.includes('&lt;script&gt;'));
  assert.ok(escaped.includes('&amp;'));
});

test('buildTicketEmailContent generates safe confirmed and cancelled emails with refund details', () => {
  const confirmed = buildTicketEmailContent({
    eventType: 'confirmed',
    pnr: 'SGK-123456',
    busName: 'Sagarika Jagannath Volvo',
    serviceCode: 'SGK-109',
    from: 'Kolkata (Esplanade)',
    toCity: 'Puri',
    journeyDate: '2026-11-28',
    departureTime: '21:15',
    arrivalTime: '06:30',
    seats: ['A1'],
    passengers: [{ seatId: 'A1', name: '<b>Rohan</b>', age: 29, gender: 'Male' }],
    totalPayable: 1208,
    paymentDetailLabel: 'Cash at Boarding Counter',
    paymentMethod: 'cash',
  });
  assert.match(confirmed.subject, /Ticket Confirmed.*SGK-123456/);
  assert.equal(confirmed.html.includes('<b>Rohan</b>'), false);
  assert.ok(confirmed.html.includes('&lt;b&gt;Rohan&lt;/b&gt;'));

  const cancelled = buildTicketEmailContent({
    eventType: 'cancelled',
    pnr: 'SGK-123456',
    busName: 'Sagarika Jagannath Volvo',
    serviceCode: 'SGK-109',
    from: 'Kolkata (Esplanade)',
    toCity: 'Puri',
    journeyDate: '2026-11-28',
    departureTime: '21:15',
    arrivalTime: '06:30',
    seats: ['A1'],
    passengers: [{ seatId: 'A1', name: 'Rohan', age: 29, gender: 'Male' }],
    totalPayable: 1000,
    paymentDetailLabel: 'UPI (rohan@okicici)',
    paymentMethod: 'upi',
    refundAmount: 850,
  });
  assert.match(cancelled.subject, /Ticket Cancelled.*SGK-123456/);
  assert.match(cancelled.text, /₹850/);
});

test('Fast2SMS owner confirmation sends strictly minimal name + confirmed copy and validates numbers', () => {
  assert.equal(
    buildOwnerConfirmedSmsMessage('Souharda Maiti'),
    'Souharda Maiti, your ticket booking confirmed by owner.'
  );
  assert.equal(
    buildOwnerConfirmedSmsMessage('  Rohan\r\nDas  '),
    'Rohan Das, your ticket booking confirmed by owner.'
  );
  assert.equal(
    buildOwnerConfirmedSmsMessage(''),
    'Passenger, your ticket booking confirmed by owner.'
  );

  const validPayload = buildFast2SmsPayload({
    phone: '+91 98301 12233',
    passengerName: 'Souharda Maiti',
  });
  assert.ok(validPayload);
  assert.equal(validPayload?.route, 'q');
  assert.equal(validPayload?.language, 'english');
  assert.equal(validPayload?.flash, 0);
  assert.equal(validPayload?.numbers, '9830112233');
  assert.equal(
    validPayload?.message,
    'Souharda Maiti, your ticket booking confirmed by owner.'
  );
  // Ensure no extra PNR/route/fare bloat is added
  assert.ok(!validPayload?.message.includes('SGK-'));
  assert.ok(!validPayload?.message.includes('₹'));

  assert.equal(buildFast2SmsPayload({ phone: '12345', passengerName: 'Test' }), null);
  assert.equal(buildFast2SmsPayload({ phone: '5555555555', passengerName: 'Test' }), null);

  const sample = {
    pnr: 'SGK-654321',
    contactPhone: '9830112233',
    from: 'Kolkata (Esplanade)',
    to: 'Puri',
    journeyDate: '2026-11-28',
    departureTime: '21:15',
    seats: ['A1', 'A2'],
    passengers: [{ name: 'Souharda Maiti' }],
    fare: { seatCount: 2, baseFare: 2300, gstAmount: 115, convenienceFee: 0, totalPayable: 2415 },
    paymentMethod: 'upi' as const,
  };
  const booked = createMockSmsReceipt(sample, 'booked', 1732195200000);
  assert.match(booked.refId, /^SGK-SMS-BKG-/);
  assert.equal(booked.senderId, 'FSTSMS');

  const confirmed = createMockSmsReceipt(sample, 'confirmed', 1732195201000);
  assert.match(confirmed.refId, /^SGK-SMS-CNF-/);
  assert.equal(
    confirmed.message,
    'Souharda Maiti, your ticket booking confirmed by owner.'
  );

  const cancelled = createMockSmsReceipt(sample, 'cancelled', 1732195202000);
  assert.match(cancelled.refId, /^SGK-SMS-CXL-/);
  assert.match(cancelled.message, /CANCELLED/);
});

test('buildBrevoEmailPayload constructs sanitized Brevo v3 request body and rejects invalid addresses', () => {
  const content = {
    subject: 'Sagarika Express — Ticket Confirmed | PNR SGK-112233',
    text: 'Ticket confirmed.',
    html: '<p>Ticket confirmed.</p>',
  };

  const valid = buildBrevoEmailPayload({
    senderName: 'Sagarika Express\r\nInjected',
    senderEmail: 'Sender@Example.COM ',
    toEmail: 'Passenger@Example.COM',
    content,
  });
  assert.ok(valid);
  assert.equal(valid.sender.email, 'sender@example.com');
  assert.equal(valid.sender.name.includes('\r'), false);
  assert.equal(valid.sender.name.includes('\n'), false);
  assert.deepEqual(valid.to, [{ email: 'passenger@example.com' }]);
  assert.equal(valid.htmlContent, '<p>Ticket confirmed.</p>');

  const invalid = buildBrevoEmailPayload({
    senderName: 'Sagarika Express',
    senderEmail: 'bad-email',
    toEmail: 'passenger@example.com',
    content,
  });
  assert.equal(invalid, null);
});

test('buildOperatorNewBookingEmailContent formats escaped operator alert email for new bookings', () => {
  const email = buildOperatorNewBookingEmailContent({
    pnr: 'SGK-778899',
    busName: 'Sagarika Volvo B11R',
    serviceCode: 'SGK-101',
    registrationNumber: 'WB-01-A-4820',
    from: 'Kolkata (Esplanade)',
    toCity: 'Digha',
    journeyDate: '2026-11-28',
    departureTime: '06:30',
    arrivalTime: '11:00',
    seats: ['A1', 'A2'],
    passengers: [{ seatId: 'A1', name: '<script>x</script>', age: 25, gender: 'Male' }],
    contactPhone: '9830112233',
    contactEmail: 'guest@example.com',
    totalPayable: 1008,
    paymentDetailLabel: 'UPI',
    paymentMethod: 'upi',
  });
  assert.match(email.subject, /New Booking Alert.*SGK-778899/);
  assert.match(email.text, /WB-01-A-4820/);
  assert.equal(email.html.includes('<script>x</script>'), false);
  assert.ok(email.html.includes('&lt;script&gt;x&lt;/script&gt;'));
});

test('Conductor QR scan enforces 1-ride boarding -> completion -> NOT VALID and date expiry', () => {
  const payload = buildTicketQrPayload({
    pnr: 'SGK-554433',
    journeyDate: '2026-11-22',
    registrationNumber: 'WB-01-A-4820',
  });
  assert.equal(payload, 'SGK|SGK-554433|2026-11-22|WB-01-A-4820');
  assert.deepEqual(parseQrTicketCode(payload), { pnr: 'SGK-554433' });
  assert.equal(parseQrTicketCode('INVALID-CODE'), null);

  const baseTicket = {
    pnr: 'SGK-554433',
    status: 'confirmed' as const,
    journeyDate: '2026-11-22',
    from: 'Kolkata (Esplanade)',
    to: 'Digha',
    seats: ['A1'],
  };

  // Pending booking cannot board
  const pendingRes = evaluateConductorQrScan(
    { ...baseTicket, status: 'pending_confirmation' },
    '2026-11-22'
  );
  assert.equal(pendingRes.valid, false);
  if (!pendingRes.valid) assert.equal(pendingRes.reason, 'not_confirmed');

  // Expired journey date is NOT VALID
  assert.equal(isTicketDateExpired('2026-11-22', '2026-11-23'), true);
  assert.equal(isTicketDateExpired('2026-11-22', '2026-11-22'), false);
  const expiredRes = evaluateConductorQrScan(baseTicket, '2026-11-23');
  assert.equal(expiredRes.valid, false);
  if (!expiredRes.valid) assert.equal(expiredRes.reason, 'expired_date');

  // Scan #1 -> Boarded
  const scan1 = evaluateConductorQrScan(baseTicket, '2026-11-22');
  assert.equal(scan1.valid, true);
  if (scan1.valid) {
    assert.equal(scan1.action, 'board');
    assert.equal(scan1.nextRideStatus, 'boarded');
    assert.equal(scan1.nextScanCount, 1);
  }

  // Scan #2 -> Ride Complete
  const scan2 = evaluateConductorQrScan(
    { ...baseTicket, rideStatus: 'boarded', scanCount: 1 },
    '2026-11-22'
  );
  assert.equal(scan2.valid, true);
  if (scan2.valid) {
    assert.equal(scan2.action, 'complete');
    assert.equal(scan2.nextRideStatus, 'completed');
    assert.equal(scan2.nextScanCount, 2);
  }

  // Scan #3 -> Single-use QR already used -> NOT VALID
  const scan3 = evaluateConductorQrScan(
    { ...baseTicket, rideStatus: 'completed', scanCount: 2 },
    '2026-11-22'
  );
  assert.equal(scan3.valid, false);
  if (!scan3.valid) assert.equal(scan3.reason, 'already_used');
});

test('validateFoodOrderInput validates phone, seat, bus number, and calculates total accurately', () => {
  const items = [
    { id: 'masala-chai', name: 'Hot Masala Tea', qty: 2, unitPrice: 30 },
    { id: 'veg-sandwich', name: 'Grilled Veg Cheese Sandwich', qty: 1, unitPrice: 85 },
  ];
  assert.equal(calculateFoodOrderTotal(items), 145);

  assert.equal(
    validateFoodOrderInput({
      passengerPhone: '12345',
      seatNumber: 'A1',
      busNumber: 'WB-01-A-4820',
      items,
    }).valid,
    false
  );

  assert.equal(
    validateFoodOrderInput({
      passengerPhone: '9830112233',
      seatNumber: '',
      busNumber: 'WB-01-A-4820',
      items,
    }).valid,
    false
  );

  assert.equal(
    validateFoodOrderInput({
      passengerPhone: '9830112233',
      seatNumber: 'A1',
      busNumber: 'WB-01-A-4820',
      items,
    }).valid,
    true
  );
});

test('seat preference helpers filter Window vs Aisle seats and auto-pick next available match', () => {
  const sampleSeats = [
    { id: 'A1', label: 'A1', deck: 'lower' as const, row: 1, col: 0, kind: 'seater' as const, isWindow: true, isLadiesReserved: true },
    { id: 'A2', label: 'A2', deck: 'lower' as const, row: 1, col: 1, kind: 'seater' as const, isWindow: false, isLadiesReserved: false },
    { id: 'A3', label: 'A3', deck: 'lower' as const, row: 1, col: 3, kind: 'seater' as const, isWindow: false, isLadiesReserved: false },
    { id: 'A4', label: 'A4', deck: 'lower' as const, row: 1, col: 4, kind: 'seater' as const, isWindow: true, isLadiesReserved: false },
    { id: 'B1', label: 'B1', deck: 'lower' as const, row: 2, col: 0, kind: 'seater' as const, isWindow: true, isLadiesReserved: false },
  ];

  assert.equal(matchesSeatPreference(sampleSeats[0], 'window'), true);
  assert.equal(matchesSeatPreference(sampleSeats[0], 'aisle'), false);
  assert.equal(matchesSeatPreference(sampleSeats[1], 'aisle'), true);
  assert.equal(matchesSeatPreference(sampleSeats[1], 'any'), true);

  const availWindow = getAvailableSeatsByPreference(sampleSeats, ['A4'], 'window');
  assert.deepEqual(
    availWindow.map((s) => s.id),
    ['A1', 'B1']
  );

  const availAisle = getAvailableSeatsByPreference(sampleSeats, ['A2'], 'aisle');
  assert.deepEqual(
    availAisle.map((s) => s.id),
    ['A3']
  );

  // Auto-pick prefers non-ladies general matching seat first (B1 over ladies-reserved A1)
  const firstPick = pickBestSeatForPreference(sampleSeats, ['A4'], [], 'window');
  assert.equal(firstPick?.id, 'B1');

  // When general matching seats are already selected, falls back to ladies-reserved matching seat
  const secondPick = pickBestSeatForPreference(sampleSeats, ['A4'], ['B1'], 'window');
  assert.equal(secondPick?.id, 'A1');

  // When all matching seats are booked or selected, returns null
  const thirdPick = pickBestSeatForPreference(sampleSeats, ['A4'], ['B1', 'A1'], 'window');
  assert.equal(thirdPick, null);
});

test('UPI QR URI builder embeds 9547048385-1@naviaxis and exact amount, and food validation enforces Cash or confirmed UPI', () => {
  assert.equal(MERCHANT_UPI_ID, '9547048385-1@naviaxis');
  const uri = buildUpiPaymentUri({ amount: 504, note: 'Sagarika Ticket SGK-101 A1' });
  assert.ok(uri.startsWith('upi://pay?pa=9547048385-1@naviaxis&pn=Sagarika%20Express&am=504.00&cu=INR'));

  const upiQrValidation = validatePaymentInput('upi', { upiMode: 'qr', upiRef: '432610987654' });
  assert.equal(upiQrValidation.valid, true);
  assert.ok(upiQrValidation.detailLabel.includes('9547048385-1@naviaxis'));

  const items = [{ id: 'masala-chai', name: 'Hot Masala Tea', qty: 2, unitPrice: 30 }];
  // UPI without confirmation checkbox must fail
  assert.equal(
    validateFoodOrderInput({
      passengerPhone: '9830112233',
      seatNumber: 'A1',
      busNumber: 'WB-01-A-4820',
      items,
      paymentMethod: 'upi',
      upiPaidConfirmed: false,
    }).valid,
    false
  );
  // UPI with confirmation checkbox succeeds
  assert.equal(
    validateFoodOrderInput({
      passengerPhone: '9830112233',
      seatNumber: 'A1',
      busNumber: 'WB-01-A-4820',
      items,
      paymentMethod: 'upi',
      upiPaidConfirmed: true,
    }).valid,
    true
  );
  // Cash payment succeeds directly
  assert.equal(
    validateFoodOrderInput({
      passengerPhone: '9830112233',
      seatNumber: 'A1',
      busNumber: 'WB-01-A-4820',
      items,
      paymentMethod: 'cash',
    }).valid,
    true
  );
});

test('buildTicketEmailContent generates passenger booking receipt with name, route, seat, fare, booking ID and Brevo payload', () => {
  const receipt = buildTicketEmailContent({
    eventType: 'booked',
    pnr: 'SGK-991122',
    busName: 'Sagarika Volvo B11R Morning Express',
    serviceCode: 'SGK-101',
    from: 'Kolkata (Esplanade)',
    toCity: 'Digha',
    journeyDate: '2026-11-23',
    departureTime: '06:30',
    arrivalTime: '11:00',
    seats: ['A1', 'A2'],
    passengers: [
      { seatId: 'A1', name: 'Souharda <script>alert(1)</script>', age: 27, gender: 'Male' },
      { seatId: 'A2', name: 'Riya Sen', age: 25, gender: 'Female' },
    ],
    totalPayable: 1008,
    paymentDetailLabel: 'UPI QR (9547048385-1@naviaxis)',
    paymentMethod: 'upi',
  });

  assert.match(receipt.subject, /SGK-991122/);
  assert.match(receipt.text, /Booking ID \(PNR\): SGK-991122/);
  assert.match(receipt.text, /Kolkata \(Esplanade\) -> Digha/);
  assert.match(receipt.text, /Seat Number\(s\): A1, A2/);
  assert.match(receipt.text, /₹1,008/);
  assert.match(receipt.text, /Riya Sen/);
  assert.equal(receipt.html.includes('<script>alert(1)</script>'), false);
  assert.ok(receipt.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));

  const brevoPayload = buildBrevoEmailPayload({
    senderName: 'Sagarika Express',
    senderEmail: 'souhardamaitiofficial@gmail.com',
    toEmail: 'passenger@example.com',
    content: receipt,
  });
  assert.ok(brevoPayload);
  assert.equal(brevoPayload.sender.email, 'souhardamaitiofficial@gmail.com');
  assert.equal(brevoPayload.to[0].email, 'passenger@example.com');
  // Compact mobile-safe HTML constraints so text is never cut off on phone screens
  assert.ok(receipt.html.includes('max-width:420px'));
  assert.ok(receipt.html.includes('table-layout:fixed'));
  assert.ok(receipt.html.includes('overflow-wrap:anywhere'));
});

test('buildFoodOrderEmailContent builds compact mobile-safe operator alert and passenger receipt emails', () => {
  const operatorEmail = buildFoodOrderEmailContent({
    audience: 'operator',
    orderId: 'FOOD-123456',
    pnr: 'SGK-991122',
    passengerName: 'Souharda <b>Maiti</b>',
    passengerPhone: '9830112233',
    seatNumber: 'A1',
    busNumber: 'WB-01-A-4820',
    busName: 'Sagarika Volvo B11R Morning Express',
    journeyDate: '2026-11-23',
    items: [
      { id: 'masala-chai', name: 'Hot Masala Tea', qty: 2, unitPrice: 30 },
      { id: 'veg-sandwich', name: 'Grilled Veg Cheese Sandwich', qty: 1, unitPrice: 85 },
    ],
    totalAmount: 145,
    paymentMethod: 'upi',
    upiRef: '432610987654',
    notes: 'Less sugar',
  });

  assert.match(operatorEmail.subject, /FOOD-123456.*Seat A1.*WB-01-A-4820/);
  assert.match(operatorEmail.text, /9547048385-1@naviaxis/);
  assert.match(operatorEmail.text, /₹145/);
  assert.equal(operatorEmail.html.includes('<b>Maiti</b>'), false);
  assert.ok(operatorEmail.html.includes('&lt;b&gt;Maiti&lt;/b&gt;'));
  assert.ok(operatorEmail.html.includes('max-width:420px'));

  const passengerEmail = buildFoodOrderEmailContent({
    audience: 'passenger',
    orderId: 'FOOD-123456',
    passengerName: 'Riya Sen',
    passengerPhone: '9830112233',
    seatNumber: 'A2',
    busNumber: 'WB-01-A-4820',
    busName: 'Sagarika Volvo B11R Morning Express',
    journeyDate: '2026-11-23',
    items: [{ id: 'masala-chai', name: 'Hot Masala Tea', qty: 1, unitPrice: 30 }],
    totalAmount: 30,
    paymentMethod: 'cash',
  });

  assert.match(passengerEmail.subject, /Food Order Confirmed.*FOOD-123456/);
  assert.match(passengerEmail.text, /Cash at Seat/);
});

test('Owner WhatsApp confirmation builds bilingual message from 9547048385 and safe wa.me link', () => {
  assert.equal(OWNER_WHATSAPP_NUMBER, '9547048385');
  const msg = buildWhatsAppConfirmationMessage({
    pnr: 'SGK-771199',
    busName: 'Sagarika Volvo B11R Morning Express',
    serviceCode: 'SGK-101',
    registrationNumber: 'WB-01-A-4820',
    from: 'Kolkata (Esplanade)',
    to: 'Digha',
    journeyDate: '2026-11-23',
    departureTime: '06:30',
    arrivalTime: '11:00',
    seats: ['A1'],
    passengers: [{ seatId: 'A1', name: 'Souharda Maiti' }],
    totalPayable: 504,
    paymentDetailLabel: 'UPI QR (9547048385-1@naviaxis)',
  });

  assert.match(msg, /SGK-771199/);
  assert.match(msg, /Souharda Maiti/);
  assert.match(msg, /Kolkata \(Esplanade\) → Digha/);
  assert.match(msg, /₹504/);
  assert.match(msg, /\+91 9547048385/);

  const url = buildWhatsAppShareUrl('9830112233', msg);
  assert.ok(url && url.startsWith('https://wa.me/919830112233?text='));
  assert.equal(buildWhatsAppShareUrl('12345', msg), null);
});

test('evaluateDepartureReminderWindow computes IST departure and 2-hour reminder window accurately', () => {
  const depMs = computeDepartureTimestampMs('2026-11-25', '08:30');
  assert.ok(depMs !== null);
  // 08:30 IST = 03:00 UTC
  assert.equal(new Date(depMs).toISOString(), '2026-11-25T03:00:00.000Z');

  // 4 hours before departure -> upcoming (not yet in 2h window)
  const fourHoursBefore = depMs - 4 * 60 * 60 * 1000;
  const upcoming = evaluateDepartureReminderWindow('2026-11-25', '08:30', fourHoursBefore);
  assert.equal(upcoming.state, 'upcoming');
  assert.equal(upcoming.shouldTrigger2HourReminder, false);
  assert.equal(formatCountdownShort(upcoming.msUntilDeparture), '4h');

  // 90 minutes before departure -> within_2h (should trigger reminder!)
  const ninetyMinBefore = depMs - 90 * 60 * 1000;
  const within = evaluateDepartureReminderWindow('2026-11-25', '08:30', ninetyMinBefore);
  assert.equal(within.state, 'within_2h');
  assert.equal(within.shouldTrigger2HourReminder, true);
  assert.equal(formatCountdownShort(within.msUntilDeparture), '1h 30m');

  // 5 minutes after departure -> departed
  const afterDep = depMs + 5 * 60 * 1000;
  const departed = evaluateDepartureReminderWindow('2026-11-25', '08:30', afterDep);
  assert.equal(departed.state, 'departed');
  assert.equal(departed.shouldTrigger2HourReminder, false);

  // Invalid date/time handled safely
  assert.equal(evaluateDepartureReminderWindow('bad-date', '99:99').state, 'invalid');
});

test('tripShare deep-link encodes and decodes safely without leaking phone or email PII', () => {
  const sampleBooking = {
    pnr: 'SGK-654321',
    transactionId: 'TXN-UPI-9988',
    status: 'confirmed' as const,
    bookedAt: '2026-11-23T05:00:00.000Z',
    busId: 'sgk-volvo-digha-01',
    busName: 'Sagarika Volvo B11R Morning Express',
    serviceCode: 'SGK-101',
    registrationNumber: 'WB-01-A-4820',
    categoryLabel: 'AC Seater',
    from: 'Kolkata (Esplanade)',
    to: 'Digha',
    journeyDate: '2026-11-25',
    departureTime: '06:30',
    arrivalTime: '11:00',
    boardingPoint: { id: 'bp-1', name: 'Esplanade Bus Stand', time: '06:30', landmark: 'Near Metro Gate 4' },
    droppingPoint: { id: 'dp-1', name: 'New Digha Stand', time: '11:00', landmark: 'Near Sea Beach' },
    seats: ['A1', 'A2'],
    passengers: [
      { seatId: 'A1', name: 'Souharda Maiti', age: 27, gender: 'Male' as const },
      { seatId: 'A2', name: 'Riya Sen', age: 25, gender: 'Female' as const },
    ],
    contactPhone: '9830112233',
    contactEmail: 'private-secret@example.com',
    paymentMethod: 'upi' as const,
    paymentDetailLabel: 'UPI QR (9547048385-1@naviaxis)',
    fare: { seatCount: 2, baseFare: 960, gstAmount: 48, convenienceFee: 0, totalPayable: 1008 },
    smsOptIn: true,
  };

  const token = encodeSharedTripPayload(sampleBooking);
  const decodedRawJson = Buffer.from(token.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  // Strict PII check: phone and email must never appear in the shared link payload
  assert.equal(decodedRawJson.includes('9830112233'), false);
  assert.equal(decodedRawJson.includes('private-secret@example.com'), false);

  const decoded = decodeSharedTripPayload(token);
  assert.ok(decoded);
  assert.equal(decoded.pnr, 'SGK-654321');
  assert.equal(decoded.from, 'Kolkata (Esplanade)');
  assert.equal(decoded.to, 'Digha');
  assert.deepEqual(decoded.seats, ['A1', 'A2']);
  assert.deepEqual(decoded.passengerNames, ['Souharda Maiti', 'Riya Sen']);

  const url = buildSharedTripUrl('https://sagarikaexpress.in/', sampleBooking);
  assert.ok(url.startsWith('https://sagarikaexpress.in/?trip='));

  // Malformed or invalid tokens safely return null
  assert.equal(decodeSharedTripPayload('!!!invalid-token!!!'), null);
  assert.equal(decodeSharedTripPayload(''), null);
});

test('buildDepartureReminderEmailContent & buildPostBookingVoiceMessage include Happy Journey and owner verification notice', () => {
  const reminder = buildDepartureReminderEmailContent({
    pnr: 'SGK-882244',
    busName: 'Sagarika Volvo B11R Morning Express',
    serviceCode: 'SGK-101',
    registrationNumber: 'WB-01-A-4820',
    from: 'Kolkata (Esplanade)',
    toCity: 'Digha',
    journeyDate: '2026-11-25',
    departureTime: '06:30',
    arrivalTime: '11:00',
    boardingPointName: 'Esplanade Stand <img src=x onerror=alert(1)>',
    seats: ['A1'],
    passengers: [{ seatId: 'A1', name: 'Souharda Maiti', age: 27, gender: 'Male' }],
  });

  assert.match(reminder.subject, /2-Hour Departure Reminder.*SGK-882244/);
  assert.ok(reminder.text.includes('Happy Journey · শুভ যাত্রা'));
  assert.ok(reminder.html.includes('Happy Journey · শুভ যাত্রা'));
  assert.ok(reminder.html.includes('max-width:420px'));
  assert.equal(reminder.html.includes('<img src=x'), false);

  const voiceMsg = buildPostBookingVoiceMessage('SGK-882244');
  assert.match(voiceMsg, /owner verification/i);
  assert.match(voiceMsg, /SGK-882244/);
  assert.match(voiceMsg, /Happy journey/i);
});

import { CITIES, FLEET_GALLERY_SLIDES } from '../data/fleetData';
import { generateChatbotReply } from './chatbotLogic';
import { getRouteWaypoints, interpolateBusPosition } from './liveTracking';
import {
  createLuggageTagItem,
  deriveDefaultLuggageStatus,
  getLuggageStatusMeta,
  getNextLuggageStatus,
  MAX_LUGGAGE_TAGS_PER_BOOKING,
  normalizeLuggageTagCode,
  validateLuggageTagInput,
} from './luggageLogic';
import {
  buildFoodDeliveredEmailContent,
  buildRideStatusEmailContent,
} from './notificationService';
import { buildReceiptLineItems } from './pdfReceiptGenerator';

test('BUS_FLEET covers all 210 ordered routes across all 15 cities (>=3 on Kolkata hub routes, >=2 intercity) with 0 pre-booked seats', () => {
  assert.equal(CITIES.length, 15);
  let routePairsChecked = 0;
  for (const from of CITIES) {
    for (const to of CITIES) {
      if (from === to) continue;
      routePairsChecked += 1;
      const matches = BUS_FLEET.filter((b) => b.from === from && b.to === to);
      const minExpected =
        from === 'Kolkata (Esplanade)' || to === 'Kolkata (Esplanade)' ? 3 : 2;
      assert.ok(
        matches.length >= minExpected,
        `Expected >= ${minExpected} buses for ${from} -> ${to}, found ${matches.length}`
      );
      for (const bus of matches) {
        assert.equal(bus.defaultBookedSeats.length, 0);
      }
    }
  }
  assert.equal(routePairsChecked, 210);
  assert.ok(BUS_FLEET.length >= 440);
  assert.ok(FLEET_GALLERY_SLIDES.length >= 4);
});

test('buildReceiptLineItems creates structured A4 PDF receipt summary including luggage and QR payload', () => {
  const summary = buildReceiptLineItems({
    pnr: 'SGK-505050',
    transactionId: 'TXN-UPI-5050',
    status: 'confirmed',
    bookedAt: '2026-11-25T06:00:00.000Z',
    busId: 'sgk-volvo-digha-01',
    busName: 'Sagarika Volvo B11R Morning Express',
    serviceCode: 'SGK-101',
    registrationNumber: 'WB-01-A-4820',
    categoryLabel: 'Volvo Multi-Axle AC',
    from: 'Kolkata (Esplanade)',
    to: 'Digha',
    journeyDate: '2026-11-26',
    departureTime: '06:30',
    arrivalTime: '11:00',
    boardingPoint: { id: 'bp1', name: 'Esplanade Stand', time: '06:30', landmark: 'Near Metro Gate 4' },
    droppingPoint: { id: 'dp1', name: 'New Digha Stand', time: '11:00', landmark: 'Near Sea Beach' },
    seats: ['A1', 'A2'],
    passengers: [
      { seatId: 'A1', name: 'Souharda Maiti', age: 27, gender: 'Male' },
      { seatId: 'A2', name: 'Riya Sen', age: 25, gender: 'Female' },
    ],
    contactPhone: '9830112233',
    contactEmail: 'passenger@example.com',
    paymentMethod: 'upi',
    paymentDetailLabel: 'UPI QR (9547048385-1@naviaxis)',
    fare: { seatCount: 2, baseFare: 960, gstAmount: 48, convenienceFee: 0, totalPayable: 1008 },
    smsOptIn: true,
    luggageTags: [
      {
        id: 'lug-bag1042',
        tagCode: 'BAG-1042',
        label: 'Blue Suitcase',
        status: 'in_transit',
        updatedAt: '2026-11-25T07:00:00.000Z',
      },
    ],
  });

  assert.equal(summary.fileName, 'Sagarika-Express-Receipt-SGK-505050.pdf');
  assert.equal(summary.lineItems.length, 3);
  assert.equal(summary.totalFormatted, 'INR 1,008');
  assert.equal(summary.passengers.length, 2);
  assert.ok(summary.luggageSummary.includes('BAG-1042'));
  assert.equal(summary.qrPayload, 'SGK|SGK-505050|2026-11-26|WB-01-A-4820');
});

test('liveTracking interpolates highway corridor telemetry smoothly from 0% to 100% for direct and inter-city routes', () => {
  const directWaypoints = getRouteWaypoints('Kolkata (Esplanade)', 'Digha');
  assert.ok(directWaypoints.length >= 4);

  const start = interpolateBusPosition(directWaypoints, 0);
  const mid = interpolateBusPosition(directWaypoints, 0.5);
  const end = interpolateBusPosition(directWaypoints, 1);

  assert.equal(start.progressPercent, 0);
  assert.equal(start.statusLabel, 'Boarding at Origin');
  assert.equal(mid.progressPercent, 50);
  assert.equal(mid.statusLabel, 'En Route on Highway');
  assert.ok(mid.speedKmh >= 45 && mid.speedKmh <= 75);
  assert.ok(mid.distanceRemainingKm < start.distanceRemainingKm);
  assert.equal(end.progressPercent, 100);
  assert.equal(end.distanceRemainingKm, 0);
  assert.equal(end.etaMinutes, 0);
  assert.equal(end.statusLabel, 'Arrived at Destination');

  const interCity = getRouteWaypoints('Siliguri', 'Puri');
  assert.ok(interCity.length >= 4);
  const interMid = interpolateBusPosition(interCity, 0.4);
  assert.ok(interMid.distanceTotalKm > 400);
});

test('generateChatbotReply provides instant bilingual automatic replies for all major topics', () => {
  const pdfReply = generateChatbotReply('How do I download PDF receipt?', 'en');
  assert.match(pdfReply.reply, /Download PDF Receipt/i);
  assert.ok(pdfReply.quickReplies.length >= 3);

  const gpsReply = generateChatbotReply('Where is my bus live GPS location?', 'en');
  assert.match(gpsReply.reply, /Track Live Bus/i);

  const luggageReply = generateChatbotReply('How to track my luggage tag?', 'en');
  assert.match(luggageReply.reply, /BAG-1042|Luggage/i);

  const foodReply = generateChatbotReply('বাসে খাবার অর্ডার কীভাবে করব?', 'bn');
  assert.match(foodReply.reply, /খাবার/);
  assert.match(foodReply.reply, /ইমেলে/);

  const routeReply = generateChatbotReply('কোন কোন রুটে বাস আছে?', 'bn');
  assert.match(routeReply.reply, /কলকাতা/);
  assert.match(routeReply.reply, /পুরী/);
});

test('luggageLogic normalizes codes, rejects duplicates & >6 tags, and advances statuses cleanly', () => {
  assert.equal(normalizeLuggageTagCode(' bag-1042! '), 'BAG-1042');
  assert.equal(deriveDefaultLuggageStatus('not_boarded'), 'loaded');
  assert.equal(deriveDefaultLuggageStatus('boarded'), 'in_transit');
  assert.equal(deriveDefaultLuggageStatus('completed'), 'at_destination');

  assert.equal(getNextLuggageStatus('checked_in'), 'loaded');
  assert.equal(getNextLuggageStatus('loaded'), 'in_transit');
  assert.equal(getNextLuggageStatus('in_transit'), 'at_destination');
  assert.equal(getNextLuggageStatus('at_destination'), 'at_destination');
  assert.equal(getLuggageStatusMeta('at_destination').label, 'At Destination');

  const bag1 = createLuggageTagItem({
    rawTagCode: 'bag-1042',
    label: 'Blue Suitcase',
    rideStatus: 'not_boarded',
    nowIso: '2026-11-25T08:00:00.000Z',
  });
  assert.equal(bag1.tagCode, 'BAG-1042');
  assert.equal(bag1.status, 'loaded');

  assert.equal(validateLuggageTagInput('ab', []).valid, false);
  assert.equal(validateLuggageTagInput('BAG-1042', [bag1]).valid, false);
  assert.equal(validateLuggageTagInput('BAG-1043', [bag1]).valid, true);

  const sixBags = Array.from({ length: MAX_LUGGAGE_TAGS_PER_BOOKING }, (_, i) =>
    createLuggageTagItem({ rawTagCode: `BAG-100${i}` })
  );
  assert.equal(validateLuggageTagInput('BAG-9999', sixBags).valid, false);
});

test('buildFoodDeliveredEmailContent and buildRideStatusEmailContent generate escaped bilingual mobile-safe emails', () => {
  const foodDelivered = buildFoodDeliveredEmailContent({
    orderId: 'FD-223344',
    pnr: 'SGK-123456',
    passengerName: 'Riya <script>bad()</script>',
    passengerPhone: '9830112233',
    seatNumber: 'A1',
    busNumber: 'WB-01-A-4820',
    busName: 'Sagarika Volvo B11R',
    journeyDate: '2026-11-26',
    items: [{ id: 'masala-chai', name: 'Hot Masala Tea', qty: 2, unitPrice: 30 }],
    totalAmount: 60,
  });
  assert.match(foodDelivered.subject, /Food Order Delivered.*FD-223344/);
  assert.ok(foodDelivered.text.includes('Happy Journey · শুভ যাত্রা'));
  assert.ok(foodDelivered.html.includes('max-width:420px'));
  assert.equal(foodDelivered.html.includes('<script>bad()</script>'), false);

  const boarded = buildRideStatusEmailContent({
    rideEvent: 'boarded',
    pnr: 'SGK-123456',
    busName: 'Sagarika Volvo B11R',
    serviceCode: 'SGK-101',
    registrationNumber: 'WB-01-A-4820',
    from: 'Kolkata (Esplanade)',
    toCity: 'Digha',
    journeyDate: '2026-11-26',
    departureTime: '06:30',
    arrivalTime: '11:00',
    seats: ['A1'],
    passengers: [{ seatId: 'A1', name: '<b>Souharda</b>', age: 27, gender: 'Male' }],
  });
  assert.match(boarded.subject, /Boarding Confirmed.*SGK-123456/);
  assert.ok(boarded.text.includes('Happy Journey · শুভ যাত্রা'));
  assert.ok(boarded.html.includes('max-width:420px'));
  assert.equal(boarded.html.includes('<b>Souharda</b>'), false);

  const completed = buildRideStatusEmailContent({
    rideEvent: 'completed',
    pnr: 'SGK-123456',
    busName: 'Sagarika Volvo B11R',
    serviceCode: 'SGK-101',
    registrationNumber: 'WB-01-A-4820',
    from: 'Kolkata (Esplanade)',
    toCity: 'Digha',
    journeyDate: '2026-11-26',
    departureTime: '06:30',
    arrivalTime: '11:00',
    seats: ['A1'],
    passengers: [{ seatId: 'A1', name: 'Souharda', age: 27, gender: 'Male' }],
  });
  assert.match(completed.subject, /Ride Completed.*SGK-123456/);
  assert.ok(completed.text.includes('RIDE COMPLETE'));
  assert.ok(completed.html.includes('max-width:420px'));
});

import {
  buildSagarikaSystemInstruction,
  classifyGeminiApiError,
  GEMINI_CHAT_MODELS,
  resolveChatModel,
  sanitizeChatHistory,
  sanitizeUserChatMessage,
} from './geminiChatHelpers';

test('geminiChatHelpers validates models, system instructions, multi-turn history, and API errors', () => {
  assert.deepEqual(resolveChatModel('standard'), {
    mode: 'standard',
    model: GEMINI_CHAT_MODELS.standard,
  });
  assert.deepEqual(resolveChatModel('fast'), {
    mode: 'fast',
    model: GEMINI_CHAT_MODELS.fast,
  });
  assert.equal(resolveChatModel('gemini-1.5-pro').model, 'gemini-4-hydrogen');

  assert.equal(sanitizeUserChatMessage('   '), null);
  assert.equal(sanitizeUserChatMessage('Hello\0World'), 'HelloWorld');

  const history = sanitizeChatHistory([
    { role: 'model', text: 'Welcome greeting should be stripped if leading' },
    { role: 'user', text: 'Which buses go to Digha?' },
    { role: 'model', text: 'We have 4 daily AC buses from Kolkata to Digha.' },
    { role: 'user', text: 'And what about refunds?' },
    { role: 'model', text: '98% refund on passenger cancel before boarding.' },
    { role: 'user', text: 'Trailing unmatched user turn gets dropped' },
  ]);
  assert.equal(history.length, 4);
  assert.equal(history[0].role, 'user');
  assert.equal(history[3].role, 'model');
  assert.equal(history[0].parts[0].text, 'Which buses go to Digha?');

  const sysEn = buildSagarikaSystemInstruction('en');
  assert.ok(sysEn.includes('Sagarika Express'));
  assert.ok(sysEn.includes('15 cities'));
  assert.ok(sysEn.includes('1800-345-8420'));

  const sysBn = buildSagarikaSystemInstruction('bn');
  assert.ok(sysBn.includes('বাংলা'));

  assert.equal(
    classifyGeminiApiError({ status: 403, message: 'PERMISSION_DENIED' }).httpStatus,
    403
  );
  assert.equal(
    classifyGeminiApiError({ status: 429, message: 'RESOURCE_EXHAUSTED' }).httpStatus,
    429
  );
  assert.equal(
    classifyGeminiApiError({ status: 503, message: 'UNAVAILABLE' }).retryable,
    true
  );
});





