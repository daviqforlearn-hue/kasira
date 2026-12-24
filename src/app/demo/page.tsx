"use client";

import Link from "next/link";
import { useState } from "react";

type Product = { id: number; sku: string; name: string; category: string; price: number; stock: number };
type Sale = { id: string; time: string; items: number; total: number; method: string; cashier: string };
type Tab = "kasir" | "produk" | "riwayat" | "laporan";

const initialProducts: Product[] = [
  { id: 1, sku: "899100210001", name: "Air Mineral 600 ml", category: "Minuman", price: 4000, stock: 48 },
  { id: 2, sku: "899100220002", name: "Teh Botol 450 ml", category: "Minuman", price: 6000, stock: 32 },
  { id: 3, sku: "899100230003", name: "Kopi Susu Kaleng", category: "Minuman", price: 8500, stock: 24 },
  { id: 4, sku: "899100240004", name: "Mi Instan Goreng", category: "Makanan", price: 3500, stock: 60 },
  { id: 5, sku: "899100250005", name: "Roti Cokelat", category: "Makanan", price: 7000, stock: 18 },
  { id: 6, sku: "899100260006", name: "Beras Premium 5 kg", category: "Sembako", price: 76500, stock: 12 },
  { id: 7, sku: "899100270007", name: "Gula Pasir 1 kg", category: "Sembako", price: 17500, stock: 20 },
  { id: 8, sku: "899100280008", name: "Sabun Mandi", category: "Kebutuhan", price: 5000, stock: 27 },
  { id: 9, sku: "899100290009", name: "Telur Ayam 1 kg", category: "Sembako", price: 29000, stock: 9 },
  { id: 10, sku: "899100300010", name: "Minyak Goreng 1 L", category: "Sembako", price: 18500, stock: 15 },
];

const initialSales: Sale[] = [
  { id: "KS-1048", time: "09:12", items: 3, total: 24500, method: "Tunai", cashier: "Ayu" },
  { id: "KS-1047", time: "08:54", items: 2, total: 13500, method: "QRIS", cashier: "Ayu" },
  { id: "KS-1046", time: "08:31", items: 4, total: 42000, method: "Transfer", cashier: "Bima" },
];

const money = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);

export default function DemoPage() {
  const [tab, setTab] = useState<Tab>("kasir");
  const [products, setProducts] = useState(initialProducts);
  const [cart, setCart] = useState<Record<number, number>>({});
  const [sales, setSales] = useState(initialSales);
  const [query, setQuery] = useState("");
  const [method, setMethod] = useState("Tunai");
  const [cash, setCash] = useState("50000");
  const [notice, setNotice] = useState("");
  const [shiftOpen, setShiftOpen] = useState(true);
  const [openingCash] = useState(500000);

  const cartRows = products.filter(p => cart[p.id]).map(p => ({ ...p, qty: cart[p.id] }));
  const total = cartRows.reduce((sum, p) => sum + p.price * p.qty, 0);
  const cashReceived = Number(cash) || 0;
  const change = total > 0 ? Math.max(0, cashReceived - total) : 0;
  const cashSales = sales.filter(s => s.method === "Tunai").reduce((sum, s) => sum + s.total, 0);
  const todaySales = sales.reduce((sum, s) => sum + s.total, 0);
  const soldItems = sales.reduce((sum, s) => sum + s.items, 0);
  const filteredProducts = products.filter(p => (p.name + p.sku + p.category).toLowerCase().includes(query.toLowerCase()));
  const lowStock = products.filter(p => p.stock <= 10).length;
  const expectedCash = openingCash + cashSales;

  function addToCart(product: Product) {
    if ((cart[product.id] || 0) >= product.stock) return setNotice("Stok demo tidak mencukupi.");
    setCart(current => ({ ...current, [product.id]: (current[product.id] || 0) + 1 }));
    setNotice("");
  }

  function changeQty(id: number, qty: number) {
    setCart(current => {
      const next = { ...current };
      if (qty <= 0) delete next[id];
      else next[id] = Math.min(qty, products.find(p => p.id === id)?.stock || qty);
      return next;
    });
  }

  function checkout() {
    if (!cartRows.length) return setNotice("Pilih minimal satu produk.");
    if (method === "Tunai" && cashReceived < total) return setNotice("Uang diterima masih kurang.");
    const sale: Sale = {
      id: `KS-${1049 + sales.length - initialSales.length}`,
      time: new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit" }).format(new Date()),
      items: cartRows.reduce((sum, p) => sum + p.qty, 0),
      total,
      method,
      cashier: "Ayu (Demo)",
    };
    setSales(current => [sale, ...current]);
    setProducts(current => current.map(p => ({ ...p, stock: p.stock - (cart[p.id] || 0) })));
    setCart({});
    setCash("50000");
    setNotice(`Transaksi ${sale.id} berhasil disimulasikan. ${method === "Tunai" ? `Kembalian ${money(change)}.` : "Pembayaran demo tercatat."}`);
    setTab("riwayat");
  }

  function resetDemo() {
    setProducts(initialProducts);
    setSales(initialSales);
    setCart({});
    setCash("50000");
    setMethod("Tunai");
    setShiftOpen(true);
    setNotice("Data demo dikembalikan ke kondisi awal.");
    setTab("kasir");
  }

  const nav: { id: Tab; label: string }[] = [
    { id: "kasir", label: "Kasir" }, { id: "produk", label: "Produk & stok" },
    { id: "riwayat", label: "Riwayat" }, { id: "laporan", label: "Laporan" },
  ];

  return (
    <main className="min-h-screen bg-[#f4f7f4] text-slate-800">
      <header className="border-b border-emerald-900/10 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" className="text-xl font-extrabold tracking-tight text-emerald-900">Kasira</Link>
            <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">MODE DEMO</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="hidden text-slate-500 sm:inline">Toko Contoh Sejahtera · Cabang Utama</span>
            <button onClick={resetDemo} className="rounded-lg border border-slate-200 px-3 py-2 font-semibold hover:bg-slate-50">Reset demo</button>
            <Link href="/daftar" className="rounded-lg bg-emerald-900 px-4 py-2 font-semibold text-white hover:bg-emerald-800">Buat akun</Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div><p className="text-sm font-semibold text-emerald-800">Dashboard operasional</p><h1 className="mt-1 text-2xl font-extrabold tracking-tight">Toko Contoh Sejahtera</h1><p className="mt-1 text-sm text-slate-500">Semua angka dan transaksi di halaman ini adalah data simulasi.</p></div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm"><span className="text-emerald-800">Shift Ayu</span><span className="ml-2 font-bold text-emerald-950">{shiftOpen ? "Sedang berjalan" : "Sudah ditutup"}</span></div>
        </div>

        <section className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ["Penjualan hari ini", money(todaySales), `${sales.length} transaksi demo`],
            ["Saldo kas seharusnya", money(expectedCash), `Modal awal ${money(openingCash)}`],
            ["Produk terdaftar", String(products.length), `${lowStock} produk stok menipis`],
            ["Barang terjual", String(soldItems), "Akumulasi transaksi demo"],
          ].map(([label, value, detail]) => <div key={label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-sm text-slate-500">{label}</p><p className="mt-2 text-2xl font-extrabold tracking-tight">{value}</p><p className="mt-1 text-xs text-slate-500">{detail}</p></div>)}
        </section>

        <nav className="mb-5 flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1">
          {nav.map(item => <button key={item.id} onClick={() => { setTab(item.id); setNotice(""); }} className={`whitespace-nowrap rounded-lg px-4 py-2.5 text-sm font-semibold transition ${tab === item.id ? "bg-emerald-900 text-white shadow" : "text-slate-600 hover:bg-emerald-50 hover:text-emerald-900"}`}>{item.label}</button>)}
        </nav>

        {notice && <div role="status" className="mb-4 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">{notice}</div>}

        {tab === "kasir" && <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold">Pilih produk</h2><p className="text-xs text-slate-500">Klik produk untuk memasukkannya ke keranjang.</p></div><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Cari nama / SKU..." className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-emerald-700 sm:w-64" /></div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {filteredProducts.map(p => <button key={p.id} onClick={() => addToCart(p)} disabled={!shiftOpen || p.stock === 0} className="rounded-xl border border-slate-200 p-3 text-left transition hover:border-emerald-600 hover:bg-emerald-50/50 disabled:opacity-40"><span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{p.category} · {p.sku}</span><span className="mt-2 block font-bold">{p.name}</span><span className="mt-2 block text-sm font-extrabold text-emerald-900">{money(p.price)}</span><span className="mt-1 block text-xs text-slate-500">Stok: {p.stock}</span></button>)}
            </div>
            {!filteredProducts.length && <p className="py-10 text-center text-sm text-slate-500">Produk tidak ditemukan.</p>}
          </section>
          <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-lg font-bold">Keranjang</h2>
            <div className="mt-3 space-y-3">{cartRows.map(p => <div key={p.id} className="border-b border-slate-100 pb-3"><div className="flex justify-between gap-2 text-sm"><span className="font-semibold">{p.name}</span><span>{money(p.price * p.qty)}</span></div><div className="mt-2 flex items-center gap-2"><button onClick={() => changeQty(p.id, p.qty - 1)} className="h-7 w-7 rounded border">−</button><span className="min-w-5 text-center text-sm">{p.qty}</span><button onClick={() => changeQty(p.id, p.qty + 1)} className="h-7 w-7 rounded border">+</button><span className="ml-auto text-xs text-slate-500">{money(p.price)} / item</span></div></div>)}</div>
            {!cartRows.length && <p className="py-8 text-center text-sm text-slate-400">Keranjang masih kosong.</p>}
            <div className="mt-4 border-t border-dashed pt-4"><div className="flex justify-between font-bold"><span>Total</span><span>{money(total)}</span></div>
              <label className="mt-4 block text-xs font-semibold text-slate-600">Metode pembayaran</label><select value={method} onChange={e => setMethod(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"><option>Tunai</option><option>Transfer</option><option>QRIS</option></select>
              {method === "Tunai" && <><label className="mt-3 block text-xs font-semibold text-slate-600">Uang diterima</label><input type="number" min="0" value={cash} onChange={e => setCash(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /><div className="mt-2 flex justify-between text-sm"><span className="text-slate-500">Kembalian</span><strong>{money(change)}</strong></div></>}
              <button onClick={checkout} disabled={!shiftOpen || !cartRows.length} className="mt-4 w-full rounded-lg bg-emerald-900 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-40">Proses transaksi demo</button>
              <p className="mt-2 text-center text-[11px] text-slate-400">Tidak ada uang sungguhan atau pembayaran eksternal.</p>
            </div>
          </aside>
        </div>}

        {tab === "produk" && <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="border-b p-4"><h2 className="text-lg font-bold">Persediaan produk</h2><p className="text-sm text-slate-500">Stok berubah saat transaksi demo diproses.</p></div><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Produk</th><th className="p-3">SKU</th><th className="p-3">Kategori</th><th className="p-3 text-right">Harga</th><th className="p-3 text-right">Stok</th><th className="p-3">Status</th></tr></thead><tbody>{products.map(p => <tr key={p.id} className="border-t"><td className="p-3 font-semibold">{p.name}</td><td className="p-3 text-slate-500">{p.sku}</td><td className="p-3">{p.category}</td><td className="p-3 text-right">{money(p.price)}</td><td className="p-3 text-right font-bold">{p.stock}</td><td className="p-3">{p.stock <= 10 ? <span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-bold text-amber-800">Stok menipis</span> : <span className="text-xs text-emerald-700">Aman</span>}</td></tr>)}</tbody></table></div></section>}

        {tab === "riwayat" && <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="border-b p-4"><h2 className="text-lg font-bold">Riwayat transaksi</h2><p className="text-sm text-slate-500">Transaksi contoh dan transaksi yang baru kamu simulasikan.</p></div><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">No. transaksi</th><th className="p-3">Waktu</th><th className="p-3">Kasir</th><th className="p-3 text-right">Item</th><th className="p-3">Pembayaran</th><th className="p-3 text-right">Total</th></tr></thead><tbody>{sales.map(s => <tr key={s.id} className="border-t"><td className="p-3 font-bold">{s.id}</td><td className="p-3">{s.time}</td><td className="p-3">{s.cashier}</td><td className="p-3 text-right">{s.items}</td><td className="p-3">{s.method}</td><td className="p-3 text-right font-bold">{money(s.total)}</td></tr>)}</tbody></table></div></section>}

        {tab === "laporan" && <div className="grid gap-5 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-lg font-bold">Ringkasan penjualan</h2><div className="mt-5 space-y-4">{[["Total penjualan", money(todaySales)],["Jumlah transaksi", String(sales.length)],["Rata-rata transaksi", money(sales.length ? Math.round(todaySales / sales.length) : 0)],["Item terjual", String(soldItems)]].map(([k,v]) => <div key={k} className="flex justify-between border-b pb-3 text-sm"><span className="text-slate-500">{k}</span><strong>{v}</strong></div>)}</div></section>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-lg font-bold">Rekonsiliasi kas shift</h2><p className="mt-1 text-sm text-slate-500">Perkiraan kas tunai, bukan saldo bank atau QRIS.</p><div className="mt-5 space-y-3 text-sm"><div className="flex justify-between"><span>Modal awal</span><strong>{money(openingCash)}</strong></div><div className="flex justify-between"><span>Penjualan tunai</span><strong>{money(cashSales)}</strong></div><div className="flex justify-between border-t pt-3 text-base"><span className="font-bold">Kas seharusnya</span><strong>{money(expectedCash)}</strong></div></div><button onClick={() => { setShiftOpen(v => !v); setNotice(shiftOpen ? "Shift demo ditutup. Buka kembali untuk melanjutkan transaksi." : "Shift demo dibuka kembali."); }} className="mt-5 rounded-lg border border-emerald-800 px-4 py-2 text-sm font-bold text-emerald-900">{shiftOpen ? "Simulasikan tutup shift" : "Buka shift kembali"}</button></section>
        </div>}

        <footer className="mt-8 flex flex-col justify-between gap-2 border-t border-slate-200 py-5 text-xs text-slate-500 sm:flex-row"><span>Kasira Demo · Data contoh tidak terhubung ke database toko.</span><Link href="/" className="font-semibold text-emerald-900">Kembali ke website Kasira</Link></footer>
      </div>
    </main>
  );
}
