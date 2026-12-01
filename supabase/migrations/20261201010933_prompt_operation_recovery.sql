-- Keep the initiating participant when a release requires background recovery.
alter table public.lw_reservations add column if not exists operation_actor uuid references auth.users(id);
