-- Complete global-admin access for cross-branch operational records and workflows.
drop policy if exists product_serial_events_manager_read on public.product_serial_events;
create policy product_serial_events_manager_read on public.product_serial_events for select to authenticated
using (store_id in (select private.manager_store_ids()) or private.user_can_access_branch(branch_id,true));

drop policy if exists inventory_transfers_branch_insert on public.inventory_transfers;
create policy inventory_transfers_branch_insert on public.inventory_transfers for insert to authenticated
with check (
  store_id in (select private.manager_store_ids())
  or (
    private.user_can_access_branch(source_branch_id,true)
    and private.user_can_access_branch(destination_branch_id,true)
    and created_by=(select auth.uid())
  )
);
drop policy if exists inventory_transfers_branch_read on public.inventory_transfers;
create policy inventory_transfers_branch_read on public.inventory_transfers for select to authenticated
using (
  store_id in (select private.manager_store_ids())
  or (
    private.user_can_access_branch(source_branch_id,false)
    and private.user_can_access_branch(destination_branch_id,false)
  )
);

drop policy if exists offline_sales_branch_read on public.offline_sales;
create policy offline_sales_branch_read on public.offline_sales for select to authenticated
using (
  store_id in (select private.manager_store_ids())
  or (
    private.user_can_access_branch(branch_id,false)
    and (
      private.user_can_access_branch(branch_id,true)
      or cashier_id=(select auth.uid())
    )
  )
);

drop policy if exists sale_return_serials_branch_read on public.sale_return_serials;
create policy sale_return_serials_branch_read on public.sale_return_serials for select to authenticated
using (
  exists(
    select 1
    from public.sale_return_items ri
    join public.sale_returns r on r.id=ri.sale_return_id
    where ri.id=sale_return_serials.sale_return_item_id
      and r.store_id in (select private.member_store_ids())
      and (
        r.store_id in (select private.manager_store_ids())
        or private.user_can_access_branch(r.branch_id,false)
      )
  )
);

create or replace function private.create_inventory_transfer_internal(
  p_source_product_id uuid,p_destination_product_id uuid,p_quantity integer,p_note text default ''
)
returns uuid
language plpgsql
security definer
set search_path=''
as $function$
declare v_src public.products%rowtype; v_dst public.products%rowtype; v_id uuid;
begin
 if auth.uid() is null or p_quantity is null or p_quantity<1 or p_quantity>1000000 then
  raise exception 'Permintaan transfer tidak valid';
 end if;
 perform 1 from public.products where id in(p_source_product_id,p_destination_product_id) order by id for update;
 select * into v_src from public.products where id=p_source_product_id;
 select * into v_dst from public.products where id=p_destination_product_id;
 if v_src.id is null or v_dst.id is null or v_src.store_id<>v_dst.store_id
   or v_src.branch_id<>private.current_branch_id(v_src.store_id) or v_src.branch_id=v_dst.branch_id
   or v_src.sku<>v_dst.sku
   or not (
     v_src.store_id in (select private.manager_store_ids())
     or (private.user_can_access_branch(v_src.branch_id,true) and private.user_can_access_branch(v_dst.branch_id,true))
   ) then
   raise exception 'Produk atau hak akses cabang tidak valid' using errcode='42501';
 end if;
 if v_src.stock<p_quantity then raise exception 'Stok cabang asal tidak mencukupi'; end if;
 update public.products set stock=stock-p_quantity where id=v_src.id;
 update public.products set stock=stock+p_quantity where id=v_dst.id;
 insert into public.inventory_transfers(store_id,source_branch_id,destination_branch_id,source_product_id,destination_product_id,quantity,note,created_by)
 values(v_src.store_id,v_src.branch_id,v_dst.branch_id,v_src.id,v_dst.id,p_quantity,left(coalesce(p_note,''),250),auth.uid()) returning id into v_id;
 insert into public.inventory_movements(store_id,branch_id,product_id,product_name,user_id,movement_type,quantity,stock_before,stock_after,reference_id,note)
 values(v_src.store_id,v_src.branch_id,v_src.id,v_src.name,auth.uid(),'transfer_out',p_quantity,v_src.stock,v_src.stock-p_quantity,v_id,'Transfer ke cabang'),
 (v_dst.store_id,v_dst.branch_id,v_dst.id,v_dst.name,auth.uid(),'transfer_in',p_quantity,v_dst.stock,v_dst.stock+p_quantity,v_id,'Transfer dari cabang');
 return v_id;
end;
$function$;

create or replace function private.resolve_offline_sale_conflict_internal(p_offline_sale_id uuid,p_action text,p_note text default '')
returns void
language plpgsql
security definer
set search_path=''
as $function$
declare v_row public.offline_sales%rowtype;
begin
 if auth.uid() is null or p_action not in('retry','reject') then raise exception 'Resolusi tidak valid'; end if;
 select * into v_row from public.offline_sales where id=p_offline_sale_id for update;
 if not found or not (
   v_row.store_id in (select private.manager_store_ids())
   or private.user_can_access_branch(v_row.branch_id,true)
 ) then raise exception 'Transaksi tidak ditemukan atau akses ditolak' using errcode='42501'; end if;
 if v_row.status not in ('conflict','failed') then raise exception 'Hanya transaksi konflik yang dapat diselesaikan'; end if;
 update public.offline_sales set status=case when p_action='retry' then 'queued' else 'rejected' end,
  resolution_note=left(coalesce(p_note,''),500),resolved_by=auth.uid(),updated_at=now() where id=v_row.id;
 insert into public.activity_logs(store_id,branch_id,user_id,action,detail)
 values(v_row.store_id,v_row.branch_id,auth.uid(),'offline_sale_resolved',jsonb_build_object('offline_sale_id',v_row.id,'action',p_action,'note',left(coalesce(p_note,''),500)));
end;
$function$;

create or replace function private.reassign_offline_sale_shift_internal(p_offline_sale_id uuid,p_new_shift_id uuid)
returns void
language plpgsql
security definer
set search_path=''
as $function$
declare v_offline public.offline_sales%rowtype; v_shift public.cashier_shifts%rowtype;
begin
 if auth.uid() is null then raise exception 'Sesi tidak valid' using errcode='28000'; end if;
 select * into v_offline from public.offline_sales where id=p_offline_sale_id for update;
 if not found or not (
   v_offline.store_id in (select private.manager_store_ids())
   or private.user_can_access_branch(v_offline.branch_id,true)
 ) then raise exception 'Transaksi tidak ditemukan atau akses ditolak' using errcode='42501'; end if;
 if v_offline.status not in('conflict','failed') then raise exception 'Hanya transaksi yang perlu pemeriksaan yang dapat dipindahkan'; end if;
 select * into v_shift from public.cashier_shifts where id=p_new_shift_id and store_id=v_offline.store_id
  and branch_id=v_offline.branch_id and cashier_id=v_offline.cashier_id and status='open';
 if not found then raise exception 'Shift pengganti harus aktif, pada cabang yang sama, dan milik kasir yang sama'; end if;
 update public.offline_sales set shift_id=p_new_shift_id,updated_at=now(),
  resolution_note=left(concat_ws(' · ',nullif(resolution_note,''),'Shift pengganti dipilih oleh pengelola'),500)
 where id=p_offline_sale_id;
end;
$function$;
