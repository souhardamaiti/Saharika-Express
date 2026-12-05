import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  MapMouseEvent,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertCircle,
  Bus,
  Compass,
  Loader2,
  MapPin,
  Navigation,
  Search,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BUS_FLEET } from '../data/fleetData';
import { TranslationKeys } from '../i18n/translations';
import { BusService, Language } from '../types/booking';
import {
  formatCurrencyINR,
  getAvailableSeatCount,
} from '../utils/bookingLogic';
import { suggestBusesForMapDestination } from '../utils/mapRouteMatcher';

interface RouteMapExplorerProps {
  t: TranslationKeys;
  language: Language;
  fromCity: string;
  toCity: string;
  journeyDate: string;
  extraBookedMap: Record<string, string[]>;
  onSelectBus: (bus: BusService) => void;
  onApplyRoute: (from: string, to: string) => void;
}

interface ComputedRouteInfo {
  distanceKm: string;
  durationText: string;
  startLocation: google.maps.LatLngLiteral | null;
  endLocation: google.maps.LatLngLiteral | null;
  endAddress?: string;
}

const QUICK_MAP_DESTINATIONS = [
  'Digha',
  'Puri',
  'Bhubaneswar',
  'Siliguri',
  'Darjeeling',
  'Asansol',
  'Durgapur',
  'Bakkhali',
  'Santiniketan',
];

function isQuotaError(err: unknown): boolean {
  const msg = String(err instanceof Error ? err.message : err);
  return (
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('429') ||
    msg.includes('QuotaExceeded')
  );
}

function formatDurationMs(durationMillis: number): string {
  const totalMins = Math.max(1, Math.round(durationMillis / 60000));
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

function toLatLngLiteral(loc: unknown): google.maps.LatLngLiteral | null {
  if (!loc || typeof loc !== 'object') return null;
  const candidate = loc as { lat?: number | (() => number); lng?: number | (() => number) };
  const lat = typeof candidate.lat === 'function' ? candidate.lat() : candidate.lat;
  const lng = typeof candidate.lng === 'function' ? candidate.lng() : candidate.lng;
  if (typeof lat === 'number' && typeof lng === 'number') {
    return { lat, lng };
  }
  return null;
}

interface PlaceSearchBoxProps {
  placeholder: string;
  onPlaceResolved: (info: {
    displayName: string;
    formattedAddress: string;
    location: google.maps.LatLngLiteral | null;
  }) => void;
}

/**
 * Modern Places API (New) Autocomplete using AutocompleteSuggestion + AutocompleteSessionToken.
 * Reference: https://developers.google.com/maps/documentation/javascript/place-autocomplete-data?utm_campaign=gmp_mcp_codeassist_v1_aistudio
 */
function PlacesSearchBox({ placeholder, onPlaceResolved }: PlaceSearchBoxProps) {
  const placesLib = useMapsLibrary('places');
  const [queryText, setQueryText] = useState('');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);

  useEffect(() => {
    const trimmed = queryText.trim();
    if (!placesLib || trimmed.length < 2) {
      setSuggestions([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }
      setLoading(true);
      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        includedRegionCodes: ['in'],
        sessionToken: sessionTokenRef.current,
      })
        .then((res) => {
          if (cancelled) return;
          setSuggestions(res?.suggestions ?? []);
          setOpen(true);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          if (isQuotaError(err)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          setSuggestions([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, queryText]);

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      const prediction = suggestion.placePrediction;
      if (!prediction) return;

      const label = prediction.text?.text ?? queryText;
      setQueryText(label);
      setOpen(false);
      setSuggestions([]);

      try {
        const place = prediction.toPlace();
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location', 'viewport'],
        });
        sessionTokenRef.current = null;

        onPlaceResolved({
          displayName: place.displayName || label,
          formattedAddress: place.formattedAddress || label,
          location: toLatLngLiteral(place.location),
        });
      } catch (err: unknown) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onPlaceResolved({
          displayName: label,
          formattedAddress: label,
          location: null,
        });
      }
    },
    [onPlaceResolved, queryText]
  );

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = queryText.trim();
    if (!trimmed) return;
    setOpen(false);
    if (suggestions[0]) {
      void handleSelectSuggestion(suggestions[0]);
      return;
    }
    onPlaceResolved({
      displayName: trimmed,
      formattedAddress: `${trimmed}, India`,
      location: null,
    });
  };

  return (
    <form onSubmit={handleFormSubmit} className="relative w-full">
      <div className="relative flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <label htmlFor="map-destination-search" className="sr-only">
            Search destination on Google Maps
          </label>
          <input
            id="map-destination-search"
            type="text"
            value={queryText}
            onChange={(e) => {
              setQueryText(e.target.value);
              setOpen(true);
            }}
            onFocus={() => {
              if (suggestions.length > 0) setOpen(true);
            }}
            placeholder={placeholder}
            className="w-full h-11 pl-10 pr-9 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:border-blue-700 focus:ring-2 focus:ring-blue-100 outline-none"
          />
          {loading && (
            <Loader2 className="w-4 h-4 text-blue-700 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
          )}
        </div>
        <button
          type="submit"
          className="h-11 px-4 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer"
        >
          Find Route
        </button>
      </div>

      {open && suggestions.length > 0 && (
        <ul
          role="listbox"
          aria-label="Google Maps destination suggestions"
          className="absolute z-30 mt-1.5 w-full bg-white border border-slate-200 rounded-lg shadow-lg divide-y divide-slate-100 max-h-60 overflow-y-auto"
        >
          {suggestions.slice(0, 5).map((item, idx) => {
            const text = item.placePrediction?.text?.text ?? '';
            return (
              <li key={`${text}-${idx}`}>
                <button
                  type="button"
                  onClick={() => void handleSelectSuggestion(item)}
                  className="w-full px-3.5 py-2.5 text-left text-xs sm:text-sm text-slate-800 hover:bg-blue-50 flex items-center gap-2.5 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                  <span className="truncate">{text}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </form>
  );
}

interface RouteOverlayProps {
  originQuery: string;
  destinationQuery: string | google.maps.LatLngLiteral;
  onRouteComputed: (info: ComputedRouteInfo | null) => void;
  onRouteError: (msg: string | null) => void;
  onRouteLoading: (loading: boolean) => void;
}

/**
 * Computes and draws the live highway polyline using the modern Routes API JS SDK wrapper
 * (`useMapsLibrary('routes')` -> `Route.computeRoutes()`).
 * Reference: https://developers.google.com/maps/documentation/javascript/routes?utm_campaign=gmp_mcp_codeassist_v1_aistudio
 */
function LiveRoutePolyline({
  originQuery,
  destinationQuery,
  onRouteComputed,
  onRouteError,
  onRouteLoading,
}: RouteOverlayProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);

  useEffect(() => {
    if (!map || !routesLib || !originQuery || !destinationQuery) return;

    let cancelled = false;
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];
    onRouteError(null);
    onRouteLoading(true);

    const request = {
      origin: originQuery,
      destination: destinationQuery,
      travelMode: 'DRIVING',
      fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
    };

    const routeCtor = (routesLib as unknown as {
      Route?: { computeRoutes: (req: unknown) => Promise<{ routes?: unknown[] }> };
    }).Route;

    if (!routeCtor || typeof routeCtor.computeRoutes !== 'function') {
      onRouteLoading(false);
      return;
    }

    routeCtor
      .computeRoutes(request)
      .then((response) => {
        if (cancelled) return;
        onRouteLoading(false);
        const primary = response?.routes?.[0] as
          | {
              distanceMeters?: number;
              durationMillis?: number;
              viewport?: google.maps.LatLngBounds;
              legs?: Array<{
                startLocation?: unknown;
                endLocation?: unknown;
                endAddress?: string;
              }>;
              createPolylines?: () => google.maps.Polyline[];
            }
          | undefined;

        if (!primary) {
          onRouteComputed(null);
          onRouteError('No highway driving route found for this selection.');
          return;
        }

        if (typeof primary.createPolylines === 'function') {
          const newLines = primary.createPolylines();
          newLines.forEach((line) => {
            line.setOptions({
              strokeColor: '#1D4ED8',
              strokeOpacity: 0.9,
              strokeWeight: 5,
            });
            line.setMap(map);
          });
          polylinesRef.current = newLines;
        }

        if (primary.viewport) {
          map.fitBounds(primary.viewport, 48);
        }

        const firstLeg = primary.legs?.[0];
        const distKm = ((primary.distanceMeters ?? 0) / 1000).toFixed(0);
        const durText = primary.durationMillis
          ? formatDurationMs(primary.durationMillis)
          : '—';

        onRouteComputed({
          distanceKm: `${distKm} km`,
          durationText: durText,
          startLocation: toLatLngLiteral(firstLeg?.startLocation),
          endLocation: toLatLngLiteral(firstLeg?.endLocation),
          endAddress: firstLeg?.endAddress,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        onRouteLoading(false);
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onRouteComputed(null);
        onRouteError('Could not compute live road route right now. Suggested buses are shown below.');
      });

    return () => {
      cancelled = true;
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [map, routesLib, originQuery, destinationQuery, onRouteComputed, onRouteError, onRouteLoading]);

  return null;
}

export function RouteMapExplorer({
  t,
  language,
  fromCity,
  toCity,
  journeyDate,
  extraBookedMap,
  onSelectBus,
  onApplyRoute,
}: RouteMapExplorerProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

  const [destinationLabel, setDestinationLabel] = useState<string>(toCity);
  const [destinationTarget, setDestinationTarget] = useState<
    string | google.maps.LatLngLiteral
  >(`${toCity}, India`);
  const [customClickedPoint, setCustomClickedPoint] =
    useState<google.maps.LatLngLiteral | null>(null);
  const [routeInfo, setRouteInfo] = useState<ComputedRouteInfo | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  // Sync map route automatically when user clicks a popular route chip or changes SearchHero cities
  useEffect(() => {
    setDestinationLabel(toCity);
    setDestinationTarget(`${toCity}, India`);
    setCustomClickedPoint(null);
  }, [fromCity, toCity]);

  const originQuery = `${fromCity.replace('(Esplanade)', '').trim()}, West Bengal, India`;

  const matchQueryText = useMemo(() => {
    return `${destinationLabel} ${routeInfo?.endAddress ?? ''}`.trim();
  }, [destinationLabel, routeInfo?.endAddress]);

  const suggestion = useMemo(
    () => suggestBusesForMapDestination(matchQueryText, fromCity, BUS_FLEET),
    [matchQueryText, fromCity]
  );

  const handlePlaceResolved = useCallback(
    (info: {
      displayName: string;
      formattedAddress: string;
      location: google.maps.LatLngLiteral | null;
    }) => {
      setDestinationLabel(info.displayName);
      setCustomClickedPoint(info.location);
      setDestinationTarget(info.location ?? info.formattedAddress);

      const matched = suggestBusesForMapDestination(
        `${info.displayName} ${info.formattedAddress}`,
        fromCity,
        BUS_FLEET
      );
      if (matched.matchType === 'direct' && matched.matchedCity !== toCity) {
        onApplyRoute(fromCity, matched.matchedCity);
      }
    },
    [fromCity, toCity, onApplyRoute]
  );

  const handleQuickDestination = useCallback(
    (city: string) => {
      setDestinationLabel(city);
      setCustomClickedPoint(null);
      setDestinationTarget(`${city}, India`);
      if (city !== toCity) {
        onApplyRoute(fromCity, city);
      }
    },
    [fromCity, toCity, onApplyRoute]
  );

  const handleMapClick = useCallback((ev: MapMouseEvent) => {
    const latLng = ev.detail?.latLng;
    if (!latLng) return;
    setCustomClickedPoint(latLng);
    setDestinationTarget(latLng);
    setDestinationLabel(
      `Selected Map Point (${latLng.lat.toFixed(2)}, ${latLng.lng.toFixed(2)})`
    );
  }, []);

  const originMarkerPos = routeInfo?.startLocation ?? null;
  const destMarkerPos = customClickedPoint ?? routeInfo?.endLocation ?? null;

  return (
    <section
      id="route-map"
      aria-label="Google Maps route explorer and coach suggestions"
      className="bg-white border-y border-slate-200 py-10 sm:py-12"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-6">
        {/* Section Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-blue-700 flex items-center gap-1.5">
              <Compass className="w-4 h-4" />
              <span>Google Maps Interactive Route Planner</span>
            </p>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 mt-1">
              {t.mapSectionTitle}
            </h2>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              {t.mapSectionSubtitle}
            </p>
          </div>

          {routeInfo && (
            <div className="flex items-center gap-5 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 shrink-0">
              <div>
                <p className="text-[11px] font-medium text-slate-500">{t.mapDistanceLabel}</p>
                <p className="text-base font-extrabold font-mono tabular-nums text-slate-900">
                  {routeInfo.distanceKm}
                </p>
              </div>
              <div className="h-8 w-px bg-slate-200" aria-hidden="true" />
              <div>
                <p className="text-[11px] font-medium text-slate-500">{t.mapDurationLabel}</p>
                <p className="text-base font-extrabold font-mono tabular-nums text-blue-700">
                  {routeInfo.durationText}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Quick Map Destination Shortcuts */}
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Quick map destinations">
          {QUICK_MAP_DESTINATIONS.filter((city) => city !== fromCity).map((city) => {
            const isSelected = suggestion.matchedCity === city;
            return (
              <button
                key={city}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleQuickDestination(city)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  isSelected
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-blue-500 hover:text-blue-700'
                }`}
              >
                {city}
              </button>
            );
          })}
        </div>

        {/* Main 12-Col Interactive Map + Suggested Coaches Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Interactive Google Map Column */}
          <div className="lg:col-span-7 space-y-3">
            {apiKey ? (
              <APIProvider
                apiKey={apiKey}
                language={language === 'bn' ? 'bn' : 'en'}
                region="IN"
              >
                <PlacesSearchBox
                  placeholder={t.mapSearchPlaceholder}
                  onPlaceResolved={handlePlaceResolved}
                />

                <div
                  className="relative w-full h-[380px] sm:h-[430px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100"
                  data-testid="google-map-container"
                >
                  <GoogleMap
                    mapId="DEMO_MAP_ID"
                    defaultCenter={{ lat: 22.5726, lng: 88.3639 }}
                    defaultZoom={6}
                    gestureHandling="greedy"
                    streetViewControl={false}
                    mapTypeControl={false}
                    internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                    onClick={handleMapClick}
                    style={{ width: '100%', height: '100%' }}
                  >
                    <LiveRoutePolyline
                      originQuery={originQuery}
                      destinationQuery={destinationTarget}
                      onRouteComputed={setRouteInfo}
                      onRouteError={setRouteError}
                      onRouteLoading={setRouteLoading}
                    />

                    {originMarkerPos && (
                      <AdvancedMarker position={originMarkerPos} title={fromCity}>
                        <Pin
                          background="#1D4ED8"
                          borderColor="#1E3A8A"
                          glyphColor="#FFFFFF"
                          glyphText="A"
                        />
                      </AdvancedMarker>
                    )}

                    {destMarkerPos && (
                      <AdvancedMarker position={destMarkerPos} title={destinationLabel}>
                        <Pin
                          background="#059669"
                          borderColor="#065F46"
                          glyphColor="#FFFFFF"
                          glyphText="B"
                        />
                      </AdvancedMarker>
                    )}
                  </GoogleMap>

                  {routeLoading && (
                    <div className="absolute top-3 left-3 bg-white/95 border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-700 flex items-center gap-2 shadow-sm">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700" />
                      <span>Calculating highway route...</span>
                    </div>
                  )}
                </div>
              </APIProvider>
            ) : (
              <div className="w-full h-[380px] rounded-xl border border-slate-200 bg-slate-50 flex flex-col items-center justify-center p-6 text-center space-y-2">
                <Navigation className="w-8 h-8 text-blue-700" />
                <p className="text-sm font-bold text-slate-900">
                  Google Maps API key is not configured in this environment
                </p>
                <p className="text-xs text-slate-600 max-w-md">
                  Set <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> to enable the interactive route map. Coach route suggestions remain active on the right.
                </p>
              </div>
            )}

            <p className="text-xs text-slate-500 flex items-center gap-1.5">
              <Navigation className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>{t.mapClickHint}</span>
            </p>

            {routeError && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{routeError}</span>
              </p>
            )}
          </div>

          {/* Live Suggested Buses Panel */}
          <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-blue-700">
                {fromCity} → {suggestion.matchedCity}
              </p>
              <h3 className="text-base font-bold text-slate-900">
                {t.mapSuggestedHeading}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {suggestion.reason}
              </p>
            </div>

            <div className="space-y-3" data-testid="map-suggested-buses">
              {suggestion.buses.map((bus) => {
                const avail = getAvailableSeatCount(bus, journeyDate, extraBookedMap);
                return (
                  <div
                    key={bus.id}
                    className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 hover:border-blue-300 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
                          <Bus className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                          <span>{bus.categoryLabel}</span>
                        </p>
                        <h4 className="text-sm font-bold text-slate-900 mt-0.5 truncate">
                          {bus.name}
                        </h4>
                        <p className="text-xs font-mono tabular-nums text-slate-600 mt-1">
                          {bus.departureTime} → {bus.arrivalTime} · {bus.durationText}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-base font-extrabold font-mono tabular-nums text-slate-900">
                          {formatCurrencyINR(bus.baseFare)}
                        </p>
                        <p className="text-[11px] font-semibold text-emerald-700 font-mono tabular-nums">
                          {avail} {t.seatsAvailable}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <span className="text-[11px] text-slate-500 truncate">
                        {bus.from} → {bus.to}
                      </span>
                      <button
                        type="button"
                        onClick={() => onSelectBus(bus)}
                        className="px-3.5 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer"
                      >
                        {t.selectSeats}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
