import { notFound } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { rupiah } from "@/lib/format";
import PrintButton from "@/components/print-button";

const methodLabel: Record<string, string> = { tunai: "Tunai", transfer: "Transfer", qris: "QRIS" };

export default async function StrukPage({ params }: { params: { id: string } }) {
  const supabase = createClient();
  const [{ data: sale }, { data: store }] = await Promise.all([
    supabase
      .from("sales")
      .select("id, total, paid, change_amount, method, created_at, sale_items(name, qty, price, subtotal)")
      .eq("id", params.id)
      .single(),
    supabase.from("stores").select("name, logo_url").single(),
  ]);
  if (!sale) notFound();

  return (
    <div className="mx-auto max-w-sm space-y-6">
      <div className="flex items-center justify-between print:hidden">
        <Link href="/riwayat" className="text-sm text-forest underline underline-offset-4">Kembali ke riwayat</Link>
        <PrintButton />
      </div>

      <article className="rounded-2xl border border-forest/10 bg-white p-6 font-mono text-sm print:border-0 print:p-0">
        <div className="flex flex-col items-center gap-2">
          {store?.logo_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={store.logo_url} alt="" className="h-12 w-12 object-contain" />
          )}
          <h1 className="text-center text-lg font-bold">{store?.name ?? "Kasira"}</h1>
        </div>
        <p className="text-center text-xs text-ink/60">
          {new Date(sale.created_at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}
        </p>
        <p className="text-center text-xs text-ink/60">Struk #{sale.id.slice(0, 8).toUpperCase()}</p>

        <ul className="my-4 space-y-2 border-y border-dashed border-ink/20 py-4">
          {(sale.sale_items ?? []).map((it: { name: string; qty: number; price: number; subtotal: number }, i: number) => (
            <li key={i}>
              <p>{it.name}</p>
              <p className="flex justify-between text-xs text-ink/70">
                <span>{it.qty} x {rupiah(Number(it.price))}</span>
                <span>{rupiah(Number(it.subtotal))}</span>
              </p>
            </li>
          ))}
        </ul>

        <div className="space-y-1">
          <p className="flex justify-between font-bold"><span>Total</span><span>{rupiah(Number(sale.total))}</span></p>
          <p className="flex justify-between"><span>{methodLabel[sale.method] ?? sale.method}</span><span>{rupiah(Number(sale.paid))}</span></p>
          <p className="flex justify-between"><span>Kembalian</span><span>{rupiah(Number(sale.change_amount))}</span></p>
        </div>
        <p className="mt-6 text-center text-xs text-ink/60">Terima kasih sudah berbelanja</p>
      </article>
    </div>
  );
}
