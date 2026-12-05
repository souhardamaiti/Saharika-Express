# Security Specification — Sagarika Express Firestore Rules

## 1. Data Invariants
1. **Default Deny**: Any unmatched path is denied (`allow read, write: if false;`).
2. **Valid Document IDs**: All document IDs (`pnr`, `tripKey`) are strictly validated against `^[a-zA-Z0-9_\-]+$` and bounded to `<= 128` characters.
3. **Booking Creation Integrity**: Every newly created booking MUST start in `status == 'pending_confirmation'`, contain 1 to 6 seats, valid Indian 10-digit `contactPhone`, valid `journeyDate` (`YYYY-MM-DD`), valid `paymentMethod` (`upi | card | netbanking | cash`), and NO unallowed shadow fields.
4. **Immutable Core Fields**: Once created, `pnr`, `transactionId`, `bookedAt`, `busId`, `journeyDate`, `seats`, `contactPhone`, and `fare` cannot be mutated.
5. **State Machine Integrity**:
   - Passenger cancel request can ONLY transition `pending_confirmation` or `confirmed` -> `cancel_requested` (touching only `status` and `cancelRequestedAt`).
   - Owner confirmation transitions `pending_confirmation` -> `confirmed` (touching only `status` and `confirmedAt`).
   - Owner cancellation transitions any non-cancelled booking -> `cancelled` (touching only `status`, `cancelledAt`, `refundAmount`, `refundStatus`).
   - Terminal State Lock: Once `status == 'cancelled'`, no further status updates are permitted.
6. **Public Seat Map Isolation (Split Collection)**: `trip_seats/{tripKey}` holds ONLY `busId`, `journeyDate`, `occupiedSeats` (bounded array <= 60 strings), and `updatedAt` — zero passenger PII.

## 2. Adversarial Payloads Blocked ("Dirty Dozen")
1. Creating a booking with `status: 'confirmed'` directly (skipping owner approval) -> DENIED.
2. Creating a booking with shadow field `isAdmin: true` -> DENIED.
3. Creating a booking with 7+ seats (`seats.size() > 6`) -> DENIED.
4. Creating a booking with invalid phone (`"12345"`) -> DENIED.
5. Creating a booking with oversized `busName` (> 100 chars) -> DENIED.
6. Creating a booking with invalid `paymentMethod: "crypto"` -> DENIED.
7. Mutating `fare.totalPayable` or `contactPhone` during an update -> DENIED.
8. Updating a booking whose status is already `'cancelled'` (terminal state) -> DENIED.
9. Injecting a 500-char document ID into `/bookings/{pnr}` -> DENIED.
10. Writing PII fields (`contactPhone`, `email`) into `/trip_seats/{tripKey}` -> DENIED.
11. Writing > 60 items into `trip_seats.occupiedSeats` -> DENIED.
12. Accessing an undeclared collection `/secrets/keys` -> DENIED.
