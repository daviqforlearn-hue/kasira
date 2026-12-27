import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Role = "pemilik" | "admin" | "kasir" | "pelanggan";
type StoreRole = {
  role: "pemilik" | "admin" | "kasir";
  userId: string;
  storeId: string;
  scope: "store" | "branch";
  activeBranchId: string | null;
};
type CustomerRole = { role: "pelanggan"; userId: string; storeId: null };
export type CurrentRole = StoreRole | CustomerRole;

export async function getCurrentRole(): Promise<CurrentRole | null> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: owned, error: ownerError } = await supabase
    .from("stores")
    .select("id")
    .eq("owner_id", user.id)
    .maybeSingle();
  if (ownerError) return null;
  if (owned) {
    return {
      role: "pemilik",
      userId: user.id,
      storeId: owned.id,
      scope: "store",
      activeBranchId: await getActiveBranchId(owned.id, user.id),
    };
  }

  const { data: member, error: memberError } = await supabase
    .from("store_members")
    .select("role, store_id")
    .eq("user_id", user.id)
    .eq("active", true)
    .maybeSingle();
  if (memberError) return null;
  if (member) {
    if (!["admin", "kasir"].includes(member.role)) return null;
    const activeBranchId = await getActiveBranchId(member.store_id, user.id);

    // A store-level admin remains global. A cashier explicitly promoted to
    // Admin cabang receives manager navigation only in the selected branch.
    if (member.role === "admin") {
      return { role: "admin", userId: user.id, storeId: member.store_id, scope: "store", activeBranchId };
    }
    if (activeBranchId) {
      const { data: branchMember, error: branchMemberError } = await supabase
        .from("branch_members")
        .select("role")
        .eq("store_id", member.store_id)
        .eq("branch_id", activeBranchId)
        .eq("user_id", user.id)
        .eq("active", true)
        .maybeSingle();
      if (branchMemberError) return null;
      if (branchMember?.role === "admin") {
        return { role: "admin", userId: user.id, storeId: member.store_id, scope: "branch", activeBranchId };
      }
    }
    return { role: "kasir", userId: user.id, storeId: member.store_id, scope: "branch", activeBranchId };
  }

  // app_metadata is server-managed; user_metadata must never grant a role.
  if (user.app_metadata?.account_type === "pelanggan") {
    return { role: "pelanggan", userId: user.id, storeId: null };
  }

  // Unknown, orphaned, or inactive accounts fail closed.
  return null;
}

// Halaman admin: kasir dan pelanggan tidak boleh masuk.
export async function requireManager() {
  const me = await getCurrentRole();
  if (!me) redirect("/login");
  if (me.role === "pelanggan") redirect("/pelanggan");
  if (me.role === "kasir") redirect("/kasir");
  return me;
}

// Pengguna, profil usaha, dan paket adalah pengaturan tingkat toko.
export async function requireStoreManager() {
  const me = await requireManager();
  if (me.scope !== "store") redirect("/pengaturan/cabang");
  return me;
}

export async function getActiveBranchId(storeId: string, userId: string): Promise<string | null> {
  const supabase = createClient();
  const { data: preference } = await supabase.from("user_branch_preferences")
    .select("branch_id").eq("user_id", userId).eq("store_id", storeId).maybeSingle();
  if (preference?.branch_id) {
    const { data: selected } = await supabase.from("store_branches")
      .select("id").eq("id", preference.branch_id).eq("store_id", storeId).eq("active", true).maybeSingle();
    if (selected?.id) return selected.id;
  }
  const { data: primary } = await supabase.from("store_branches")
    .select("id").eq("store_id", storeId).eq("active", true)
    .order("is_primary", { ascending: false }).order("name").limit(1).maybeSingle();
  return primary?.id ?? null;
}
