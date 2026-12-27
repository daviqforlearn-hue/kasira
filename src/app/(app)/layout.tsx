import Link from "next/link";
import { redirect } from "next/navigation";
import { logout, switchActiveBranch } from "@/app/actions";
import { getCurrentRole } from "@/lib/auth-role";
import IdleLogout from "@/components/idle-logout";
import AppNav from "@/components/app-nav";
import OfflineSyncManager from "@/components/offline-sync-manager";
import { createClient } from "@/lib/supabase/server";

const links = [
  { href: "/kasir", label: "Kasir", managerOnly: false },
  { href: "/produk", label: "Produk", managerOnly: true },
  { href: "/stok", label: "Stok", managerOnly: true },
  { href: "/stok/opname", label: "Stok opname", managerOnly: true },
  { href: "/laporan", label: "Laporan", managerOnly: true },
  { href: "/promosi", label: "Event & diskon", managerOnly: true },
  { href: "/riwayat", label: "Riwayat", managerOnly: false },
  { href: "/pengaturan/pengguna", label: "Pengguna", managerOnly: true },
  { href: "/pengaturan/cabang", label: "Cabang", managerOnly: true },
  { href: "/pengaturan/offline", label: "Sinkronisasi offline", managerOnly: true },
  { href: "/notifikasi", label: "Notifikasi", managerOnly: true },
  { href: "/pengaturan/pelanggan", label: "Pelanggan", managerOnly: true },
  { href: "/pengaturan/log", label: "Log aktivitas", managerOnly: true },
  { href: "/pengaturan", label: "Pengaturan", managerOnly: false },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await getCurrentRole();
  if (!me) redirect("/login");
  if (me.role === "pelanggan") redirect("/pelanggan");

  const supabase = createClient();
  const [{ data: store }, { data: branches }, { data: preference }, { count: unreadNotifications }] = await Promise.all([
    supabase.from("stores").select("business_type").eq("id", me.storeId).maybeSingle(),
    supabase.from("store_branches").select("id, code, name, is_primary").eq("store_id", me.storeId).eq("active", true).order("is_primary", { ascending: false }).order("name"),
    supabase.from("user_branch_preferences").select("branch_id").eq("user_id", me.userId).eq("store_id", me.storeId).maybeSingle(),
    supabase.from("notifications").select("id", { count: "exact", head: true }).eq("recipient_id", me.userId).is("read_at", null),
  ]);
  const activeBranchId = branches?.find((branch) => branch.id === preference?.branch_id)?.id ?? branches?.find((branch) => branch.is_primary)?.id ?? branches?.[0]?.id;
  const isKasir = me.role === "kasir";
  const visible = links.filter((link) => !(isKasir && link.managerOnly)).map((link) => link.href === "/notifikasi" && (unreadNotifications ?? 0) > 0 ? { ...link, label: `Notifikasi (${unreadNotifications})` } : link);
  if (store?.business_type === "rental" && !isKasir) {
    visible.splice(1, 0, { href: "/rental", label: "Aset rental", managerOnly: true }, { href: "/rental/booking", label: "Booking", managerOnly: true });
  }

  return (
    <div className="min-h-screen">
      <IdleLogout />
      <header className="border-b border-forest/10">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 sm:px-5 md:flex-row md:items-center md:gap-4 md:py-4">
          <div className="flex items-center justify-between gap-4 md:contents">
            <Link href="/kasir" className="shrink-0 text-xl font-semibold text-forest">Kasira</Link>
            <form action={logout} className="md:order-3 md:shrink-0">
              <button className="text-sm text-ink/50 hover:text-ink">Keluar</button>
            </form>
          </div>
          <div className="min-w-0 flex-1 md:order-2 md:flex md:justify-center">
            <AppNav links={visible} />
          </div>
          {branches && branches.length > 0 && (
            <form action={switchActiveBranch} className="flex items-center gap-2 md:order-4">
              <label htmlFor="active-branch" className="whitespace-nowrap text-xs text-ink/55">Cabang</label>
              <select id="active-branch" name="branch_id" defaultValue={activeBranchId} className="min-h-10 max-w-[180px] rounded-lg border border-forest/15 bg-white px-2 text-sm">
                {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </select>
              <button className="min-h-10 rounded-lg border border-forest/15 px-3 text-xs font-semibold text-forest">Pilih</button>
            </form>
          )}
        </div>
      </header>
      <OfflineSyncManager storeId={me.storeId} userId={me.userId} />
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-5 sm:py-8">{children}</main>
    </div>
  );
}
