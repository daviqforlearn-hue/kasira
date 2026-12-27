import { requireManager } from "@/lib/auth-role";
import { createClient } from "@/lib/supabase/server";
import { rupiah } from "@/lib/format";
import { defaultReportDates, isValidDateOnly, wibDateRange, wibDateOnly } from "@/lib/report-filters";

type SearchParams = { from?: string; to?: string; branch?: string };
type SaleRow = { id: string; total: number; paid_at: string | null; cashier_id: string | null; branch_id: string };
type ItemRow = { id: string; name: string; qty: number; line_total: number; cost_snapshot: number | null };
type StockRow = { id: string; sku: string; name: string; stock: number; min_stock: number; cost: number };

function hourInWib(value: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", hour: "2-digit", hourCycle: "h23" }).format(new Date(value));
}

export default async function LaporanPage({ searchParams }: { searchParams?: SearchParams }) {
  const me = await requireManager();
  const supabase = createClient();
  const { data: branches, error: branchError } = await supabase
    .from("store_branches").select("id,name").eq("store_id", me.storeId).order("name");
  if (branchError) throw new Error("Gagal memuat daftar cabang laporan.");

  const defaults = defaultReportDates();
  const fromParam = searchParams?.from ?? null;
  const toParam = searchParams?.to ?? null;
  const requestedFrom = isValidDateOnly(fromParam) ? fromParam : defaults.from;
  const requestedTo = isValidDateOnly(toParam) ? toParam : defaults.to;
  const validRange = requestedTo >= requestedFrom;
  const from = validRange ? requestedFrom : defaults.from;
  const to = validRange ? requestedTo : defaults.to;
  const selectedBranchId = searchParams?.branch && branches?.some((item) => item.id === searchParams.branch)
    ? searchParams.branch
    : null;
  const invalidBranch = !!searchParams?.branch && !selectedBranchId;
  const { start, endExclusive } = wibDateRange(from, to);
  const pageSize = 500;

  const all: SaleRow[] = [];
  for (let offset = 0; ; offset += pageSize) {
    let query = supabase.from("sales")
      .select("id,total,paid_at,cashier_id,branch_id")
      .eq("store_id", me.storeId).gte("paid_at", start).lt("paid_at", endExclusive)
      .eq("status", "selesai").order("paid_at").order("id")
      .range(offset, offset + pageSize - 1);
    if (selectedBranchId) query = query.eq("branch_id", selectedBranchId);
    const { data, error } = await query;
    if (error) throw new Error("Gagal memuat laporan penjualan.");
    all.push(...((data ?? []) as SaleRow[]));
    if (!data || data.length < pageSize) break;
  }

  const items: ItemRow[] = [];
  for (let offset = 0; ; offset += pageSize) {
    let query = supabase.from("sale_items")
      .select("id,name,qty,line_total,cost_snapshot,sales!inner(paid_at,status,store_id,branch_id)")
      .eq("sales.store_id", me.storeId).gte("sales.paid_at", start).lt("sales.paid_at", endExclusive)
      .eq("sales.status", "selesai").order("id")
      .range(offset, offset + pageSize - 1);
    if (selectedBranchId) query = query.eq("sales.branch_id", selectedBranchId);
    const { data, error } = await query;
    if (error) throw new Error("Gagal memuat rincian barang pada laporan.");
    items.push(...((data ?? []) as ItemRow[]));
    if (!data || data.length < pageSize) break;
  }

  const stockRows: StockRow[] = [];
  for (let offset = 0; ; offset += pageSize) {
    let query = supabase.from("products")
      .select("id,sku,name,stock,min_stock,cost")
      .eq("store_id", me.storeId).eq("active", true)
      .order("name").order("id").range(offset, offset + pageSize - 1);
    if (selectedBranchId) query = query.eq("branch_id", selectedBranchId);
    const { data, error } = await query;
    if (error) throw new Error("Gagal memuat ringkasan stok laporan.");
    stockRows.push(...((data ?? []) as StockRow[]));
    if (!data || data.length < pageSize) break;
  }

  const refundsBySale = new Map<string, number>();
  const returnedByLine = new Map<string, { qty: number; subtotal: number }>();
  for (let startIndex = 0; startIndex < all.length; startIndex += 100) {
    const saleIds = all.slice(startIndex, startIndex + 100).map((sale) => sale.id);
    for (let offset = 0; ; offset += pageSize) {
      const { data: returnRows, error } = await supabase.from("sale_returns")
        .select("sale_id,refund_amount,status,sale_return_items(sale_item_id,quantity,subtotal)")
        .eq("store_id", me.storeId).in("sale_id", saleIds).order("created_at")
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

  const today = wibDateOnly(new Date());
  const { start: todayStart, endExclusive: todayEnd } = wibDateRange(today, today);
  const todaySales = all.filter((sale) => sale.paid_at && sale.paid_at >= todayStart && sale.paid_at < todayEnd);
  const netSale = (sale: SaleRow) => Number(sale.total) - (refundsBySale.get(sale.id) ?? 0);
  const periodTotal = all.reduce((sum, sale) => sum + netSale(sale), 0);
  const todayTotal = todaySales.reduce((sum, sale) => sum + netSale(sale), 0);
  const branchNames = new Map((branches ?? []).map((item) => [item.id, item.name]));

  const perBranch = new Map<string, { count: number; total: number }>();
  for (const sale of all) {
    const row = perBranch.get(sale.branch_id) ?? { count: 0, total: 0 };
    row.count += 1;
    row.total += netSale(sale);
    perBranch.set(sale.branch_id, row);
  }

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

  const perCashier = new Map<string, { count: number; total: number }>();
  const perHour = new Map<string, { count: number; total: number }>();
  for (const sale of all) {
    const cashierKey = sale.cashier_id ?? "-";
    const cashier = perCashier.get(cashierKey) ?? { count: 0, total: 0 };
    cashier.count += 1;
    cashier.total += netSale(sale);
    perCashier.set(cashierKey, cashier);
    if (sale.paid_at) {
      const hourKey = hourInWib(sale.paid_at);
      const hour = perHour.get(hourKey) ?? { count: 0, total: 0 };
      hour.count += 1;
      hour.total += netSale(sale);
      perHour.set(hourKey, hour);
    }
  }
  const cashierRows = [...perCashier.entries()].sort((a, b) => b[1].total - a[1].total);
  const hourRows = [...perHour.entries()].sort((a, b) => a[0].localeCompare(b[0]));

  const stockSummary = {
    products: stockRows.length,
    units: stockRows.reduce((sum, product) => sum + Number(product.stock), 0),
    costValue: stockRows.reduce((sum, product) => sum + Number(product.stock) * Number(product.cost), 0),
    low: stockRows.filter((product) => Number(product.stock) <= Number(product.min_stock) && Number(product.min_stock) > 0),
  };

  const cards = [
    { label: "Penjualan hari ini", value: rupiah(todayTotal), sub: `${todaySales.length} transaksi` },
    { label: "Penjualan periode", value: rupiah(periodTotal), sub: `${all.length} transaksi · ${from} s.d. ${to}` },
    { label: "Rata-rata per transaksi", value: rupiah(all.length ? periodTotal / all.length : 0), sub: "Periode terpilih" },
    { label: "Laba kotor terdata", value: rupiah(grossProfit), sub: `${costCoveredLines} rincian dengan snapshot modal` },
  ];

  const exportParams = new URLSearchParams({ from, to });
  if (selectedBranchId) exportParams.set("branch", selectedBranchId);
  const csvHref = `/laporan/export?${exportParams.toString()}`;
  const xlsxParams = new URLSearchParams(exportParams);
  xlsxParams.set("format", "xlsx");
  const xlsxHref = `/laporan/export?${xlsxParams.toString()}`;

  let shiftQuery = supabase.from("cashier_shifts")
    .select("id,branch_id,cashier_id,cashier_email,opened_at,closed_at,opening_cash,expected_cash,closing_cash,difference,status")
    .eq("store_id", me.storeId).gte("opened_at", start).lt("opened_at", endExclusive);
  if (selectedBranchId) shiftQuery = shiftQuery.eq("branch_id", selectedBranchId);
  const { data: shiftRows, error: shiftError } = await shiftQuery.order("opened_at", { ascending: false });
  if (shiftError) throw new Error("Gagal memuat rekonsiliasi shift.");
  const visibleShifts = shiftRows ?? [];
  const cashierLabels = new Map(visibleShifts.map((shift) => [shift.cashier_id, shift.cashier_email]));

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Laporan</h1>
        <p className="mt-1 text-sm text-ink/60">Ringkasan transaksi, produk, kasir, cabang, dan jam operasional dalam zona waktu WIB.</p>
      </div>

      <form method="get" className="grid gap-3 rounded-2xl border border-forest/10 bg-white p-5 sm:grid-cols-2 lg:grid-cols-4">
        <label className="grid gap-1 text-xs font-medium text-ink/60">Dari tanggal<input type="date" name="from" required value={from} className="min-h-11 rounded-lg border border-forest/15 px-3 text-sm text-ink"/></label>
        <label className="grid gap-1 text-xs font-medium text-ink/60">Sampai tanggal<input type="date" name="to" required min={from} value={to} className="min-h-11 rounded-lg border border-forest/15 px-3 text-sm text-ink"/></label>
        <label className="grid gap-1 text-xs font-medium text-ink/60">Cabang<select name="branch" defaultValue={selectedBranchId ?? ""} className="min-h-11 rounded-lg border border-forest/15 bg-white px-3 text-sm text-ink"><option value="">Semua cabang yang dapat diakses</option>{(branches ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <button className="min-h-11 self-end rounded-full bg-forest px-5 text-sm font-semibold text-white">Terapkan filter</button>
        {invalidBranch && <p role="alert" className="text-sm text-red-700 sm:col-span-2 lg:col-span-4">Cabang tidak tersedia atau tidak dapat diakses. Laporan menampilkan semua cabang yang dapat diakses.</p>}
      </form>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => <div key={card.label} className="rounded-2xl border border-forest/10 bg-white p-5"><p className="text-sm text-ink/60">{card.label}</p><p className="mt-2 text-2xl font-semibold">{card.value}</p><p className="mt-1 text-xs text-ink/50">{card.sub}</p></div>)}
      </div>

      <section className="rounded-2xl border border-forest/10 bg-white p-5">
        <h2 className="font-semibold">Penjualan per cabang</h2>
        <div className="mt-3 divide-y divide-forest/10">
          {[...perBranch.entries()].sort((a,b)=>b[1].total-a[1].total).map(([id,row])=><div key={id} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span>{branchNames.get(id) ?? "Cabang"} · {row.count} transaksi</span><strong>{rupiah(row.total)}</strong></div>)}
          {perBranch.size===0&&<p className="py-3 text-sm text-ink/50">Belum ada transaksi pada periode ini.</p>}
        </div>
      </section>

      <section className="space-y-4 rounded-2xl border border-forest/10 bg-white p-5">
        <div><h2 className="font-semibold">Ringkasan stok saat ini</h2><p className="mt-1 text-xs text-ink/55">Posisi stok aktif untuk cabang yang dipilih; nilai modal memakai harga modal produk saat ini.</p></div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-lg bg-sand/40 p-3"><p className="text-xs text-ink/55">Jenis produk aktif</p><p className="mt-1 text-xl font-semibold tabular-nums">{stockSummary.products}</p></div>
          <div className="rounded-lg bg-sand/40 p-3"><p className="text-xs text-ink/55">Total unit tersedia</p><p className="mt-1 text-xl font-semibold tabular-nums">{stockSummary.units}</p></div>
          <div className="rounded-lg bg-sand/40 p-3"><p className="text-xs text-ink/55">Estimasi nilai modal stok</p><p className="mt-1 text-xl font-semibold">{rupiah(stockSummary.costValue)}</p></div>
          <div className="rounded-lg bg-sand/40 p-3"><p className="text-xs text-ink/55">Produk stok menipis</p><p className="mt-1 text-xl font-semibold tabular-nums">{stockSummary.low.length}</p></div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-forest/10 text-xs text-ink/55"><tr><th className="py-2 pr-3">Produk</th><th className="px-3 py-2">SKU</th><th className="px-3 py-2 text-right">Stok</th><th className="px-3 py-2 text-right">Minimum</th></tr></thead>
            <tbody className="divide-y divide-forest/5">
              {stockSummary.low.slice(0, 20).map((product) => <tr key={product.id}><td className="py-2 pr-3 font-medium">{product.name}</td><td className="px-3 py-2 font-mono text-xs text-ink/55">{product.sku}</td><td className="px-3 py-2 text-right tabular-nums">{product.stock}</td><td className="px-3 py-2 text-right tabular-nums">{product.min_stock}</td></tr>)}
              {stockSummary.low.length === 0 && <tr><td colSpan={4} className="py-5 text-center text-ink/50">Tidak ada produk di bawah atau pada batas stok minimum.</td></tr>}
            </tbody>
          </table>
          {stockSummary.low.length > 20 && <p className="mt-2 text-xs text-ink/50">Menampilkan 20 dari {stockSummary.low.length} produk stok menipis. Buka menu Stok untuk daftar lengkap.</p>}
        </div>
      </section>

      <section className="rounded-2xl border border-forest/10 bg-white">
        <div className="border-b border-forest/10 px-5 py-4 font-semibold">Penjualan per jam (WIB)</div>
        <div className="grid gap-2 p-5 sm:grid-cols-2 lg:grid-cols-4">
          {hourRows.map(([hour,row])=><div key={hour} className="rounded-lg bg-sand/40 p-3 text-sm"><p className="text-xs text-ink/55">Pukul {hour}.00–{hour}.59</p><p className="mt-1 font-semibold">{rupiah(row.total)}</p><p className="text-xs text-ink/55">{row.count} transaksi</p></div>)}
          {hourRows.length===0&&<p className="text-sm text-ink/50">Belum ada transaksi pada periode ini.</p>}
        </div>
      </section>

      <section className="rounded-2xl border border-forest/10 bg-white">
        <div className="border-b border-forest/10 px-5 py-4 font-semibold">Rekonsiliasi shift dalam periode</div>
        <div className="divide-y divide-forest/5">
          {visibleShifts.length===0&&<p className="px-5 py-8 text-sm text-ink/50">Belum ada shift pada periode ini.</p>}
          {visibleShifts.map((shift)=><div key={shift.id} className="space-y-3 px-5 py-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-medium">{shift.cashier_email}</p><p className="text-xs text-ink/50">{branchNames.get(shift.branch_id) ?? "Cabang"} · Dibuka {new Date(shift.opened_at).toLocaleString("id-ID",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Jakarta"})} WIB</p></div><span className={shift.status==="closed"?"rounded-full bg-sage px-3 py-1 text-xs font-semibold text-forest":"rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800"}>{shift.status==="closed"?"Ditutup":"Masih berjalan"}</span></div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><div><p className="text-xs text-ink/50">Modal awal</p><p className="mt-1 font-semibold">{rupiah(Number(shift.opening_cash))}</p></div><div><p className="text-xs text-ink/50">Kas seharusnya</p><p className="mt-1 font-semibold">{shift.expected_cash==null?"Belum dihitung":rupiah(Number(shift.expected_cash))}</p></div><div><p className="text-xs text-ink/50">Kas aktual</p><p className="mt-1 font-semibold">{shift.closing_cash==null?"Belum ditutup":rupiah(Number(shift.closing_cash))}</p></div><div><p className="text-xs text-ink/50">Selisih</p><p className={shift.difference==null?"mt-1 font-semibold text-ink/50":Number(shift.difference)===0?"mt-1 font-semibold text-forest":"mt-1 font-semibold text-red-700"}>{shift.difference==null?"—":rupiah(Number(shift.difference))}</p></div></div>
            {shift.closed_at&&<p className="text-xs text-ink/50">Ditutup {new Date(shift.closed_at).toLocaleString("id-ID",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Jakarta"})} WIB</p>}
          </div>)}
        </div>
      </section>

      <section className="rounded-2xl border border-forest/10 bg-white">
        <div className="border-b border-forest/10 px-5 py-4 font-semibold">Penjualan per kasir</div>
        <ul className="divide-y divide-forest/5">
          {cashierRows.length===0&&<li className="px-5 py-8 text-sm text-ink/50">Belum ada penjualan pada periode ini.</li>}
          {cashierRows.map(([id,value])=><li key={id} className="flex items-center justify-between px-5 py-3 text-sm"><span>{cashierLabels.get(id) ?? (id === "-" ? "Kasir tidak tercatat" : `Kasir ${id.slice(0,8)}`)}</span><span className="text-right"><span className="block font-medium">{rupiah(value.total)}</span><span className="text-xs text-ink/50">{value.count} transaksi</span></span></li>)}
        </ul>
      </section>

      <section className="rounded-2xl border border-forest/10 bg-white">
        <div className="border-b border-forest/10 px-5 py-4 font-semibold">Barang terlaris dalam periode</div>
        <ul className="divide-y divide-forest/5">
          {top.length===0&&<li className="px-5 py-8 text-sm text-ink/50">Belum ada penjualan.</li>}
          {top.map(([name,value],index)=><li key={name} className="flex items-center justify-between px-5 py-3 text-sm"><span><span className="mr-3 text-ink/40">{index+1}</span>{name}</span><span className="text-right"><span className="block font-medium">{rupiah(value.omzet)}</span><span className="block text-xs text-ink/50">Laba kotor: {rupiah(value.laba)}</span><span className="text-xs text-ink/50">{value.qty} terjual</span></span></li>)}
        </ul>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-forest/10 bg-white px-5 py-4 text-sm">
        <span className="text-ink/60">Ekspor data sesuai filter (CSV atau Excel)</span>
        <div className="flex gap-2"><a href={csvHref} className="rounded-full border border-forest px-4 py-2 text-forest">Unduh CSV</a><a href={xlsxHref} className="rounded-full bg-forest px-4 py-2 text-white">Unduh Excel</a></div>
      </section>
    </div>
  );
}
