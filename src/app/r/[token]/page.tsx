import { createHash } from "node:crypto";
import { notFound } from "next/navigation";
import { adminClient } from "@/lib/supabase/admin";
import { rupiah } from "@/lib/format";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const metadata = {
  title: "Struk Belanja | Kasira",
  robots: { index: false, follow: false },
};

const methodLabel: Record<string, string> = {
  tunai: "Tunai",
  transfer: "Transfer",
  qris: "QRIS",
  kartu: "Kartu",
};

export default async function SharedReceiptPage({ params }: { params: { token: string } }) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(params.token)) notFound();

  const tokenHash = createHash("sha256").update(params.token).digest("hex");
  const admin = adminClient();
  const { data: share, error: shareError } = await admin
    .from("sale_receipt_shares")
    .select("sale_id, store_id, expires_at, revoked_at")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (
    shareError ||
    !share ||
    share.revoked_at ||
    new Date(share.expires_at).getTime() <= Date.now()
  ) notFound();

  const [{ data: sale, error: saleError }, { data: store }] = await Promise.all([
    admin
      .from("sales")
      .select("id, store_id, subtotal, discount_amount, tax_rate, tax_amount, rounding_adjustment, customer_name, member_discount_percent, total, paid, change_amount, method, status, created_at, paid_at, sale_items(name, qty, price, subtotal, discount_amount, line_total)")
      .eq("id", share.sale_id)
      .eq("store_id", share.store_id)
      .maybeSingle(),
    admin.from("stores").select("name, logo_url, address").eq("id", share.store_id).maybeSingle(),
  ]);

  if (saleError || !sale || sale.status === "menunggu_pembayaran") notFound();

  return (
    <main className="min-h-screen bg-sand/40 px-4 py-8">
      <div className="receipt-controls mx-auto mb-4 flex max-w-sm items-center justify-between gap-3">
        <span className="text-xs text-ink/60">Struk digital · Kasira</span>
        <button type="button" onClick={undefined} className="hidden">Cetak</button>
      </div>
      <article className="receipt-paper mx-auto w-full max-w-sm rounded-2xl border border-forest/10 bg-white p-6 font-mono text-sm">
        <div className="flex flex-col items-center gap-2">
          {store?.logo_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={store.logo_url} alt="" className="h-12 w-12 object-contain" />
          )}
          <h1 className="text-center text-lg font-bold">{store?.name ?? "Kasira"}</h1>
          {store?.address && <p className="text-center text-xs text-ink/60">{store.address}</p>}
        </div>
        <p className="mt-3 text-center text-xs text-ink/60">
          {new Date(sale.paid_at ?? sale.created_at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}
        </p>
        <p className="text-center text-xs text-ink/60">Struk #{sale.id.slice(0, 8).toUpperCase()}</p>
        {sale.status === "dibatalkan" && <p className="my-3 text-center font-bold tracking-widest">*** DIBATALKAN ***</p>}

        <ul className="my-4 space-y-3 border-y border-dashed border-ink/20 py-4">
          {(sale.sale_items ?? []).map((item: { name: string; qty: number; price: number; subtotal: number; discount_amount: number; line_total: number }, index: number) => (
            <li key={index}>
              <p>{item.name}</p>
              <p className="flex justify-between text-xs text-ink/70">
                <span>{item.qty} × {rupiah(Number(item.price))}</span>
                <span>{rupiah(Number(item.subtotal))}</span>
              </p>
              {Number(item.discount_amount) > 0 && (
                <p className="flex justify-between text-xs text-forest">
                  <span>Diskon barang</span><span>-{rupiah(Number(item.discount_amount))}</span>
                </p>
              )}
              <p className="flex justify-between text-xs font-semibold">
                <span>Nilai setelah diskon</span><span>{rupiah(Number(item.line_total))}</span>
              </p>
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
        <p className="mt-2 text-center text-[10px] text-ink/40">Tautan ini bersifat pribadi dan dapat kedaluwarsa atau dicabut.</p>
      </article>
    </main>
  );
}
