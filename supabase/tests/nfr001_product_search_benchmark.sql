-- NFR-001 Staging benchmark: 5,000 active products, transaction rolled back.
-- Run with the SQL editor/service role. The final ANALYZE restores stats after rollback.
begin;
create temp table kasira_perf_ctx (
  user_id uuid not null,
  email text not null,
  store_id uuid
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

insert into public.products(store_id,sku,name,price,cost,stock,min_stock,active)
select c.store_id,
       'PERF-'||lpad(g.n::text,5,'0'),
       case when g.n % 100 = 0 then 'Needle Performance Product '||g.n
            else 'Benchmark Product '||g.n end,
       1000,500,10,1,true
from kasira_perf_ctx c
cross join generate_series(1,5000) as g(n);

analyze public.products;

explain (analyze,buffers)
select id,sku,name,price,stock,min_stock,category_id
from public.products
where store_id=(select store_id from kasira_perf_ctx)
  and active=true
  and (name ilike '%Needle%' or sku ilike '%PERF-NEEDLE%')
order by name
limit 100;

rollback;
analyze public.products;
