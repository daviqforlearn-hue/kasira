import { requireManager, getActiveBranchId } from "@/lib/auth-role";
import { createClient } from "@/lib/supabase/server";
import { createCustomer, updateCustomer } from "@/app/actions";

const input = "w-full rounded-lg border border-forest/15 bg-white px-3 py-2 text-sm outline-none focus:border-forest";

export default async function CustomersPage() {
  const me = await requireManager();
  const supabase = createClient();
  const branchId = await getActiveBranchId(me.storeId, me.userId);
  const { data: customers, error } = await supabase.from("customers")
    .select("id,name,phone,email,member_code,discount_percent,active")
    .eq("store_id", me.storeId).eq("branch_id", branchId ?? "").order("name");
  return (
    <div className="max-w-5xl space-y-7">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Pelanggan dan member</h1>
        <p className="mt-1 text-sm text-ink/60">Kelola data pelanggan dan persentase diskon member. Diskon akan dipakai setelah integrasi perhitungan kasir selesai.</p>
      </div>
      <section className="rounded-2xl border border-forest/10 bg-white p-6">
        <h2 className="mb-4 font-semibold">Tambah pelanggan</h2>
        <form action={createCustomer} className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Nama pelanggan<input name="name" required maxLength={120} className={input}/></label>
          <label className="text-sm">Kode member<input name="member_code" required maxLength={32} className={input}/></label>
          <label className="text-sm">Nomor telepon<input name="phone" maxLength={30} className={input}/></label>
          <label className="text-sm">Email<input name="email" type="email" maxLength={254} className={input}/></label>
          <label className="text-sm">Diskon member (%)<input name="discount_percent" type="number" min="0" max="100" step="0.01" defaultValue="0" className={input}/></label>
          <div className="flex items-end"><button className="rounded-full bg-forest px-5 py-2 text-sm font-medium text-white">Simpan pelanggan</button></div>
        </form>
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">Daftar pelanggan ({customers?.length ?? 0})</h2>
        {error ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">Data pelanggan gagal dimuat.</p> : null}
        {(customers ?? []).map((customer) => (
          <form key={customer.id} action={updateCustomer} className="grid gap-3 rounded-2xl border border-forest/10 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
            <input type="hidden" name="id" value={customer.id}/>
            <label className="text-xs text-ink/60">Nama<input name="name" required maxLength={120} defaultValue={customer.name} className={input}/></label>
            <label className="text-xs text-ink/60">Kode member<input name="member_code" required maxLength={32} defaultValue={customer.member_code} className={input}/></label>
            <label className="text-xs text-ink/60">Telepon<input name="phone" maxLength={30} defaultValue={customer.phone} className={input}/></label>
            <label className="text-xs text-ink/60">Email<input name="email" type="email" maxLength={254} defaultValue={customer.email} className={input}/></label>
            <label className="text-xs text-ink/60">Diskon (%)<input name="discount_percent" type="number" min="0" max="100" step="0.01" defaultValue={Number(customer.discount_percent)} className={input}/></label>
            <label className="flex items-center gap-2 self-end text-sm"><input type="checkbox" name="active" value="1" defaultChecked={customer.active}/> Aktif</label>
            <div className="flex items-end"><button className="rounded-full border border-forest px-5 py-2 text-sm text-forest">Simpan perubahan</button></div>
          </form>
        ))}
        {!error && (!customers || customers.length === 0) ? <p className="rounded-xl border border-dashed border-forest/20 p-8 text-center text-sm text-ink/50">Belum ada pelanggan.</p> : null}
      </section>
    </div>
  );
}
