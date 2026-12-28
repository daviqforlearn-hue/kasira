-- Keep the normalized category for application logic and retain the user's
-- selected/custom business label for display.
alter table public.stores
  add column if not exists business_type_label text;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_payment_methods text[] := array['tunai']::text[];
  v_business_type_input text := left(trim(coalesce(new.raw_user_meta_data->>'business_type', '')), 80);
  v_business_type text;
  v_business_type_label text := left(trim(coalesce(new.raw_user_meta_data->>'business_type_label', '')), 80);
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

  -- Accept canonical values from the server action and normalize legacy
  -- display labels so older clients cannot trigger the old CHECK violation.
  v_business_type := case v_business_type_input
    when 'retail' then 'retail'
    when 'rental' then 'rental'
    when 'service' then 'service'
    when 'general' then 'general'
    when 'Toko / Retail' then 'retail'
    when 'Coffee Shop / Kafe' then 'retail'
    when 'Restoran / Rumah Makan' then 'retail'
    when 'Rental Mobil / Motor' then 'rental'
    when 'Rental Barang / Peralatan' then 'rental'
    when 'Grosir / Distributor' then 'general'
    when 'Apotek / Toko Kesehatan' then 'retail'
    when 'Laundry' then 'service'
    when 'Salon / Barbershop' then 'service'
    when 'Bengkel' then 'service'
    when 'Jasa / Profesional' then 'service'
    when 'Minimarket' then 'retail'
    else case when v_business_type_input <> '' then 'general' else null end
  end;

  if v_business_type is null then
    raise exception 'Jenis usaha wajib diisi';
  end if;

  if v_business_type_label = '' then
    v_business_type_label := case
      when v_business_type_input in ('retail','rental','service','general') then v_business_type_input
      else v_business_type_input
    end;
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
    business_type_label,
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
    v_business_type_label,
    v_payment_methods,
    'multi',
    now(),
    now() + interval '14 days',
    'active'
  );

  return new;
end;
$function$;
