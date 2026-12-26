import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentRole, getActiveBranchId } from "@/lib/auth-role";
import { rupiah } from "@/lib/format";
import { requestCancel, cancelSale, resolveCancel, requestSaleReturn, resolveSaleReturn } from "@/app/actions";

const methodLabel: Record<string, string> = { tunai: "Tunai", transfer: "Transfer", qris: "QRIS", kartu: "Kartu" };
const statusInfo: Record<string, { text: string; cls: string }> = {
  menunggu_pembayaran: { text: "Menunggu pembayaran", cls: "bg-amber-100 text-amber-800" },
  selesai: { text: "Selesai", cls: "bg-sage text-forest" },
  menunggu_batal: { text: "Menunggu persetujuan batal", cls: "bg-amber-100 text-amber-800" },
  dibatalkan: { text: "Dibatalkan", cls: "bg-red-100 text-red-700" },
};
const input = "rounded-lg border border-forest/15 bg-white px-3 py-1.5 text-sm outline-none focus:border-forest";

export default async function RiwayatPage() {
  const me = await getCurrentRole();
  const isManager = !!me && me.role !== "kasir" && me.role !== "pelanggan";

  const since = new Date();
  since.setDate(since.getDate() - 30);

  const supabase = createClient();
  const branchId = me && me.storeId ? await getActiveBranchId(me.storeId, me.userId) : null;
  const { data: sales } = await supabase
    .from("sales")
    .select("id, subtotal, discount_amount, tax_rate, tax_amount, rounding_adjustment, customer_name, member_discount_percent, total, paid, change_amount, method, status, alasan_batal, created_at, paid_at, sale_items(id, product_id, name, qty, price, subtotal, discount_amount, line_total, product_serials(id, serial_number, status)), sale_returns(id, status, reason, refund_amount, refund_method, refund_confirmed_at, created_at, sale_return_items(sale_item_id, product_name, quantity, condition, subtotal, sale_return_serials(serial_id, status)))")
    .eq("branch_id", branchId ?? "")
    .gte("created_at", since.toISOString())
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Riwayat transaksi</h1>
        <p className="mt-1 text-sm text-ink/60">Struk 30 hari terakhir, terbaru di atas.</p>
      </div>

      {(!sales || sales.length === 0) && (
        <p className="rounded-2xl border border-forest/10 bg-white px-5 py-10 text-center text-sm text-ink/50">
          Belum ada transaksi.
        </p>
      )}

      {(sales ?? []).map((s) => {
        const st = statusInfo[s.status] ?? statusInfo.selesai;
        type SaleLine = { id: string; product_id: string | null; name: string; qty: number; price: number; subtotal: number; discount_amount: number; line_total: number; product_serials?: { id: string; serial_number: string; status: string }[] };
        type ReturnLine = { sale_item_id: string; product_name: string; quantity: number; condition: string; subtotal: number; sale_return_serials?: { serial_id: string; status: string }[] };
        type ReturnRow = { id: string; status: string; reason: string; refund_amount: number; refund_method: string; refund_confirmed_at: string | null; created_at: string; sale_return_items?: ReturnLine[] };
        const saleItems = (s.sale_items ?? []) as SaleLine[];
        const returns = (s.sale_returns ?? []) as ReturnRow[];
        const canReturn = saleItems.some((line) => Number(line.qty) > (returns
          .filter((r) => r.status === "menunggu" || r.status === "disetujui")
          .flatMap((r) => r.sale_return_items ?? [])
          .filter((ri) => ri.sale_item_id === line.id)
          .reduce((total, ri) => total + Number(ri.quantity), 0)));
        const usedSerialIds = new Set(returns.filter((r) => r.status === "menunggu" || r.status === "disetujui").flatMap((r) => r.sale_return_items ?? []).flatMap((ri) => ri.sale_return_serials ?? []).map((serial) => serial.serial_id));
        const returnedByLine = new Map<string, number>();
        for (const r of returns) {
          if (r.status === "menunggu" || r.status === "disetujui") {
            for (const ri of r.sale_return_items ?? []) {
              returnedByLine.set(ri.sale_item_id, (returnedByLine.get(ri.sale_item_id) ?? 0) + Number(ri.quantity));
            }
          }
        }
        return (
          <article key={s.id} className="rounded-2xl border border-forest/10 bg-white">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-forest/10 px-5 py-3 text-sm">
              <div>
                <p className="font-medium">
                  {new Date(s.paid_at ?? s.created_at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}
                </p>
                <p className="text-xs text-ink/50">
                  Struk #{s.id.slice(0, 8).toUpperCase()} · {s.status === "menunggu_pembayaran" ? "Metode belum dipilih" : methodLabel[s.method] ?? s.method}
                  {s.customer_name ? ` · Member: ${s.customer_name} (${Number(s.member_discount_percent)}%)` : ""}
                </p>
                <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs ${st.cls}`}>{st.text}</span>
              </div>
              <div className="flex items-center gap-4">
                {s.status === "menunggu_pembayaran" ? (
                  <Link href="/kasir" className="text-sm text-forest underline underline-offset-4">Lanjutkan di kasir</Link>
                ) : (
                  <Link href={`/riwayat/${s.id}`} className="text-sm text-forest underline underline-offset-4">Lihat struk</Link>
                )}
                <p className={`text-base font-semibold ${s.status === "dibatalkan" ? "line-through text-ink/40" : ""}`}>
                  {rupiah(Number(s.total))}
                </p>
              </div>
            </header>

            <ul className="divide-y divide-forest/5 px-5 text-sm">
              {saleItems.map((it, i) => (
                <li key={i} className="flex justify-between gap-4 py-2">
                  <span>
                    {it.name} <span className="text-ink/50">× {it.qty}</span>
                  </span>
                  <span className="text-right">
                    {Number(it.discount_amount) > 0 && <span className="block text-xs text-ink/50 line-through">{rupiah(Number(it.subtotal))}</span>}
                    {rupiah(Number(it.line_total))}
                  </span>
                </li>
              ))}
            </ul>

            <div className="space-y-1 border-t border-forest/10 px-5 py-3 text-xs">
              <p className="flex justify-between"><span>Subtotal</span><span>{rupiah(Number(s.subtotal))}</span></p>
              {Number(s.discount_amount) > 0 && <p className="flex justify-between text-forest"><span>Diskon member</span><span>-{rupiah(Number(s.discount_amount))}</span></p>}
              {Number(s.tax_amount) > 0 && <p className="flex justify-between"><span>Pajak ({Number(s.tax_rate)}%)</span><span>{rupiah(Number(s.tax_amount))}</span></p>}
              {Number(s.rounding_adjustment) !== 0 && <p className="flex justify-between"><span>Pembulatan</span><span>{rupiah(Number(s.rounding_adjustment))}</span></p>}
              <p className="flex justify-between border-t border-forest/10 pt-2 font-semibold"><span>Total</span><span>{rupiah(Number(s.total))}</span></p>
              <footer className="flex justify-between text-ink/60">
                <span>Dibayar {rupiah(Number(s.paid))}</span>
                <span>Kembalian {rupiah(Number(s.change_amount))}</span>
              </footer>
            </div>

            {s.status === "selesai" && (
              <div className="border-t border-forest/10 px-5 py-3">
                <form action={isManager ? cancelSale : requestCancel} className="flex flex-wrap gap-2">
                  <input type="hidden" name="id" value={s.id} />
                  <input name="alasan" required placeholder="Alasan pembatalan" className={`${input} flex-1`} />
                  <button className="rounded-full border border-red-700 px-4 py-1.5 text-sm text-red-700">
                    {isManager ? "Batalkan transaksi" : "Ajukan pembatalan"}
                  </button>
                </form>
              </div>
            )}

            {s.status === "menunggu_batal" && (
              <div className="space-y-3 border-t border-forest/10 px-5 py-3 text-sm">
                <p className="text-ink/70">Alasan: {s.alasan_batal || "-"}</p>
                {isManager ? (
                  <div className="flex gap-2">
                    <form action={resolveCancel}>
                      <input type="hidden" name="id" value={s.id} />
                      <input type="hidden" name="setuju" value="1" />
                      <button className="rounded-full bg-forest px-4 py-1.5 text-white">Setujui batal</button>
                    </form>
                    <form action={resolveCancel}>
                      <input type="hidden" name="id" value={s.id} />
                      <input type="hidden" name="setuju" value="0" />
                      <button className="rounded-full border border-forest px-4 py-1.5 text-forest">Tolak</button>
                    </form>
                  </div>
                ) : (
                  <p className="text-ink/60">Menunggu persetujuan pemilik atau admin.</p>
                )}
              </div>
            )}

            {returns.length > 0 && (
              <div className="space-y-3 border-t border-forest/10 px-5 py-3 text-sm">
                <h3 className="font-semibold">Riwayat retur</h3>
                {returns.map((ret) => (
                  <div key={ret.id} className="rounded-xl bg-sand/50 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">
                        {ret.status === "menunggu" ? "Menunggu persetujuan" : ret.status === "disetujui" ? "Disetujui" : "Ditolak"}
                      </span>
                      <span>{rupiah(Number(ret.refund_amount))} · {methodLabel[ret.refund_method] ?? ret.refund_method}</span>
                    </div>
                    <p className="mt-1 text-xs text-ink/60">Alasan: {ret.reason}</p>
                    <ul className="mt-2 space-y-1 text-xs text-ink/70">
                      {(ret.sale_return_items ?? []).map((line, index) => (
                        <li key={index}>
                          {line.product_name} × {line.quantity} · {line.condition === "layak_jual" ? "Layak jual" : "Rusak"} · {rupiah(Number(line.subtotal))}
                        </li>
                      ))}
                    </ul>
                    {ret.status === "menunggu" && isManager && (
                      <div className="mt-3 flex flex-wrap items-end gap-3">
                        <form action={resolveSaleReturn} className="space-y-2">
                          <input type="hidden" name="return_id" value={ret.id} />
                          <input type="hidden" name="approve" value="1" />
                          {ret.refund_method !== "tunai" && (
                            <label className="flex max-w-md items-start gap-2 text-xs text-ink/70">
                              <input type="checkbox" name="refund_confirmed" value="1" required className="mt-0.5" />
                              Saya sudah memastikan dana {methodLabel[ret.refund_method] ?? ret.refund_method} sebesar {rupiah(Number(ret.refund_amount))} dikembalikan kepada pelanggan.
                            </label>
                          )}
                          <button className="rounded-full bg-forest px-3 py-1.5 text-xs text-white">Setujui retur</button>
                        </form>
                        <form action={resolveSaleReturn}>
                          <input type="hidden" name="return_id" value={ret.id} />
                          <input type="hidden" name="approve" value="0" />
                          <button className="rounded-full border border-forest px-3 py-1.5 text-xs text-forest">Tolak</button>
                        </form>
                      </div>
                    )}
                    {ret.status === "disetujui" && ret.refund_confirmed_at && (
                      <p className="mt-2 text-xs text-ink/50">Pengembalian dana dikonfirmasi {new Date(ret.refund_confirmed_at).toLocaleString("id-ID")}.</p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {s.status === "selesai" && canReturn && (
              <form action={requestSaleReturn} className="space-y-3 border-t border-forest/10 px-5 py-3">
                <input type="hidden" name="sale_id" value={s.id} />
                <div>
                  <h3 className="text-sm font-semibold">Ajukan retur sebagian</h3>
                  <p className="text-xs text-ink/60">Isi jumlah dan pilih nomor seri fisik yang dikembalikan. Persetujuan pemilik/admin diperlukan sebelum stok dan pengembalian dana diproses.</p>
                </div>
                <div className="space-y-2">
                  {saleItems.map((line) => {
                    const remaining = Math.max(0, Number(line.qty) - (returnedByLine.get(line.id) ?? 0));
                    if (remaining <= 0) return null;
                    const availableSerials = (line.product_serials ?? []).filter((serial) => serial.status === "sold" && !usedSerialIds.has(serial.id));
                    return (
                      <div key={line.id} className="grid grid-cols-1 gap-2 rounded-lg border border-forest/10 p-3 sm:grid-cols-[1fr_90px_130px] sm:items-center">
                        <div className="min-w-0">
                          <p className="font-medium">{line.name}</p>
                          <p className="text-xs text-ink/50">Dibeli {line.qty} · Sisa dapat diretur {remaining}</p>
                        </div>
                        <input type="number" name={"qty_" + line.id} min="0" max={remaining} defaultValue="0" className={input} aria-label={"Jumlah retur " + line.name} />
                        <select name={"condition_" + line.id} defaultValue="layak_jual" className={input} aria-label={"Kondisi " + line.name}>
                          <option value="layak_jual">Layak jual</option>
                          <option value="rusak">Rusak</option>
                        </select>
                        {(line.product_serials?.length ?? 0) > 0 && <div className="sm:col-span-3 rounded-lg bg-slate-50 p-3">
                          <p className="mb-2 text-xs font-semibold">Pilih serial unit yang benar-benar dikembalikan (jumlah harus sama dengan kuantitas retur).</p>
                          <div className="flex flex-wrap gap-3">{availableSerials.map((serial) => <label key={serial.id} className="flex items-center gap-2 text-xs"><input type="checkbox" name={"serials_" + line.id} value={serial.id} className="h-4 w-4 accent-forest"/><span className="font-mono">{serial.serial_number}</span></label>)}</div>
                          {availableSerials.length === 0 && <p className="text-xs text-ink/50">Tidak ada nomor seri terjual yang tersedia untuk retur.</p>}
                        </div>}
                      </div>
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-2">
                  <input name="reason" required maxLength={250} placeholder="Alasan retur" className={`${input} min-w-0 flex-1`} />
                  <button className="rounded-full border border-forest px-4 py-1.5 text-sm text-forest">Ajukan retur</button>
                </div>
              </form>
            )}
          </article>
        );
      })}
    </div>
  );
}
