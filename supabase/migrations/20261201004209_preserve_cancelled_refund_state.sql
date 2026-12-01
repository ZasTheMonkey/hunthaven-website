-- Preserve cancellation when a host later grants a discretionary refund.
alter table public.lw_reservations add column if not exists operation_previous_state text
 check(operation_previous_state is null or operation_previous_state in ('checkout_pending','authorized','confirmed','cancelled'));
