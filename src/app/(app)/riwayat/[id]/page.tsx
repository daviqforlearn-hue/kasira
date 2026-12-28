import { notFound } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { rupiah } from "@/lib/format";
import PrintButton from "@/components/print-button";
import ReceiptShareButton from "@/components/receipt-share-button";
import { getCurrentRole, getActiveBranchId } from "@/lib/auth-role";
import { adminClient } from "@/lib/supabase/admin";

const methodLabel: Record<string, string> = {
  tunai: "Tunai",
  transfer: "Transfer",
  qris: "QRIS",
  kartu: "Kartu",
};

export default async function StrukPage({ params }: { params: { id: string } }) {
  const supabase = createClient();
  const me = await getCurrentRole();
  if (!me || me.role === "pelanggan" || !me.storeId) notFound();
  const branchId = await getActiveBranchId(me.storeId, me.userId);
  const { data: sale } = await supabase
    .from("sales")
    .select("id, store_id, shift_id, subtotal, discount_amount, tax_rate, tax_amount, rounding_adjustment, customer_name, member_discount_percent, total, paid, change_amount, method, status, created_at, paid_at, print_count, sale_items(id, name, qty, price, subtotal, discount_amount, line_total, product_serials(serial_number, warranty_starts_at, warranty_ends_at))")
    .eq("id", params.id)
    .eq("branch_id", branchId ?? "")
    .maybeSingle();
  if (!sale || sale.status === "menunggu_pembayaran") notFound();

  const [{ data: store }, { data: shift }] = await Promise.all([
    supabase.from("stores").select("name, logo_url").eq("id", sale.store_id).maybeSingle(),
    sale.shift_id
      ? supabase.from("cashier_shifts").select("cashier_email").eq("id", sale.shift_id).eq("store_id", sale.store_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const admin = adminClient();
  let sharesQuery = admin
    .from("sale_receipt_shares")
    .select("id, expires_at, created_at")
    .eq("store_id", sale.store_id)
    .eq("sale_id", sale.id)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString());
  if (me?.role === "kasir") sharesQuery = sharesQuery.eq("created_by", me.userId);
  const { data: activeShares } = await sharesQuery.order("created_at", { ascending: false });

  return (
    <div className="mx-auto max-w-sm space-y-4">
      <div className="receipt-controls flex flex-wrap items-center justify-between gap-3">
        <Link href="/riwayat" className="text-sm text-forest underline underline-offset-4">Kembali ke riwayat</Link>
        <ReceiptShareButton
          saleId={sale.id}
          initialShares={(activeShares ?? []).map((item) => ({
            shareId: item.id,
            expiresAt: item.expires_at,
            createdAt: item.created_at,
          }))}
        />
      </div>

      <article className="receipt-paper mx-auto w-full rounded-2xl border border-forest/10 bg-white p-6 font-mono text-sm">
        <div className="flex flex-col items-center gap-2">
          {store?.logo_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={store.logo_url} alt="" className="h-12 w-12 object-contain" />
          )}
          <h1 className="text-center text-lg font-bold">{store?.name ?? "Kasira"}</h1>
        </div>
        <p className="mt-2 text-center text-xs text-ink/60">
          {new Date(sale.paid_at ?? sale.created_at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}
        </p>
        <p className="text-center text-xs text-ink/60">Struk #{sale.id.slice(0, 8).toUpperCase()}</p>
        <p className="text-center text-xs text-ink/60">Kasir: {shift?.cashier_email || "Kasir toko"}</p>
        <div className="my-3 flex justify-center">
          <PrintButton saleId={sale.id} initialCopy={Number(sale.print_count ?? 0) > 0} />
        </div>
        {sale.status === "dibatalkan" && (
          <p className="my-2 text-center font-bold tracking-widest">*** DIBATALKAN ***</p>
        )}

        <ul className="my-4 space-y-2 border-y border-dashed border-ink/20 py-4">
          {(sale.sale_items ?? []).map((it: { id: string; name: string; qty: number; price: number; subtotal: number; discount_amount: number; line_total: number; product_serials?: { serial_number: string; warranty_starts_at: string | null; warranty_ends_at: string | null }[] }, i: number) => (
            <li key={i}>
              <p>{it.name}</p>
              <p className="flex justify-between text-xs text-ink/70">
                <span>{it.qty} x {rupiah(Number(it.price))}</span>
                <span>{rupiah(Number(it.subtotal))}</span>
              </p>
              {Number(it.discount_amount) > 0 && (
                <p className="flex justify-between text-xs text-forest">
                  <span>Diskon barang</span><span>-{rupiah(Number(it.discount_amount))}</span>
                </p>
              )}
              <p className="flex justify-between text-xs font-semibold">
                <span>Nilai setelah diskon</span><span>{rupiah(Number(it.line_total))}</span>
              </p>
              {(it.product_serials ?? []).length > 0 && <div className="mt-1 border-t border-dotted border-ink/20 pt-1 text-[10px] text-ink/70">
                {(it.product_serials ?? []).map((serial, index) => <p key={index}>Serial: {serial.serial_number}{serial.warranty_starts_at || serial.warranty_ends_at ? ` · Garansi ${serial.warranty_starts_at ?? "—"} s.d. ${serial.warranty_ends_at ?? "—"}` : ""}</p>)}
              </div>}
            </li>
          ))}
        </ul>

        <div className="space-y-1">
          {sale.customer_name && <p className="mb-2">Member: {sale.customer_name} ({Number(sale.member_discount_percent)}%)</p>}
          <p className="flex justify-between"><span>Subtotal</span><span>{rupiah(Number(sale.subtotal))}</span></p>
          {Number(sale.discount_amount) > 0 && <p className="flex justify-between"><span>Diskon member</span><span>-{rupiah(Number(sale.discount_amount))}</span></p>}
          {Number(sale.tax_amount) > 0 && <p className="flex justify-between"><span>Pajak ({Number(sale.tax_rate)}%)</span><span>{rupiah(Number(sale.tax_amount))}</span></p>}
          {Number(sale.rounding_adjustment) !== 0 && <p className="flex justify-between"><span>Pembulatan</span><span>{rupiah(Number(sale.rounding_adjustment))}</span></p>}
          <p className="flex justify-between border-t border-dashed border-ink/20 pt-2 font-bold"><span>Total</span><span>{rupiah(Number(sale.total))}</span></p>
          <p className="flex justify-between"><span>{methodLabel[sale.method] ?? sale.method}</span><span>{rupiah(Number(sale.paid))}</span></p>
          <p className="flex justify-between"><span>Kembalian</span><span>{rupiah(Number(sale.change_amount))}</span></p>
        </div>
        <p className="mt-6 text-center text-xs text-ink/60">Terima kasih sudah berbelanja</p>
      </article>
    </div>
  );
}
