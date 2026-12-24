import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentRole } from "@/lib/auth-role";
import { rupiah } from "@/lib/format";
import { requestCancel, cancelSale, resolveCancel } from "@/app/actions";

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
  const { data: sales } = await supabase
    .from("sales")
    .select("id, total, paid, change_amount, method, status, alasan_batal, created_at, paid_at, sale_items(name, qty, price, subtotal)")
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
        return (
          <article key={s.id} className="rounded-2xl border border-forest/10 bg-white">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-forest/10 px-5 py-3 text-sm">
              <div>
                <p className="font-medium">
                  {new Date(s.paid_at ?? s.created_at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}
                </p>
                <p className="text-xs text-ink/50">
                  Struk #{s.id.slice(0, 8).toUpperCase()} · {s.status === "menunggu_pembayaran" ? "Metode belum dipilih" : methodLabel[s.method] ?? s.method}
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
              {(s.sale_items ?? []).map((it: { name: string; qty: number; price: number; subtotal: number }, i: number) => (
                <li key={i} className="flex justify-between gap-4 py-2">
                  <span>
                    {it.name} <span className="text-ink/50">× {it.qty}</span>
                  </span>
                  <span>{rupiah(Number(it.subtotal))}</span>
                </li>
              ))}
            </ul>

            <footer className="flex justify-between border-t border-forest/10 px-5 py-3 text-xs text-ink/60">
              <span>Dibayar {rupiah(Number(s.paid))}</span>
              <span>Kembalian {rupiah(Number(s.change_amount))}</span>
            </footer>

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
          </article>
        );
      })}
    </div>
  );
}
