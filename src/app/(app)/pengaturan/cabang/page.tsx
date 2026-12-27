import { requireManager } from "@/lib/auth-role";
import { createClient } from "@/lib/supabase/server";
import { createBranch, assignBranchMember } from "@/app/actions";

const input = "w-full rounded-lg border border-forest/15 bg-white px-3 py-2.5 text-sm outline-none focus:border-forest";
const card = "space-y-4 rounded-2xl border border-forest/10 bg-white p-5";

export default async function CabangPage() {
  const me = await requireManager();
  const supabase = createClient();
  const [{ data: store }, { data: branches }, { data: members }, { data: assignments }] = await Promise.all([
    supabase.from("stores").select("plan,trial_status,trial_ends_at").eq("id", me.storeId).maybeSingle(),
    supabase.from("store_branches").select("id,code,name,address,is_primary,active,created_at").eq("store_id", me.storeId).order("is_primary", { ascending: false }).order("name"),
    supabase.from("store_members").select("user_id,email,role").eq("store_id", me.storeId).eq("active", true).order("email"),
    supabase.from("branch_members").select("branch_id,user_id,role,active").eq("store_id", me.storeId),
  ]);
  const owner = me.role === "pemilik";
  const isStoreManager = me.scope === "store";
  const branchCounts = (branches ?? []).filter((branch) => branch.active).length;
  const trialActive = store?.trial_status === "active" && !!store.trial_ends_at && new Date(store.trial_ends_at).getTime() > Date.now();
  const canManageMulti = store?.plan === "multi" && (store.trial_status !== "active" || trialActive);
  const assignmentsByBranch = new Map<string, typeof assignments>();
  for (const assignment of assignments ?? []) assignmentsByBranch.set(assignment.branch_id, [...(assignmentsByBranch.get(assignment.branch_id) ?? []), assignment]);
  return <div className="max-w-4xl space-y-7">
    <header><h1 className="text-2xl font-semibold tracking-tight">Manajemen cabang</h1><p className="mt-1 text-sm text-ink/60">Atur lokasi operasional, akses staf, dan persediaan per cabang.</p></header>
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Daftar cabang</h2><p className="text-sm text-ink/60">{branchCounts} cabang aktif · Paket {store?.plan ?? "gratis"}</p></div><span className="rounded-full bg-forest/5 px-3 py-1 text-xs font-semibold text-forest">{canManageMulti ? "Maks. 5 cabang" : "1 cabang"}</span></div>
      <div className="grid gap-3 md:grid-cols-2">{(branches ?? []).map((branch) => <article key={branch.id} className="rounded-xl border border-forest/10 p-4"><div className="flex items-start justify-between gap-3"><div><p className="font-semibold">{branch.name}</p><p className="mt-1 text-xs text-ink/55">{branch.code}{branch.is_primary ? " · Cabang utama" : ""}</p></div><span className="text-xs text-ink/50">{branch.active ? "Aktif" : "Nonaktif"}</span></div><p className="mt-2 text-sm text-ink/65">{branch.address || "Alamat belum diisi"}</p><p className="mt-3 text-xs text-ink/50">{(assignmentsByBranch.get(branch.id) ?? []).filter((x) => x.active).length} penugasan staf</p></article>)}</div>
      {isStoreManager && canManageMulti && branchCounts < 5 && <form action={createBranch} className="grid gap-3 border-t border-forest/10 pt-4 sm:grid-cols-3"><label className="text-xs text-ink/60">Kode cabang<input name="code" required maxLength={20} placeholder="BANDAACEH" className={input}/></label><label className="text-xs text-ink/60">Nama cabang<input name="name" required maxLength={100} placeholder="Cabang Banda Aceh" className={input}/></label><label className="text-xs text-ink/60">Alamat<input name="address" maxLength={250} placeholder="Alamat cabang" className={input}/></label><button className="min-h-11 rounded-full bg-forest px-4 text-sm font-semibold text-white sm:col-span-3">Tambah cabang</button></form>}
      {isStoreManager && !canManageMulti && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{store?.trial_status === "expired" || (store?.trial_status === "active" && !trialActive) ? "Trial telah berakhir. Cabang tambahan tetap tersimpan tetapi nonaktif sampai paket Multi-Cabang diaktifkan kembali." : "Penambahan cabang memerlukan paket Multi-Cabang. Data cabang utama tetap aman."}</p>}
    </section>
    <section className={card}><div><h2 className="font-semibold">Penugasan staf per cabang</h2><p className="text-sm text-ink/60">Staf hanya dapat membaca data cabang yang ditugaskan. Pemilik usaha tetap dapat mengakses seluruh cabang.</p></div>
      {(branches ?? []).filter((b) => b.active).map((branch) => <div key={branch.id} className="space-y-3 border-t border-forest/10 pt-3"><h3 className="text-sm font-semibold">{branch.name}</h3><div className="flex flex-wrap gap-2">{(assignmentsByBranch.get(branch.id) ?? []).filter((a) => a.active).map((a) => <span key={a.user_id} className="rounded-full bg-forest/5 px-3 py-1 text-xs">{members?.find((m) => m.user_id === a.user_id)?.email ?? a.user_id} · {a.role}</span>)}</div>
        {members && members.length > 0 && <form action={assignBranchMember} className="grid gap-2 sm:grid-cols-[1fr_140px_auto]"><input type="hidden" name="branch_id" value={branch.id}/><select name="user_id" required defaultValue="" className={input}><option value="" disabled>Pilih staf aktif</option>{members.map((m) => <option key={m.user_id} value={m.user_id}>{m.email} ({m.role})</option>)}</select><select name="role" defaultValue="kasir" className={input}><option value="kasir">Kasir</option><option value="admin">Admin cabang</option></select><button className="min-h-11 rounded-full border border-forest/20 px-4 text-sm font-semibold text-forest">Tugaskan</button></form>}
      </div>)}
    </section>
  </div>;
}
