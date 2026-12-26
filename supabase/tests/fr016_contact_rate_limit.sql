begin;
do $test$
declare
 v_hash text:=repeat('a',64); v_allowed boolean; v_retry integer; i integer; v_count integer;
begin
 for i in 1..5 loop
  select allowed,retry_after_seconds into v_allowed,v_retry from public.consume_contact_rate_limit(v_hash);
  if not v_allowed then raise exception 'Valid request % was rate limited unexpectedly',i; end if;
 end loop;
 select allowed,retry_after_seconds into v_allowed,v_retry from public.consume_contact_rate_limit(v_hash);
 if v_allowed or v_retry<1 then raise exception 'Sixth request was not rate limited'; end if;
 if not exists(select 1 from public.contact_rate_limits where ip_hash=v_hash and request_count=5 and blocked_until>now()) then
  raise exception 'Rate limit state was not persisted atomically';
 end if;
 update public.contact_rate_limits set window_started_at=now()-interval '11 minutes',blocked_until=null where ip_hash=v_hash;
 select allowed,retry_after_seconds into v_allowed,v_retry from public.consume_contact_rate_limit(v_hash);
 if not v_allowed then raise exception 'Expired rate limit window did not reset'; end if;
 select request_count into v_count from public.contact_rate_limits where ip_hash=v_hash;
 if v_count<>1 then raise exception 'Rate limit window did not reset to one request'; end if;
 if not has_function_privilege('anon','public.consume_contact_rate_limit(text)','execute')
   or has_table_privilege('anon','public.contact_rate_limits','select')
   or has_table_privilege('authenticated','public.contact_rate_limits','select')
   or has_table_privilege('anon','public.contact_rate_limits','insert') then
  raise exception 'Contact rate limit permissions are not isolated';
 end if;
 if not (select relrowsecurity from pg_class where oid='public.contact_rate_limits'::regclass) then
  raise exception 'Contact rate limit storage must enforce RLS';
 end if;
 if (select count(*) from cron.job where jobname='kasira-contact-rate-limit-cleanup')<>1 then
  raise exception 'Rate limit cleanup cron job missing or duplicated';
 end if;
end;
$test$;
rollback;
-- Contact storage remains service-role only; client roles are explicitly denied.
do $$
begin
 if not (select relrowsecurity from pg_class where oid='public.contact_messages'::regclass)
   or not (select relrowsecurity from pg_class where oid='public.contact_rate_limits'::regclass) then
  raise exception 'Contact tables must enforce RLS';
 end if;
 if has_table_privilege('anon','public.contact_messages','select')
   or has_table_privilege('authenticated','public.contact_messages','select')
   or has_table_privilege('anon','public.contact_messages','insert')
   or has_table_privilege('authenticated','public.contact_messages','insert')
   or has_table_privilege('anon','public.contact_rate_limits','select')
   or has_table_privilege('authenticated','public.contact_rate_limits','select')
   or has_table_privilege('anon','public.contact_rate_limits','insert')
   or has_table_privilege('authenticated','public.contact_rate_limits','insert') then
  raise exception 'Contact storage must not grant direct client access';
 end if;
 if not exists(select 1 from pg_policies where schemaname='public' and tablename='contact_messages' and policyname='contact_messages_deny_clients' and cmd='ALL')
   or not exists(select 1 from pg_policies where schemaname='public' and tablename='contact_rate_limits' and policyname='contact_rate_limits_deny_clients' and cmd='ALL') then
  raise exception 'Explicit deny policies for contact tables are missing';
 end if;
end;
$$;
