import { BusService, SeatDefinition } from '../types/booking';

export const CITIES: string[] = [
  'Kolkata (Esplanade)',
  'Digha',
  'Puri',
  'Bhubaneswar',
  'Siliguri',
  'Darjeeling',
  'Durgapur',
  'Asansol',
  'Haldia',
  'Kharagpur',
  'Mandarmani',
  'Santiniketan',
  'Malda',
  'Berhampore',
  'Bakkhali',
];

export const INDIAN_BANKS: string[] = [
  'State Bank of India (SBI)',
  'HDFC Bank',
  'ICICI Bank',
  'Axis Bank',
  'Punjab National Bank (PNB)',
  'Bandhan Bank',
];

function createSeaterLayout(rows = 9): SeatDefinition[] {
  const seats: SeatDefinition[] = [];
  const rowLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
  for (let r = 0; r < rows; r++) {
    const letter = rowLetters[r];
    const cols: Array<{ col: number; num: number; isWindow: boolean }> = [
      { col: 0, num: 1, isWindow: true },
      { col: 1, num: 2, isWindow: false },
      { col: 3, num: 3, isWindow: false },
      { col: 4, num: 4, isWindow: true },
    ];
    for (const c of cols) {
      const id = `${letter}${c.num}`;
      seats.push({
        id,
        label: id,
        deck: 'lower',
        row: r,
        col: c.col,
        kind: 'seater',
        isWindow: c.isWindow,
        isLadiesReserved: r === 1 && (c.col === 0 || c.col === 1),
      });
    }
  }
  return seats;
}

function createSleeperLayout(rows = 5): SeatDefinition[] {
  const seats: SeatDefinition[] = [];
  const decks: Array<'lower' | 'upper'> = ['lower', 'upper'];
  for (const deck of decks) {
    const prefix = deck === 'lower' ? 'L' : 'U';
    for (let r = 0; r < rows; r++) {
      const cols: Array<{ col: number; num: number; isWindow: boolean; delta: number }> = [
        { col: 0, num: r * 3 + 1, isWindow: true, delta: 60 },
        { col: 3, num: r * 3 + 2, isWindow: false, delta: 0 },
        { col: 4, num: r * 3 + 3, isWindow: true, delta: 0 },
      ];
      for (const c of cols) {
        const id = `${prefix}${c.num}`;
        seats.push({
          id,
          label: id,
          deck,
          row: r,
          col: c.col,
          kind: 'sleeper',
          isWindow: c.isWindow,
          isLadiesReserved: deck === 'lower' && r === 0 && c.col === 0,
          priceDelta: c.delta,
        });
      }
    }
  }
  return seats;
}

const SEATER_36 = createSeaterLayout(9);
const VOLVO_32 = createSeaterLayout(8);
const SLEEPER_30 = createSleeperLayout(5);

// All buses start with 100% empty seats (defaultBookedSeats: []) — live bookings update from Firestore
const FLAGSHIP_BUS_FLEET: BusService[] = [
  {
    id: 'sgk-kol-dgh-01',
    serviceCode: 'SGK-101',
    registrationNumber: 'WB-01-A-4820',
    name: 'Sagarika Volvo B11R Morning Express',
    category: 'volvo-multi-axle',
    categoryLabel: 'Volvo Multi-Axle AC',
    from: 'Kolkata (Esplanade)',
    to: 'Digha',
    departureTime: '06:30',
    arrivalTime: '11:00',
    durationText: '4h 30m',
    baseFare: 480,
    amenities: ['AC Recliner', 'USB Charging', 'Water Bottle', 'GPS Tracked', 'Reading Lamp'],
    boardingPoints: [
      { id: 'bp-1', name: 'Esplanade Bus Terminus (Bay 4)', landmark: 'Near Dharmatala Metro Gate 2', time: '06:30' },
      { id: 'bp-2', name: 'Santragachi Junction', landmark: 'Kona Expressway Flyover', time: '07:05' },
      { id: 'bp-3', name: 'Kolaghat Highway Plaza', landmark: 'NH-16 Toll Gate', time: '08:10' },
    ],
    droppingPoints: [
      { id: 'dp-1', name: 'Old Digha Bus Stand', landmark: 'Sea Beach Road', time: '10:45' },
      { id: 'dp-2', name: 'New Digha Terminus', landmark: 'Near Science Centre', time: '11:00' },
    ],
    seats: VOLVO_32,
    defaultBookedSeats: [],
  },
  {
    id: 'sgk-kol-dgh-02',
    serviceCode: 'SGK-104',
    registrationNumber: 'WB-01-C-7391',
    name: 'Sagarika Coastal AC Seater',
    category: 'ac-seater',
    categoryLabel: 'AC Pushback Seater (2+2)',
    from: 'Kolkata (Esplanade)',
    to: 'Digha',
    departureTime: '08:15',
    arrivalTime: '13:00',
    durationText: '4h 45m',
    baseFare: 360,
    amenities: ['AC Pushback', 'USB Charging', 'Water Bottle', 'GPS Tracked'],
    boardingPoints: [
      { id: 'bp-1', name: 'Esplanade Bus Terminus (Bay 6)', landmark: 'Opposite Curzon Park', time: '08:15' },
      { id: 'bp-2', name: 'Karunamoyee Bus Stand', landmark: 'Salt Lake Sector II', time: '07:45' },
      { id: 'bp-3', name: 'Vidyasagar Setu Toll', landmark: 'Howrah Approach', time: '08:35' },
    ],
    droppingPoints: [
      { id: 'dp-1', name: 'Contai Bypass', landmark: 'Central Bus Stop', time: '12:15' },
      { id: 'dp-2', name: 'New Digha Terminus', landmark: 'Main Counter', time: '13:00' },
    ],
    seats: SEATER_36,
    defaultBookedSeats: [],
  },
  {
    id: 'sgk-kol-dgh-03',
    serviceCode: 'SGK-108',
    registrationNumber: 'WB-01-B-9104',
    name: 'Sagarika Afternoon Express',
    category: 'ac-seater',
    categoryLabel: 'AC Pushback Seater (2+2)',
    from: 'Kolkata (Esplanade)',
    to: 'Digha',
    departureTime: '14:30',
    arrivalTime: '19:10',
    durationText: '4h 40m',
    baseFare: 390,
    amenities: ['AC Pushback', 'USB Charging', 'First Aid Kit', 'GPS Tracked'],
    boardingPoints: [
      { id: 'bp-1', name: 'Esplanade Bus Terminus (Bay 4)', landmark: 'Near Dharmatala Metro Gate 2', time: '14:30' },
      { id: 'bp-2', name: 'Santragachi Junction', landmark: 'Kona Expressway Flyover', time: '15:00' },
    ],
    droppingPoints: [
      { id: 'dp-1', name: 'Old Digha Bus Stand', landmark: 'Sea Beach Road', time: '18:55' },
      { id: 'dp-2', name: 'New Digha Terminus', landmark: 'Near Science Centre', time: '19:10' },
    ],
    seats: SEATER_36,
    defaultBookedSeats: [],
  },
  {
    id: 'sgk-kol-dgh-04',
    serviceCode: 'SGK-110',
    registrationNumber: 'WB-01-H-6420',
    name: 'Sagarika Digha Night Royal Sleeper',
    category: 'ac-sleeper',
    categoryLabel: 'AC Sleeper Coach (2+1)',
    from: 'Kolkata (Esplanade)',
    to: 'Digha',
    departureTime: '22:15',
    arrivalTime: '03:00',
    durationText: '4h 45m',
    baseFare: 620,
    amenities: ['Full-Flat Sleeper', 'Fresh Linen & Blanket', 'USB & 220V Socket', 'Water Bottle', 'GPS Tracked'],
    boardingPoints: [
      { id: 'bp-1', name: 'Esplanade Bus Terminus (Bay 2)', landmark: 'Near Dharmatala Metro Gate 2', time: '22:15' },
      { id: 'bp-2', name: 'Santragachi Junction', landmark: 'Kona Expressway Flyover', time: '22:45' },
    ],
    droppingPoints: [
      { id: 'dp-1', name: 'Old Digha Bus Stand', landmark: 'Sea Beach Road', time: '02:45' },
      { id: 'dp-2', name: 'New Digha Terminus', landmark: 'Near Science Centre', time: '03:00' },
    ],
    seats: SLEEPER_30,
    defaultBookedSeats: [],
  },
  {
    id: 'sgk-dgh-kol-01',
    serviceCode: 'SGK-112',
    registrationNumber: 'WB-01-A-4820',
    name: 'Sagarika Volvo B11R Return Express',
    category: 'volvo-multi-axle',
    categoryLabel: 'Volvo Multi-Axle AC',
    from: 'Digha',
    to: 'Kolkata (Esplanade)',
    departureTime: '13:30',
    arrivalTime: '18:00',
    durationText: '4h 30m',
    baseFare: 480,
    amenities: ['AC Recliner', 'USB Charging', 'Water Bottle', 'GPS Tracked', 'Reading Lamp'],
    boardingPoints: [
      { id: 'bp-1', name: 'New Digha Terminus', landmark: 'Counter No. 2', time: '13:30' },
      { id: 'bp-2', name: 'Old Digha Bus Stand', landmark: 'Sea Beach Gate', time: '13:45' },
    ],
    droppingPoints: [
      { id: 'dp-1', name: 'Santragachi Junction', landmark: 'Kona Expressway', time: '17:20' },
      { id: 'dp-2', name: 'Esplanade Bus Terminus', landmark: 'Dharmatala', time: '18:00' },
    ],
    seats: VOLVO_32,
    defaultBookedSeats: [],
  },
  {
    id: 'sgk-kol-slg-01',
    serviceCode: 'SGK-201',
    registrationNumber: 'WB-73-D-5512',
    name: 'Sagarika North Bengal Royal Sleeper',
    category: 'ac-sleeper',
    categoryLabel: 'AC Sleeper Coach (2+1)',
    from: 'Kolkata (Esplanade)',
    to: 'Siliguri',
    departureTime: '19:45',
    arrivalTime: '06:30',
    durationText: '10h 45m',
    baseFare: 1150,
    amenities: ['Full-Flat Sleeper', 'Fresh Linen & Blanket', 'USB & 220V Socket', 'Water Bottle', 'GPS Tracked'],
    boardingPoints: [
      { id: 'bp-1', name: 'Esplanade Bus Terminus (Bay 1)', landmark: 'Sagarika Boarding Lounge', time: '19:45' },
      { id: 'bp-2', name: 'Airport Gate No. 1', landmark: 'Jessore Road Flyover', time: '20:30' },
      { id: 'bp-3', name: 'Barasat Champadali More', landmark: 'NH-12 Bus Bay', time: '21:05' },
    ],
    droppingPoints: [
      { id: 'dp-1', name: 'Tenzing Norgay Central Bus Terminus', landmark: 'Hill Cart Road, Siliguri', time: '06:15' },
      { id: 'dp-2', name: 'Junction Mall Stop', landmark: 'Sevoke Road', time: '06:30' },
    ],
    seats: SLEEPER_30,
    defaultBookedSeats: [],
  },
  {
    id: 'sgk-kol-slg-02',
    serviceCode: 'SGK-205',
    registrationNumber: 'WB-73-F-8840',
    name: 'Sagarika Volvo 9600 Overnight Express',
    category: 'volvo-multi-axle',
    categoryLabel: 'Volvo Multi-Axle AC',
    from: 'Kolkata (Esplanade)',
    to: 'Siliguri',
    departureTime: '20:30',
    arrivalTime: '07:00',
    durationText: '10h 30m',
    baseFare: 960,
    amenities: ['Semi-Sleeper Calf Rest', 'Blanket', 'USB Charging', 'Water Bottle', 'GPS Tracked'],
    boardingPoints: [
      { id: 'bp-1', name: 'Esplanade Bus Terminus (Bay 2)', landmark: 'Sagarika Boarding Lounge', time: '20:30' },
      { id: 'bp-2', name: 'Karunamoyee Bus Stand', landmark: 'Gate 3', time: '21:05' },
    ],
    droppingPoints: [
      { id: 'dp-1', name: 'Tenzing Norgay Central Bus Terminus', landmark: 'Hill Cart Road', time: '07:00' },
    ],
    seats: VOLVO_32,
    defaultBookedSeats: [],
  },
  {
    id: 'sgk-kol-dgp-01',
    serviceCode: 'SGK-302',
    registrationNumber: 'WB-39-A-2190',
    name: 'Sagarika Steel City Intercity',
    category: 'ac-seater',
    categoryLabel: 'AC Pushback Seater (2+2)',
    from: 'Kolkata (Esplanade)',
    to: 'Durgapur',
    departureTime: '07:00',
    arrivalTime: '10:30',
    durationText: '3h 30m',
    baseFare: 310,
    amenities: ['AC Pushback', 'USB Charging', 'GPS Tracked', 'Newspaper'],
    boardingPoints: [
      { id: 'bp-1', name: 'Esplanade Bus Terminus (Bay 5)', landmark: 'Near Curzon Park', time: '07:00' },
      { id: 'bp-2', name: 'Dankuni Toll Plaza', landmark: 'Durgapur Expressway', time: '07:45' },
    ],
    droppingPoints: [
      { id: 'dp-1', name: 'Muchipara Stop', landmark: 'GT Road', time: '10:15' },
      { id: 'dp-2', name: 'Durgapur City Centre Bus Stand', landmark: 'Platform 3', time: '10:30' },
    ],
    seats: SEATER_36,
    defaultBookedSeats: [],
  },
  {
    id: 'sgk-kol-hld-01',
    serviceCode: 'SGK-401',
    registrationNumber: 'WB-31-B-6044',
    name: 'Sagarika Haldia Port Express',
    category: 'ac-seater',
    categoryLabel: 'AC Pushback Seater (2+2)',
    from: 'Kolkata (Esplanade)',
    to: 'Haldia',
    departureTime: '07:45',
    arrivalTime: '10:45',
    durationText: '3h 00m',
    baseFare: 260,
    amenities: ['AC Pushback', 'USB Charging', 'GPS Tracked'],
    boardingPoints: [
      { id: 'bp-1', name: 'Esplanade Bus Terminus (Bay 7)', landmark: 'Dharmatala', time: '07:45' },
      { id: 'bp-2', name: 'Santragachi Station', landmark: 'Highway Stand', time: '08:15' },
    ],
    droppingPoints: [
      { id: 'dp-1', name: 'Ranichak More', landmark: 'NH-116', time: '10:30' },
      { id: 'dp-2', name: 'Haldia Township Terminus', landmark: 'Near City Centre', time: '10:45' },
    ],
    seats: SEATER_36,
    defaultBookedSeats: [],
  },
  {
    id: 'sgk-kol-kgp-01',
    serviceCode: 'SGK-502',
    registrationNumber: 'WB-34-C-1940',
    name: 'Sagarika Midnapore Direct AC',
    category: 'ac-seater',
    categoryLabel: 'AC Pushback Seater (2+2)',
    from: 'Kolkata (Esplanade)',
    to: 'Kharagpur',
    departureTime: '09:00',
    arrivalTime: '11:45',
    durationText: '2h 45m',
    baseFare: 280,
    amenities: ['AC Pushback', 'USB Charging', 'Water Bottle', 'GPS Tracked'],
    boardingPoints: [
      { id: 'bp-1', name: 'Esplanade Bus Terminus (Bay 5)', landmark: 'Dharmatala', time: '09:00' },
      { id: 'bp-2', name: 'Santragachi Junction', landmark: 'NH-16 Ramp', time: '09:30' },
    ],
    droppingPoints: [
      { id: 'dp-1', name: 'Chowringhee More, Kharagpur', landmark: 'NH-16', time: '11:30' },
      { id: 'dp-2', name: 'IIT Kharagpur Main Gate', landmark: 'Hijli', time: '11:45' },
    ],
    seats: SEATER_36,
    defaultBookedSeats: [],
  },
  {
    id: 'sgk-kol-mdm-01',
    serviceCode: 'SGK-601',
    registrationNumber: 'WB-01-E-3328',
    name: 'Sagarika Mandarmani Weekend Volvo',
    category: 'volvo-multi-axle',
    categoryLabel: 'Volvo Multi-Axle AC',
    from: 'Kolkata (Esplanade)',
    to: 'Mandarmani',
    departureTime: '06:45',
    arrivalTime: '11:15',
    durationText: '4h 30m',
    baseFare: 520,
    amenities: ['AC Recliner', 'USB Charging', 'Water Bottle', 'GPS Tracked', 'Reading Lamp'],
    boardingPoints: [
      { id: 'bp-1', name: 'Esplanade Bus Terminus (Bay 3)', landmark: 'Dharmatala', time: '06:45' },
      { id: 'bp-2', name: 'Howrah Nabanna Gate', landmark: 'Kona Expressway', time: '07:05' },
    ],
    droppingPoints: [
      { id: 'dp-1', name: 'Chawalkhola Crossing', landmark: 'Mandarmani Road', time: '10:50' },
      { id: 'dp-2', name: 'Mandarmani Beach Resort Hub', landmark: 'Main Entry', time: '11:15' },
    ],
    seats: VOLVO_32,
    defaultBookedSeats: [],
  },
  {
    id: 'sgk-kol-snt-01',
    serviceCode: 'SGK-701',
    registrationNumber: 'WB-54-A-7102',
    name: 'Sagarika Bolpur Heritage AC',
    category: 'ac-seater',
    categoryLabel: 'AC Pushback Seater (2+2)',
    from: 'Kolkata (Esplanade)',
    to: 'Santiniketan',
    departureTime: '07:15',
    arrivalTime: '11:15',
    durationText: '4h 00m',
    baseFare: 340,
    amenities: ['AC Pushback', 'USB Charging', 'Water Bottle', 'GPS Tracked'],
    boardingPoints: [
      { id: 'bp-1', name: 'Esplanade Bus Terminus (Bay 6)', landmark: 'Dharmatala', time: '07:15' },
      { id: 'bp-2', name: 'Ultadanga HUDCO More', landmark: 'VIP Road', time: '07:45' },
    ],
    droppingPoints: [
      { id: 'dp-1', name: 'Bolpur Jambuni Bus Stand', landmark: 'Santiniketan Road', time: '11:05' },
      { id: 'dp-2', name: 'Visva-Bharati Gate', landmark: 'Santiniketan', time: '11:15' },
    ],
    seats: SEATER_36,
    defaultBookedSeats: [],
  },
  {
    id: 'sgk-kol-pur-01',
    serviceCode: 'SGK-801',
    registrationNumber: 'WB-01-G-5120',
    name: 'Sagarika Jagannath Volvo B11R Sleeper',
    category: 'volvo-multi-axle',
    categoryLabel: 'Volvo Multi-Axle AC',
    from: 'Kolkata (Esplanade)',
    to: 'Puri',
    departureTime: '20:15',
    arrivalTime: '06:30',
    durationText: '10h 15m',
    baseFare: 1080,
    amenities: ['AC Recliner', 'Blanket & Pillow', 'USB Charging', 'Water Bottle', 'GPS Tracked'],
    boardingPoints: [
      { id: 'bp-1', name: 'Esplanade Bus Terminus (Bay 2)', landmark: 'Near Dharmatala Metro Gate 2', time: '20:15' },
      { id: 'bp-2', name: 'Santragachi Junction', landmark: 'NH-16 Flyover', time: '20:50' },
      { id: 'bp-3', name: 'Kharagpur Chowringhee', landmark: 'NH-16 Highway Plaza', time: '22:45' },
    ],
    droppingPoints: [
      { id: 'dp-1', name: 'Puri Gundicha Temple Stand', landmark: 'Grand Road', time: '06:15' },
      { id: 'dp-2', name: 'Puri Bus Stand (Malatipatpur)', landmark: 'Near Swargadwar Shuttle', time: '06:30' },
    ],
    seats: VOLVO_32,
    defaultBookedSeats: [],
  },
  {
    id: 'sgk-kol-pur-02',
    serviceCode: 'SGK-805',
    registrationNumber: 'WB-01-H-6480',
    name: 'Sagarika Puri Royal AC Sleeper',
    category: 'ac-sleeper',
    categoryLabel: 'AC Sleeper Coach (2+1)',
    from: 'Kolkata (Esplanade)',
    to: 'Puri',
    departureTime: '21:00',
    arrivalTime: '07:15',
    durationText: '10h 15m',
    baseFare: 1220,
    amenities: ['Full-Flat Sleeper', 'Fresh Linen & Blanket', 'USB & 220V Socket', 'Water Bottle', 'GPS Tracked'],
    boardingPoints: [
      { id: 'bp-1', name: 'Esplanade Bus Terminus (Bay 1)', landmark: 'Sagarika Boarding Lounge', time: '21:00' },
      { id: 'bp-2', name: 'Howrah Nabanna Gate', landmark: 'Kona Expressway', time: '21:25' },
    ],
    droppingPoints: [
      { id: 'dp-1', name: 'Puri Bus Stand (Malatipatpur)', landmark: 'Main Counter', time: '07:15' },
    ],
    seats: SLEEPER_30,
    defaultBookedSeats: [],
  },
  {
    id: 'sgk-pur-kol-01',
    serviceCode: 'SGK-812',
    registrationNumber: 'WB-01-G-5120',
    name: 'Sagarika Jagannath Return Volvo',
    category: 'volvo-multi-axle',
    categoryLabel: 'Volvo Multi-Axle AC',
    from: 'Puri',
    to: 'Kolkata (Esplanade)',
    departureTime: '19:45',
    arrivalTime: '06:00',
    durationText: '10h 15m',
    baseFare: 1080,
    amenities: ['AC Recliner', 'Blanket & Pillow', 'USB Charging', 'Water Bottle', 'GPS Tracked'],
    boardingPoints: [
      { id: 'bp-1', name: 'Puri Bus Stand (Malatipatpur)', landmark: 'Counter No. 4', time: '19:45' },
      { id: 'bp-2', name: 'Puri Gundicha Temple Stand', landmark: 'Grand Road', time: '20:05' },
    ],
    droppingPoints: [
      { id: 'dp-1', name: 'Santragachi Junction', landmark: 'Kona Expressway', time: '05:25' },
      { id: 'dp-2', name: 'Esplanade Bus Terminus', landmark: 'Dharmatala', time: '06:00' },
    ],
    seats: VOLVO_32,
    defaultBookedSeats: [],
  },
  {
    id: 'sgk-kol-bbs-01',
    serviceCode: 'SGK-821',
    registrationNumber: 'OD-02-K-4410',
    name: 'Sagarika Kalinga Volvo B11R Express',
    category: 'volvo-multi-axle',
    categoryLabel: 'Volvo Multi-Axle AC',
    from: 'Kolkata (Esplanade)',
    to: 'Bhubaneswar',
    departureTime: '20:45',
    arrivalTime: '05:15',
    durationText: '8h 30m',
    baseFare: 940,
    amenities: ['AC Recliner', 'Blanket & Pillow', 'USB Charging', 'Water Bottle', 'GPS Tracked'],
    boardingPoints: [
      { id: 'bp-1', name: 'Esplanade Bus Terminus (Bay 1)', landmark: 'Sagarika Boarding Lounge', time: '20:45' },
      { id: 'bp-2', name: 'Santragachi Junction', landmark: 'Kona Expressway', time: '21:20' },
    ],
    droppingPoints: [
      { id: 'dp-1', name: 'Jayadev Vihar Square', landmark: 'NH-16 Overbridge', time: '04:55' },
      { id: 'dp-2', name: 'Barmunda ISBT Terminus', landmark: 'Platform 2, Bhubaneswar', time: '05:15' },
    ],
    seats: VOLVO_32,
    defaultBookedSeats: [],
  },
  {
    id: 'sgk-kol-asn-01',
    serviceCode: 'SGK-831',
    registrationNumber: 'WB-37-C-3092',
    name: 'Sagarika Coal Belt Volvo Intercity',
    category: 'volvo-multi-axle',
    categoryLabel: 'Volvo Multi-Axle AC',
    from: 'Kolkata (Esplanade)',
    to: 'Asansol',
    departureTime: '07:15',
    arrivalTime: '11:30',
    durationText: '4h 15m',
    baseFare: 470,
    amenities: ['AC Recliner', 'USB Charging', 'Water Bottle', 'GPS Tracked'],
    boardingPoints: [
      { id: 'bp-1', name: 'Esplanade Bus Terminus (Bay 5)', landmark: 'Near Curzon Park', time: '07:15' },
      { id: 'bp-2', name: 'Dankuni Toll Plaza', landmark: 'Durgapur Expressway', time: '07:55' },
    ],
    droppingPoints: [
      { id: 'dp-1', name: 'Chelidanga Crossing', landmark: 'GT Road, Asansol', time: '11:15' },
      { id: 'dp-2', name: 'Asansol City Bus Terminus', landmark: 'Court More Bay 3', time: '11:30' },
    ],
    seats: VOLVO_32,
    defaultBookedSeats: [],
  },
  {
    id: 'sgk-kol-djl-01',
    serviceCode: 'SGK-841',
    registrationNumber: 'WB-76-A-7718',
    name: 'Sagarika Himalayan Queen Royal Sleeper',
    category: 'ac-sleeper',
    categoryLabel: 'AC Sleeper Coach (2+1)',
    from: 'Kolkata (Esplanade)',
    to: 'Darjeeling',
    departureTime: '18:30',
    arrivalTime: '08:00',
    durationText: '13h 30m',
    baseFare: 1480,
    amenities: ['Full-Flat Sleeper', 'Fresh Linen & Blanket', 'USB & 220V Socket', 'Water Bottle', 'GPS Tracked'],
    boardingPoints: [
      { id: 'bp-1', name: 'Esplanade Bus Terminus (Bay 1)', landmark: 'Sagarika Boarding Lounge', time: '18:30' },
      { id: 'bp-2', name: 'Airport Gate No. 1', landmark: 'Jessore Road Flyover', time: '19:15' },
    ],
    droppingPoints: [
      { id: 'dp-1', name: 'Kurseong Hill Cart Stand', landmark: 'Main Bazar', time: '06:45' },
      { id: 'dp-2', name: 'Darjeeling Motor Stand', landmark: 'Near Chowk Bazar', time: '08:00' },
    ],
    seats: SLEEPER_30,
    defaultBookedSeats: [],
  },
  {
    id: 'sgk-kol-mld-01',
    serviceCode: 'SGK-851',
    registrationNumber: 'WB-65-D-5142',
    name: 'Sagarika Gour Heritage Volvo Express',
    category: 'volvo-multi-axle',
    categoryLabel: 'Volvo Multi-Axle AC',
    from: 'Kolkata (Esplanade)',
    to: 'Malda',
    departureTime: '21:30',
    arrivalTime: '04:30',
    durationText: '7h 00m',
    baseFare: 760,
    amenities: ['AC Recliner', 'Blanket', 'USB Charging', 'Water Bottle', 'GPS Tracked'],
    boardingPoints: [
      { id: 'bp-1', name: 'Esplanade Bus Terminus (Bay 3)', landmark: 'Near Dharmatala Metro Gate 2', time: '21:30' },
      { id: 'bp-2', name: 'Barasat Champadali More', landmark: 'NH-12 Bus Bay', time: '22:25' },
    ],
    droppingPoints: [
      { id: 'dp-1', name: 'Rathbari More', landmark: 'NH-12 Crossing', time: '04:15' },
      { id: 'dp-2', name: 'Malda Town Central Terminus', landmark: 'Platform 1', time: '04:30' },
    ],
    seats: VOLVO_32,
    defaultBookedSeats: [],
  },
  {
    id: 'sgk-kol-bhp-01',
    serviceCode: 'SGK-861',
    registrationNumber: 'WB-57-B-2984',
    name: 'Sagarika Murshidabad AC Express',
    category: 'ac-seater',
    categoryLabel: 'AC Pushback Seater (2+2)',
    from: 'Kolkata (Esplanade)',
    to: 'Berhampore',
    departureTime: '06:45',
    arrivalTime: '11:30',
    durationText: '4h 45m',
    baseFare: 420,
    amenities: ['AC Pushback', 'USB Charging', 'Water Bottle', 'GPS Tracked'],
    boardingPoints: [
      { id: 'bp-1', name: 'Esplanade Bus Terminus (Bay 6)', landmark: 'Opposite Curzon Park', time: '06:45' },
      { id: 'bp-2', name: 'Airport Gate No. 1', landmark: 'Jessore Road Flyover', time: '07:25' },
    ],
    droppingPoints: [
      { id: 'dp-1', name: 'Girja More', landmark: 'Berhampore Town', time: '11:15' },
      { id: 'dp-2', name: 'Mohona Central Bus Terminus', landmark: 'NH-12 Hub, Berhampore', time: '11:30' },
    ],
    seats: SEATER_36,
    defaultBookedSeats: [],
  },
  {
    id: 'sgk-kol-bkh-01',
    serviceCode: 'SGK-871',
    registrationNumber: 'WB-19-E-6128',
    name: 'Sagarika Sundarbans Coastal AC Seater',
    category: 'ac-seater',
    categoryLabel: 'AC Pushback Seater (2+2)',
    from: 'Kolkata (Esplanade)',
    to: 'Bakkhali',
    departureTime: '07:00',
    arrivalTime: '11:15',
    durationText: '4h 15m',
    baseFare: 340,
    amenities: ['AC Pushback', 'USB Charging', 'Water Bottle', 'GPS Tracked'],
    boardingPoints: [
      { id: 'bp-1', name: 'Esplanade Bus Terminus (Bay 7)', landmark: 'Near Dharmatala Tram Depot', time: '07:00' },
      { id: 'bp-2', name: 'Joka Metro Crossing', landmark: 'Diamond Harbour Road', time: '07:45' },
    ],
    droppingPoints: [
      { id: 'dp-1', name: 'Namkhana Bridge Crossing', landmark: 'NH-117 Stop', time: '10:35' },
      { id: 'dp-2', name: 'Bakkhali Sea Beach Terminus', landmark: 'Main Beach Road', time: '11:15' },
    ],
    seats: SEATER_36,
    defaultBookedSeats: [],
  },
];

interface CityTerminalMeta {
  shortCode: string;
  regPrefix: string;
  lat: number;
  lng: number;
  boarding: Array<{ name: string; landmark: string }>;
  dropping: Array<{ name: string; landmark: string }>;
}

const CITY_TERMINALS: Record<string, CityTerminalMeta> = {
  'Kolkata (Esplanade)': {
    shortCode: 'kol',
    regPrefix: 'WB-01',
    lat: 22.5646,
    lng: 88.3526,
    boarding: [
      { name: 'Esplanade Bus Terminus (Bay 3)', landmark: 'Near Dharmatala Metro Gate 2' },
      { name: 'Santragachi Junction', landmark: 'Kona Expressway Flyover' },
    ],
    dropping: [
      { name: 'Santragachi Junction', landmark: 'Kona Expressway' },
      { name: 'Esplanade Bus Terminus', landmark: 'Dharmatala Main Stand' },
    ],
  },
  Digha: {
    shortCode: 'dgh',
    regPrefix: 'WB-31',
    lat: 21.6222,
    lng: 87.5067,
    boarding: [
      { name: 'New Digha Terminus', landmark: 'Near Science Centre Counter 2' },
      { name: 'Old Digha Bus Stand', landmark: 'Sea Beach Road Gate' },
    ],
    dropping: [
      { name: 'Old Digha Bus Stand', landmark: 'Sea Beach Road' },
      { name: 'New Digha Terminus', landmark: 'Main Counter' },
    ],
  },
  Puri: {
    shortCode: 'pur',
    regPrefix: 'OD-13',
    lat: 19.8135,
    lng: 85.8312,
    boarding: [
      { name: 'Puri Bus Stand (Malatipatpur)', landmark: 'Counter No. 4' },
      { name: 'Puri Gundicha Temple Stand', landmark: 'Grand Road' },
    ],
    dropping: [
      { name: 'Puri Gundicha Temple Stand', landmark: 'Grand Road' },
      { name: 'Puri Bus Stand (Malatipatpur)', landmark: 'Near Swargadwar Shuttle' },
    ],
  },
  Siliguri: {
    shortCode: 'slg',
    regPrefix: 'WB-73',
    lat: 26.7271,
    lng: 88.4265,
    boarding: [
      { name: 'Tenzing Norgay Central Bus Terminus', landmark: 'Hill Cart Road, Siliguri' },
      { name: 'Junction Mall Stop', landmark: 'Sevoke Road' },
    ],
    dropping: [
      { name: 'Junction Mall Stop', landmark: 'Sevoke Road' },
      { name: 'Tenzing Norgay Central Bus Terminus', landmark: 'Hill Cart Road' },
    ],
  },
  Durgapur: {
    shortCode: 'dgp',
    regPrefix: 'WB-39',
    lat: 23.5389,
    lng: 87.2914,
    boarding: [
      { name: 'Durgapur City Centre Bus Stand', landmark: 'Platform 3' },
      { name: 'Muchipara Stop', landmark: 'GT Road NH-19' },
    ],
    dropping: [
      { name: 'Muchipara Stop', landmark: 'GT Road' },
      { name: 'Durgapur City Centre Bus Stand', landmark: 'Platform 3' },
    ],
  },
  Haldia: {
    shortCode: 'hld',
    regPrefix: 'WB-31',
    lat: 22.0667,
    lng: 88.0698,
    boarding: [
      { name: 'Haldia Township Terminus', landmark: 'Near City Centre' },
      { name: 'Ranichak More', landmark: 'NH-116 Crossing' },
    ],
    dropping: [
      { name: 'Ranichak More', landmark: 'NH-116' },
      { name: 'Haldia Township Terminus', landmark: 'Near City Centre' },
    ],
  },
  Kharagpur: {
    shortCode: 'kgp',
    regPrefix: 'WB-34',
    lat: 22.346,
    lng: 87.3198,
    boarding: [
      { name: 'IIT Kharagpur Main Gate', landmark: 'Hijli Bus Bay' },
      { name: 'Chowringhee More, Kharagpur', landmark: 'NH-16 Highway Stand' },
    ],
    dropping: [
      { name: 'Chowringhee More, Kharagpur', landmark: 'NH-16' },
      { name: 'IIT Kharagpur Main Gate', landmark: 'Hijli' },
    ],
  },
  Mandarmani: {
    shortCode: 'mdm',
    regPrefix: 'WB-31',
    lat: 21.6626,
    lng: 87.7051,
    boarding: [
      { name: 'Mandarmani Beach Resort Hub', landmark: 'Main Entry Point' },
      { name: 'Chawalkhola Crossing', landmark: 'Mandarmani Highway Link' },
    ],
    dropping: [
      { name: 'Chawalkhola Crossing', landmark: 'Mandarmani Road' },
      { name: 'Mandarmani Beach Resort Hub', landmark: 'Main Entry' },
    ],
  },
  Santiniketan: {
    shortCode: 'snt',
    regPrefix: 'WB-54',
    lat: 23.6776,
    lng: 87.6853,
    boarding: [
      { name: 'Bolpur Jambuni Bus Stand', landmark: 'Santiniketan Road' },
      { name: 'Visva-Bharati Gate', landmark: 'Santiniketan' },
    ],
    dropping: [
      { name: 'Bolpur Jambuni Bus Stand', landmark: 'Santiniketan Road' },
      { name: 'Visva-Bharati Gate', landmark: 'Santiniketan' },
    ],
  },
  Bhubaneswar: {
    shortCode: 'bbs',
    regPrefix: 'OD-02',
    lat: 20.2758,
    lng: 85.7989,
    boarding: [
      { name: 'Barmunda ISBT Terminus', landmark: 'Platform 2, Bhubaneswar' },
      { name: 'Jayadev Vihar Square', landmark: 'NH-16 Overbridge' },
    ],
    dropping: [
      { name: 'Jayadev Vihar Square', landmark: 'NH-16 Overbridge' },
      { name: 'Barmunda ISBT Terminus', landmark: 'Platform 2, Bhubaneswar' },
    ],
  },
  Asansol: {
    shortCode: 'asn',
    regPrefix: 'WB-37',
    lat: 23.6889,
    lng: 86.9661,
    boarding: [
      { name: 'Asansol City Bus Terminus', landmark: 'Court More Bay 3' },
      { name: 'Chelidanga Crossing', landmark: 'GT Road, Asansol' },
    ],
    dropping: [
      { name: 'Chelidanga Crossing', landmark: 'GT Road, Asansol' },
      { name: 'Asansol City Bus Terminus', landmark: 'Court More Bay 3' },
    ],
  },
  Darjeeling: {
    shortCode: 'djl',
    regPrefix: 'WB-76',
    lat: 27.041,
    lng: 88.2663,
    boarding: [
      { name: 'Darjeeling Motor Stand', landmark: 'Near Chowk Bazar' },
      { name: 'Kurseong Hill Cart Stand', landmark: 'Main Bazar' },
    ],
    dropping: [
      { name: 'Kurseong Hill Cart Stand', landmark: 'Main Bazar' },
      { name: 'Darjeeling Motor Stand', landmark: 'Near Chowk Bazar' },
    ],
  },
  Malda: {
    shortCode: 'mld',
    regPrefix: 'WB-65',
    lat: 25.0108,
    lng: 88.1411,
    boarding: [
      { name: 'Malda Town Central Terminus', landmark: 'Platform 1, Malda' },
      { name: 'Rathbari More', landmark: 'NH-12 Highway Crossing' },
    ],
    dropping: [
      { name: 'Rathbari More', landmark: 'NH-12 Highway Crossing' },
      { name: 'Malda Town Central Terminus', landmark: 'Platform 1, Malda' },
    ],
  },
  Berhampore: {
    shortCode: 'bhp',
    regPrefix: 'WB-57',
    lat: 24.1047,
    lng: 88.2515,
    boarding: [
      { name: 'Mohona Central Bus Terminus', landmark: 'NH-12 Hub, Berhampore' },
      { name: 'Girja More', landmark: 'Berhampore Town' },
    ],
    dropping: [
      { name: 'Girja More', landmark: 'Berhampore Town' },
      { name: 'Mohona Central Bus Terminus', landmark: 'NH-12 Hub, Berhampore' },
    ],
  },
  Bakkhali: {
    shortCode: 'bkh',
    regPrefix: 'WB-19',
    lat: 21.5633,
    lng: 88.2594,
    boarding: [
      { name: 'Bakkhali Sea Beach Terminus', landmark: 'Main Beach Road' },
      { name: 'Namkhana Bridge Crossing', landmark: 'NH-117 Stop' },
    ],
    dropping: [
      { name: 'Namkhana Bridge Crossing', landmark: 'NH-117 Stop' },
      { name: 'Bakkhali Sea Beach Terminus', landmark: 'Main Beach Road' },
    ],
  },
};

function addMinutesToTime(hhmm: string, deltaMinutes: number): string {
  const [h, m] = hhmm.split(':').map(Number);
  const total = (((h * 60 + m + deltaMinutes) % 1440) + 1440) % 1440;
  const outH = String(Math.floor(total / 60)).padStart(2, '0');
  const outM = String(total % 60).padStart(2, '0');
  return `${outH}:${outM}`;
}

function formatDurationMinutes(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

function estimateCorridorKm(a: CityTerminalMeta, b: CityTerminalMeta): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sLat = Math.sin(dLat / 2);
  const sLng = Math.sin(dLng / 2);
  const h = sLat * sLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sLng * sLng;
  const straightKm = 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
  return Math.max(75, Math.round(straightKm * 1.24));
}

function buildCompleteNetworkFleet(flagshipFleet: BusService[]): BusService[] {
  const result: BusService[] = [...flagshipFleet];
  const existingCounts = new Map<string, number>();
  for (const bus of flagshipFleet) {
    const key = `${bus.from}::${bus.to}`;
    existingCounts.set(key, (existingCounts.get(key) ?? 0) + 1);
  }

  let seq = 900;
  for (let i = 0; i < CITIES.length; i++) {
    for (let j = 0; j < CITIES.length; j++) {
      if (i === j) continue;
      const from = CITIES[i];
      const to = CITIES[j];
      const routeKey = `${from}::${to}`;
      const existingCount = existingCounts.get(routeKey) ?? 0;

      // Ensure Kolkata flagship corridors have >= 3-4 buses and every other intercity route has >= 2 buses
      const isKolkataHub = from === 'Kolkata (Esplanade)' || to === 'Kolkata (Esplanade)';
      const targetCount =
        from === 'Kolkata (Esplanade)' && to === 'Digha'
          ? 4
          : isKolkataHub
          ? 3
          : 2;
      if (existingCount >= targetCount) continue;

      const fromMeta = CITY_TERMINALS[from];
      const toMeta = CITY_TERMINALS[to];
      const km = estimateCorridorKm(fromMeta, toMeta);
      const isLongHaul = km >= 320;
      const baseMinutes = Math.max(120, Math.round((km / 48) * 60 / 15) * 15);
      const shortFrom = from.split(' ')[0];
      const shortTo = to.split(' ')[0];

      const needed = targetCount - existingCount;
      const longHaulSlots: Array<{ time: string; cat: Exclude<BusService['category'], 'all'> }> = [
        { time: '19:15', cat: 'volvo-multi-axle' },
        { time: '21:15', cat: 'ac-sleeper' },
        { time: '22:30', cat: 'ac-sleeper' },
      ];
      const shortHaulSlots: Array<{ time: string; cat: Exclude<BusService['category'], 'all'> }> = [
        { time: '07:30', cat: 'ac-seater' },
        { time: '14:45', cat: 'volvo-multi-axle' },
        { time: '19:00', cat: 'ac-sleeper' },
      ];

      for (let slot = 0; slot < needed; slot++) {
        seq += 1;
        const slotIndex = (existingCount + slot) % 3;
        const slotDef = isLongHaul ? longHaulSlots[slotIndex] : shortHaulSlots[slotIndex];
        const category = slotDef.cat;

        const categoryLabel =
          category === 'ac-sleeper'
            ? 'AC Sleeper Coach (2+1)'
            : category === 'volvo-multi-axle'
            ? 'Volvo Multi-Axle AC'
            : 'AC Pushback Seater (2+2)';

        const departureTime = slotDef.time;
        const durationMins =
          category === 'volvo-multi-axle' ? Math.max(115, baseMinutes - 15) : baseMinutes;
        const arrivalTime = addMinutesToTime(departureTime, durationMins);

        const ratePerKm =
          category === 'ac-sleeper' ? 2.45 : category === 'volvo-multi-axle' ? 2.15 : 1.75;
        const baseFare = Math.max(240, Math.round((km * ratePerKm) / 10) * 10);
        const seriesLetter = String.fromCharCode(65 + (seq % 12));
        const regDigits = 1200 + ((seq * 37) % 8500);

        const coachTitle =
          category === 'ac-sleeper'
            ? `Sagarika ${shortFrom}–${shortTo} Royal Sleeper`
            : category === 'volvo-multi-axle'
            ? `Sagarika ${shortFrom}–${shortTo} Volvo B11R`
            : `Sagarika ${shortFrom}–${shortTo} Express AC`;

        const amenities =
          category === 'ac-sleeper'
            ? ['Full-Flat Sleeper', 'Fresh Linen & Blanket', 'USB & 220V Socket', 'Water Bottle', 'GPS Tracked']
            : category === 'volvo-multi-axle'
            ? ['AC Recliner', 'USB Charging', 'Water Bottle', 'GPS Tracked', 'Reading Lamp']
            : ['AC Pushback', 'USB Charging', 'Water Bottle', 'GPS Tracked'];

        result.push({
          id: `sgk-${fromMeta.shortCode}-${toMeta.shortCode}-x${slot + 1}`,
          serviceCode: `SGK-${seq}`,
          registrationNumber: `${fromMeta.regPrefix}-${seriesLetter}-${regDigits}`,
          name: coachTitle,
          category,
          categoryLabel,
          from,
          to,
          departureTime,
          arrivalTime,
          durationText: formatDurationMinutes(durationMins),
          baseFare,
          amenities,
          boardingPoints: fromMeta.boarding.map((pt, idx) => ({
            id: `bp-${seq}-${idx + 1}`,
            name: pt.name,
            landmark: pt.landmark,
            time: idx === 0 ? departureTime : addMinutesToTime(departureTime, 20),
          })),
          droppingPoints: toMeta.dropping.map((pt, idx) => ({
            id: `dp-${seq}-${idx + 1}`,
            name: pt.name,
            landmark: pt.landmark,
            time: idx === 0 ? addMinutesToTime(arrivalTime, -15) : arrivalTime,
          })),
          seats:
            category === 'ac-sleeper'
              ? SLEEPER_30
              : category === 'volvo-multi-axle'
              ? VOLVO_32
              : SEATER_36,
          defaultBookedSeats: [],
        });
      }
    }
  }

  return result;
}

export const BUS_FLEET: BusService[] = buildCompleteNetworkFleet(FLAGSHIP_BUS_FLEET);

export interface FleetGallerySlide {
  id: string;
  imageSrc: string;
  imageAlt: string;
  coachName: string;
  coachNameBn: string;
  categoryLabel: string;
  routeHighlight: string;
  registrationNumber: string;
  fareFrom: number;
  accentFrom: string;
  accentTo: string;
}

export const FLEET_GALLERY_SLIDES: FleetGallerySlide[] = [
  {
    id: 'slide-volvo-coastal',
    imageSrc: '/src/assets/images/hero_coach_highway_1795248037775.jpg',
    imageAlt: 'Sagarika Express Volvo B11R Multi-Axle luxury AC coach cruising along coastal highway',
    coachName: 'Volvo B11R Multi-Axle Express',
    coachNameBn: 'ভলভো B11R মাল্টি-অ্যাক্সেল এক্সপ্রেস',
    categoryLabel: 'Volvo Multi-Axle AC',
    routeHighlight: 'Kolkata ↔ Digha · Puri · Bhubaneswar · Mandarmani',
    registrationNumber: 'WB-01-A-4820',
    fareFrom: 480,
    accentFrom: '#0B1F3A',
    accentTo: '#0E4F60',
  },
  {
    id: 'slide-royal-sleeper',
    imageSrc: '/src/assets/images/cabin_interior_sleeper_1795248037814.jpg',
    imageAlt: 'Sagarika Express AC Sleeper and Recliner luxury cabin interior with panoramic windows',
    coachName: 'Himalayan & Puri Royal AC Sleeper',
    coachNameBn: 'হিমালয়ান ও পুরী রয়্যাল এসি স্লিপার',
    categoryLabel: 'AC Sleeper Coach (2+1)',
    routeHighlight: 'Kolkata ↔ Darjeeling · Siliguri · Puri Overnight',
    registrationNumber: 'WB-76-A-7718',
    fareFrom: 1150,
    accentFrom: '#081B33',
    accentTo: '#0E4F60',
  },
  {
    id: 'slide-coastal-seater',
    imageSrc: '/src/assets/images/fleet_coastal_seater.svg',
    imageAlt: 'Sagarika Express Coastal AC Pushback Seater coach serving Haldia, Bakkhali, Asansol, and Durgapur',
    coachName: 'Sagarika Intercity & Coastal AC Seater',
    coachNameBn: 'সাগরিকা ইন্টারসিটি ও কোস্টাল এসি সিটার',
    categoryLabel: 'AC Pushback Seater (2+2)',
    routeHighlight: 'Kolkata ↔ Asansol · Durgapur · Bakkhali · Berhampore',
    registrationNumber: 'WB-01-C-7391',
    fareFrom: 260,
    accentFrom: '#0B243E',
    accentTo: '#146375',
  },
  {
    id: 'slide-night-volvo',
    imageSrc: '/src/assets/images/fleet_night_sleeper.svg',
    imageAlt: 'Sagarika Express overnight Volvo 9600 highway coach with GPS live tracking',
    coachName: 'Volvo 9600 GPS Overnight Express',
    coachNameBn: 'ভলভো 9600 জিপিএস ওভারনাইট এক্সপ্রেস',
    categoryLabel: 'Volvo 9600 Overnight AC',
    routeHighlight: 'All 210 Direct & Return Corridors Across 15 Cities',
    registrationNumber: 'WB-73-F-8840',
    fareFrom: 760,
    accentFrom: '#071529',
    accentTo: '#0E4F60',
  },
];

export function getDefaultJourneyDate(): string {
  const now = new Date();
  now.setDate(now.getDate() + 1);
  return now.toISOString().slice(0, 10);
}

export function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}
