create or replace function public.create_receipt_share_atomic(
  p_store_id uuid,
  p_sale_id uuid,
  p_created_by uuid,
  p_token_hash text,
  p_expires_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_sale_id uuid;
  v_share_id uuid;
  v_active_count integer;
begin
  if p_store_id is null
     or p_sale_id is null
     or p_created_by is null
     or p_token_hash is null
     or p_token_hash !~ '^[0-9a-f]{64}$'
     or p_expires_at is null
     or p_expires_at <= now() then
    raise exception 'Invalid receipt share parameters';
  end if;

  -- Serialize share creation for the same sale so concurrent requests
  -- cannot exceed the five-active-link limit.
  select s.id
    into v_sale_id
    from public.sales s
   where s.id = p_sale_id
     and s.store_id = p_store_id
     and s.status <> 'menunggu_pembayaran'
   for update;

  if not found then
    raise exception 'Sale not found or not paid';
  end if;

  select count(*)::integer
    into v_active_count
    from public.sale_receipt_shares r
   where r.store_id = p_store_id
     and r.sale_id = p_sale_id
     and r.revoked_at is null
     and r.expires_at > now();

  if v_active_count >= 5 then
    raise exception using
      errcode = 'P0001',
      message = 'MAX_ACTIVE_RECEIPT_SHARES';
  end if;

  insert into public.sale_receipt_shares (
    store_id, sale_id, token_hash, created_by, expires_at
  )
  values (
    p_store_id, p_sale_id, p_token_hash, p_created_by, p_expires_at
  )
  returning id into v_share_id;

  return v_share_id;
end;
$function$;

revoke all on function public.create_receipt_share_atomic(uuid, uuid, uuid, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.create_receipt_share_atomic(uuid, uuid, uuid, text, timestamptz)
  to service_role;
