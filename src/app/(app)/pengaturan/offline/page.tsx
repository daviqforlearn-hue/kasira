import { requireManager } from "@/lib/auth-role";
import { createClient } from "@/lib/supabase/server";
import { resolveOfflineSaleConflict } from "@/app/actions";
import { rupiah } from "@/lib/format";

export default async function OfflineSalesPage() {
  const me = await requireManager();
  const supabase = createClient();
  const [{ data: rows, error }, { data: branches }, { data: shifts }] = await Promise.all([
    supabase.from("offline_sales").select("id,branch_id,cashier_id,client_created_at,created_at,paid,status,conflict_reason,resolution_note,payload,snapshot,sale_id").eq("store_id", me.storeId).in("status", ["conflict","failed","queued"]).order("created_at", { ascending: false }).limit(200),
    supabase.from("store_branches").select("id,name").eq("store_id", me.storeId),
    supabase.from("cashier_shifts").select("id,branch_id,cashier_id,cashier_email,opened_at").eq("store_id", me.storeId).eq("status", "open").order("opened_at", { ascending: false }),
  ]);
  if (error) throw new Error("Gagal memuat antrean transaksi offline.");
  const branchNames = new Map((branches ?? []).map((branch) => [branch.id, branch.name]));
  return <div className="max-w-5xl space-y-6">
    <header><h1 className="text-2xl font-semibold tracking-tight">Sinkronisasi transaksi offline</h1><p className="mt-1 text-sm text-ink/60">Periksa transaksi yang mengalami konflik stok, perubahan harga, atau shift. Retry hanya dilakukan setelah penyebab konflik dibereskan.</p></header>
    {(rows ?? []).length === 0 ? <section className="rounded-2xl border border-forest/10 bg-white p-8 text-center"><p className="font-medium">Tidak ada transaksi yang perlu ditangani.</p><p className="mt-1 text-sm text-ink/55">Transaksi yang berhasil tersinkron tidak ditampilkan di antrean ini.</p></section> :
      <div className="space-y-3">{(rows ?? []).map((row) => <article key={row.id} className="space-y-3 rounded-2xl border border-forest/10 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold">#{row.id.slice(0,8).toUpperCase()} · {rupiah(Number(row.paid))}</p><p className="mt-1 text-xs text-ink/55">{branchNames.get(row.branch_id) ?? "Cabang"} · {new Date(row.client_created_at).toLocaleString("id-ID",{timeZone:"Asia/Jakarta"})}</p></div><span className={row.status==="conflict"?"rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-700":"rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800"}>{row.status}</span></div>
        <p className="rounded-lg bg-sand/40 p-3 text-sm">{row.conflict_reason || "Menunggu proses sinkronisasi."}</p>
        <div className="grid gap-2 text-xs text-ink/60 sm:grid-cols-3"><span>{Array.isArray(row.payload?.items)?row.payload.items.length:0} baris barang</span><span>Kasir: {row.cashier_id.slice(0,8)}</span><span>Harga saat offline: {rupiah(Number(row.snapshot?.total ?? 0))}</span></div>
        {row.status==="conflict"||row.status==="failed" ? <div className="flex flex-wrap gap-2 border-t border-forest/10 pt-3">
          <form action={resolveOfflineSaleConflict} className="flex flex-1 flex-wrap gap-2"><input type="hidden" name="offline_sale_id" value={row.id}/><input type="hidden" name="resolution_action" value="retry"/><select name="new_shift_id" defaultValue="" className="min-w-[190px] rounded-lg border border-forest/15 px-3 py-2 text-xs"><option value="">Gunakan shift asal</option>{(shifts ?? []).filter((shift) => shift.branch_id === row.branch_id && shift.cashier_id === row.cashier_id).map((shift) => <option key={shift.id} value={shift.id}>Shift aktif · {new Date(shift.opened_at).toLocaleString("id-ID",{timeZone:"Asia/Jakarta"})}</option>)}</select><input name="note" maxLength={500} placeholder="Catatan setelah koreksi stok/harga" className="min-w-[180px] flex-1 rounded-lg border border-forest/15 px-3 py-2 text-xs"/><button className="min-h-10 rounded-full bg-forest px-4 text-xs font-semibold text-white">Kirim ulang</button></form>
          <form action={resolveOfflineSaleConflict}><input type="hidden" name="offline_sale_id" value={row.id}/><input type="hidden" name="resolution_action" value="reject"/><input type="hidden" name="note" value="Ditolak oleh pengelola"/><button className="min-h-10 rounded-full border border-red-200 px-4 text-xs font-semibold text-red-700">Tolak transaksi</button></form>
        </div> : <p className="text-xs text-ink/55">Transaksi akan dicoba kembali otomatis saat perangkat kasir tersambung.</p>}
      </article>)}</div>}
  </div>;
}
