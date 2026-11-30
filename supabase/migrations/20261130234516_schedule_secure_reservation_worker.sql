-- Worker URL and bearer token are provisioned separately in Vault for each
-- environment. Missing secrets and disabled releases fail closed.
create or replace function public.lw_run_reservation_worker() returns void
language plpgsql security definer set search_path=pg_catalog,public as $$
declare endpoint text; bearer text;
begin
 if not exists(select 1 from public.lw_release_config where id and enabled) then return; end if;
 select decrypted_secret into endpoint from vault.decrypted_secrets where name='lw_worker_url';
 select decrypted_secret into bearer from vault.decrypted_secrets where name='lw_worker_token';
 if endpoint is null or bearer is null then return; end if;
 if endpoint not in ('https://kbkdfpmlyggfijkyjxoi.supabase.co/functions/v1/leasewild-api?worker=1',
 'https://teohfzegpoxzimfsmviy.supabase.co/functions/v1/leasewild-api?worker=1') then
  raise exception 'Unrecognized reservation worker endpoint';
 end if;
 perform net.http_post(url:=endpoint,headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||bearer),body:='{}'::jsonb,timeout_milliseconds:=60000);
end $$;
revoke all on function public.lw_run_reservation_worker() from public,anon,authenticated;
grant execute on function public.lw_run_reservation_worker() to service_role;
select cron.schedule('leasewild-secure-reservation-worker','* * * * *','select public.lw_run_reservation_worker()');
