import { createClient } from "@/lib/supabase/server";
import { rupiah } from "@/lib/format";
import Link from "next/link";

const methodLabel: Record<string, string> = { tunai: "Tunai", transfer: "Transfer", qris: "QRIS" };

export default async function RiwayatPage() {
  const supabase = createClient();
  const since = new Date();
  since.setDate(since.getDate() - 30);

  const { data: sales } = await supabase
    .from("sales")
    .select("id, total, paid, change_amount, method, created_at, sale_items(name, qty, price, subtotal)")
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

      {(sales ?? []).map((s) => (
        <article key={s.id} className="rounded-2xl border border-forest/10 bg-white">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-forest/10 px-5 py-3 text-sm">
            <div>
              <p className="font-medium">
                {new Date(s.created_at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}
              </p>
              <p className="text-xs text-ink/50">
                Struk #{s.id.slice(0, 8).toUpperCase()} · {methodLabel[s.method] ?? s.method}
              </p>
            </div>
            <div className="flex items-center gap-4">
              <Link href={`/riwayat/${s.id}`} className="text-sm text-forest underline underline-offset-4">Lihat struk</Link>
              <p className="text-base font-semibold">{rupiah(Number(s.total))}</p>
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
        </article>
      ))}
    </div>
  );
}
