import Link from "next/link";
import { logout } from "@/app/actions";

const links = [
  { href: "/kasir", label: "Kasir" },
  { href: "/produk", label: "Produk" },
  { href: "/laporan", label: "Laporan" },
  { href: "/riwayat", label: "Riwayat" },
  { href: "/pengaturan", label: "Pengaturan" },
];

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-forest/10">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
          <Link href="/kasir" className="text-xl font-semibold text-forest">Kasira</Link>
          <nav className="flex gap-4 overflow-x-auto text-sm sm:gap-6">
            {links.map((l) => (
              <Link key={l.href} href={l.href} className="whitespace-nowrap text-ink/70 hover:text-ink">
                {l.label}
              </Link>
            ))}
          </nav>
          <form action={logout}>
            <button className="text-sm text-ink/50 hover:text-ink">Keluar</button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-8">{children}</main>
    </div>
  );
}
