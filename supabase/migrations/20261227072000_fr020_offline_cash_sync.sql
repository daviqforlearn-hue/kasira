-- FR-020 durable cash-only offline sale queue and idempotent server reconciliation.
create or replace function private.current_branch_id(p_store_id uuid)
returns uuid language plpgsql stable security definer set search_path=''
as $$
declare v_branch uuid; v_requested text;
begin
 v_requested:=current_setting('app.branch_id',true);
 if coalesce(v_requested,'')<>'' then
  begin v_branch:=v_requested::uuid; exception when invalid_text_representation then v_branch:=null; end;
  if v_branch is not null and exists(select 1 from public.store_branches b where b.id=v_branch and b.store_id=p_store_id and b.active)
     and (auth.uid() is null or private.user_can_access_branch(v_branch,false)) then return v_branch; end if;
 end if;
 select p.branch_id into v_branch from public.user_branch_preferences p
 join public.store_branches b on b.id=p.branch_id and b.store_id=p.store_id and b.active
 where p.user_id=(select auth.uid()) and p.store_id=p_store_id
 and private.user_can_access_branch(p.branch_id,false);
 if v_branch is not null then return v_branch; end if;
 select b.id into v_branch from public.store_branches b where b.store_id=p_store_id and b.is_primary and b.active;
 return v_branch;
end; $$;

-- Make the existing checkout RPC select the active branch's shift and product rows.
do $$
declare v_def text; v_old text;
begin
 select pg_get_functiondef('public.create_sale(jsonb,numeric,text,uuid,uuid,uuid)'::regprocedure) into v_def;
 v_old:='where store_id = p_store_id' || chr(10) || '    and cashier_id = auth.uid()' || chr(10) || '    and status = ''open''';
 if position(v_old in v_def)=0 then raise exception 'create_sale shift query changed; refusing unsafe rewrite'; end if;
 v_def:=replace(v_def,v_old,'where store_id = p_store_id' || chr(10) || '    and branch_id = private.current_branch_id(p_store_id)' || chr(10) || '    and cashier_id = auth.uid()' || chr(10) || '    and status = ''open''');
 v_old:='where id = v_item.product_id and store_id = p_store_id';
 if length(v_def)-length(replace(v_def,v_old,'')) < length(v_old)*2 then raise exception 'create_sale product queries changed; refusing unsafe rewrite'; end if;
 v_def:=replace(v_def,v_old,'where id = v_item.product_id and store_id = p_store_id and branch_id = private.current_branch_id(p_store_id)');
 execute v_def;
end $$;

create table if not exists public.offline_sales (
 id uuid primary key default gen_random_uuid(),
 store_id uuid not null references public.stores(id) on delete cascade,
 branch_id uuid not null,
 shift_id uuid not null references public.cashier_shifts(id) on delete restrict,
 cashier_id uuid not null references auth.users(id) on delete restrict,
 idempotency_key uuid not null,
 client_created_at timestamptz not null,
 payload jsonb not null,
 snapshot jsonb not null,
 paid numeric(14,2) not null check(paid>=0),
 customer_id uuid references public.customers(id) on delete set null,
 status text not null default 'queued' check(status in('queued','syncing','synced','conflict','failed','rejected')),
 sale_id uuid references public.sales(id) on delete set null,
 conflict_reason text not null default '',
 resolution_note text not null default '',
 resolved_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 synced_at timestamptz,
 unique(store_id,idempotency_key),
 foreign key(branch_id,store_id) references public.store_branches(id,store_id)
);
create index if not exists offline_sales_branch_status_created_idx on public.offline_sales(branch_id,status,created_at desc);
create index if not exists offline_sales_cashier_created_idx on public.offline_sales(cashier_id,created_at desc);
alter table public.offline_sales enable row level security;
create policy offline_sales_branch_read on public.offline_sales for select to authenticated
using(private.user_can_access_branch(branch_id,false) and (private.user_can_access_branch(branch_id,true) or cashier_id=(select auth.uid())));
revoke all on public.offline_sales from anon,authenticated;
grant select on public.offline_sales to authenticated;

create or replace function public.sync_offline_cash_sale(
 p_idempotency_key uuid,p_branch_id uuid,p_shift_id uuid,p_items jsonb,p_paid numeric,
 p_customer_id uuid,p_snapshot jsonb,p_client_created_at timestamptz
) returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
 v_store uuid; v_existing public.offline_sales%rowtype; v_id uuid; v_sale uuid;
 v_product public.products%rowtype; v_snap jsonb; v_item record; v_reason text:='';
begin
 if auth.uid() is null or p_idempotency_key is null or p_branch_id is null or p_shift_id is null then
  raise exception 'Sesi atau identitas transaksi tidak valid' using errcode='28000';
 end if;
 if p_paid is null or p_paid<0 or p_items is null or jsonb_typeof(p_items)<>'array'
    or jsonb_array_length(p_items)<1 or jsonb_array_length(p_items)>200
    or p_snapshot is null or jsonb_typeof(p_snapshot)<>'object' then
  raise exception 'Snapshot transaksi offline tidak valid';
 end if;
 select store_id into v_store from public.store_branches where id=p_branch_id and active
 and private.user_can_access_branch(id,false);
 if v_store is null then raise exception 'Cabang tidak dapat diakses' using errcode='42501'; end if;
 if exists(select 1 from jsonb_array_elements(p_items) x(value)
   where coalesce(x.value->>'product_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   or coalesce(x.value->>'qty','') !~ '^[1-9][0-9]{0,5}$') then raise exception 'Item transaksi offline tidak valid'; end if;
 if not exists(select 1 from public.cashier_shifts sh where sh.id=p_shift_id and sh.store_id=v_store
   and sh.branch_id=p_branch_id and sh.cashier_id=auth.uid() and sh.status='open') then
  v_reason:='Shift kasir tidak lagi aktif pada cabang transaksi.';
 end if;
 insert into public.offline_sales(store_id,branch_id,shift_id,cashier_id,idempotency_key,client_created_at,payload,snapshot,paid,customer_id,status,conflict_reason)
 values(v_store,p_branch_id,p_shift_id,auth.uid(),p_idempotency_key,coalesce(p_client_created_at,now()),
   jsonb_build_object('items',p_items,'paid',p_paid,'customer_id',p_customer_id),p_snapshot,p_paid,p_customer_id,
   case when v_reason='' then 'syncing' else 'conflict' end,v_reason)
 on conflict(store_id,idempotency_key) do nothing
 returning id into v_id;
 if v_id is null then
  select * into v_existing from public.offline_sales where store_id=v_store and idempotency_key=p_idempotency_key for update;
  if v_existing.cashier_id<>auth.uid() or v_existing.branch_id<>p_branch_id then raise exception 'Kunci transaksi tidak cocok' using errcode='42501'; end if;
  if v_existing.status<>'queued' then
   return jsonb_build_object('id',v_existing.id,'status',v_existing.status,'sale_id',v_existing.sale_id,'reason',v_existing.conflict_reason);
  end if;
  update public.offline_sales set status='syncing',conflict_reason='',updated_at=now() where id=v_existing.id;
  v_id:=v_existing.id;
 end if;
 if v_reason<>'' then
  update public.offline_sales set status='conflict',conflict_reason=v_reason,updated_at=now() where id=v_id;
  return jsonb_build_object('id',v_id,'status','conflict','reason',v_reason);
 end if;

 perform set_config('app.branch_id',p_branch_id::text,true);
 for v_item in select (x.value->>'product_id')::uuid product_id,sum((x.value->>'qty')::integer)::integer qty
   from jsonb_array_elements(p_items) x(value) group by (x.value->>'product_id')::uuid order by (x.value->>'product_id')::uuid
 loop
  select * into v_product from public.products where id=v_item.product_id and store_id=v_store and branch_id=p_branch_id for update;
  if not found then v_reason:='Produk tidak tersedia pada cabang transaksi.'; exit; end if;
  select z.value into v_snap from jsonb_array_elements(coalesce(p_snapshot->'items','[]'::jsonb)) z(value)
    where z.value->>'product_id'=v_item.product_id::text limit 1;
  if v_snap is null or v_product.active is false or v_product.name<>coalesce(v_snap->>'name','')
    or v_product.sku<>coalesce(v_snap->>'sku','') or v_product.price<>coalesce((v_snap->>'price')::numeric,-1) then
   v_reason:='Data produk atau harga berubah sejak transaksi dibuat; perlu pemeriksaan admin.'; exit;
  end if;
  if v_product.stock<v_item.qty then v_reason:='Stok cabang tidak mencukupi saat sinkronisasi; perlu keputusan admin.'; exit; end if;
 end loop;
 if v_reason<>'' then
  update public.offline_sales set status='conflict',conflict_reason=v_reason,updated_at=now() where id=v_id;
  insert into public.activity_logs(store_id,branch_id,user_id,action,detail)
  values(v_store,p_branch_id,auth.uid(),'offline_sale_conflict',jsonb_build_object('offline_sale_id',v_id,'reason',v_reason));
  return jsonb_build_object('id',v_id,'status','conflict','reason',v_reason);
 end if;

 begin
  v_sale:=public.create_sale(p_items,p_paid,'tunai',v_store,p_idempotency_key,p_customer_id);
  if (select total from public.sales where id=v_sale) <> coalesce((p_snapshot->>'total')::numeric,-1) then raise exception 'Total transaksi berubah sejak transaksi offline dibuat; perlu pemeriksaan admin.'; end if;
  update public.offline_sales set status='synced',sale_id=v_sale,conflict_reason='',synced_at=now(),updated_at=now() where id=v_id;
  insert into public.activity_logs(store_id,branch_id,user_id,action,detail)
  values(v_store,p_branch_id,auth.uid(),'offline_sale_synced',jsonb_build_object('offline_sale_id',v_id,'sale_id',v_sale));
  return jsonb_build_object('id',v_id,'status','synced','sale_id',v_sale);
 exception when others then
  get stacked diagnostics v_reason=message_text;
  update public.offline_sales set status=case when v_reason ilike '%stok%' or v_reason ilike '%shift%' or v_reason ilike '%berubah%' then 'conflict' else 'failed' end,
    conflict_reason=left(v_reason,500),updated_at=now() where id=v_id;
  insert into public.activity_logs(store_id,branch_id,user_id,action,detail)
  values(v_store,p_branch_id,auth.uid(),'offline_sale_sync_failed',jsonb_build_object('offline_sale_id',v_id,'reason',left(v_reason,500)));
  return jsonb_build_object('id',v_id,'status',case when v_reason ilike '%stok%' or v_reason ilike '%shift%' then 'conflict' else 'failed' end,'reason',left(v_reason,500));
 end;
end; $$;
revoke all on function public.sync_offline_cash_sale(uuid,uuid,uuid,jsonb,numeric,uuid,jsonb,timestamptz) from public,anon;
grant execute on function public.sync_offline_cash_sale(uuid,uuid,uuid,jsonb,numeric,uuid,jsonb,timestamptz) to authenticated;

create or replace function public.resolve_offline_sale_conflict(p_offline_sale_id uuid,p_action text,p_note text default '')
returns void language plpgsql security definer set search_path=''
as $$
declare v_row public.offline_sales%rowtype;
begin
 if auth.uid() is null or p_action not in('retry','reject') then raise exception 'Resolusi tidak valid'; end if;
 select * into v_row from public.offline_sales where id=p_offline_sale_id for update;
 if not found or not private.user_can_access_branch(v_row.branch_id,true) then raise exception 'Transaksi tidak ditemukan atau akses ditolak' using errcode='42501'; end if;
 if v_row.status<>'conflict' then raise exception 'Hanya transaksi konflik yang dapat diselesaikan'; end if;
 update public.offline_sales set status=case when p_action='retry' then 'queued' else 'rejected' end,
  resolution_note=left(coalesce(p_note,''),500),resolved_by=auth.uid(),updated_at=now() where id=v_row.id;
 insert into public.activity_logs(store_id,branch_id,user_id,action,detail)
 values(v_row.store_id,v_row.branch_id,auth.uid(),'offline_sale_resolved',jsonb_build_object('offline_sale_id',v_row.id,'action',p_action,'note',left(coalesce(p_note,''),500)));
end; $$;
revoke all on function public.resolve_offline_sale_conflict(uuid,text,text) from public,anon;
grant execute on function public.resolve_offline_sale_conflict(uuid,text,text) to authenticated;
