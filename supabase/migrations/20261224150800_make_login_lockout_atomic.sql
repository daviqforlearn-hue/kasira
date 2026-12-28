create or replace function public.login_record_failure(p_email text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email,'')));
  v_count integer;
  v_locked_until timestamptz;
begin
  if v_email = '' or length(v_email) > 320 then raise exception 'Email tidak valid'; end if;

  insert into private.login_attempts(email,failed_count,locked_until,updated_at)
  values(v_email,1,null,now())
  on conflict(email) do update
  set failed_count = case
        when private.login_attempts.locked_until is not null
         and private.login_attempts.locked_until <= now() then 1
        when private.login_attempts.locked_until is not null
         and private.login_attempts.locked_until > now() then private.login_attempts.failed_count
        else private.login_attempts.failed_count + 1
      end,
      locked_until = case
        when private.login_attempts.locked_until is not null
         and private.login_attempts.locked_until > now() then private.login_attempts.locked_until
        when private.login_attempts.locked_until is not null
         and private.login_attempts.locked_until <= now() then null
        when private.login_attempts.failed_count + 1 >= 5 then now() + interval '15 minutes'
        else null
      end,
      updated_at=now()
  returning failed_count,locked_until into v_count,v_locked_until;

  return v_locked_until is not null and v_locked_until > now();
end;
$$;
revoke all on function public.login_record_failure(text) from public, anon, authenticated;
grant execute on function public.login_record_failure(text) to service_role;
