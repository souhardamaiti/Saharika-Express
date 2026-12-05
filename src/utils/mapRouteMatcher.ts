import { BusService } from '../types/booking';

export interface MapBusSuggestion {
  matchedCity: string;
  matchType: 'direct' | 'corridor';
  reason: string;
  buses: BusService[];
}

interface DestinationKeywordRule {
  city: string;
  keywords: string[];
  corridorHint: string;
}

const DESTINATION_RULES: DestinationKeywordRule[] = [
  {
    city: 'Bhubaneswar',
    keywords: ['bhubaneswar', 'barmunda', 'cuttack', 'lingaraj', 'nandankanan', 'jayadev vihar'],
    corridorHint: 'NH-16 Odisha Capital corridor (Kolkata → Bhubaneswar)',
  },
  {
    city: 'Puri',
    keywords: ['puri', 'jagannath', 'konark', 'odisha', 'orissa', 'swargadwar', 'chilika', 'balasore'],
    corridorHint: 'NH-16 Coastal Odisha corridor (Kolkata → Puri)',
  },
  {
    city: 'Digha',
    keywords: ['digha', 'new digha', 'old digha', 'shankarpur', 'tajpur', 'contai', 'kanthi', 'udaipur beach', 'purba medinipur'],
    corridorHint: 'East Midnapore Sea Beach corridor (Kolkata → Digha)',
  },
  {
    city: 'Mandarmani',
    keywords: ['mandarmani', 'chawalkhola', 'ramnagar', 'junput'],
    corridorHint: 'Mandarmani Resort corridor (Kolkata → Mandarmani)',
  },
  {
    city: 'Bakkhali',
    keywords: ['bakkhali', 'henry island', 'fraserganj', 'namkhana', 'diamond harbour', 'gangasagar', 'sundarban'],
    corridorHint: 'NH-117 South Bengal Coastal corridor (Kolkata → Bakkhali)',
  },
  {
    city: 'Darjeeling',
    keywords: ['darjeeling', 'kurseong', 'ghum', 'tiger hill', 'mall road', 'kalimpong'],
    corridorHint: 'NH-12 & Hill Cart Himalayan corridor (Kolkata → Darjeeling)',
  },
  {
    city: 'Siliguri',
    keywords: ['siliguri', 'gangtok', 'sikkim', 'jalpaiguri', 'bagdogra', 'dooars', 'north bengal'],
    corridorHint: 'NH-12 North Bengal & Hills Gateway (Kolkata → Siliguri)',
  },
  {
    city: 'Malda',
    keywords: ['malda', 'english bazar', 'gour', 'pandua', 'farakka', 'raiganj'],
    corridorHint: 'NH-12 Gour Heritage corridor (Kolkata → Malda)',
  },
  {
    city: 'Berhampore',
    keywords: ['berhampore', 'baharampur', 'murshidabad', 'hazarduari', 'jiaganj', 'krishnanagar'],
    corridorHint: 'NH-12 Murshidabad Heritage corridor (Kolkata → Berhampore)',
  },
  {
    city: 'Asansol',
    keywords: ['asansol', 'raniganj', 'burnpur', 'maithon', 'chittaranjan', 'dhanbad'],
    corridorHint: 'NH-19 Coal Belt Express corridor (Kolkata → Asansol)',
  },
  {
    city: 'Durgapur',
    keywords: ['durgapur', 'bardhaman', 'burdwan', 'bankura', 'panagarh', 'paschim bardhaman'],
    corridorHint: 'NH-19 Durgapur Expressway corridor (Kolkata → Durgapur)',
  },
  {
    city: 'Santiniketan',
    keywords: ['santiniketan', 'shantiniketan', 'bolpur', 'visva-bharati', 'visva bharati', 'birbhum', 'tarapith', 'suri'],
    corridorHint: 'Birbhum Heritage corridor (Kolkata → Santiniketan)',
  },
  {
    city: 'Haldia',
    keywords: ['haldia', 'tamluk', 'mecheda', 'kolaghat', 'sutahata', 'mahishadal'],
    corridorHint: 'NH-116 Port & Industrial corridor (Kolkata → Haldia)',
  },
  {
    city: 'Kharagpur',
    keywords: ['kharagpur', 'iit kharagpur', 'midnapore', 'medinipur', 'jhargram', 'paschim medinipur'],
    corridorHint: 'NH-16 West Midnapore corridor (Kolkata → Kharagpur)',
  },
  {
    city: 'Kolkata (Esplanade)',
    keywords: ['kolkata', 'calcutta', 'esplanade', 'howrah', 'salt lake', 'dharmatala', 'dum dum', 'santragachi'],
    corridorHint: 'Return services into Kolkata (Esplanade)',
  },
];

/**
 * Matches a Google Maps selected place name / formatted address (or clicked map region)
 * against Sagarika Express bus routes and returns the best coaches to suggest.
 */
export function suggestBusesForMapDestination(
  queryText: string,
  fromCity: string,
  fleet: BusService[]
): MapBusSuggestion {
  const normalized = queryText.toLowerCase().trim();

  if (normalized) {
    for (const rule of DESTINATION_RULES) {
      const matchedKeyword = rule.keywords.find((kw) => normalized.includes(kw));
      if (matchedKeyword) {
        const exactFromTo = fleet.filter(
          (b) => b.from === fromCity && b.to === rule.city
        );
        if (exactFromTo.length > 0) {
          return {
            matchedCity: rule.city,
            matchType: 'direct',
            reason: `Direct Sagarika Express coaches along ${rule.corridorHint}`,
            buses: exactFromTo,
          };
        }

        const anyToCity = fleet.filter((b) => b.to === rule.city);
        if (anyToCity.length > 0) {
          return {
            matchedCity: rule.city,
            matchType: 'corridor',
            reason: `Suggested Sagarika Express coaches serving ${rule.corridorHint}`,
            buses: anyToCity,
          };
        }
      }
    }
  }

  // Fallback: suggest top departures from the active origin city (or Kolkata hub)
  const fromHub = fleet.filter((b) => b.from === fromCity);
  const fallbackList = (fromHub.length > 0 ? fromHub : fleet).slice(0, 4);
  return {
    matchedCity: fallbackList[0]?.to ?? 'Digha',
    matchType: 'corridor',
    reason: 'Popular Sagarika Express express corridors departing from your selected hub',
    buses: fallbackList,
  };
}
