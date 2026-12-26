-- A serial may be sold again after a completed return; only pending claims reserve it.
drop index if exists public.sale_return_serials_active_unique;
create unique index if not exists sale_return_serials_pending_unique
on public.sale_return_serials(serial_id)
where status='menunggu';