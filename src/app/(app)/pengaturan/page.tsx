import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentRole } from "@/lib/auth-role";
import { updateStore } from "@/app/actions";
import ChangePasswordForm from "@/components/change-password-form";
import DeleteAccountForm from "@/components/delete-account-form";

const planInfo: Record<string, { label: string; items: string[] }> = {
  gratis: {
    label: "Gratis",
    items: ["1 kasir", "1 cabang", "Maksimal 300 transaksi per bulan"],
  },
  toko: {
    label: "Toko",
    items: ["Kasir tanpa batas", "1 cabang", "Laporan operasional", "Ekspor data yang tersedia"],
  },
  multi: {
    label: "Multi-cabang",
    items: ["Hingga 5 cabang", "Transfer stok antar cabang", "Laporan gabungan dan per cabang", "Akses staf berdasarkan cabang"],
  },
};

const roleLabel: Record<string, string> = { pemilik: "Pemilik", admin: "Admin", kasir: "Kasir" };
const input = "w-full rounded-lg border border-forest/15 bg-white px-3 py-2.5 outline-none focus:border-forest";
const card = "space-y-4 rounded-2xl border border-forest/10 bg-white p-6";

export default async function PengaturanPage() {
  const me = await getCurrentRole();
  const isManager = !!me && me.role !== "kasir" && me.role !== "pelanggan";
  const isStoreManager = !!me && me.role !== "pelanggan" && me.scope === "store";
  const isBranchAdmin = !!me && me.role === "admin" && me.scope === "branch";
  const isOwner = me?.role === "pemilik";

  const supabase = createClient();
  const [{ data: store }, { data: { user } }] = await Promise.all([
    supabase.from("stores").select("id, name, address, payment_methods, plan, trial_started_at, trial_ends_at, trial_status, business_type, logo_url, tax_enabled, tax_rate, rounding_increment, rounding_mode").single(),
    supabase.auth.getUser(),
  ]);
  const plan = planInfo[store?.plan ?? "gratis"] ?? planInfo.gratis;
  const trialEndsAt = store?.trial_ends_at ? new Date(store.trial_ends_at) : null;
  const trialActive = store?.trial_status === "active" && !!trialEndsAt && trialEndsAt.getTime() > Date.now();
  const trialExpired = store?.trial_status === "expired";
  const trialDaysRemaining = trialActive && trialEndsAt ? Math.max(0, Math.ceil((trialEndsAt.getTime() - Date.now()) / 86400000)) : 0;

  return (
    <div className="max-w-xl space-y-8">
      <h1 className="text-2xl font-semibold tracking-tight">Pengaturan</h1>

      {isManager && (
        <section className={card}>
          <h2 className="font-semibold">Profil usaha</h2>
          <p className="text-sm text-ink/60">Pilih jenis usaha untuk menyesuaikan modul operasional Kasira. Data akun dan transaksi tetap berada dalam ruang usaha yang sama.</p>
          {store ? (
            <form action={updateStore} className="space-y-4">
              <input type="hidden" name="id" value={store.id} />
              <label className="block text-sm">
                <span className="mb-1 block text-ink/70">Jenis usaha</span>
                <select name="business_type" defaultValue={store.business_type ?? "retail"} className={input}>
                  <option value="retail">Toko / Retail</option>
                  <option value="rental">Rental kendaraan, alat, atau properti</option>
                </select>
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-ink/70">Nama usaha</span>
                <input name="name" defaultValue={store.name} required className={input} />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-ink/70">Alamat</span>
                <textarea name="address" defaultValue={store.address} rows={3} maxLength={250} className={input} />
              </label>
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium text-ink">Metode pembayaran yang diterima</legend>
                {[
                  ["tunai", "Tunai"],
                  ["kartu", "Kartu debit/kredit"],
                  ["transfer", "Transfer bank"],
                  ["qris", "QRIS"],
                ].map(([value, label]) => (
                  <label key={value} className="flex min-h-11 items-center gap-3 rounded-lg border border-forest/15 px-3 py-2 text-sm">
                    <input type="checkbox" name="payment_methods" value={value} defaultChecked={(store.payment_methods ?? ["tunai"]).includes(value)} className="h-4 w-4 accent-forest" />
                    {label}
                  </label>
                ))}
              </fieldset>
              <div className="space-y-3 rounded-xl border border-forest/10 bg-sand/30 p-4">
                <h3 className="text-sm font-semibold">Pajak dan pembulatan</h3>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="tax_enabled" value="1" defaultChecked={store.tax_enabled} />
                  Aktifkan pajak pada transaksi
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-ink/70">Tarif pajak (%)</span>
                  <input name="tax_rate" type="number" min="0" max="100" step="0.01" defaultValue={Number(store.tax_rate)} className={input} />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-ink/70">Pembulatan ke kelipatan</span>
                  <select name="rounding_increment" defaultValue={store.rounding_increment} className={input}>
                    <option value="1">Rp1</option>
                    <option value="10">Rp10</option>
                    <option value="100">Rp100</option>
                    <option value="500">Rp500</option>
                    <option value="1000">Rp1.000</option>
                  </select>
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-ink/70">Metode pembulatan</span>
                  <select name="rounding_mode" defaultValue={store.rounding_mode} className={input}>
                    <option value="nearest">Terdekat</option>
                    <option value="up">Ke atas</option>
                    <option value="down">Ke bawah</option>
                  </select>
                </label>
                <p className="text-xs text-ink/50">Pengaturan ini berlaku pada transaksi baru. Pastikan tarif dan pajak mengikuti aturan usaha Anda.</p>
              </div>
              <label className="block text-sm">
                <span className="mb-1 block text-ink/70">Logo toko (PNG atau JPG, maks 150 KB)</span>
                <input name="logo" type="file" accept="image/png,image/jpeg" className="text-sm" />
              </label>
              {store.logo_url && (
                <div className="flex items-center gap-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={store.logo_url} alt="Logo toko" className="h-14 w-14 rounded-lg border border-forest/10 object-contain" />
                  <label className="flex items-center gap-2 text-sm text-ink/70">
                    <input type="checkbox" name="hapus_logo" value="1" /> Hapus logo
                  </label>
                </div>
              )}
              <button className="rounded-full bg-forest px-6 py-2.5 text-sm font-medium text-white">Simpan</button>
            </form>
          ) : (
            <p className="text-sm text-ink/60">Data toko belum tersedia.</p>
          )}
        </section>
      )}

      <section className={card}>
        <h2 className="font-semibold">Akun</h2>
        <p className="text-sm text-ink/60">
          Email: <span className="font-medium text-ink">{user?.email ?? "-"}</span>
        </p>
        <p className="text-sm text-ink/60">
          Peran: <span className="font-medium text-forest">{isBranchAdmin ? "Admin cabang" : roleLabel[me?.role ?? ""] ?? "-"}</span>
        </p>
        <div className="border-t border-forest/10 pt-4">
          <h3 className="mb-3 text-sm font-medium">Ganti kata sandi</h3>
          <ChangePasswordForm />
        </div>
      </section>

      {isManager && (
        <>
          <section className={card}>
            <h2 className="font-semibold">Manajemen</h2>
            <div className="flex flex-wrap gap-2 text-sm">
              {isStoreManager && <Link href="/pengaturan/pengguna" className="rounded-full border border-forest px-4 py-1.5 text-forest">Kelola pengguna</Link> }
              <Link href="/pengaturan/log" className="rounded-full border border-forest px-4 py-1.5 text-forest">Log aktivitas</Link>
            </div>
          </section>

          {isStoreManager && <section className={card}>
            <h2 className="font-semibold">Data toko</h2>
            <p className="text-sm text-ink/60">Unduh salinan data toko dalam format CSV atau Excel (.xlsx).</p>
            <div className="flex flex-wrap gap-2">
              <a href="/pengaturan/export" className="rounded-full border border-forest px-4 py-1.5 text-sm text-forest">Daftar barang</a>
              <a href="/laporan/export?days=365" className="rounded-full border border-forest px-4 py-1.5 text-sm text-forest">Penjualan 1 tahun CSV</a>
              <a href="/laporan/export?days=365&amp;format=xlsx" className="rounded-full border border-forest px-4 py-1.5 text-sm text-forest">Penjualan 1 tahun Excel</a>
              <a href="/laporan/export?days=all" className="rounded-full border border-forest px-4 py-1.5 text-sm text-forest">Seluruh riwayat CSV</a>
              <a href="/laporan/export?days=all&amp;format=xlsx" className="rounded-full border border-forest px-4 py-1.5 text-sm text-forest">Seluruh riwayat Excel</a>
            </div>
          </section>}
        </>
      )}

      {isOwner && (
        <>
          <section className={card}>
            <h2 className="font-semibold">Paket</h2>
            <p className="text-sm text-ink/60">
              Paket aktif: <span className="font-medium text-forest">{trialActive ? "Multi-cabang · Trial 14 hari" : plan.label}</span>
            </p>
            <ul className="space-y-2 text-sm">
              {plan.items.map((it) => (
                <li key={it} className="flex gap-2">
                  <span className="text-forest">•</span>
                  {it}
                </li>
              ))}
            </ul>
            {trialActive && (
              <div className="rounded-xl border border-forest/15 bg-sand/40 p-4">
                <p className="text-sm font-semibold text-forest">Masa uji coba Multi-cabang</p>
                <p className="mt-1 text-sm text-ink/65">Tersisa {trialDaysRemaining} hari. Trial berakhir {trialEndsAt?.toLocaleString("id-ID", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Jakarta" })} WIB.</p>
                <p className="mt-2 text-xs text-ink/55">Tidak perlu kartu pembayaran dan tidak ada tagihan otomatis. Setelah berakhir, paket kembali ke Gratis. Data tetap disimpan. Cabang tambahan dan penugasannya dinonaktifkan, sedangkan kasir di atas batas Gratis dinonaktifkan sementara. Upgrade Toko memulihkan akun kasir; upgrade Multi-cabang memulihkan cabang dan penugasannya.</p>
              </div>
            )}
            {trialExpired && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-sm font-semibold text-amber-900">Masa trial telah berakhir</p>
                <p className="mt-1 text-sm text-amber-900/80">Paket sekarang mengikuti batas Gratis. Cabang tambahan, akun kasir, penugasan staf, produk, stok, dan riwayat transaksi tetap tersimpan. Upgrade Toko memulihkan akun kasir; upgrade Multi-cabang juga mengaktifkan kembali cabang dan penugasannya.</p>
              </div>
            )}
            <div className="space-y-3 border-t border-forest/10 pt-4">
              {store?.plan === "gratis" ? (
                <p className="text-sm text-ink/60">Paket Gratis aktif. Untuk meminta aktivasi paket berbayar, hubungi tim Kasira melalui halaman kontak. Paket tidak akan berubah sebelum aktivasi dikonfirmasi.</p>
              ) : store?.plan === "multi" ? (
                <p className="text-sm text-ink/60">Paket Multi-cabang aktif. Kelola lokasi melalui <Link href="/pengaturan/cabang" className="font-semibold text-forest underline">Pengaturan Cabang</Link>. Stok dapat dipindahkan antar cabang dan laporan tersedia secara gabungan maupun per cabang. Anggota staf hanya dapat mengakses cabang yang ditugaskan.</p>
              ) : (
                <p className="text-sm text-ink/60">Paket berbayar diaktifkan melalui konfirmasi tim Kasira. Tidak ada pembayaran otomatis di dalam aplikasi saat ini.</p>
              )}
              <Link href="/kontak" className="inline-flex rounded-full border border-forest px-4 py-2 text-sm font-semibold text-forest">Hubungi tim Kasira</Link>
            </div>
          </section>

          <section className="space-y-4 rounded-2xl border border-red-200 bg-white p-6">
            <h2 className="font-semibold text-red-700">Zona berbahaya</h2>
            <p className="text-sm text-ink/60">
              Menghapus akun akan menghapus toko, semua barang, pengguna, dan riwayat penjualan. Tindakan ini tidak bisa dibatalkan.
            </p>
            <DeleteAccountForm />
          </section>
        </>
      )}
    </div>
  );
}
