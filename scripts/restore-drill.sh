#!/usr/bin/env bash
set -euo pipefail

backup_file="${1:?Usage: scripts/restore-drill.sh /path/to/kasira.dump.age}"
: "${BACKUP_AGE_IDENTITY:?Set BACKUP_AGE_IDENTITY to the private age identity}"
: "${RECOVERY_DATABASE_URL:?Set RECOVERY_DATABASE_URL to a fresh isolated Supabase recovery project}"

command -v age >/dev/null
command -v pg_restore >/dev/null
command -v psql >/dev/null
test -s "$backup_file"

tmpdir="$(mktemp -d)"
trap 'rm -rf "$tmpdir"' EXIT
identity_file="$tmpdir/backup.agekey"
dump_file="$tmpdir/kasira.dump"
umask 077
printf '%s\n' "$BACKUP_AGE_IDENTITY" > "$identity_file"

age --decrypt --identity "$identity_file" --output "$dump_file" "$backup_file"
pg_restore --list "$dump_file" > "$tmpdir/contents.txt"
test -s "$tmpdir/contents.txt"

# Restore into a blank, isolated PostgreSQL database with compatible extensions. Never target Production.
psql "$RECOVERY_DATABASE_URL" --set ON_ERROR_STOP=1 <<'ROLES'
do $roles$
begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end
$roles$;
ROLES
pg_restore --no-owner --no-acl --single-transaction --exit-on-error --dbname="$RECOVERY_DATABASE_URL" "$dump_file"

psql "$RECOVERY_DATABASE_URL" --set ON_ERROR_STOP=1 <<'SQL'
do $restore$
begin
  if to_regclass('public.stores') is null
     or to_regclass('public.products') is null
     or to_regclass('public.sales') is null
     or to_regclass('public.store_branches') is null
     or to_regclass('public.offline_sales') is null then
    raise exception 'Required Kasira tables are missing after restore';
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='products') then
    raise exception 'Product RLS policies are missing after restore';
  end if;
  if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='create_sale') then
    raise exception 'Checkout RPC is missing after restore';
  end if;
end
$restore$;
select 'stores' as table_name,count(*) from public.stores
union all select 'products',count(*) from public.products
union all select 'sales',count(*) from public.sales
union all select 'branches',count(*) from public.store_branches;
SQL

echo "Restore drill passed. Isolated recovery database was not promoted or connected to Production."
