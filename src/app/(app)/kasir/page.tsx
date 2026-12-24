import { createClient } from "@/lib/supabase/server";
import PosClient from "@/components/pos-client";

export default async function KasirPage() {
  const supabase = createClient();
  const { data: products } = await supabase
    .from("products")
    .select("id, sku, name, price, stock")
    .gt("stock", -1)
    .order("name");

  return (
    <div>
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">Kasir</h1>
      <PosClient products={products ?? []} />
    </div>
  );
}
