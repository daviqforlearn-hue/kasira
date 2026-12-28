import Link from "next/link";
import { requireManager, getActiveBranchId } from "@/lib/auth-role";
import { createClient } from "@/lib/supabase/server";

const movementLabel: Record<string, string> = {
  opening: "Stok awal",
  purchase: "Pembelian",
  sale: "Penjualan",
  sale_cancel: "Pembatalan penjualan",
  sale_return: "Retur penjualan",
  purchase_return: "Retur pembelian",
  adjustment: "Penyesuaian / stok opname",
  transfer_in: "Transfer masuk",
  transfer_out: "Transfer keluar",
};

export default async function StokPage() {
  const me = await requireManager();
  const supabase = createClient();
  const branchId = await getActiveBranchId(me.storeId, me.userId);
  if (!branchId) throw new Error("Cabang aktif tidak ditemukan.");
  const [{ data: movements, error }, { data: lowStockProducts, error: lowStockError }] = await Promise.all([
    supabase
      .from("inventory_movements")
      .select("id, product_name, movement_type, quantity, stock_before, stock_after, note, created_at")
      .eq("branch_id", branchId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("products")
      .select("id, name, sku, stock, min_stock")
      .eq("branch_id", branchId)
      .gt("min_stock", 0)
      .eq("active", true)
      .order("stock", { ascending: true }),
  ]);
  const lowStock = (lowStockProducts ?? []).filter((product) => Number(product.stock) <= Number(product.min_stock));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Pergerakan stok</h1>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="mt-1 text-sm text-ink/60">
            Riwayat perubahan stok. Setiap transaksi dan penyesuaian dicatat otomatis.
          </p>
          <Link href="/stok/opname" className="rounded-full bg-forest px-4 py-2 text-sm font-medium text-white">Mulai stok opname</Link>
        </div>
      </div>

      {error && (
        <p className="rounded-xl border border-red-200 bg-white p-4 text-sm text-red-700">
          Gagal memuat riwayat stok: {error.message}
        </p>
      )}

      <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-amber-950">Peringatan stok minimum</h2>
          <span className="text-xs text-amber-900">{lowStock.length} produk</span>
        </div>
        {lowStockError ? (
          <p className="mt-2 text-sm text-red-700">Gagal memuat peringatan stok: {lowStockError.message}</p>
        ) : lowStock.length > 0 ? (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {lowStock.map((product) => (
              <li key={product.id} className="rounded-lg border border-amber-200 bg-white p-3 text-sm">
                <p className="font-medium">{product.name}</p>
                <p className="mt-1 text-xs text-ink/60">{product.sku || "Tanpa SKU"}</p>
                <p className="mt-2 font-semibold text-red-700 tabular-nums">Stok {product.stock} · Minimum {product.min_stock}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-amber-900">Tidak ada produk yang berada di bawah batas stok minimum.</p>
        )}
      </section>

      <div className="overflow-x-auto rounded-2xl border border-forest/10 bg-white">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b border-forest/10 text-ink/60">
            <tr>
              <th className="px-4 py-3 font-medium">Waktu</th>
              <th className="px-4 py-3 font-medium">Produk</th>
              <th className="px-4 py-3 font-medium">Jenis</th>
              <th className="px-4 py-3 text-right font-medium">Perubahan</th>
              <th className="px-4 py-3 text-right font-medium">Stok</th>
              <th className="px-4 py-3 font-medium">Catatan</th>
            </tr>
          </thead>
          <tbody>
            {(movements ?? []).map((m) => (
              <tr key={m.id} className="border-b border-forest/5 last:border-0">
                <td className="whitespace-nowrap px-4 py-3 text-ink/60">
                  {new Date(m.created_at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}
                </td>
                <td className="px-4 py-3 font-medium">{m.product_name}</td>
                <td className="px-4 py-3">{movementLabel[m.movement_type] ?? m.movement_type}</td>
                <td className={`px-4 py-3 text-right font-semibold tabular-nums ${m.quantity > 0 ? "text-forest" : "text-red-700"}`}>
                  {m.quantity > 0 ? "+" : ""}{m.quantity}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {m.stock_before} → {m.stock_after}
                </td>
                <td className="max-w-xs px-4 py-3 text-ink/60">{m.note || "-"}</td>
              </tr>
            ))}
            {(!movements || movements.length === 0) && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-ink/50">
                  Belum ada pergerakan stok.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-ink/50">Menampilkan maksimal 100 pergerakan stok terbaru.</p>
    </div>
  );
}
