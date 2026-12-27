"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { checkout, createPendingSale, searchProducts, syncOfflineCashSale } from "@/app/actions";
import { listOfflineSales, removeOfflineSale, saveOfflineSale, type OfflineSaleDraft } from "@/lib/offline-sales";
import PendingSaleCard from "@/components/pending-sale-card";
import BarcodeScanner from "@/components/barcode-scanner";
import { rupiah } from "@/lib/format";

type Product = { id: string; sku: string; name: string; price: number; cost?: number; stock: number; category_id?: string | null };
type Customer = { id: string; name: string; member_code: string; discount_percent: number };
type Pricing = { taxEnabled: boolean; taxRate: number; roundingIncrement: number; roundingMode: "nearest" | "up" | "down" };
const paymentMethodLabels: Record<string, string> = {
  tunai: "Tunai",
  kartu: "Kartu debit/kredit",
  transfer: "Transfer",
  qris: "QRIS",
};
type PendingSale = {
  id: string;
  subtotal: number;
  discount_amount: number;
  tax_rate: number;
  tax_amount: number;
  rounding_adjustment: number;
  customer_name: string;
  member_discount_percent: number;
  total: number;
  created_at: string;
  expires_at: string;
  sale_items: { name: string; qty: number; price: number; subtotal: number; discount_amount: number; line_total: number }[];
};
type Msg = { type: "ok" | "err"; text: string } | null;

const quick = [20000, 50000, 100000];

type PosDraft = {
  createdAt: number;
  cart: Record<string, number>;
  products: Record<string, Product>;
  paid: string;
  method: string;
  customerId?: string;
  request: { signature: string; id: string } | null;
};

const draftLifetimeMs = 24 * 60 * 60 * 1000;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PosClient({ products, categories, customers, pricing, paymentMethods, storeId, userId, branchId, shiftId, pendingSales }: {
  products: Product[];
  categories: { id: string; name: string }[];
  customers: Customer[];
  pricing: Pricing;
  paymentMethods: string[];
  storeId: string;
  userId: string;
  branchId: string;
  shiftId: string;
  pendingSales: PendingSale[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [serverProducts, setServerProducts] = useState<Product[] | null>(null);
  const [searchError, setSearchError] = useState("");
  const [searching, setSearching] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [draftProducts, setDraftProducts] = useState<Record<string, Product>>({});
  const [paid, setPaid] = useState("");
  const availablePaymentMethods = useMemo(() => {
    const accepted = paymentMethods.filter((value) => Object.prototype.hasOwnProperty.call(paymentMethodLabels, value));
    return accepted.length ? accepted : ["tunai"];
  }, [paymentMethods]);
  const [method, setMethod] = useState(availablePaymentMethods[0]);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);
  const requestRef = useRef<{ signature: string; id: string } | null>(null);
  const draftCreatedAtRef = useRef<number | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const draftKey = `kasira:pos-draft:${storeId}:${userId}`;
  const [msg, setMsg] = useState<Msg>(null);
  const [isOnline, setIsOnline] = useState(true);
  const [offlineQueue, setOfflineQueue] = useState<OfflineSaleDraft[]>([]);
  const [pending, start] = useTransition();

  const byId = useMemo(
    () => new Map<string, Product>(
      [...Object.values(draftProducts), ...products].map((p) => [p.id, p] as const)
    ),
    [products, draftProducts]
  );

  const removeDraft = useCallback(() => {
    try { localStorage.removeItem(draftKey); } catch {}
  }, [draftKey]);

  useEffect(() => {
    let active=true;
    const refresh=async()=>{try{const items=await listOfflineSales();if(active)setOfflineQueue(items.filter(x=>x.storeId===storeId&&x.userId===userId));}catch{if(active)setMsg({type:"err",text:"Penyimpanan offline tidak tersedia."});}};
    void refresh();
    const updateOnlineStatus=()=>setIsOnline(navigator.onLine);
    updateOnlineStatus();window.addEventListener("online",updateOnlineStatus);window.addEventListener("offline",updateOnlineStatus);
    return()=>{active=false;window.removeEventListener("online",updateOnlineStatus);window.removeEventListener("offline",updateOnlineStatus);};
  },[storeId,userId]);
  const syncOfflineQueue=useCallback(async()=>{
    if(!navigator.onLine)return;
    const items=(await listOfflineSales()).filter(x=>x.storeId===storeId&&x.userId===userId);
    for(const item of items){try{
      await saveOfflineSale({...item,status:"syncing"});
      const result=await syncOfflineCashSale(item);
      if("error" in result){const queued={...item,status:"queued" as const,reason:result.error};await saveOfflineSale(queued);setOfflineQueue(q=>q.map(x=>x.idempotencyKey===item.idempotencyKey?queued:x));continue;}
      if(result.status==="synced"||result.status==="rejected"){await removeOfflineSale(item.idempotencyKey);setOfflineQueue(q=>q.filter(x=>x.idempotencyKey!==item.idempotencyKey));}
      else{const updated={...item,status:result.status==="conflict"?"conflict" as const:"failed" as const,reason:result.reason??"Sinkronisasi belum berhasil."};await saveOfflineSale(updated);setOfflineQueue(q=>q.map(x=>x.idempotencyKey===item.idempotencyKey?updated:x));}
    }catch{await saveOfflineSale({...item,status:"queued",reason:"Koneksi terputus saat sinkronisasi."}).catch(()=>{});}}
    router.refresh();
  },[storeId,userId,router]);
  useEffect(()=>{if(!isOnline)return;void syncOfflineQueue();window.addEventListener("online",syncOfflineQueue);return()=>window.removeEventListener("online",syncOfflineQueue);},[isOnline,syncOfflineQueue]);

  useEffect(() => {
    if (draftReady) return;
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) return;
      const draft = JSON.parse(raw) as PosDraft;
      if (typeof draft.createdAt !== "number" || !Number.isFinite(draft.createdAt) || Date.now() - draft.createdAt > draftLifetimeMs) {
        removeDraft();
        setMsg({ type: "err", text: "Keranjang sementara sudah melewati batas 24 jam dan dihapus." });
        return;
      }

      const restoredCart: Record<string, number> = {};
      for (const [id, quantity] of Object.entries(draft.cart ?? {})) {
        const currentProduct = byId.get(id);
        const snapshot = draft.products?.[id];
        const validSnapshot = snapshot
          && snapshot.id === id
          && typeof snapshot.sku === "string"
          && typeof snapshot.name === "string"
          && typeof snapshot.price === "number"
          && Number.isFinite(snapshot.price)
          && typeof snapshot.stock === "number"
          && Number.isFinite(snapshot.stock);
        const product = currentProduct ?? (validSnapshot ? snapshot : undefined);
        if (!product || !Number.isSafeInteger(quantity) || quantity <= 0) continue;
        if (!currentProduct) setDraftProducts((existing) => ({ ...existing, [id]: product }));
        restoredCart[id] = quantity;
      }
      if (Object.keys(restoredCart).length === 0) {
        removeDraft();
        return;
      }

      draftCreatedAtRef.current = draft.createdAt;
      setCart(restoredCart);
      setPaid(typeof draft.paid === "string" ? draft.paid : "");
      setMethod(availablePaymentMethods.includes(draft.method) ? draft.method : availablePaymentMethods[0]);
      setSelectedCustomerId(typeof draft.customerId === "string" && customers.some((customer) => customer.id === draft.customerId) ? draft.customerId : "");
      if (draft.request && uuidPattern.test(draft.request.id) && typeof draft.request.signature === "string") {
        requestRef.current = draft.request;
      }
      setMsg({ type: "ok", text: "Transaksi sementara dipulihkan. Periksa kembali barang dan stok sebelum membayar." });
    } catch {
      removeDraft();
    } finally {
      setDraftReady(true);
    }
  }, [draftKey, byId, draftReady, customers, removeDraft, availablePaymentMethods]);

  useEffect(() => {
    if (!draftReady) return;
    if (Object.keys(cart).length === 0) {
      removeDraft();
      draftCreatedAtRef.current = null;
      if (Object.keys(draftProducts).length > 0) setDraftProducts({});
      return;
    }
    // Keep the original draft age: editing the cart must not extend its 24-hour lifetime.
    if (draftCreatedAtRef.current === null) draftCreatedAtRef.current = Date.now();
    const productSnapshots: Record<string, Product> = {};
    for (const id of Object.keys(cart)) {
      const product = byId.get(id);
      if (product) productSnapshots[id] = product;
    }
    const draft: PosDraft = {
      createdAt: draftCreatedAtRef.current,
      cart,
      products: productSnapshots,
      paid,
      method,
      customerId: selectedCustomerId,
      request: requestRef.current,
    };
    try {
      localStorage.setItem(draftKey, JSON.stringify(draft));
    } catch {
      setMsg({ type: "err", text: "Transaksi tetap berjalan, tetapi penyimpanan sementara di perangkat tidak tersedia." });
    }
  }, [draftReady, cart, draftProducts, byId, paid, method, selectedCustomerId, draftKey, removeDraft]);

  const lines = Object.entries(cart)
    .map(([id, qty]) => ({ product: byId.get(id)!, qty }))
    .filter((l) => l.product);

  const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
  const selectedCustomer = customers.find((customer) => customer.id === selectedCustomerId);
  const cartItemCount = lines.reduce((sum, line) => sum + line.qty, 0);
  const subtotal = roundMoney(lines.reduce((sum, line) => sum + line.product.price * line.qty, 0));
  const discountPercent = selectedCustomer?.discount_percent ?? 0;
  const discountAmount = roundMoney(lines.reduce((sum, line) => {
    const lineSubtotal = roundMoney(line.product.price * line.qty);
    return sum + roundMoney(lineSubtotal * discountPercent / 100);
  }, 0));
  const effectiveTaxRate = pricing.taxEnabled ? pricing.taxRate : 0;
  const taxAmount = roundMoney((subtotal - discountAmount) * effectiveTaxRate / 100);
  const beforeRounding = roundMoney(subtotal - discountAmount + taxAmount);
  const increment = Math.max(1, pricing.roundingIncrement || 1);
  const rounded = pricing.roundingMode === "up"
    ? Math.ceil(beforeRounding / increment - 1e-10) * increment
    : pricing.roundingMode === "down"
      ? Math.floor(beforeRounding / increment + 1e-10) * increment
      : Math.round(beforeRounding / increment) * increment;
  const total = roundMoney(rounded);
  const roundingAdjustment = roundMoney(total - beforeRounding);
  const paidNum = Number(paid) || 0;
  const change = method === "tunai" ? paidNum - total : 0;

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setServerProducts(null);
      setSearchError("");
      setSearching(false);
      return;
    }

    let cancelled = false;
    setServerProducts(null);
    setSearching(true);
    setSearchError("");
    const timer = window.setTimeout(async () => {
      try {
        const result = await searchProducts(term);
        if (cancelled) return;
        if ("error" in result) {
          setServerProducts([]);
          setSearchError(result.error);
        } else {
          setServerProducts(result.products);
        }
      } catch {
        if (!cancelled) {
          setServerProducts([]);
          setSearchError("Pencarian produk gagal. Periksa koneksi lalu coba lagi.");
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const sourceProducts = query.trim().length >= 2 ? (serverProducts ?? []) : products;
  const filtered = sourceProducts.filter((p) =>
    (categoryFilter === "all" || p.category_id === categoryFilter)
    && (query.trim().length >= 2 || (`${p.name} ${p.sku}`).toLowerCase().includes(query.trim().toLowerCase()))
  );

  function add(p: Product) {
    const current = cart[p.id] ?? 0;
    if (current >= p.stock) {
      setMsg({ type: "err", text: `Stok ${p.name} sudah habis` });
      return;
    }
    setMsg(null);
    setCart((c) => ({ ...c, [p.id]: current + 1 }));
  }

  function setQty(id: string, qty: number) {
    const product = byId.get(id);
    if (!product) return;
    if (qty > product.stock) {
      setMsg({ type: "err", text: `Stok ${product.name} hanya ${product.stock}` });
      return;
    }
    setMsg(null);
    setCart((c) => {
      const next = { ...c };
      if (qty <= 0) delete next[id];
      else next[id] = qty;
      return next;
    });
  }

  const handleBarcodeDetected = useCallback(async (value: string) => {
    const normalized = value.trim().toLowerCase();
    if (!normalized) return;

    let target = products.find((product) => product.sku.trim().toLowerCase() === normalized);
    if (!target) {
      // The cashier page only preloads the first 100 products. Resolve an exact
      // SKU against the full store catalog before reporting an unknown barcode.
      const result = await searchProducts(value);
      if ("error" in result) {
        setMsg({ type: "err", text: result.error });
        return;
      }
      target = result.products.find((product) => product.sku.trim().toLowerCase() === normalized);
    }

    if (!target) {
      setQuery(value);
      setMsg({ type: "err", text: `Barcode ${value} belum terdaftar. Periksa SKU produk atau masukkan secara manual.` });
      return;
    }

    const current = cart[target.id] ?? 0;
    if (current >= target.stock) {
      setMsg({ type: "err", text: `Stok ${target.name} hanya ${target.stock}.` });
      return;
    }

    if (!products.some((product) => product.id === target!.id)) {
      setDraftProducts((existing) => ({ ...existing, [target!.id]: target! }));
    }
    setCart((currentCart) => ({ ...currentCart, [target!.id]: (currentCart[target!.id] ?? 0) + 1 }));
    setQuery("");
    setMsg({ type: "ok", text: `${target.name} ditambahkan dari pemindai.` });
  }, [products, cart]);

  function onSearchKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (query.trim().length >= 2 && searching) {
      setMsg({ type: "err", text: "Pencarian masih berlangsung. Tunggu hasilnya lalu tekan Enter lagi." });
      return;
    }
    const q = query.trim().toLowerCase();
    if (!q) return;
    const exact = products.find((p) => p.sku.toLowerCase() === q);
    const target = exact ?? (filtered.length === 1 ? filtered[0] : undefined);
    if (target) {
      add(target);
      setQuery("");
    } else {
      setMsg({ type: "err", text: "Produk tidak ditemukan" });
    }
  }

  function savePending() {
    if (lines.length === 0) return;
    if (!isOnline) {
      setMsg({ type: "err", text: "Koneksi terputus. Keranjang tersimpan di perangkat, tetapi transaksi belum tercatat. Sambungkan internet untuk menyimpan transaksi." });
      return;
    }
    const items = lines.map((l) => ({ product_id: l.product.id, qty: l.qty }));
    const payloadSignature = `pending:${JSON.stringify({ items, customerId: selectedCustomerId || null })}`;
    if (!requestRef.current || requestRef.current.signature !== payloadSignature) {
      requestRef.current = { signature: payloadSignature, id: crypto.randomUUID() };
    }
    const requestId = requestRef.current.id;
    if (!draftCreatedAtRef.current) draftCreatedAtRef.current = Date.now();
    try {
      localStorage.setItem(draftKey, JSON.stringify({
        createdAt: draftCreatedAtRef.current,
        cart,
        products: Object.fromEntries(Object.keys(cart).flatMap((id) => {
          const product = byId.get(id);
          return product ? [[id, product]] : [];
        })),
        paid,
        method,
        customerId: selectedCustomerId,
        request: requestRef.current,
      } satisfies PosDraft));
    } catch {}

    setMsg(null);
    start(async () => {
      const res = await createPendingSale(items, requestId, selectedCustomerId || null);
      if ("error" in res) {
        setMsg({ type: "err", text: res.error });
        return;
      }
      requestRef.current = null;
      setCart({});
      setMobileCartOpen(false);
      setDraftProducts({});
      setPaid("");
      setPaymentConfirmed(false);
      setMsg({ type: "ok", text: `Transaksi #${res.id.slice(0, 8).toUpperCase()} disimpan. Stok sudah dipesan selama 15 menit.` });
      router.refresh();
    });
  }

  async function pay() {
    if(lines.length===0)return;
    if(!isOnline){
      if(method!=="tunai"){setMsg({type:"err",text:"Mode offline hanya mendukung pembayaran tunai."});return;}
      if(paidNum<total){setMsg({type:"err",text:"Nominal tunai masih kurang."});return;}
      if(!branchId||!shiftId){setMsg({type:"err",text:"Cabang atau shift tidak valid. Transaksi tidak disimpan."});return;}
      const signature=JSON.stringify({items:lines.map(l=>({product_id:l.product.id,qty:l.qty})),paid:paidNum,customerId:selectedCustomerId||null});
      if(!requestRef.current||requestRef.current.signature!==signature)requestRef.current={signature,id:crypto.randomUUID()};
      const item:OfflineSaleDraft={idempotencyKey:requestRef.current.id,storeId,userId,branchId,shiftId,items:lines.map(l=>({product_id:l.product.id,qty:l.qty})),paid:paidNum,customerId:selectedCustomerId||null,clientCreatedAt:new Date().toISOString(),status:"queued",snapshot:{items:lines.map(l=>({product_id:l.product.id,qty:l.qty,sku:l.product.sku,name:l.product.name,price:l.product.price,cost:Number(l.product.cost??0)})),subtotal,discount_amount:discountAmount,tax_rate:effectiveTaxRate,tax_amount:taxAmount,rounding_adjustment:roundingAdjustment,total,discount_percent:discountPercent,tax_enabled:pricing.taxEnabled,rounding_increment:pricing.roundingIncrement,rounding_mode:pricing.roundingMode}};
      start(async()=>{try{await saveOfflineSale(item);setOfflineQueue(q=>[...q.filter(x=>x.idempotencyKey!==item.idempotencyKey),item]);requestRef.current=null;setCart({});setMobileCartOpen(false);setDraftProducts({});setPaid("");setPaymentConfirmed(false);setMsg({type:"ok",text:"Transaksi tunai tersimpan di antrean perangkat dan akan disinkronkan saat koneksi kembali."});}catch{setMsg({type:"err",text:"Penyimpanan offline gagal. Transaksi belum tercatat; jangan anggap pembayaran tersimpan."});}});
      return;
    }
    if (method === "tunai" && paidNum < total) {
      setMsg({ type: "err", text: "Nominal bayar masih kurang" });
      return;
    }
    if (method !== "tunai" && !paymentConfirmed) {
      setMsg({ type: "err", text: "Konfirmasi bahwa pembayaran non-tunai sudah masuk." });
      return;
    }

    const paidAmount = method === "tunai" ? paidNum : total;
    const payloadSignature = JSON.stringify({
      items: lines.map((l) => ({ product_id: l.product.id, qty: l.qty })),
      paid: paidAmount,
      method,
      customerId: selectedCustomerId || null,
    });
    if (!requestRef.current || requestRef.current.signature !== payloadSignature) {
      requestRef.current = { signature: payloadSignature, id: crypto.randomUUID() };
    }
    const requestId = requestRef.current.id;
    if (!draftCreatedAtRef.current) draftCreatedAtRef.current = Date.now();
    try {
      localStorage.setItem(draftKey, JSON.stringify({
        createdAt: draftCreatedAtRef.current,
        cart,
        products: Object.fromEntries(Object.keys(cart).flatMap((id) => {
          const product = byId.get(id);
          return product ? [[id, product]] : [];
        })),
        paid,
        method,
        customerId: selectedCustomerId,
        request: requestRef.current,
      } satisfies PosDraft));
    } catch {}

    start(async () => {
      const res = await checkout(
        lines.map((l) => ({ product_id: l.product.id, qty: l.qty })),
        paidAmount,
        method,
        requestId,
        selectedCustomerId || null
      );
      if ("error" in res) {
        setMsg({ type: "err", text: res.error });
        return;
      }
      requestRef.current = null;
      setMsg({ type: "ok", text: `Transaksi berhasil. Kembalian ${rupiah(change)}` });
      setCart({});
      setMobileCartOpen(false);
      setDraftProducts({});
      setPaid("");
      setPaymentConfirmed(false);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4 pb-24 lg:pb-0" data-kasira-pos>
      {!isOnline && <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">Mode offline aktif. Hanya pembayaran tunai yang dapat dicatat ke antrean IndexedDB dan disinkronkan saat koneksi kembali.</p>}
      {offlineQueue.length>0&&<section className="mb-4 rounded-xl border border-forest/15 bg-white p-4"><div className="flex flex-wrap justify-between gap-2"><h2 className="font-semibold">Antrean transaksi offline</h2><div className="flex items-center gap-3"><span className="text-xs text-ink/55">{offlineQueue.length} transaksi</span><button type="button" onClick={()=>void syncOfflineQueue()} disabled={!isOnline} className="text-xs font-semibold text-forest underline disabled:opacity-50">Coba sinkronkan</button></div></div><ul className="mt-2 space-y-2 text-sm">{offlineQueue.map(item=><li key={item.idempotencyKey} className="flex flex-wrap justify-between gap-2 border-t border-forest/10 pt-2"><span>#{item.idempotencyKey.slice(0,8).toUpperCase()} · {rupiah(item.snapshot.total)}</span><span className={item.status==="conflict"?"font-semibold text-red-700":"text-ink/60"}>{item.status==="conflict"?"Konflik — perlu admin":item.status==="syncing"?"Menyinkronkan":"Menunggu sinkronisasi"}{item.reason ? " · "+item.reason : ""}</span></li>)}</ul></section>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(320px,2fr)] xl:grid-cols-[minmax(0,1fr)_380px]">
      <section className={mobileCartOpen ? "hidden lg:block" : "block"}>
        {pendingSales.length > 0 && (
          <div className="mb-6 space-y-3">
            <div>
              <h2 className="font-semibold">Transaksi menunggu pembayaran</h2>
              <p className="text-xs text-ink/60">Transaksi tersimpan di server dan dapat dibuka kembali selama shift masih aktif.</p>
            </div>
            <div className="grid gap-3 xl:grid-cols-2">
              {pendingSales.map((sale) => <PendingSaleCard key={sale.id} sale={sale} />)}
            </div>
          </div>
        )}
        <div className="mb-3 grid gap-2 sm:grid-cols-[190px_1fr_auto]">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-xl border border-forest/15 bg-white px-3 py-3 text-sm outline-none focus:border-forest"
            aria-label="Filter kategori produk"
          >
            <option value="all">Semua kategori</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onSearchKey}
            placeholder="Cari nama atau scan barcode lalu Enter"
            className="w-full rounded-xl border border-forest/15 bg-white px-4 py-3 outline-none focus:border-forest"
            autoFocus
          />
          <button type="button" onClick={() => setScannerOpen(true)} className="rounded-xl border border-forest px-4 py-3 text-sm font-medium text-forest">
            Scan barcode
          </button>
        </div>

        {scannerOpen && (
          <BarcodeScanner onDetected={handleBarcodeDetected} onClose={() => setScannerOpen(false)} />
        )}

        {searching && <p className="mt-3 text-xs text-ink/50" role="status">Mencari produk...</p>}
        {searchError && <p className="mt-3 text-sm text-red-700" role="alert">{searchError}</p>}
        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((p) => (
            <button
              key={p.id}
              onClick={() => add(p)}
              disabled={p.stock <= 0}
              className="rounded-xl border border-forest/10 bg-white p-4 text-left transition hover:border-forest/40 disabled:opacity-40"
            >
              <p className="font-medium leading-snug">{p.name}</p>
              {p.category_id && <p className="mt-1 text-xs text-ink/50">{categories.find((category) => category.id === p.category_id)?.name ?? "Kategori"}</p>}
              <p className="mt-2 text-sm text-forest">{rupiah(p.price)}</p>
              <p className="mt-1 text-xs text-ink/50">Stok {p.stock}</p>
            </button>
          ))}
          {filtered.length === 0 && (
            <p className="col-span-full py-10 text-center text-sm text-ink/50">
              {searchError ? "Hasil pencarian tidak dapat dimuat." : "Belum ada produk yang cocok. Tambahkan di menu Produk."}
            </p>
          )}
        </div>
      </section>

      <aside className={(mobileCartOpen ? "block" : "hidden lg:block") + " h-fit rounded-2xl border border-forest/10 bg-white p-5 lg:sticky lg:top-6"}>
        <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">Keranjang</h2><button type="button" onClick={() => setMobileCartOpen(false)} className="rounded-full border border-forest/20 px-3 py-1.5 text-xs font-medium text-forest lg:hidden">Kembali ke produk</button></div>

        <label className="mt-4 block text-sm">
          <span className="mb-1 block text-ink/70">Pelanggan / member</span>
          <select
            value={selectedCustomerId}
            onChange={(e) => setSelectedCustomerId(e.target.value)}
            className="w-full rounded-lg border border-forest/15 bg-white px-3 py-2"
          >
            <option value="">Tanpa pelanggan</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.name} · {customer.member_code} · diskon {customer.discount_percent}%
              </option>
            ))}
          </select>
        </label>

        <ul className="mt-4 max-h-72 space-y-3 overflow-y-auto">
          {lines.length === 0 && <li className="text-sm text-ink/50">Keranjang masih kosong</li>}
          {lines.map((l) => (
            <li key={l.product.id} className="flex items-center justify-between gap-3 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium">{l.product.name}</p>
                <p className="text-ink/60">{rupiah(l.product.price * l.qty)}</p>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => setQty(l.product.id, l.qty - 1)} className="h-7 w-7 rounded-full border border-forest/20">−</button>
                <span className="w-5 text-center">{l.qty}</span>
                <button onClick={() => setQty(l.product.id, l.qty + 1)} className="h-7 w-7 rounded-full border border-forest/20">+</button>
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-5 space-y-2 border-t border-forest/10 pt-4 text-sm">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span>{rupiah(subtotal)}</span>
          </div>
          {selectedCustomer && (
            <div className="flex justify-between text-forest">
              <span>Diskon member ({discountPercent}%)</span>
              <span>-{rupiah(discountAmount)}</span>
            </div>
          )}
          {pricing.taxEnabled && (
            <div className="flex justify-between">
              <span>Pajak ({effectiveTaxRate}%)</span>
              <span>{rupiah(taxAmount)}</span>
            </div>
          )}
          {roundingAdjustment !== 0 && (
            <div className="flex justify-between text-ink/70">
              <span>Penyesuaian pembulatan</span>
              <span>{roundingAdjustment > 0 ? "+" : ""}{rupiah(roundingAdjustment)}</span>
            </div>
          )}
          <div className="flex justify-between border-t border-forest/10 pt-2 text-base font-semibold">
            <span>Total</span>
            <span>{rupiah(total)}</span>
          </div>

          <div className="pt-3">
            <label className="mb-1 block text-ink/70">Metode</label>
            <select value={method} onChange={(e) => { setMethod(e.target.value); setPaymentConfirmed(false); }} className="w-full rounded-lg border border-forest/15 bg-white px-3 py-2">
              {availablePaymentMethods.map((value) => (
                <option key={value} value={value}>{paymentMethodLabels[value]}</option>
              ))}
            </select>
          </div>

          {method === "tunai" ? (
            <>
              <label className="block pt-2">
                <span className="mb-1 block text-ink/70">Dibayar</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={paid}
                  onChange={(e) => setPaid(e.target.value)}
                  className="w-full rounded-lg border border-forest/15 px-3 py-2 outline-none focus:border-forest"
                />
              </label>
              <div className="flex flex-wrap gap-2 pt-1">
                {quick.map((q) => (
                  <button key={q} onClick={() => setPaid(String(q))} className="rounded-full bg-sage px-3 py-1 text-xs text-forest">
                    {rupiah(q)}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <label className="flex items-start gap-2 pt-3 text-xs leading-5 text-ink/70">
              <input
                type="checkbox"
                checked={paymentConfirmed}
                onChange={(e) => setPaymentConfirmed(e.target.checked)}
                className="mt-1"
              />
              Saya sudah memeriksa bukti dan memastikan pembayaran {method.toUpperCase()} masuk.
            </label>
          )}

          <div className="flex justify-between pt-2 text-ink/70">
            <span>Kembalian</span>
            <span className={change < 0 ? "text-red-700" : ""}>{rupiah(Math.max(change, 0))}</span>
          </div>
        </div>

        {msg && (
          <p className={`mt-4 text-sm ${msg.type === "ok" ? "text-forest" : "text-red-700"}`}>{msg.text}</p>
        )}

        <button
          onClick={savePending}
          disabled={pending || !isOnline || lines.length === 0}
          className="mt-5 w-full rounded-full border border-forest px-4 py-3 font-medium text-forest disabled:opacity-50"
        >
          {pending ? "Menyimpan..." : "Simpan menunggu pembayaran"}
        </button>
        <button
          onClick={pay}
          disabled={pending || lines.length === 0 || (method !== "tunai" && (!isOnline || !paymentConfirmed))}
          className="mt-5 w-full rounded-full bg-forest py-3 font-medium text-white disabled:opacity-50"
        >
          {pending ? "Menyimpan..." : "Bayar"}
        </button>
      </aside>
      </div>
      {!mobileCartOpen && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-forest/15 bg-white/95 p-3 shadow-[0_-8px_24px_rgba(0,0,0,0.08)] backdrop-blur lg:hidden">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
            <div className="min-w-0"><p className="text-xs text-ink/55">{cartItemCount} item dalam keranjang</p><p className="truncate text-base font-semibold tabular-nums">{rupiah(total)}</p></div>
            <button type="button" onClick={() => setMobileCartOpen(true)} className="min-h-12 shrink-0 rounded-full bg-forest px-6 text-sm font-semibold text-white">Keranjang</button>
          </div>
        </div>
      )}
    </div>
  );
}
