import { createClient } from "@/lib/supabase/server";
import { updateStore } from "@/app/actions";

export default async function PengaturanPage() {
  const supabase = createClient();
  const { data: store } = await supabase.from("stores").select("id, name, address, plan").single();

  const input = "w-full rounded-lg border border-forest/15 bg-white px-3 py-2.5 outline-none focus:border-forest";

  return (
    <div className="max-w-xl space-y-8">
      <h1 className="text-2xl font-semibold tracking-tight">Pengaturan</h1>

      {store && (
        <form action={updateStore} className="space-y-4 rounded-2xl border border-forest/10 bg-white p-6">
          <input type="hidden" name="id" value={store.id} />
          <label className="block text-sm">
            <span className="mb-1 block text-ink/70">Nama toko</span>
            <input name="name" defaultValue={store.name} required className={input} />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-ink/70">Alamat</span>
            <textarea name="address" defaultValue={store.address} rows={3} className={input} />
          </label>
          <p className="text-sm text-ink/60">
            Paket aktif: <span className="font-medium capitalize text-forest">{store.plan}</span>
          </p>
          <button className="rounded-full bg-forest px-6 py-2.5 text-sm font-medium text-white">Simpan</button>
        </form>
      )}
    </div>
  );
}
