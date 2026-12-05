import { LuggageStatus, LuggageTagItem, RideStatus } from '../types/booking';

export const MAX_LUGGAGE_TAGS_PER_BOOKING = 6;

export const LUGGAGE_STATUS_STEPS: readonly LuggageStatus[] = [
  'checked_in',
  'loaded',
  'in_transit',
  'at_destination',
] as const;

export interface LuggageStatusMeta {
  status: LuggageStatus;
  label: string;
  labelBn: string;
  stepIndex: number;
  badgeClass: string;
  description: string;
}

const STATUS_META_MAP: Record<LuggageStatus, LuggageStatusMeta> = {
  checked_in: {
    status: 'checked_in',
    label: 'Checked In',
    labelBn: 'চেক-ইন সম্পন্ন',
    stepIndex: 0,
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
    description: 'Tag registered at boarding bay',
  },
  loaded: {
    status: 'loaded',
    label: 'Loaded',
    labelBn: 'বাসে লোড হয়েছে',
    stepIndex: 1,
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-300',
    description: 'Secured inside coach luggage hold',
  },
  in_transit: {
    status: 'in_transit',
    label: 'In Transit',
    labelBn: 'যাত্রাপথে আছে',
    stepIndex: 2,
    badgeClass: 'bg-blue-50 text-blue-900 border-blue-300',
    description: 'Moving onboard with your coach',
  },
  at_destination: {
    status: 'at_destination',
    label: 'At Destination',
    labelBn: 'গন্তব্যে পৌঁছেছে',
    stepIndex: 3,
    badgeClass: 'bg-emerald-50 text-emerald-900 border-emerald-300',
    description: 'Ready for pickup at drop-off bay',
  },
};

export function getLuggageStatusMeta(status: LuggageStatus): LuggageStatusMeta {
  return STATUS_META_MAP[status] ?? STATUS_META_MAP.checked_in;
}

export function normalizeLuggageTagCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\-_]/g, '')
    .slice(0, 24);
}

export function deriveDefaultLuggageStatus(rideStatus?: RideStatus): LuggageStatus {
  if (rideStatus === 'completed') return 'at_destination';
  if (rideStatus === 'boarded') return 'in_transit';
  return 'loaded';
}

export function getNextLuggageStatus(current: LuggageStatus): LuggageStatus {
  const idx = LUGGAGE_STATUS_STEPS.indexOf(current);
  if (idx < 0 || idx >= LUGGAGE_STATUS_STEPS.length - 1) {
    return 'at_destination';
  }
  return LUGGAGE_STATUS_STEPS[idx + 1];
}

export interface LuggageValidationResult {
  valid: boolean;
  normalizedCode: string;
  error: string | null;
}

export function validateLuggageTagInput(
  rawTagCode: string,
  existingTags: LuggageTagItem[] = []
): LuggageValidationResult {
  const normalizedCode = normalizeLuggageTagCode(rawTagCode);
  if (normalizedCode.length < 3) {
    return {
      valid: false,
      normalizedCode,
      error: 'Enter a valid luggage tag or bag ID (at least 3 letters/digits, e.g. BAG-1042).',
    };
  }
  if (existingTags.length >= MAX_LUGGAGE_TAGS_PER_BOOKING) {
    return {
      valid: false,
      normalizedCode,
      error: `Maximum ${MAX_LUGGAGE_TAGS_PER_BOOKING} luggage tags can be tracked per booking.`,
    };
  }
  if (existingTags.some((t) => t.tagCode.toUpperCase() === normalizedCode)) {
    return {
      valid: false,
      normalizedCode,
      error: `Luggage tag "${normalizedCode}" is already registered on this ticket.`,
    };
  }
  return { valid: true, normalizedCode, error: null };
}

export function createLuggageTagItem(params: {
  rawTagCode: string;
  label?: string;
  rideStatus?: RideStatus;
  nowIso?: string;
}): LuggageTagItem {
  const code = normalizeLuggageTagCode(params.rawTagCode);
  const cleanLabel = (params.label ?? '').replace(/[\r\n]/g, ' ').trim().slice(0, 40) || 'Checked Bag';
  const nowIso = (params.nowIso ?? new Date().toISOString()).slice(0, 40);
  return {
    id: `lug-${code.toLowerCase()}-${Date.now().toString(36).slice(-4)}`,
    tagCode: code,
    label: cleanLabel,
    status: deriveDefaultLuggageStatus(params.rideStatus),
    updatedAt: nowIso,
  };
}
