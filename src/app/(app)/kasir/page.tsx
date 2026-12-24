import { createClient } from "@/lib/supabase/server";
import { getCurrentRole } from "@/lib/auth-role";
import PosClient from "@/components/pos-client";
import ShiftPanel from "@/components/shift-panel";

export default async function KasirPage() {
  const me = await getCurrentRole();
  if (!me || me.role === "pelanggan") return null;

  const supabase = createClient();
  const [{ data: products }, { data: shift }] = await Promise.all([
    supabase
      .from("products")
      .select("id, sku, name, price, stock")
      .gt("stock", -1)
      .order("name"),
    supabase
      .from("cashier_shifts")
      .select("id, opened_at, opening_cash")
      .eq("store_id", me.storeId)
      .eq("cashier_id", me.userId)
      .eq("status", "open")
      .maybeSingle(),
  ]);

  return (
    <div>
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">Kasir</h1>
      <ShiftPanel shift={shift ? {
        id: shift.id,
        opened_at: shift.opened_at,
        opening_cash: Number(shift.opening_cash),
      } : null} />
      {shift ? (
        <PosClient key={`${me.storeId}:${me.userId}`} products={products ?? []} storeId={me.storeId} userId={me.userId} />
      ) : (
        <div className="rounded-xl border border-dashed border-forest/20 bg-white/60 p-8 text-center text-sm text-ink/60">
          Buka shift terlebih dahulu untuk mulai melayani transaksi.
        </div>
      )}
    </div>
  );
}
