import { createClient } from "@/lib/supabase/server";
import { updateStore, changePlan } from "@/app/actions";
import ChangePasswordForm from "@/components/change-password-form";

const planInfo: Record<string, { label: string; items: string[] }> = {
  gratis: {
    label: "Gratis",
    items: ["1 kasir", "Sampai 100 produk", "Laporan harian", "Riwayat 30 hari"],
  },
  toko: {
    label: "Toko",
    items: ["Kasir tanpa batas", "Produk tanpa batas", "Laporan lengkap", "Riwayat tanpa batas", "Ekspor ke Excel"],
  },
  multi: {
    label: "Multi-cabang",
    items: ["Semua fitur Toko", "Sampai 5 cabang", "Stok antar cabang", "Akses sesuai peran"],
  },
};

const input = "w-full rounded-lg border border-forest/15 bg-white px-3 py-2.5 outline-none focus:border-forest";
const card = "space-y-4 rounded-2xl border border-forest/10 bg-white p-6";

export default async function PengaturanPage() {
  const supabase = createClient();
  const [{ data: store }, { data: { user } }] = await Promise.all([
    supabase.from("stores").select("id, name, address, plan").single(),
    supabase.auth.getUser(),
  ]);

  const plan = planInfo[store?.plan ?? "gratis"] ?? planInfo.gratis;

  return (
    <div className="max-w-xl space-y-8">
      <h1 className="text-2xl font-semibold tracking-tight">Pengaturan</h1>

      <section className={card}>
        <h2 className="font-semibold">Toko</h2>
        {store ? (
          <form action={updateStore} className="space-y-4">
            <input type="hidden" name="id" value={store.id} />
            <label className="block text-sm">
              <span className="mb-1 block text-ink/70">Nama toko</span>
              <input name="name" defaultValue={store.name} required className={input} />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-ink/70">Alamat</span>
              <textarea name="address" defaultValue={store.address} rows={3} className={input} />
            </label>
            <button className="rounded-full bg-forest px-6 py-2.5 text-sm font-medium text-white">Simpan</button>
          </form>
        ) : (
          <p className="text-sm text-ink/60">Data toko belum tersedia.</p>
        )}
      </section>

      <section className={card}>
        <h2 className="font-semibold">Akun</h2>
        <p className="text-sm text-ink/60">
          Email: <span className="font-medium text-ink">{user?.email ?? "-"}</span>
        </p>
        <div className="border-t border-forest/10 pt-4">
          <h3 className="mb-3 text-sm font-medium">Ganti kata sandi</h3>
          <ChangePasswordForm />
        </div>
      </section>

      <section className={card}>
        <h2 className="font-semibold">Paket</h2>
        <p className="text-sm text-ink/60">
          Paket aktif: <span className="font-medium text-forest">{plan.label}</span>
        </p>
        <ul className="space-y-2 text-sm">
          {plan.items.map((it) => (
            <li key={it} className="flex gap-2">
              <span className="text-forest">•</span>
              {it}
            </li>
          ))}
        </ul>
        <div className="space-y-3 border-t border-forest/10 pt-4">
          <p className="text-xs text-ink/50">Mode demo: ganti paket langsung aktif tanpa pembayaran.</p>
          <div className="flex flex-wrap gap-2">
            {Object.entries(planInfo)
              .filter(([key]) => key !== (store?.plan ?? "gratis"))
              .map(([key, info]) => (
                <form key={key} action={changePlan}>
                  <input type="hidden" name="id" value={store?.id ?? ""} />
                  <input type="hidden" name="plan" value={key} />
                  <button className="rounded-full border border-forest px-4 py-1.5 text-sm text-forest">
                    Pilih {info.label}
                  </button>
                </form>
              ))}
          </div>
        </div>
      </section>
    </div>
  );
}
