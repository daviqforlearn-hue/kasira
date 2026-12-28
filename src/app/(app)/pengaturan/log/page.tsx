import { requireManager, getActiveBranchId } from "@/lib/auth-role";
import { createClient } from "@/lib/supabase/server";

const LABEL: Record<string, string> = {
  login: "Masuk",
  tambah_produk: "Tambah produk",
  ubah_produk: "Ubah produk",
  ubah_harga: "Ubah harga",
  hapus_produk: "Hapus produk",
  tambah_stok: "Tambah stok",
  penjualan: "Penjualan",
  ganti_paket: "Ganti paket",
  ubah_toko: "Ubah toko",
  tambah_staf: "Tambah pengguna",
  ubah_staf: "Ubah pengguna",
  reset_password_staf: "Reset kata sandi staf",
};

export default async function LogPage() {
  const me = await requireManager();
  const supabase = createClient();
  const branchId = await getActiveBranchId(me.storeId, me.userId);
  const [{ data: logs }, { data: members }] = await Promise.all([
    supabase
      .from("activity_logs")
      .select("id, action, detail, user_id, created_at")
      .eq("branch_id", branchId ?? "")
      .order("created_at", { ascending: false })
      .limit(200),
    supabase.from("store_members").select("user_id, email"),
  ]);

  const emailOf = new Map<string, string>((members ?? []).map((m) => [m.user_id, m.email]));

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Log aktivitas</h1>
        <p className="mt-1 text-sm text-ink/60">200 aktivitas terakhir. Log tidak bisa diubah atau dihapus dari aplikasi.</p>
      </div>
      <section className="overflow-x-auto rounded-2xl border border-forest/10 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-forest/10 text-ink/60">
            <tr>
              <th className="px-4 py-3 font-medium">Waktu</th>
              <th className="px-4 py-3 font-medium">Oleh</th>
              <th className="px-4 py-3 font-medium">Aktivitas</th>
              <th className="px-4 py-3 font-medium">Detail</th>
            </tr>
          </thead>
          <tbody>
            {(logs ?? []).map((l) => (
              <tr key={l.id} className="border-b border-forest/5 last:border-0 align-top">
                <td className="whitespace-nowrap px-4 py-3 text-ink/70">
                  {new Date(l.created_at).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" })}
                </td>
                <td className="px-4 py-3">{emailOf.get(l.user_id) ?? "Pemilik"}</td>
                <td className="px-4 py-3 font-medium">{LABEL[l.action] ?? l.action}</td>
                <td className="px-4 py-3 break-all font-mono text-xs text-ink/60">
                  {Object.keys(l.detail ?? {}).length ? JSON.stringify(l.detail) : "-"}
                </td>
              </tr>
            ))}
            {(!logs || logs.length === 0) && (
              <tr>
                <td colSpan={4} className="px-4 py-10 text-center text-ink/50">Belum ada aktivitas.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
