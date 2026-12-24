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

    if v_method='tunai' and v_total > 0 then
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
