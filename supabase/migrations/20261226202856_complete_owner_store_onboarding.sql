alter table public.stores
  add column if not exists payment_methods text[] not null default array['tunai']::text[];
alter table public.stores drop constraint if exists stores_payment_methods_check;
alter table public.stores add constraint stores_payment_methods_check
  check (cardinality(payment_methods) between 1 and 4
    and payment_methods <@ array['tunai','kartu','transfer','qris']::text[]);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_payment_methods text[] := array['tunai']::text[];
begin
  if coalesce(new.raw_user_meta_data->>'staff', '') = 'true' then return new; end if;
  if coalesce(new.raw_user_meta_data->>'account_type', '') = 'pelanggan' then return new; end if;
  if coalesce(new.raw_user_meta_data->>'account_type', '') <> 'pemilik' then
    raise exception 'Jenis akun tidak valid';
  end if;

  if jsonb_typeof(new.raw_user_meta_data->'payment_methods') = 'array' then
    select array_agg(distinct method) into v_payment_methods
    from jsonb_array_elements_text(new.raw_user_meta_data->'payment_methods') as method
    where method = any(array['tunai','kartu','transfer','qris']::text[]);
  end if;
  if coalesce(cardinality(v_payment_methods), 0) = 0 then
    v_payment_methods := array['tunai']::text[];
  end if;

  insert into public.stores (owner_id,name,address,payment_methods)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data->>'nama_toko'),''),'Toko Saya'),100),
    left(coalesce(trim(new.raw_user_meta_data->>'alamat_toko'),''),250),
    v_payment_methods
  );
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;
