import {
  Check,
  Copy,
  Download,
  ExternalLink,
  MessageCircle,
  Share2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { BookingRecord } from '../types/booking';
import { formatCurrencyINR } from '../utils/bookingLogic';
import {
  buildSharedTripUrl,
  buildShareTripSummaryText,
  downloadShareCardPng,
} from '../utils/tripShare';
import { QrCodeSvg } from './QrCodeSvg';

interface ShareTripModalProps {
  booking: BookingRecord;
  onClose: () => void;
}

export function ShareTripModal({ booking, onClose }: ShareTripModalProps) {
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);

  const shareUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://sagarikaexpress.in';
    return buildSharedTripUrl(origin, booking);
  }, [booking]);

  const shareText = useMemo(
    () => buildShareTripSummaryText(booking, shareUrl),
    [booking, shareUrl]
  );

  const whatsappUrl = useMemo(
    () => `https://wa.me/?text=${encodeURIComponent(shareText)}`,
    [shareText]
  );

  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleCopyLink = async () => {
    setShareNote(null);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      setShareNote('Copy the trip link below manually.');
    }
  };

  const handleDownloadCard = async () => {
    setShareNote(null);
    setDownloading(true);
    try {
      await downloadShareCardPng(booking, shareUrl);
      setShareNote('Share card PNG saved! Ready to post or forward.');
    } catch {
      setShareNote('Could not export card PNG. You can screenshot the card directly.');
    } finally {
      setDownloading(false);
    }
  };

  const handleNativeShare = async () => {
    if (!canNativeShare) return;
    setShareNote(null);
    try {
      await navigator.share({
        title: `Sagarika Express · ${booking.from} → ${booking.to}`,
        text: shareText,
        url: shareUrl,
      });
    } catch {
      // User dismissed native share sheet
    }
  };

  const statusTone =
    booking.status === 'confirmed'
      ? {
          header: 'bg-gradient-to-r from-slate-900 to-blue-800',
          badge: 'bg-emerald-500/20 text-emerald-100 border-emerald-300/30',
          label: 'CONFIRMED TRIP',
        }
      : booking.status === 'cancelled'
      ? {
          header: 'bg-gradient-to-r from-red-900 to-red-700',
          badge: 'bg-red-200/20 text-red-100 border-red-200/30',
          label: 'CANCELLED',
        }
      : {
          header: 'bg-gradient-to-r from-amber-800 to-amber-600',
          badge: 'bg-amber-200/20 text-amber-50 border-amber-200/30',
          label: 'PENDING OWNER CHECK',
        };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-trip-modal-title"
      data-testid="share-trip-modal"
      className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto no-print"
    >
      <div className="bg-white w-full max-w-lg rounded-2xl border border-slate-200 shadow-2xl my-auto max-h-[94vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              id="share-trip-modal-title"
              className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2"
            >
              <Share2 className="w-4 h-4 text-blue-700 shrink-0" />
              <span>Share Your Trip</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Screenshot this card, download PNG, or share the private-safe deep-link.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body: Screenshot-Friendly Trip Card + Share Controls */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Screenshot-Friendly Visual Card */}
          <div
            data-testid="screenshot-friendly-card"
            className="rounded-2xl border border-slate-200 overflow-hidden shadow-sm bg-white"
          >
            <div className={`${statusTone.header} text-white px-5 py-4`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-widest text-blue-200">
                  Sagarika Express
                </span>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded border ${statusTone.badge}`}
                >
                  {statusTone.label}
                </span>
              </div>
              <p className="text-lg sm:text-xl font-extrabold tracking-tight mt-2">
                {booking.from} → {booking.to}
              </p>
              <p className="text-xs font-mono tabular-nums text-blue-100 mt-1">
                {booking.journeyDate} · {booking.departureTime} – {booking.arrivalTime}
              </p>
            </div>

            <div className="p-4 sm:p-5 space-y-3.5">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-2 min-w-0 flex-1 text-xs">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                      Booking PNR
                    </p>
                    <p className="text-sm font-mono font-extrabold text-slate-900 tabular-nums">
                      {booking.pnr}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                      Coach &amp; Bus Number
                    </p>
                    <p className="font-semibold text-slate-900">
                      {booking.busName}
                    </p>
                    <p className="text-[11px] font-mono text-slate-600">
                      {booking.serviceCode} · {booking.registrationNumber}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                      Seat(s) &amp; Passenger
                    </p>
                    <p className="font-semibold text-slate-900">
                      <span className="font-mono text-blue-700 font-bold">
                        {booking.seats.join(', ')}
                      </span>{' '}
                      · {booking.passengers.map((p) => p.name).join(', ')}
                    </p>
                  </div>
                </div>

                <div className="shrink-0 flex flex-col items-center bg-slate-50 border border-slate-200 rounded-xl p-2">
                  <QrCodeSvg value={shareUrl} size={96} />
                  <span className="text-[9px] font-mono text-slate-500 mt-1">
                    Scan Trip Link
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-3 border-t border-dashed border-slate-200 text-xs">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                    Boarding
                  </p>
                  <p className="font-semibold text-slate-900 mt-0.5 leading-snug">
                    {booking.boardingPoint.name}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                    Total Fare
                  </p>
                  <p className="font-mono font-extrabold text-slate-900 mt-0.5 tabular-nums">
                    {formatCurrencyINR(booking.fare.totalPayable)}
                  </p>
                </div>
              </div>
            </div>

            <div className="px-4 py-2.5 bg-blue-50 border-t border-blue-100 text-center">
              <p className="text-xs font-extrabold text-blue-800 tracking-wide">
                Happy Journey · শুভ যাত্রা
              </p>
            </div>
          </div>

          {/* Deep-link Copy Bar */}
          <div className="space-y-1.5">
            <label
              htmlFor="share-trip-url-input"
              className="block text-xs font-semibold text-slate-700"
            >
              Sharable Trip Deep-Link (phone &amp; email hidden for privacy)
            </label>
            <div className="flex items-center gap-2">
              <input
                id="share-trip-url-input"
                type="text"
                readOnly
                value={shareUrl}
                onFocus={(e) => e.currentTarget.select()}
                data-testid="share-trip-url-input"
                className="flex-1 h-10 px-3 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono text-slate-800 outline-none"
              />
              <button
                type="button"
                onClick={handleCopyLink}
                data-testid="copy-share-link-btn"
                className="h-10 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied!' : 'Copy Link'}</span>
              </button>
            </div>
          </div>

          {/* Quick Share Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={downloading}
              onClick={handleDownloadCard}
              data-testid="download-share-card-btn"
              className="h-10 px-4 inline-flex items-center justify-center gap-2 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-blue-700" />
              <span>{downloading ? 'Saving PNG...' : 'Download Share Card PNG'}</span>
            </button>

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="whatsapp-share-trip-btn"
              className="h-10 px-4 inline-flex items-center justify-center gap-2 text-xs font-semibold text-emerald-950 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg"
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-700" />
              <span>Share on WhatsApp</span>
            </a>

            {canNativeShare && (
              <button
                type="button"
                onClick={handleNativeShare}
                className="sm:col-span-2 h-10 px-4 inline-flex items-center justify-center gap-2 text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share via Device Apps</span>
              </button>
            )}

            <a
              href={shareUrl}
              className="sm:col-span-2 h-9 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Preview Shared Trip Link</span>
            </a>
          </div>

          {shareNote && (
            <p
              role="status"
              className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 text-center"
            >
              {shareNote}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
