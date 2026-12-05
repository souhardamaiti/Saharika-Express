export interface RouteWaypoint {
  name: string;
  lat: number;
  lng: number;
}

export interface SimulatedBusTelemetry {
  lat: number;
  lng: number;
  headingDeg: number;
  nearestStopName: string;
  nextStopName: string;
  distanceTotalKm: number;
  distanceCoveredKm: number;
  distanceRemainingKm: number;
  etaMinutes: number;
  speedKmh: number;
  progressPercent: number;
  statusLabel: 'Boarding at Origin' | 'En Route on Highway' | 'Approaching Destination' | 'Arrived at Destination';
}

/**
 * Curated highway corridor coordinates across West Bengal & Odisha for the
 * mock live GPS bus-tracking simulation in MyTicketsView.
 */
export const CITY_COORDINATES: Record<string, RouteWaypoint> = {
  'Kolkata (Esplanade)': { name: 'Kolkata (Esplanade)', lat: 22.5646, lng: 88.3526 },
  Digha: { name: 'New Digha Terminus', lat: 21.6222, lng: 87.5067 },
  Puri: { name: 'Puri Bus Stand (Malatipatpur)', lat: 19.8135, lng: 85.8312 },
  Bhubaneswar: { name: 'Bhubaneswar Barmunda ISBT', lat: 20.2758, lng: 85.7989 },
  Siliguri: { name: 'Siliguri Tenzing Norgay Terminus', lat: 26.7271, lng: 88.4265 },
  Darjeeling: { name: 'Darjeeling Motor Stand', lat: 27.041, lng: 88.2663 },
  Durgapur: { name: 'Durgapur City Centre', lat: 23.5389, lng: 87.2914 },
  Asansol: { name: 'Asansol City Bus Terminus', lat: 23.6889, lng: 86.9661 },
  Haldia: { name: 'Haldia Township Terminus', lat: 22.0667, lng: 88.0698 },
  Kharagpur: { name: 'Kharagpur Chowringhee', lat: 22.346, lng: 87.3198 },
  Mandarmani: { name: 'Mandarmani Beach Hub', lat: 21.6626, lng: 87.7051 },
  Santiniketan: { name: 'Bolpur Santiniketan', lat: 23.6776, lng: 87.6853 },
  Malda: { name: 'Malda Town Central Terminus', lat: 25.0108, lng: 88.1411 },
  Berhampore: { name: 'Berhampore Mohona Terminus', lat: 24.1047, lng: 88.2515 },
  Bakkhali: { name: 'Bakkhali Sea Beach Terminus', lat: 21.5633, lng: 88.2594 },
};

const LANDMARKS: Record<string, RouteWaypoint> = {
  santragachi: { name: 'Santragachi Junction (NH-16)', lat: 22.583, lng: 88.2837 },
  kolaghat: { name: 'Kolaghat Highway Plaza', lat: 22.4357, lng: 87.8759 },
  mecheda: { name: 'Mecheda Crossing', lat: 22.4119, lng: 87.8565 },
  nandakumar: { name: 'Nandakumar Bypass', lat: 22.1924, lng: 87.8828 },
  contai: { name: 'Contai Bypass', lat: 21.7781, lng: 87.752 },
  chawalkhola: { name: 'Chawalkhola Crossing', lat: 21.7166, lng: 87.6941 },
  balasore: { name: 'Balasore NH-16 Plaza', lat: 21.4934, lng: 86.9336 },
  bhadrak: { name: 'Bhadrak Highway Bypass', lat: 21.0574, lng: 86.4963 },
  cuttack: { name: 'Cuttack Link Road', lat: 20.4625, lng: 85.883 },
  bhubaneswar: { name: 'Bhubaneswar Barmunda', lat: 20.2758, lng: 85.7989 },
  dankuni: { name: 'Dankuni Toll Plaza', lat: 22.6716, lng: 88.2939 },
  bardhaman: { name: 'Bardhaman NH-19 Bypass', lat: 23.2557, lng: 87.8615 },
  panagarh: { name: 'Panagarh Expressway', lat: 23.4525, lng: 87.4563 },
  krishnanagar: { name: 'Krishnanagar NH-12', lat: 23.4013, lng: 88.4907 },
  berhampore: { name: 'Berhampore Bypass', lat: 24.1047, lng: 88.2515 },
  malda: { name: 'Malda Town Stop', lat: 25.0108, lng: 88.1411 },
  raiganj: { name: 'Raiganj Highway Stop', lat: 25.618, lng: 88.1257 },
  islampur: { name: 'Islampur NH-27', lat: 26.2654, lng: 88.1984 },
  kurseong: { name: 'Kurseong Hill Cart Road', lat: 26.8821, lng: 88.2789 },
  raniganj: { name: 'Raniganj NH-19 Bypass', lat: 23.6226, lng: 87.1157 },
  diamondHarbour: { name: 'Diamond Harbour Crossing', lat: 22.1927, lng: 88.1895 },
  namkhana: { name: 'Namkhana Bridge NH-117', lat: 21.7711, lng: 88.2323 },
};

const CORRIDOR_WAYPOINTS: Record<string, RouteWaypoint[]> = {
  'Kolkata (Esplanade)::Digha': [
    CITY_COORDINATES['Kolkata (Esplanade)'],
    LANDMARKS.santragachi,
    LANDMARKS.kolaghat,
    LANDMARKS.nandakumar,
    LANDMARKS.contai,
    CITY_COORDINATES.Digha,
  ],
  'Kolkata (Esplanade)::Mandarmani': [
    CITY_COORDINATES['Kolkata (Esplanade)'],
    LANDMARKS.santragachi,
    LANDMARKS.kolaghat,
    LANDMARKS.nandakumar,
    LANDMARKS.chawalkhola,
    CITY_COORDINATES.Mandarmani,
  ],
  'Kolkata (Esplanade)::Haldia': [
    CITY_COORDINATES['Kolkata (Esplanade)'],
    LANDMARKS.santragachi,
    LANDMARKS.kolaghat,
    LANDMARKS.mecheda,
    CITY_COORDINATES.Haldia,
  ],
  'Kolkata (Esplanade)::Kharagpur': [
    CITY_COORDINATES['Kolkata (Esplanade)'],
    LANDMARKS.santragachi,
    LANDMARKS.kolaghat,
    CITY_COORDINATES.Kharagpur,
  ],
  'Kolkata (Esplanade)::Puri': [
    CITY_COORDINATES['Kolkata (Esplanade)'],
    LANDMARKS.santragachi,
    LANDMARKS.kolaghat,
    CITY_COORDINATES.Kharagpur,
    LANDMARKS.balasore,
    LANDMARKS.bhadrak,
    LANDMARKS.cuttack,
    LANDMARKS.bhubaneswar,
    CITY_COORDINATES.Puri,
  ],
  'Kolkata (Esplanade)::Durgapur': [
    CITY_COORDINATES['Kolkata (Esplanade)'],
    LANDMARKS.dankuni,
    LANDMARKS.bardhaman,
    LANDMARKS.panagarh,
    CITY_COORDINATES.Durgapur,
  ],
  'Kolkata (Esplanade)::Santiniketan': [
    CITY_COORDINATES['Kolkata (Esplanade)'],
    LANDMARKS.dankuni,
    LANDMARKS.bardhaman,
    CITY_COORDINATES.Santiniketan,
  ],
  'Kolkata (Esplanade)::Siliguri': [
    CITY_COORDINATES['Kolkata (Esplanade)'],
    LANDMARKS.krishnanagar,
    LANDMARKS.berhampore,
    LANDMARKS.malda,
    LANDMARKS.raiganj,
    LANDMARKS.islampur,
    CITY_COORDINATES.Siliguri,
  ],
  'Kolkata (Esplanade)::Bhubaneswar': [
    CITY_COORDINATES['Kolkata (Esplanade)'],
    LANDMARKS.santragachi,
    LANDMARKS.kolaghat,
    CITY_COORDINATES.Kharagpur,
    LANDMARKS.balasore,
    LANDMARKS.bhadrak,
    LANDMARKS.cuttack,
    CITY_COORDINATES.Bhubaneswar,
  ],
  'Kolkata (Esplanade)::Asansol': [
    CITY_COORDINATES['Kolkata (Esplanade)'],
    LANDMARKS.dankuni,
    LANDMARKS.bardhaman,
    LANDMARKS.panagarh,
    CITY_COORDINATES.Durgapur,
    LANDMARKS.raniganj,
    CITY_COORDINATES.Asansol,
  ],
  'Kolkata (Esplanade)::Darjeeling': [
    CITY_COORDINATES['Kolkata (Esplanade)'],
    LANDMARKS.krishnanagar,
    LANDMARKS.berhampore,
    LANDMARKS.malda,
    LANDMARKS.raiganj,
    CITY_COORDINATES.Siliguri,
    LANDMARKS.kurseong,
    CITY_COORDINATES.Darjeeling,
  ],
  'Kolkata (Esplanade)::Malda': [
    CITY_COORDINATES['Kolkata (Esplanade)'],
    LANDMARKS.krishnanagar,
    LANDMARKS.berhampore,
    CITY_COORDINATES.Malda,
  ],
  'Kolkata (Esplanade)::Berhampore': [
    CITY_COORDINATES['Kolkata (Esplanade)'],
    LANDMARKS.krishnanagar,
    CITY_COORDINATES.Berhampore,
  ],
  'Kolkata (Esplanade)::Bakkhali': [
    CITY_COORDINATES['Kolkata (Esplanade)'],
    LANDMARKS.diamondHarbour,
    LANDMARKS.namkhana,
    CITY_COORDINATES.Bakkhali,
  ],
};

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function calculateDistanceKm(
  a: Pick<RouteWaypoint, 'lat' | 'lng'>,
  b: Pick<RouteWaypoint, 'lat' | 'lng'>
): number {
  const earthRadiusKm = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(h)));
}

function computeBearingDeg(
  a: Pick<RouteWaypoint, 'lat' | 'lng'>,
  b: Pick<RouteWaypoint, 'lat' | 'lng'>
): number {
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLng = toRad(b.lng - a.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/**
 * Returns highway corridor waypoints between any two Sagarika Express cities.
 * Handles direct, reverse, and inter-city pairs cleanly.
 */
export function getRouteWaypoints(from: string, to: string): RouteWaypoint[] {
  const directKey = `${from}::${to}`;
  if (CORRIDOR_WAYPOINTS[directKey]) {
    return CORRIDOR_WAYPOINTS[directKey];
  }

  const reverseKey = `${to}::${from}`;
  if (CORRIDOR_WAYPOINTS[reverseKey]) {
    return [...CORRIDOR_WAYPOINTS[reverseKey]].reverse();
  }

  const origin = CITY_COORDINATES[from] ?? CITY_COORDINATES['Kolkata (Esplanade)'];
  const dest = CITY_COORDINATES[to] ?? CITY_COORDINATES.Digha;

  if (origin.name === dest.name) {
    return [origin, dest];
  }

  // Synthesize smooth intermediate highway checkpoints for inter-city pairs
  const mid1: RouteWaypoint = {
    name: `Highway Checkpoint 1 (${from.split(' ')[0]} Express Link)`,
    lat: Number((origin.lat + (dest.lat - origin.lat) * 0.33).toFixed(4)),
    lng: Number((origin.lng + (dest.lng - origin.lng) * 0.33).toFixed(4)),
  };
  const mid2: RouteWaypoint = {
    name: `Midway Highway Plaza (${to.split(' ')[0]} Corridor)`,
    lat: Number((origin.lat + (dest.lat - origin.lat) * 0.67).toFixed(4)),
    lng: Number((origin.lng + (dest.lng - origin.lng) * 0.67).toFixed(4)),
  };
  return [origin, mid1, mid2, dest];
}

/**
 * Interpolates a bus's live simulated GPS position, speed, heading, next stop,
 * and ETA along the route waypoints for any progress value in [0, 1].
 */
export function interpolateBusPosition(
  waypoints: RouteWaypoint[],
  rawProgress01: number
): SimulatedBusTelemetry {
  const progress = Math.max(0, Math.min(1, Number.isFinite(rawProgress01) ? rawProgress01 : 0));
  const safeWaypoints =
    waypoints.length >= 2
      ? waypoints
      : [CITY_COORDINATES['Kolkata (Esplanade)'], CITY_COORDINATES.Digha];

  const segmentLengths: number[] = [];
  let totalStraightKm = 0;
  for (let i = 0; i < safeWaypoints.length - 1; i++) {
    const len = Math.max(0.1, calculateDistanceKm(safeWaypoints[i], safeWaypoints[i + 1]));
    segmentLengths.push(len);
    totalStraightKm += len;
  }

  // Highway distance factor (~1.18x straight-line corridor segments)
  const highwayFactor = 1.18;
  const distanceTotalKm = Math.max(10, Math.round(totalStraightKm * highwayFactor));
  const targetStraightKm = totalStraightKm * progress;

  let accumulated = 0;
  let segIndex = 0;
  for (let i = 0; i < segmentLengths.length; i++) {
    if (accumulated + segmentLengths[i] >= targetStraightKm || i === segmentLengths.length - 1) {
      segIndex = i;
      break;
    }
    accumulated += segmentLengths[i];
  }

  const segLen = segmentLengths[segIndex] || 1;
  const localT = Math.max(0, Math.min(1, (targetStraightKm - accumulated) / segLen));
  const startPt = safeWaypoints[segIndex];
  const endPt = safeWaypoints[segIndex + 1];

  const lat = Number((startPt.lat + (endPt.lat - startPt.lat) * localT).toFixed(5));
  const lng = Number((startPt.lng + (endPt.lng - startPt.lng) * localT).toFixed(5));
  const headingDeg = Math.round(computeBearingDeg(startPt, endPt));

  const distanceCoveredKm = Math.round(distanceTotalKm * progress);
  const distanceRemainingKm = Math.max(0, distanceTotalKm - distanceCoveredKm);

  // Realistic highway cruising speed modulation (smoothly varies between 52 and 72 km/h)
  const speedKmh =
    progress <= 0.01 || progress >= 0.999
      ? 0
      : Math.round(60 + Math.sin(progress * Math.PI * 5) * 9);
  const effectiveSpeed = speedKmh > 0 ? speedKmh : 56;
  const etaMinutes =
    progress >= 0.999 ? 0 : Math.max(1, Math.round((distanceRemainingKm / effectiveSpeed) * 60));

  const nearestStopName = localT < 0.5 ? startPt.name : endPt.name;
  const nextStopName =
    progress >= 0.999
      ? safeWaypoints[safeWaypoints.length - 1].name
      : endPt.name;

  const statusLabel: SimulatedBusTelemetry['statusLabel'] =
    progress < 0.04
      ? 'Boarding at Origin'
      : progress >= 0.999
      ? 'Arrived at Destination'
      : progress > 0.88
      ? 'Approaching Destination'
      : 'En Route on Highway';

  return {
    lat,
    lng,
    headingDeg,
    nearestStopName,
    nextStopName,
    distanceTotalKm,
    distanceCoveredKm,
    distanceRemainingKm,
    etaMinutes,
    speedKmh,
    progressPercent: Math.round(progress * 100),
    statusLabel,
  };
}
