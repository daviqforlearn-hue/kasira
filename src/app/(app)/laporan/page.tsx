import { requireManager } from "@/lib/auth-role";
import { createClient } from "@/lib/supabase/server";
import { rupiah } from "@/lib/format";

type SaleRow = { id: string; total: number; paid_at: string | null; cashier_id: string | null; branch_id: string };
type ItemRow = { id: string; name: string; qty: number; line_total: number; cost_snapshot: number | null };

export default async function LaporanPage() {
  const me = await requireManager();
  const supabase = createClient();
  const { data: branches } = await supabase.from("store_branches").select("id,name").eq("store_id", me.storeId);

  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const pageSize = 500;

  // Supabase REST has a default row cap. Paginate so dashboard totals and
  // top-product rankings do not silently stop at the first 1,000 rows.
  const all: SaleRow[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from("sales")
      .select("id, total, paid_at, cashier_id, branch_id")
      .eq("store_id", me.storeId)
      .gte("paid_at", since.toISOString())
      .eq("status", "selesai")
      .order("paid_at")
      .order("id")
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error("Gagal memuat laporan penjualan.");
    all.push(...((data ?? []) as SaleRow[]));
    if (!data || data.length < pageSize) break;
  }

  const items: ItemRow[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from("sale_items")
      .select("id, name, qty, line_total, cost_snapshot, sales!inner(paid_at, status, store_id)")
      .eq("sales.store_id", me.storeId)
      .gte("sales.paid_at", since.toISOString())
      .eq("sales.status", "selesai")
      .order("id")
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error("Gagal memuat rincian barang pada laporan.");
    items.push(...((data ?? []) as ItemRow[]));
    if (!data || data.length < pageSize) break;
  }

  const refundsBySale = new Map<string, number>();
  const returnedByLine = new Map<string, { qty: number; subtotal: number }>();
  // Keep IN filters small and paginate each return set to avoid URL/row-limit
  // truncation when a store has a large sales history.
  for (let start = 0; start < all.length; start += 100) {
    const saleIds = all.slice(start, start + 100).map((sale) => sale.id);
    for (let offset = 0; ; offset += pageSize) {
      const { data: returnRows, error } = await supabase
        .from("sale_returns")
        .select("sale_id, refund_amount, status, sale_return_items(sale_item_id, quantity, subtotal)")
        .eq("store_id", me.storeId)
        .in("sale_id", saleIds)
        .order("created_at")
        .range(offset, offset + pageSize - 1);
      if (error) throw new Error("Gagal memuat data retur pada laporan.");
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
      if (!returnRows || returnRows.length < pageSize) break;
    }
  }

  // The business day is based on Indonesia Western Time, not the server's UTC date.
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "0";
  const startToday = new Date(Date.UTC(Number(part("year")), Number(part("month")) - 1, Number(part("day"))) - 7 * 60 * 60 * 1000);

  const { data: shiftRows, error: shiftError } = await supabase
    .from("cashier_shifts")
    .select("id, branch_id, cashier_email, opened_at, closed_at, opening_cash, expected_cash, closing_cash, difference, status")
    .eq("store_id", me.storeId)
    .gte("opened_at", startToday.toISOString())
    .order("opened_at", { ascending: false });
  if (shiftError) throw new Error("Gagal memuat rekonsiliasi shift.");

  const today = all.filter((sale) => sale.paid_at ? new Date(sale.paid_at) >= startToday : false);
  const netSale = (sale: SaleRow) => Number(sale.total) - (refundsBySale.get(sale.id) ?? 0);
  const sumToday = today.reduce((sum, sale) => sum + netSale(sale), 0);
  const sum30 = all.reduce((sum, sale) => sum + netSale(sale), 0);
  const branchNames = new Map((branches ?? []).map((branch) => [branch.id, branch.name]));
  const perBranch = new Map<string, { count: number; total: number }>();
  for (const sale of all) { const row = perBranch.get(sale.branch_id) ?? { count: 0, total: 0 }; row.count += 1; row.total += netSale(sale); perBranch.set(sale.branch_id, row); }
  const branchRows = [...perBranch.entries()].sort((a, b) => b[1].total - a[1].total);

  const topMap = new Map<string, { qty: number; omzet: number; laba: number }>();
  let grossProfit = 0;
  let costCoveredLines = 0;
  for (const item of items) {
    const current = topMap.get(item.name) ?? { qty: 0, omzet: 0, laba: 0 };
    const returned = returnedByLine.get(item.id) ?? { qty: 0, subtotal: 0 };
    const remainingQty = Math.max(0, Number(item.qty) - returned.qty);
    const netRevenue = Math.max(0, Number(item.line_total) - returned.subtotal);
    current.qty += remainingQty;
    current.omzet += netRevenue;
    if (item.cost_snapshot !== null && item.cost_snapshot !== undefined) {
      const lineProfit = netRevenue - Number(item.cost_snapshot) * remainingQty;
      current.laba += lineProfit;
      grossProfit += lineProfit;
      costCoveredLines += 1;
    }
    topMap.set(item.name, current);
  }
  const top = [...topMap.entries()].sort((a, b) => b[1].omzet - a[1].omzet).slice(0, 10);

  const perKasir = new Map<string, { count: number; total: number }>();
  for (const sale of today) {
    const key = sale.cashier_id ?? "-";
    const current = perKasir.get(key) ?? { count: 0, total: 0 };
    current.count += 1;
    current.total += netSale(sale);
    perKasir.set(key, current);
  }
  const kasirRows = [...perKasir.entries()].sort((a, b) => b[1].total - a[1].total);

  const cards = [
    { label: "Penjualan hari ini", value: rupiah(sumToday), sub: `${today.length} transaksi` },
    { label: "Penjualan 30 hari", value: rupiah(sum30), sub: `${all.length} transaksi` },
    { label: "Rata-rata per transaksi", value: rupiah(all.length ? sum30 / all.length : 0), sub: "30 hari terakhir" },
    { label: "Laba kotor terdata", value: rupiah(grossProfit), sub: `${costCoveredLines} rincian dengan snapshot modal` },
  ];

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold tracking-tight">Laporan</h1>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <div key={card.label} className="rounded-2xl border border-forest/10 bg-white p-5">
            <p className="text-sm text-ink/60">{card.label}</p>
            <p className="mt-2 text-2xl font-semibold">{card.value}</p>
            <p className="mt-1 text-xs text-ink/50">{card.sub}</p>
          </div>
        ))}
      </div>

      <section className="rounded-2xl border border-forest/10 bg-white p-5">
        <h2 className="font-semibold">Konsolidasi per cabang · 30 hari</h2>
        <p className="mt-1 text-xs text-ink/55">Kartu ringkasan di atas menggabungkan seluruh cabang yang dapat diakses.</p>
        <div className="mt-3 divide-y divide-forest/10">
          {branchRows.map(([id, row]) => <div key={id} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span>{branchNames.get(id) ?? "Cabang"} · {row.count} transaksi</span><strong>{rupiah(row.total)}</strong></div>)}
          {branchRows.length === 0 && <p className="py-3 text-sm text-ink/50">Belum ada transaksi pada periode ini.</p>}
        </div>
      </section>

      <div className="rounded-2xl border border-forest/10 bg-white">
        <div className="border-b border-forest/10 px-5 py-4 font-semibold">Rekonsiliasi shift hari ini</div>
        <div className="divide-y divide-forest/5">
          {(!shiftRows || shiftRows.length === 0) && <p className="px-5 py-8 text-sm text-ink/50">Belum ada shift yang dibuka hari ini.</p>}
          {(shiftRows ?? []).map((shift) => (
            <div key={shift.id} className="space-y-3 px-5 py-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">{shift.cashier_email}</p>
                  <p className="text-xs text-ink/50">{branchNames.get(shift.branch_id) ?? "Cabang"} · Dibuka {new Date(shift.opened_at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}</p>
                </div>
                <span className={shift.status === "closed" ? "rounded-full bg-sage px-3 py-1 text-xs font-semibold text-forest" : "rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800"}>
                  {shift.status === "closed" ? "Ditutup" : "Masih berjalan"}
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div><p className="text-xs text-ink/50">Modal awal</p><p className="mt-1 font-semibold">{rupiah(Number(shift.opening_cash))}</p></div>
                <div><p className="text-xs text-ink/50">Kas seharusnya</p><p className="mt-1 font-semibold">{shift.expected_cash == null ? "Belum dihitung" : rupiah(Number(shift.expected_cash))}</p></div>
                <div><p className="text-xs text-ink/50">Kas aktual</p><p className="mt-1 font-semibold">{shift.closing_cash == null ? "Belum ditutup" : rupiah(Number(shift.closing_cash))}</p></div>
                <div><p className="text-xs text-ink/50">Selisih</p><p className={shift.difference == null ? "mt-1 font-semibold text-ink/50" : Number(shift.difference) === 0 ? "mt-1 font-semibold text-forest" : "mt-1 font-semibold text-red-700"}>{shift.difference == null ? "—" : rupiah(Number(shift.difference))}</p></div>
              </div>
              {shift.closed_at && <p className="text-xs text-ink/50">Ditutup {new Date(shift.closed_at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}</p>}
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-forest/10 bg-white">
        <div className="border-b border-forest/10 px-5 py-4 font-semibold">Penjualan per kasir hari ini</div>
        <ul className="divide-y divide-forest/5">
          {kasirRows.length === 0 && <li className="px-5 py-8 text-sm text-ink/50">Belum ada penjualan hari ini.</li>}
          {kasirRows.map(([id, value]) => (
            <li key={id} className="flex items-center justify-between px-5 py-3 text-sm">
              <span>Kasir <span className="font-mono text-ink/50">{id === "-" ? "-" : id.slice(0, 8)}</span></span>
              <span className="text-right">
                <span className="block font-medium">{rupiah(value.total)}</span>
                <span className="text-xs text-ink/50">{value.count} transaksi</span>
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
          {top.map(([name, value], index) => (
            <li key={name} className="flex items-center justify-between px-5 py-3 text-sm">
              <span><span className="mr-3 text-ink/40">{index + 1}</span>{name}</span>
              <span className="text-right">
                <span className="block font-medium">{rupiah(value.omzet)}</span>
                <span className="block text-xs text-ink/50">Laba kotor: {rupiah(value.laba)}</span>
                <span className="text-xs text-ink/50">{value.qty} terjual</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
