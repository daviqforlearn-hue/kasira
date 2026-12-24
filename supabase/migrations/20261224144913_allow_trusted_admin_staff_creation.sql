create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Staff accounts are accepted only when Auth marks an invitation, or
  -- when a trusted admin API call sets server-managed app_metadata.
  if (
    new.invited_at is not null
    and coalesce(new.raw_user_meta_data->>'staff', '') = 'true'
  ) or new.raw_app_meta_data->>'account_type' = 'staff' then
    update auth.users
       set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
         || jsonb_build_object('account_type', 'staff')
     where id = new.id;
    return new;
  end if;

  if coalesce(new.raw_user_meta_data->>'account_type', '') = 'pelanggan' then
    update auth.users
       set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
         || jsonb_build_object('account_type', 'pelanggan')
     where id = new.id;
    return new;
  end if;

  if coalesce(new.raw_user_meta_data->>'account_type', '') <> 'pemilik' then
    raise exception 'Jenis akun tidak valid';
  end if;

  insert into public.stores (owner_id, name)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'nama_toko'), ''), 'Toko Saya')
  );

  update auth.users
     set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
       || jsonb_build_object('account_type', 'pemilik')
   where id = new.id;

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;
