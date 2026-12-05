import {
  AlertCircle,
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Plus,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { BookingRecord, LuggageStatus, LuggageTagItem } from '../types/booking';
import {
  createLuggageTagItem,
  getLuggageStatusMeta,
  getNextLuggageStatus,
  LUGGAGE_STATUS_STEPS,
  MAX_LUGGAGE_TAGS_PER_BOOKING,
  validateLuggageTagInput,
} from '../utils/luggageLogic';

interface LuggageTrackerSectionProps {
  booking: BookingRecord;
  onUpdateLuggageTags: (pnr: string, tags: LuggageTagItem[]) => Promise<void>;
}

export function LuggageTrackerSection({
  booking,
  onUpdateLuggageTags,
}: LuggageTrackerSectionProps) {
  const tags = booking.luggageTags ?? [];
  const [tagInput, setTagInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleAddTag = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const validation = validateLuggageTagInput(tagInput, tags);
    if (!validation.valid) {
      setError(validation.error);
      return;
    }

    const newItem = createLuggageTagItem({
      rawTagCode: validation.normalizedCode,
      label: labelInput,
      rideStatus: booking.rideStatus,
    });

    setSaving(true);
    try {
      await onUpdateLuggageTags(booking.pnr, [...tags, newItem]);
      setTagInput('');
      setLabelInput('');
    } catch {
      setError('Could not save luggage tag right now. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleAdvanceStatus = async (bagId: string, currentStatus: LuggageStatus) => {
    const nextStatus = getNextLuggageStatus(currentStatus);
    if (nextStatus === currentStatus) return;
    setSaving(true);
    setError(null);
    try {
      const updated = tags.map((bag) =>
        bag.id === bagId
          ? { ...bag, status: nextStatus, updatedAt: new Date().toISOString() }
          : bag
      );
      await onUpdateLuggageTags(booking.pnr, updated);
    } catch {
      setError('Could not update bag status right now.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveTag = async (bagId: string) => {
    setSaving(true);
    setError(null);
    try {
      const updated = tags.filter((bag) => bag.id !== bagId);
      await onUpdateLuggageTags(booking.pnr, updated);
    } catch {
      setError('Could not remove luggage tag.');
    } finally {
      setSaving(false);
    }
  };

  if (booking.status === 'cancelled') return null;

  return (
    <div
      data-testid={`luggage-tracker-${booking.pnr}`}
      className="px-6 py-4 bg-slate-50/70 border-t border-slate-200 space-y-3.5 no-print"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Briefcase className="w-4 h-4 text-blue-700 shrink-0" />
          <h3 className="text-xs sm:text-sm font-bold text-slate-900">
            Luggage &amp; Bag Tag Tracker ({tags.length}/{MAX_LUGGAGE_TAGS_PER_BOOKING})
          </h3>
        </div>
        <span className="text-[11px] text-slate-500">
          Checked In → Loaded → In Transit → At Destination
        </span>
      </div>

      {/* Add Luggage Tag Form */}
      <form onSubmit={handleAddTag} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
        <div className="sm:col-span-4">
          <label htmlFor={`luggage-code-${booking.pnr}`} className="sr-only">
            Luggage Tag or Bag ID
          </label>
          <input
            id={`luggage-code-${booking.pnr}`}
            data-testid={`luggage-code-input-${booking.pnr}`}
            type="text"
            maxLength={24}
            placeholder="Tag ID (e.g. BAG-1042)"
            value={tagInput}
            onChange={(e) => {
              setTagInput(e.target.value);
              if (error) setError(null);
            }}
            className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs font-mono uppercase text-slate-900 focus:border-blue-700 outline-none"
          />
        </div>
        <div className="sm:col-span-5">
          <label htmlFor={`luggage-label-${booking.pnr}`} className="sr-only">
            Bag description (optional)
          </label>
          <input
            id={`luggage-label-${booking.pnr}`}
            data-testid={`luggage-label-input-${booking.pnr}`}
            type="text"
            maxLength={40}
            placeholder="Bag description (e.g. Blue Suitcase)"
            value={labelInput}
            onChange={(e) => setLabelInput(e.target.value)}
            className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:border-blue-700 outline-none"
          />
        </div>
        <div className="sm:col-span-3">
          <button
            type="submit"
            disabled={saving || tags.length >= MAX_LUGGAGE_TAGS_PER_BOOKING}
            data-testid={`add-luggage-btn-${booking.pnr}`}
            className="w-full h-9 px-3 inline-flex items-center justify-center gap-1.5 bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Add Bag Tag'}</span>
          </button>
        </div>
      </form>

      {error && (
        <p role="alert" className="text-xs text-red-700 flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}

      {/* Registered Bags List */}
      {tags.length > 0 ? (
        <div className="space-y-2.5" data-testid={`luggage-list-${booking.pnr}`}>
          {tags.map((bag) => {
            const meta = getLuggageStatusMeta(bag.status);
            const nextStatus = getNextLuggageStatus(bag.status);
            const nextMeta = getLuggageStatusMeta(nextStatus);
            const isFinal = bag.status === 'at_destination';

            return (
              <div
                key={bag.id}
                data-testid={`luggage-item-${bag.tagCode}`}
                className="bg-white border border-slate-200 rounded-lg p-3 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="font-mono font-bold text-xs text-blue-800 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                      {bag.tagCode}
                    </span>
                    <span className="text-xs font-semibold text-slate-900 truncate">
                      {bag.label}
                    </span>
                    <span
                      data-testid={`luggage-status-${bag.tagCode}`}
                      className={`text-[11px] font-bold px-2 py-0.5 rounded border ${meta.badgeClass}`}
                    >
                      {meta.label}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!isFinal ? (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleAdvanceStatus(bag.id, bag.status)}
                        data-testid={`advance-luggage-${bag.tagCode}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <span>Mark {nextMeta.label}</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Ready at Drop-off</span>
                      </span>
                    )}

                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleRemoveTag(bag.id)}
                      aria-label={`Remove luggage tag ${bag.tagCode}`}
                      className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* 4-Stage Visual Progress Track */}
                <div className="grid grid-cols-4 gap-1.5">
                  {LUGGAGE_STATUS_STEPS.map((step, idx) => {
                    const stepMeta = getLuggageStatusMeta(step);
                    const reached = idx <= meta.stepIndex;
                    return (
                      <div key={step} className="space-y-1">
                        <div
                          className={`h-1.5 rounded-full transition-colors ${
                            reached ? 'bg-blue-700' : 'bg-slate-200'
                          }`}
                        />
                        <p
                          className={`text-[10px] truncate ${
                            reached ? 'font-bold text-slate-800' : 'text-slate-400'
                          }`}
                        >
                          {stepMeta.label}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-slate-500">
          Add your luggage tag ID printed by the baggage counter to monitor your bags alongside your trip.
        </p>
      )}
    </div>
  );
}
