import { requireManager } from "@/lib/auth-role";
import { createClient } from "@/lib/supabase/server";
import { rupiah } from "@/lib/format";

export default async function LaporanPage() {
  await requireManager();
  const supabase = createClient();

  const since = new Date();
  since.setDate(since.getDate() - 30);

  const { data: sales } = await supabase
    .from("sales")
    .select("id, total, paid_at, cashier_id")
    .gte("paid_at", since.toISOString())
    .eq("status", "selesai");

  const { data: items } = await supabase
    .from("sale_items")
    .select("id, name, qty, line_total, sales!inner(paid_at, status)")
    .gte("sales.paid_at", since.toISOString())
    .eq("sales.status", "selesai");

  const all = sales ?? [];
  const { data: returnRows } = all.length
    ? await supabase
        .from("sale_returns")
        .select("sale_id, refund_amount, status, sale_return_items(sale_item_id, quantity, subtotal)")
        .in("sale_id", all.map((sale) => sale.id))
    : { data: [] };

  const refundsBySale = new Map<string, number>();
  const returnedByLine = new Map<string, { qty: number; subtotal: number }>();
  for (const ret of returnRows ?? []) {
    if (ret.status !== "disetujui") continue;
    refundsBySale.set(ret.sale_id, (refundsBySale.get(ret.sale_id) ?? 0) + Number(ret.refund_amount));
    for (const line of ret.sale_return_items ?? []) {
      const current = returnedByLine.get(line.sale_item_id) ?? { qty: 0, subtotal: 0 };
      current.qty += Number(line.quantity);
      current.subtotal += Number(line.subtotal);
      returnedByLine.set(line.sale_item_id, current);
    }
  }

  const startToday = new Date();
  startToday.setHours(0, 0, 0, 0);

  const today = all.filter((s) => s.paid_at ? new Date(s.paid_at) >= startToday : false);
  const netSale = (sale: (typeof all)[number]) => Number(sale.total) - (refundsBySale.get(sale.id) ?? 0);
  const sumToday = today.reduce((a, sale) => a + netSale(sale), 0);
  const sum30 = all.reduce((a, sale) => a + netSale(sale), 0);

  const topMap = new Map<string, { qty: number; omzet: number }>();
  for (const it of items ?? []) {
    const cur = topMap.get(it.name) ?? { qty: 0, omzet: 0 };
    const returned = returnedByLine.get(it.id) ?? { qty: 0, subtotal: 0 };
    cur.qty += Math.max(0, Number(it.qty) - returned.qty);
    cur.omzet += Math.max(0, Number(it.line_total) - returned.subtotal);
    topMap.set(it.name, cur);
  }
  const top = [...topMap.entries()].sort((a, b) => b[1].omzet - a[1].omzet).slice(0, 10);

  const perKasir = new Map<string, { count: number; total: number }>();
  for (const s of today) {
    const key = s.cashier_id ?? "-";
    const cur = perKasir.get(key) ?? { count: 0, total: 0 };
    cur.count += 1;
    cur.total += netSale(s);
    perKasir.set(key, cur);
  }
  const kasirRows = [...perKasir.entries()].sort((a, b) => b[1].total - a[1].total);

  const cards = [
    { label: "Penjualan hari ini", value: rupiah(sumToday), sub: `${today.length} transaksi` },
    { label: "Penjualan 30 hari", value: rupiah(sum30), sub: `${all.length} transaksi` },
    { label: "Rata-rata per transaksi", value: rupiah(all.length ? sum30 / all.length : 0), sub: "30 hari terakhir" },
  ];

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold tracking-tight">Laporan</h1>

      <div className="grid gap-4 md:grid-cols-3">
        {cards.map((c) => (
          <div key={c.label} className="rounded-2xl border border-forest/10 bg-white p-5">
            <p className="text-sm text-ink/60">{c.label}</p>
            <p className="mt-2 text-2xl font-semibold">{c.value}</p>
            <p className="mt-1 text-xs text-ink/50">{c.sub}</p>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-forest/10 bg-white">
        <div className="border-b border-forest/10 px-5 py-4 font-semibold">Tutup shift: penjualan per kasir hari ini</div>
        <ul className="divide-y divide-forest/5">
          {kasirRows.length === 0 && <li className="px-5 py-8 text-sm text-ink/50">Belum ada penjualan hari ini.</li>}
          {kasirRows.map(([id, v]) => (
            <li key={id} className="flex items-center justify-between px-5 py-3 text-sm">
              <span>Kasir <span className="font-mono text-ink/50">{id === "-" ? "-" : id.slice(0, 8)}</span></span>
              <span className="text-right">
                <span className="block font-medium">{rupiah(v.total)}</span>
                <span className="text-xs text-ink/50">{v.count} transaksi</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-forest/10 bg-white px-5 py-4 text-sm">
        <span className="text-ink/60">Unduh data penjualan (CSV, bisa dibuka di Excel)</span>
        <div className="flex gap-2">
          <a href="/laporan/export?days=7" className="rounded-full border border-forest px-4 py-1.5 text-forest">7 hari</a>
          <a href="/laporan/export?days=30" className="rounded-full border border-forest px-4 py-1.5 text-forest">30 hari</a>
          <a href="/laporan/export?days=all" className="rounded-full border border-forest px-4 py-1.5 text-forest">Semua riwayat</a>
        </div>
      </div>

      <div className="rounded-2xl border border-forest/10 bg-white">
        <div className="border-b border-forest/10 px-5 py-4 font-semibold">Barang terlaris (30 hari)</div>
        <ul className="divide-y divide-forest/5">
          {top.length === 0 && <li className="px-5 py-8 text-sm text-ink/50">Belum ada penjualan.</li>}
          {top.map(([name, v], i) => (
            <li key={name} className="flex items-center justify-between px-5 py-3 text-sm">
              <span>
                <span className="mr-3 text-ink/40">{i + 1}</span>
                {name}
              </span>
              <span className="text-right">
                <span className="block font-medium">{rupiah(v.omzet)}</span>
                <span className="text-xs text-ink/50">{v.qty} terjual</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
