"use client";
import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { syncOfflineCashSale } from "@/app/actions";
import { listOfflineSales, removeOfflineSale, saveOfflineSale, type OfflineSaleDraft } from "@/lib/offline-sales";
export default function OfflineSyncManager({storeId,userId}:{storeId:string;userId:string}) {
 const pathname=usePathname();
 const [queue,setQueue]=useState<OfflineSaleDraft[]>([]);
 const refresh=useCallback(async()=>{try{const items=await listOfflineSales();setQueue(items.filter(x=>x.storeId===storeId&&x.userId===userId));}catch{}},[storeId,userId]);
 const sync=useCallback(async()=>{
  if(!navigator.onLine||document.querySelector("[data-kasira-pos]"))return;
  const items=(await listOfflineSales()).filter(x=>x.storeId===storeId&&x.userId===userId);
  for(const item of items){try{
   const result=await syncOfflineCashSale(item);
   if("error" in result){await saveOfflineSale({...item,status:"queued",reason:result.error});continue;}
   if(result.status==="synced"||result.status==="rejected"){await removeOfflineSale(item.idempotencyKey);continue;}
   const updated={...item,status:result.status==="conflict"?"conflict" as const:"failed" as const,reason:result.reason??"Sinkronisasi belum berhasil."};
   await saveOfflineSale(updated);
  }catch{await saveOfflineSale({...item,status:"queued",reason:"Koneksi terputus saat sinkronisasi."}).catch(()=>{});}}
  await refresh();
 },[storeId,userId,refresh]);
 useEffect(()=>{void refresh();},[refresh]);
 useEffect(()=>{if(!navigator.onLine||pathname.startsWith("/kasir"))return;void sync();},[pathname,sync]);
 useEffect(()=>{const onOnline=()=>{void sync();};window.addEventListener("online",onOnline);return()=>window.removeEventListener("online",onOnline);},[sync]);
 if(queue.length===0)return null;
 const conflicts=queue.filter(x=>x.status==="conflict"||x.status==="failed").length;
 return <div className="border-b border-amber-200 bg-amber-50/80"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs text-amber-950 sm:px-5"><span>{queue.length} transaksi offline belum selesai{conflicts>0 ? " · "+conflicts+" perlu pemeriksaan pengelola" : ""}</span><button type="button" onClick={()=>void sync()} disabled={!navigator.onLine} className="rounded-full border border-amber-800/20 px-3 py-1 font-semibold disabled:opacity-50">Coba sinkronkan</button></div></div>;
}
