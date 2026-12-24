import { createClient } from "@/lib/supabase/server";
import { getCurrentRole } from "@/lib/auth-role";

export async function logActivity(action: string, detail: Record<string, unknown> = {}) {
  const me = await getCurrentRole();
  if (!me) return;
  const supabase = createClient();
  await supabase.from("activity_logs").insert({
    store_id: me.storeId,
    user_id: me.userId,
    action,
    detail,
  });
}
