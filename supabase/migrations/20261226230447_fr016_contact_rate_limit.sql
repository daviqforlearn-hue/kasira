create table if not exists public.contact_rate_limits(
 ip_hash text primary key check(ip_hash ~ '^[0-9a-f]{64}$'),
 window_started_at timestamptz not null default now(),
 request_count integer not null default 0 check(request_count>=0),
 blocked_until timestamptz,
 updated_at timestamptz not null default now()
);
alter table public.contact_rate_limits enable row level security;
revoke all on table public.contact_rate_limits from public,anon,authenticated;

create or replace function private.consume_contact_rate_limit_internal(p_ip_hash text)
returns table(allowed boolean,retry_after_seconds integer)
language plpgsql security definer set search_path=''
as $$
declare v_row public.contact_rate_limits%rowtype; v_now timestamptz:=clock_timestamp();
begin
 if p_ip_hash !~ '^[0-9a-f]{64}$' then raise exception 'Identitas rate limit tidak valid'; end if;
 insert into public.contact_rate_limits(ip_hash,window_started_at,request_count)
 values(p_ip_hash,v_now,0) on conflict(ip_hash) do nothing;
 select * into v_row from public.contact_rate_limits where ip_hash=p_ip_hash for update;
 if v_row.blocked_until is not null and v_row.blocked_until>v_now then
  return query select false,greatest(1,ceil(extract(epoch from (v_row.blocked_until-v_now)))::integer); return;
 end if;
 if v_row.window_started_at<=v_now-interval '10 minutes' or (v_row.blocked_until is not null and v_row.blocked_until<=v_now) then
  update public.contact_rate_limits set window_started_at=v_now,request_count=1,blocked_until=null,updated_at=v_now where ip_hash=p_ip_hash;
  return query select true,0; return;
 end if;
 if v_row.request_count>=5 then
  update public.contact_rate_limits set blocked_until=v_now+interval '15 minutes',updated_at=v_now where ip_hash=p_ip_hash;
  return query select false,900; return;
 end if;
 update public.contact_rate_limits set request_count=request_count+1,updated_at=v_now where ip_hash=p_ip_hash;
 return query select true,0;
end; $$;
revoke all on function private.consume_contact_rate_limit_internal(text) from public,anon,authenticated;
grant usage on schema private to anon,authenticated,service_role;
grant execute on function private.consume_contact_rate_limit_internal(text) to anon,authenticated,service_role;
create or replace function public.consume_contact_rate_limit(p_ip_hash text)
returns table(allowed boolean,retry_after_seconds integer)
language sql security invoker set search_path=''
as $$ select * from private.consume_contact_rate_limit_internal(p_ip_hash); $$;
revoke all on function public.consume_contact_rate_limit(text) from public;
grant execute on function public.consume_contact_rate_limit(text) to anon,authenticated,service_role;

do $$
declare v_job record;
begin
 for v_job in select jobid from cron.job where jobname='kasira-contact-rate-limit-cleanup' loop
  perform cron.unschedule(v_job.jobid);
 end loop;
 perform cron.schedule('kasira-contact-rate-limit-cleanup','15 3 * * *',
  $sql$delete from public.contact_rate_limits where updated_at<now()-interval '24 hours'$sql$);
end;
$$;