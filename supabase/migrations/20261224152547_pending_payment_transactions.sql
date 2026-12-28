alter table public.sales
  add column if not exists expires_at timestamptz,
  add column if not exists paid_at timestamptz;

update public.sales
set paid_at=created_at
where paid_at is null
  and status in ('selesai','menunggu_batal','dibatalkan');

alter table public.sales alter column paid_at set default now();
alter table public.sales drop constraint if exists sales_status_check;
alter table public.sales add constraint sales_status_check
  check (status in ('menunggu_pembayaran','selesai','menunggu_batal','dibatalkan'));

alter table public.inventory_movements drop constraint if exists inventory_movements_movement_type_check;
alter table public.inventory_movements add constraint inventory_movements_movement_type_check
  check (movement_type in ('opening','purchase','sale','sale_cancel','sale_return','purchase_return','adjustment','transfer_in','transfer_out','reservation','reservation_release'));

create index if not exists idx_sales_pending_expiry
  on public.sales(store_id,shift_id,expires_at)
  where status='menunggu_pembayaran';

CREATE OR REPLACE FUNCTION public.create_pending_sale(p_items jsonb, p_store_id uuid, p_idempotency_key uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_sale uuid;
  v_shift uuid;
  v_total numeric(14,2) := 0;
  v_item record;
  v_product public.products%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '28000';
  end if;
  if p_idempotency_key is null then
    raise exception 'Kunci transaksi tidak valid';
  end if;
  if p_store_id is null or p_store_id not in (select private.member_store_ids()) then
    raise exception 'Toko tidak ditemukan atau akses ditolak' using errcode = '42501';
  end if;

  select id into v_sale
  from public.sales
  where cashier_id = auth.uid()
    and idempotency_key = p_idempotency_key;
  if found then return v_sale; end if;

  select id into v_shift
  from public.cashier_shifts
  where store_id = p_store_id
    and cashier_id = auth.uid()
    and status = 'open'
  for update;
  if not found then raise exception 'Buka shift kasir terlebih dahulu'; end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 200 then
    raise exception 'Keranjang tidak valid';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) as x(value)
    where jsonb_typeof(x.value) <> 'object'
       or coalesce(x.value->>'product_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or coalesce(x.value->>'qty','') !~ '^[1-9][0-9]{0,5}$'
  ) then
    raise exception 'Data barang atau jumlah tidak valid';
  end if;

  for v_item in
    select (x.value->>'product_id')::uuid as product_id,
           sum((x.value->>'qty')::integer)::integer as qty
    from jsonb_array_elements(p_items) as x(value)
    group by (x.value->>'product_id')::uuid
    order by (x.value->>'product_id')::uuid
  loop
    select * into v_product
    from public.products
    where id = v_item.product_id and store_id = p_store_id
    for update;
    if not found then raise exception 'Produk tidak ditemukan di toko ini'; end if;
    if v_item.qty <= 0 or v_product.stock < v_item.qty then
      raise exception 'Stok % tidak cukup',v_product.name;
    end if;
    v_total := v_total + (v_product.price * v_item.qty);
  end loop;

  insert into public.sales(
    store_id,cashier_id,shift_id,idempotency_key,
    total,paid,change_amount,method,status,paid_at,expires_at
  )
  values(
    p_store_id,auth.uid(),v_shift,p_idempotency_key,
    v_total,0,0,'tunai','menunggu_pembayaran',null,now()+interval '15 minutes'
  )
  returning id into v_sale;

  for v_item in
    select (x.value->>'product_id')::uuid as product_id,
           sum((x.value->>'qty')::integer)::integer as qty
    from jsonb_array_elements(p_items) as x(value)
    group by (x.value->>'product_id')::uuid
    order by (x.value->>'product_id')::uuid
  loop
    select * into v_product
    from public.products
    where id = v_item.product_id and store_id = p_store_id
    for update;

    update public.products
    set stock = stock - v_item.qty
    where id = v_product.id;

    insert into public.inventory_movements(
      store_id,product_id,product_name,user_id,movement_type,
      quantity,stock_before,stock_after,reference_id,note
    )
    values(
      p_store_id,v_product.id,v_product.name,auth.uid(),'reservation',
      -v_item.qty,v_product.stock,v_product.stock-v_item.qty,
      v_sale,'Stok dipesan untuk transaksi menunggu pembayaran'
    );

    insert into public.sale_items(sale_id,product_id,name,qty,price,subtotal)
    values(v_sale,v_product.id,v_product.name,v_item.qty,v_product.price,v_product.price*v_item.qty);
  end loop;

  return v_sale;
end;
$function$;


CREATE OR REPLACE FUNCTION public.confirm_pending_sale(p_sale_id uuid, p_paid numeric, p_method text, p_money_received boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_sale public.sales%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '28000';
  end if;
  if p_money_received is distinct from true then
    raise exception 'Pastikan pembayaran benar-benar sudah diterima';
  end if;
  if p_paid is null or p_paid < 0
     or p_paid::text in ('NaN','Infinity','-Infinity') then
    raise exception 'Nominal pembayaran tidak valid';
  end if;
  if p_method is null or p_method not in ('tunai','transfer','qris','kartu') then
    raise exception 'Metode pembayaran tidak valid';
  end if;

  select * into v_sale
  from public.sales
  where id=p_sale_id
  for update;

  if not found or v_sale.store_id not in (select private.member_store_ids()) then
    raise exception 'Transaksi tidak ditemukan atau akses ditolak' using errcode = '42501';
  end if;
  if v_sale.status = 'selesai' and v_sale.paid_at is not null then
    return v_sale.id;
  end if;
  if v_sale.status <> 'menunggu_pembayaran' then
    raise exception 'Transaksi tidak lagi menunggu pembayaran';
  end if;
  if v_sale.cashier_id is distinct from auth.uid()
     and v_sale.store_id not in (select private.manager_store_ids()) then
    raise exception 'Akses konfirmasi pembayaran ditolak' using errcode = '42501';
  end if;
  if not exists(
    select 1 from public.cashier_shifts
    where id=v_sale.shift_id and status='open'
    for update
  ) then
    raise exception 'Shift sudah ditutup atau tidak ditemukan';
  end if;
  if p_paid < v_sale.total then raise exception 'Nominal pembayaran kurang'; end if;
  if p_method <> 'tunai' and p_paid <> v_sale.total then
    raise exception 'Pembayaran non-tunai harus sama dengan total transaksi';
  end if;

  update public.sales
  set status='selesai',
      paid=p_paid,
      change_amount=p_paid-v_sale.total,
      method=p_method,
      paid_at=now()
  where id=v_sale.id;

  return v_sale.id;
end;
$function$;


CREATE OR REPLACE FUNCTION public.cancel_pending_sale(p_sale_id uuid, p_confirm_no_payment boolean, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_sale public.sales%rowtype;
  v_reason text := btrim(coalesce(p_reason,''));
  it record;
  v_product public.products%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '28000';
  end if;
  if p_confirm_no_payment is distinct from true then
    raise exception 'Kasir harus memastikan uang belum diterima sebelum melepas stok';
  end if;
  if v_reason = '' or length(v_reason) > 250 then
    raise exception 'Alasan pembatalan wajib diisi (maksimal 250 karakter)';
  end if;

  select * into v_sale from public.sales where id=p_sale_id for update;
  if not found or v_sale.store_id not in (select private.member_store_ids()) then
    raise exception 'Transaksi tidak ditemukan atau akses ditolak' using errcode = '42501';
  end if;
  if v_sale.status='dibatalkan' and v_sale.paid_at is null then return; end if;
  if v_sale.status <> 'menunggu_pembayaran' then
    raise exception 'Transaksi tidak lagi menunggu pembayaran';
  end if;
  if v_sale.cashier_id is distinct from auth.uid()
     and v_sale.store_id not in (select private.manager_store_ids()) then
    raise exception 'Akses pembatalan transaksi ditolak' using errcode = '42501';
  end if;
  if not exists(
    select 1 from public.cashier_shifts
    where id=v_sale.shift_id and status='open'
    for update
  ) then
    raise exception 'Shift sudah ditutup atau tidak ditemukan';
  end if;

  for it in
    select product_id,qty from public.sale_items
    where sale_id=v_sale.id and product_id is not null
    order by product_id
  loop
    select * into v_product
    from public.products
    where id=it.product_id and store_id=v_sale.store_id
    for update;
    if found then
      update public.products set stock=stock+it.qty where id=v_product.id;
      insert into public.inventory_movements(
        store_id,product_id,product_name,user_id,movement_type,
        quantity,stock_before,stock_after,reference_id,note
      )
      values(
        v_sale.store_id,v_product.id,v_product.name,auth.uid(),'reservation_release',
        it.qty,v_product.stock,v_product.stock+it.qty,v_sale.id,
        'Stok dilepas setelah transaksi menunggu pembayaran dibatalkan'
      );
    end if;
  end loop;

  update public.sales
  set status='dibatalkan',
      alasan_batal='Menunggu pembayaran dibatalkan: '||v_reason,
      paid=0,
      change_amount=0,
      paid_at=null
  where id=v_sale.id;
end;
$function$;


CREATE OR REPLACE FUNCTION public.close_cashier_shift(p_shift_id uuid, p_closing_cash numeric, p_note text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_shift public.cashier_shifts%rowtype;
  v_sales_cash numeric(14,2);
  v_cash_in numeric(14,2);
  v_cash_out numeric(14,2);
  v_expected numeric(14,2);
  v_difference numeric(14,2);
  v_note text := btrim(coalesce(p_note,''));
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '28000';
  end if;
  if p_closing_cash is null or p_closing_cash < 0
     or p_closing_cash::text in ('NaN','Infinity','-Infinity') then
    raise exception 'Kas fisik tidak valid';
  end if;
  if length(v_note) > 250 then
    raise exception 'Keterangan maksimal 250 karakter';
  end if;

  select * into v_shift from public.cashier_shifts where id=p_shift_id for update;
  if not found or v_shift.status <> 'open' then
    raise exception 'Shift tidak ditemukan atau sudah ditutup';
  end if;
  if v_shift.store_id not in (select private.member_store_ids()) then
    raise exception 'Akses shift ditolak' using errcode = '42501';
  end if;
  if v_shift.cashier_id is distinct from auth.uid()
     and v_shift.store_id not in (select private.manager_store_ids()) then
    raise exception 'Kasir hanya dapat menutup shift sendiri' using errcode = '42501';
  end if;

  if exists (
    select 1 from public.sales
    where shift_id=p_shift_id and status in ('menunggu_batal','menunggu_pembayaran')
  ) then
    raise exception 'Selesaikan atau batalkan transaksi menunggu sebelum menutup shift';
  end if;

  select coalesce(sum(total),0)::numeric(14,2) into v_sales_cash
  from public.sales
  where shift_id=p_shift_id
    and method='tunai'
    and paid_at is not null
    and status in ('selesai','dibatalkan');

  select
    coalesce(sum(amount) filter (where movement_type='cash_in'),0)::numeric(14,2),
    coalesce(sum(amount) filter (where movement_type='cash_out'),0)::numeric(14,2)
  into v_cash_in,v_cash_out
  from public.cashier_shift_movements
  where shift_id=p_shift_id;

  v_expected := v_shift.opening_cash+v_sales_cash+v_cash_in-v_cash_out;
  v_difference := p_closing_cash-v_expected;

  if v_difference <> 0 and v_note='' then
    return jsonb_build_object('closed',false,'needs_note',true,'expected_cash',v_expected,'difference',v_difference);
  end if;

  update public.cashier_shifts
  set status='closed',closed_at=now(),closing_cash=p_closing_cash,
      expected_cash=v_expected,difference=v_difference,closing_note=v_note
  where id=p_shift_id;

  return jsonb_build_object('closed',true,'needs_note',false,'expected_cash',v_expected,'difference',v_difference);
end;
$function$;

revoke all on function public.create_pending_sale(jsonb,uuid,uuid) from public,anon,authenticated;
revoke all on function public.confirm_pending_sale(uuid,numeric,text,boolean) from public,anon,authenticated;
revoke all on function public.cancel_pending_sale(uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.create_pending_sale(jsonb,uuid,uuid) to authenticated;
grant execute on function public.confirm_pending_sale(uuid,numeric,text,boolean) to authenticated;
grant execute on function public.cancel_pending_sale(uuid,boolean,text) to authenticated;
