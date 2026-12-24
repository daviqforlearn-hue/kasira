import Link from "next/link";
import { requireManager } from "@/lib/auth-role";
import { createClient } from "@/lib/supabase/server";
import { stocktakeProduct } from "@/app/actions";

export default async function StokOpnamePage() {
  await requireManager();
  const supabase = createClient();
  const { data: products, error } = await supabase
    .from("products")
    .select("id, sku, name, stock")
    .order("name");

  const input = "w-full rounded-lg border border-forest/15 bg-white px-3 py-2 text-sm outline-none focus:border-forest";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Stok opname</h1>
          <p className="mt-1 text-sm text-ink/60">Catat jumlah fisik aktual. Sistem menghitung selisih dan menyesuaikan stok secara atomik.</p>
        </div>
        <Link href="/stok" className="text-sm text-forest underline underline-offset-4">Kembali ke pergerakan stok</Link>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
        Masukkan hasil hitung fisik, bukan jumlah penambahan. Stok sistem akan diganti dengan jumlah fisik dan setiap selisih tercatat di ledger.
      </div>

      {error && <p className="rounded-xl border border-red-200 bg-white p-4 text-sm text-red-700">Gagal memuat produk: {error.message}</p>}

      <div className="overflow-x-auto rounded-2xl border border-forest/10 bg-white">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b border-forest/10 text-ink/60">
            <tr>
              <th className="px-4 py-3 font-medium">Produk</th>
              <th className="px-4 py-3 font-medium">SKU</th>
              <th className="px-4 py-3 text-right font-medium">Stok sistem</th>
              <th className="px-4 py-3 font-medium">Stok fisik</th>
              <th className="px-4 py-3 font-medium">Catatan</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {(products ?? []).map((product) => (
              <tr key={product.id} className="border-b border-forest/5 last:border-0">
                <td className="px-4 py-3 font-medium">{product.name}</td>
                <td className="px-4 py-3 text-ink/60">{product.sku || "—"}</td>
                <td className="px-4 py-3 text-right font-semibold tabular-nums">{product.stock}</td>
                <td className="px-4 py-3">
                  <form action={stocktakeProduct} className="flex min-w-[520px] items-center gap-2">
                    <input type="hidden" name="product_id" value={product.id} />
                    <input name="counted_stock" type="number" min="0" max="1000000000" step="1" required defaultValue={product.stock} className="w-24 rounded-lg border border-forest/15 px-2 py-1.5 tabular-nums" aria-label={`Stok fisik ${product.name}`} />
                    <input name="note" maxLength={250} required defaultValue="Stok opname" className="min-w-0 flex-1 rounded-lg border border-forest/15 px-2 py-1.5" aria-label={`Catatan stok opname ${product.name}`} />
                    <button className="rounded-full bg-forest px-3 py-1.5 text-xs font-medium text-white">Simpan</button>
                  </form>
                </td>
                <td className="px-4 py-3 text-right text-xs text-ink/50"> </td>
              </tr>
            ))}
            {(!products || products.length === 0) && (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-ink/50">Belum ada produk.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-ink/50">Setiap penyimpanan mencatat stok sebelum, stok fisik, selisih, pengguna, dan catatan pada riwayat pergerakan stok.</p>
    </div>
  );
}
