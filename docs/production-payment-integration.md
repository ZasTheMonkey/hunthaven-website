# Production payment integration gate

Production project: teohfzegpoxzimfsmviy. Release candidate only; no live function deployment.

Read-only schema inspection confirmed bookings has stripe_session_id and stripe_payment_intent but lacks approval_deadline and checkout_request_key. listings lacks owner_id; landowner_profiles has user_id and email. booking_guests, booking_email_outbox and outfitter_bookings were absent from the inspected public schema.

Do not switch the frontend to the new payment flow until schema, authorization, atomic availability reservation, immutable server pricing, Connect account identity, signed webhook, manual capture, expiration, cancellation and refund recovery are verified together.

The legacy checkout accepts browser amount and redirect URLs. The proposed replacement must derive prices from authoritative listing/discount/tax records, authenticate the hunter, bind booking ownership, and fail closed if Connect or tax configuration is unavailable. Do not use the sandbox placeholder tax rate. Do not rely on client-writable booking totals. Verify production Stripe account ID and live-mode objects, never copy test account IDs or secrets.

Release gates: production database backup; reviewed additive migrations and RLS; owner backfill verified; authenticated role tests and parallel booking collision tests; test-mode full payment lifecycle in isolated environment; production configuration review; no real charge during verification without explicit separate authorization; rollback and reconciliation plan.

Existing live checkout remains unchanged.
