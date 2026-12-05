import {
  AdvancedMarker,
  APIProvider,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Bus,
  Clock,
  Compass,
  Gauge,
  MapPin,
  Navigation,
  Pause,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { BookingRecord } from '../types/booking';
import {
  getRouteWaypoints,
  interpolateBusPosition,
  RouteWaypoint,
} from '../utils/liveTracking';

interface LiveBusTrackingModalProps {
  booking: BookingRecord;
  onClose: () => void;
}

function TrackingRouteOverlay({
  waypoints,
  busPosition,
}: {
  waypoints: RouteWaypoint[];
  busPosition: { lat: number; lng: number };
}) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');

  useEffect(() => {
    if (!map || !mapsLib || waypoints.length < 2) return;

    const fullPath = waypoints.map((wp) => ({ lat: wp.lat, lng: wp.lng }));
    const routeLine = new mapsLib.Polyline({
      path: fullPath,
      strokeColor: '#0d4b5c',
      strokeOpacity: 0.9,
      strokeWeight: 5,
      map,
    });

    const bounds = new google.maps.LatLngBounds();
    for (const pt of fullPath) {
      bounds.extend(pt);
    }
    map.fitBounds(bounds, 48);

    return () => {
      routeLine.setMap(null);
    };
  }, [map, mapsLib, waypoints]);

  // Keep bus marker softly visible without fighting user zoom/pan
  useEffect(() => {
    if (!map) return;
    const currentBounds = map.getBounds();
    if (currentBounds && !currentBounds.contains(busPosition)) {
      map.panTo(busPosition);
    }
  }, [map, busPosition]);

  return null;
}

export function LiveBusTrackingModal({
  booking,
  onClose,
}: LiveBusTrackingModalProps) {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() ?? '';

  const waypoints = useMemo(
    () => getRouteWaypoints(booking.from, booking.to),
    [booking.from, booking.to]
  );

  // Start at realistic initial progress based on current rideStatus
  const initialProgress =
    booking.rideStatus === 'completed'
      ? 1
      : booking.rideStatus === 'boarded'
      ? 0.34
      : 0.16;

  const [progress, setProgress] = useState<number>(initialProgress);
  const [isPlaying, setIsPlaying] = useState<boolean>(booking.rideStatus !== 'completed');
  const [speedMultiplier, setSpeedMultiplier] = useState<1 | 2 | 5>(2);

  useEffect(() => {
    if (!isPlaying) return;
    const tickMs = 500;
    const stepPerTick = 0.004 * speedMultiplier;
    const timer = window.setInterval(() => {
      setProgress((prev) => {
        if (prev >= 1) {
          setIsPlaying(false);
          return 1;
        }
        return Math.min(1, prev + stepPerTick);
      });
    }, tickMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, speedMultiplier]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const telemetry = useMemo(
    () => interpolateBusPosition(waypoints, progress),
    [waypoints, progress]
  );

  const origin = waypoints[0];
  const destination = waypoints[waypoints.length - 1];
  const etaHours = Math.floor(telemetry.etaMinutes / 60);
  const etaMinsRem = telemetry.etaMinutes % 60;
  const etaText =
    telemetry.etaMinutes === 0
      ? 'Arrived'
      : etaHours > 0
      ? `${etaHours}h ${etaMinsRem}m`
      : `${etaMinsRem} min`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Live GPS bus tracking for PNR ${booking.pnr}`}
      data-testid="live-bus-tracking-modal"
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto no-print"
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-5 py-4 bg-blue-950 text-white flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-200 flex items-center gap-1.5">
              <Navigation className="w-3.5 h-3.5 text-amber-400" />
              <span>Live GPS Coach Tracking · Simulated Highway Feed</span>
            </p>
            <h2 className="text-base sm:text-lg font-extrabold mt-0.5 truncate">
              {booking.from} → {booking.to}
            </h2>
            <p className="text-xs text-blue-100 mt-0.5 font-mono">
              {booking.busName} · {booking.registrationNumber} · PNR {booking.pnr}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            data-testid="close-tracking-modal-btn"
            aria-label="Close live bus tracking"
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Live Telemetry Strip */}
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="bg-white border border-slate-200 rounded-lg p-2.5">
            <p className="text-[11px] text-slate-500 flex items-center gap-1">
              <Gauge className="w-3.5 h-3.5 text-blue-700" />
              <span>Live Speed</span>
            </p>
            <p
              data-testid="tracking-speed-value"
              className="text-sm font-extrabold font-mono tabular-nums text-slate-900 mt-0.5"
            >
              {telemetry.speedKmh} km/h
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-2.5">
            <p className="text-[11px] text-slate-500 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-emerald-700" />
              <span>Estimated ETA</span>
            </p>
            <p
              data-testid="tracking-eta-value"
              className="text-sm font-extrabold font-mono tabular-nums text-emerald-800 mt-0.5"
            >
              {etaText}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-2.5">
            <p className="text-[11px] text-slate-500 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-blue-700" />
              <span>Next Stop</span>
            </p>
            <p
              data-testid="tracking-next-stop"
              className="text-xs font-bold text-slate-900 mt-0.5 truncate"
              title={telemetry.nextStopName}
            >
              {telemetry.nextStopName}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-2.5">
            <p className="text-[11px] text-slate-500 flex items-center gap-1">
              <Compass className="w-3.5 h-3.5 text-blue-700" />
              <span>GPS Coordinates</span>
            </p>
            <p
              data-testid="tracking-gps-coords"
              className="text-[11px] font-bold font-mono tabular-nums text-slate-800 mt-1"
            >
              {telemetry.lat.toFixed(4)}, {telemetry.lng.toFixed(4)}
            </p>
          </div>
        </div>

        {/* Google Map Viewport (Explicit Height Container — CF2) */}
        <div className="p-5 space-y-4">
          <div
            data-testid="live-tracking-map-container"
            className="relative w-full h-[340px] sm:h-[390px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100"
          >
            {apiKey ? (
              <APIProvider apiKey={apiKey} language="en" region="IN">
                <GoogleMap
                  mapId="DEMO_MAP_ID"
                  defaultCenter={{ lat: telemetry.lat, lng: telemetry.lng }}
                  defaultZoom={8}
                  gestureHandling="greedy"
                  streetViewControl={false}
                  mapTypeControl={false}
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  style={{ width: '100%', height: '100%' }}
                >
                  <TrackingRouteOverlay
                    waypoints={waypoints}
                    busPosition={{ lat: telemetry.lat, lng: telemetry.lng }}
                  />

                  {/* Origin Marker */}
                  <AdvancedMarker
                    position={{ lat: origin.lat, lng: origin.lng }}
                    title={`Origin: ${origin.name}`}
                  >
                    <Pin
                      background="#1D4ED8"
                      borderColor="#1E3A8A"
                      glyphColor="#FFFFFF"
                      glyphText="A"
                    />
                  </AdvancedMarker>

                  {/* Destination Marker */}
                  <AdvancedMarker
                    position={{ lat: destination.lat, lng: destination.lng }}
                    title={`Destination: ${destination.name}`}
                  >
                    <Pin
                      background="#059669"
                      borderColor="#065F46"
                      glyphColor="#FFFFFF"
                      glyphText="B"
                    />
                  </AdvancedMarker>

                  {/* Intermediate Stop Dots */}
                  {waypoints.slice(1, -1).map((wp) => (
                    <AdvancedMarker
                      key={wp.name}
                      position={{ lat: wp.lat, lng: wp.lng }}
                      title={wp.name}
                    >
                      <div className="w-3 h-3 rounded-full bg-white border-2 border-blue-700 shadow-xs" />
                    </AdvancedMarker>
                  ))}

                  {/* Live Animated Bus Marker */}
                  <AdvancedMarker
                    position={{ lat: telemetry.lat, lng: telemetry.lng }}
                    title={`${booking.busName} (${telemetry.speedKmh} km/h)`}
                    zIndex={40}
                  >
                    <div className="relative flex items-center justify-center">
                      <span className="absolute w-11 h-11 rounded-full bg-blue-500/30 animate-ping" />
                      <div className="relative w-10 h-10 rounded-full bg-blue-700 text-white border-2 border-white shadow-lg flex items-center justify-center">
                        <Bus className="w-5 h-5" />
                      </div>
                    </div>
                  </AdvancedMarker>
                </GoogleMap>
              </APIProvider>
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-slate-50">
                <Bus className="w-10 h-10 text-blue-700 mb-2" />
                <p className="text-sm font-bold text-slate-900">
                  Live Telemetry Active ({telemetry.statusLabel})
                </p>
                <p className="text-xs text-slate-600 mt-1 max-w-md">
                  Google Maps tile layer requires <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code>.
                  Simulated GPS telemetry continues updating below.
                </p>
              </div>
            )}

            {/* Floating Live Status Overlay Badge */}
            <div className="absolute top-3 left-3 bg-white/95 border border-slate-200 rounded-lg px-3 py-1.5 shadow-sm flex items-center gap-2 text-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="font-bold text-slate-900">{telemetry.statusLabel}</span>
              <span className="text-slate-400">·</span>
              <span className="font-mono font-semibold text-blue-700">
                {telemetry.distanceRemainingKm} km left
              </span>
            </div>
          </div>

          {/* Interactive Simulation Controls & Route Progress Scrubber */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-800">
                Trip Progress:{' '}
                <strong
                  data-testid="tracking-progress-pct"
                  className="font-mono text-blue-700"
                >
                  {telemetry.progressPercent}%
                </strong>{' '}
                <span className="text-slate-500">
                  ({telemetry.distanceCoveredKm} / {telemetry.distanceTotalKm} km covered)
                </span>
              </span>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (progress >= 1) setProgress(0);
                    setIsPlaying((p) => !p);
                  }}
                  data-testid="tracking-play-pause-btn"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold transition-colors cursor-pointer"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{isPlaying ? 'Pause GPS' : 'Resume GPS'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setProgress(0);
                    setIsPlaying(true);
                  }}
                  aria-label="Restart route simulation"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>

                <div
                  role="group"
                  aria-label="Simulation speed"
                  className="inline-flex p-0.5 bg-white border border-slate-300 rounded-lg"
                >
                  {([1, 2, 5] as const).map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => setSpeedMultiplier(spd)}
                      className={`px-2 py-1 text-[11px] font-mono font-bold rounded-md cursor-pointer ${
                        speedMultiplier === spd
                          ? 'bg-blue-700 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {spd}×
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="tracking-progress-slider" className="sr-only">
                Scrub simulated bus position along route
              </label>
              <input
                id="tracking-progress-slider"
                type="range"
                min={0}
                max={100}
                value={Math.round(progress * 100)}
                onChange={(e) => {
                  setProgress(Number(e.target.value) / 100);
                }}
                className="w-full accent-blue-700 cursor-pointer"
              />
              <div className="flex justify-between text-[11px] text-slate-500 font-medium">
                <span>{booking.from}</span>
                <span>Nearest: {telemetry.nearestStopName}</span>
                <span>{booking.to}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
