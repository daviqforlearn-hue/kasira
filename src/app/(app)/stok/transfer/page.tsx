import { requireManager, getActiveBranchId } from "@/lib/auth-role";
import { createClient } from "@/lib/supabase/server";
import { createInventoryTransfer } from "@/app/actions";

const input="w-full rounded-lg border border-forest/15 bg-white px-3 py-2.5 text-sm";
export default async function TransferStokPage() {
 const me=await requireManager();
 const supabase=createClient();
 const branchId=await getActiveBranchId(me.storeId,me.userId);
 if(!branchId)throw new Error("Cabang aktif tidak ditemukan.");
 const [{data:branches},{data:products},{data:transfers}]=await Promise.all([
  supabase.from("store_branches").select("id,name,code").eq("store_id",me.storeId).eq("active",true).order("name"),
  supabase.from("products").select("id,branch_id,sku,name,stock").eq("store_id",me.storeId).eq("active",true).order("name"),
  supabase.from("inventory_transfers").select("id,source_branch_id,destination_branch_id,source_product_id,destination_product_id,quantity,note,created_at").eq("store_id",me.storeId).order("created_at",{ascending:false}).limit(30),
 ]);
 const branchName=new Map((branches??[]).map(b=>[b.id,b.name]));
 const productName=new Map((products??[]).map(p=>[p.id,p.name+" ("+p.sku+")"]));
 const sourceProducts=(products??[]).filter(p=>p.branch_id===branchId);
 const destinationProducts=(products??[]).filter(p=>p.branch_id!==branchId);
 const transferable=destinationProducts.length>0&&sourceProducts.length>0;
 return <div className="max-w-4xl space-y-6">
  <header><h1 className="text-2xl font-semibold tracking-tight">Transfer stok antar cabang</h1><p className="mt-1 text-sm text-ink/60">Pindahkan stok secara atomik. Stok cabang asal dan tujuan serta kedua catatan mutasi diperbarui dalam satu transaksi database.</p></header>
  <section className="space-y-4 rounded-2xl border border-forest/10 bg-white p-5">
   <div><p className="text-xs font-semibold uppercase tracking-wide text-ink/50">Cabang aktif</p><p className="mt-1 font-semibold">{branchName.get(branchId)??"Cabang"}</p></div>
   {transferable?<form action={createInventoryTransfer} className="grid gap-3 md:grid-cols-2">
    <label className="grid gap-1 text-xs text-ink/60">Produk sumber<select name="source_product_id" required className={input} defaultValue=""><option value="" disabled>Pilih produk cabang aktif</option>{sourceProducts.map(p=><option key={p.id} value={p.id}>{p.name} · {p.sku} · stok {p.stock}</option>)}</select></label>
    <label className="grid gap-1 text-xs text-ink/60">Produk tujuan (SKU harus sama)<select name="destination_product_id" required className={input} defaultValue=""><option value="" disabled>Pilih produk cabang tujuan</option>{destinationProducts.map(p=><option key={p.id} value={p.id}>{branchName.get(p.branch_id)??"Cabang"} · {p.name} · {p.sku} · stok {p.stock}</option>)}</select></label>
    <label className="grid gap-1 text-xs text-ink/60">Jumlah<input name="quantity" type="number" min="1" max="1000000" required className={input} placeholder="Jumlah unit"/></label>
    <label className="grid gap-1 text-xs text-ink/60">Catatan<input name="note" maxLength={250} className={input} placeholder="Opsional"/></label>
    <button className="min-h-11 rounded-full bg-forest px-5 text-sm font-semibold text-white md:col-span-2">Konfirmasi transfer stok</button>
   </form>:<p className="rounded-xl bg-sand/50 p-4 text-sm text-ink/60">Transfer membutuhkan produk pada cabang aktif dan produk dengan SKU yang sama pada cabang tujuan yang dapat dikelola.</p>}
  </section>
  <section className="space-y-3 rounded-2xl border border-forest/10 bg-white p-5"><h2 className="font-semibold">Riwayat transfer</h2>
   {(transfers??[]).length===0?<p className="text-sm text-ink/55">Belum ada transfer stok.</p>:<div className="divide-y divide-forest/10">{(transfers??[]).map(t=><div key={t.id} className="flex flex-wrap justify-between gap-3 py-3 text-sm"><div><p className="font-medium">{productName.get(t.source_product_id)??"Produk"} · {t.quantity} unit</p><p className="mt-1 text-xs text-ink/55">{branchName.get(t.source_branch_id)??"Cabang"} → {branchName.get(t.destination_branch_id)??"Cabang"} · {new Date(t.created_at).toLocaleString("id-ID",{timeZone:"Asia/Jakarta"})}</p>{t.note&&<p className="mt-1 text-xs text-ink/50">{t.note}</p>}</div><span className="text-xs font-semibold text-forest">Selesai</span></div>)}</div>}
  </section>
 </div>;
}
