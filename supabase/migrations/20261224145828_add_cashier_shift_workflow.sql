create table public.cashier_shifts (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  cashier_id uuid references auth.users(id) on delete set null,
  cashier_email text not null default '',
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  opening_cash numeric(14,2) not null default 0 check (opening_cash >= 0),
  closing_cash numeric(14,2) check (closing_cash >= 0),
  expected_cash numeric(14,2) check (expected_cash >= 0),
  difference numeric(14,2),
  closing_note text not null default '',
  status text not null default 'open' check (status in ('open','closed')),
  created_at timestamptz not null default now(),
  constraint cashier_shift_state_check check (
    (status = 'open' and closed_at is null and closing_cash is null)
    or
    (status = 'closed' and closed_at is not null and closing_cash is not null and expected_cash is not null)
  ),
  constraint cashier_shift_open_user_check check (status <> 'open' or cashier_id is not null)
);

create unique index cashier_shifts_one_open_per_cashier
  on public.cashier_shifts(store_id, cashier_id)
  where status = 'open' and cashier_id is not null;
create index idx_cashier_shifts_store_opened_at
  on public.cashier_shifts(store_id, opened_at desc);

alter table public.sales
  add column shift_id uuid references public.cashier_shifts(id) on delete set null;
create index idx_sales_shift_id on public.sales(shift_id);

alter table public.cashier_shifts enable row level security;
revoke all on public.cashier_shifts from anon, authenticated;
grant select on public.cashier_shifts to authenticated;

create policy "shift: anggota lihat shift sendiri atau pengelola"
on public.cashier_shifts
for select to authenticated
using (
  store_id in (select private.member_store_ids())
  and (
    cashier_id = (select auth.uid())
    or store_id in (select private.manager_store_ids())
  )
);

-- Sales are created only through the atomic checkout RPC, never by direct REST inserts.
revoke insert on public.sales from anon, authenticated;
drop policy if exists "penjualan: tambah" on public.sales;
revoke insert on public.sale_items from anon, authenticated;
drop policy if exists "item: tambah" on public.sale_items;

-- Cashiers see only their own transactions; owners/admins see the whole store.
alter policy "penjualan: lihat" on public.sales
using (
  store_id in (select private.member_store_ids())
  and (
    cashier_id = (select auth.uid())
    or store_id in (select private.manager_store_ids())
  )
);

-- Membership changes must go through server actions using the service-role client.
revoke insert, update, delete on public.store_members from anon, authenticated;
drop policy if exists "anggota: hapus" on public.store_members;
drop policy if exists "anggota: tambah" on public.store_members;
drop policy if exists "anggota: ubah" on public.store_members;

create or replace function public.open_cashier_shift(
  p_store_id uuid,
  p_opening_cash numeric
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shift uuid;
  v_email text;
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '28000';
  end if;
  if p_store_id is null or p_store_id not in (select private.member_store_ids()) then
    raise exception 'Toko tidak ditemukan atau akses ditolak' using errcode = '42501';
  end if;
  if p_opening_cash is null or p_opening_cash < 0
     or p_opening_cash::text in ('NaN','Infinity','-Infinity') then
    raise exception 'Modal awal tidak valid';
  end if;

  select email into v_email from auth.users where id = auth.uid();
  insert into public.cashier_shifts(store_id,cashier_id,cashier_email,opening_cash)
  values (p_store_id,auth.uid(),coalesce(v_email,''),p_opening_cash)
  returning id into v_shift;

  return v_shift;
exception
  when unique_violation then
    raise exception 'Masih ada shift terbuka. Tutup shift sebelumnya terlebih dahulu';
end;
$$;

create or replace function public.close_cashier_shift(
  p_shift_id uuid,
  p_closing_cash numeric,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shift public.cashier_shifts%rowtype;
  v_sales_cash numeric(14,2);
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

  select * into v_shift
  from public.cashier_shifts
  where id = p_shift_id
  for update;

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

  select coalesce(sum(total),0)::numeric(14,2) into v_sales_cash
  from public.sales
  where shift_id = p_shift_id
    and method = 'tunai'
    and status in ('selesai','menunggu_batal');

  v_expected := v_shift.opening_cash + v_sales_cash;
  v_difference := p_closing_cash - v_expected;

  if v_difference <> 0 and v_note = '' then
    return jsonb_build_object(
      'closed', false,
      'needs_note', true,
      'expected_cash', v_expected,
      'difference', v_difference
    );
  end if;

  update public.cashier_shifts
  set status = 'closed',
      closed_at = now(),
      closing_cash = p_closing_cash,
      expected_cash = v_expected,
      difference = v_difference,
      closing_note = v_note
  where id = p_shift_id;

  return jsonb_build_object(
    'closed', true,
    'needs_note', false,
    'expected_cash', v_expected,
    'difference', v_difference
  );
end;
$$;

revoke all on function public.open_cashier_shift(uuid,numeric) from public, anon, authenticated;
revoke all on function public.close_cashier_shift(uuid,numeric,text) from public, anon, authenticated;
grant execute on function public.open_cashier_shift(uuid,numeric) to authenticated;
grant execute on function public.close_cashier_shift(uuid,numeric,text) to authenticated;

create or replace function public.create_sale(
  p_items jsonb,
  p_paid numeric,
  p_method text default 'tunai',
  p_store_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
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

  if p_store_id is null or not exists (
    select 1 from public.stores s
    where s.id = p_store_id
      and (
        s.owner_id = auth.uid()
        or exists (
          select 1 from public.store_members m
          where m.store_id = s.id and m.user_id = auth.uid() and m.active = true
        )
      )
  ) then
    raise exception 'Toko tidak ditemukan atau akses ditolak' using errcode = '42501';
  end if;

  select id into v_shift
  from public.cashier_shifts
  where store_id = p_store_id
    and cashier_id = auth.uid()
    and status = 'open'
  for update;
  if not found then
    raise exception 'Buka shift kasir terlebih dahulu';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 200 then
    raise exception 'Keranjang tidak valid';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_items) as x(value)
    where jsonb_typeof(x.value) <> 'object'
       or coalesce(x.value->>'product_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or coalesce(x.value->>'qty', '') !~ '^[1-9][0-9]{0,5}$'
  ) then
    raise exception 'Data barang atau jumlah tidak valid';
  end if;

  if p_paid is null or p_paid < 0
     or p_paid::text in ('NaN', 'Infinity', '-Infinity') then
    raise exception 'Nominal pembayaran tidak valid';
  end if;
  if p_method is null or p_method not in ('tunai', 'transfer', 'qris', 'kartu') then
    raise exception 'Metode pembayaran tidak valid';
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

    if not found then
      raise exception 'Produk tidak ditemukan di toko ini';
    end if;
    if v_item.qty is null or v_item.qty <= 0 or v_product.stock < v_item.qty then
      raise exception 'Stok % tidak cukup', v_product.name;
    end if;
    v_total := v_total + (v_product.price * v_item.qty);
  end loop;

  if p_paid < v_total then
    raise exception 'Nominal pembayaran kurang';
  end if;

  if p_method <> 'tunai' and p_paid <> v_total then
    raise exception 'Pembayaran non-tunai harus sama dengan total transaksi';
  end if;

  insert into public.sales(store_id, cashier_id, shift_id, total, paid, change_amount, method)
  values (p_store_id, auth.uid(), v_shift, v_total, p_paid, p_paid - v_total, p_method)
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
    where id = v_item.product_id and store_id = p_store_id;

    update public.products
    set stock = stock - v_item.qty
    where id = v_product.id;

    insert into public.inventory_movements(
      store_id, product_id, product_name, user_id, movement_type,
      quantity, stock_before, stock_after, reference_id, note
    )
    values (
      p_store_id, v_product.id, v_product.name, auth.uid(), 'sale',
      -v_item.qty, v_product.stock, v_product.stock - v_item.qty,
      v_sale, 'Penjualan'
    );

    insert into public.sale_items(sale_id, product_id, name, qty, price, subtotal)
    values (v_sale, v_product.id, v_product.name, v_item.qty,
            v_product.price, v_product.price * v_item.qty);
  end loop;

  return v_sale;
end;
$$;

create or replace function public.request_cancel(p_sale uuid, p_alasan text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alasan text := btrim(coalesce(p_alasan, ''));
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '28000';
  end if;
  if v_alasan = '' or length(v_alasan) > 250 then
    raise exception 'Alasan pembatalan wajib diisi (maksimal 250 karakter)';
  end if;

  update public.sales
    set status = 'menunggu_batal', alasan_batal = v_alasan
    where id = p_sale
      and status = 'selesai'
      and store_id in (select private.member_store_ids())
      and (
        cashier_id = auth.uid()
        or store_id in (select private.manager_store_ids())
      );
  if not found then
    raise exception 'Transaksi tidak bisa dibatalkan';
  end if;
end;
$$;
