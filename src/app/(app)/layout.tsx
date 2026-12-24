import Link from "next/link";
import { redirect } from "next/navigation";
import { logout } from "@/app/actions";
import { getCurrentRole } from "@/lib/auth-role";
import IdleLogout from "@/components/idle-logout";
import AppNav from "@/components/app-nav";

const links = [
  { href: "/kasir", label: "Kasir", managerOnly: false },
  { href: "/produk", label: "Produk", managerOnly: true },
  { href: "/stok", label: "Pergerakan stok", managerOnly: true },
  { href: "/laporan", label: "Laporan", managerOnly: true },
  { href: "/riwayat", label: "Riwayat", managerOnly: false },
  { href: "/pengaturan", label: "Pengaturan", managerOnly: false },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await getCurrentRole();
  if (!me) redirect("/login");
  if (me.role === "pelanggan") redirect("/pelanggan");

  const isKasir = me.role === "kasir";
  const visible = links.filter((link) => !(isKasir && link.managerOnly));

  return (
    <div className="min-h-screen">
      <IdleLogout />
      <header className="border-b border-forest/10">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
          <Link href="/kasir" className="text-xl font-semibold text-forest">Kasira</Link>
          <AppNav links={visible} />
          <form action={logout}>
            <button className="text-sm text-ink/50 hover:text-ink">Keluar</button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-8">{children}</main>
    </div>
  );
}
