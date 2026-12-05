import type { GenerateContentResponse } from '@google/genai';
import {
  buildSagarikaSystemInstruction,
  classifyGeminiApiError,
  resolveChatModel,
  sanitizeChatHistory,
  sanitizeUserChatMessage,
} from '../src/utils/geminiChatHelpers';
import {
  buildBrevoEmailPayload,
  buildDepartureReminderEmailContent,
  buildFast2SmsPayload,
  buildFoodDeliveredEmailContent,
  buildFoodOrderEmailContent,
  buildOperatorNewBookingEmailContent,
  buildRideStatusEmailContent,
  buildTicketEmailContent,
  buildWhatsAppConfirmationMessage,
  buildWhatsAppShareUrl,
  DepartureReminderEmailInput,
  EmailEventType,
  OWNER_WHATSAPP_NUMBER,
  sanitizeEmailAddress,
  TicketEmailContent,
} from '../src/utils/notificationService';
import {
  evaluateDepartureReminderWindow,
  TWO_HOURS_MS,
} from '../src/utils/departureReminder';

const PNR_PATTERN = /^SGK-[0-9]{6}$/;
const FOOD_ORDER_ID_PATTERN = /^(FD|FOOD)-[0-9]{4,8}$/;
const PHONE_PATTERN = /^[6-9][0-9]{9}$/;
const WHATSAPP_PHONE_ID_PATTERN = /^[0-9]{6,25}$/;
const BREVO_SMTP_API_URL = 'https://api.brevo.com/v3/smtp/email';
const FAST2SMS_API_URL = 'https://www.fast2sms.com/dev/bulkV2';

function asCleanString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n]/g, ' ').trim().slice(0, maxLen);
}

function getOperatorSenderEmail(): string {
  return (
    sanitizeEmailAddress(process.env.BREVO_SENDER_EMAIL || '') ||
    sanitizeEmailAddress(process.env.SMTP_FROM || '') ||
    'souhardamaitiofficial@gmail.com'
  );
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

async function readJsonBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const text = await req.text();
    if (!text.trim()) return {};
    const parsed = JSON.parse(text) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

async function sendTransactionalEmail(params: {
  toEmail: string;
  eventType: EmailEventType;
  emailContent: TicketEmailContent;
}) {
  const { toEmail, eventType, emailContent } = params;
  const brevoApiKey = process.env.BREVO_API_KEY?.trim();
  const brevoSenderEmail = getOperatorSenderEmail();
  const brevoSenderName = asCleanString(process.env.BREVO_SENDER_NAME || 'Sagarika Express', 70);
  const sentAt = new Date().toISOString();
  let providerNote: string | undefined;

  if (brevoApiKey) {
    const brevoPayload = buildBrevoEmailPayload({
      senderName: brevoSenderName,
      senderEmail: brevoSenderEmail,
      toEmail,
      content: emailContent,
    });

    if (brevoPayload) {
      try {
        const brevoRes = await fetch(BREVO_SMTP_API_URL, {
          method: 'POST',
          headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            'api-key': brevoApiKey,
          },
          body: JSON.stringify(brevoPayload),
          signal: AbortSignal.timeout(10000),
        });

        if (brevoRes.ok) {
          const brevoData = (await brevoRes.json().catch(() => ({}))) as {
            messageId?: unknown;
          };
          const rawId =
            typeof brevoData.messageId === 'string' && brevoData.messageId.trim()
              ? brevoData.messageId.trim()
              : `BREVO-${Date.now()}`;

          return {
            ok: true,
            deliveryMode: 'smtp' as const,
            provider: 'brevo' as const,
            recipient: toEmail,
            eventType,
            messageId: rawId.slice(0, 60),
            subject: emailContent.subject,
            sentAt,
          };
        }

        const errBody = (await brevoRes.json().catch(() => ({}))) as {
          message?: unknown;
        };
        const rawMessage =
          typeof errBody.message === 'string'
            ? errBody.message
            : `HTTP ${brevoRes.status}`;
        if (/unrecognised IP|unrecognized IP|authorised_ips/i.test(rawMessage)) {
          providerNote =
            'Brevo blocked this cloud server IP. Disable "Authorized IPs" in Brevo Security (app.brevo.com/security/authorised_ips) to send live emails.';
        } else {
          providerNote = `Brevo ${brevoRes.status}: ${rawMessage.slice(0, 120)}`;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message.slice(0, 120) : 'Network error';
        providerNote = `Brevo request failed: ${msg}`;
      }
    }
  } else {
    providerNote =
      'Set BREVO_API_KEY and BREVO_SENDER_EMAIL in Netlify Environment Variables (then redeploy) to send live emails.';
  }

  const tag =
    eventType === 'booked'
      ? 'BKG'
      : eventType === 'confirmed'
      ? 'CNF'
      : eventType === 'cancelled'
      ? 'CXL'
      : eventType === 'food_order_alert' ||
        eventType === 'food_order_receipt' ||
        eventType === 'food_order_delivered'
      ? 'FOOD'
      : eventType === 'ride_boarded'
      ? 'BRD'
      : eventType === 'ride_completed'
      ? 'CMP'
      : eventType === 'departure_reminder'
      ? 'REM'
      : 'OPR';

  return {
    ok: true,
    deliveryMode: 'simulated' as const,
    provider: 'simulated' as const,
    ...(providerNote ? { providerNote } : {}),
    recipient: toEmail,
    eventType,
    messageId: `MAIL-${tag}-${String(Date.now()).slice(-7)}`,
    subject: emailContent.subject,
    sentAt,
  };
}

function normalizeApiPath(rawPathname: string): string {
  let pathname = rawPathname;
  if (pathname.startsWith('/.netlify/functions/api')) {
    const rest = pathname.slice('/.netlify/functions/api'.length);
    pathname = `/api${rest.startsWith('/') ? rest : `/${rest}`}`;
  }
  return pathname.replace(/\/+$/, '') || '/';
}

function parseSeats(raw: unknown): string[] {
  return Array.isArray(raw)
    ? raw
        .filter((s): s is string => typeof s === 'string')
        .slice(0, 6)
        .map((s) => s.replace(/[\r\n]/g, '').trim().slice(0, 10))
    : [];
}

function parsePassengers(raw: unknown) {
  return Array.isArray(raw)
    ? raw.slice(0, 6).map((p: unknown) => {
        const item = (p ?? {}) as Record<string, unknown>;
        return {
          seatId: asCleanString(item.seatId, 10),
          name: asCleanString(item.name, 80),
          age:
            typeof item.age === 'number' && Number.isFinite(item.age)
              ? Math.max(1, Math.min(120, Math.round(item.age)))
              : 0,
          gender: asCleanString(item.gender, 12),
        };
      })
    : [];
}

function parseReminderPayload(body: Record<string, unknown>) {
  const pnr = asCleanString(body.pnr, 20);
  const toEmail = typeof body.to === 'string' ? sanitizeEmailAddress(body.to) : null;
  const journeyDate = asCleanString(body.journeyDate, 20);
  const departureTime = asCleanString(body.departureTime, 10);
  if (!PNR_PATTERN.test(pnr)) {
    return { error: 'Invalid PNR format.' as const };
  }
  if (!toEmail) {
    return { error: 'Valid passenger email address is required.' as const };
  }

  const input: DepartureReminderEmailInput = {
    pnr,
    busName: asCleanString(body.busName, 100) || 'Sagarika Express Coach',
    serviceCode: asCleanString(body.serviceCode, 20),
    registrationNumber: asCleanString(body.registrationNumber, 30),
    from: asCleanString(body.from, 60),
    toCity: asCleanString(body.toCity, 60),
    journeyDate,
    departureTime,
    arrivalTime: asCleanString(body.arrivalTime, 10),
    boardingPointName: asCleanString(body.boardingPointName, 120) || 'Scheduled Boarding Point',
    seats: parseSeats(body.seats),
    passengers: parsePassengers(body.passengers),
  };

  return { pnr, toEmail, input };
}

/**
 * Pure Web Standard (Request -> Response) handler for Netlify Functions v2.
 * Uses native fetch, pure ESM @google/genai, and native ReadableStream SSE streaming
 * with zero CommonJS Express/Nodemailer bundling pitfalls.
 */
export async function handleNetlifyApiRequest(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const pathname = normalizeApiPath(url.pathname);
  const method = req.method.toUpperCase();

  // 1. Health / Deployment diagnostics
  if (method === 'GET' && pathname === '/api/health') {
    const brevoConfigured = Boolean(process.env.BREVO_API_KEY?.trim());
    const brevoSenderConfigured = Boolean(process.env.BREVO_SENDER_EMAIL?.trim());
    const fast2smsConfigured = Boolean(process.env.FAST2SMS_API_KEY?.trim());
    const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
    return jsonResponse({
      ok: true,
      runtime: 'netlify-functions-v2',
      brevoConfigured,
      brevoSenderConfigured,
      emailConfigured: brevoConfigured,
      fast2smsConfigured,
      geminiConfigured,
    });
  }

  // 2. Streaming Multi-Turn Gemini AI Chat
  if (method === 'POST' && pathname === '/api/chat') {
    const body = await readJsonBody(req);
    const message = sanitizeUserChatMessage(body.message);
    if (!message) {
      return jsonResponse({ error: 'Please enter a message before sending.' }, 400);
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return jsonResponse(
        {
          error:
            'GEMINI_API_KEY is missing on this host. Add GEMINI_API_KEY in Netlify Site configuration > Environment variables (or AI Studio Settings > Secrets) and redeploy.',
        },
        503
      );
    }

    const { GoogleGenAI, ThinkingLevel } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey });

    const language = body.language === 'bn' ? 'bn' : 'en';
    const { model } = resolveChatModel(body.mode);
    const history = sanitizeChatHistory(body.history);
    const systemInstruction = buildSagarikaSystemInstruction(language);

    const openChatStream = async () => {
      const chat = ai.chats.create({
        model,
        history,
        config: {
          systemInstruction,
          ...(model === 'gemini-4-hydrogen'
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
        },
      });
      return chat.sendMessageStream({ message });
    };

    let streamResponse: AsyncGenerator<GenerateContentResponse> | null = null;
    let lastError: unknown = null;

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        streamResponse = await openChatStream();
        break;
      } catch (err) {
        lastError = err;
        const classified = classifyGeminiApiError(err);
        if (!classified.retryable || attempt === 1) {
          return jsonResponse({ error: classified.userMessage }, classified.httpStatus);
        }
        await new Promise((resolve) => setTimeout(resolve, 450 * (attempt + 1)));
      }
    }

    if (!streamResponse) {
      const classified = classifyGeminiApiError(lastError);
      return jsonResponse({ error: classified.userMessage }, classified.httpStatus);
    }

    const encoder = new TextEncoder();
    const activeStream = streamResponse;
    const readable = new ReadableStream<Uint8Array>({
      async start(controller) {
        let emittedAnyChunk = false;
        try {
          for await (const chunk of activeStream) {
            const chunkText = (chunk as GenerateContentResponse).text;
            if (chunkText) {
              emittedAnyChunk = true;
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify({ chunk: chunkText })}\n\n`)
              );
            }
          }
          if (!emittedAnyChunk) {
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  error: 'Gemini returned an empty response. Please try asking again.',
                })}\n\n`
              )
            );
          } else {
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ done: true, model })}\n\n`)
            );
          }
        } catch (err) {
          const classified = classifyGeminiApiError(err);
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ error: classified.userMessage })}\n\n`)
          );
        } finally {
          controller.close();
        }
      },
    });

    return new Response(readable, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
      },
    });
  }

  // 3. Passenger Ticket Email (Booked, Confirmed, Cancelled)
  if (method === 'POST' && pathname === '/api/notifications/email') {
    const body = await readJsonBody(req);
    const toEmail = typeof body.to === 'string' ? sanitizeEmailAddress(body.to) : null;
    const eventType =
      body.eventType === 'booked' ||
      body.eventType === 'confirmed' ||
      body.eventType === 'cancelled'
        ? body.eventType
        : null;
    const pnr = asCleanString(body.pnr, 20);

    if (!toEmail) return jsonResponse({ error: 'Valid passenger email address is required.' }, 400);
    if (!eventType) return jsonResponse({ error: 'Invalid email notification event type.' }, 400);
    if (!PNR_PATTERN.test(pnr)) return jsonResponse({ error: 'Invalid PNR format.' }, 400);

    const totalPayable =
      typeof body.totalPayable === 'number' && Number.isFinite(body.totalPayable) && body.totalPayable >= 0
        ? Math.round(body.totalPayable)
        : 0;
    const refundAmount =
      typeof body.refundAmount === 'number' && Number.isFinite(body.refundAmount) && body.refundAmount >= 0
        ? Math.round(body.refundAmount)
        : 0;

    const emailContent = buildTicketEmailContent({
      eventType,
      pnr,
      busName: asCleanString(body.busName, 100),
      serviceCode: asCleanString(body.serviceCode, 20),
      from: asCleanString(body.from, 60),
      toCity: asCleanString(body.toCity, 60),
      journeyDate: asCleanString(body.journeyDate, 20),
      departureTime: asCleanString(body.departureTime, 10),
      arrivalTime: asCleanString(body.arrivalTime, 10),
      seats: parseSeats(body.seats),
      passengers: parsePassengers(body.passengers),
      totalPayable,
      paymentDetailLabel: asCleanString(body.paymentDetailLabel, 80),
      paymentMethod: asCleanString(body.paymentMethod, 20),
      refundAmount,
    });

    return jsonResponse(await sendTransactionalEmail({ toEmail, eventType, emailContent }));
  }

  // 4. Operator New Booking Alert Email
  if (method === 'POST' && pathname === '/api/notifications/owner-booking-alert') {
    const body = await readJsonBody(req);
    const pnr = asCleanString(body.pnr, 20);
    const contactPhone = asCleanString(body.contactPhone, 15).replace(/\D/g, '');
    const contactEmail =
      typeof body.contactEmail === 'string'
        ? sanitizeEmailAddress(body.contactEmail) || asCleanString(body.contactEmail, 120)
        : '';

    if (!PNR_PATTERN.test(pnr)) return jsonResponse({ error: 'Invalid PNR format.' }, 400);
    if (!PHONE_PATTERN.test(contactPhone)) {
      return jsonResponse({ error: 'Invalid passenger phone number.' }, 400);
    }

    const totalPayable =
      typeof body.totalPayable === 'number' && Number.isFinite(body.totalPayable) && body.totalPayable >= 0
        ? Math.round(body.totalPayable)
        : 0;

    const operatorEmail = getOperatorSenderEmail();
    const emailContent = buildOperatorNewBookingEmailContent({
      pnr,
      busName: asCleanString(body.busName, 100),
      serviceCode: asCleanString(body.serviceCode, 20),
      registrationNumber: asCleanString(body.registrationNumber, 30),
      from: asCleanString(body.from, 60),
      toCity: asCleanString(body.toCity, 60),
      journeyDate: asCleanString(body.journeyDate, 20),
      departureTime: asCleanString(body.departureTime, 10),
      arrivalTime: asCleanString(body.arrivalTime, 10),
      seats: parseSeats(body.seats),
      passengers: parsePassengers(body.passengers),
      contactPhone,
      contactEmail,
      totalPayable,
      paymentDetailLabel: asCleanString(body.paymentDetailLabel, 80),
      paymentMethod: asCleanString(body.paymentMethod, 20),
    });

    return jsonResponse(
      await sendTransactionalEmail({
        toEmail: operatorEmail,
        eventType: 'new_booking_operator_alert',
        emailContent,
      })
    );
  }

  // 5. Food Order Alert + Optional Passenger Receipt
  if (method === 'POST' && pathname === '/api/notifications/food-order') {
    const body = await readJsonBody(req);
    const orderId = asCleanString(body.orderId, 24);
    const passengerPhone = asCleanString(body.passengerPhone, 15).replace(/\D/g, '');
    const seatNumber = asCleanString(body.seatNumber, 20).toUpperCase();
    const busNumber = asCleanString(body.busNumber, 40).toUpperCase();
    const passengerName = asCleanString(body.passengerName, 80) || `Passenger (${seatNumber})`;
    const busName = asCleanString(body.busName, 100) || 'Sagarika Express Coach';
    const journeyDate = asCleanString(body.journeyDate, 20);
    const pnrRaw = asCleanString(body.pnr, 20);
    const pnr = PNR_PATTERN.test(pnrRaw) ? pnrRaw : undefined;
    const paymentMethod = body.paymentMethod === 'upi' ? 'upi' : 'cash';
    const upiRef = asCleanString(body.upiRef, 60) || undefined;
    const notes = asCleanString(body.notes, 160) || undefined;
    const passengerEmail =
      typeof body.passengerEmail === 'string'
        ? sanitizeEmailAddress(body.passengerEmail)
        : null;

    if (!FOOD_ORDER_ID_PATTERN.test(orderId)) return jsonResponse({ error: 'Invalid food order ID.' }, 400);
    if (!PHONE_PATTERN.test(passengerPhone)) return jsonResponse({ error: 'Invalid passenger phone number.' }, 400);
    if (!seatNumber || !busNumber) {
      return jsonResponse({ error: 'Seat number and bus number are required.' }, 400);
    }

    const items = Array.isArray(body.items)
      ? body.items
          .slice(0, 20)
          .map((raw: unknown) => {
            const item = (raw ?? {}) as Record<string, unknown>;
            const qty =
              typeof item.qty === 'number' && Number.isFinite(item.qty)
                ? Math.max(1, Math.min(20, Math.round(item.qty)))
                : 0;
            const unitPrice =
              typeof item.unitPrice === 'number' && Number.isFinite(item.unitPrice)
                ? Math.max(0, Math.min(5000, Math.round(item.unitPrice)))
                : 0;
            return {
              id: asCleanString(item.id, 40) || 'item',
              name: asCleanString(item.name, 80),
              qty,
              unitPrice,
            };
          })
          .filter((item) => item.name.length > 0 && item.qty > 0)
      : [];

    if (items.length === 0) return jsonResponse({ error: 'At least one food item is required.' }, 400);

    const computedTotal = items.reduce((sum, i) => sum + i.unitPrice * i.qty, 0);
    const totalAmount =
      typeof body.totalAmount === 'number' && Number.isFinite(body.totalAmount) && body.totalAmount >= 0
        ? Math.round(body.totalAmount)
        : computedTotal;

    const operatorEmailAddress = getOperatorSenderEmail();
    const operatorContent = buildFoodOrderEmailContent({
      audience: 'operator',
      orderId,
      pnr,
      passengerName,
      passengerPhone,
      seatNumber,
      busNumber,
      busName,
      journeyDate,
      items,
      totalAmount,
      paymentMethod,
      upiRef,
      notes,
    });

    const operatorEmailResult = await sendTransactionalEmail({
      toEmail: operatorEmailAddress,
      eventType: 'food_order_alert',
      emailContent: operatorContent,
    });

    let passengerEmailResult = null;
    if (passengerEmail && passengerEmail !== operatorEmailAddress) {
      const passengerContent = buildFoodOrderEmailContent({
        audience: 'passenger',
        orderId,
        pnr,
        passengerName,
        passengerPhone,
        seatNumber,
        busNumber,
        busName,
        journeyDate,
        items,
        totalAmount,
        paymentMethod,
        upiRef,
        notes,
      });
      passengerEmailResult = await sendTransactionalEmail({
        toEmail: passengerEmail,
        eventType: 'food_order_receipt',
        emailContent: passengerContent,
      });
    }

    return jsonResponse({
      ok: true,
      operatorEmail: operatorEmailResult,
      passengerEmail: passengerEmailResult,
    });
  }

  // 6. Food Delivered Passenger Email
  if (method === 'POST' && pathname === '/api/notifications/food-delivered') {
    const body = await readJsonBody(req);
    const toEmail = typeof body.to === 'string' ? sanitizeEmailAddress(body.to) : null;
    const orderId = asCleanString(body.orderId, 24);
    const passengerPhone = asCleanString(body.passengerPhone, 15).replace(/\D/g, '');
    const seatNumber = asCleanString(body.seatNumber, 20).toUpperCase();
    const busNumber = asCleanString(body.busNumber, 40).toUpperCase();
    const passengerName = asCleanString(body.passengerName, 80) || `Passenger (${seatNumber})`;
    const busName = asCleanString(body.busName, 100) || 'Sagarika Express Coach';
    const journeyDate = asCleanString(body.journeyDate, 20);
    const pnrRaw = asCleanString(body.pnr, 20);
    const pnr = PNR_PATTERN.test(pnrRaw) ? pnrRaw : undefined;

    if (!toEmail) return jsonResponse({ error: 'Valid passenger email address is required.' }, 400);
    if (!FOOD_ORDER_ID_PATTERN.test(orderId)) return jsonResponse({ error: 'Invalid food order ID.' }, 400);

    const items = Array.isArray(body.items)
      ? body.items
          .slice(0, 20)
          .map((raw: unknown) => {
            const item = (raw ?? {}) as Record<string, unknown>;
            const qty =
              typeof item.qty === 'number' && Number.isFinite(item.qty)
                ? Math.max(1, Math.min(20, Math.round(item.qty)))
                : 1;
            const unitPrice =
              typeof item.unitPrice === 'number' && Number.isFinite(item.unitPrice)
                ? Math.max(0, Math.min(5000, Math.round(item.unitPrice)))
                : 0;
            return {
              id: asCleanString(item.id, 40) || 'item',
              name: asCleanString(item.name, 80),
              qty,
              unitPrice,
            };
          })
          .filter((item) => item.name.length > 0)
      : [];

    const computedTotal = items.reduce((sum, i) => sum + i.unitPrice * i.qty, 0);
    const totalAmount =
      typeof body.totalAmount === 'number' && Number.isFinite(body.totalAmount) && body.totalAmount >= 0
        ? Math.round(body.totalAmount)
        : computedTotal;

    const emailContent = buildFoodDeliveredEmailContent({
      orderId,
      pnr,
      passengerName,
      passengerPhone,
      seatNumber: seatNumber || 'Seat',
      busNumber: busNumber || 'Coach',
      busName,
      journeyDate,
      items,
      totalAmount,
      deliveredAt: asCleanString(body.deliveredAt, 40) || new Date().toISOString(),
    });

    return jsonResponse(
      await sendTransactionalEmail({
        toEmail,
        eventType: 'food_order_delivered',
        emailContent,
      })
    );
  }

  // 7. Boarding & Ride Complete Email
  if (method === 'POST' && pathname === '/api/notifications/ride-status') {
    const body = await readJsonBody(req);
    const toEmail = typeof body.to === 'string' ? sanitizeEmailAddress(body.to) : null;
    const pnr = asCleanString(body.pnr, 20);
    const rideEvent =
      body.rideEvent === 'boarded' || body.rideEvent === 'completed'
        ? body.rideEvent
        : null;

    if (!toEmail) return jsonResponse({ error: 'Valid passenger email address is required.' }, 400);
    if (!PNR_PATTERN.test(pnr)) return jsonResponse({ error: 'Invalid PNR format.' }, 400);
    if (!rideEvent) return jsonResponse({ error: 'rideEvent must be "boarded" or "completed".' }, 400);

    const emailContent = buildRideStatusEmailContent({
      rideEvent,
      pnr,
      busName: asCleanString(body.busName, 100) || 'Sagarika Express Coach',
      serviceCode: asCleanString(body.serviceCode, 20),
      registrationNumber: asCleanString(body.registrationNumber, 30),
      from: asCleanString(body.from, 60),
      toCity: asCleanString(body.toCity, 60),
      journeyDate: asCleanString(body.journeyDate, 20),
      departureTime: asCleanString(body.departureTime, 10),
      arrivalTime: asCleanString(body.arrivalTime, 10),
      seats: parseSeats(body.seats),
      passengers: parsePassengers(body.passengers),
      eventAt: asCleanString(body.eventAt, 40) || new Date().toISOString(),
    });

    return jsonResponse(
      await sendTransactionalEmail({
        toEmail,
        eventType: rideEvent === 'boarded' ? 'ride_boarded' : 'ride_completed',
        emailContent,
      })
    );
  }

  // 8. Owner WhatsApp Confirmation
  if (method === 'POST' && pathname === '/api/notifications/whatsapp') {
    const body = await readJsonBody(req);
    const pnr = asCleanString(body.pnr, 20);
    const passengerPhone = asCleanString(body.passengerPhone, 15).replace(/\D/g, '').slice(-10);

    if (!PNR_PATTERN.test(pnr)) return jsonResponse({ error: 'Invalid PNR format.' }, 400);
    if (!PHONE_PATTERN.test(passengerPhone)) {
      return jsonResponse({ error: 'Valid 10-digit passenger WhatsApp number is required.' }, 400);
    }

    const totalPayable =
      typeof body.totalPayable === 'number' && Number.isFinite(body.totalPayable) && body.totalPayable >= 0
        ? Math.round(body.totalPayable)
        : 0;

    const ownerWhatsApp =
      asCleanString(process.env.WHATSAPP_OWNER_PHONE || OWNER_WHATSAPP_NUMBER, 15)
        .replace(/\D/g, '')
        .slice(-10) || OWNER_WHATSAPP_NUMBER;

    const message = buildWhatsAppConfirmationMessage({
      pnr,
      busName: asCleanString(body.busName, 100),
      serviceCode: asCleanString(body.serviceCode, 20),
      registrationNumber: asCleanString(body.registrationNumber, 30),
      from: asCleanString(body.from, 60),
      to: asCleanString(body.toCity, 60),
      journeyDate: asCleanString(body.journeyDate, 20),
      departureTime: asCleanString(body.departureTime, 10),
      arrivalTime: asCleanString(body.arrivalTime, 10),
      seats: parseSeats(body.seats),
      passengers: parsePassengers(body.passengers).map((p) => ({
        seatId: p.seatId,
        name: p.name,
      })),
      totalPayable,
      paymentDetailLabel: asCleanString(body.paymentDetailLabel, 80),
      ownerWhatsApp,
    });

    const waMeUrl =
      buildWhatsAppShareUrl(passengerPhone, message) ?? `https://wa.me/91${passengerPhone}`;
    const sentAt = new Date().toISOString();
    const waAccessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
    const waPhoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();

    if (waAccessToken && waPhoneNumberId && WHATSAPP_PHONE_ID_PATTERN.test(waPhoneNumberId)) {
      try {
        const waRes = await fetch(
          `https://graph.facebook.com/v21.0/${waPhoneNumberId}/messages`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${waAccessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              messaging_product: 'whatsapp',
              recipient_type: 'individual',
              to: `91${passengerPhone}`,
              type: 'text',
              text: { preview_url: false, body: message },
            }),
            signal: AbortSignal.timeout(10000),
          }
        );

        if (waRes.ok) {
          const waData = (await waRes.json().catch(() => ({}))) as {
            messages?: Array<{ id?: string }>;
          };
          const messageId =
            typeof waData.messages?.[0]?.id === 'string'
              ? waData.messages[0].id.slice(0, 80)
              : `WA-${Date.now()}`;
          return jsonResponse({
            ok: true,
            deliveryMode: 'api',
            ownerWhatsApp,
            passengerWhatsApp: passengerPhone,
            pnr,
            message,
            waMeUrl,
            messageId,
            sentAt,
          });
        }
      } catch {
        // Fall back to 1-tap wa.me link
      }
    }

    return jsonResponse({
      ok: true,
      deliveryMode: 'wa_me_link',
      ownerWhatsApp,
      passengerWhatsApp: passengerPhone,
      pnr,
      message,
      waMeUrl,
      sentAt,
    });
  }

  // 9. Fast2SMS Minimal Owner-Confirmed SMS
  if (method === 'POST' && pathname === '/api/notifications/sms') {
    const body = await readJsonBody(req);
    const rawPhone = asCleanString(body.phone, 20);
    const passengerName = asCleanString(body.passengerName, 60) || 'Passenger';
    const rawPnr = asCleanString(body.pnr, 20);
    const pnr = PNR_PATTERN.test(rawPnr) ? rawPnr : '';

    const fast2smsPayload = buildFast2SmsPayload({ phone: rawPhone, passengerName });
    if (!fast2smsPayload) {
      return jsonResponse({ error: 'Valid 10-digit Indian mobile number is required.' }, 400);
    }

    const dispatchedAt = new Date().toISOString();
    const fast2smsApiKey = process.env.FAST2SMS_API_KEY?.trim();
    let providerNote: string | undefined;

    if (fast2smsApiKey) {
      try {
        const smsRes = await fetch(FAST2SMS_API_URL, {
          method: 'POST',
          headers: {
            authorization: fast2smsApiKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(fast2smsPayload),
          signal: AbortSignal.timeout(10000),
        });
        const smsData = (await smsRes.json().catch(() => ({}))) as {
          return?: unknown;
          request_id?: unknown;
          message?: unknown;
        };

        if (smsRes.ok && smsData.return === true) {
          const requestId =
            typeof smsData.request_id === 'string' && smsData.request_id.trim()
              ? smsData.request_id.trim().slice(0, 48)
              : `F2S-${Date.now()}`;
          return jsonResponse({
            ok: true,
            deliveryMode: 'fast2sms',
            refId: requestId,
            phone: fast2smsPayload.numbers,
            senderId: 'FSTSMS',
            message: fast2smsPayload.message,
            dispatchedAt,
            eventType: 'confirmed',
          });
        }

        const errMsg = Array.isArray(smsData.message)
          ? smsData.message.map((m) => String(m)).join(' ')
          : typeof smsData.message === 'string'
          ? smsData.message
          : `HTTP ${smsRes.status}`;
        providerNote = `Fast2SMS ${smsRes.status}: ${errMsg.slice(0, 120)}`;
      } catch (err) {
        const msg = err instanceof Error ? err.message.slice(0, 120) : 'Network error';
        providerNote = `Fast2SMS request failed: ${msg}`;
      }
    } else {
      providerNote =
        'Set FAST2SMS_API_KEY in Netlify Environment Variables (then redeploy) to send live SMS.';
    }

    const pnrDigits = pnr.replace(/[^0-9]/g, '').slice(-4) || '0000';
    return jsonResponse({
      ok: true,
      deliveryMode: 'simulated',
      refId: `SGK-SMS-CNF-${pnrDigits}${String(Date.now()).slice(-4)}`,
      phone: fast2smsPayload.numbers,
      senderId: 'FSTSMS',
      message: fast2smsPayload.message,
      dispatchedAt,
      eventType: 'confirmed',
      ...(providerNote ? { providerNote } : {}),
    });
  }

  // 10. Departure Reminders (Schedule, Immediate Dispatch, Status)
  if (method === 'POST' && pathname === '/api/reminders/schedule') {
    const body = await readJsonBody(req);
    const parsed = parseReminderPayload(body);
    if ('error' in parsed) return jsonResponse({ error: parsed.error }, 400);

    const { pnr, toEmail, input } = parsed;
    const windowInfo = evaluateDepartureReminderWindow(input.journeyDate, input.departureTime);
    if (windowInfo.state === 'invalid' || windowInfo.departureMs === null || windowInfo.reminderAtMs === null) {
      return jsonResponse({ error: 'Valid journeyDate (YYYY-MM-DD) and departureTime (HH:MM) required.' }, 400);
    }

    const minutesUntilDeparture = Math.max(0, Math.round(windowInfo.msUntilDeparture / 60000));
    if (windowInfo.state === 'departed') {
      return jsonResponse({
        ok: true,
        pnr,
        status: 'departed',
        reminderAtIso: new Date(windowInfo.reminderAtMs).toISOString(),
        departureIso: new Date(windowInfo.departureMs).toISOString(),
        minutesUntilDeparture: 0,
      });
    }

    if (windowInfo.shouldTrigger2HourReminder) {
      const emailContent = buildDepartureReminderEmailContent(input);
      const dispatch = await sendTransactionalEmail({
        toEmail,
        eventType: 'departure_reminder',
        emailContent,
      });
      return jsonResponse({
        ok: true,
        pnr,
        status: 'sent_immediately',
        reminderAtIso: new Date(windowInfo.reminderAtMs).toISOString(),
        departureIso: new Date(windowInfo.departureMs).toISOString(),
        minutesUntilDeparture,
        deliveryMode: dispatch.deliveryMode,
        messageId: dispatch.messageId,
      });
    }

    return jsonResponse({
      ok: true,
      pnr,
      status: 'scheduled',
      reminderAtIso: new Date(windowInfo.departureMs - TWO_HOURS_MS).toISOString(),
      departureIso: new Date(windowInfo.departureMs).toISOString(),
      minutesUntilDeparture,
    });
  }

  if (method === 'POST' && pathname === '/api/notifications/departure-reminder') {
    const body = await readJsonBody(req);
    const parsed = parseReminderPayload(body);
    if ('error' in parsed) return jsonResponse({ error: parsed.error }, 400);

    const emailContent = buildDepartureReminderEmailContent(parsed.input);
    return jsonResponse(
      await sendTransactionalEmail({
        toEmail: parsed.toEmail,
        eventType: 'departure_reminder',
        emailContent,
      })
    );
  }

  if (method === 'GET' && pathname === '/api/reminders/status') {
    const pnr = asCleanString(url.searchParams.get('pnr'), 20);
    if (!PNR_PATTERN.test(pnr)) return jsonResponse({ error: 'Invalid PNR format.' }, 400);
    return jsonResponse({ scheduled: false, pnr });
  }

  return jsonResponse({ error: `API route not found: ${method} ${pathname}` }, 404);
}
