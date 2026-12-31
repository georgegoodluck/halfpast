-- The rule the whole product rests on: one person cannot have two overlapping appointments.
-- Postgres enforces it, so it holds however many servers take bookings at the same moment.
-- '[)' leaves the end out, so 10:00-10:30 and 10:30-11:00 can sit side by side.
ALTER TABLE "bookings" ADD CONSTRAINT "no_double_booking"
  EXCLUDE USING gist (
    "staff_id" WITH =,
    tstzrange("starts_at", "blocked_until", '[)') WITH &&
  ) WHERE ("status" <> 'cancelled');
