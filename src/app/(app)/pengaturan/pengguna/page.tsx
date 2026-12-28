import { requireStoreManager } from "@/lib/auth-role";
import { createClient } from "@/lib/supabase/server";
import { updateStaff, resetStaffPassword } from "@/app/actions";
import StaffAddForm from "@/components/staff-add-form";

const input = "rounded-lg border border-forest/15 bg-white px-2 py-1.5 text-sm outline-none focus:border-forest";

export default async function PenggunaPage() {
  const me = await requireStoreManager();
  const supabase = createClient();
  const { data: members } = await supabase
    .from("store_members")
    .select("id, email, role, active")
    .order("created_at");

  return (
    <div className="max-w-3xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Pengguna</h1>
        <p className="mt-1 text-sm text-ink/60">
          Tambah kasir atau admin, ubah peran, reset kata sandi, dan nonaktifkan akun.
          Staf bisa mengganti kata sandinya sendiri di menu Pengaturan.
        </p>
      </div>

      <section className="rounded-2xl border border-forest/10 bg-white p-6">
        <h2 className="mb-4 font-semibold">Tambah pengguna</h2>
        <StaffAddForm canAddAdmin={me.role === "pemilik"} />
      </section>

      <section className="overflow-x-auto rounded-2xl border border-forest/10 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-forest/10 text-ink/60">
            <tr>
              <th className="px-4 py-3 font-medium">Email</th>
              <th className="px-4 py-3 font-medium">Peran dan status</th>
              <th className="px-4 py-3 font-medium">Kata sandi baru</th>
            </tr>
          </thead>
          <tbody>
            {(members ?? []).map((m) => (
              <tr key={m.id} className="border-b border-forest/5 last:border-0">
                <td className="px-4 py-3 font-medium">{m.email}</td>
                <td className="px-4 py-3">
                  <form action={updateStaff} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="id" value={m.id} />
                    <select name="role" defaultValue={m.role} className={input}>
                      <option value="kasir">Kasir</option>
                      {(me.role === "pemilik" || m.role === "admin") && <option value="admin">Admin</option>}
                    </select>
                    <label className="flex items-center gap-1 text-xs">
                      <input type="checkbox" name="active" value="1" defaultChecked={m.active} /> Aktif
                    </label>
                    <button className="rounded-full border border-forest px-3 py-1 text-xs text-forest">Simpan</button>
                  </form>
                </td>
                <td className="px-4 py-3">
                  <form action={resetStaffPassword} className="flex gap-2">
                    <input type="hidden" name="id" value={m.id} />
                    <input name="password" type="password" minLength={6} required placeholder="Min. 6 karakter" className={input} />
                    <button className="rounded-full border border-forest px-3 py-1 text-xs text-forest">Reset</button>
                  </form>
                </td>
              </tr>
            ))}
            {(!members || members.length === 0) && (
              <tr>
                <td colSpan={3} className="px-4 py-10 text-center text-ink/50">Belum ada staf. Tambahkan di atas.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
