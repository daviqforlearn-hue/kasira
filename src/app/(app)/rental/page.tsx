import { requireManager, getActiveBranchId } from "@/lib/auth-role";
import { createClient } from "@/lib/supabase/server";
import { createRentalAsset, createRentalMaintenance, updateRentalMaintenanceStatus, updateRentalAsset, updateRentalAssetStatus } from "@/app/actions";
import Link from "next/link";

const input = "w-full rounded-xl border border-forest/15 bg-white px-3 py-2.5 text-sm outline-none focus:border-forest";
const money = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);

export default async function RentalPage() {
  const me = await requireManager();
  const supabase = createClient();
  const branchId = await getActiveBranchId(me.storeId, me.userId);
  const [{ data: store }, { data: assets }, { data: bookings }, { data: maintenance }] = await Promise.all([
    supabase.from("stores").select("business_type").eq("id", me.storeId).single(),
    supabase.from("rental_assets").select("id,asset_code,name,category,billing_unit,hourly_rate,daily_rate,deposit_amount,status").eq("store_id", me.storeId).eq("branch_id", branchId ?? "").order("created_at", { ascending: false }),
    supabase.from("rental_bookings").select("id,status").eq("store_id", me.storeId).eq("branch_id", branchId ?? "").in("status", ["pending","confirmed","ongoing"]),
    supabase.from("rental_maintenance").select("id,title,description,cost,status,starts_at,completed_at,asset_id,rental_assets(name,asset_code)").eq("store_id", me.storeId).eq("branch_id", branchId ?? "").order("starts_at", { ascending: false }).limit(50),
  ]);
  if (store?.business_type !== "rental") {
    return <section className="max-w-2xl rounded-3xl border border-forest/10 bg-white p-7"><p className="text-xs font-bold uppercase tracking-widest text-forest/60">Kasira Rental</p><h1 className="mt-3 text-2xl font-semibold">Aktifkan mode usaha rental</h1><p className="mt-2 text-sm leading-6 text-ink/60">Pilih jenis usaha Rental pada Pengaturan untuk mengaktifkan pengelolaan aset dan booking.</p><Link href="/pengaturan" className="mt-5 inline-flex rounded-full bg-forest px-5 py-2.5 text-sm font-semibold text-white">Buka pengaturan</Link></section>;
  }
  return <div className="space-y-8">
    <header className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[.18em] text-forest/60">Operasional rental</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Aset rental</h1><p className="mt-2 text-sm text-ink/60">Kelola unit, tarif, deposit, dan kesiapan aset.</p></div><Link href="/rental/booking" className="rounded-full bg-forest px-5 py-3 text-sm font-semibold text-white">Lihat booking ({bookings?.length ?? 0})</Link></header>
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className="rounded-2xl border border-forest/10 bg-white p-5"><p className="text-xs font-medium text-ink/50">Total unit</p><p className="mt-2 text-3xl font-semibold tabular-nums">{assets?.length ?? 0}</p><p className="mt-1 text-xs text-ink/50">Seluruh aset terdaftar</p></div>
      <div className="rounded-2xl border border-forest/10 bg-white p-5"><p className="text-xs font-medium text-ink/50">Siap disewakan</p><p className="mt-2 text-3xl font-semibold tabular-nums">{(assets ?? []).filter((asset) => asset.status === "available").length}</p><p className="mt-1 text-xs text-ink/50">Status tersedia</p></div>
      <div className="rounded-2xl border border-forest/10 bg-white p-5"><p className="text-xs font-medium text-ink/50">Perawatan</p><p className="mt-2 text-3xl font-semibold tabular-nums">{(assets ?? []).filter((asset) => asset.status === "maintenance").length}</p><p className="mt-1 text-xs text-ink/50">Tidak dapat dibooking</p></div>
      <div className="rounded-2xl border border-forest/10 bg-white p-5"><p className="text-xs font-medium text-ink/50">Booking berjalan</p><p className="mt-2 text-3xl font-semibold tabular-nums">{bookings?.length ?? 0}</p><p className="mt-1 text-xs text-ink/50">Menunggu, dikonfirmasi, atau disewa</p></div>
    </section>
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
    <section className="grid gap-5 xl:grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)]">
      <div className="rounded-2xl border border-forest/10 bg-white p-6">
        <h2 className="font-semibold">Catat perawatan</h2>
        <p className="mt-1 text-xs leading-5 text-ink/50">Simpan riwayat servis, perbaikan, dan biaya perawatan setiap unit.</p>
        {assets?.length ? <form action={createRentalMaintenance} className="mt-4 space-y-3">
          <label className="block text-xs">Pilih unit<select name="asset_id" required className={input + " mt-1"}>{assets.map((asset)=><option key={asset.id} value={asset.id}>{asset.asset_code} — {asset.name}</option>)}</select></label>
          <label className="block text-xs">Judul perawatan<input name="title" required maxLength={120} placeholder="Servis berkala" className={input + " mt-1"}/></label>
          <label className="block text-xs">Catatan<textarea name="description" maxLength={1000} rows={2} className={input + " mt-1"} placeholder="Detail pekerjaan atau komponen yang diganti"/></label>
          <label className="block text-xs">Biaya (Rp)<input name="cost" type="number" min="0" step="1" defaultValue="0" required className={input + " mt-1"}/></label>
          <button className="rounded-full bg-forest px-5 py-2.5 text-sm font-semibold text-white">Simpan catatan</button>
        </form> : <p className="mt-4 text-sm text-ink/50">Tambahkan unit sebelum mencatat perawatan.</p>}
      </div>
      <div className="rounded-2xl border border-forest/10 bg-white">
        <div className="border-b border-forest/10 px-6 py-4"><h2 className="font-semibold">Riwayat perawatan</h2><p className="mt-1 text-xs text-ink/50">50 catatan terbaru</p></div>
        {maintenance?.length ? <div className="divide-y divide-forest/10">{maintenance.map((item)=> {
          const asset = Array.isArray(item.rental_assets) ? item.rental_assets[0] : item.rental_assets;
          const labels: Record<string,string> = { scheduled: "Terjadwal", in_progress: "Dikerjakan", completed: "Selesai", cancelled: "Dibatalkan" };
          return <div key={item.id} className="flex flex-wrap items-start justify-between gap-3 px-6 py-4">
            <div className="min-w-0"><p className="font-semibold">{item.title}</p><p className="mt-1 text-xs text-ink/50">{asset?.asset_code ?? "Unit"} · {asset?.name ?? "Aset"}</p>{item.description ? <p className="mt-2 text-xs leading-5 text-ink/60">{item.description}</p> : null}<p className="mt-2 text-xs font-medium">{money(Number(item.cost))}</p></div>
            <div className="flex flex-col items-end gap-2"><span className="rounded-full bg-sand px-3 py-1 text-xs font-semibold">{labels[item.status] ?? item.status}</span>{["scheduled","in_progress"].includes(item.status) ? <form action={updateRentalMaintenanceStatus} className="flex items-center gap-2"><input type="hidden" name="id" value={item.id}/><select name="status" defaultValue={item.status} aria-label={"Status perawatan " + item.title} className="rounded-lg border border-forest/15 bg-white px-2 py-1.5 text-xs">{item.status === "scheduled" ? <option value="in_progress">Mulai dikerjakan</option> : <option value="completed">Tandai selesai</option>}<option value="cancelled">Batalkan</option></select><button className="rounded-full border border-forest/20 px-3 py-1.5 text-xs font-semibold text-forest">Simpan</button></form> : null}</div>
          </div>;
        })}</div> : <p className="px-6 py-10 text-center text-sm text-ink/50">Belum ada catatan perawatan.</p>}
      </div>
    </section>
    <section className="overflow-hidden rounded-2xl border border-forest/10 bg-white"><div className="border-b border-forest/10 px-6 py-4"><h2 className="font-semibold">Daftar unit</h2><p className="mt-1 text-xs text-ink/50">{assets?.length ?? 0} aset terdaftar</p></div>
      {assets?.length ? <div className="divide-y divide-forest/10">{assets.map((asset) => <div key={asset.id} className="grid gap-4 px-6 py-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
<div className="flex items-start justify-between gap-3 lg:block">
<div><p className="font-semibold">{asset.name}</p><p className="mt-1 text-xs text-ink/50">{asset.asset_code} · {asset.category || "Tanpa kategori"}</p><p className="mt-2 text-sm font-semibold">{money(Number(asset.billing_unit === "daily" ? asset.daily_rate : asset.hourly_rate))} <span className="font-normal text-ink/50">/ {asset.billing_unit === "daily" ? "hari" : "jam"}</span></p><p className="mt-1 text-xs text-ink/50">Deposit {money(Number(asset.deposit_amount))}</p></div>
<form action={updateRentalAssetStatus} className="flex items-center gap-2 lg:mt-4"><input type="hidden" name="id" value={asset.id}/><select name="status" defaultValue={asset.status} aria-label={"Status " + asset.name} className="rounded-lg border border-forest/15 bg-white px-2 py-2 text-xs"><option value="available">Tersedia</option><option value="maintenance">Perawatan</option><option value="inactive">Nonaktif</option></select><button className="rounded-full border border-forest/20 px-3 py-2 text-xs font-semibold text-forest">Simpan status</button></form>
</div>
<details className="rounded-xl border border-forest/10 bg-sand/20 p-3"><summary className="cursor-pointer text-sm font-semibold text-forest">Edit detail unit</summary>
<form action={updateRentalAsset} className="mt-4 grid gap-3 sm:grid-cols-2"><input type="hidden" name="id" value={asset.id}/>
<label className="text-xs">Nama aset<input name="name" required maxLength={120} defaultValue={asset.name} className={input + " mt-1"}/></label>
<label className="text-xs">Kode aset<input name="asset_code" required maxLength={40} defaultValue={asset.asset_code} className={input + " mt-1 uppercase"}/></label>
<label className="text-xs">Kategori<input name="category" maxLength={80} defaultValue={asset.category ?? ""} className={input + " mt-1"}/></label>
<label className="text-xs">Satuan tarif<select name="billing_unit" defaultValue={asset.billing_unit} className={input + " mt-1"}><option value="daily">Per hari</option><option value="hourly">Per jam</option></select></label>
<label className="text-xs">Tarif per hari<input name="daily_rate" type="number" min="0" step="1" required defaultValue={Number(asset.daily_rate)} className={input + " mt-1"}/></label>
<label className="text-xs">Tarif per jam<input name="hourly_rate" type="number" min="0" step="1" required defaultValue={Number(asset.hourly_rate)} className={input + " mt-1"}/></label>
<label className="text-xs sm:col-span-2">Deposit<input name="deposit_amount" type="number" min="0" step="1" required defaultValue={Number(asset.deposit_amount)} className={input + " mt-1"}/></label>
<button className="rounded-full bg-forest px-5 py-2.5 text-xs font-semibold text-white sm:col-span-2">Simpan perubahan unit</button></form></details></div>)}</div> : <p className="px-6 py-10 text-center text-sm text-ink/50">Belum ada aset. Tambahkan unit pertama melalui formulir di atas.</p>}
    </section>
  </div>;
}