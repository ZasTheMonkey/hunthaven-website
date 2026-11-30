alter table public.lw_reservation_guests add column if not exists document_id uuid references public.lw_identity_documents(id);
alter table public.lw_reservation_guests add column if not exists guardian_acknowledged_at timestamptz;
create unique index if not exists lw_unique_adult_guest on public.lw_reservation_guests(reservation_id,lower(email)) where not is_minor;
create or replace function public.lw_add_guest(p_booker uuid,p_reservation uuid,p_email text,p_minor boolean,p_guardian boolean)
returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare r public.lw_reservations; result uuid;
begin
 select * into r from public.lw_reservations where id=p_reservation for update;
 if r.id is null or r.guest_id<>p_booker or r.state not in ('authorized','confirmed') or r.ends_at<=now() then raise exception 'Guest roster unavailable' using errcode='22023'; end if;
 if (select count(*) from public.lw_reservation_guests where reservation_id=r.id)>=r.guests-1 then raise exception 'Guest capacity reached' using errcode='22023'; end if;
 if p_minor and not p_guardian then raise exception 'Guardian acknowledgement required' using errcode='22023'; end if;
 if not p_minor and (p_email is null or lower(p_email)=lower(r.guest_email) or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$') then raise exception 'Invalid adult guest email' using errcode='22023'; end if;
 insert into public.lw_reservation_guests(reservation_id,email,is_minor,verification_status,guardian_acknowledged_at)
 values(r.id,case when p_minor then null else lower(p_email) end,p_minor,case when p_minor then 'exempt_minor' else 'pending' end,case when p_minor then now() else null end) returning id into result;
 return result;
end $$;
revoke all on function public.lw_add_guest(uuid,uuid,text,boolean,boolean) from public,anon,authenticated;
grant execute on function public.lw_add_guest(uuid,uuid,text,boolean,boolean) to service_role;
