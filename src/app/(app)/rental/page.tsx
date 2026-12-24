import { requireManager } from "@/lib/auth-role";
import { createClient } from "@/lib/supabase/server";
import { createRentalAsset, updateRentalAssetStatus } from "@/app/actions";
import Link from "next/link";

const input = "w-full rounded-xl border border-forest/15 bg-white px-3 py-2.5 text-sm outline-none focus:border-forest";
const money = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);

export default async function RentalPage() {
  const me = await requireManager();
  const supabase = createClient();
  const [{ data: store }, { data: assets }, { data: bookings }] = await Promise.all([
    supabase.from("stores").select("business_type").eq("id", me.storeId).single(),
    supabase.from("rental_assets").select("id,asset_code,name,category,billing_unit,hourly_rate,daily_rate,deposit_amount,status").eq("store_id", me.storeId).order("created_at", { ascending: false }),
    supabase.from("rental_bookings").select("id,status").eq("store_id", me.storeId).in("status", ["pending","confirmed","ongoing"]),
  ]);
  if (store?.business_type !== "rental") {
    return <section className="max-w-2xl rounded-3xl border border-forest/10 bg-white p-7"><p className="text-xs font-bold uppercase tracking-widest text-forest/60">Kasira Rental</p><h1 className="mt-3 text-2xl font-semibold">Aktifkan mode usaha rental</h1><p className="mt-2 text-sm leading-6 text-ink/60">Pilih jenis usaha Rental pada Pengaturan untuk mengaktifkan pengelolaan aset dan booking.</p><Link href="/pengaturan" className="mt-5 inline-flex rounded-full bg-forest px-5 py-2.5 text-sm font-semibold text-white">Buka pengaturan</Link></section>;
  }
  return <div className="space-y-8">
    <header className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[.18em] text-forest/60">Operasional rental</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Aset rental</h1><p className="mt-2 text-sm text-ink/60">Kelola unit, tarif, deposit, dan kesiapan aset.</p></div><Link href="/rental/booking" className="rounded-full bg-forest px-5 py-3 text-sm font-semibold text-white">Lihat booking ({bookings?.length ?? 0})</Link></header>
    <section className="rounded-2xl border border-forest/10 bg-white p-6"><h2 className="font-semibold">Tambah aset atau unit</h2><form action={createRentalAsset} className="mt-4 grid gap-4 sm:grid-cols-2">
      <label className="text-sm">Nama aset<input name="name" required maxLength={120} placeholder="Contoh: Toyota Avanza Veloz" className={input + " mt-1"}/></label>
      <label className="text-sm">Kode aset / nomor unit<input name="asset_code" required maxLength={40} placeholder="AVZ-001" className={input + " mt-1"}/></label>
      <label className="text-sm">Kategori<input name="category" maxLength={80} placeholder="Mobil, motor, alat, kamar..." className={input + " mt-1"}/></label>
      <label className="text-sm">Satuan tarif<select name="billing_unit" className={input + " mt-1"}><option value="daily">Per hari</option><option value="hourly">Per jam</option></select></label>
      <label className="text-sm">Tarif per hari (Rp)<input name="daily_rate" type="number" min="0" step="1" defaultValue="0" className={input + " mt-1"}/></label>
      <label className="text-sm">Tarif per jam (Rp)<input name="hourly_rate" type="number" min="0" step="1" defaultValue="0" className={input + " mt-1"}/></label>
      <label className="text-sm sm:col-span-2">Deposit / jaminan (Rp)<input name="deposit_amount" type="number" min="0" step="1" defaultValue="0" className={input + " mt-1"}/></label>
      <div className="sm:col-span-2"><button className="rounded-full bg-forest px-6 py-3 text-sm font-semibold text-white">Simpan aset</button></div>
    </form></section>
    <section className="overflow-hidden rounded-2xl border border-forest/10 bg-white"><div className="border-b border-forest/10 px-6 py-4"><h2 className="font-semibold">Daftar unit</h2><p className="mt-1 text-xs text-ink/50">{assets?.length ?? 0} aset terdaftar</p></div>
      {assets?.length ? <div className="divide-y divide-forest/10">{assets.map((asset) => <div key={asset.id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-4"><div><p className="font-semibold">{asset.name}</p><p className="mt-1 text-xs text-ink/50">{asset.asset_code} · {asset.category || "Tanpa kategori"} · {asset.billing_unit === "daily" ? "Tarif harian" : "Tarif per jam"}</p></div><div className="text-right"><p className="text-sm font-semibold">{money(Number(asset.billing_unit === "daily" ? asset.daily_rate : asset.hourly_rate))}</p><p className="mt-1 text-xs text-ink/50">Deposit {money(Number(asset.deposit_amount))}</p><form action={updateRentalAssetStatus} className="mt-2 flex items-center justify-end gap-2"><input type="hidden" name="id" value={asset.id}/><select name="status" defaultValue={asset.status} aria-label={"Status " + asset.name} className="rounded-lg border border-forest/15 bg-white px-2 py-1 text-xs"><option value="available">Tersedia</option><option value="maintenance">Perawatan</option><option value="inactive">Nonaktif</option></select><button className="rounded-full border border-forest/20 px-3 py-1 text-xs font-semibold text-forest">Ubah</button></form></div></div>)}</div> : <p className="px-6 py-10 text-center text-sm text-ink/50">Belum ada aset. Tambahkan unit pertama melalui formulir di atas.</p>}
    </section>
  </div>;
}