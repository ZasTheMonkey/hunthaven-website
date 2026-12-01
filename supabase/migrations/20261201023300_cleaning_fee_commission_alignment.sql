-- Cleaning fees pass through in full, matching the published host terms.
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
  if btrim(coalesce(l.price_per_day,'')) !~ '^[0-9]{1,7}(\.[0-9]{1,2})?$' or btrim(coalesce(nullif(l.cleaning_fee,''),'0')) !~ '^[0-9]{1,7}(\.[0-9]{1,2})?$' or btrim(coalesce(nullif(l.min_stay,''),'1')) !~ '^[0-9]{1,3}( +(day|days|night|nights))?$' then raise exception 'Listing price or minimum stay requires review' using errcode='22023'; end if;
  if p_guests>coalesce(l.max_guests,1) or p_check_out-p_check_in<substring(btrim(coalesce(nullif(l.min_stay,''),'1')) from '^[0-9]+')::integer
    or coalesce(l.pricing_type,'flat') not in ('flat','per_person') then raise exception 'Unsupported listing quote'; end if;
  host=l.owner_id; title=coalesce(nullif(l.description,''),l.county||' private land');
  amount=round((l.price_per_day::numeric*(p_check_out-p_check_in)*case when l.pricing_type='per_person' then p_guests else 1 end+coalesce(nullif(l.cleaning_fee,''),'0')::numeric)*100)::integer;
  start_time=(p_check_in+l.checkin_time) at time zone l.time_zone;
  end_time=(p_check_out+l.checkin_time) at time zone l.time_zone;
  if exists(select 1 from public.bookings b where b.listing_id=p_listing and b.status in
    ('pre_reserved','pending_payment','pending_approval','confirmed') and b.check_in<p_check_out and b.check_out>p_check_in)
  then raise exception 'Dates unavailable' using errcode='23P01'; end if;
 else
  select * into o from public.outfitter_listings where id=p_listing for update;
  if not found or o.status<>'active' or p_check_out-p_check_in<coalesce(o.min_days,1)
    or p_guests>coalesce(o.max_group_size,1) then raise exception 'Experience unavailable'; end if;
  host=o.user_id; title=o.title;
  if coalesce(o.price_label,'') !~* '^(per (day|trip|person|guest|hunter)|/ ?(person|guest|hunter))$'
    then raise exception 'Experience pricing needs review'; end if;
  if o.price_label!~* '^per day$' and p_check_out-p_check_in<>coalesce(o.min_days,1) then raise exception 'Select the complete trip package duration' using errcode='22023'; end if;
  amount=round(o.price*100)::integer * case when o.price_label~* '^per day$' then p_check_out-p_check_in else 1 end * case when o.price_label~* '(person|guest|hunter)' then p_guests else 1 end;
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
 host,p_guest,p_email,left(title,180),p_check_in,p_check_out,start_time,end_time,p_guests,amount,round((amount-case when p_kind='land' then round(coalesce(nullif(l.cleaning_fee,''),'0')::numeric*100)::integer else 0 end)*.20),amount,p_destination,p_livemode,p_consent)
 returning * into r;
 return r;
end $$;
