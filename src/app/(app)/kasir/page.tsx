import { createClient } from "@/lib/supabase/server";
import { getCurrentRole } from "@/lib/auth-role";
import PosClient from "@/components/pos-client";
import ShiftPanel from "@/components/shift-panel";
import PendingSaleCard from "@/components/pending-sale-card";

export default async function KasirPage() {
  const me = await getCurrentRole();
  if (!me || me.role === "pelanggan") return null;

  const supabase = createClient();
  let pendingQuery = supabase
    .from("sales")
    .select("id, total, created_at, expires_at, cashier_id, sale_items(name, qty, price, subtotal)")
    .eq("store_id", me.storeId)
    .eq("status", "menunggu_pembayaran");
  if (me.role === "kasir") pendingQuery = pendingQuery.eq("cashier_id", me.userId);

  const [{ data: products }, { data: shift }, { data: pendingSales }] = await Promise.all([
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
    pendingQuery.order("created_at", { ascending: false }),
  ]);

  return (
    <div>
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">Kasir</h1>
      <ShiftPanel shift={shift ? {
        id: shift.id,
        opened_at: shift.opened_at,
        opening_cash: Number(shift.opening_cash),
      } : null} />
      {!shift && me.role !== "kasir" && pendingSales && pendingSales.length > 0 && (
        <section className="mb-6 space-y-3">
          <h2 className="font-semibold">Transaksi kasir yang menunggu pembayaran</h2>
          <div className="grid gap-3 lg:grid-cols-2">
            {pendingSales.map((sale) => (
              <PendingSaleCard
                key={sale.id}
                sale={{
                  id: sale.id,
                  total: Number(sale.total),
                  created_at: sale.created_at,
                  expires_at: sale.expires_at ?? sale.created_at,
                  sale_items: (sale.sale_items ?? []).map((item: { name: string; qty: number; price: number; subtotal: number }) => ({
                    name: item.name,
                    qty: Number(item.qty),
                    price: Number(item.price),
                    subtotal: Number(item.subtotal),
                  })),
                }}
              />
            ))}
          </div>
        </section>
      )}
      {shift ? (
        <PosClient
          key={`${me.storeId}:${me.userId}`}
          products={products ?? []}
          storeId={me.storeId}
          userId={me.userId}
          pendingSales={(pendingSales ?? []).map((sale) => ({
            id: sale.id,
            total: Number(sale.total),
            created_at: sale.created_at,
            expires_at: sale.expires_at ?? sale.created_at,
            sale_items: (sale.sale_items ?? []).map((item: { name: string; qty: number; price: number; subtotal: number }) => ({
              name: item.name,
              qty: Number(item.qty),
              price: Number(item.price),
              subtotal: Number(item.subtotal),
            })),
          }))}
        />
      ) : (
        <div className="rounded-xl border border-dashed border-forest/20 bg-white/60 p-8 text-center text-sm text-ink/60">
          Buka shift terlebih dahulu untuk mulai melayani transaksi.
        </div>
      )}
    </div>
  );
}
