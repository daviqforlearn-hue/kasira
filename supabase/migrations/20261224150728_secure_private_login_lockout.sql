create table private.login_attempts (
  email text primary key,
  failed_count integer not null default 0 check (failed_count >= 0),
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
revoke all on table private.login_attempts from public, anon, authenticated, service_role;

create or replace function public.login_lockout_check(p_email text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email,'')));
  v_locked_until timestamptz;
begin
  if v_email = '' or length(v_email) > 320 then raise exception 'Email tidak valid'; end if;
  select locked_until into v_locked_until
  from private.login_attempts where email=v_email for update;
  if not found then return false; end if;
  if v_locked_until is not null and v_locked_until > now() then return true; end if;
  if v_locked_until is not null and v_locked_until <= now() then
    update private.login_attempts set failed_count=0,locked_until=null,updated_at=now() where email=v_email;
  end if;
  return false;
end;
$$;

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
  select failed_count,locked_until into v_count,v_locked_until
  from private.login_attempts where email=v_email for update;

  if not found then
    insert into private.login_attempts(email,failed_count) values(v_email,1);
    return false;
  end if;
  if v_locked_until is not null and v_locked_until > now() then return true; end if;
  if v_locked_until is not null and v_locked_until <= now() then v_count:=1;
  else v_count:=v_count+1; end if;

  update private.login_attempts
  set failed_count=v_count,
      locked_until=case when v_count>=5 then now()+interval '15 minutes' else null end,
      updated_at=now()
  where email=v_email;
  return v_count>=5;
end;
$$;

create or replace function public.login_record_success(p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email,'')));
begin
  if v_email = '' or length(v_email)>320 then raise exception 'Email tidak valid'; end if;
  delete from private.login_attempts where email=v_email;
end;
$$;

revoke all on function public.login_lockout_check(text) from public, anon, authenticated;
revoke all on function public.login_record_failure(text) from public, anon, authenticated;
revoke all on function public.login_record_success(text) from public, anon, authenticated;
grant execute on function public.login_lockout_check(text) to service_role;
grant execute on function public.login_record_failure(text) to service_role;
grant execute on function public.login_record_success(text) to service_role;
