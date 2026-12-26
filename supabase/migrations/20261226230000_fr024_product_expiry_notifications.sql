create table if not exists public.notifications(
 id uuid primary key default gen_random_uuid(),
 store_id uuid not null references public.stores(id) on delete cascade,
 branch_id uuid not null references public.store_branches(id) on delete cascade,
 recipient_id uuid not null references auth.users(id) on delete cascade,
 category text not null check(category in ('product_expiry','system')),
 title text not null,
 body text not null,
 entity_type text,
 entity_id uuid,
 dedupe_key text not null,
 read_at timestamptz,
 created_at timestamptz not null default now(),
 unique(recipient_id,dedupe_key)
);
create index if not exists notifications_recipient_unread_idx
 on public.notifications(recipient_id,created_at desc) where read_at is null;
create index if not exists notifications_store_branch_idx
 on public.notifications(store_id,branch_id,created_at desc);

alter table public.notifications enable row level security;
drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own on public.notifications
for select to authenticated
using (
 recipient_id=auth.uid()
 and (
  store_id in (select private.member_store_ids())
  or exists(select 1 from public.stores s where s.id=notifications.store_id and s.owner_id=auth.uid())
 )
);
drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications
for update to authenticated
using (
 recipient_id=auth.uid()
 and (
  store_id in (select private.member_store_ids())
  or exists(select 1 from public.stores s where s.id=notifications.store_id and s.owner_id=auth.uid())
 )
)
with check (
 recipient_id=auth.uid()
 and (
  store_id in (select private.member_store_ids())
  or exists(select 1 from public.stores s where s.id=notifications.store_id and s.owner_id=auth.uid())
 )
);
revoke all on table public.notifications from public,anon,authenticated;
grant select on table public.notifications to authenticated;
grant update(read_at) on table public.notifications to authenticated;

create or replace function private.generate_product_expiry_notifications()
returns integer language plpgsql security definer set search_path=''
as $$
declare
 v_product record; v_recipient uuid; v_bucket text; v_title text; v_body text;
 v_created integer:=0;
begin
 for v_product in
  select p.id,p.store_id,p.branch_id,p.name,p.expiry_date,p.stock,b.name branch_name
  from public.products p join public.store_branches b on b.id=p.branch_id
  where p.active and b.active and p.stock>0 and p.expiry_date is not null
    and p.expiry_date<=current_date+30
 loop
  v_bucket:=case when v_product.expiry_date<current_date then 'expired'
    when v_product.expiry_date<=current_date+7 then '7_days' else '30_days' end;
  v_title:=case v_bucket when 'expired' then 'Produk kedaluwarsa' when '7_days' then 'Produk segera kedaluwarsa' else 'Peringatan kedaluwarsa produk' end;
  v_body:=format('%s di %s memiliki stok %s dan tanggal kedaluwarsa %s.',
    v_product.name,v_product.branch_name,v_product.stock,to_char(v_product.expiry_date,'DD Mon YYYY'));
  for v_recipient in
   select s.owner_id from public.stores s where s.id=v_product.store_id
   union
   select sm.user_id
   from public.store_members sm
   join public.branch_members bm on bm.store_id=sm.store_id and bm.user_id=sm.user_id
   where sm.store_id=v_product.store_id and sm.active and sm.role='admin'
     and bm.branch_id=v_product.branch_id and bm.active
  loop
   insert into public.notifications(store_id,branch_id,recipient_id,category,title,body,entity_type,entity_id,dedupe_key)
   values(v_product.store_id,v_product.branch_id,v_recipient,'product_expiry',v_title,v_body,'product',v_product.id,
     'expiry:'||v_product.id::text||':'||v_product.expiry_date::text||':'||v_bucket)
   on conflict(recipient_id,dedupe_key) do nothing;
   if found then v_created:=v_created+1; end if;
  end loop;
 end loop;
 return v_created;
end; $$;
revoke all on function private.generate_product_expiry_notifications() from public,anon,authenticated;

do $$
declare v_job record;
begin
 for v_job in select jobid from cron.job where jobname='kasira-product-expiry-notifications' loop
  perform cron.unschedule(v_job.jobid);
 end loop;
 perform cron.schedule('kasira-product-expiry-notifications','0 2 * * *','select private.generate_product_expiry_notifications();');
end;
$$;