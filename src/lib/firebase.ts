import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { BookingRecord, FoodOrderRecord, LuggageTagItem } from '../types/booking';
import {
  calculateRefundAmount,
  getTripSeatKey,
  resolveCancellationInitiator,
} from '../utils/bookingLogic';
import {
  ConductorScanOutcome,
  evaluateConductorQrScan,
  getLocalIsoDateString,
} from '../utils/qrRideLogic';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

/**
 * Subscribe to real-time seat occupancy across all trips (zero PII).
 */
export function subscribeTripSeats(
  onUpdate: (seatMap: Record<string, string[]>) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'trip_seats';
  const q = query(collection(db, path), limit(500));
  return onSnapshot(
    q,
    (snapshot) => {
      const nextMap: Record<string, string[]> = {};
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        if (
          typeof data.busId === 'string' &&
          typeof data.journeyDate === 'string' &&
          Array.isArray(data.occupiedSeats)
        ) {
          const mapKey = `${data.busId}::${data.journeyDate}`;
          nextMap[mapKey] = data.occupiedSeats.filter((s): s is string => typeof s === 'string');
        }
      });
      onUpdate(nextMap);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

/**
 * Subscribe to bookings for a specific logged-in passenger phone number.
 */
export function subscribeBookingsByPhone(
  phone: string,
  onUpdate: (bookings: BookingRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'bookings';
  const q = query(collection(db, path), where('contactPhone', '==', phone), limit(200));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: BookingRecord[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as BookingRecord);
      });
      list.sort((a, b) => (b.bookedAt || '').localeCompare(a.bookedAt || ''));
      onUpdate(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

/**
 * Subscribe to ALL bookings (invoked ONLY after Owner phone + password verification).
 */
export function subscribeAllBookings(
  onUpdate: (bookings: BookingRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'bookings';
  const q = query(collection(db, path), limit(500));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: BookingRecord[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as BookingRecord);
      });
      list.sort((a, b) => (b.bookedAt || '').localeCompare(a.bookedAt || ''));
      onUpdate(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

/**
 * Atomically create a pending booking and reserve its seats in trip_seats.
 */
export async function createBookingInFirestore(record: BookingRecord): Promise<void> {
  const bookingPath = `bookings/${record.pnr}`;
  const tripKey = getTripSeatKey(record.busId, record.journeyDate);
  const seatDocRef = doc(db, 'trip_seats', tripKey);
  const bookingDocRef = doc(db, 'bookings', record.pnr);

  try {
    await runTransaction(db, async (tx) => {
      const seatSnap = await tx.get(seatDocRef);
      const currentOccupied: string[] = seatSnap.exists()
        ? ((seatSnap.data().occupiedSeats as string[]) ?? [])
        : [];

      const conflict = record.seats.find((s) => currentOccupied.includes(s));
      if (conflict) {
        throw new Error(`SEAT_CONFLICT: Seat ${conflict} was just booked by another passenger.`);
      }

      const mergedSeats = Array.from(new Set([...currentOccupied, ...record.seats]));
      const nowIso = new Date().toISOString();

      if (seatSnap.exists()) {
        tx.update(seatDocRef, {
          occupiedSeats: mergedSeats,
          updatedAt: nowIso,
        });
      } else {
        tx.set(seatDocRef, {
          busId: record.busId,
          journeyDate: record.journeyDate,
          occupiedSeats: mergedSeats,
          updatedAt: nowIso,
        });
      }

      tx.set(bookingDocRef, record);
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('SEAT_CONFLICT:')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, bookingPath);
  }
}

export interface OwnerNotificationMetadata {
  smsNotificationRef?: string;
  lastEmailEvent?: 'confirmed' | 'cancelled';
  lastEmailSentAt?: string;
  lastEmailDeliveryMode?: 'gmail' | 'smtp' | 'simulated';
  lastEmailRef?: string;
}

/**
 * Owner confirms a pending booking -> unlocks passenger ticket download
 * and persists automatic email/SMS delivery receipt.
 */
export async function ownerConfirmBooking(
  pnr: string,
  meta?: OwnerNotificationMetadata
): Promise<void> {
  const path = `bookings/${pnr}`;
  try {
    const payload: Record<string, unknown> = {
      status: 'confirmed',
      confirmedAt: new Date().toISOString(),
    };
    if (meta?.smsNotificationRef) payload.smsNotificationRef = meta.smsNotificationRef.slice(0, 50);
    if (meta?.lastEmailEvent) payload.lastEmailEvent = meta.lastEmailEvent;
    if (meta?.lastEmailSentAt) payload.lastEmailSentAt = meta.lastEmailSentAt.slice(0, 40);
    if (meta?.lastEmailDeliveryMode) payload.lastEmailDeliveryMode = meta.lastEmailDeliveryMode;
    if (meta?.lastEmailRef) payload.lastEmailRef = meta.lastEmailRef.slice(0, 60);

    await updateDoc(doc(db, 'bookings', pnr), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Passenger requests cancellation -> routed to Owner for approval & refund.
 */
export async function passengerRequestCancelBooking(pnr: string): Promise<void> {
  const path = `bookings/${pnr}`;
  try {
    await updateDoc(doc(db, 'bookings', pnr), {
      status: 'cancel_requested',
      cancelRequestedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Owner cancels a booking (or approves a cancel request), records refund + email/SMS receipt,
 * and releases seats automatically.
 */
export async function ownerCancelBooking(
  booking: BookingRecord,
  meta?: OwnerNotificationMetadata
): Promise<void> {
  const bookingPath = `bookings/${booking.pnr}`;
  const tripKey = getTripSeatKey(booking.busId, booking.journeyDate);
  const seatDocRef = doc(db, 'trip_seats', tripKey);
  const bookingDocRef = doc(db, 'bookings', booking.pnr);
  const initiator = resolveCancellationInitiator(booking);
  const refundAmount = calculateRefundAmount(
    booking.fare.totalPayable,
    booking.paymentMethod,
    initiator
  );

  try {
    await runTransaction(db, async (tx) => {
      const seatSnap = await tx.get(seatDocRef);
      const nowIso = new Date().toISOString();

      if (seatSnap.exists()) {
        const currentOccupied: string[] = (seatSnap.data().occupiedSeats as string[]) ?? [];
        const released = currentOccupied.filter((s) => !booking.seats.includes(s));
        tx.update(seatDocRef, {
          occupiedSeats: released,
          updatedAt: nowIso,
        });
      }

      const bookingPatch: Record<string, unknown> = {
        status: 'cancelled',
        cancelledAt: nowIso,
        refundAmount,
        refundStatus: 'processed',
      };
      if (meta?.smsNotificationRef) bookingPatch.smsNotificationRef = meta.smsNotificationRef.slice(0, 50);
      if (meta?.lastEmailEvent) bookingPatch.lastEmailEvent = meta.lastEmailEvent;
      if (meta?.lastEmailSentAt) bookingPatch.lastEmailSentAt = meta.lastEmailSentAt.slice(0, 40);
      if (meta?.lastEmailDeliveryMode) bookingPatch.lastEmailDeliveryMode = meta.lastEmailDeliveryMode;
      if (meta?.lastEmailRef) bookingPatch.lastEmailRef = meta.lastEmailRef.slice(0, 60);

      tx.update(bookingDocRef, bookingPatch);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, bookingPath);
  }
}

/**
 * Owner deletes an unnecessary ticket permanently (and frees seats if still held).
 */
export async function ownerDeleteBooking(booking: BookingRecord): Promise<void> {
  const bookingPath = `bookings/${booking.pnr}`;
  const tripKey = getTripSeatKey(booking.busId, booking.journeyDate);
  const seatDocRef = doc(db, 'trip_seats', tripKey);
  const bookingDocRef = doc(db, 'bookings', booking.pnr);

  try {
    await runTransaction(db, async (tx) => {
      const seatSnap = await tx.get(seatDocRef);
      if (seatSnap.exists() && booking.status !== 'cancelled') {
        const currentOccupied: string[] = (seatSnap.data().occupiedSeats as string[]) ?? [];
        const released = currentOccupied.filter((s) => !booking.seats.includes(s));
        tx.update(seatDocRef, {
          occupiedSeats: released,
          updatedAt: new Date().toISOString(),
        });
      }
      tx.delete(bookingDocRef);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, bookingPath);
  }
}

export interface ConductorScanTransactionResult {
  found: boolean;
  booking: BookingRecord | null;
  outcome: ConductorScanOutcome | null;
}

/**
 * Atomically evaluates and records a Conductor QR code scan for a ticket PNR:
 * - Scan #1 on valid confirmed ticket -> marks 'boarded' (scanCount = 1)
 * - Scan #2 on boarded ticket -> marks 'completed' (scanCount = 2)
 * - Scan #3+, expired date, cancelled, or pending -> rejects as NOT VALID without mutating.
 */
export async function conductorScanBookingInFirestore(
  pnr: string,
  todayIsoDate: string = getLocalIsoDateString()
): Promise<ConductorScanTransactionResult> {
  const normalizedPnr = pnr.trim().toUpperCase();
  const bookingPath = `bookings/${normalizedPnr}`;
  const bookingDocRef = doc(db, 'bookings', normalizedPnr);

  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(bookingDocRef);
      if (!snap.exists()) {
        return { found: false, booking: null, outcome: null };
      }

      const booking = snap.data() as BookingRecord;
      const outcome = evaluateConductorQrScan(booking, todayIsoDate);

      if (!outcome.valid) {
        return { found: true, booking, outcome };
      }

      const nowIso = new Date().toISOString();
      if (outcome.action === 'board') {
        tx.update(bookingDocRef, {
          rideStatus: 'boarded',
          boardedAt: nowIso,
          scanCount: 1,
        });
        return {
          found: true,
          booking: {
            ...booking,
            rideStatus: 'boarded',
            boardedAt: nowIso,
            scanCount: 1,
          },
          outcome,
        };
      }

      tx.update(bookingDocRef, {
        rideStatus: 'completed',
        rideCompletedAt: nowIso,
        scanCount: 2,
      });
      return {
        found: true,
        booking: {
          ...booking,
          rideStatus: 'completed',
          rideCompletedAt: nowIso,
          scanCount: 2,
        },
        outcome,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, bookingPath);
  }
}

/**
 * Updates the passenger's luggage tags/IDs and tracking statuses on their booking.
 */
export async function updateBookingLuggageTags(
  pnr: string,
  luggageTags: LuggageTagItem[]
): Promise<void> {
  const path = `bookings/${pnr}`;
  const sanitized = luggageTags.slice(0, 6).map((item) => ({
    id: String(item.id).slice(0, 40),
    tagCode: String(item.tagCode).trim().toUpperCase().slice(0, 24),
    label: String(item.label || 'Checked Bag').trim().slice(0, 40),
    status: item.status,
    updatedAt: String(item.updatedAt || new Date().toISOString()).slice(0, 40),
  }));
  try {
    await updateDoc(doc(db, 'bookings', pnr), {
      luggageTags: sanitized,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Allows the Owner Portal to mark a confirmed ticket as Boarded (1/2) or Ride Complete (2/2)
 * using the exact same Firestore transition rules as Conductor QR Scanning.
 */
export async function ownerUpdateRideStatusInFirestore(
  pnr: string,
  targetStatus: 'boarded' | 'completed'
): Promise<BookingRecord | null> {
  const normalizedPnr = pnr.trim().toUpperCase();
  const path = `bookings/${normalizedPnr}`;
  const bookingDocRef = doc(db, 'bookings', normalizedPnr);
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(bookingDocRef);
      if (!snap.exists()) return null;
      const booking = snap.data() as BookingRecord;
      if (booking.status !== 'confirmed') return null;
      const nowIso = new Date().toISOString();

      if (targetStatus === 'boarded') {
        if (booking.rideStatus === 'boarded' || booking.rideStatus === 'completed') {
          return booking;
        }
        tx.update(bookingDocRef, {
          rideStatus: 'boarded',
          boardedAt: nowIso,
          scanCount: 1,
        });
        return {
          ...booking,
          rideStatus: 'boarded',
          boardedAt: nowIso,
          scanCount: 1,
        };
      }

      if (booking.rideStatus === 'completed') {
        return booking;
      }
      if (booking.rideStatus !== 'boarded') {
        return null;
      }
      tx.update(bookingDocRef, {
        rideStatus: 'completed',
        rideCompletedAt: nowIso,
        scanCount: 2,
      });
      return {
        ...booking,
        rideStatus: 'completed',
        rideCompletedAt: nowIso,
        scanCount: 2,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ============================================================================
// Onboard Food Orders (Passenger Order -> Owner Delivery Confirmation)
// ============================================================================

export async function createFoodOrderInFirestore(order: FoodOrderRecord): Promise<void> {
  const path = `food_orders/${order.orderId}`;
  try {
    const cleanPayload: Record<string, unknown> = {
      orderId: order.orderId,
      passengerName: order.passengerName.trim().slice(0, 80),
      passengerPhone: order.passengerPhone.replace(/\D/g, '').slice(0, 10),
      seatNumber: order.seatNumber.trim().slice(0, 15),
      busNumber: order.busNumber.trim().slice(0, 40),
      busName: order.busName.trim().slice(0, 100),
      journeyDate: order.journeyDate.slice(0, 10),
      items: order.items.slice(0, 10),
      totalAmount: Math.max(0, Math.round(order.totalAmount)),
      status: 'ordered',
      orderedAt: order.orderedAt.slice(0, 40),
    };
    if (order.pnr && order.pnr.trim()) {
      cleanPayload.pnr = order.pnr.trim().slice(0, 20);
    }
    if (order.passengerEmail && order.passengerEmail.trim()) {
      cleanPayload.passengerEmail = order.passengerEmail.trim().toLowerCase().slice(0, 120);
    }
    if (order.paymentMethod === 'cash' || order.paymentMethod === 'upi') {
      cleanPayload.paymentMethod = order.paymentMethod;
    }
    if (order.paymentStatus === 'paid_upi' || order.paymentStatus === 'cash_on_delivery') {
      cleanPayload.paymentStatus = order.paymentStatus;
    }
    if (order.upiRef && order.upiRef.trim()) {
      cleanPayload.upiRef = order.upiRef.trim().slice(0, 60);
    }
    if (order.notes && order.notes.trim()) {
      cleanPayload.notes = order.notes.trim().slice(0, 160);
    }

    await setDoc(doc(db, 'food_orders', order.orderId), cleanPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeFoodOrdersByPhone(
  phone: string,
  onUpdate: (orders: FoodOrderRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'food_orders';
  const q = query(collection(db, path), where('passengerPhone', '==', phone), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: FoodOrderRecord[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as FoodOrderRecord);
      });
      list.sort((a, b) => (b.orderedAt || '').localeCompare(a.orderedAt || ''));
      onUpdate(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeAllFoodOrders(
  onUpdate: (orders: FoodOrderRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'food_orders';
  const q = query(collection(db, path), limit(300));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: FoodOrderRecord[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as FoodOrderRecord);
      });
      list.sort((a, b) => (b.orderedAt || '').localeCompare(a.orderedAt || ''));
      onUpdate(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function ownerConfirmFoodDelivery(orderId: string): Promise<void> {
  const path = `food_orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'food_orders', orderId), {
      status: 'delivered',
      deliveredAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function ownerDeleteFoodOrder(orderId: string): Promise<void> {
  const path = `food_orders/${orderId}`;
  try {
    await deleteDoc(doc(db, 'food_orders', orderId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
