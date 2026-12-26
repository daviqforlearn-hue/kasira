import { requireManager, getActiveBranchId } from "@/lib/auth-role";
import { createClient } from "@/lib/supabase/server";
import { createProduct, createProductSerial, resolveProductSerialWarranty, deleteProduct, restock, updateProduct, createCategory, updateCategory, deleteCategory, activateProduct } from "@/app/actions";
import { rupiah } from "@/lib/format";
import ProductCsvImport from "@/components/product-csv-import";

export default async function ProdukPage() {
  const me = await requireManager();
  const supabase = createClient();
  const branchId = await getActiveBranchId(me.storeId, me.userId);
  if (!branchId) throw new Error("Cabang aktif tidak ditemukan.");
  const [{ data: products }, { data: categories }, { data: serials }, { data: serialEvents }] = await Promise.all([
    supabase
      .from("products")
      .select("id, sku, name, price, cost, stock, min_stock, category_id, active, variant_label, expiry_date, warranty_months, track_serials")
      .eq("branch_id", branchId)
      .order("name"),
    supabase
      .from("product_categories")
      .select("id, name")
      .eq("branch_id", branchId)
      .order("name"),
    supabase.from("product_serials").select("id, product_id, serial_number, status, warranty_starts_at, warranty_ends_at, note").eq("branch_id", branchId).order("created_at", { ascending: false }).limit(200),
    supabase.from("product_serial_events").select("id, product_serial_id, event_type, from_status, to_status, from_branch_id, to_branch_id, created_at, detail, product_serials(serial_number)").eq("branch_id", branchId).order("created_at", { ascending: false }).limit(100),
  ]);
  const categoryNames = new Map((categories ?? []).map((category) => [category.id, category.name]));
  const productNames = new Map((products ?? []).map((product) => [product.id, product.name]));
  const serialProducts = (products ?? []).filter((product) => product.active && product.track_serials);
  const today = new Date().toISOString().slice(0, 10);
  const alertLimit = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const expiryAlerts = (products ?? []).filter((product) => product.active && product.expiry_date && product.expiry_date <= alertLimit).sort((a, b) => String(a.expiry_date).localeCompare(String(b.expiry_date)));
  const expiredCount = expiryAlerts.filter((product) => String(product.expiry_date) < today).length;

  const input = "w-full rounded-lg border border-forest/15 bg-white px-3 py-2 text-sm outline-none focus:border-forest";

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold tracking-tight">Produk</h1>

      <ProductCsvImport />

      <section className="space-y-3 rounded-2xl border border-amber-500/25 bg-amber-50/50 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h2 className="font-semibold">Peringatan kedaluwarsa</h2><p className="text-sm text-ink/60">Produk aktif yang sudah kedaluwarsa atau mencapai tanggal kedaluwarsa dalam 30 hari.</p></div>
          <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-amber-800">{expiredCount} kedaluwarsa · {expiryAlerts.length - expiredCount} mendekati</span>
        </div>
        {expiryAlerts.length ? <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-left text-sm"><thead className="border-b border-amber-900/10 text-ink/60"><tr><th className="px-3 py-2">Produk</th><th className="px-3 py-2">SKU</th><th className="px-3 py-2">Tanggal</th><th className="px-3 py-2">Stok</th><th className="px-3 py-2">Status</th></tr></thead><tbody>{expiryAlerts.map((product) => { const expired = String(product.expiry_date) < today; return <tr key={product.id} className="border-b border-amber-900/5"><td className="px-3 py-2 font-medium">{product.name}{product.variant_label ? ` — ${product.variant_label}` : ""}</td><td className="px-3 py-2 text-ink/60">{product.sku}</td><td className="px-3 py-2 tabular-nums">{product.expiry_date}</td><td className="px-3 py-2">{product.stock}</td><td className={`px-3 py-2 text-xs font-semibold ${expired ? "text-red-700" : "text-amber-800"}`}>{expired ? "Kedaluwarsa" : "Segera kedaluwarsa"}</td></tr>; })}</tbody></table></div> : <p className="rounded-lg bg-white/70 px-3 py-4 text-sm text-ink/60">Tidak ada produk aktif yang kedaluwarsa dalam 30 hari ke depan.</p>}
      </section>

      <section className="space-y-4 rounded-2xl border border-forest/10 bg-white p-5">
        <div><h2 className="font-semibold">Nomor seri dan garansi per unit</h2><p className="text-sm text-ink/60">Catat unit satu per satu. Nomor seri harus unik di dalam toko ini.</p></div>
        <form action={createProductSerial} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
          <select name="product_id" required defaultValue="" disabled={serialProducts.length === 0} className={input}>
            <option value="" disabled>{serialProducts.length ? "Pilih produk berserial" : "Belum ada produk berserial"}</option>
            {serialProducts.map((p) => <option key={p.id} value={p.id}>{p.name}{p.variant_label ? ` — ${p.variant_label}` : ""}</option>)}
          </select>
          <input name="serial_number" required maxLength={120} placeholder="Nomor seri / IMEI" className={input} />
          <label className="grid gap-1 text-xs text-ink/60">Mulai garansi<input name="warranty_starts_at" type="date" className={input} /></label>
          <label className="grid gap-1 text-xs text-ink/60">Akhir garansi<input name="warranty_ends_at" type="date" className={input} /></label>
          <input name="note" maxLength={250} placeholder="Catatan (opsional)" className={input} />
          <button disabled={serialProducts.length === 0} className="rounded-full bg-forest px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50">Simpan nomor seri</button>
        </form>
        <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm">
          <thead className="border-b border-forest/10 text-ink/60"><tr><th className="px-3 py-2">Produk</th><th className="px-3 py-2">Nomor seri</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Garansi</th><th className="px-3 py-2">Catatan</th><th className="px-3 py-2">Tindakan</th></tr></thead>
          <tbody>
            {(serials ?? []).map((s) => <tr key={s.id} className="border-b border-forest/5"><td className="px-3 py-2">{productNames.get(s.product_id) ?? "Produk"}</td><td className="px-3 py-2 font-mono">{s.serial_number}</td><td className="px-3 py-2 text-xs">{({in_stock:"Tersedia",reserved:"Dipesan",sold:"Terjual",warranty:"Perbaikan/garansi",returned:"Retur layak jual",lost:"Hilang"} as Record<string,string>)[s.status] ?? s.status}</td><td className="px-3 py-2">{s.warranty_starts_at ?? "—"} – {s.warranty_ends_at ?? "—"}</td><td className="px-3 py-2 text-ink/60">{s.note || "—"}</td><td className="px-3 py-2">{s.status === "warranty" ? <div className="flex gap-2"><form action={resolveProductSerialWarranty}><input type="hidden" name="serial_id" value={s.id}/><input type="hidden" name="outcome" value="returned"/><button className="text-xs text-forest underline">Kembali ke stok</button></form><form action={resolveProductSerialWarranty}><input type="hidden" name="serial_id" value={s.id}/><input type="hidden" name="outcome" value="lost"/><button className="text-xs text-red-700 underline">Tandai hilang</button></form></div> : "—"}</td></tr>)}
            {(!serials || serials.length === 0) && <tr><td colSpan={6} className="px-3 py-6 text-center text-ink/50">Belum ada nomor seri yang dicatat.</td></tr>}
          </tbody>
        </table></div>
      </section>

      <section className="space-y-3 rounded-2xl border border-forest/10 bg-white p-5">
        <div><h2 className="font-semibold">Riwayat nomor seri</h2><p className="text-xs text-ink/60">Pendaftaran, penjualan, reservasi, retur, garansi, dan perpindahan cabang.</p></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="border-b border-forest/10 text-ink/60"><tr><th className="px-3 py-2">Waktu</th><th className="px-3 py-2">Serial</th><th className="px-3 py-2">Peristiwa</th><th className="px-3 py-2">Status</th></tr></thead><tbody>
          {(serialEvents ?? []).map((event) => { const serial = Array.isArray(event.product_serials) ? event.product_serials[0] : event.product_serials; return <tr key={event.id} className="border-b border-forest/5"><td className="px-3 py-2 text-xs text-ink/60">{new Date(event.created_at).toLocaleString("id-ID")}</td><td className="px-3 py-2 font-mono text-xs">{serial?.serial_number ?? "—"}</td><td className="px-3 py-2 text-xs">{event.event_type === "registered" ? "Didaftarkan" : event.event_type === "transferred" ? "Pindah cabang" : "Perubahan status"}</td><td className="px-3 py-2 text-xs">{event.from_status ? `${event.from_status} → ${event.to_status}` : event.to_status}</td></tr>; })}
          {(!serialEvents || serialEvents.length === 0) && <tr><td colSpan={4} className="px-3 py-5 text-center text-xs text-ink/50">Belum ada riwayat nomor seri.</td></tr>}
        </tbody></table></div>
      </section>

      <section className="space-y-3 rounded-2xl border border-forest/10 bg-white p-5">
        <div>
          <h2 className="font-semibold">Kategori produk</h2>
          <p className="text-xs text-ink/60">Kategori hanya berlaku untuk toko ini. Menghapus kategori tidak menghapus produk.</p>
        </div>
        <form action={createCategory} className="flex flex-wrap gap-2">
          <input name="name" required maxLength={80} placeholder="Nama kategori baru" className={`${input} min-w-[220px] flex-1`} />
          <button className="rounded-full bg-forest px-4 py-2 text-sm font-medium text-white">Tambah kategori</button>
        </form>
        {(categories ?? []).length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {(categories ?? []).map((category) => (
              <div key={category.id} className="flex items-center gap-2 rounded-lg border border-forest/10 p-2">
                <form action={updateCategory} className="flex min-w-0 flex-1 gap-2">
                  <input type="hidden" name="id" value={category.id} />
                  <input name="name" defaultValue={category.name} required maxLength={80} className="min-w-0 flex-1 rounded-lg border border-forest/15 px-2 py-1.5 text-sm" />
                  <button className="text-xs text-forest">Simpan</button>
                </form>
                <form action={deleteCategory}>
                  <input type="hidden" name="id" value={category.id} />
                  <button className="text-xs text-red-700">Hapus</button>
                </form>
              </div>
            ))}
          </div>
        )}
      </section>

      <form action={createProduct} className="grid gap-3 rounded-2xl border border-forest/10 bg-white p-5 sm:grid-cols-2 lg:grid-cols-7">
        <input name="sku" placeholder="Barcode / SKU" className={input} />
        <input name="name" required placeholder="Nama barang" className={`${input} lg:col-span-2`} />
        <input name="price" type="number" min="0" required placeholder="Harga jual" className={input} />
        <input name="cost" type="number" min="0" placeholder="Harga modal" className={input} />
        <input name="stock" type="number" min="0" placeholder="Stok awal" className={input} />
        <input name="min_stock" type="number" min="0" max="1000000000" placeholder="Stok minimum (0 = mati)" className={input} />
        <input name="variant_label" maxLength={120} placeholder="Varian (opsional)" className={input} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="track_serials" className="h-4 w-4 accent-forest" /> Lacak nomor seri per unit</label>
        <label className="grid gap-1 text-xs text-ink/60">Tanggal kedaluwarsa<input name="expiry_date" type="date" className={input} /></label>
        <label className="grid gap-1 text-xs text-ink/60">Garansi (bulan)<input name="warranty_months" type="number" min="0" max="120" className={input} /></label>
        <p className="text-xs text-ink/50 sm:col-span-2 lg:col-span-7">Produk dengan pelacakan serial wajib memiliki satu nomor seri untuk setiap unit stok sebelum dapat dijual.</p>
        <select name="category_id" defaultValue="" className={input}>
          <option value="">Tanpa kategori</option>
          {(categories ?? []).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
        </select>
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
              <th className="px-4 py-3 font-medium">Varian</th>
              <th className="px-4 py-3 font-medium">Kedaluwarsa</th>
              <th className="px-4 py-3 font-medium">Garansi</th>
              <th className="px-4 py-3 font-medium">Serial</th>
              <th className="px-4 py-3 font-medium">Kategori</th>
              <th className="px-4 py-3 font-medium">Harga</th>
              <th className="px-4 py-3 font-medium">Stok</th>
              <th className="px-4 py-3 font-medium">Stok minimum</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Tambah stok</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {(products ?? []).map((p) => (
              <tr key={p.id} className="border-b border-forest/5 last:border-0">
                <td className="px-4 py-3 font-medium">{p.name}</td>
                <td className="px-4 py-3 text-ink/60">{p.sku || "-"}</td>
                <td className="px-4 py-3 text-ink/60">{p.variant_label || "—"}</td>
                <td className="px-4 py-3 text-ink/60">{p.expiry_date ?? "—"}</td>
                <td className="px-4 py-3 text-ink/60">{p.warranty_months == null ? "—" : `${p.warranty_months} bln`}</td>
                <td className="px-4 py-3 text-xs">{p.track_serials ? <span className="font-semibold text-forest">Aktif</span> : "Tidak"}</td>
                <td className="px-4 py-3 text-ink/60">{p.category_id ? categoryNames.get(p.category_id) ?? "—" : "—"}</td>
                <td className="px-4 py-3">{rupiah(Number(p.price))}</td>
                <td className={`px-4 py-3 ${Number(p.min_stock) > 0 && p.stock <= p.min_stock ? "font-semibold text-red-700" : ""}`}>{p.stock}</td>
                <td className="px-4 py-3 tabular-nums">{Number(p.min_stock) > 0 ? p.min_stock : "—"}</td>
                <td className="px-4 py-3 text-xs">{p.active ? <span className="text-forest">Aktif</span> : <span className="text-ink/50">Nonaktif</span>}</td>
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
                        <label className="grid gap-1 text-xs text-ink/60">Stok minimum (0 untuk menonaktifkan)<input name="min_stock" type="number" min="0" max="1000000000" defaultValue={Number(p.min_stock)} className={input} /></label>
                        <label className="grid gap-1 text-xs text-ink/60">Varian<input name="variant_label" maxLength={120} defaultValue={p.variant_label ?? ""} className={input} /></label>
                        <label className="grid gap-1 text-xs text-ink/60">Kedaluwarsa<input name="expiry_date" type="date" defaultValue={p.expiry_date ?? ""} className={input} /></label>
                        <label className="grid gap-1 text-xs text-ink/60">Garansi (bulan)<input name="warranty_months" type="number" min="0" max="120" defaultValue={p.warranty_months ?? ""} className={input} /></label>
                        <label className="flex items-center gap-2 text-xs text-ink/60"><input type="checkbox" name="track_serials" defaultChecked={p.track_serials} className="h-4 w-4 accent-forest" /> Lacak nomor seri per unit</label>
                        <label className="grid gap-1 text-xs text-ink/60">Kategori
                          <select name="category_id" defaultValue={p.category_id ?? ""} className={input}>
                            <option value="">Tanpa kategori</option>
                            {(categories ?? []).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                          </select>
                        </label>
                        <button className="rounded-full bg-forest py-2 text-sm font-medium text-white">Simpan perubahan</button>
                      </form>
                    </details>
                    {p.active ? (
                      <form action={deleteProduct}>
                        <input type="hidden" name="id" value={p.id} />
                        <button className="text-ink/50 hover:text-red-700">Nonaktifkan</button>
                      </form>
                    ) : (
                      <form action={activateProduct}>
                        <input type="hidden" name="id" value={p.id} />
                        <button className="text-forest">Aktifkan</button>
                      </form>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {(!products || products.length === 0) && (
              <tr>
                <td colSpan={13} className="px-4 py-10 text-center text-ink/50">Belum ada produk.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
