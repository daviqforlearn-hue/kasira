-- Expose invoker wrappers only; keep privileged implementations in the non-API private schema.
alter function public.create_inventory_transfer(uuid,uuid,integer,text) set schema private;
alter function private.create_inventory_transfer(uuid,uuid,integer,text) rename to create_inventory_transfer_internal;
alter function public.create_store_branch(text,text,text) set schema private;
alter function private.create_store_branch(text,text,text) rename to create_store_branch_internal;
alter function public.set_active_branch(uuid) set schema private;
alter function private.set_active_branch(uuid) rename to set_active_branch_internal;
alter function public.sync_offline_cash_sale(uuid,uuid,uuid,jsonb,numeric,uuid,jsonb,timestamp with time zone) set schema private;
alter function private.sync_offline_cash_sale(uuid,uuid,uuid,jsonb,numeric,uuid,jsonb,timestamp with time zone) rename to sync_offline_cash_sale_internal;
alter function public.resolve_offline_sale_conflict(uuid,text,text) set schema private;
alter function private.resolve_offline_sale_conflict(uuid,text,text) rename to resolve_offline_sale_conflict_internal;

create function public.create_inventory_transfer(p_source_product_id uuid,p_destination_product_id uuid,p_quantity integer,p_note text default '')
returns uuid language sql security invoker set search_path=''
as $$ select private.create_inventory_transfer_internal(p_source_product_id,p_destination_product_id,p_quantity,p_note); $$;
create function public.create_store_branch(p_code text,p_name text,p_address text default '')
returns uuid language sql security invoker set search_path=''
as $$ select private.create_store_branch_internal(p_code,p_name,p_address); $$;
create function public.set_active_branch(p_branch_id uuid)
returns void language sql security invoker set search_path=''
as $$ select private.set_active_branch_internal(p_branch_id); $$;
create function public.sync_offline_cash_sale(p_idempotency_key uuid,p_branch_id uuid,p_shift_id uuid,p_items jsonb,p_paid numeric,p_customer_id uuid,p_snapshot jsonb,p_client_created_at timestamptz)
returns jsonb language sql security invoker set search_path=''
as $$ select private.sync_offline_cash_sale_internal(p_idempotency_key,p_branch_id,p_shift_id,p_items,p_paid,p_customer_id,p_snapshot,p_client_created_at); $$;
create function public.resolve_offline_sale_conflict(p_offline_sale_id uuid,p_action text,p_note text default '')
returns void language sql security invoker set search_path=''
as $$ select private.resolve_offline_sale_conflict_internal(p_offline_sale_id,p_action,p_note); $$;

revoke all on function public.create_inventory_transfer(uuid,uuid,integer,text) from public,anon;
revoke all on function public.create_store_branch(text,text,text) from public,anon;
revoke all on function public.set_active_branch(uuid) from public,anon;
revoke all on function public.sync_offline_cash_sale(uuid,uuid,uuid,jsonb,numeric,uuid,jsonb,timestamp with time zone) from public,anon;
revoke all on function public.resolve_offline_sale_conflict(uuid,text,text) from public,anon;
grant execute on function public.create_inventory_transfer(uuid,uuid,integer,text) to authenticated;
grant execute on function public.create_store_branch(text,text,text) to authenticated;
grant execute on function public.set_active_branch(uuid) to authenticated;
grant execute on function public.sync_offline_cash_sale(uuid,uuid,uuid,jsonb,numeric,uuid,jsonb,timestamp with time zone) to authenticated;
grant execute on function public.resolve_offline_sale_conflict(uuid,text,text) to authenticated;

grant execute on function private.create_inventory_transfer_internal(uuid,uuid,integer,text) to authenticated;
grant execute on function private.create_store_branch_internal(text,text,text) to authenticated;
grant execute on function private.set_active_branch_internal(uuid) to authenticated;
grant execute on function private.sync_offline_cash_sale_internal(uuid,uuid,uuid,jsonb,numeric,uuid,jsonb,timestamp with time zone) to authenticated;
grant execute on function private.resolve_offline_sale_conflict_internal(uuid,text,text) to authenticated;
