-- Persist the business category collected during owner registration.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_payment_methods text[] := array['tunai']::text[];
  v_business_type text := left(trim(coalesce(new.raw_user_meta_data->>'business_type', '')), 80);
begin
  if coalesce(new.raw_user_meta_data->>'staff', '') = 'true' then
    return new;
  end if;

  if coalesce(new.raw_user_meta_data->>'account_type', '') = 'pelanggan' then
    return new;
  end if;

  if coalesce(new.raw_user_meta_data->>'account_type', '') <> 'pemilik' then
    raise exception 'Jenis akun tidak valid';
  end if;

  if v_business_type = '' then
    raise exception 'Jenis usaha wajib diisi';
  end if;

  if jsonb_typeof(new.raw_user_meta_data->'payment_methods') = 'array' then
    select array_agg(allowed.method order by allowed.position)
      into v_payment_methods
    from unnest(array['tunai', 'kartu', 'transfer', 'qris']::text[])
      with ordinality as allowed(method, position)
    where allowed.method in (
      select jsonb_array_elements_text(new.raw_user_meta_data->'payment_methods')
    );
  end if;

  if coalesce(cardinality(v_payment_methods), 0) = 0 then
    v_payment_methods := array['tunai']::text[];
  end if;

  insert into public.stores (
    owner_id,
    name,
    address,
    business_type,
    payment_methods,
    plan,
    trial_started_at,
    trial_ends_at,
    trial_status
  )
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data->>'nama_toko'), ''), 'Toko Saya'), 100),
    left(coalesce(trim(new.raw_user_meta_data->>'alamat_toko'), ''), 250),
    v_business_type,
    v_payment_methods,
    'multi',
    now(),
    now() + interval '14 days',
    'active'
  );

  return new;
end;
$function$;
