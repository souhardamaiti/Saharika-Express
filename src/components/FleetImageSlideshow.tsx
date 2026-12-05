import { Bus, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import heroCoachHighwayImg from '../assets/images/hero_coach_highway_1795248037775.jpg';
import cabinInteriorSleeperImg from '../assets/images/cabin_interior_sleeper_1795248037814.jpg';
import fleetCoastalSeaterImg from '../assets/images/fleet_coastal_seater.svg';
import fleetNightSleeperImg from '../assets/images/fleet_night_sleeper.svg';
import { FLEET_GALLERY_SLIDES, FleetGallerySlide } from '../data/fleetData';
import { Language } from '../types/booking';
import { formatCurrencyINR } from '../utils/bookingLogic';

export const SLIDESHOW_INTERVAL_MS = 4000;

const BUNDLED_SLIDE_IMAGES: Record<string, string> = {
  'slide-volvo-coastal': heroCoachHighwayImg,
  'slide-royal-sleeper': cabinInteriorSleeperImg,
  'slide-coastal-seater': fleetCoastalSeaterImg,
  'slide-night-volvo': fleetNightSleeperImg,
};

interface FleetImageSlideshowProps {
  language: Language;
  slides?: FleetGallerySlide[];
  intervalMs?: number;
  compact?: boolean;
}

export function FleetImageSlideshow({
  language,
  slides = FLEET_GALLERY_SLIDES,
  intervalMs = SLIDESHOW_INTERVAL_MS,
  compact = false,
}: FleetImageSlideshowProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [failedMap, setFailedMap] = useState<Record<string, boolean>>({});

  const slideCount = slides.length;
  const safeIndex = slideCount > 0 ? activeIndex % slideCount : 0;
  const currentSlide = slides[safeIndex];

  useEffect(() => {
    if (slideCount <= 1 || isPaused || isHovered) return;
    const timerId = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slideCount);
    }, intervalMs);
    return () => window.clearInterval(timerId);
  }, [slideCount, isPaused, isHovered, intervalMs]);

  if (!currentSlide) return null;

  const goPrev = () => {
    setActiveIndex((prev) => (prev - 1 + slideCount) % slideCount);
  };

  const goNext = () => {
    setActiveIndex((prev) => (prev + 1) % slideCount);
  };

  return (
    <div
      data-testid="fleet-image-slideshow"
      data-active-slide={safeIndex}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={`relative w-full ${
        compact ? 'aspect-[4/3] sm:aspect-[16/9] lg:aspect-auto lg:h-full min-h-[270px]' : 'aspect-[4/3] sm:aspect-[16/9]'
      } rounded-xl overflow-hidden bg-slate-900 border border-slate-200 select-none`}
      aria-roledescription="carousel"
      aria-label={language === 'bn' ? 'সাগরিকা এক্সপ্রেস বাস ফ্লিট স্লাইডশো' : 'Sagarika Express bus fleet image slideshow'}
    >
      {/* Slides Stack with Smooth Crossfade */}
      {slides.map((slide, idx) => {
        const isActive = idx === safeIndex;
        const hasFailed = Boolean(failedMap[slide.id]);
        return (
          <div
            key={slide.id}
            aria-hidden={!isActive}
            className={`absolute inset-0 transition-opacity duration-700 ease-in-out ${
              isActive ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
            }`}
          >
            {!hasFailed ? (
              <img
                src={BUNDLED_SLIDE_IMAGES[slide.id] ?? slide.imageSrc}
                alt={slide.imageAlt}
                referrerPolicy="no-referrer"
                onError={() =>
                  setFailedMap((prev) => ({
                    ...prev,
                    [slide.id]: true,
                  }))
                }
                className="w-full h-full object-cover"
              />
            ) : (
              <div
                className="w-full h-full flex flex-col items-center justify-center text-white p-6 text-center"
                style={{
                  background: `linear-gradient(135deg, ${slide.accentFrom}, ${slide.accentTo})`,
                }}
              >
                <Bus className="w-12 h-12 mb-3 text-blue-200" />
                <p className="text-lg font-bold">{slide.coachName}</p>
                <p className="text-xs text-blue-100 mt-1">{slide.routeHighlight}</p>
              </div>
            )}
          </div>
        );
      })}

      {/* Bottom Dark Contrast Scrim for Legible Caption */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-slate-950/92 via-slate-950/60 to-transparent z-20 pointer-events-none"
      />

      {/* Top Controls Bar: Slide Counter & Play/Pause */}
      <div className="absolute top-3 inset-x-3 z-30 flex items-center justify-between gap-2">
        <span className="px-2.5 py-1 rounded-md bg-slate-950/75 text-white text-[11px] font-mono font-semibold backdrop-blur-xs border border-white/15">
          {safeIndex + 1} / {slideCount} · {currentSlide.registrationNumber}
        </span>

        <button
          type="button"
          onClick={() => setIsPaused((p) => !p)}
          data-testid="slideshow-toggle-pause"
          aria-label={isPaused ? 'Resume 4-second slideshow' : 'Pause 4-second slideshow'}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-950/75 hover:bg-slate-950 text-white text-[11px] font-semibold backdrop-blur-xs border border-white/15 transition-colors cursor-pointer"
        >
          {isPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
          <span>{isPaused ? 'Paused' : 'Auto · 4s'}</span>
        </button>
      </div>

      {/* Left / Right Navigation Arrows */}
      <button
        type="button"
        onClick={goPrev}
        data-testid="slideshow-prev-btn"
        aria-label="Previous bus photo"
        className="absolute left-3 top-[38%] sm:top-[44%] -translate-y-1/2 z-30 w-9 h-9 rounded-lg bg-slate-950/65 hover:bg-slate-950/90 text-white border border-white/20 flex items-center justify-center transition-colors cursor-pointer"
      >
        <ChevronLeft className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={goNext}
        data-testid="slideshow-next-btn"
        aria-label="Next bus photo"
        className="absolute right-3 top-[38%] sm:top-[44%] -translate-y-1/2 z-30 w-9 h-9 rounded-lg bg-slate-950/65 hover:bg-slate-950/90 text-white border border-white/20 flex items-center justify-center transition-colors cursor-pointer"
      >
        <ChevronRight className="w-4 h-4" />
      </button>

      {/* Bottom Coach Info & Slide Progress Indicators */}
      <div className="absolute bottom-3 inset-x-3.5 z-30 flex flex-col gap-2">
        <div className="flex items-end justify-between gap-2 text-white">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold text-[#E5B95C] uppercase tracking-wider truncate">
              {currentSlide.categoryLabel}
            </p>
            <h2
              data-testid="slideshow-caption-title"
              className="text-sm sm:text-base font-extrabold leading-tight truncate"
            >
              {language === 'bn' ? currentSlide.coachNameBn : currentSlide.coachName}
            </h2>
            <p className="text-xs text-slate-200 truncate mt-0.5">
              {currentSlide.routeHighlight}
            </p>
          </div>
          <span className="font-mono tabular-nums text-xs font-bold bg-[#0B1F3A]/90 text-white px-2.5 py-1 rounded-md border border-[#D4A039]/50 shrink-0">
            From {formatCurrencyINR(currentSlide.fareFrom)}
          </span>
        </div>

        {/* Clickable Slide Indicator Bars */}
        <div className="flex items-center gap-1.5" role="tablist" aria-label="Choose bus fleet slide">
          {slides.map((slide, idx) => {
            const active = idx === safeIndex;
            return (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`View ${slide.coachName}`}
                onClick={() => setActiveIndex(idx)}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  active ? 'flex-[2] bg-[#D4A039]' : 'flex-1 bg-white/40 hover:bg-white/70'
                }`}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
