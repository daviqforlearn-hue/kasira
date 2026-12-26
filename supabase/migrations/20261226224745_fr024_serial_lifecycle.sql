-- FR-024 serial lifecycle: enforce unit-level tracking across sales, returns and branch transfers.
alter table public.products add column if not exists track_serials boolean not null default false;
update public.products p set track_serials=true where exists(select 1 from public.product_serials ps where ps.product_id=p.id);
alter table public.product_serials add column if not exists reserved_from_status text;
alter table public.product_serials drop constraint if exists product_serials_status_check;
alter table public.product_serials add constraint product_serials_status_check check(status in ('in_stock','reserved','sold','warranty','returned','lost'));
alter table public.product_serials drop constraint if exists product_serials_sale_state;
alter table public.product_serials add constraint product_serials_sale_state check((status in ('sold','reserved') and sale_item_id is not null) or (status not in ('sold','reserved') and sale_item_id is null));
alter table public.product_serials drop constraint if exists product_serials_reserved_origin_check;
alter table public.product_serials add constraint product_serials_reserved_origin_check check((status='reserved' and reserved_from_status in ('in_stock','returned')) or (status<>'reserved' and reserved_from_status is null));

create table if not exists public.product_serial_events(
 id uuid primary key default gen_random_uuid(), store_id uuid not null references public.stores(id) on delete cascade,
 branch_id uuid not null references public.store_branches(id) on delete restrict,
 product_serial_id uuid not null references public.product_serials(id) on delete cascade,
 event_type text not null check(event_type in ('registered','status_changed','transferred')),
 from_status text,to_status text not null,from_branch_id uuid references public.store_branches(id) on delete set null,
 to_branch_id uuid references public.store_branches(id) on delete set null,
 from_product_id uuid references public.products(id) on delete set null,to_product_id uuid references public.products(id) on delete set null,
 actor_id uuid references auth.users(id) on delete set null,detail jsonb not null default '{}'::jsonb,created_at timestamptz not null default now()
);
create index if not exists product_serial_events_serial_created_idx on public.product_serial_events(product_serial_id,created_at desc);
create index if not exists product_serial_events_branch_created_idx on public.product_serial_events(store_id,branch_id,created_at desc);
create table if not exists public.sale_return_serials(
 sale_return_item_id uuid not null references public.sale_return_items(id) on delete cascade,
 serial_id uuid not null references public.product_serials(id) on delete restrict,
 status text not null default 'menunggu' check(status in ('menunggu','disetujui','ditolak')),
 created_at timestamptz not null default now(),resolved_at timestamptz,primary key(sale_return_item_id,serial_id)
);
create unique index if not exists sale_return_serials_active_unique on public.sale_return_serials(serial_id) where status in ('menunggu','disetujui');
create index if not exists sale_return_serials_serial_idx on public.sale_return_serials(serial_id);

create or replace function private.validate_product_serial()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_store uuid; v_branch uuid;
begin
 select p.store_id,p.branch_id into v_store,v_branch from public.products p where p.id=new.product_id;
 if v_store is null or v_store<>new.store_id or v_branch is null or v_branch<>new.branch_id then raise exception 'Produk serial tidak sesuai dengan toko atau cabang' using errcode='23514'; end if;
 new.serial_number:=btrim(new.serial_number); new.updated_at:=now(); return new;
end; $$;
revoke all on function private.validate_product_serial() from public,anon,authenticated;

create or replace function private.guard_product_serial_transition()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if old.status is distinct from new.status and not (
  (old.status in ('in_stock','returned') and new.status in ('reserved','sold','lost'))
  or (old.status='reserved' and new.status in ('sold','in_stock','returned'))
  or (old.status='sold' and new.status in ('returned','warranty'))
  or (old.status='warranty' and new.status in ('returned','lost'))
 ) then raise exception 'Perubahan status nomor seri tidak diizinkan: % -> %',old.status,new.status using errcode='23514'; end if;
 return new;
end; $$;
revoke all on function private.guard_product_serial_transition() from public,anon,authenticated;
drop trigger if exists guard_product_serial_transition on public.product_serials;
create trigger guard_product_serial_transition before update of status on public.product_serials for each row execute function private.guard_product_serial_transition();

create or replace function private.log_product_serial_event()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_type text; v_from text;
begin
 if tg_op='INSERT' then v_type:='registered'; v_from:=null;
 elsif old.status is distinct from new.status then v_type:='status_changed'; v_from:=old.status;
 elsif old.branch_id is distinct from new.branch_id or old.product_id is distinct from new.product_id then v_type:='transferred'; v_from:=old.status;
 else return new; end if;
 insert into public.product_serial_events(store_id,branch_id,product_serial_id,event_type,from_status,to_status,from_branch_id,to_branch_id,from_product_id,to_product_id,actor_id,detail)
 values(new.store_id,new.branch_id,new.id,v_type,v_from,new.status,
  case when tg_op='INSERT' then null else old.branch_id end,new.branch_id,
  case when tg_op='INSERT' then null else old.product_id end,new.product_id,auth.uid(),
  jsonb_build_object('serial_number',new.serial_number,'sale_item_id',new.sale_item_id));
 return new;
end; $$;
revoke all on function private.log_product_serial_event() from public,anon,authenticated;
drop trigger if exists product_serial_event_log on public.product_serials;
create trigger product_serial_event_log after insert or update of status,branch_id,product_id on public.product_serials for each row execute function private.log_product_serial_event();

create or replace function private.assign_serials_to_sale_item()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_product public.products%rowtype; v_sale_status text; v_assigned integer:=0;
begin
 if new.product_id is null then return new; end if;
 select p.* into v_product from public.products p where p.id=new.product_id;
 if not found or not v_product.track_serials then return new; end if;
 select s.status into v_sale_status from public.sales s where s.id=new.sale_id and s.store_id=v_product.store_id and s.branch_id=v_product.branch_id;
 if not found or v_sale_status not in ('selesai','menunggu_pembayaran') then raise exception 'Produk serial tidak sesuai dengan cabang transaksi'; end if;
 if v_sale_status='menunggu_pembayaran' then
  with picked as (select ps.id,ps.status previous_status from public.product_serials ps
   where ps.store_id=v_product.store_id and ps.branch_id=v_product.branch_id and ps.product_id=v_product.id and ps.status in ('in_stock','returned')
   order by ps.created_at,ps.id limit new.qty for update skip locked)
  update public.product_serials ps set status='reserved',sale_item_id=new.id,reserved_from_status=picked.previous_status from picked where ps.id=picked.id;
 else
  with picked as (select ps.id from public.product_serials ps
   where ps.store_id=v_product.store_id and ps.branch_id=v_product.branch_id and ps.product_id=v_product.id and ps.status in ('in_stock','returned')
   order by ps.created_at,ps.id limit new.qty for update skip locked)
  update public.product_serials ps set status='sold',sale_item_id=new.id,reserved_from_status=null,
   warranty_starts_at=coalesce(ps.warranty_starts_at,current_date),
   warranty_ends_at=case when ps.warranty_ends_at is not null then ps.warranty_ends_at
    when v_product.warranty_months is not null then coalesce(ps.warranty_starts_at,current_date)+make_interval(months=>v_product.warranty_months) else null end
  from picked where ps.id=picked.id;
 end if;
 get diagnostics v_assigned=row_count;
 if v_assigned<>new.qty then raise exception 'Nomor seri untuk % tidak mencukupi. Dibutuhkan %, tersedia %',v_product.name,new.qty,v_assigned using errcode='23514'; end if;
 return new;
end; $$;
revoke all on function private.assign_serials_to_sale_item() from public,anon,authenticated;
drop trigger if exists assign_serials_to_sale_item on public.sale_items;
create trigger assign_serials_to_sale_item after insert on public.sale_items for each row execute function private.assign_serials_to_sale_item();

create or replace function private.sync_reserved_serials_with_sale_status()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if old.status='menunggu_pembayaran' and new.status='selesai' then
  update public.product_serials ps set status='sold',reserved_from_status=null,warranty_starts_at=coalesce(ps.warranty_starts_at,current_date),
   warranty_ends_at=case when ps.warranty_ends_at is not null then ps.warranty_ends_at when p.warranty_months is not null then coalesce(ps.warranty_starts_at,current_date)+make_interval(months=>p.warranty_months) else null end
  from public.sale_items si join public.products p on p.id=si.product_id where si.sale_id=new.id and ps.sale_item_id=si.id and ps.status='reserved';
 elsif old.status='menunggu_pembayaran' and new.status='dibatalkan' then
  update public.product_serials ps set status=coalesce(ps.reserved_from_status,'in_stock'),sale_item_id=null,reserved_from_status=null
  from public.sale_items si where si.sale_id=new.id and ps.sale_item_id=si.id and ps.status='reserved';
 end if; return new;
end; $$;
revoke all on function private.sync_reserved_serials_with_sale_status() from public,anon,authenticated;
drop trigger if exists sync_reserved_serials_with_sale_status on public.sales;
create trigger sync_reserved_serials_with_sale_status after update of status on public.sales for each row execute function private.sync_reserved_serials_with_sale_status();

create or replace function private.sync_returned_serials()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if old.status='menunggu' and new.status in ('disetujui','ditolak') then
  if new.status='disetujui' then
   update public.product_serials ps set status=case when ri.condition='layak_jual' then 'returned' else 'warranty' end,sale_item_id=null,reserved_from_status=null
   from public.sale_return_serials srs join public.sale_return_items ri on ri.id=srs.sale_return_item_id
   where ri.sale_return_id=new.id and srs.serial_id=ps.id and srs.status='menunggu';
  end if;
  update public.sale_return_serials srs set status=new.status,resolved_at=now()
  from public.sale_return_items ri where ri.id=srs.sale_return_item_id and ri.sale_return_id=new.id and srs.status='menunggu';
 end if; return new;
end; $$;
revoke all on function private.sync_returned_serials() from public,anon,authenticated;
drop trigger if exists sync_returned_serials on public.sale_returns;
create trigger sync_returned_serials after update of status on public.sale_returns for each row execute function private.sync_returned_serials();

create or replace function private.move_serials_with_inventory_transfer()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_source_track boolean; v_destination_track boolean; v_moved integer:=0;
begin
 select track_serials into v_source_track from public.products where id=new.source_product_id and store_id=new.store_id;
 select track_serials into v_destination_track from public.products where id=new.destination_product_id and store_id=new.store_id;
 if coalesce(v_source_track,false) is distinct from coalesce(v_destination_track,false) then raise exception 'Pelacakan serial harus sama pada produk sumber dan tujuan'; end if;
 if not coalesce(v_source_track,false) then return new; end if;
 with picked as (select ps.id from public.product_serials ps where ps.store_id=new.store_id and ps.branch_id=new.source_branch_id
  and ps.product_id=new.source_product_id and ps.status in ('in_stock','returned') order by ps.created_at,ps.id limit new.quantity for update skip locked)
 update public.product_serials ps set branch_id=new.destination_branch_id,product_id=new.destination_product_id from picked where ps.id=picked.id;
 get diagnostics v_moved=row_count;
 if v_moved<>new.quantity then raise exception 'Nomor seri cabang sumber tidak mencukupi. Dibutuhkan %, tersedia %',new.quantity,v_moved using errcode='23514'; end if;
 return new;
end; $$;
revoke all on function private.move_serials_with_inventory_transfer() from public,anon,authenticated;
drop trigger if exists move_serials_with_inventory_transfer on public.inventory_transfers;
create trigger move_serials_with_inventory_transfer after insert on public.inventory_transfers for each row execute function private.move_serials_with_inventory_transfer();

create or replace function private.request_sale_return_with_serials_internal(p_sale_id uuid,p_items jsonb,p_reason text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_return_id uuid; v_entry jsonb; v_sale_item public.sale_items%rowtype; v_product public.products%rowtype; v_return_item uuid; v_ids uuid[]; v_count integer; v_distinct integer;
begin
 if auth.uid() is null then raise exception 'Sesi tidak valid' using errcode='28000'; end if;
 v_return_id:=public.request_sale_return(p_sale_id,p_items,p_reason);
 for v_entry in select value from jsonb_array_elements(p_items) loop
  select * into v_sale_item from public.sale_items where id=(v_entry->>'sale_item_id')::uuid and sale_id=p_sale_id;
  if not found then raise exception 'Barang retur tidak ditemukan'; end if;
  if v_sale_item.product_id is null then continue; end if;
  select * into v_product from public.products where id=v_sale_item.product_id;
  if not found then continue; end if;
  select id into v_return_item from public.sale_return_items where sale_return_id=v_return_id and sale_item_id=v_sale_item.id;
  if not v_product.track_serials then
   if jsonb_typeof(v_entry->'serial_ids')='array' and jsonb_array_length(v_entry->'serial_ids')>0 then raise exception 'Barang ini tidak menggunakan pelacakan serial'; end if;
   continue;
  end if;
  if jsonb_typeof(v_entry->'serial_ids')<>'array' or jsonb_array_length(v_entry->'serial_ids')<>(v_entry->>'quantity')::integer then raise exception 'Pilih nomor seri yang benar sesuai jumlah barang retur'; end if;
  if exists(select 1 from jsonb_array_elements(v_entry->'serial_ids') x(value) where coalesce(x.value#>>'{}','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then raise exception 'Identitas nomor seri retur tidak valid'; end if;
  select array_agg((x.value#>>'{}')::uuid),count(*),count(distinct (x.value#>>'{}')::uuid) into v_ids,v_count,v_distinct from jsonb_array_elements(v_entry->'serial_ids') x(value);
  if v_count<>v_distinct then raise exception 'Nomor seri yang sama tidak boleh dipilih dua kali'; end if;
  if (select count(*) from public.product_serials ps join public.sales s on s.id=p_sale_id where ps.id=any(v_ids) and ps.store_id=s.store_id and ps.branch_id=s.branch_id and ps.product_id=v_product.id and ps.status='sold' and ps.sale_item_id=v_sale_item.id)<>v_count then raise exception 'Nomor seri tidak sesuai dengan barang atau transaksi ini'; end if;
  insert into public.sale_return_serials(sale_return_item_id,serial_id) select v_return_item,unnest(v_ids);
 end loop; return v_return_id;
end; $$;
revoke all on function private.request_sale_return_with_serials_internal(uuid,jsonb,text) from public,anon,authenticated;
grant execute on function private.request_sale_return_with_serials_internal(uuid,jsonb,text) to authenticated;
create or replace function public.request_sale_return_with_serials(p_sale_id uuid,p_items jsonb,p_reason text)
returns uuid language sql security invoker set search_path='' as $$ select private.request_sale_return_with_serials_internal(p_sale_id,p_items,p_reason); $$;
revoke all on function public.request_sale_return_with_serials(uuid,jsonb,text) from public,anon;
grant execute on function public.request_sale_return_with_serials(uuid,jsonb,text) to authenticated;
revoke execute on function public.request_sale_return(uuid,jsonb,text) from authenticated;

alter table public.product_serial_events enable row level security;
drop policy if exists product_serial_events_manager_read on public.product_serial_events;
create policy product_serial_events_manager_read on public.product_serial_events for select to authenticated
using(store_id in (select private.manager_store_ids()) and private.user_can_access_branch(branch_id,true));
revoke all on table public.product_serial_events from public,anon;
grant select on table public.product_serial_events to authenticated;
alter table public.sale_return_serials enable row level security;
revoke all on table public.sale_return_serials from public,anon,authenticated;
drop policy if exists product_serials_branch_scope on public.product_serials;
create policy product_serials_branch_scope on public.product_serials as restrictive for all to authenticated
using(private.user_can_access_branch(branch_id,false)) with check(private.user_can_access_branch(branch_id,false));

create or replace function private.guard_disable_serial_tracking()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if old.track_serials and not new.track_serials and exists(select 1 from public.product_serials ps where ps.product_id=old.id) then raise exception 'Pelacakan serial tidak dapat dimatikan setelah nomor seri terdaftar'; end if;
 return new;
end; $$;
revoke all on function private.guard_disable_serial_tracking() from public,anon,authenticated;
drop trigger if exists guard_disable_serial_tracking on public.products;
create trigger guard_disable_serial_tracking before update of track_serials on public.products for each row execute function private.guard_disable_serial_tracking();
