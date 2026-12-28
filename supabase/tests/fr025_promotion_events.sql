begin;

do $test$
declare
  v_owner_a uuid := '31000000-0000-4000-8000-000000000001';
  v_owner_b uuid := '31000000-0000-4000-8000-000000000002';
  v_store_a uuid;
  v_store_b uuid;
  v_promo_a uuid;
  v_promo_b uuid;
  v_rejected boolean := false;
  v_visible integer;
  v_deleted integer;
begin
  insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
  values
    (v_owner_a,'authenticated','authenticated','promo-owner-a@example.invalid','',now(),'{}'::jsonb,'{"account_type":"pemilik","nama_toko":"Promo Test A"}'::jsonb),
    (v_owner_b,'authenticated','authenticated','promo-owner-b@example.invalid','',now(),'{}'::jsonb,'{"account_type":"pemilik","nama_toko":"Promo Test B"}'::jsonb);
  select id into v_store_a from public.stores where owner_id=v_owner_a;
  select id into v_store_b from public.stores where owner_id=v_owner_b;
  if v_store_a is null or v_store_b is null then raise exception 'Store fixtures were not created'; end if;

  insert into public.promotion_events(store_id,name,code,discount_percent,starts_at,ends_at)
  values(v_store_a,'Promo uji','HEMAT10',10,now()-interval '1 hour',now()+interval '1 day')
  returning id into v_promo_a;
  insert into public.promotion_events(store_id,name,code,discount_percent,starts_at,ends_at)
  values(v_store_b,'Promo toko lain','HEMAT10',20,now()-interval '1 hour',now()+interval '1 day')
  returning id into v_promo_b;
  if v_promo_a is null or v_promo_b is null then raise exception 'Promotion creation failed'; end if;

  begin
    insert into public.promotion_events(store_id,name,code,discount_percent,starts_at,ends_at)
    values(v_store_a,'Kode duplikat','HEMAT10',5,now(),now()+interval '1 day');
  exception when unique_violation then v_rejected:=true;
  end;
  if not v_rejected then raise exception 'Duplicate store promotion code was accepted'; end if;

  v_rejected:=false;
  begin
    insert into public.promotion_events(store_id,name,code,discount_percent,starts_at,ends_at)
    values(v_store_a,'Periode salah','INVALID1',10,now(),now()-interval '1 day');
  exception when check_violation then v_rejected:=true;
  end;
  if not v_rejected then raise exception 'Invalid promotion period was accepted'; end if;

  perform set_config('request.jwt.claim.sub',v_owner_a::text,true);
  execute 'set local role authenticated';
  select count(*) into v_visible from public.promotion_events;
  if v_visible <> 1 then raise exception 'RLS leaked cross-store promotions: %',v_visible; end if;
  delete from public.promotion_events where id=v_promo_b;
  get diagnostics v_deleted = row_count;
  if v_deleted <> 0 then raise exception 'Cross-store delete was allowed'; end if;
end;
$test$;

rollback;
