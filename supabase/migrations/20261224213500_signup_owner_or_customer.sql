create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Staff accounts are provisioned only through the owner's invitation flow.
  if coalesce(new.raw_user_meta_data->>'staff', '') = 'true' then
    return new;
  end if;

  -- Customer accounts never receive a store or owner privileges.
  if coalesce(new.raw_user_meta_data->>'account_type', '') = 'pelanggan' then
    return new;
  end if;

  -- Public signup must explicitly choose owner; unknown values fail closed.
  if coalesce(new.raw_user_meta_data->>'account_type', '') <> 'pemilik' then
    raise exception 'Jenis akun tidak valid';
  end if;

  insert into public.stores (owner_id, name)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'nama_toko'), ''), 'Toko Saya')
  );
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;
