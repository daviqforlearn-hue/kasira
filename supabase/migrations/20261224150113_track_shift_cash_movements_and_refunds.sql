create table public.cashier_shift_movements (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid not null references public.cashier_shifts(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  movement_type text not null check (movement_type in ('cash_in','cash_out')),
  amount numeric(14,2) not null check (amount > 0),
  note text not null,
  reference_sale_id uuid references public.sales(id) on delete set null,
  created_at timestamptz not null default now()
);
create index idx_shift_movements_shift_id on public.cashier_shift_movements(shift_id);
create index idx_shift_movements_store_created on public.cashier_shift_movements(store_id,created_at desc);

alter table public.cashier_shift_movements enable row level security;
revoke all on public.cashier_shift_movements from anon, authenticated;
grant select on public.cashier_shift_movements to authenticated;
create policy "shift movement: kasir shift sendiri atau pengelola"
on public.cashier_shift_movements
for select to authenticated
using (
  store_id in (select private.member_store_ids())
  and (
    exists (
      select 1 from public.cashier_shifts sh
      where sh.id = shift_id and sh.cashier_id = (select auth.uid())
    )
    or store_id in (select private.manager_store_ids())
  )
);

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
  v_cash_in numeric(14,2);
  v_cash_out numeric(14,2);
  v_expected numeric(14,2);
  v_difference numeric(14,2);
  v_note text := btrim(coalesce(p_note,''));
begin
  if auth.uid() is null then raise exception 'Sesi tidak valid' using errcode = '28000'; end if;
  if p_closing_cash is null or p_closing_cash < 0
     or p_closing_cash::text in ('NaN','Infinity','-Infinity') then
    raise exception 'Kas fisik tidak valid';
  end if;
  if length(v_note) > 250 then raise exception 'Keterangan maksimal 250 karakter'; end if;

  select * into v_shift from public.cashier_shifts where id = p_shift_id for update;
  if not found or v_shift.status <> 'open' then raise exception 'Shift tidak ditemukan atau sudah ditutup'; end if;
  if v_shift.store_id not in (select private.member_store_ids()) then
    raise exception 'Akses shift ditolak' using errcode = '42501';
  end if;
  if v_shift.cashier_id is distinct from auth.uid()
     and v_shift.store_id not in (select private.manager_store_ids()) then
    raise exception 'Kasir hanya dapat menutup shift sendiri' using errcode = '42501';
  end if;
  if exists (select 1 from public.sales where shift_id = p_shift_id and status = 'menunggu_batal') then
    raise exception 'Selesaikan pengajuan pembatalan sebelum menutup shift';
  end if;

  select coalesce(sum(total),0)::numeric(14,2) into v_sales_cash
  from public.sales where shift_id = p_shift_id and method = 'tunai' and status = 'selesai';
  select
    coalesce(sum(amount) filter (where movement_type = 'cash_in'),0)::numeric(14,2),
    coalesce(sum(amount) filter (where movement_type = 'cash_out'),0)::numeric(14,2)
  into v_cash_in, v_cash_out
  from public.cashier_shift_movements where shift_id = p_shift_id;

  v_expected := v_shift.opening_cash + v_sales_cash + v_cash_in - v_cash_out;
  v_difference := p_closing_cash - v_expected;

  if v_difference <> 0 and v_note = '' then
    return jsonb_build_object('closed',false,'needs_note',true,'expected_cash',v_expected,'difference',v_difference);
  end if;

  update public.cashier_shifts
  set status='closed',closed_at=now(),closing_cash=p_closing_cash,
      expected_cash=v_expected,difference=v_difference,closing_note=v_note
  where id=p_shift_id;

  return jsonb_build_object('closed',true,'needs_note',false,'expected_cash',v_expected,'difference',v_difference);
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
  if auth.uid() is null then raise exception 'Sesi tidak valid' using errcode = '28000'; end if;
  if v_alasan = '' or length(v_alasan) > 250 then
    raise exception 'Alasan pembatalan wajib diisi (maksimal 250 karakter)';
  end if;

  update public.sales s
    set status='menunggu_batal',alasan_batal=v_alasan
    where s.id=p_sale and s.status='selesai'
      and s.store_id in (select private.member_store_ids())
      and (s.cashier_id=auth.uid() or s.store_id in (select private.manager_store_ids()))
      and exists (select 1 from public.cashier_shifts sh where sh.id=s.shift_id and sh.status='open');
  if not found then raise exception 'Transaksi tidak bisa dibatalkan dari shift ini'; end if;
end;
$$;

create or replace function public.resolve_cancel(p_sale uuid, p_setuju boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store uuid;
  v_status text;
  v_shift uuid;
  v_method text;
  v_total numeric(14,2);
  it record;
  v_product public.products%rowtype;
begin
  if auth.uid() is null or p_setuju is null then
    raise exception 'Permintaan tidak valid' using errcode = '28000';
  end if;

  select store_id,status,shift_id,method,total into v_store,v_status,v_shift,v_method,v_total
  from public.sales where id=p_sale for update;

  if not found or v_status <> 'menunggu_batal'
     or v_store not in (select private.manager_store_ids()) then
    raise exception 'Pengajuan tidak bisa diproses' using errcode = '42501';
  end if;
  if not exists (select 1 from public.cashier_shifts where id=v_shift and status='open' for update) then
    raise exception 'Shift sudah ditutup; pengajuan harus diproses saat shift masih terbuka';
  end if;

  if p_setuju then
    for it in
      select product_id,name,qty from public.sale_items
      where sale_id=p_sale and product_id is not null order by product_id
    loop
      select * into v_product from public.products where id=it.product_id for update;
      if found then
        update public.products set stock=stock+it.qty where id=v_product.id;
        insert into public.inventory_movements(
          store_id,product_id,product_name,user_id,movement_type,quantity,
          stock_before,stock_after,reference_id,note
        )
        values (
          v_store,v_product.id,v_product.name,auth.uid(),'sale_cancel',
          it.qty,v_product.stock,v_product.stock+it.qty,p_sale,
          'Stok dikembalikan dari pembatalan transaksi'
        );
      end if;
    end loop;

    if v_method='tunai' then
      insert into public.cashier_shift_movements(
        shift_id,store_id,user_id,movement_type,amount,note,reference_sale_id
      )
      values (v_shift,v_store,auth.uid(),'cash_out',v_total,'Pengembalian dana pembatalan transaksi',p_sale);
    end if;
    update public.sales set status='dibatalkan' where id=p_sale;
  else
    update public.sales set status='selesai',alasan_batal='' where id=p_sale;
  end if;
end;
$$;
