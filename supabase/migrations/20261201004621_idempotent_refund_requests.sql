create table public.lw_refund_requests(
 reservation_id uuid not null references public.lw_reservations(id),
 request_key uuid not null, actor_id uuid not null references auth.users(id),
 amount_cents integer not null check(amount_cents>0), partial_amount_cents integer,
 before_refunded_cents integer not null, result_state text not null,
 completed boolean not null default false, stripe_refund_id text unique,
 result jsonb, created_at timestamptz not null default now(),
 primary key(reservation_id,request_key)
);
alter table public.lw_refund_requests enable row level security;
revoke all on public.lw_refund_requests from public,anon,authenticated;
grant all on public.lw_refund_requests to service_role;

create or replace function public.lw_claim_refund(p_reservation uuid,p_actor uuid,p_key uuid,p_amount integer,p_partial integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare r public.lw_reservations; q public.lw_refund_requests;
begin
 select * into r from public.lw_reservations where id=p_reservation for update;
 if r.id is null or p_actor not in (r.host_id,r.guest_id) then raise exception 'Participant required' using errcode='42501'; end if;
 select * into q from public.lw_refund_requests where reservation_id=r.id and request_key=p_key;
 if found then
  if (q.actor_id,q.partial_amount_cents) is distinct from (p_actor,p_partial) then raise exception 'Refund request key already used' using errcode='22023'; end if;
  return jsonb_build_object('completed',q.completed,'result',q.result,'reservation',to_jsonb(r),'amount_cents',q.amount_cents);
 end if;
 if r.operation_key is not null or r.state not in ('confirmed','cancelled') then raise exception 'Reservation operation pending' using errcode='23505'; end if;
 if p_amount is null or p_amount<=0 or p_amount>r.captured_cents-r.refunded_cents then raise exception 'Invalid refund amount' using errcode='22023'; end if;
 if p_actor<>r.host_id and (p_partial is not null or r.state='cancelled' or r.starts_at<now()+interval '72 hours') then raise exception 'Host refund approval required' using errcode='42501'; end if;
 insert into public.lw_refund_requests(reservation_id,request_key,actor_id,amount_cents,partial_amount_cents,before_refunded_cents,result_state)
 values(r.id,p_key,p_actor,p_amount,p_partial,r.refunded_cents,
 case when r.state='cancelled' or p_partial is null or r.refunded_cents+p_amount=r.captured_cents then 'cancelled' else 'confirmed' end);
 update public.lw_reservations set state='refunding',operation_key=p_key,operation_kind='refund',operation_amount=p_amount,operation_previous_state=r.state where id=r.id returning * into r;
 return jsonb_build_object('completed',false,'reservation',to_jsonb(r),'amount_cents',p_amount);
end $$;

create or replace function public.lw_complete_refund(p_reservation uuid,p_key uuid,p_refund text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare r public.lw_reservations; q public.lw_refund_requests; response jsonb;
begin
 select * into r from public.lw_reservations where id=p_reservation for update;
 select * into q from public.lw_refund_requests where reservation_id=p_reservation and request_key=p_key;
 if q.completed then return q.result; end if;
 if q.request_key is null or r.operation_key is distinct from p_key or r.state<>'refunding' then raise exception 'Refund claim mismatch' using errcode='23505'; end if;
 response:=jsonb_build_object('state',q.result_state,'refunded_cents',q.before_refunded_cents+q.amount_cents);
 update public.lw_reservations set state=q.result_state,refunded_cents=q.before_refunded_cents+q.amount_cents,
 operation_key=null,operation_kind=null,operation_amount=null,operation_previous_state=null,updated_at=now() where id=r.id;
 update public.lw_refund_requests set completed=true,stripe_refund_id=p_refund,result=response where reservation_id=r.id and request_key=p_key;
 perform public.lw_queue_email(r.id,r.guest_id,'refund','refund:'||p_refund);
 return response;
end $$;
revoke all on function public.lw_claim_refund(uuid,uuid,uuid,integer,integer),public.lw_complete_refund(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.lw_claim_refund(uuid,uuid,uuid,integer,integer),public.lw_complete_refund(uuid,uuid,text) to service_role;
