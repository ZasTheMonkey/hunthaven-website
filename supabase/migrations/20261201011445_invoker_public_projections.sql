-- Public read models contain only explicitly approved, non-private columns.
create table public.lw_public_listing_data as
 select id,created_at,status,state,county,acreage,pricing_type,price_per_day,max_guests,cleaning_fee,min_stay,activities,description,photo_urls,allow_out_of_state,video_url,num_beds,deer_activity,hogs_active,trail_cam_date
 from public.listings where false;
alter table public.lw_public_listing_data add primary key(id);
create table public.lw_public_experience_data as
 select id,created_at,status,title,bio,price,price_label,counties,photos,max_group_size,min_days,species
 from public.outfitter_listings where false;
alter table public.lw_public_experience_data add primary key(id);
alter table public.lw_public_listing_data enable row level security;
alter table public.lw_public_experience_data enable row level security;
revoke all on public.lw_public_listing_data,public.lw_public_experience_data from public,anon,authenticated;
grant select on public.lw_public_listing_data,public.lw_public_experience_data to anon,authenticated;
grant all on public.lw_public_listing_data,public.lw_public_experience_data to service_role;
create policy lw_public_land_read on public.lw_public_listing_data for select to anon,authenticated using(status='active');
create policy lw_public_experience_read on public.lw_public_experience_data for select to anon,authenticated using(status='active');

create or replace function public.lw_sync_public_listing() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if tg_op='DELETE' then
  delete from public.lw_public_listing_data where id=old.id;
  return old;
 end if;
 delete from public.lw_public_listing_data where id=new.id;
 if new.status='active' then
  insert into public.lw_public_listing_data
  select id,created_at,status,state,county,acreage,pricing_type,price_per_day,max_guests,cleaning_fee,min_stay,activities,description,photo_urls,allow_out_of_state,video_url,num_beds,deer_activity,hogs_active,trail_cam_date
  from public.listings where id=new.id;
 end if;
 return new;
end $$;
create or replace function public.lw_sync_public_experience() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if tg_op='DELETE' then
  delete from public.lw_public_experience_data where id=old.id;
  return old;
 end if;
 delete from public.lw_public_experience_data where id=new.id;
 if new.status='active' then
  insert into public.lw_public_experience_data
  select id,created_at,status,title,bio,price,price_label,counties,photos,max_group_size,min_days,species
  from public.outfitter_listings where id=new.id;
 end if;
 return new;
end $$;
revoke all on function public.lw_sync_public_listing(),public.lw_sync_public_experience() from public,anon,authenticated;
create trigger lw_sync_public_land after insert or update or delete on public.listings for each row execute function public.lw_sync_public_listing();
create trigger lw_sync_public_experience after insert or update or delete on public.outfitter_listings for each row execute function public.lw_sync_public_experience();
insert into public.lw_public_listing_data
 select id,created_at,status,state,county,acreage,pricing_type,price_per_day,max_guests,cleaning_fee,min_stay,activities,description,photo_urls,allow_out_of_state,video_url,num_beds,deer_activity,hogs_active,trail_cam_date
 from public.listings where status='active';
insert into public.lw_public_experience_data
 select id,created_at,status,title,bio,price,price_label,counties,photos,max_group_size,min_days,species
 from public.outfitter_listings where status='active';
create or replace view public.lw_public_listings with(security_invoker=true,security_barrier=true) as select * from public.lw_public_listing_data;
create or replace view public.lw_public_experiences with(security_invoker=true,security_barrier=true) as select * from public.lw_public_experience_data;

-- Event-trigger helpers must not be exposed as browser RPCs.
do $$ begin
 if to_regprocedure('public.rls_auto_enable()') is not null then
  execute 'revoke execute on function public.rls_auto_enable() from public,anon,authenticated';
 end if;
end $$;
