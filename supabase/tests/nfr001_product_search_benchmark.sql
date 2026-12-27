-- NFR-001 Staging benchmark: 5,000 active products, 100 repeated exact POS-search queries.
-- Run with the SQL editor/service role. Fixtures are rolled back.
begin;
create temp table kasira_perf_ctx (
  user_id uuid not null,
  email text not null,
  store_id uuid,
  branch_id uuid
) on commit drop;

insert into kasira_perf_ctx(user_id,email)
values(gen_random_uuid(),'nfr001-'||gen_random_uuid()||'@example.invalid');

insert into auth.users(
  id,aud,role,email,encrypted_password,email_confirmed_at,
  raw_app_meta_data,raw_user_meta_data,created_at,updated_at
)
select user_id,'authenticated','authenticated',email,'',now(),'{}'::jsonb,
       '{"account_type":"pemilik","nama_toko":"NFR001 Perf Test"}'::jsonb,now(),now()
from kasira_perf_ctx;

update kasira_perf_ctx c
set store_id=(select s.id from public.stores s where s.owner_id=c.user_id);

update kasira_perf_ctx c
set branch_id=(select b.id from public.store_branches b where b.store_id=c.store_id and b.is_primary);

insert into public.products(store_id,branch_id,sku,name,price,cost,stock,min_stock,active)
select c.store_id,c.branch_id,
       'PERF-'||lpad(g.n::text,5,'0'),
       case when g.n % 50 = 0 then 'Needle Performance Product '||g.n
            else 'Benchmark Product '||g.n end,
       1000,500,10,1,true
from kasira_perf_ctx c
cross join generate_series(1,5000) as g(n);

analyze public.products;
create temp table kasira_search_times(ms double precision) on commit drop;

do $benchmark$
declare
  v_store uuid;
  v_branch uuid;
  v_started timestamptz;
  v_count integer;
  i integer;
begin
  select store_id,branch_id into v_store,v_branch from kasira_perf_ctx;
  for i in 1..100 loop
    v_started:=clock_timestamp();
    select count(*) into v_count from (
      select id,sku,name,price,stock,min_stock,category_id
      from public.products
      where store_id=v_store and branch_id=v_branch and active=true
        and (name ilike '%needle%' or sku ilike '%needle%')
      order by name
      limit 100
    ) matched;
    insert into kasira_search_times values(extract(epoch from clock_timestamp()-v_started)*1000);
  end loop;
end;
$benchmark$;

select count(*) as samples,
       round((percentile_cont(0.50) within group(order by ms))::numeric,3) as p50_ms,
       round((percentile_cont(0.95) within group(order by ms))::numeric,3) as p95_ms,
       round(max(ms)::numeric,3) as max_ms
from kasira_search_times;

explain (analyze,buffers)
select id,sku,name,price,stock,min_stock,category_id
from public.products
where store_id=(select store_id from kasira_perf_ctx)
  and branch_id=(select branch_id from kasira_perf_ctx)
  and active=true
  and (name ilike '%Needle%' or sku ilike '%Needle%')
order by name
limit 100;

rollback;
analyze public.products;
