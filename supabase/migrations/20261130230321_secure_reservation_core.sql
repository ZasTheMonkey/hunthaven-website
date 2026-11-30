-- Additive release schema. Never copies accounts, listings, bookings or credentials.
create schema if not exists leasewild_private;
revoke all on schema leasewild_private from public, anon, authenticated;

alter table public.listings add column if not exists owner_id uuid references auth.users(id);
alter table public.listings add column if not exists checkin_time time not null default '15:00';
alter table public.listings add column if not exists time_zone text not null default 'America/New_York';
-- Only resolve an existing owner when a unique, confirmed account matches exactly.
update public.listings l set owner_id=u.id from auth.users u
where l.owner_id is null and u.email_confirmed_at is not null
and lower(l.email)=lower(u.email)
and (select count(*) from auth.users x where lower(x.email)=lower(l.email))=1;

-- Existing sandbox listings used user_id as their primary key. Preserve it while
-- adding a stable experience ID; production already has an ID.
alter table public.outfitter_listings add column if not exists id uuid;
update public.outfitter_listings set id=user_id where id is null;
alter table public.outfitter_listings alter column id set default gen_random_uuid();
alter table public.outfitter_listings alter column id set not null;
create unique index if not exists lw_outfitter_experience_id on public.outfitter_listings(id);

create table if not exists public.lw_release_config (
 id boolean primary key default true check(id), enabled boolean not null default false,
 connect_enabled boolean not null default false, stripe_account_id text,
 tax_verified boolean not null default false, tax_mode text not null default 'stripe'
 check(tax_mode in ('stripe','test_zero')), land_tax_code text, outfitter_tax_code text,
 sender_email text, email_allowlist text[] not null default '{}'
);
insert into public.lw_release_config(id) values(true) on conflict do nothing;
create table if not exists public.lw_connect_accounts (
 user_id uuid primary key references auth.users(id), account_id text unique not null,
 livemode boolean not null, ready boolean not null default false, updated_at timestamptz not null default now()
);
create table if not exists public.lw_admins(user_id uuid primary key references auth.users(id));
alter table public.lw_admins enable row level security;
revoke all on public.lw_admins from public,anon,authenticated;

create table if not exists public.lw_reservations (
 id uuid primary key default gen_random_uuid(), request_key uuid not null,
 kind text not null check(kind in ('land','outfitter')),
 listing_id uuid references public.listings(id), experience_id uuid references public.outfitter_listings(id),
 host_id uuid not null references auth.users(id), guest_id uuid not null references auth.users(id),
 guest_email text not null, title text not null,
 check_in date not null, check_out date not null check(check_out>check_in),
 starts_at timestamptz not null, ends_at timestamptz not null,
 guests integer not null check(guests between 1 and 30),
 subtotal_cents integer not null check(subtotal_cents>=100),
 commission_cents integer not null check(commission_cents>=0),
 tax_cents integer not null default 0 check(tax_cents>=0),
 total_cents integer not null check(total_cents>=subtotal_cents),
 captured_cents integer not null default 0 check(captured_cents>=0),
 refunded_cents integer not null default 0 check(refunded_cents between 0 and captured_cents),
 currency text not null default 'usd' check(currency='usd'),
 state text not null default 'checkout_pending' check(state in
 ('checkout_pending','authorized','capturing','confirmed','releasing','cancelled','declined','expired','refunding')),
 checkout_expires_at timestamptz not null default now()+interval '45 minutes',
 approval_deadline timestamptz, stripe_session_id text unique, stripe_payment_intent text unique,
 destination_account text not null, livemode boolean not null,
 operation_key uuid, operation_kind text, operation_amount integer,
 consent_version text not null, consent_at timestamptz not null default now(),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(guest_id,request_key),
 check((kind='land' and listing_id is not null and experience_id is null) or
       (kind='outfitter' and listing_id is null and experience_id is not null)),
 check(host_id<>guest_id)
);
create index if not exists lw_reservation_host on public.lw_reservations(host_id,created_at desc);
create index if not exists lw_reservation_guest on public.lw_reservations(guest_id,created_at desc);
create index if not exists lw_reservation_expiry on public.lw_reservations(state,approval_deadline);
alter table public.lw_reservations enable row level security;
revoke all on public.lw_reservations from public,anon,authenticated;
grant select on public.lw_reservations to authenticated;
create policy lw_reservation_participant_read on public.lw_reservations for select to authenticated
 using(guest_id=(select auth.uid()) or host_id=(select auth.uid()));

create table if not exists public.lw_messages (
 id uuid primary key default gen_random_uuid(), reservation_id uuid not null references public.lw_reservations(id),
 sender_id uuid not null references auth.users(id), body text not null check(length(btrim(body)) between 1 and 2000),
 request_key uuid not null, created_at timestamptz not null default now(), unique(sender_id,request_key)
);
create index if not exists lw_messages_reservation on public.lw_messages(reservation_id,created_at);
alter table public.lw_messages enable row level security;
revoke all on public.lw_messages from public,anon,authenticated;
grant select on public.lw_messages to authenticated;
create policy lw_message_participant_read on public.lw_messages for select to authenticated using(exists(
 select 1 from public.lw_reservations r where r.id=reservation_id and (auth.uid()=r.guest_id or auth.uid()=r.host_id)
 and r.state in ('authorized','confirmed') and now()<r.ends_at));

create table if not exists public.lw_payment_events(
 event_id text primary key, reservation_id uuid references public.lw_reservations(id),
 event_type text not null, processed_at timestamptz not null default now()
);
create table if not exists public.lw_email_outbox(
 id uuid primary key default gen_random_uuid(), reservation_id uuid not null references public.lw_reservations(id),
 event_key text unique not null, recipient_id uuid not null references auth.users(id),
 event_type text not null, status text not null default 'pending' check(status in ('pending','sending','sent','failed')),
 attempts integer not null default 0, provider_id text, next_attempt_at timestamptz not null default now(),
 claimed_at timestamptz, last_error text, created_at timestamptz not null default now()
);
create table if not exists public.lw_identity_documents(
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id),
 reservation_id uuid references public.lw_reservations(id), object_path text unique not null,
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 reviewed_by uuid references auth.users(id), reviewed_at timestamptz, created_at timestamptz not null default now()
);
create table if not exists public.lw_reservation_guests(
 id uuid primary key default gen_random_uuid(), reservation_id uuid not null references public.lw_reservations(id),
 email text, is_minor boolean not null, verification_status text not null default 'pending'
 check(verification_status in ('pending','submitted','approved','rejected','exempt_minor')),
 check(is_minor or email is not null)
);
create table if not exists public.lw_audit_log(
 id bigint generated always as identity primary key, actor_id uuid, reservation_id uuid,
 action text not null, details jsonb not null default '{}', created_at timestamptz not null default now()
);
-- Service-only objects deliberately have no browser policies or grants.
revoke all on all tables in schema leasewild_private from public,anon,authenticated;
grant usage on schema leasewild_private to service_role;
grant all on all tables in schema leasewild_private to service_role;
grant usage,select on all sequences in schema leasewild_private to service_role;
alter default privileges in schema leasewild_private revoke all on tables from public,anon,authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('lw-private-identity','lw-private-identity',false,5242880,array['image/jpeg','image/png'])
 on conflict(id) do nothing;

create or replace function public.lw_reserve(p_guest uuid,p_email text,p_kind text,p_listing uuid,
 p_check_in date,p_check_out date,p_guests integer,p_key uuid,p_destination text,p_livemode boolean,p_consent text)
returns public.lw_reservations language plpgsql security invoker set search_path='' as $$
declare r public.lw_reservations; l public.listings; o public.outfitter_listings;
 host uuid; title text; amount integer; start_time timestamptz; end_time timestamptz;
begin
 select * into r from public.lw_reservations where guest_id=p_guest and request_key=p_key;
 if found then
  if (r.kind,r.check_in,r.check_out,r.guests,coalesce(r.listing_id,r.experience_id)) is distinct from
     (p_kind,p_check_in,p_check_out,p_guests,p_listing) then raise exception 'Request key already used' using errcode='23505'; end if;
  return r;
 end if;
 if p_check_in<(now() at time zone 'America/New_York')::date or p_check_out<=p_check_in
 or p_check_out>p_check_in+30 or p_check_in>(now() at time zone 'America/New_York')::date+365
 or p_guests not between 1 and 30 then raise exception 'Invalid dates or guest count' using errcode='22023'; end if;
 if p_consent<>'2026-11-30' then raise exception 'Current terms consent required' using errcode='22023'; end if;
 if p_kind='land' then
  select * into l from public.listings where id=p_listing for update;
  if not found or l.status<>'active' or l.owner_id is null then raise exception 'Listing unavailable'; end if;
  if p_guests>coalesce(l.max_guests,1) or p_check_out-p_check_in<coalesce(l.min_stay,1)
    or coalesce(l.pricing_type,'flat')<>'flat' then raise exception 'Unsupported listing quote'; end if;
  host=l.owner_id; title=coalesce(nullif(l.description,''),l.county||' private land');
  amount=round((l.price_per_day*(p_check_out-p_check_in)+coalesce(l.cleaning_fee,0))*100)::integer;
  start_time=(p_check_in+l.checkin_time) at time zone l.time_zone;
  end_time=(p_check_out+l.checkin_time) at time zone l.time_zone;
  if exists(select 1 from public.bookings b where b.listing_id=p_listing and b.status in
    ('pre_reserved','pending_payment','pending_approval','confirmed') and b.check_in<p_check_out and b.check_out>p_check_in)
  then raise exception 'Dates unavailable' using errcode='23P01'; end if;
 else
  select * into o from public.outfitter_listings where id=p_listing for update;
  if not found or o.status<>'active' or p_check_out<>p_check_in+1 or coalesce(o.min_days,1)>1
    or p_guests>coalesce(o.max_group_size,1) then raise exception 'Experience unavailable'; end if;
  host=o.user_id; title=o.title;
  if coalesce(o.price_label,'') !~* '^(per (day|trip|person|guest|hunter)|/ ?(person|guest|hunter))$'
    then raise exception 'Experience pricing needs review'; end if;
  amount=round(o.price*100)::integer * case when o.price_label~* '(person|guest|hunter)' then p_guests else 1 end;
  start_time=p_check_in::timestamp at time zone 'America/New_York';
  end_time=p_check_out::timestamp at time zone 'America/New_York';
 end if;
 if host=p_guest or amount is null or amount<100 or amount>100000000 then raise exception 'Invalid reservation quote'; end if;
 if exists(select 1 from public.lw_reservations b where coalesce(b.listing_id,b.experience_id)=p_listing
   and b.state in ('checkout_pending','authorized','capturing','confirmed','releasing','refunding')
   and b.check_in<p_check_out and b.check_out>p_check_in) then raise exception 'Dates unavailable' using errcode='23P01'; end if;
 insert into public.lw_reservations(request_key,kind,listing_id,experience_id,host_id,guest_id,guest_email,title,
 check_in,check_out,starts_at,ends_at,guests,subtotal_cents,commission_cents,total_cents,destination_account,livemode,consent_version)
 values(p_key,p_kind,case when p_kind='land' then p_listing end,case when p_kind='outfitter' then p_listing end,
 host,p_guest,p_email,left(title,180),p_check_in,p_check_out,start_time,end_time,p_guests,amount,round(amount*.20),amount,p_destination,p_livemode,p_consent)
 returning * into r;
 return r;
end $$;
revoke all on function public.lw_reserve(uuid,text,text,uuid,date,date,integer,uuid,text,boolean,text) from public,anon,authenticated;
grant execute on function public.lw_reserve(uuid,text,text,uuid,date,date,integer,uuid,text,boolean,text) to service_role;

-- Expose a narrow service-only configuration API rather than the private schema.
create or replace function public.lw_service_config() returns jsonb language sql security definer set search_path='' as
 $$select to_jsonb(c) from public.lw_release_config c where id$$;
revoke all on function public.lw_service_config() from public,anon,authenticated;
grant execute on function public.lw_service_config() to service_role;

create or replace function public.lw_service_account(p_user uuid,p_account text default null,p_live boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if p_account is not null then
  insert into public.lw_connect_accounts(user_id,account_id,livemode) values(p_user,p_account,p_live)
  on conflict(user_id) do update set account_id=excluded.account_id,livemode=excluded.livemode,updated_at=now();
 end if;
 select to_jsonb(a) into result from public.lw_connect_accounts a where user_id=p_user;
 return result;
end $$;
revoke all on function public.lw_service_account(uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.lw_service_account(uuid,text,boolean) to service_role;

create or replace function public.lw_queue_email(p_reservation uuid,p_recipient uuid,p_event text,p_key text)
returns void language sql security definer set search_path='' as $$
 insert into public.lw_email_outbox(reservation_id,recipient_id,event_type,event_key)
 values(p_reservation,p_recipient,p_event,p_key) on conflict(event_key) do nothing $$;
revoke all on function public.lw_queue_email(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.lw_queue_email(uuid,uuid,text,text) to service_role;

create or replace function public.lw_process_payment_event(p_event text,p_type text,p_reservation uuid,p_intent text,
 p_session text,p_amount integer,p_tax integer,p_live boolean,p_destination text,p_authorized_at timestamptz)
returns text language plpgsql security invoker set search_path='' as $$
declare r public.lw_reservations;
begin
 select * into r from public.lw_reservations where id=p_reservation for update;
 if not found then raise exception 'Reservation missing'; end if;
 if r.livemode is distinct from p_live or r.stripe_session_id is distinct from p_session or
   r.destination_account is distinct from p_destination or p_tax<0 or p_amount<>r.subtotal_cents+p_tax
   then raise exception 'Payment reconciliation mismatch'; end if;
 if exists(select 1 from public.lw_payment_events where event_id=p_event) then return 'duplicate'; end if;
 if p_type='authorized' and r.state='checkout_pending' then
  update public.lw_reservations set state='authorized',stripe_payment_intent=p_intent,tax_cents=p_tax,total_cents=p_amount,
   approval_deadline=least(now(),p_authorized_at)+interval '24 hours',updated_at=now() where id=r.id;
  perform public.lw_queue_email(r.id,r.host_id,'approval_requested','authorized:'||r.id);
 end if;
 insert into public.lw_payment_events(event_id,reservation_id,event_type) values(p_event,r.id,p_type);
 return 'processed';
end $$;
revoke all on function public.lw_process_payment_event(text,text,uuid,text,text,integer,integer,boolean,text,timestamptz) from public,anon,authenticated;
grant execute on function public.lw_process_payment_event(text,text,uuid,text,text,integer,integer,boolean,text,timestamptz) to service_role;

alter table public.lw_release_config enable row level security;
revoke all on public.lw_release_config from public,anon,authenticated;
grant all on public.lw_release_config to service_role;
alter table public.lw_connect_accounts enable row level security;
revoke all on public.lw_connect_accounts from public,anon,authenticated;
grant all on public.lw_connect_accounts to service_role;
alter table public.lw_payment_events enable row level security;
revoke all on public.lw_payment_events from public,anon,authenticated;
grant all on public.lw_payment_events to service_role;
alter table public.lw_email_outbox enable row level security;
revoke all on public.lw_email_outbox from public,anon,authenticated;
grant all on public.lw_email_outbox to service_role;
alter table public.lw_identity_documents enable row level security;
revoke all on public.lw_identity_documents from public,anon,authenticated;
grant all on public.lw_identity_documents to service_role;
alter table public.lw_reservation_guests enable row level security;
revoke all on public.lw_reservation_guests from public,anon,authenticated;
grant all on public.lw_reservation_guests to service_role;
alter table public.lw_audit_log enable row level security;
revoke all on public.lw_audit_log from public,anon,authenticated;
grant all on public.lw_audit_log to service_role;
grant all on public.lw_reservations,public.lw_messages,public.lw_admins to service_role;
grant usage,select on sequence public.lw_audit_log_id_seq to service_role;

create table public.lw_refund_recovery(
 refund_id text primary key,reservation_id uuid not null references public.lw_reservations(id),
 transfer_id text not null,amount_cents integer not null check(amount_cents>0),
 recovered boolean not null default false,created_at timestamptz not null default now()
);
alter table public.lw_refund_recovery enable row level security;
revoke all on public.lw_refund_recovery from public,anon,authenticated;
grant all on public.lw_refund_recovery to service_role;
create table public.lw_request_limits(user_id uuid not null,action text not null,window_start timestamptz not null,
 hits integer not null,primary key(user_id,action));
alter table public.lw_request_limits enable row level security;
revoke all on public.lw_request_limits from public,anon,authenticated;
grant all on public.lw_request_limits to service_role;
create or replace function public.lw_check_limit(p_user uuid,p_action text,p_max integer)
returns boolean language plpgsql security invoker set search_path='' as $$
declare result boolean;
begin
 insert into public.lw_request_limits(user_id,action,window_start,hits) values(p_user,p_action,now(),1)
 on conflict(user_id,action) do update set
 hits=case when lw_request_limits.window_start<now()-interval '10 minutes' then 1 else lw_request_limits.hits+1 end,
 window_start=case when lw_request_limits.window_start<now()-interval '10 minutes' then now() else lw_request_limits.window_start end
 returning hits<=p_max into result;return result;
end $$;
revoke all on function public.lw_check_limit(uuid,text,integer) from public,anon,authenticated;
grant execute on function public.lw_check_limit(uuid,text,integer) to service_role;
