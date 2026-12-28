import { requireManager, getActiveBranchId } from "@/lib/auth-role";
import { createClient } from "@/lib/supabase/server";
import { createPromotionEvent, deletePromotionEvent, updatePromotionEvent } from "@/app/actions";

const input = "w-full rounded-xl border border-forest/15 bg-white px-3 py-2.5 text-sm outline-none focus:border-forest";
const dateLabel = (value: string) => new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(new Date(value));

export default async function PromotionsPage() {
  const me = await requireManager();
  const supabase = createClient();
  const branchId = await getActiveBranchId(me.storeId, me.userId);
  const { data: events, error } = await supabase
    .from("promotion_events")
    .select("id,name,code,discount_percent,starts_at,ends_at,max_redemptions,active,created_at")
    .eq("store_id", me.storeId)
    .eq("branch_id", branchId ?? "")
    .order("created_at", { ascending: false });
  if (error) throw new Error("Data event diskon belum dapat dimuat.");

  return (
    <div className="space-y-8">
      <header>
        <p className="text-xs font-bold uppercase tracking-[.18em] text-forest/60">Pemasaran usaha</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Event & diskon</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-ink/60">Buat dan kelola kode promosi dengan periode dan batas penggunaan. Data event disimpan terpisah untuk setiap usaha.</p>
      </header>

      <section className="rounded-2xl border border-forest/10 bg-white p-6">
        <h2 className="font-semibold">Buat event baru</h2>
        <form action={createPromotionEvent} className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="text-sm sm:col-span-2">Nama event
            <input name="name" required maxLength={100} placeholder="Promo akhir tahun" className={input + " mt-1"}/>
          </label>
          <label className="text-sm">Kode promo
            <input name="code" required minLength={3} maxLength={20} pattern="[A-Za-z0-9-]{3,20}" placeholder="HEMAT10" className={input + " mt-1 uppercase"}/>
          </label>
          <label className="text-sm">Diskon (%)
            <input name="discount_percent" type="number" required min="0.01" max="100" step="0.01" defaultValue="10" className={input + " mt-1"}/>
          </label>
          <label className="text-sm">Mulai (WIB)
            <input name="starts_at" type="datetime-local" required className={input + " mt-1"}/>
          </label>
          <label className="text-sm">Selesai (WIB)
            <input name="ends_at" type="datetime-local" required className={input + " mt-1"}/>
          </label>
          <label className="text-sm">Batas penggunaan (opsional)
            <input name="max_redemptions" type="number" min="1" max="10000000" step="1" placeholder="Kosong = tanpa batas" className={input + " mt-1"}/>
          </label>
          <div className="flex items-end">
            <button className="rounded-full bg-forest px-6 py-3 text-sm font-semibold text-white">Simpan event</button>
          </div>
        </form>
        <p className="mt-3 text-xs leading-5 text-ink/50">Periode memakai WIB. Kode promo unik dalam satu usaha. Kode promo sudah tercatat, tetapi belum mengubah total transaksi akun nyata. Integrasi checkout akan diaktifkan setelah validasi perhitungan dan pembayaran selesai.</p>
      </section>

      <section className="space-y-4">
        <div className="flex items-end justify-between gap-3">
          <div><h2 className="font-semibold">Daftar event</h2><p className="mt-1 text-xs text-ink/50">{events?.length ?? 0} event tersimpan</p></div>
        </div>
        {events?.length ? events.map((event) => (
          <article key={event.id} className="rounded-2xl border border-forest/10 bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><h3 className="text-lg font-semibold">{event.name}</h3><p className="mt-1 text-sm text-ink/60">Kode <span className="font-bold tracking-wider text-forest">{event.code}</span> · Diskon {Number(event.discount_percent)}%</p></div>
              <span className={event.active ? "rounded-full bg-lime-100 px-3 py-1.5 text-xs font-semibold text-forest" : "rounded-full bg-sand px-3 py-1.5 text-xs font-semibold text-ink/60"}>{event.active ? "Aktif" : "Nonaktif"}</span>
            </div>
            <div className="mt-4 grid gap-3 border-t border-forest/10 pt-4 text-sm sm:grid-cols-3">
              <p><span className="block text-xs text-ink/50">Periode mulai</span><strong>{dateLabel(event.starts_at)}</strong></p>
              <p><span className="block text-xs text-ink/50">Periode selesai</span><strong>{dateLabel(event.ends_at)}</strong></p>
              <p><span className="block text-xs text-ink/50">Batas penggunaan</span><strong>{event.max_redemptions ? `${event.max_redemptions} kali` : "Tanpa batas"}</strong></p>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <form action={updatePromotionEvent}><input type="hidden" name="id" value={event.id}/><input type="hidden" name="active" value={event.active ? "0" : "1"}/><button className="rounded-full border border-forest/20 px-4 py-2 text-xs font-semibold text-forest">{event.active ? "Nonaktifkan" : "Aktifkan"}</button></form>
              <form action={deletePromotionEvent}><input type="hidden" name="id" value={event.id}/><button className="rounded-full border border-red-200 px-4 py-2 text-xs font-semibold text-red-700">Hapus event</button></form>
            </div>
          </article>
        )) : <div className="rounded-2xl border border-dashed border-forest/20 bg-white p-10 text-center text-sm text-ink/50">Belum ada event diskon. Buat event pertama melalui formulir di atas.</div>}
      </section>
    </div>
  );
}
