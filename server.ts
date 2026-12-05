import 'dotenv/config';
import { GenerateContentResponse, ThinkingLevel } from '@google/genai';
import express from 'express';
import fs from 'fs';
import nodemailer from 'nodemailer';
import path from 'path';
import { fileURLToPath } from 'url';
import { getServerGeminiClient } from './server/geminiClient';
import {
  buildSagarikaSystemInstruction,
  classifyGeminiApiError,
  resolveChatModel,
  sanitizeChatHistory,
  sanitizeUserChatMessage,
} from './src/utils/geminiChatHelpers';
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
} from './src/utils/notificationService';
import {
  evaluateDepartureReminderWindow,
  TWO_HOURS_MS,
} from './src/utils/departureReminder';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PNR_PATTERN = /^SGK-[0-9]{6}$/;
const FOOD_ORDER_ID_PATTERN = /^(FD|FOOD)-[0-9]{4,8}$/;
const PHONE_PATTERN = /^[6-9][0-9]{9}$/;
const WHATSAPP_PHONE_ID_PATTERN = /^[0-9]{6,25}$/;
const PORT = Number(process.env.PORT) || 3000;
const BREVO_SMTP_API_URL = 'https://api.brevo.com/v3/smtp/email';
const FAST2SMS_API_URL = 'https://www.fast2sms.com/dev/bulkV2';

interface EmailRequestBody {
  to?: unknown;
  eventType?: unknown;
  pnr?: unknown;
  busName?: unknown;
  serviceCode?: unknown;
  from?: unknown;
  toCity?: unknown;
  journeyDate?: unknown;
  departureTime?: unknown;
  arrivalTime?: unknown;
  seats?: unknown;
  passengers?: unknown;
  totalPayable?: unknown;
  paymentDetailLabel?: unknown;
  paymentMethod?: unknown;
  refundAmount?: unknown;
}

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

async function sendTransactionalEmail(params: {
  toEmail: string;
  eventType: EmailEventType;
  emailContent: TicketEmailContent;
}) {
  const { toEmail, eventType, emailContent } = params;
  const brevoApiKey = process.env.BREVO_API_KEY?.trim();
  const brevoSenderEmail = getOperatorSenderEmail();
  const brevoSenderName = asCleanString(process.env.BREVO_SENDER_NAME || 'Sagarika Express', 70);

  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  const smtpPort = Number(process.env.SMTP_PORT || '587');
  const smtpFrom = process.env.SMTP_FROM?.trim() || smtpUser || 'tickets@sagarikaexpress.in';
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
          code?: unknown;
          message?: unknown;
        };
        const rawMessage =
          typeof errBody.message === 'string'
            ? errBody.message
            : `HTTP ${brevoRes.status}`;
        if (/unrecognised IP|unrecognized IP|authorised_ips/i.test(rawMessage)) {
          console.warn(`Brevo IP restriction fallback (${brevoRes.status}):`, rawMessage.slice(0, 140));
          providerNote =
            'Brevo blocked this cloud server IP. Disable "Authorized IPs" in Brevo Security (app.brevo.com/security/authorised_ips) to send live emails.';
        } else {
          console.warn(`Brevo dispatch fallback (${brevoRes.status}):`, rawMessage.slice(0, 140));
          providerNote = `Brevo ${brevoRes.status}: ${rawMessage.slice(0, 120)}`;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message.slice(0, 120) : 'Network error';
        console.warn('Brevo request fallback:', msg);
        providerNote = `Brevo request failed: ${msg}`;
      }
    }
  }

  if (smtpHost && smtpUser && smtpPass) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: Number.isFinite(smtpPort) ? smtpPort : 587,
        secure: smtpPort === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });

      const info = await transporter.sendMail({
        from: `"Sagarika Express" <${smtpFrom}>`,
        to: toEmail,
        subject: emailContent.subject,
        text: emailContent.text,
        html: emailContent.html,
      });

      return {
        ok: true,
        deliveryMode: 'smtp' as const,
        provider: 'smtp' as const,
        recipient: toEmail,
        eventType,
        messageId: (info.messageId || `SMTP-${Date.now()}`).slice(0, 60),
        subject: emailContent.subject,
        sentAt,
      };
    } catch (err) {
      console.error(
        'SMTP dispatch error:',
        err instanceof Error ? err.message : 'Unknown SMTP error'
      );
    }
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
  const fallbackId = `MAIL-${tag}-${String(Date.now()).slice(-7)}`;
  return {
    ok: true,
    deliveryMode: 'simulated' as const,
    provider: 'simulated' as const,
    ...(providerNote ? { providerNote } : {}),
    recipient: toEmail,
    eventType,
    messageId: fallbackId,
    subject: emailContent.subject,
    sentAt,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    const brevoConfigured = Boolean(process.env.BREVO_API_KEY?.trim());
    const smtpConfigured = Boolean(
      process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS
    );
    const fast2smsConfigured = Boolean(process.env.FAST2SMS_API_KEY?.trim());
    const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
    res.json({
      ok: true,
      brevoConfigured,
      smtpConfigured,
      emailConfigured: brevoConfigured || smtpConfigured,
      fast2smsConfigured,
      geminiConfigured,
    });
  });

  // ============================================================================
  // Server-Side Multi-Turn Gemini AI Support Chat (SSE Streaming)
  // ============================================================================
  app.post('/api/chat', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const message = sanitizeUserChatMessage(body.message);
    if (!message) {
      res.status(400).json({ error: 'Please enter a message before sending.' });
      return;
    }

    const ai = getServerGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini AI assistant is not configured. Please verify GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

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
          console.warn('Gemini chat request error:', classified.httpStatus);
          res.status(classified.httpStatus).json({ error: classified.userMessage });
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 450 * (attempt + 1)));
      }
    }

    if (!streamResponse) {
      const classified = classifyGeminiApiError(lastError);
      res.status(classified.httpStatus).json({ error: classified.userMessage });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let emittedAnyChunk = false;
    try {
      for await (const chunk of streamResponse) {
        if (res.writableEnded) break;
        const chunkText = (chunk as GenerateContentResponse).text;
        if (chunkText) {
          emittedAnyChunk = true;
          res.write(`data: ${JSON.stringify({ chunk: chunkText })}\n\n`);
        }
      }

      if (!emittedAnyChunk && !res.writableEnded) {
        res.write(
          `data: ${JSON.stringify({
            error: 'Gemini returned an empty response. Please try asking again.',
          })}\n\n`
        );
      } else if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify({ done: true, model })}\n\n`);
      }
    } catch (err) {
      const classified = classifyGeminiApiError(err);
      console.warn('Gemini chat stream interrupted:', classified.httpStatus);
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify({ error: classified.userMessage })}\n\n`);
      }
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  app.post('/api/notifications/email', async (req, res) => {
    const body = (req.body ?? {}) as EmailRequestBody;
    const toEmail = typeof body.to === 'string' ? sanitizeEmailAddress(body.to) : null;
    const eventType =
      body.eventType === 'booked' ||
      body.eventType === 'confirmed' ||
      body.eventType === 'cancelled'
        ? body.eventType
        : null;
    const pnr = asCleanString(body.pnr, 20);

    if (!toEmail) {
      res.status(400).json({ error: 'Valid passenger email address is required.' });
      return;
    }
    if (!eventType) {
      res.status(400).json({ error: 'Invalid email notification event type.' });
      return;
    }
    if (!PNR_PATTERN.test(pnr)) {
      res.status(400).json({ error: 'Invalid PNR format.' });
      return;
    }

    const seats = Array.isArray(body.seats)
      ? body.seats
          .filter((s): s is string => typeof s === 'string')
          .slice(0, 6)
          .map((s) => s.replace(/[\r\n]/g, '').trim().slice(0, 10))
      : [];

    const passengers = Array.isArray(body.passengers)
      ? body.passengers.slice(0, 6).map((p: unknown) => {
          const item = (p ?? {}) as Record<string, unknown>;
          return {
            seatId: asCleanString(item.seatId, 10),
            name: asCleanString(item.name, 80),
            age: typeof item.age === 'number' && Number.isFinite(item.age) ? Math.max(1, Math.min(120, Math.round(item.age))) : 0,
            gender: asCleanString(item.gender, 12),
          };
        })
      : [];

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
      seats,
      passengers,
      totalPayable,
      paymentDetailLabel: asCleanString(body.paymentDetailLabel, 80),
      paymentMethod: asCleanString(body.paymentMethod, 20),
      refundAmount,
    });

    const dispatchResult = await sendTransactionalEmail({
      toEmail,
      eventType,
      emailContent,
    });
    res.json(dispatchResult);
  });

  // Immediate operator alert sent strictly to server-side BREVO_SENDER_EMAIL on every new booking
  app.post('/api/notifications/owner-booking-alert', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const pnr = asCleanString(body.pnr, 20);
    const contactPhone = asCleanString(body.contactPhone, 15).replace(/\D/g, '');
    const contactEmail =
      typeof body.contactEmail === 'string'
        ? sanitizeEmailAddress(body.contactEmail) || asCleanString(body.contactEmail, 120)
        : '';

    if (!PNR_PATTERN.test(pnr)) {
      res.status(400).json({ error: 'Invalid PNR format.' });
      return;
    }
    if (!PHONE_PATTERN.test(contactPhone)) {
      res.status(400).json({ error: 'Invalid passenger phone number.' });
      return;
    }

    const seats = Array.isArray(body.seats)
      ? body.seats
          .filter((s): s is string => typeof s === 'string')
          .slice(0, 6)
          .map((s) => s.replace(/[\r\n]/g, '').trim().slice(0, 10))
      : [];

    const passengers = Array.isArray(body.passengers)
      ? body.passengers.slice(0, 6).map((p: unknown) => {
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

    const totalPayable =
      typeof body.totalPayable === 'number' &&
      Number.isFinite(body.totalPayable) &&
      body.totalPayable >= 0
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
      seats,
      passengers,
      contactPhone,
      contactEmail,
      totalPayable,
      paymentDetailLabel: asCleanString(body.paymentDetailLabel, 80),
      paymentMethod: asCleanString(body.paymentMethod, 20),
    });

    const dispatchResult = await sendTransactionalEmail({
      toEmail: operatorEmail,
      eventType: 'new_booking_operator_alert',
      emailContent,
    });
    res.json(dispatchResult);
  });

  // Automatic Brevo email dispatch on every onboard food order (owner alert + optional passenger receipt)
  app.post('/api/notifications/food-order', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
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

    if (!FOOD_ORDER_ID_PATTERN.test(orderId)) {
      res.status(400).json({ error: 'Invalid food order ID.' });
      return;
    }
    if (!PHONE_PATTERN.test(passengerPhone)) {
      res.status(400).json({ error: 'Invalid passenger phone number.' });
      return;
    }
    if (!seatNumber || !busNumber) {
      res.status(400).json({ error: 'Seat number and bus number are required.' });
      return;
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

    if (items.length === 0) {
      res.status(400).json({ error: 'At least one food item is required.' });
      return;
    }

    const computedTotal = items.reduce((sum, i) => sum + i.unitPrice * i.qty, 0);
    const totalAmount =
      typeof body.totalAmount === 'number' &&
      Number.isFinite(body.totalAmount) &&
      body.totalAmount >= 0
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

    res.json({
      ok: true,
      operatorEmail: operatorEmailResult,
      passengerEmail: passengerEmailResult,
    });
  });

  // Automatic passenger email notification when owner confirms onboard food delivery
  app.post('/api/notifications/food-delivered', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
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

    if (!toEmail) {
      res.status(400).json({ error: 'Valid passenger email address is required.' });
      return;
    }
    if (!FOOD_ORDER_ID_PATTERN.test(orderId)) {
      res.status(400).json({ error: 'Invalid food order ID.' });
      return;
    }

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
      typeof body.totalAmount === 'number' &&
      Number.isFinite(body.totalAmount) &&
      body.totalAmount >= 0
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

    const dispatchResult = await sendTransactionalEmail({
      toEmail,
      eventType: 'food_order_delivered',
      emailContent,
    });
    res.json(dispatchResult);
  });

  // Automatic passenger email when boarding is verified or ride is completed
  app.post('/api/notifications/ride-status', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const toEmail = typeof body.to === 'string' ? sanitizeEmailAddress(body.to) : null;
    const pnr = asCleanString(body.pnr, 20);
    const rideEvent =
      body.rideEvent === 'boarded' || body.rideEvent === 'completed'
        ? body.rideEvent
        : null;

    if (!toEmail) {
      res.status(400).json({ error: 'Valid passenger email address is required.' });
      return;
    }
    if (!PNR_PATTERN.test(pnr)) {
      res.status(400).json({ error: 'Invalid PNR format.' });
      return;
    }
    if (!rideEvent) {
      res.status(400).json({ error: 'rideEvent must be "boarded" or "completed".' });
      return;
    }

    const seats = Array.isArray(body.seats)
      ? body.seats
          .filter((s): s is string => typeof s === 'string')
          .slice(0, 6)
          .map((s) => s.replace(/[\r\n]/g, '').trim().slice(0, 10))
      : [];

    const passengers = Array.isArray(body.passengers)
      ? body.passengers.slice(0, 6).map((p: unknown) => {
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
      seats,
      passengers,
      eventAt: asCleanString(body.eventAt, 40) || new Date().toISOString(),
    });

    const dispatchResult = await sendTransactionalEmail({
      toEmail,
      eventType: rideEvent === 'boarded' ? 'ride_boarded' : 'ride_completed',
      emailContent,
    });
    res.json(dispatchResult);
  });

  // Owner WhatsApp confirmation notification (from Owner WhatsApp 9547048385 -> Passenger WhatsApp)
  app.post('/api/notifications/whatsapp', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const pnr = asCleanString(body.pnr, 20);
    const passengerPhone = asCleanString(body.passengerPhone, 15).replace(/\D/g, '').slice(-10);

    if (!PNR_PATTERN.test(pnr)) {
      res.status(400).json({ error: 'Invalid PNR format.' });
      return;
    }
    if (!PHONE_PATTERN.test(passengerPhone)) {
      res.status(400).json({ error: 'Valid 10-digit passenger WhatsApp number is required.' });
      return;
    }

    const seats = Array.isArray(body.seats)
      ? body.seats
          .filter((s): s is string => typeof s === 'string')
          .slice(0, 6)
          .map((s) => s.replace(/[\r\n]/g, '').trim().slice(0, 10))
      : [];

    const passengers = Array.isArray(body.passengers)
      ? body.passengers.slice(0, 6).map((p: unknown) => {
          const item = (p ?? {}) as Record<string, unknown>;
          return {
            seatId: asCleanString(item.seatId, 10),
            name: asCleanString(item.name, 80),
          };
        })
      : [];

    const totalPayable =
      typeof body.totalPayable === 'number' &&
      Number.isFinite(body.totalPayable) &&
      body.totalPayable >= 0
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
      seats,
      passengers,
      totalPayable,
      paymentDetailLabel: asCleanString(body.paymentDetailLabel, 80),
      ownerWhatsApp,
    });

    const waMeUrl =
      buildWhatsAppShareUrl(passengerPhone, message) ??
      `https://wa.me/91${passengerPhone}`;
    const sentAt = new Date().toISOString();

    const waAccessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
    const waPhoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();

    if (
      waAccessToken &&
      waPhoneNumberId &&
      WHATSAPP_PHONE_ID_PATTERN.test(waPhoneNumberId)
    ) {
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
          res.json({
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
          return;
        }
        console.warn(`WhatsApp Cloud API fallback (${waRes.status})`);
      } catch (err) {
        console.warn(
          'WhatsApp Cloud API fallback:',
          err instanceof Error ? err.message.slice(0, 120) : 'Network error'
        );
      }
    }

    res.json({
      ok: true,
      deliveryMode: 'wa_me_link',
      ownerWhatsApp,
      passengerWhatsApp: passengerPhone,
      pnr,
      message,
      waMeUrl,
      sentAt,
    });
  });

  // Server-side Fast2SMS dispatch for owner ticket confirmation
  // Strictly sends ONLY: "<Passenger Name>, your ticket booking confirmed by owner."
  app.post('/api/notifications/sms', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawPhone = asCleanString(body.phone, 20);
    const passengerName = asCleanString(body.passengerName, 60) || 'Passenger';
    const rawPnr = asCleanString(body.pnr, 20);
    const pnr = PNR_PATTERN.test(rawPnr) ? rawPnr : '';

    const fast2smsPayload = buildFast2SmsPayload({
      phone: rawPhone,
      passengerName,
    });

    if (!fast2smsPayload) {
      res.status(400).json({ error: 'Valid 10-digit Indian mobile number is required.' });
      return;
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
          res.json({
            ok: true,
            deliveryMode: 'fast2sms',
            refId: requestId,
            phone: fast2smsPayload.numbers,
            senderId: 'FSTSMS',
            message: fast2smsPayload.message,
            dispatchedAt,
            eventType: 'confirmed',
          });
          return;
        }

        const errMsg = Array.isArray(smsData.message)
          ? smsData.message.map((m) => String(m)).join(' ')
          : typeof smsData.message === 'string'
          ? smsData.message
          : `HTTP ${smsRes.status}`;
        console.warn(`Fast2SMS dispatch fallback (${smsRes.status}):`, errMsg.slice(0, 140));
        providerNote = `Fast2SMS ${smsRes.status}: ${errMsg.slice(0, 120)}`;
      } catch (err) {
        const msg = err instanceof Error ? err.message.slice(0, 120) : 'Network error';
        console.warn('Fast2SMS request fallback:', msg);
        providerNote = `Fast2SMS request failed: ${msg}`;
      }
    } else {
      providerNote = 'Set FAST2SMS_API_KEY in Settings -> Secrets to send live SMS via Fast2SMS.';
    }

    const pnrDigits = pnr.replace(/[^0-9]/g, '').slice(-4) || '0000';
    res.json({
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
  });

  // ============================================================================
  // Automated 2-Hour Pre-Departure Reminder Scheduler (Brevo Transactional Email)
  // ============================================================================
  interface ScheduledDepartureReminder {
    pnr: string;
    toEmail: string;
    departureMs: number;
    reminderAtMs: number;
    input: DepartureReminderEmailInput;
    sentAt: string | null;
    messageId: string | null;
    deliveryMode: 'smtp' | 'simulated' | null;
  }

  const MAX_SCHEDULED_REMINDERS = 500;
  const scheduledReminders = new Map<string, ScheduledDepartureReminder>();

  const parseReminderPayload = (body: Record<string, unknown>) => {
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

    const seats = Array.isArray(body.seats)
      ? body.seats
          .filter((s): s is string => typeof s === 'string')
          .slice(0, 6)
          .map((s) => s.replace(/[\r\n]/g, '').trim().slice(0, 10))
      : [];

    const passengers = Array.isArray(body.passengers)
      ? body.passengers.slice(0, 6).map((p: unknown) => {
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
      seats,
      passengers,
    };

    return { pnr, toEmail, input };
  };

  const sweepDueReminders = async () => {
    const now = Date.now();
    for (const [pnr, item] of scheduledReminders.entries()) {
      // Prune reminders more than 24h after departure
      if (now > item.departureMs + 24 * 60 * 60 * 1000) {
        scheduledReminders.delete(pnr);
        continue;
      }
      if (!item.sentAt && now >= item.reminderAtMs && now < item.departureMs) {
        try {
          const emailContent = buildDepartureReminderEmailContent(item.input);
          const result = await sendTransactionalEmail({
            toEmail: item.toEmail,
            eventType: 'departure_reminder',
            emailContent,
          });
          item.sentAt = result.sentAt;
          item.messageId = result.messageId;
          item.deliveryMode = result.deliveryMode;
        } catch (err) {
          console.warn(
            `Departure reminder sweep error (${pnr}):`,
            err instanceof Error ? err.message.slice(0, 120) : 'Unknown error'
          );
        }
      }
    }
  };

  const reminderSweepInterval = setInterval(() => {
    void sweepDueReminders();
  }, 60_000);
  reminderSweepInterval.unref?.();

  app.post('/api/reminders/schedule', async (req, res) => {
    const parsed = parseReminderPayload((req.body ?? {}) as Record<string, unknown>);
    if ('error' in parsed) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const { pnr, toEmail, input } = parsed;
    const windowInfo = evaluateDepartureReminderWindow(input.journeyDate, input.departureTime);
    if (windowInfo.state === 'invalid' || windowInfo.departureMs === null || windowInfo.reminderAtMs === null) {
      res.status(400).json({ error: 'Valid journeyDate (YYYY-MM-DD) and departureTime (HH:MM) required.' });
      return;
    }

    const minutesUntilDeparture = Math.max(0, Math.round(windowInfo.msUntilDeparture / 60000));
    if (windowInfo.state === 'departed') {
      res.json({
        ok: true,
        pnr,
        status: 'departed',
        reminderAtIso: new Date(windowInfo.reminderAtMs).toISOString(),
        departureIso: new Date(windowInfo.departureMs).toISOString(),
        minutesUntilDeparture: 0,
      });
      return;
    }

    const existing = scheduledReminders.get(pnr);
    if (existing?.sentAt) {
      res.json({
        ok: true,
        pnr,
        status: 'already_sent',
        reminderAtIso: new Date(existing.reminderAtMs).toISOString(),
        departureIso: new Date(existing.departureMs).toISOString(),
        minutesUntilDeparture,
        deliveryMode: existing.deliveryMode ?? undefined,
        messageId: existing.messageId ?? undefined,
      });
      return;
    }

    // Evict oldest entry if cap reached
    if (!existing && scheduledReminders.size >= MAX_SCHEDULED_REMINDERS) {
      const oldestKey = scheduledReminders.keys().next().value;
      if (oldestKey) scheduledReminders.delete(oldestKey);
    }

    const record: ScheduledDepartureReminder = {
      pnr,
      toEmail,
      departureMs: windowInfo.departureMs,
      reminderAtMs: windowInfo.reminderAtMs,
      input,
      sentAt: null,
      messageId: null,
      deliveryMode: null,
    };
    scheduledReminders.set(pnr, record);

    if (windowInfo.shouldTrigger2HourReminder) {
      const emailContent = buildDepartureReminderEmailContent(input);
      const dispatch = await sendTransactionalEmail({
        toEmail,
        eventType: 'departure_reminder',
        emailContent,
      });
      record.sentAt = dispatch.sentAt;
      record.messageId = dispatch.messageId;
      record.deliveryMode = dispatch.deliveryMode;

      res.json({
        ok: true,
        pnr,
        status: 'sent_immediately',
        reminderAtIso: new Date(windowInfo.reminderAtMs).toISOString(),
        departureIso: new Date(windowInfo.departureMs).toISOString(),
        minutesUntilDeparture,
        deliveryMode: dispatch.deliveryMode,
        messageId: dispatch.messageId,
      });
      return;
    }

    res.json({
      ok: true,
      pnr,
      status: 'scheduled',
      reminderAtIso: new Date(windowInfo.departureMs - TWO_HOURS_MS).toISOString(),
      departureIso: new Date(windowInfo.departureMs).toISOString(),
      minutesUntilDeparture,
    });
  });

  app.post('/api/notifications/departure-reminder', async (req, res) => {
    const parsed = parseReminderPayload((req.body ?? {}) as Record<string, unknown>);
    if ('error' in parsed) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const emailContent = buildDepartureReminderEmailContent(parsed.input);
    const dispatchResult = await sendTransactionalEmail({
      toEmail: parsed.toEmail,
      eventType: 'departure_reminder',
      emailContent,
    });

    const existing = scheduledReminders.get(parsed.pnr);
    if (existing) {
      existing.sentAt = dispatchResult.sentAt;
      existing.messageId = dispatchResult.messageId;
      existing.deliveryMode = dispatchResult.deliveryMode;
    }

    res.json(dispatchResult);
  });

  app.get('/api/reminders/status', (req, res) => {
    const pnr = asCleanString(req.query.pnr, 20);
    if (!PNR_PATTERN.test(pnr)) {
      res.status(400).json({ error: 'Invalid PNR format.' });
      return;
    }
    const existing = scheduledReminders.get(pnr);
    if (!existing) {
      res.json({ scheduled: false, pnr });
      return;
    }
    res.json({
      scheduled: true,
      pnr,
      reminderAtIso: new Date(existing.reminderAtMs).toISOString(),
      departureIso: new Date(existing.departureMs).toISOString(),
      sentAt: existing.sentAt,
      deliveryMode: existing.deliveryMode,
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (indexFile.startsWith(distDir + path.sep) && fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sagarika Express server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
