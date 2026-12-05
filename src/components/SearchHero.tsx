import { ArrowLeftRight, MapPin, Search } from 'lucide-react';
import { CITIES, getTodayDateString } from '../data/fleetData';
import { TranslationKeys } from '../i18n/translations';
import { Language } from '../types/booking';
import { FleetImageSlideshow } from './FleetImageSlideshow';

const POPULAR_ROUTES: Array<{ from: string; to: string; label: string }> = [
  { from: 'Kolkata (Esplanade)', to: 'Digha', label: 'Kolkata to Digha' },
  { from: 'Kolkata (Esplanade)', to: 'Puri', label: 'Kolkata to Puri' },
  { from: 'Kolkata (Esplanade)', to: 'Bhubaneswar', label: 'Kolkata to Bhubaneswar' },
  { from: 'Kolkata (Esplanade)', to: 'Siliguri', label: 'Kolkata to Siliguri' },
  { from: 'Kolkata (Esplanade)', to: 'Darjeeling', label: 'Kolkata to Darjeeling' },
  { from: 'Kolkata (Esplanade)', to: 'Asansol', label: 'Kolkata to Asansol' },
  { from: 'Kolkata (Esplanade)', to: 'Bakkhali', label: 'Kolkata to Bakkhali' },
];

interface SearchHeroProps {
  t: TranslationKeys;
  language: Language;
  onLanguageChange: (lang: Language) => void;
  fromCity: string;
  toCity: string;
  journeyDate: string;
  onFromChange: (city: string) => void;
  onToChange: (city: string) => void;
  onDateChange: (date: string) => void;
  onSwapCities: () => void;
  onQuickRoute: (from: string, to: string) => void;
  onSearchSubmit: () => void;
}

export function SearchHero({
  t,
  language,
  onLanguageChange,
  fromCity,
  toCity,
  journeyDate,
  onFromChange,
  onToChange,
  onDateChange,
  onSwapCities,
  onQuickRoute,
  onSearchSubmit,
}: SearchHeroProps) {
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchSubmit();
  };

  return (
    <section
      id="top"
      className="bg-gradient-to-b from-[#EAF0F6] via-[#F6F9FC] to-white border-b border-slate-200/90"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-10 lg:pt-12 lg:pb-12">
        {/* Two-column balanced hero split with items-stretch */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              {/* Language switcher inside hero toolbar (not top bar) */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs sm:text-sm font-semibold text-[#0d4b5c]">
                  {t.heroKicker}
                </p>
                <div
                  role="group"
                  aria-label="Language selection"
                  className="inline-flex items-center p-1 bg-white/90 border border-slate-200 rounded-lg shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => onLanguageChange('en')}
                    aria-pressed={language === 'en'}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      language === 'en'
                        ? 'bg-[#0B1F3A] text-white shadow-xs'
                        : 'text-slate-600 hover:text-[#0B1F3A]'
                    }`}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    onClick={() => onLanguageChange('bn')}
                    aria-pressed={language === 'bn'}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      language === 'bn'
                        ? 'bg-[#0B1F3A] text-white shadow-xs'
                        : 'text-slate-600 hover:text-[#0B1F3A]'
                    }`}
                  >
                    বাংলা
                  </button>
                </div>
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-[2.75rem] font-extrabold tracking-tight text-[#0B1F3A] leading-[1.15] [text-wrap:balance]">
                {t.heroTitle}
              </h1>

              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                {t.heroSubtitle}
              </p>
            </div>

            {/* Quiet unboxed operator trust line */}
            <div className="pt-4 border-t border-slate-200/80 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs sm:text-sm text-slate-600">
              <span className="whitespace-nowrap">{t.trustPayment}</span>
              <span className="whitespace-nowrap">{t.trustRefund}</span>
              <span className="font-mono tabular-nums text-[#0B1F3A] font-semibold whitespace-nowrap">
                {t.trustHelpline}
              </span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <FleetImageSlideshow language={language} compact />
          </div>
        </div>

        {/* Full-width Route Search Strip below the Hero Split */}
        <form
          id="search-bar"
          onSubmit={handleSubmit}
          aria-label="Bus route search"
          className="mt-8 bg-white border border-slate-200/90 shadow-sm rounded-xl p-4 sm:p-5"
        >
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            {/* From City */}
            <div className="md:col-span-3">
              <label
                htmlFor="route-from"
                className="block text-xs font-semibold text-slate-600 mb-1.5"
              >
                {t.fromLabel}
              </label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  id="route-from"
                  value={fromCity}
                  onChange={(e) => onFromChange(e.target.value)}
                  className="w-full h-12 pl-10 pr-4 bg-white border border-slate-300 rounded-lg text-sm font-medium text-slate-900 focus:border-blue-700 focus:ring-2 focus:ring-blue-100 outline-none"
                >
                  {CITIES.map((city) => (
                    <option key={city} value={city}>
                      {city}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Swap Button */}
            <div className="md:col-span-1 flex justify-center">
              <button
                type="button"
                onClick={onSwapCities}
                aria-label={t.swapAria}
                className="w-11 h-11 md:w-12 md:h-12 inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:border-blue-700 hover:text-blue-700 transition-colors cursor-pointer"
              >
                <ArrowLeftRight className="w-4 h-4" />
              </button>
            </div>

            {/* To City */}
            <div className="md:col-span-3">
              <label
                htmlFor="route-to"
                className="block text-xs font-semibold text-slate-600 mb-1.5"
              >
                {t.toLabel}
              </label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  id="route-to"
                  value={toCity}
                  onChange={(e) => onToChange(e.target.value)}
                  className="w-full h-12 pl-10 pr-4 bg-white border border-slate-300 rounded-lg text-sm font-medium text-slate-900 focus:border-blue-700 focus:ring-2 focus:ring-blue-100 outline-none"
                >
                  {CITIES.map((city) => (
                    <option key={city} value={city}>
                      {city}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Journey Date (native calendar picker icon only — no duplicate icon) */}
            <div className="md:col-span-3">
              <label
                htmlFor="journey-date"
                className="block text-xs font-semibold text-slate-600 mb-1.5"
              >
                {t.dateLabel}
              </label>
              <input
                id="journey-date"
                type="date"
                min={getTodayDateString()}
                value={journeyDate}
                onChange={(e) => onDateChange(e.target.value)}
                className="w-full h-12 px-3.5 bg-white border border-slate-300 rounded-lg text-sm font-mono tabular-nums font-medium text-slate-900 focus:border-blue-700 focus:ring-2 focus:ring-blue-100 outline-none"
              />
            </div>

            {/* Search CTA */}
            <div className="md:col-span-2">
              <button
                type="submit"
                className="w-full h-12 px-5 inline-flex items-center justify-center gap-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Search className="w-4 h-4" />
                <span>{t.searchButton}</span>
              </button>
            </div>
          </div>

          {/* Popular Route Clickable Chips for Fast Selection */}
          <div
            className="mt-4 pt-3.5 border-t border-slate-200/80 flex flex-wrap items-center gap-2 text-xs"
            role="group"
            aria-label="Popular routes"
          >
            <span className="font-semibold text-slate-600 mr-1">{t.popularRoutesLabel}</span>
            {POPULAR_ROUTES.map((route) => {
              const isActive = fromCity === route.from && toCity === route.to;
              return (
                <button
                  key={route.label}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => onQuickRoute(route.from, route.to)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] shadow-xs'
                      : 'bg-slate-50/70 text-slate-700 border-slate-200 hover:border-[#0d4b5c] hover:text-[#0d4b5c] hover:bg-blue-50/60'
                  }`}
                >
                  <span>{route.label}</span>
                </button>
              );
            })}
          </div>
        </form>
      </div>
    </section>
  );
}
