create or replace function private.reject_expired_product_sale()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare v_expiry date;
begin
 if new.product_id is null then return new; end if;
 select p.expiry_date into v_expiry from public.products p
 join public.sales s on s.id=new.sale_id and s.store_id=p.store_id where p.id=new.product_id;
 if v_expiry is not null and v_expiry < current_date then
  raise exception 'Produk sudah melewati tanggal kedaluwarsa' using errcode='23514';
 end if;
 return new;
end;
$function$;
revoke all on function private.reject_expired_product_sale() from public,anon,authenticated;
drop trigger if exists reject_expired_product_sale on public.sale_items;
create trigger reject_expired_product_sale before insert or update of product_id,sale_id on public.sale_items
for each row execute function private.reject_expired_product_sale();
