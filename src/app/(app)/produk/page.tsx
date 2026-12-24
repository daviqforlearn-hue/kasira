import { requireManager } from "@/lib/auth-role";
import { createClient } from "@/lib/supabase/server";
import { createProduct, deleteProduct, restock, updateProduct } from "@/app/actions";
import { rupiah } from "@/lib/format";

export default async function ProdukPage() {
  await requireManager();
  const supabase = createClient();
  const { data: products } = await supabase
    .from("products")
    .select("id, sku, name, price, cost, stock, min_stock")
    .order("name");

  const input = "w-full rounded-lg border border-forest/15 bg-white px-3 py-2 text-sm outline-none focus:border-forest";

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold tracking-tight">Produk</h1>

      <form action={createProduct} className="grid gap-3 rounded-2xl border border-forest/10 bg-white p-5 sm:grid-cols-2 lg:grid-cols-7">
        <input name="sku" placeholder="Barcode / SKU" className={input} />
        <input name="name" required placeholder="Nama barang" className={`${input} lg:col-span-2`} />
        <input name="price" type="number" min="0" required placeholder="Harga jual" className={input} />
        <input name="cost" type="number" min="0" placeholder="Harga modal" className={input} />
        <input name="stock" type="number" min="0" placeholder="Stok awal" className={input} />
        <input name="min_stock" type="number" min="0" max="1000000000" placeholder="Stok minimum (0 = mati)" className={input} />
        <button className="rounded-full bg-forest py-2 text-sm font-medium text-white sm:col-span-2 lg:col-span-7">
          Tambah produk
        </button>
      </form>

      <div className="overflow-x-auto rounded-2xl border border-forest/10 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-forest/10 text-ink/60">
            <tr>
              <th className="px-4 py-3 font-medium">Barang</th>
              <th className="px-4 py-3 font-medium">Barcode</th>
              <th className="px-4 py-3 font-medium">Harga</th>
              <th className="px-4 py-3 font-medium">Stok</th>
              <th className="px-4 py-3 font-medium">Stok minimum</th>
              <th className="px-4 py-3 font-medium">Tambah stok</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {(products ?? []).map((p) => (
              <tr key={p.id} className="border-b border-forest/5 last:border-0">
                <td className="px-4 py-3 font-medium">{p.name}</td>
                <td className="px-4 py-3 text-ink/60">{p.sku || "-"}</td>
                <td className="px-4 py-3">{rupiah(Number(p.price))}</td>
                <td className={`px-4 py-3 ${Number(p.min_stock) > 0 && p.stock <= p.min_stock ? "font-semibold text-red-700" : ""}`}>{p.stock}</td>
                <td className="px-4 py-3 tabular-nums">{Number(p.min_stock) > 0 ? p.min_stock : "—"}</td>
                <td className="px-4 py-3">
                  <form action={restock} className="flex min-w-[290px] gap-2">
                    <input type="hidden" name="id" value={p.id} />
                    <input name="qty" type="number" min="1" max="1000000" step="1" required placeholder="Jumlah" className="w-20 rounded-lg border border-forest/15 px-2 py-1" />
                    <input name="note" type="text" maxLength={250} placeholder="Alasan" className="min-w-0 flex-1 rounded-lg border border-forest/15 px-2 py-1" />
                    <button className="rounded-full border border-forest px-3 text-forest">Tambah</button>
                  </form>
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="flex justify-end gap-3">
                    <details className="relative">
                      <summary className="cursor-pointer text-forest">Edit</summary>
                      <form action={updateProduct} className="absolute right-0 z-10 mt-2 grid w-72 gap-2 rounded-xl border border-forest/10 bg-white p-4 shadow-lg">
                        <input type="hidden" name="id" value={p.id} />
                        <input name="name" defaultValue={p.name} required placeholder="Nama barang" className={input} />
                        <input name="sku" defaultValue={p.sku} placeholder="Barcode / SKU" className={input} />
                        <input name="price" type="number" min="0" defaultValue={Number(p.price)} required placeholder="Harga jual" className={input} />
                        <input name="cost" type="number" min="0" defaultValue={Number(p.cost)} placeholder="Harga modal" className={input} />
                        <label className="grid gap-1 text-xs text-ink/60">Stok minimum (0 untuk menonaktifkan)
                          <input name="min_stock" type="number" min="0" max="1000000000" defaultValue={Number(p.min_stock)} className={input} />
                        </label>
                        <button className="rounded-full bg-forest py-2 text-sm font-medium text-white">Simpan perubahan</button>
                      </form>
                    </details>
                    <form action={deleteProduct}>
                      <input type="hidden" name="id" value={p.id} />
                      <button className="text-ink/50 hover:text-red-700">Hapus</button>
                    </form>
                  </div>
                </td>
              </tr>
            ))}
            {(!products || products.length === 0) && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-ink/50">Belum ada produk.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
