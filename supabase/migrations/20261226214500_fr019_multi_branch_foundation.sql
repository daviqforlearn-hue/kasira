-- FR-019: branch isolation foundation, safe legacy backfill, branch-scoped catalog and transfers.
create table if not exists public.store_branches (
 id uuid primary key default gen_random_uuid(), store_id uuid not null references public.stores(id) on delete cascade,
 code text not null, name text not null, address text not null default '', is_primary boolean not null default false,
 active boolean not null default true, created_at timestamptz not null default now(), unique(id,store_id), unique(store_id,code),
 check(char_length(btrim(name)) between 1 and 100), check(code ~ '^[A-Z0-9_-]{2,20}$'));
create unique index if not exists store_branches_one_primary_uidx on public.store_branches(store_id) where is_primary;
create index if not exists store_branches_store_active_idx on public.store_branches(store_id,active);
create table if not exists public.branch_members (
 id uuid primary key default gen_random_uuid(), branch_id uuid not null, store_id uuid not null,
 user_id uuid not null references auth.users(id) on delete cascade, role text not null check(role in ('admin','kasir')),
 active boolean not null default true, created_at timestamptz not null default now(), unique(branch_id,user_id),
 foreign key(branch_id,store_id) references public.store_branches(id,store_id) on delete cascade);
create index if not exists branch_members_user_active_idx on public.branch_members(user_id,active,branch_id);
create table if not exists public.user_branch_preferences (
 user_id uuid not null references auth.users(id) on delete cascade, store_id uuid not null references public.stores(id) on delete cascade,
 branch_id uuid not null, updated_at timestamptz not null default now(), primary key(user_id,store_id),
 foreign key(branch_id,store_id) references public.store_branches(id,store_id) on delete cascade);
insert into public.store_branches(store_id,code,name,is_primary)
select s.id,'PUSAT','Cabang Utama',true from public.stores s
where not exists(select 1 from public.store_branches b where b.store_id=s.id);
insert into public.branch_members(branch_id,store_id,user_id,role,active)
select b.id,m.store_id,m.user_id,m.role,m.active from public.store_branches b
join public.store_members m on m.store_id=b.store_id where b.is_primary
on conflict(branch_id,user_id) do nothing;

create or replace function private.user_can_access_branch(p_branch_id uuid,p_manager boolean default false)
returns boolean language sql stable security definer set search_path=''
as $$
 select exists(select 1 from public.store_branches b join public.stores s on s.id=b.store_id
 where b.id=p_branch_id and b.active and (s.owner_id=(select auth.uid()) or exists(
 select 1 from public.branch_members bm where bm.branch_id=b.id and bm.user_id=(select auth.uid())
 and bm.active and (not p_manager or bm.role='admin'))));
$$;
revoke all on function private.user_can_access_branch(uuid,boolean) from public,anon;
grant execute on function private.user_can_access_branch(uuid,boolean) to authenticated;
create or replace function private.current_branch_id(p_store_id uuid)
returns uuid language plpgsql stable security definer set search_path=''
as $$
declare v_branch uuid;
begin
 select p.branch_id into v_branch from public.user_branch_preferences p
 join public.store_branches b on b.id=p.branch_id and b.store_id=p.store_id and b.active
 where p.user_id=(select auth.uid()) and p.store_id=p_store_id
 and private.user_can_access_branch(p.branch_id,false);
 if v_branch is not null then return v_branch; end if;
 select b.id into v_branch from public.store_branches b where b.store_id=p_store_id and b.is_primary and b.active;
 return v_branch;
end; $$;
revoke all on function private.current_branch_id(uuid) from public,anon;
grant execute on function private.current_branch_id(uuid) to authenticated;

do $$
declare t text;
begin
 foreach t in array array['activity_logs','cashier_shift_movements','cashier_shifts','customers','inventory_movements',
 'product_categories','product_serials','products','promotion_events','rental_assets','rental_bookings',
 'rental_maintenance','rental_payments','rental_refunds','sale_receipt_shares','sale_returns','sales'] loop
  execute format('alter table public.%I add column if not exists branch_id uuid',t);
  execute format('update public.%I x set branch_id=b.id from public.store_branches b where x.store_id=b.store_id and b.is_primary and x.branch_id is null',t);
  execute format('alter table public.%I alter column branch_id set not null',t);
  execute format('alter table public.%I add constraint %I foreign key(branch_id,store_id) references public.store_branches(id,store_id) on delete restrict',t,t||'_branch_store_fkey');
  execute format('create index if not exists %I on public.%I(branch_id)',t||'_branch_idx',t);
  execute format('create policy %I on public.%I as restrictive for all to authenticated using(private.user_can_access_branch(branch_id,false)) with check(private.user_can_access_branch(branch_id,false))',t||'_branch_scope',t);
 end loop;
end $$;
create or replace function private.assign_current_branch()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if new.branch_id is null then new.branch_id:=private.current_branch_id(new.store_id); end if;
 if new.branch_id is null or not exists(select 1 from public.store_branches b where b.id=new.branch_id and b.store_id=new.store_id and b.active)
 then raise exception 'Cabang tidak valid' using errcode='42501'; end if;
 if auth.uid() is not null and not private.user_can_access_branch(new.branch_id,false)
 then raise exception 'Cabang tidak dapat diakses' using errcode='42501'; end if;
 return new;
end; $$;
revoke all on function private.assign_current_branch() from public,anon,authenticated;
do $$
declare t text;
begin
 foreach t in array array['activity_logs','cashier_shift_movements','cashier_shifts','customers','inventory_movements',
 'product_categories','product_serials','products','promotion_events','rental_assets','rental_bookings',
 'rental_maintenance','rental_payments','rental_refunds','sale_receipt_shares','sale_returns','sales'] loop
  execute format('create trigger %I before insert on public.%I for each row execute function private.assign_current_branch()',t||'_assign_branch',t);
 end loop;
end $$;

alter table public.products drop constraint if exists products_store_id_sku_key;
drop index if exists public.products_store_normalized_sku_uidx;
create unique index if not exists products_branch_normalized_sku_uidx on public.products(branch_id,lower(btrim(sku))) where btrim(sku)<>'';
drop index if exists public.product_categories_store_name_uidx;
create unique index if not exists product_categories_branch_name_uidx on public.product_categories(branch_id,lower(btrim(name)));
create unique index if not exists product_categories_id_store_branch_uidx on public.product_categories(id,store_id,branch_id);
alter table public.products drop constraint if exists products_category_id_fkey;
alter table public.products add constraint products_category_branch_fkey
 foreign key(category_id,store_id,branch_id) references public.product_categories(id,store_id,branch_id) on delete set null(category_id);

create table if not exists public.inventory_transfers (
 id uuid primary key default gen_random_uuid(), store_id uuid not null references public.stores(id) on delete cascade,
 source_branch_id uuid not null, destination_branch_id uuid not null,
 source_product_id uuid not null references public.products(id) on delete restrict,
 destination_product_id uuid not null references public.products(id) on delete restrict,
 quantity integer not null check(quantity>0), status text not null default 'completed' check(status in('completed','cancelled')),
 note text not null default '', created_by uuid not null references auth.users(id), created_at timestamptz not null default now(),
 foreign key(source_branch_id,store_id) references public.store_branches(id,store_id),
 foreign key(destination_branch_id,store_id) references public.store_branches(id,store_id), check(source_branch_id<>destination_branch_id));
alter table public.inventory_transfers enable row level security;
create policy inventory_transfers_branch_read on public.inventory_transfers for select to authenticated
using(private.user_can_access_branch(source_branch_id,false) and private.user_can_access_branch(destination_branch_id,false));
create policy inventory_transfers_branch_insert on public.inventory_transfers for insert to authenticated
with check(private.user_can_access_branch(source_branch_id,true) and private.user_can_access_branch(destination_branch_id,true) and created_by=(select auth.uid()));
revoke all on public.inventory_transfers from anon,authenticated;
grant select,insert on public.inventory_transfers to authenticated;

create or replace function public.create_inventory_transfer(p_source_product_id uuid,p_destination_product_id uuid,p_quantity integer,p_note text default '')
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_src public.products%rowtype; v_dst public.products%rowtype; v_id uuid;
begin
 if auth.uid() is null or p_quantity is null or p_quantity<1 or p_quantity>1000000 then raise exception 'Permintaan transfer tidak valid'; end if;
 perform 1 from public.products where id in(p_source_product_id,p_destination_product_id) order by id for update;
 select * into v_src from public.products where id=p_source_product_id;
 select * into v_dst from public.products where id=p_destination_product_id;
 if v_src.id is null or v_dst.id is null or v_src.store_id<>v_dst.store_id or v_src.branch_id=v_dst.branch_id
 or v_src.sku<>v_dst.sku or not private.user_can_access_branch(v_src.branch_id,true)
 or not private.user_can_access_branch(v_dst.branch_id,true) then raise exception 'Produk atau hak akses cabang tidak valid' using errcode='42501'; end if;
 if v_src.stock<p_quantity then raise exception 'Stok cabang asal tidak mencukupi'; end if;
 update public.products set stock=stock-p_quantity where id=v_src.id;
 update public.products set stock=stock+p_quantity where id=v_dst.id;
 insert into public.inventory_transfers(store_id,source_branch_id,destination_branch_id,source_product_id,destination_product_id,quantity,note,created_by)
 values(v_src.store_id,v_src.branch_id,v_dst.branch_id,v_src.id,v_dst.id,p_quantity,left(coalesce(p_note,''),250),auth.uid()) returning id into v_id;
 insert into public.inventory_movements(store_id,branch_id,product_id,product_name,user_id,movement_type,quantity,stock_before,stock_after,reference_id,note)
 values(v_src.store_id,v_src.branch_id,v_src.id,v_src.name,auth.uid(),'transfer_out',p_quantity,v_src.stock,v_src.stock-p_quantity,v_id,'Transfer ke cabang'),
 (v_dst.store_id,v_dst.branch_id,v_dst.id,v_dst.name,auth.uid(),'transfer_in',p_quantity,v_dst.stock,v_dst.stock+p_quantity,v_id,'Transfer dari cabang');
 return v_id;
end; $$;
revoke all on function public.create_inventory_transfer(uuid,uuid,integer,text) from public,anon;
grant execute on function public.create_inventory_transfer(uuid,uuid,integer,text) to authenticated;

create or replace function public.create_store_branch(p_code text,p_name text,p_address text default '')
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_store uuid; v_plan text; v_count integer; v_id uuid;
begin
 select s.id,s.plan into v_store,v_plan from public.stores s where s.owner_id=auth.uid() for update;
 if v_store is null then raise exception 'Hanya pemilik toko yang dapat menambah cabang' using errcode='42501'; end if;
 select count(*) into v_count from public.store_branches where store_id=v_store and active;
 if v_plan<>'multi' then raise exception 'Paket Multi-Cabang diperlukan'; end if;
 if v_count>=5 then raise exception 'Maksimal 5 cabang untuk paket Multi'; end if;
 if p_code is null or p_code !~ '^[A-Za-z0-9_-]{2,20}$' or p_name is null or char_length(btrim(p_name)) not between 1 and 100 then raise exception 'Kode atau nama cabang tidak valid'; end if;
 insert into public.store_branches(store_id,code,name,address,is_primary) values(v_store,upper(p_code),btrim(p_name),left(coalesce(p_address,''),250),false) returning id into v_id;
 return v_id;
end; $$;
revoke all on function public.create_store_branch(text,text,text) from public,anon;
grant execute on function public.create_store_branch(text,text,text) to authenticated;

create or replace function public.set_active_branch(p_branch_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare v_store uuid;
begin
 select store_id into v_store from public.store_branches where id=p_branch_id and active and private.user_can_access_branch(id,false);
 if v_store is null then raise exception 'Cabang tidak dapat diakses' using errcode='42501'; end if;
 insert into public.user_branch_preferences(user_id,store_id,branch_id,updated_at) values(auth.uid(),v_store,p_branch_id,now())
 on conflict(user_id,store_id) do update set branch_id=excluded.branch_id,updated_at=now();
end; $$;
revoke all on function public.set_active_branch(uuid) from public,anon;
grant execute on function public.set_active_branch(uuid) to authenticated;

alter table public.store_branches enable row level security;
alter table public.branch_members enable row level security;
alter table public.user_branch_preferences enable row level security;
create policy store_branches_member_read on public.store_branches for select to authenticated using(private.user_can_access_branch(id,false));
create policy branch_members_self_or_manager_read on public.branch_members for select to authenticated using(user_id=(select auth.uid()) or private.user_can_access_branch(branch_id,true));
create policy branch_members_manager_insert on public.branch_members for insert to authenticated with check(private.user_can_access_branch(branch_id,true));
create policy branch_members_manager_update on public.branch_members for update to authenticated using(private.user_can_access_branch(branch_id,true)) with check(private.user_can_access_branch(branch_id,true));
create policy branch_members_manager_delete on public.branch_members for delete to authenticated using(private.user_can_access_branch(branch_id,true));
create policy user_branch_preferences_self on public.user_branch_preferences for all to authenticated
using(user_id=(select auth.uid()) and private.user_can_access_branch(branch_id,false))
with check(user_id=(select auth.uid()) and private.user_can_access_branch(branch_id,false));
revoke all on public.store_branches,public.branch_members,public.user_branch_preferences from anon,authenticated;
grant select on public.store_branches,public.branch_members to authenticated;
grant select,insert,update,delete on public.branch_members,public.user_branch_preferences to authenticated;
