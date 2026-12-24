import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Role = "pemilik" | "admin" | "kasir";

export async function getCurrentRole(): Promise<{ role: Role; userId: string; storeId: string } | null> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: owned } = await supabase.from("stores").select("id").eq("owner_id", user.id).maybeSingle();
  if (owned) return { role: "pemilik", userId: user.id, storeId: owned.id };

  const { data: m } = await supabase
    .from("store_members")
    .select("role, store_id")
    .eq("user_id", user.id)
    .eq("active", true)
    .maybeSingle();
  if (!m) return null;
  return { role: m.role as Role, userId: user.id, storeId: m.store_id };
}

// Halaman admin: kasir dialihkan ke halaman kasir
export async function requireManager() {
  const me = await getCurrentRole();
  if (!me) redirect("/login");
  if (me.role === "kasir") redirect("/kasir");
  return me;
}
