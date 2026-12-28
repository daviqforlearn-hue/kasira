
create index sale_returns_shift_id_idx on public.sale_returns(shift_id);
create index sale_returns_requested_by_idx on public.sale_returns(requested_by);
create index sale_returns_approved_by_idx on public.sale_returns(approved_by);
create index sale_returns_refund_confirmed_by_idx on public.sale_returns(refund_confirmed_by);
create index sale_return_items_product_id_idx on public.sale_return_items(product_id);
