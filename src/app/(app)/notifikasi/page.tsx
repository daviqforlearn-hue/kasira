import { requireManager } from "@/lib/auth-role";
import { createClient } from "@/lib/supabase/server";
import { markAllNotificationsRead, markNotificationRead } from "@/app/actions";

export default async function NotificationsPage() {
  const me = await requireManager();
  const supabase = createClient();
  const [{ data: notifications }, { count: unreadCount }] = await Promise.all([
    supabase.from("notifications")
      .select("id, category, title, body, entity_type, entity_id, read_at, created_at, store_branches(name)")
      .eq("recipient_id", me.userId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("notifications").select("id", { count: "exact", head: true })
      .eq("recipient_id", me.userId).is("read_at", null),
  ]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-xs font-semibold uppercase tracking-wider text-forest/60">Pusat pemberitahuan</p><h1 className="mt-1 text-2xl font-bold text-ink">Notifikasi</h1><p className="mt-1 text-sm text-ink/60">{unreadCount ?? 0} belum dibaca · Maksimal 100 notifikasi terbaru</p></div>
        {(unreadCount ?? 0) > 0 && <form action={markAllNotificationsRead}><button className="rounded-lg border border-forest/15 px-4 py-2 text-sm font-semibold text-forest hover:bg-forest/5">Tandai semua dibaca</button></form>}
      </div>
      <div className="space-y-3">
        {(notifications ?? []).map((item) => {
          const branch = Array.isArray(item.store_branches) ? item.store_branches[0] : item.store_branches;
          return <article key={item.id} className={`rounded-2xl border p-4 ${item.read_at ? "border-forest/10 bg-white" : "border-forest/25 bg-forest/[0.035]"}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold text-ink">{item.title}</h2>{!item.read_at && <span className="rounded-full bg-forest px-2 py-0.5 text-[10px] font-bold text-white">Baru</span>}</div>
                <p className="mt-1 text-sm text-ink/70">{item.body}</p>
                <p className="mt-2 text-xs text-ink/45">{branch?.name ?? "Cabang"} · {new Date(item.created_at).toLocaleString("id-ID")}</p>
              </div>
              {!item.read_at && <form action={markNotificationRead}><input type="hidden" name="notification_id" value={item.id}/><button className="shrink-0 rounded-lg border border-forest/15 px-3 py-2 text-xs font-semibold text-forest">Tandai dibaca</button></form>}
            </div>
          </article>;
        })}
        {(!notifications || notifications.length === 0) && <div className="rounded-2xl border border-dashed border-forest/20 bg-white p-10 text-center"><p className="font-semibold text-ink">Belum ada notifikasi</p><p className="mt-1 text-sm text-ink/55">Peringatan kedaluwarsa dan pemberitahuan sistem akan muncul di sini.</p></div>}
      </div>
    </div>
  );
}
