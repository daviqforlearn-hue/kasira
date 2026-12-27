-- FR-001 lockout acceptance: fifth failure locks for 15 minutes; expiry/success clears state.
-- Uses a unique synthetic email and rolls all rows back.
begin;
do $test$
declare
  v_email text:='fr001-lockout-'||replace(gen_random_uuid()::text,'-','')||'@kasira.test';
  v_result boolean;
  v_count integer;
  v_locked timestamptz;
  i integer;
begin
  if public.login_lockout_check(v_email) then raise exception 'New email must not be locked'; end if;
  for i in 1..4 loop
    v_result:=public.login_record_failure(v_email);
    if v_result then raise exception 'Account locked before the fifth failed attempt'; end if;
  end loop;
  if public.login_lockout_check(v_email) then raise exception 'Account locked before five failures'; end if;

  v_result:=public.login_record_failure(v_email);
  if not v_result or not public.login_lockout_check(v_email) then
    raise exception 'Fifth failed attempt must activate lockout';
  end if;
  select failed_count,locked_until into v_count,v_locked
  from private.login_attempts where email=v_email;
  if v_count<>5 or v_locked is null or v_locked<=now()
     or v_locked>now()+interval '15 minutes 5 seconds' then
    raise exception 'Expected five failures and a 15-minute lock, got %, %',v_count,v_locked;
  end if;

  update private.login_attempts set locked_until=now()-interval '1 second'
  where email=v_email;
  if public.login_lockout_check(v_email) then raise exception 'Expired lockout must clear'; end if;
  select failed_count,locked_until into v_count,v_locked from private.login_attempts where email=v_email;
  if v_count<>0 or v_locked is not null then raise exception 'Expired lockout did not reset counters'; end if;

  perform public.login_record_failure(v_email);
  perform public.login_record_success(v_email);
  if exists(select 1 from private.login_attempts where email=v_email) then
    raise exception 'Successful login must clear lockout history';
  end if;
end;
$test$;
rollback;
