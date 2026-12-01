-- These deliberately public projections contain no owner contact, payout,
-- precise address or property-boundary data. Definer views are intentional:
-- they expose only approved rows while the base tables remain owner-private.
create or replace view public.lw_public_listings with (security_barrier=true) as
 select id,created_at,status,state,county,acreage,pricing_type,price_per_day,max_guests,cleaning_fee,min_stay,activities,description,photo_urls,allow_out_of_state,video_url,num_beds,deer_activity,hogs_active,trail_cam_date
 from public.listings where status='active';
create or replace view public.lw_public_experiences with (security_barrier=true) as
 select id,created_at,status,title,bio,price,price_label,counties,photos,max_group_size,min_days,species
 from public.outfitter_listings where status='active';
revoke all on public.lw_public_listings,public.lw_public_experiences from public;
grant select on public.lw_public_listings,public.lw_public_experiences to anon,authenticated;
revoke select,insert,update,delete on public.listings,public.outfitter_listings from anon;
grant select,insert,update on public.listings,public.outfitter_listings to authenticated;
create policy lw_land_owner_private_select on public.listings as restrictive for select to authenticated using(owner_id=(select auth.uid()));
create policy lw_outfitter_owner_private_select on public.outfitter_listings as restrictive for select to authenticated using(user_id=(select auth.uid()));
create policy lw_land_owner_select on public.listings for select to authenticated using(owner_id=(select auth.uid()));
create policy lw_outfitter_owner_select on public.outfitter_listings for select to authenticated using(user_id=(select auth.uid()));
create policy lw_land_owner_insert on public.listings for insert to authenticated with check(owner_id=(select auth.uid()) and status='pending');
create policy lw_land_owner_update on public.listings for update to authenticated using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));
create policy lw_outfitter_owner_insert on public.outfitter_listings for insert to authenticated with check(user_id=(select auth.uid()) and status='pending');
create policy lw_outfitter_owner_update on public.outfitter_listings for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create or replace function public.lw_guard_listing_owner() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare owner uuid;
begin
 if auth.role()='service_role' or auth.uid() is null and current_user='postgres' and session_user='postgres' then return new; end if;
 owner:=case when tg_table_name='listings' then (to_jsonb(new)->>'owner_id')::uuid else (to_jsonb(new)->>'user_id')::uuid end;
 if auth.uid() is null or owner is distinct from auth.uid() then raise exception 'Owner permission required' using errcode='42501'; end if;
 if not exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null) then raise exception 'Verified email required' using errcode='42501'; end if;
 if tg_op='UPDATE' then
  if (to_jsonb(new)->'owner_id') is distinct from (to_jsonb(old)->'owner_id') or (to_jsonb(new)->'user_id') is distinct from (to_jsonb(old)->'user_id')
   or (to_jsonb(new)->'stripe_account_id') is distinct from (to_jsonb(old)->'stripe_account_id') then raise exception 'Protected owner field' using errcode='42501'; end if;
 end if;
 if new.status<>'inactive' then new.status:='pending'; end if;
 return new;
end $$;
revoke all on function public.lw_guard_listing_owner() from public,anon,authenticated;
create trigger lw_guard_land_owner before insert or update on public.listings for each row execute function public.lw_guard_listing_owner();
create trigger lw_guard_outfitter_owner before insert or update on public.outfitter_listings for each row execute function public.lw_guard_listing_owner();
