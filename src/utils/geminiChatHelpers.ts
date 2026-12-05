import { Language } from '../types/booking';

export type ChatSpeedMode = 'standard' | 'fast';

export const GEMINI_CHAT_MODELS: Record<ChatSpeedMode, string> = {
  standard: 'gemini-4-hydrogen',
  fast: 'gemini-3.1-flash-lite',
};

export const MAX_CHAT_HISTORY_TURNS = 20;
export const MAX_CHAT_MESSAGE_CHARS = 1500;

export interface ClientChatTurn {
  role: 'user' | 'model';
  text: string;
}

export interface GeminiHistoryEntry {
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
}

export function resolveChatModel(mode: unknown): {
  mode: ChatSpeedMode;
  model: string;
} {
  if (mode === 'fast') {
    return { mode: 'fast', model: GEMINI_CHAT_MODELS.fast };
  }
  return { mode: 'standard', model: GEMINI_CHAT_MODELS.standard };
}

export function sanitizeUserChatMessage(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/\0/g, '').trim();
  if (!cleaned) return null;
  return cleaned.slice(0, MAX_CHAT_MESSAGE_CHARS);
}

/**
 * Validates and normalizes client-supplied chat history into Gemini SDK Content[] format.
 * Caps turn count and text length, strips invalid roles/empty messages, and ensures the
 * conversation history starts on a 'user' turn with alternating turns as required by Gemini chats.
 */
export function sanitizeChatHistory(rawHistory: unknown): GeminiHistoryEntry[] {
  if (!Array.isArray(rawHistory)) return [];

  const normalized: ClientChatTurn[] = [];
  for (const item of rawHistory) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const role = record.role === 'user' || record.role === 'model' ? record.role : null;
    if (!role) continue;
    const text = typeof record.text === 'string' ? record.text.replace(/\0/g, '').trim() : '';
    if (!text) continue;

    const clipped = text.slice(0, MAX_CHAT_MESSAGE_CHARS);

    // Ensure history begins with a user turn (skip leading welcome model greeting)
    if (normalized.length === 0 && role !== 'user') continue;

    // Merge consecutive turns of the same role cleanly so Gemini receives strict user/model alternation
    const prev = normalized[normalized.length - 1];
    if (prev && prev.role === role) {
      prev.text = `${prev.text}\n${clipped}`.slice(0, MAX_CHAT_MESSAGE_CHARS);
    } else {
      normalized.push({ role, text: clipped });
    }
  }

  // Keep only the most recent bounded turns, ensuring we still start on 'user'
  let bounded = normalized.slice(-MAX_CHAT_HISTORY_TURNS);
  while (bounded.length > 0 && bounded[0].role !== 'user') {
    bounded = bounded.slice(1);
  }
  // Gemini chat history should end on a 'model' turn before sending the next 'user' message
  while (bounded.length > 0 && bounded[bounded.length - 1].role !== 'model') {
    bounded = bounded.slice(0, -1);
  }

  return bounded.map((turn) => ({
    role: turn.role,
    parts: [{ text: turn.text }],
  }));
}

/**
 * Builds a concise, role-focused system instruction grounding the Gemini chatbot
 * strictly in Sagarika Express operations, routes, policies, and passenger features.
 */
export function buildSagarikaSystemInstruction(language: Language): string {
  const defaultLangHint =
    language === 'bn'
      ? 'The portal UI is currently set to Bengali (বাংলা). Reply in Bengali if the user writes in Bengali or Banglish, or reply in English if the user writes in English.'
      : 'The portal UI is currently set to English. Reply in the same language the passenger uses (English, Bengali / বাংলা, or Banglish).';

  return [
    'You are the official AI Travel & Support Assistant for Sagarika Express, a direct intercity AC bus operator headquartered at Esplanade Bus Terminus (Bay 4), Dharmatala, Kolkata 700069.',
    defaultLangHint,
    '',
    'Your role:',
    '- Help passengers plan routes, compare AC coach classes, understand fares, book seats, order onboard food, track live bus GPS, register luggage tags, download PDF receipts & QR boarding passes, and check cancellation/refund rules.',
    '- Keep answers warm, direct, accurate, and concise (2-4 short sentences or a few compact bullet points). Do not invent unavailable routes, fake PNR statuses, or unauthorized discounts.',
    '',
    'Verified Sagarika Express facts:',
    '- Network: 15 cities & all 210 direct/intercity routes — Kolkata (Esplanade), Digha, Puri, Bhubaneswar, Siliguri, Darjeeling, Durgapur, Asansol, Haldia, Kharagpur, Mandarmani, Santiniketan, Malda, Berhampore, and Bakkhali.',
    '- Coach Classes: AC Pushback Seater (2+2), AC Sleeper Coach (2+1), and Volvo Multi-Axle AC (B11R / 9600). Fares vary by corridor (starting around ₹240 for short intercity, ₹360–₹620 for Kolkata–Digha, ₹1,150+ for Puri/Siliguri/Darjeeling overnight sleepers).',
    '- Pricing & Payments: Direct operator fares + 5% statutory GST with ₹0 convenience/agent fee. Accepted payment methods: UPI QR (9547048385-1@naviaxis), Debit/Credit Card, NetBanking, and Cash at Boarding.',
    '- Ticket Confirmation & Notifications: After booking, passengers receive an automatic booking receipt email and a 2-hour pre-departure reminder. Once the owner confirms the booking, passengers receive a confirmation email, owner WhatsApp confirmation (+91 9547048385), and a short confirmation SMS via Fast2SMS. Automatic emails are also sent when boarded and when the ride completes.',
    '- My Tickets Features: Sign in with your 10-digit booking mobile number on "My Tickets" to download official PDF Receipts and QR Boarding Passes (unlocked once owner confirms), launch real-time Google Maps Live Bus GPS Tracking ("Track Live Bus"), and register/track up to 6 Luggage Tag IDs (Checked In -> Loaded -> In Transit -> At Destination).',
    '- Onboard Food Ordering: Open "Food Order" in the navigation bar to order snacks, meals, tea, or water straight to your seat (UPI or Cash at Seat). Ordering alerts the bus owner by email, and confirming delivery sends an automatic email to the passenger.',
    '- Cancellation & Refunds: Passenger cancellation before boarding = 98% refund (2% fee). Direct owner cancellation = 100% full refund. Cash-at-boarding cancellations incur ₹0 online deduction.',
    '- 24x7 Support: Helpline 1800-345-8420 | Owner WhatsApp Desk +91 9547048385.',
  ].join('\n');
}

export interface ClassifiedGeminiError {
  httpStatus: number;
  userMessage: string;
  retryable: boolean;
}

/**
 * Classifies upstream Gemini SDK/API errors into actionable, safe client responses.
 */
export function classifyGeminiApiError(err: unknown): ClassifiedGeminiError {
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : 'Unknown Gemini API error';
  const status =
    typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : undefined;

  if (
    status === 403 ||
    /PERMISSION_DENIED|API_KEY_INVALID|API key not valid/i.test(rawMessage)
  ) {
    return {
      httpStatus: 403,
      userMessage:
        'Gemini API access was denied or the API key is invalid. Please verify GEMINI_API_KEY in Settings > Secrets.',
      retryable: false,
    };
  }

  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(rawMessage)) {
    return {
      httpStatus: 429,
      userMessage:
        'Gemini AI is temporarily busy (quota or rate limit reached). Please wait a moment and try again, or select a billing-enabled API key in Settings > Secrets.',
      retryable: true,
    };
  }

  if (status === 404 || /NOT_FOUND|model.*not found/i.test(rawMessage)) {
    return {
      httpStatus: 502,
      userMessage:
        'The requested Gemini model is currently unavailable. Please try again in a moment.',
      retryable: false,
    };
  }

  if (
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    /UNAVAILABLE|DEADLINE_EXCEEDED|timeout|fetch failed|ECONNRESET/i.test(rawMessage)
  ) {
    return {
      httpStatus: 503,
      userMessage:
        'Gemini AI encountered a temporary network issue. Please try sending your message again.',
      retryable: true,
    };
  }

  return {
    httpStatus: 500,
    userMessage: 'Unable to get a reply from Gemini AI right now. Please try again.',
    retryable: false,
  };
}
