-- Global store admins, as well as owners, can provision branches on the Multi-cabang plan.
-- Branch-admin staff remain limited to assigned branches and cannot provision new branches.
create or replace function private.create_store_branch_internal(p_code text,p_name text,p_address text default '')
returns uuid
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_store uuid;
  v_plan text;
  v_trial_status text;
  v_trial_ends_at timestamptz;
  v_count integer;
  v_id uuid;
begin
  select s.id,s.plan,s.trial_status,s.trial_ends_at
    into v_store,v_plan,v_trial_status,v_trial_ends_at
  from public.stores s
  where s.id in (select private.manager_store_ids())
  for update;

  if v_store is null then
    raise exception 'Hanya pemilik atau admin toko yang dapat menambah cabang' using errcode='42501';
  end if;

  if v_plan<>'multi' or (v_trial_status='active' and v_trial_ends_at<=now()) then
    raise exception 'Paket Multi-Cabang aktif diperlukan';
  end if;

  select count(*) into v_count
  from public.store_branches
  where store_id=v_store and active;

  if v_count>=5 then
    raise exception 'Maksimal 5 cabang untuk paket Multi';
  end if;

  if p_code is null or p_code !~ '^[A-Za-z0-9_-]{2,20}$'
     or p_name is null or char_length(btrim(p_name)) not between 1 and 100 then
    raise exception 'Kode atau nama cabang tidak valid';
  end if;

  insert into public.store_branches(store_id,code,name,address,is_primary)
  values(v_store,upper(p_code),btrim(p_name),left(coalesce(p_address,''),250),false)
  returning id into v_id;

  return v_id;
end;
$function$;
