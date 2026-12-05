import { ArrowRight, RotateCcw } from 'lucide-react';
import { TranslationKeys } from '../i18n/translations';
import { BusService, CoachCategory, SortOption } from '../types/booking';
import { formatCurrencyINR, getAvailableSeatCount } from '../utils/bookingLogic';

interface BusListProps {
  t: TranslationKeys;
  buses: BusService[];
  fromCity: string;
  toCity: string;
  journeyDate: string;
  showAllRoutes: boolean;
  category: CoachCategory;
  sortBy: SortOption;
  extraBookedMap: Record<string, string[]>;
  onCategoryChange: (cat: CoachCategory) => void;
  onSortChange: (sort: SortOption) => void;
  onShowAllRoutes: () => void;
  onSelectBus: (bus: BusService) => void;
}

export function BusList({
  t,
  buses,
  fromCity,
  toCity,
  journeyDate,
  showAllRoutes,
  category,
  sortBy,
  extraBookedMap,
  onCategoryChange,
  onSortChange,
  onShowAllRoutes,
  onSelectBus,
}: BusListProps) {
  const filterTabs: Array<{ id: CoachCategory; label: string }> = [
    { id: 'all', label: t.filterAll },
    { id: 'ac-seater', label: t.filterSeater },
    { id: 'ac-sleeper', label: t.filterSleeper },
    { id: 'volvo-multi-axle', label: t.filterVolvo },
  ];

  return (
    <section id="schedules" className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
      {/* Header & Interactive Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-slate-200">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#0B1F3A]">
            {showAllRoutes ? t.allRoutesShown : `${fromCity} → ${toCity}`}
          </h2>
          <p className="text-sm text-slate-500 mt-1 flex flex-wrap items-center gap-x-2">
            <span>{t.showingRoutes}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-700">{journeyDate}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-700">
              {buses.length} {buses.length === 1 ? 'bus' : 'buses'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Interactive Filter Segmented Control */}
          <div
            role="group"
            aria-label="Filter by coach type"
            className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg"
          >
            {filterTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onCategoryChange(tab.id)}
                aria-pressed={category === tab.id}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  category === tab.id
                    ? 'bg-[#0B1F3A] text-white shadow-xs'
                    : 'text-slate-700 hover:text-[#0B1F3A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Sort Select */}
          <div className="flex items-center gap-2">
            <label htmlFor="sort-buses" className="text-xs font-medium text-slate-500 whitespace-nowrap">
              {t.sortLabel}
            </label>
            <select
              id="sort-buses"
              value={sortBy}
              onChange={(e) => onSortChange(e.target.value as SortOption)}
              className="h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 focus:border-blue-700 outline-none"
            >
              <option value="earliest">{t.sortEarliest}</option>
              <option value="cheapest">{t.sortCheapest}</option>
              <option value="seats">{t.sortSeats}</option>
            </select>
          </div>
        </div>
      </div>

      {/* Empty State */}
      {buses.length === 0 ? (
        <div className="mt-8 bg-white border border-slate-200 rounded-xl p-10 text-center">
          <h3 className="text-lg font-bold text-slate-900">{t.noBusesTitle}</h3>
          <p className="text-sm text-slate-600 mt-2 max-w-md mx-auto">{t.noBusesDesc}</p>
          <button
            type="button"
            onClick={onShowAllRoutes}
            className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{t.showAllBuses}</span>
          </button>
        </div>
      ) : (
        <div className="mt-6 space-y-4" data-testid="bus-results-list">
          {buses.map((bus) => {
            const availableCount = getAvailableSeatCount(bus, journeyDate, extraBookedMap);
            const isSoldOut = availableCount === 0;

            return (
              <article
                key={bus.id}
                className="bg-white border border-slate-200/90 hover:border-[#0d4b5c]/40 hover:shadow-sm rounded-xl p-5 sm:p-6 transition-all"
              >
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
                  {/* Coach Identity & Unboxed Metadata */}
                  <div className="lg:col-span-5 space-y-2">
                    <p className="text-xs font-medium text-slate-500 flex flex-wrap items-center gap-x-2">
                      <span className="font-semibold text-[#0d4b5c]">{bus.categoryLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{bus.serviceCode}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{bus.registrationNumber}</span>
                    </p>
                    <h3 className="text-lg font-bold text-[#0B1F3A] leading-snug">
                      {bus.name}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {bus.amenities.join(' · ')}
                    </p>
                  </div>

                  {/* Departure -> Duration -> Arrival Timeline */}
                  <div className="lg:col-span-4 flex items-center justify-between sm:justify-start gap-4">
                    <div>
                      <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
                        {bus.departureTime}
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5 truncate max-w-[140px]">
                        {bus.from}
                      </p>
                    </div>

                    <div className="flex flex-col items-center px-2">
                      <span className="text-xs font-mono tabular-nums text-slate-500">
                        {bus.durationText}
                      </span>
                      <div className="w-16 sm:w-20 h-px bg-slate-300 my-1.5 relative">
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 absolute -right-1 -top-1.5 bg-white" />
                      </div>
                      <span className="text-[11px] text-slate-400">Direct</span>
                    </div>

                    <div className="text-right sm:text-left">
                      <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
                        {bus.arrivalTime}
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5 truncate max-w-[140px]">
                        {bus.to}
                      </p>
                    </div>
                  </div>

                  {/* Price, Live Seat Availability & Primary CTA */}
                  <div className="lg:col-span-3 flex sm:flex-row lg:flex-col items-center sm:justify-between lg:items-end gap-3 pt-4 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                    <div className="lg:text-right">
                      <div className="flex items-baseline gap-1.5 lg:justify-end">
                        <span className="text-2xl font-extrabold font-mono tabular-nums text-[#0B1F3A]">
                          {formatCurrencyINR(bus.baseFare)}
                        </span>
                        <span className="text-xs text-slate-500">{t.perSeat}</span>
                      </div>
                      <p
                        className={`text-xs font-medium mt-0.5 font-mono tabular-nums ${
                          availableCount <= 5 ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {availableCount} {t.seatsAvailable}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={isSoldOut}
                      onClick={() => onSelectBus(bus)}
                      aria-label={`${t.selectSeats} for ${bus.name} departing at ${bus.departureTime}`}
                      className={`px-5 py-2.5 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        isSoldOut
                          ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                          : 'bg-blue-700 hover:bg-blue-800 text-white cursor-pointer'
                      }`}
                    >
                      {isSoldOut ? t.soldOut : t.selectSeats}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
