import { createClient } from "@/lib/supabase/server";
import { getCurrentRole, getActiveBranchId } from "@/lib/auth-role";
import PosClient from "@/components/pos-client";
import ShiftPanel from "@/components/shift-panel";
import PendingSaleCard from "@/components/pending-sale-card";
import { wibDateRange, wibDateOnly } from "@/lib/report-filters";
import { rupiah } from "@/lib/format";

export default async function KasirPage() {
  const me = await getCurrentRole();
  if (!me || me.role === "pelanggan") return null;

  const supabase = createClient();
  const branchId = await getActiveBranchId(me.storeId, me.userId);
  if (!branchId) throw new Error("Cabang aktif tidak ditemukan.");
  let pendingQuery = supabase
    .from("sales")
    .select("id, subtotal, discount_amount, tax_rate, tax_amount, rounding_adjustment, customer_name, member_discount_percent, total, created_at, expires_at, cashier_id, sale_items(name, qty, price, subtotal, discount_amount, line_total)")
    .eq("store_id", me.storeId)
    .eq("branch_id", branchId)
    .eq("status", "menunggu_pembayaran");
  if (me.role === "kasir") pendingQuery = pendingQuery.eq("cashier_id", me.userId);

  const isManager = me.role !== "kasir";
  const today = wibDateOnly(new Date());
  const { start: todayStart, endExclusive: todayEnd } = wibDateRange(today, today);
  const dashboardSales: Array<{ total: number }> = [];
  if (isManager) {
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await supabase.from("sales").select("total")
        .eq("store_id", me.storeId).eq("branch_id", branchId).eq("status", "selesai")
        .gte("paid_at", todayStart).lt("paid_at", todayEnd)
        .order("paid_at").order("id").range(offset, offset + 499);
      if (error) throw new Error("Gagal memuat ringkasan dashboard.");
      dashboardSales.push(...(data ?? []).map((sale) => ({ total: Number(sale.total) })));
      if (!data || data.length < 500) break;
    }
  }
  const [{ data: products }, { data: categories }, { data: shift }, { data: pendingSales }, { data: customers }, { data: storePricing }, { data: lowStockProducts }, { count: pendingCancelCount }, { count: pendingReturnCount }] = await Promise.all([
    supabase
      .from("products")
      .select("id, sku, name, price, cost, stock, min_stock, category_id")
      .eq("store_id", me.storeId)
      .eq("branch_id", branchId)
      .eq("active", true)
      .order("name")
      .limit(100),
    supabase
      .from("product_categories")
      .select("id, name")
      .eq("branch_id", branchId)
      .order("name"),
    supabase
      .from("cashier_shifts")
      .select("id, branch_id, opened_at, opening_cash")
      .eq("store_id", me.storeId)
      .eq("cashier_id", me.userId)
      .eq("branch_id", branchId)
      .eq("status", "open")
      .maybeSingle(),
    pendingQuery.order("created_at", { ascending: false }),
    supabase
      .from("customers")
      .select("id, name, member_code, discount_percent")
      .eq("store_id", me.storeId)
      .eq("branch_id", branchId)
      .eq("active", true)
      .order("name"),
    supabase
      .from("stores")
      .select("tax_enabled, tax_rate, rounding_increment, rounding_mode, payment_methods")
      .eq("id", me.storeId)
      .maybeSingle(),
    supabase.rpc("list_low_stock_products", { p_store_id: me.storeId }),
    isManager
      ? supabase.from("sales").select("id", { count: "exact", head: true }).eq("store_id", me.storeId).eq("branch_id", branchId).eq("status", "menunggu_batal")
      : Promise.resolve({ count: 0 }),
    isManager
      ? supabase.from("sale_returns").select("id", { count: "exact", head: true }).eq("store_id", me.storeId).eq("branch_id", branchId).eq("status", "menunggu")
      : Promise.resolve({ count: 0 }),
  ]);

  const lowStockItems = (lowStockProducts ?? []) as Array<{ id: string; name: string; stock: number; min_stock: number }>;
  const dashboardTotal = dashboardSales.reduce((sum, sale) => sum + sale.total, 0);
  const dashboardApprovals = Number(pendingCancelCount ?? 0) + Number(pendingReturnCount ?? 0);

  return (
    <div>
      {isManager && (
        <section aria-labelledby="dashboard-heading" className="mb-8 space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[.16em] text-forest/60">Ringkasan cabang aktif</p>
            <h1 id="dashboard-heading" className="mt-1 text-2xl font-semibold tracking-tight">Dashboard</h1>
            <p className="mt-1 text-sm text-ink/55">Ringkasan hari ini untuk cabang yang sedang dipilih · WIB.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <article className="rounded-2xl border border-forest/10 bg-white p-4"><p className="text-xs text-ink/55">Penjualan hari ini</p><p className="mt-2 text-2xl font-semibold tabular-nums">{rupiah(dashboardTotal)}</p></article>
            <article className="rounded-2xl border border-forest/10 bg-white p-4"><p className="text-xs text-ink/55">Transaksi lunas</p><p className="mt-2 text-2xl font-semibold tabular-nums">{dashboardSales.length}</p></article>
            <article className="rounded-2xl border border-forest/10 bg-white p-4"><p className="text-xs text-ink/55">Stok menipis</p><p className="mt-2 text-2xl font-semibold tabular-nums">{lowStockItems.length}</p><p className="mt-1 text-xs text-ink/50">Produk pada atau di bawah stok minimum</p></article>
            <article className="rounded-2xl border border-forest/10 bg-white p-4"><p className="text-xs text-ink/55">Permintaan persetujuan</p><p className="mt-2 text-2xl font-semibold tabular-nums">{dashboardApprovals}</p><p className="mt-1 text-xs text-ink/50">{pendingCancelCount ?? 0} pembatalan · {pendingReturnCount ?? 0} retur</p></article>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <a href="/riwayat" className="rounded-full border border-forest/20 px-4 py-2 text-forest">Buka persetujuan</a>
            <a href="/laporan" className="rounded-full border border-forest/20 px-4 py-2 text-forest">Lihat laporan</a>
          </div>
        </section>
      )}
      <h2 className="mb-6 text-2xl font-semibold tracking-tight">{isManager ? "Operasional kasir" : "Kasir"}</h2>
      {lowStockItems.length > 0 && (
        <section role="status" className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Peringatan stok menipis</h2>
            <span className="text-xs">{lowStockItems.length} produk perlu diperiksa</span>
          </div>
          <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {lowStockItems.slice(0, 12).map((product) => (
              <li key={product.id} className="flex justify-between gap-3">
                <span className="truncate">{product.name}</span>
                <span className="shrink-0 font-semibold tabular-nums">{product.stock} / min. {product.min_stock}</span>
              </li>
            ))}
          </ul>
          {lowStockItems.length > 12 && (
            <p className="mt-2 text-xs">Dan {lowStockItems.length - 12} produk lainnya.</p>
          )}
        </section>
      )}
      <ShiftPanel shift={shift ? {
        id: shift.id,
        opened_at: shift.opened_at,
        opening_cash: Number(shift.opening_cash),
      } : null} />
      {!shift && me.role !== "kasir" && pendingSales && pendingSales.length > 0 && (
        <section className="mb-6 space-y-3">
          <h2 className="font-semibold">Transaksi kasir yang menunggu pembayaran</h2>
          <div className="grid gap-3 lg:grid-cols-2">
            {pendingSales.map((sale) => (
              <PendingSaleCard
                key={sale.id}
                sale={{
                  id: sale.id,
                  subtotal: Number(sale.subtotal),
                  discount_amount: Number(sale.discount_amount),
                  tax_rate: Number(sale.tax_rate),
                  tax_amount: Number(sale.tax_amount),
                  rounding_adjustment: Number(sale.rounding_adjustment),
                  customer_name: sale.customer_name,
                  member_discount_percent: Number(sale.member_discount_percent),
                  total: Number(sale.total),
                  created_at: sale.created_at,
                  expires_at: sale.expires_at ?? sale.created_at,
                  sale_items: (sale.sale_items ?? []).map((item: { name: string; qty: number; price: number; subtotal: number; discount_amount: number; line_total: number }) => ({
                    name: item.name,
                    qty: Number(item.qty),
                    price: Number(item.price),
                    subtotal: Number(item.subtotal),
                    discount_amount: Number(item.discount_amount),
                    line_total: Number(item.line_total),
                  })),
                }}
              />
            ))}
          </div>
        </section>
      )}
      {shift ? (
        <PosClient
          key={`${me.storeId}:${me.userId}:${(storePricing?.payment_methods ?? ["tunai"]).join(",")}`}
          products={products ?? []}
          categories={categories ?? []}
          customers={(customers ?? []).map((customer) => ({
            id: customer.id,
            name: customer.name,
            member_code: customer.member_code,
            discount_percent: Number(customer.discount_percent),
          }))}
          paymentMethods={(storePricing?.payment_methods as string[] | null) ?? ["tunai"]}
          pricing={{
            taxEnabled: Boolean(storePricing?.tax_enabled),
            taxRate: Number(storePricing?.tax_rate ?? 0),
            roundingIncrement: Number(storePricing?.rounding_increment ?? 1),
            roundingMode: (storePricing?.rounding_mode ?? "nearest") as "nearest" | "up" | "down",
          }}
          storeId={me.storeId}
          userId={me.userId}
          branchId={branchId}
          shiftId={shift.id}
          pendingSales={(pendingSales ?? []).map((sale) => ({
            id: sale.id,
            subtotal: Number(sale.subtotal),
            discount_amount: Number(sale.discount_amount),
            tax_rate: Number(sale.tax_rate),
            tax_amount: Number(sale.tax_amount),
            rounding_adjustment: Number(sale.rounding_adjustment),
            customer_name: sale.customer_name,
            member_discount_percent: Number(sale.member_discount_percent),
            total: Number(sale.total),
            created_at: sale.created_at,
            expires_at: sale.expires_at ?? sale.created_at,
            sale_items: (sale.sale_items ?? []).map((item: { name: string; qty: number; price: number; subtotal: number; discount_amount: number; line_total: number }) => ({
              name: item.name,
              qty: Number(item.qty),
              price: Number(item.price),
              subtotal: Number(item.subtotal),
              discount_amount: Number(item.discount_amount),
              line_total: Number(item.line_total),
            })),
          }))}
        />
      ) : (
        <div className="rounded-xl border border-dashed border-forest/20 bg-white/60 p-8 text-center text-sm text-ink/60">
          Buka shift terlebih dahulu untuk mulai melayani transaksi.
        </div>
      )}
    </div>
  );
}
