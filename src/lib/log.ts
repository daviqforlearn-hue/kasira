import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { getActiveBranchId, getCurrentRole } from "@/lib/auth-role";

export async function logActivity(action: string, detail: Record<string, unknown> = {}) {
  const me = await getCurrentRole();
  if (!me?.storeId) return;
  const branchId = await getActiveBranchId(me.storeId, me.userId);
  if (!branchId) return;
  await adminClient().from("activity_logs").insert({
    store_id: me.storeId,
    branch_id: branchId,
    user_id: me.userId,
    action,
    detail,
  });
}
