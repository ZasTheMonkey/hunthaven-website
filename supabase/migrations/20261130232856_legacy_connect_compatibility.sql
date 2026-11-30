-- Explicit server-owned compatibility flag. New accounts always use Accounts v2.
alter table public.lw_connect_accounts add column if not exists legacy boolean not null default false;
alter table public.lw_reservations add column if not exists destination_legacy boolean not null default false;
