import Link from "next/link";
import { redirect } from "next/navigation";
import { logout } from "@/app/actions";
import { getCurrentRole } from "@/lib/auth-role";
import IdleLogout from "@/components/idle-logout";

export default async function CustomerPage() {
  const me = await getCurrentRole();
  if (!me) redirect("/login");
  if (me.role !== "pelanggan") redirect("/kasir");

  return (
    <main className="flex min-h-screen items-center justify-center bg-sand px-5">
      <IdleLogout />
      <section className="w-full max-w-lg rounded-2xl border border-forest/10 bg-white p-8 text-center">
        <p className="text-sm font-semibold text-forest">Kasira</p>
        <h1 className="mt-4 text-2xl font-semibold">Akun pelanggan aktif</h1>
        <p className="mt-3 text-sm leading-6 text-ink/70">
          Akun pelanggan tidak memiliki akses untuk mengelola toko, produk, stok, kasir, atau laporan usaha.
        </p>
        <div className="mt-7 flex flex-col gap-3">
          <Link href="/" className="rounded-full bg-forest px-5 py-3 text-sm font-medium text-white">
            Kembali ke beranda
          </Link>
          <form action={logout}>
            <button className="text-sm text-ink/60 underline underline-offset-4">Keluar</button>
          </form>
        </div>
      </section>
    </main>
  );
}
