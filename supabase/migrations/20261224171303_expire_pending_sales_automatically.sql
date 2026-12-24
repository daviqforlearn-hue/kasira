create extension if not exists pg_cron with schema pg_catalog;

create or replace function public.expire_pending_sales()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_sale public.sales%rowtype;
  v_product public.products%rowtype;
  v_item record;
  v_expired integer := 0;
begin
  for v_sale in
    select s.*
    from public.sales s
    where s.status = 'menunggu_pembayaran'
      and s.expires_at is not null
      and s.expires_at <= now()
    order by s.expires_at, s.id
    for update skip locked
  loop
    for v_item in
      select si.product_id, sum(si.qty)::integer as qty
      from public.sale_items si
      where si.sale_id = v_sale.id
        and si.product_id is not null
      group by si.product_id
      order by si.product_id
    loop
      select p.*
      into v_product
      from public.products p
      where p.id = v_item.product_id
        and p.store_id = v_sale.store_id
      for update;

      if found then
        if v_product.stock > 2147483647 - v_item.qty then
          raise exception 'Stock overflow while releasing expired reservation for sale %', v_sale.id;
        end if;

        update public.products
        set stock = stock + v_item.qty
        where id = v_product.id;

        insert into public.inventory_movements (
          store_id, product_id, product_name, user_id, movement_type,
          quantity, stock_before, stock_after, reference_id, note
        )
        values (
          v_sale.store_id, v_product.id, v_product.name, v_sale.cashier_id,
          'reservation_release', v_item.qty, v_product.stock,
          v_product.stock + v_item.qty, v_sale.id,
          'Stok dilepas otomatis karena transaksi melewati batas pembayaran 15 menit'
        );
      end if;
    end loop;

    update public.sales
    set status = 'dibatalkan',
        alasan_batal = 'Transaksi dibatalkan otomatis karena melewati batas pembayaran 15 menit',
        paid = 0,
        change_amount = 0,
        paid_at = null
    where id = v_sale.id
      and status = 'menunggu_pembayaran';

    if found then
      v_expired := v_expired + 1;
    end if;
  end loop;

  return v_expired;
end;
$function$;

revoke all on function public.expire_pending_sales() from public, anon, authenticated;
grant execute on function public.expire_pending_sales() to service_role;

select cron.schedule(
  'kasira-expire-pending-sales',
  '* * * * *',
  'select public.expire_pending_sales();'
);
