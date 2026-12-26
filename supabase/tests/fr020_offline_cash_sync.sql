begin;
do $$
begin
 if to_regclass('public.offline_sales') is null then raise exception 'offline_sales table missing'; end if;
 if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='offline_sales' and column_name='idempotency_key') then raise exception 'idempotency key missing'; end if;
 if not exists(select 1 from pg_proc where proname='sync_offline_cash_sale') then raise exception 'offline sync RPC missing'; end if;
 if not exists(select 1 from pg_proc where proname='resolve_offline_sale_conflict') then raise exception 'admin conflict resolution RPC missing'; end if;
 if not exists(select 1 from pg_policies where schemaname='public' and tablename='offline_sales' and policyname='offline_sales_branch_read') then raise exception 'offline RLS missing'; end if;
end $$;
rollback;