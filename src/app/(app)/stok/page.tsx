import { requireManager } from "@/lib/auth-role";
import { createClient } from "@/lib/supabase/server";

const movementLabel: Record<string, string> = {
  opening: "Stok awal",
  purchase: "Pembelian",
  sale: "Penjualan",
  sale_cancel: "Pembatalan penjualan",
  sale_return: "Retur penjualan",
  purchase_return: "Retur pembelian",
  adjustment: "Penyesuaian",
  transfer_in: "Transfer masuk",
  transfer_out: "Transfer keluar",
};

export default async function StokPage() {
  await requireManager();
  const supabase = createClient();
  const { data: movements, error } = await supabase
    .from("inventory_movements")
    .select("id, product_name, movement_type, quantity, stock_before, stock_after, note, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Pergerakan stok</h1>
        <p className="mt-1 text-sm text-ink/60">
          Riwayat perubahan stok. Setiap transaksi dan penyesuaian dicatat otomatis.
        </p>
      </div>

      {error && (
        <p className="rounded-xl border border-red-200 bg-white p-4 text-sm text-red-700">
          Gagal memuat riwayat stok: {error.message}
        </p>
      )}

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
