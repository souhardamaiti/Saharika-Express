export type Language = 'en' | 'bn';

export type CoachCategory = 'all' | 'ac-seater' | 'ac-sleeper' | 'volvo-multi-axle';

export type SortOption = 'earliest' | 'cheapest' | 'seats';

export type SeatDeck = 'lower' | 'upper';

export type SeatKind = 'seater' | 'sleeper';

export type SeatPreference = 'any' | 'window' | 'aisle';

export interface SeatDefinition {
  id: string;
  label: string;
  deck: SeatDeck;
  row: number;
  col: number; // 0, 1 (left of aisle), 2 (aisle gap), 3, 4 (right of aisle)
  kind: SeatKind;
  isWindow: boolean;
  isLadiesReserved?: boolean;
  priceDelta?: number;
}

export interface StopPoint {
  id: string;
  name: string;
  landmark: string;
  time: string;
}

export interface BusService {
  id: string;
  serviceCode: string;
  registrationNumber: string;
  name: string;
  category: Exclude<CoachCategory, 'all'>;
  categoryLabel: string;
  from: string;
  to: string;
  departureTime: string; // HH:MM 24h
  arrivalTime: string;   // HH:MM 24h
  durationText: string;
  baseFare: number;
  amenities: string[];
  boardingPoints: StopPoint[];
  droppingPoints: StopPoint[];
  seats: SeatDefinition[];
  defaultBookedSeats: string[];
}

export interface PassengerFormEntry {
  seatId: string;
  name: string;
  age: string;
  gender: 'Male' | 'Female' | 'Other';
}

export type PaymentMethod = 'upi' | 'card' | 'netbanking' | 'cash';
export type FoodPaymentMethod = 'upi' | 'cash';

export interface PaymentPayload {
  upiMode?: 'id' | 'qr';
  upiId?: string;
  upiRef?: string;
  cardNumber?: string;
  cardExpiry?: string;
  cardCvv?: string;
  cardHolder?: string;
  bankName?: string;
}

export interface FareBreakdown {
  seatCount: number;
  baseFare: number;
  gstAmount: number;
  convenienceFee: number;
  totalPayable: number;
}

export type BookingStatus =
  | 'pending_confirmation'
  | 'confirmed'
  | 'cancel_requested'
  | 'cancelled';

export type RideStatus = 'not_boarded' | 'boarded' | 'completed';

export type LuggageStatus = 'checked_in' | 'loaded' | 'in_transit' | 'at_destination';

export interface LuggageTagItem {
  id: string;
  tagCode: string;
  label: string;
  status: LuggageStatus;
  updatedAt: string;
}

export interface BookingRecord {
  pnr: string;
  transactionId: string;
  status: BookingStatus;
  bookedAt: string;
  confirmedAt?: string;
  cancelRequestedAt?: string;
  cancelledAt?: string;
  refundAmount?: number;
  refundStatus?: 'none' | 'pending' | 'processed';
  busId: string;
  busName: string;
  serviceCode: string;
  registrationNumber: string;
  categoryLabel: string;
  from: string;
  to: string;
  journeyDate: string;
  departureTime: string;
  arrivalTime: string;
  boardingPoint: StopPoint;
  droppingPoint: StopPoint;
  seats: string[];
  passengers: {
    seatId: string;
    name: string;
    age: number;
    gender: 'Male' | 'Female' | 'Other';
  }[];
  contactPhone: string;
  contactEmail: string;
  paymentMethod: PaymentMethod;
  paymentDetailLabel: string;
  fare: FareBreakdown;
  smsOptIn?: boolean;
  smsNotificationRef?: string;
  lastEmailEvent?: 'confirmed' | 'cancelled' | 'boarded' | 'completed';
  lastEmailSentAt?: string;
  lastEmailDeliveryMode?: 'smtp' | 'simulated';
  lastEmailRef?: string;
  rideStatus?: RideStatus;
  boardedAt?: string;
  rideCompletedAt?: string;
  scanCount?: number;
  luggageTags?: LuggageTagItem[];
}

export interface FoodMenuItem {
  id: string;
  name: string;
  nameBn: string;
  category: 'snacks' | 'meals' | 'beverages';
  price: number;
  isVeg: boolean;
  description: string;
}

export interface FoodOrderItem {
  id: string;
  name: string;
  qty: number;
  unitPrice: number;
}

export type FoodOrderStatus = 'ordered' | 'delivered';

export interface FoodOrderRecord {
  orderId: string;
  pnr?: string;
  passengerName: string;
  passengerPhone: string;
  passengerEmail?: string;
  seatNumber: string;
  busNumber: string;
  busName: string;
  journeyDate: string;
  items: FoodOrderItem[];
  totalAmount: number;
  paymentMethod?: FoodPaymentMethod;
  paymentStatus?: 'paid_upi' | 'cash_on_delivery';
  upiRef?: string;
  notes?: string;
  status: FoodOrderStatus;
  orderedAt: string;
  deliveredAt?: string;
}
