"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

type Role = "owner-store" | "owner-rental" | "owner-umkm" | "staff-store" | "staff-rental" | "customer-store" | "customer-rental";
type Product = { id: number; sku: string; name: string; category: string; price: number; cost: number; stock: number; variantLabel?: string; minStock?: number; expiryDate?: string; warrantyMonths?: number; serialTracking?: boolean };
type DemoSerial = { id: string; productId: number; branchId: number; status: "tersedia" | "terjual" | "garansi" | "hilang"; saleId?: string; warrantyUntil?: string };
type DemoCustomer = { id: string; name: string; memberCode: string; discountPercent: number };
type Sale = { id: string; time: string; items: number; total: number; cost: number; method: string; cashier: string; branchId?: number; customerName?: string; memberDiscountPercent?: number };
type Promotion = { id: number; name: string; code: string; percent: number; active: boolean };
type DemoBranch = { id: number; name: string };
type DemoOfflineSale = { id: string; branchId: number; items: { productId: number; name: string; qty: number; price: number; cost: number }[]; total: number; time: string; status: "menunggu" | "konflik"; customerName: string; memberDiscountPercent: number };
type DemoRentalUnit = { id: number; name: string; plate: string; rate: number; status: "tersedia" | "disewa" | "perawatan" };
type DemoRentalBooking = { id: string; customer: string; unitId: number; start: string; end: string; total: number; status: "menunggu" | "dikonfirmasi" | "berjalan" | "selesai" | "dibatalkan" };

const dateAfter = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
const initialProducts: Product[] = [
  { id: 1, sku: "899100210001", name: "Air Mineral 600 ml", category: "Minuman", price: 4000, cost: 2200, stock: 48 },
  { id: 2, sku: "899100220002", name: "Teh Botol 450 ml", category: "Minuman", price: 6000, cost: 3800, stock: 32 },
  { id: 3, sku: "899100230003", name: "Kopi Susu Kaleng", category: "Minuman", price: 8500, cost: 5600, stock: 24 },
  { id: 4, sku: "899100240004", name: "Mi Instan Goreng", category: "Makanan", price: 3500, cost: 2600, stock: 60 },
  { id: 5, sku: "899100250005", name: "Roti Cokelat", category: "Makanan", price: 7000, cost: 4300, stock: 18 },
  { id: 6, sku: "899100260006", name: "Beras Premium 5 kg", category: "Sembako", price: 76500, cost: 68000, stock: 12 },
  { id: 7, sku: "899100270007", name: "Gula Pasir 1 kg", category: "Sembako", price: 17500, cost: 14500, stock: 20 },
  { id: 8, sku: "899100280008", name: "Sabun Mandi", category: "Kebutuhan", price: 5000, cost: 3200, stock: 27 },
  { id: 9, sku: "899100290009", name: "Telur Ayam 1 kg", category: "Sembako", price: 29000, cost: 25500, stock: 9 },
  { id: 10, sku: "899100300010", name: "Minyak Goreng 1 L", category: "Sembako", price: 18500, cost: 16200, stock: 15 },
  { id: 11, sku: "899100310011", name: "Router Wi-Fi AX1500", category: "Perangkat", price: 399000, cost: 280000, stock: 2, serialTracking: true, warrantyMonths: 12 },
].map(p => ({ ...p, minStock: 5, ...(p.id === 1 ? { expiryDate: dateAfter(4) } : {}), ...(p.id === 2 ? { expiryDate: dateAfter(18) } : {}) }));
const initialUmkmProducts: Product[] = [
  { id: 101, sku: "UMKM-001", name: "Kopi Arabika 250 g", category: "Kopi", price: 65000, cost: 42000, stock: 24 },
  { id: 102, sku: "UMKM-002", name: "Keripik Pisang", category: "Camilan", price: 18000, cost: 10500, stock: 35 },
  { id: 103, sku: "UMKM-003", name: "Sambal Rumahan 150 ml", category: "Makanan", price: 22000, cost: 13000, stock: 18 },
  { id: 104, sku: "UMKM-004", name: "Kue Kering Toples", category: "Kue", price: 48000, cost: 31000, stock: 12 },
  { id: 105, sku: "UMKM-005", name: "Tas Anyaman", category: "Kerajinan", price: 85000, cost: 52000, stock: 8 },
].map(p => ({ ...p, minStock: 5 }));
const initialDemoSerials: DemoSerial[] = [
  { id: "KSR-AX-0001", productId: 11, branchId: 1, status: "tersedia" },
  { id: "KSR-AX-0002", productId: 11, branchId: 1, status: "tersedia" },
  { id: "KSR-AX-0003", productId: 11, branchId: 2, status: "tersedia" },
];
const initialDemoCustomers: DemoCustomer[] = [
  { id: "member-demo-1", name: "Member Demo", memberCode: "MBR-0001", discountPercent: 5 },
  { id: "member-demo-2", name: "Member Prioritas", memberCode: "MBR-0002", discountPercent: 10 },
];
const initialSales: Sale[] = [
  { id: "KS-1048", time: "09:12", items: 3, total: 24500, cost: 15300, method: "Tunai", cashier: "Ayu", branchId: 1 },
  { id: "KS-1047", time: "08:54", items: 2, total: 13500, cost: 8400, method: "QRIS", cashier: "Ayu", branchId: 1 },
  { id: "KS-1046", time: "08:31", items: 4, total: 42000, cost: 29400, method: "Transfer", cashier: "Bima", branchId: 1 },
];
const initialUmkmSales: Sale[] = [
  { id: "UM-2051", time: "10:15", items: 2, total: 83000, cost: 55000, method: "Transfer", cashier: "Rani", branchId: 1 },
  { id: "UM-2050", time: "09:42", items: 3, total: 58000, cost: 36500, method: "Tunai", cashier: "Rani", branchId: 1 },
];
const money = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
const clock = () => new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit" }).format(new Date());

export default function DemoPage() {
  const [role, setRole] = useState<Role>("owner-store");
  const [products, setProducts] = useState(initialProducts);
  const [serials, setSerials] = useState<DemoSerial[]>(initialDemoSerials);
  const [serialInput, setSerialInput] = useState("");
  const [serialProductId, setSerialProductId] = useState(11);
  const [productSerialTracking, setProductSerialTracking] = useState(false);
  const [sales, setSales] = useState(initialSales);
  const [staffCart, setStaffCart] = useState<Record<number, number>>({});
  const [query, setQuery] = useState("");
  const [staffMethod, setStaffMethod] = useState("Tunai");
  const [cash, setCash] = useState("50000");
  const [notice, setNotice] = useState("");
  const [shiftOpenByBranch, setShiftOpenByBranch] = useState<Record<number, boolean>>({ 1: true, 2: true });
  const [openingCash] = useState(500000);
  const [closingCash, setClosingCash] = useState("524500");
  const [stockDraft, setStockDraft] = useState<Record<number, string>>({});
  const [promotionEvents, setPromotionEvents] = useState<Promotion[]>([]);
  const [promotionName, setPromotionName] = useState("");
  const [promotionCode, setPromotionCode] = useState("");
  const [promotionPercent, setPromotionPercent] = useState("10");
  const [promoInput, setPromoInput] = useState("");
  const [productName, setProductName] = useState("");
  const [productSku, setProductSku] = useState("");
  const [productCategory, setProductCategory] = useState("Minuman");
  const [productPrice, setProductPrice] = useState("");
  const [productCost, setProductCost] = useState("");
  const [productStock, setProductStock] = useState("0");
  const [productVariantLabel, setProductVariantLabel] = useState("");
  const [productMinStock, setProductMinStock] = useState("5");
  const [productExpiryDate, setProductExpiryDate] = useState("");
  const [productWarrantyMonths, setProductWarrantyMonths] = useState("");
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [editingProductId, setEditingProductId] = useState<number | null>(null);
  const [branches, setBranches] = useState<DemoBranch[]>([{ id: 1, name: "Cabang Utama" }, { id: 2, name: "Cabang Seulawah" }]);
  const [activeBranchId, setActiveBranchId] = useState(1);
  const shiftOpen = shiftOpenByBranch[activeBranchId] ?? false;
  function setShiftOpen(next: boolean) { setShiftOpenByBranch(current => ({ ...current, [activeBranchId]: next })); }
  const [transferTargetId, setTransferTargetId] = useState(2);
  const [newBranchName, setNewBranchName] = useState("");
  const [transferProductId, setTransferProductId] = useState(1);
  const [transferQty, setTransferQty] = useState("3");
  const [branchStocks, setBranchStocks] = useState<Record<number, Record<number, number>>>({
    1: Object.fromEntries(initialProducts.map(p => [p.id, p.stock])),
    2: Object.fromEntries(initialProducts.map(p => [p.id, Math.max(0, Math.floor(p.stock / 2))])),
  });
  const [isOnline, setIsOnline] = useState(true);
  const [offlineQueue, setOfflineQueue] = useState<DemoOfflineSale[]>([]);
  const [rentalUnits, setRentalUnits] = useState<DemoRentalUnit[]>([
    { id: 1, name: "Toyota Avanza", plate: "BL 1234 KZ", rate: 350000, status: "tersedia" },
    { id: 2, name: "Toyota Innova Zenix", plate: "BL 1888 PG", rate: 650000, status: "tersedia" },
    { id: 3, name: "Mitsubishi Pajero Sport", plate: "BL 9090 AK", rate: 900000, status: "perawatan" },
  ]);
  const [rentalBookings, setRentalBookings] = useState<DemoRentalBooking[]>([
    { id: "RNT-3001", customer: "Nadia", unitId: 1, start: "2026-12-28", end: "2026-12-30", total: 700000, status: "menunggu" },
  ]);
  const [newRentalName, setNewRentalName] = useState("");
  const [newRentalPlate, setNewRentalPlate] = useState("");
  const [newRentalRate, setNewRentalRate] = useState("350000");
  const [newBookingCustomer, setNewBookingCustomer] = useState("");
  const [newBookingUnitId, setNewBookingUnitId] = useState("2");
  const [newBookingStart, setNewBookingStart] = useState(dateAfter(1));
  const [newBookingEnd, setNewBookingEnd] = useState(dateAfter(2));

  const cart = staffCart;
  const setCart = setStaffCart;
  const method = staffMethod;
  const setMethod = setStaffMethod;
  const branchProducts = useMemo(() => products.map(p => ({ ...p, stock: branchStocks[activeBranchId]?.[p.id] ?? 0 })), [products, branchStocks, activeBranchId]);
  const cartRows = useMemo(() => branchProducts.filter(p => cart[p.id]).map(p => ({ ...p, qty: cart[p.id] })), [branchProducts, cart]);
  const subtotal = cartRows.reduce((sum, p) => sum + p.price * p.qty, 0);
  const selectedCustomer = initialDemoCustomers.find(c => c.id === selectedCustomerId);
  const memberDiscountPercent = selectedCustomer?.discountPercent ?? 0;
  const memberDiscountAmount = cartRows.reduce((sum, p) => sum + Math.round(p.price * p.qty * memberDiscountPercent / 100), 0);
  const afterMemberDiscount = Math.max(0, subtotal - memberDiscountAmount);
  const appliedPromotion = promotionEvents.find(p => p.active && p.code.toLowerCase() === promoInput.trim().toLowerCase());
  const promotionDiscount = appliedPromotion ? Math.min(afterMemberDiscount, Math.round(afterMemberDiscount * appliedPromotion.percent / 100)) : 0;
  const total = Math.max(0, afterMemberDiscount - promotionDiscount);
  const received = Number(cash) || 0;
  const change = Math.max(0, received - total);
  const todaySales = sales.reduce((sum, s) => sum + s.total, 0);
  const cashSales = sales.filter(s => (s.branchId ?? 1) === activeBranchId && (s.method === "Tunai" || s.method === "Tunai saat di toko")).reduce((sum, s) => sum + s.total, 0);
  const grossProfit = sales.reduce((sum, s) => sum + s.total - s.cost, 0);
  const lowStock = branchProducts.filter(p => p.stock <= (p.minStock ?? 10)).length;
  const expiryAlerts = branchProducts.filter(p => p.expiryDate && p.expiryDate <= dateAfter(30)).sort((a,b) => String(a.expiryDate).localeCompare(String(b.expiryDate)));
  const filtered = branchProducts.filter(p => (p.name + p.sku + p.category).toLowerCase().includes(query.toLowerCase()));
  const pendingRentalBookings = rentalBookings.filter(b => b.status === "menunggu").length;
  const expectedCash = openingCash + cashSales;

  function scopeForRole(value: Role): "store" | "rental" | "umkm" {
    if (value.includes("rental")) return "rental";
    if (value.includes("umkm")) return "umkm";
    return "store";
  }
  function switchRole(next: Role) {
    const scopeChanged = scopeForRole(role) !== scopeForRole(next);
    if (scopeChanged) resetDemo(scopeForRole(next));
    setRole(next);
    setNotice(scopeChanged ? "Workspace jenis usaha diganti. Data contoh dimulai dari dataset usaha tersebut." : "");
    setQuery("");
  }
  function addToCart(id: number) {
    const product = branchProducts.find(p => p.id === id);
    if (!product || (cart[id] || 0) >= product.stock) { setNotice("Stok cabang aktif tidak mencukupi."); return; }
    setCart(current => ({ ...current, [id]: (current[id] || 0) + 1 }));
    setNotice("");
  }
  function setQty(id: number, qty: number) {
    setCart(current => {
      const next = { ...current };
      const available = branchProducts.find(p => p.id === id)?.stock ?? 0;
      if (qty <= 0 || available <= 0) delete next[id];
      else next[id] = Math.min(qty, available);
      return next;
    });
  }
  function clearCart() { setCart({}); }
  function checkoutPOS() {
    if (!shiftOpen) return setNotice("Buka shift terlebih dahulu sebelum membuat transaksi.");
    if (!cartRows.length) return setNotice("Pilih produk terlebih dahulu.");
    const unavailable = cartRows.find(p => p.stock < p.qty);
    if (unavailable) return setNotice(`Stok ${unavailable.name} berubah dan tidak mencukupi. Perbarui keranjang.`);
    const serialRows = cartRows.filter(p => p.serialTracking);
    if (!isOnline && serialRows.length) return setNotice("Produk bernomor seri harus diproses online agar nomor unit tercatat dengan benar.");
    for (const product of serialRows) {
      const available = serials.filter(s => s.productId === product.id && s.branchId === activeBranchId && s.status === "tersedia").length;
      if (available < product.qty) return setNotice(`Nomor seri ${product.name} belum cukup. Tersedia ${available}, dibutuhkan ${product.qty}.`);
    }
    if (!isOnline && method !== "Tunai") return setNotice("Saat offline hanya pembayaran tunai yang dapat masuk antrean.");
    if (method === "Tunai" && (!Number.isSafeInteger(received) || received < total)) return setNotice("Uang diterima harus berupa angka rupiah bulat dan mencukupi.");
    if (!isOnline) {
      const queued: DemoOfflineSale = { id: `OFF-${Date.now().toString().slice(-6)}`, branchId: activeBranchId, items: cartRows.map(p => ({ productId: p.id, name: p.name, qty: p.qty, price: p.price, cost: p.cost })), total, time: clock(), status: "menunggu", customerName: selectedCustomer?.name ?? "Pelanggan umum", memberDiscountPercent };
      setOfflineQueue(current => [...current, queued]);
      clearCart(); setNotice(`Transaksi tunai ${queued.id} tersimpan di antrean perangkat. Stok server belum berubah.`);
      return;
    }
    const sale: Sale = { id: `KS-${1049 + sales.length - initialSales.length}`, time: clock(), items: cartRows.reduce((n, p) => n + p.qty, 0), total, cost: cartRows.reduce((n, p) => n + p.cost * p.qty, 0), method, cashier: "Ayu (Demo)", branchId: activeBranchId, customerName: selectedCustomer?.name ?? "Pelanggan umum", memberDiscountPercent };
    if (serialRows.length) {
      setSerials(current => {
        let next = [...current];
        for (const product of serialRows) {
          const selected = next.filter(s => s.productId === product.id && s.branchId === activeBranchId && s.status === "tersedia").slice(0, product.qty).map(s => s.id);
          next = next.map(s => selected.includes(s.id) ? { ...s, status: "terjual", saleId: sale.id, warrantyUntil: product.warrantyMonths ? dateAfter(product.warrantyMonths * 30) : undefined } : s);
        }
        return next;
      });
    }
    setSales(current => [sale, ...current]);
    setBranchStocks(current => ({ ...current, [activeBranchId]: { ...current[activeBranchId], ...Object.fromEntries(cartRows.map(p => [p.id, (current[activeBranchId]?.[p.id] ?? 0) - p.qty])) } }));
    clearCart(); setCash("50000"); setNotice(`Transaksi ${sale.id} berhasil. ${method === "Tunai" ? `Kembalian ${money(change)}.` : "Pembayaran simulasi tercatat."}`);
  }
  function registerDemoSerial() {
    const value = serialInput.trim();
    const product = products.find(p => p.id === serialProductId);
    if (!product?.serialTracking) return setNotice("Pilih produk yang menggunakan pelacakan nomor seri.");
    if (value.length < 3 || value.length > 80) return setNotice("Nomor seri harus berisi 3–80 karakter.");
    if (serials.some(s => s.id.toLowerCase() === value.toLowerCase())) return setNotice("Nomor seri sudah terdaftar.");
    const available = serials.filter(s => s.productId === product.id && s.branchId === activeBranchId && s.status === "tersedia").length;
    const stock = branchStocks[activeBranchId]?.[product.id] ?? 0;
    if (available >= stock) return setNotice("Jumlah nomor seri tersedia tidak boleh melebihi stok cabang.");
    setSerials(current => [...current, { id: value, productId: product.id, branchId: activeBranchId, status: "tersedia" }]);
    setSerialInput(""); setNotice(`Nomor seri ${value} berhasil didaftarkan pada ${branches.find(b => b.id === activeBranchId)?.name}.`);
  }
  function resolveDemoSerial(id: string, action: "return" | "warranty" | "lost" | "repair") {
    const serial = serials.find(s => s.id === id);
    if (!serial) return setNotice("Nomor seri tidak ditemukan.");
    if (action === "repair") {
      if (serial.status !== "garansi") return setNotice("Unit ini tidak sedang dalam proses garansi.");
      setSerials(current => current.map(s => s.id === id ? { ...s, status: "tersedia", saleId: undefined } : s));
      setBranchStocks(current => ({ ...current, [serial.branchId]: { ...current[serial.branchId], [serial.productId]: (current[serial.branchId]?.[serial.productId] ?? 0) + 1 } }));
      setNotice(`Perbaikan ${id} selesai; unit kembali tersedia dan stok dipulihkan.`);
      return;
    }
    if (serial.status !== "terjual") return setNotice("Nomor seri ini tidak sedang berstatus terjual.");
    if (action === "return") {
      setSerials(current => current.map(s => s.id === id ? { ...s, status: "tersedia", saleId: undefined, warrantyUntil: undefined } : s));
      setBranchStocks(current => ({ ...current, [serial.branchId]: { ...current[serial.branchId], [serial.productId]: (current[serial.branchId]?.[serial.productId] ?? 0) + 1 } }));
      setNotice(`Retur ${id} diterima sebagai barang layak jual; stok cabang dipulihkan.`);
    } else {
      setSerials(current => current.map(s => s.id === id ? { ...s, status: action === "warranty" ? "garansi" : "hilang" } : s));
      setNotice(`Status nomor seri ${id} diperbarui: ${action === "warranty" ? "klaim garansi" : "hilang"}.`);
    }
  }
  function createBranch() {
    const name = newBranchName.trim();
    if (!name || name.length > 60) return setNotice("Nama cabang wajib diisi (maksimal 60 karakter).");
    if (branches.length >= 5) return setNotice("Paket demo membatasi maksimal 5 cabang.");
    if (branches.some(b => b.name.toLowerCase() === name.toLowerCase())) return setNotice("Nama cabang sudah digunakan.");
    const id = Math.max(0, ...branches.map(b => b.id)) + 1;
    setBranches(current => [...current, { id, name }]);
    setBranchStocks(current => ({ ...current, [id]: Object.fromEntries(products.map(p => [p.id, 0])) }));
    setShiftOpenByBranch(current => ({ ...current, [id]: false }));
    setNewBranchName(""); setNotice(`Cabang ${name} berhasil ditambahkan pada simulasi.`);
  }
  function transferDemoStock() {
    const qty = Number(transferQty), from = activeBranchId, to = branches.find(b => b.id === transferTargetId && b.id !== from);
    if (!to) return setNotice("Tambahkan cabang tujuan terlebih dahulu.");
    if (!Number.isSafeInteger(qty) || qty <= 0) return setNotice("Jumlah transfer harus bilangan bulat lebih dari 0.");
    const available = branchStocks[from]?.[transferProductId] ?? 0;
    if (available < qty) return setNotice("Stok cabang sumber tidak mencukupi.");
    const transferProduct = products.find(p => p.id === transferProductId);
    if (transferProduct?.serialTracking) {
      const movable = serials.filter(s => s.productId === transferProductId && s.branchId === from && s.status === "tersedia").slice(0, qty);
      if (movable.length < qty) return setNotice("Nomor seri unit tidak cukup untuk transfer stok ini.");
      const ids = new Set(movable.map(s => s.id));
      setSerials(current => current.map(s => ids.has(s.id) ? { ...s, branchId: to.id } : s));
    }
    setBranchStocks(current => ({ ...current, [from]: { ...current[from], [transferProductId]: available - qty }, [to.id]: { ...current[to.id], [transferProductId]: (current[to.id]?.[transferProductId] ?? 0) + qty } }));
    setNotice(`Transfer ${qty} unit berhasil disimulasikan dari ${branches.find(b => b.id === from)?.name} ke ${to.name}.`);
  }
  function syncOfflineQueue() {
    if (!isOnline) return setNotice("Aktifkan koneksi demo sebelum sinkronisasi.");
    let synced = 0; const conflicts: DemoOfflineSale[] = []; const completed: Sale[] = [];
    const nextBranchStocks = Object.fromEntries(Object.entries(branchStocks).map(([id, stocks]) => [id, { ...stocks }])) as Record<number, Record<number, number>>;
    for (const queued of offlineQueue) {
      const queuedBranch = nextBranchStocks[queued.branchId];
      if (!queuedBranch || queued.items.some(item => (queuedBranch[item.productId] ?? 0) < item.qty)) { conflicts.push({ ...queued, status: "konflik" }); continue; }
      for (const item of queued.items) queuedBranch[item.productId] = (queuedBranch[item.productId] ?? 0) - item.qty;
      completed.push({ id: `KS-OFF-${queued.id.slice(-4)}`, time: queued.time, items: queued.items.reduce((n, i) => n + i.qty, 0), total: queued.total, cost: queued.items.reduce((n, i) => n + i.cost * i.qty, 0), method: "Tunai", cashier: "Ayu (Offline)", branchId: queued.branchId, customerName: queued.customerName, memberDiscountPercent: queued.memberDiscountPercent }); synced++;
    }
    setBranchStocks(nextBranchStocks); setSales(current => [...completed, ...current]); setOfflineQueue(conflicts);
    setNotice(`${synced} transaksi berhasil disinkronkan.${conflicts.length ? ` ${conflicts.length} transaksi menjadi konflik karena stok berubah dan perlu pemeriksaan pemilik.` : ""}`);
  }
  function addRentalUnit() {
    const name = newRentalName.trim();
    const plate = newRentalPlate.trim().toUpperCase();
    const rate = Number(newRentalRate);
    if (!name || !plate || !Number.isSafeInteger(rate) || rate <= 0) {
      setNotice("Nama armada, nomor polisi, dan tarif harian harus valid.");
      return;
    }
    if (rentalUnits.some(unit => unit.plate.toUpperCase() === plate)) {
      setNotice("Nomor polisi sudah terdaftar pada demo.");
      return;
    }
    const id = Math.max(0, ...rentalUnits.map(unit => unit.id)) + 1;
    setRentalUnits(current => [...current, { id, name, plate, rate, status: "tersedia" }]);
    setNewRentalName(""); setNewRentalPlate("");
    setNotice(`Armada ${name} berhasil ditambahkan ke simulasi.`);
  }
  function createRentalBooking() {
    const customer = newBookingCustomer.trim();
    const unitId = Number(newBookingUnitId);
    const unit = rentalUnits.find(item => item.id === unitId);
    const start = new Date(`${newBookingStart}T00:00:00`).getTime();
    const end = new Date(`${newBookingEnd}T00:00:00`).getTime();
    const days = Math.ceil((end - start) / 86400000);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    if (!customer || !unit || !Number.isFinite(start) || !Number.isFinite(end) || start < today.getTime() || days < 1) {
      setNotice("Pelanggan, armada, dan rentang tanggal booking harus valid.");
      return;
    }
    const overlaps = rentalBookings.some(booking =>
      booking.unitId === unitId
      && !["selesai", "dibatalkan"].includes(booking.status)
      && newBookingStart <= booking.end
      && newBookingEnd >= booking.start
    );
    if (unit.status !== "tersedia" || overlaps) {
      setNotice("Armada tidak tersedia pada rentang tanggal tersebut.");
      return;
    }
    const id = `RNT-${String(Date.now()).slice(-6)}`;
    setRentalBookings(current => [...current, { id, customer, unitId, start: newBookingStart, end: newBookingEnd, total: days * unit.rate, status: "menunggu" }]);
    setNewBookingCustomer("");
    setNotice(`Booking ${id} berhasil dibuat dan menunggu persetujuan.`);
  }
  function updateRentalStatus(id: string, status: DemoRentalBooking["status"]) {
    const booking = rentalBookings.find(b => b.id === id);
    if (!booking || ["selesai", "dibatalkan"].includes(booking.status)) return setNotice("Status booking ini sudah final.");
    if (status === "berjalan" && booking.status !== "dikonfirmasi") return setNotice("Booking harus dikonfirmasi sebelum sewa dimulai.");
    setRentalBookings(current => current.map(b => b.id === id ? { ...b, status } : b));
    if (status === "berjalan") setRentalUnits(current => current.map(u => u.id === booking.unitId ? { ...u, status: "disewa" } : u));
    if (status === "selesai" || status === "dibatalkan") setRentalUnits(current => current.map(u => u.id === booking.unitId ? { ...u, status: "tersedia" } : u));
    setNotice(`Status booking ${id} diperbarui: ${status}.`);
  }
  function updateStock(product: Product) {
    const raw = stockDraft[product.id] ?? String(product.stock);
    const next = Number(raw);
    if (raw.trim() === "" || !Number.isSafeInteger(next) || next < 0) {
      setNotice("Masukkan stok berupa bilangan bulat yang valid, 0 atau lebih.");
      return;
    }
    if (product.serialTracking && serials.filter(s => s.productId === product.id && s.branchId === activeBranchId && s.status === "tersedia").length > next) {
      setNotice("Stok tidak boleh lebih kecil daripada jumlah unit bernomor seri yang tersedia.");
      return;
    }
    setBranchStocks(current => ({ ...current, [activeBranchId]: { ...current[activeBranchId], [product.id]: next } }));
    setStockDraft(current => {
      const updated = { ...current };
      delete updated[product.id];
      return updated;
    });
    setNotice(`Stok ${product.name} diperbarui menjadi ${next}.`);
  }
  function saveProduct() {
    const name = productName.trim();
    const sku = productSku.trim();
    const price = Number(productPrice);
    const cost = Number(productCost || 0);
    const stock = Number(productStock);
    const minStock = Number(productMinStock);
    const warrantyMonths = productWarrantyMonths.trim() === "" ? null : Number(productWarrantyMonths);
    if (!name || name.length > 120 || !sku || sku.length > 64 || !Number.isSafeInteger(price) || price < 0 || !Number.isSafeInteger(cost) || cost < 0 || !Number.isSafeInteger(stock) || stock < 0 || !Number.isSafeInteger(minStock) || minStock < 0 || (warrantyMonths !== null && (!Number.isSafeInteger(warrantyMonths) || warrantyMonths < 0 || warrantyMonths > 120)) || (productExpiryDate && !/^\d{4}-\d{2}-\d{2}$/.test(productExpiryDate))) {
      setNotice("Lengkapi nama, SKU, harga, modal, dan stok dengan nilai yang valid.");
      return;
    }
    if (products.some(p => p.sku.toLowerCase() === sku.toLowerCase() && p.id !== editingProductId)) {
      setNotice("SKU sudah digunakan produk lain.");
      return;
    }
    if (editingProductId !== null) {
      if (!productSerialTracking && serials.some(s => s.productId === editingProductId)) {
        setNotice("Pelacakan nomor seri tidak dapat dimatikan selama riwayat unit masih tercatat.");
        return;
      }
      setProducts(current => current.map(p => p.id === editingProductId ? { ...p, name, sku, category: productCategory, price, cost, variantLabel: productVariantLabel.trim() || undefined, minStock, expiryDate: productExpiryDate || undefined, warrantyMonths: warrantyMonths ?? undefined, serialTracking: productSerialTracking } : p));
      setBranchStocks(current => ({ ...current, [activeBranchId]: { ...current[activeBranchId], [editingProductId]: stock } }));
      setNotice("Produk berhasil diperbarui.");
    } else {
      const id = Math.max(0, ...products.map(p => p.id)) + 1;
      setProducts(current => [...current, { id, name, sku, category: productCategory, price, cost, stock: 0, variantLabel: productVariantLabel.trim() || undefined, minStock, expiryDate: productExpiryDate || undefined, warrantyMonths: warrantyMonths ?? undefined, serialTracking: productSerialTracking }]);
      setBranchStocks(current => Object.fromEntries(Object.entries(current).map(([branchId, stocks]) => [branchId, { ...stocks, [id]: Number(branchId) === activeBranchId ? stock : 0 }])));
      setNotice("Produk baru berhasil ditambahkan ke katalog demo.");
    }
    setEditingProductId(null); setProductName(""); setProductSku(""); setProductCategory(scopeForRole(role) === "umkm" ? "Kopi" : "Minuman"); setProductPrice(""); setProductCost(""); setProductStock("0"); setProductVariantLabel(""); setProductMinStock("5"); setProductExpiryDate(""); setProductWarrantyMonths(""); setProductSerialTracking(false);
  }
  function editProduct(product: Product) {
    setEditingProductId(product.id); setProductName(product.name); setProductSku(product.sku);
    setProductCategory(product.category); setProductPrice(String(product.price)); setProductCost(String(product.cost)); setProductStock(String(product.stock)); setProductVariantLabel(product.variantLabel ?? ""); setProductMinStock(String(product.minStock ?? 5)); setProductExpiryDate(product.expiryDate ?? ""); setProductWarrantyMonths(product.warrantyMonths == null ? "" : String(product.warrantyMonths)); setProductSerialTracking(!!product.serialTracking);
    setNotice("Mode edit produk: ubah data lalu simpan.");
  }
  function removeProduct(product: Product) {
    if (serials.some(s => s.productId === product.id)) return setNotice("Produk dengan riwayat nomor seri tidak dapat dihapus dari demo.");
    setProducts(current => current.filter(p => p.id !== product.id));
    setBranchStocks(current => Object.fromEntries(Object.entries(current).map(([branchId, stocks]) => { const next = { ...stocks }; delete next[product.id]; return [branchId, next]; })));
    setStaffCart(current => { const next = { ...current }; delete next[product.id]; return next; });
    if (editingProductId === product.id) setEditingProductId(null);
    setNotice("Produk dihapus dari katalog demo.");
  }
  function createPromotion() {
    const name = promotionName.trim();
    const code = promotionCode.trim().toUpperCase();
    const percent = Number(promotionPercent);
    if (!name || name.length > 80 || !/^[A-Z0-9-]{3,20}$/.test(code) || !Number.isInteger(percent) || percent < 1 || percent > 100) {
      setNotice("Nama event wajib diisi, kode 3–20 karakter (huruf/angka/tanda -), diskon 1–100%.");
      return;
    }
    if (promotionEvents.some(p => p.code === code)) { setNotice("Kode promo sudah digunakan."); return; }
    setPromotionEvents(current => [...current, { id: Math.max(0, ...current.map(p => p.id)) + 1, name, code, percent, active: true }]);
    setPromotionName(""); setPromotionCode(""); setPromotionPercent("10");
    setNotice("Event diskon dibuat dan langsung aktif pada checkout demo.");
  }
  function resetDemo(scope: "store" | "rental" | "umkm" = (role.includes("rental") ? "rental" : role === "owner-umkm" ? "umkm" : "store")) {
    const scopedProducts = scope === "umkm" ? initialUmkmProducts : initialProducts;
    setProducts(scopedProducts); setSerials(scope === "umkm" ? [] : initialDemoSerials); setSerialInput(""); setSerialProductId(scopedProducts[0]?.id ?? 1); setProductSerialTracking(false); setSales(scope === "umkm" ? initialUmkmSales : initialSales);
    setBranches([{ id: 1, name: "Cabang Utama" }, { id: 2, name: "Cabang Seulawah" }]); setActiveBranchId(1); setTransferTargetId(2); setTransferProductId(scopedProducts[0]?.id ?? 1); setNewBranchName("");
    setBranchStocks({ 1: Object.fromEntries(scopedProducts.map(p => [p.id, p.stock])), 2: Object.fromEntries(scopedProducts.map(p => [p.id, Math.max(0, Math.floor(p.stock / 2))])) });
    setIsOnline(true); setOfflineQueue([]);
    setRentalUnits([{ id: 1, name: "Toyota Avanza", plate: "BL 1234 KZ", rate: 350000, status: "tersedia" }, { id: 2, name: "Toyota Innova Zenix", plate: "BL 1888 PG", rate: 650000, status: "tersedia" }, { id: 3, name: "Mitsubishi Pajero Sport", plate: "BL 9090 AK", rate: 900000, status: "perawatan" }]);
    setRentalBookings([{ id: "RNT-3001", customer: "Nadia", unitId: 1, start: "2026-12-28", end: "2026-12-30", total: 700000, status: "menunggu" }]);
    setStaffCart({}); setCash("50000"); setStaffMethod("Tunai"); setSelectedCustomerId(""); setShiftOpenByBranch({ 1: true, 2: true }); setClosingCash("524500"); setStockDraft({}); setPromotionEvents([]); setPromoInput(""); setEditingProductId(null); setProductName(""); setProductSku(""); setProductCategory(scopeForRole(role) === "umkm" ? "Kopi" : "Minuman"); setProductPrice(""); setProductCost(""); setProductStock("0"); setProductVariantLabel(""); setProductMinStock("5"); setProductExpiryDate(""); setProductWarrantyMonths(""); setPromotionName(""); setPromotionCode(""); setPromotionPercent("10"); setNotice("Seluruh data demo kembali ke kondisi awal."); setRole(scope === "rental" ? "owner-rental" : scope === "umkm" ? "owner-umkm" : "owner-store"); setNewRentalName(""); setNewRentalPlate(""); setNewRentalRate("350000"); setNewBookingCustomer(""); setNewBookingUnitId("2"); setNewBookingStart(dateAfter(1)); setNewBookingEnd(dateAfter(2));
  }

  const roles: { id: Role; label: string; sub: string; group: string }[] = [
    { id: "owner-store", label: "Pemilik Toko", sub: "Produk, stok, POS, laporan, cabang", group: "Pemilik" },
    { id: "owner-rental", label: "Pemilik Rental", sub: "Armada, booking, penyewaan, status unit", group: "Pemilik" },
    { id: "owner-umkm", label: "Pemilik UMKM Lain", sub: "Operasional usaha dan penjualan", group: "Pemilik" },
    { id: "staff-store", label: "Staf Toko / Kasir", sub: "Shift, transaksi, pembayaran, stok", group: "Staf" },
    { id: "staff-rental", label: "Staf Rental", sub: "Booking, serah-terima, dan pengembalian unit", group: "Staf" },
    { id: "customer-store", label: "Pelanggan Toko", sub: "Identitas pelanggan dan batas akses", group: "Pelanggan" },
    { id: "customer-rental", label: "Pelanggan Rental", sub: "Informasi booking dan status penyewaan", group: "Pelanggan" },
  ];

  return (
    <main className="kasira-demo min-h-screen bg-[#f4f7f4] text-slate-800">
      <header className="border-b border-emerald-900/10 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3"><Link href="/" className="text-xl font-extrabold tracking-tight text-emerald-900">Kasira</Link><span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">MODE DEMO</span></div>
          <div className="flex flex-wrap items-center gap-2 text-sm"><span className="hidden text-slate-500 sm:inline">{role.includes("rental") ? "Rental Demo Aceh" : role === "owner-umkm" ? "UMKM Demo" : "Toko Contoh Sejahtera"} · Cabang Utama</span><button onClick={() => resetDemo(scopeForRole(role))} className="rounded-lg border border-slate-200 px-3 py-2 font-semibold hover:bg-slate-50">Reset simulasi</button><Link href="/daftar" className="rounded-lg bg-emerald-900 px-4 py-2 font-semibold text-white hover:bg-emerald-800">Buat akun</Link></div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <div className="mb-6 rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm font-semibold text-emerald-800">Pusat demo Kasira</p><h1 className="mt-1 text-2xl font-extrabold tracking-tight">Pilih jenis usaha dan peran</h1><p className="mt-1 text-sm text-slate-500">Setiap demo memiliki workspace sendiri: toko, rental, atau UMKM lainnya.</p></div><span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">Data simulasi · bukan transaksi nyata</span></div>
          {(["Pemilik", "Staf", "Pelanggan"] as const).map(group => <section key={group} className="mt-4"><h2 className="mb-2 text-xs font-extrabold uppercase tracking-[.14em] text-slate-500">{group}</h2><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{roles.filter(r => r.group === group).map(r => <button key={r.id} onClick={() => switchRole(r.id)} aria-pressed={role === r.id} className={`min-h-28 rounded-xl border p-4 text-left transition ${role === r.id ? "border-emerald-800 bg-emerald-50 ring-2 ring-emerald-800/10" : "border-slate-200 hover:border-emerald-500 hover:bg-slate-50"}`}><span className="block font-bold text-slate-900">{r.label}</span><span className="mt-1 block text-xs leading-5 text-slate-500">{r.sub}</span><span className={`mt-3 inline-block rounded-lg px-3 py-1.5 text-xs font-bold ${role === r.id ? "bg-emerald-900 text-white" : "bg-slate-100 text-slate-600"}`}>{role === r.id ? "Sedang aktif" : "Buka demo"}</span></button>)}</div></section>)}
        </div>

        {notice && <div role="status" className="mb-4 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">{notice}</div>}

        {(role === "owner-store" || role === "owner-umkm") && <div className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm font-semibold text-emerald-800">Panel {role === "owner-umkm" ? "pemilik UMKM" : "pemilik toko"}</p><h2 className="text-2xl font-extrabold">Ringkasan operasional</h2><p className="text-sm text-slate-500">Pantau penjualan, persediaan, tim, dan aktivitas usaha.</p></div></div>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[["Omzet tercatat", money(todaySales), `${sales.length} transaksi`], ["Estimasi laba kotor", money(grossProfit), "Harga modal tersimpan per transaksi"], ["Kas tunai seharusnya", money(expectedCash), `Modal awal ${money(openingCash)}`], ["Produk stok menipis", String(lowStock), "Perlu perhatian"]].map(([a,b,c]) => <div key={a} className="rounded-2xl border bg-white p-4 shadow-sm"><p className="text-sm text-slate-500">{a}</p><p className="mt-2 text-2xl font-extrabold">{b}</p><p className="mt-1 text-xs text-slate-500">{c}</p></div>)}</section>
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="rounded-2xl border bg-white p-5 shadow-sm"><h3 className="text-lg font-bold">Aktivitas transaksi</h3><div className="mt-4 space-y-3">{sales.slice(0,5).map(s => <div key={s.id} className="flex items-center justify-between gap-3 border-b pb-3 text-sm"><div><p className="font-semibold">{s.id} · {s.cashier}</p><p className="text-xs text-slate-500">{s.time} · {s.method} · {s.items} item</p></div><strong>{money(s.total)}</strong></div>)}</div></section>
            <section className="rounded-2xl border bg-white p-5 shadow-sm"><h3 className="text-lg font-bold">Perlu perhatian stok</h3><p className="mt-1 text-xs text-slate-500">Produk dengan stok sama dengan atau di bawah batas minimum masing-masing.</p><div className="mt-4 space-y-3">{branchProducts.filter(p => p.stock <= (p.minStock ?? 10)).map(p => <div key={p.id} className="flex items-center justify-between gap-3 border-b pb-3 text-sm"><div><p className="font-semibold">{p.name}</p><p className="text-xs text-slate-500">{p.sku}</p></div><strong className="text-amber-700">{p.stock} unit</strong></div>)}</div></section>
          </div>
          <section className="rounded-2xl border bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-bold">Event & diskon</h3><p className="mt-1 text-sm text-slate-500">Buat kode promo untuk dicoba pada checkout kasir.</p></div><span className="rounded-full bg-lime-100 px-3 py-1 text-xs font-bold text-emerald-950">{promotionEvents.filter(p => p.active).length} aktif</span></div>
            <form onSubmit={e => { e.preventDefault(); createPromotion(); }} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="text-xs font-semibold">Nama event<input value={promotionName} onChange={e => setPromotionName(e.target.value)} maxLength={80} placeholder="Promo Akhir Tahun" className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"/></label>
              <label className="text-xs font-semibold">Kode promo<input value={promotionCode} onChange={e => setPromotionCode(e.target.value.toUpperCase())} maxLength={20} placeholder="HEMAT10" className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal uppercase"/></label>
              <label className="text-xs font-semibold">Diskon (%)<input value={promotionPercent} onChange={e => setPromotionPercent(e.target.value)} type="number" min="1" max="100" step="1" className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"/></label>
              <button className="self-end rounded-lg bg-emerald-950 px-4 py-2.5 text-sm font-bold text-lime-200">Buat event</button>
            </form>
            <div className="mt-4 space-y-2">{promotionEvents.map(p => <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 text-sm"><div><p className="font-semibold">{p.name}</p><p className="text-xs text-slate-500">Kode {p.code} · Diskon {p.percent}%</p></div><div className="flex items-center gap-2"><button onClick={() => setPromotionEvents(current => current.map(x => x.id === p.id ? { ...x, active: !x.active } : x))} className="rounded-lg border px-3 py-2 text-xs font-semibold">{p.active ? "Nonaktifkan" : "Aktifkan"}</button><button onClick={() => { setPromotionEvents(current => current.filter(x => x.id !== p.id)); if (promoInput.toLowerCase() === p.code.toLowerCase()) setPromoInput(""); setNotice("Event diskon dihapus."); }} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">Hapus</button></div></div>)}{!promotionEvents.length && <p className="text-sm text-slate-400">Belum ada event diskon.</p>}</div>
          </section>
          <section className="rounded-2xl border bg-white p-5 shadow-sm">
            <h3 className="text-lg font-bold">Tambah / edit produk</h3><p className="mt-1 text-sm text-slate-500">Perubahan langsung tercermin di daftar produk dan POS demo.</p>
            <form onSubmit={e => { e.preventDefault(); saveProduct(); }} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <label className="text-xs font-semibold lg:col-span-2">Nama produk<input required value={productName} onChange={e => setProductName(e.target.value)} maxLength={120} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"/></label>
              <label className="text-xs font-semibold">SKU<input required value={productSku} onChange={e => setProductSku(e.target.value)} maxLength={64} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"/></label>
              <label className="text-xs font-semibold">Kategori<select value={productCategory} onChange={e => setProductCategory(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"><option>Minuman</option><option>Kopi</option><option>Makanan</option><option>Camilan</option><option>Kue</option><option>Kerajinan</option><option>Sembako</option><option>Kebutuhan</option><option>Lainnya</option></select></label>
              <label className="text-xs font-semibold">Harga jual<input required type="number" min="0" step="1" value={productPrice} onChange={e => setProductPrice(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"/></label>
              <label className="text-xs font-semibold">Modal<input type="number" min="0" step="1" value={productCost} onChange={e => setProductCost(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"/></label>
              <label className="text-xs font-semibold">Stok awal<input required type="number" min="0" step="1" value={productStock} onChange={e => setProductStock(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"/></label>
              <label className="text-xs font-semibold">Varian / atribut<input value={productVariantLabel} onChange={e => setProductVariantLabel(e.target.value)} maxLength={120} placeholder="Ukuran / warna / model" className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"/></label>
              
              <label className="text-xs font-semibold">Stok minimum<input type="number" min="0" value={productMinStock} onChange={e => setProductMinStock(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"/></label>
              <label className="text-xs font-semibold">Kedaluwarsa<input type="date" value={productExpiryDate} onChange={e => setProductExpiryDate(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"/></label>
              <label className="text-xs font-semibold">Garansi (bulan)<input type="number" min="0" max="120" value={productWarrantyMonths} onChange={e => setProductWarrantyMonths(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"/></label>
              <label className="flex items-center gap-2 text-xs font-semibold"><input type="checkbox" checked={productSerialTracking} onChange={e => setProductSerialTracking(e.target.checked)} /> Lacak nomor seri per unit</label>
              <div className="flex items-end gap-2 lg:col-span-6"><button className="rounded-lg bg-emerald-950 px-4 py-2.5 text-sm font-bold text-lime-200">{editingProductId === null ? "Tambah produk" : "Simpan perubahan"}</button>{editingProductId !== null && <button type="button" onClick={() => { setEditingProductId(null); setProductName(""); setProductSku(""); setProductPrice(""); setProductCost(""); setProductStock("0"); setProductVariantLabel(""); setProductMinStock("5"); setProductExpiryDate(""); setProductWarrantyMonths(""); setProductSerialTracking(false); }} className="rounded-lg border px-4 py-2.5 text-sm font-semibold">Batal edit</button>}</div>
            </form>
          </section>
          <section className="rounded-2xl border bg-white p-5 shadow-sm">
            <h3 className="font-bold">Nomor seri, penjualan, dan garansi</h3>
            <p className="mt-1 text-xs text-slate-500">Daftarkan nomor seri per unit. Penjualan produk terlacak wajib mengambil nomor seri tersedia; retur layak jual mengembalikan unit ke stok.</p>
            <form onSubmit={e => { e.preventDefault(); registerDemoSerial(); }} className="mt-4 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <select aria-label="Produk bernomor seri" value={serialProductId} onChange={e => setSerialProductId(Number(e.target.value))} className="rounded-lg border px-3 py-2 text-sm">{products.filter(p => p.serialTracking).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
              <input aria-label="Nomor seri baru" value={serialInput} onChange={e => setSerialInput(e.target.value)} placeholder="Masukkan nomor seri" maxLength={80} className="rounded-lg border px-3 py-2 text-sm" />
              <button className="rounded-lg bg-emerald-900 px-4 py-2 text-sm font-bold text-white">Daftarkan nomor seri</button>
            </form>
            <div className="mt-4 space-y-2">{serials.filter(s => s.branchId === activeBranchId).map(s => <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"><div><strong>{s.id}</strong><p className="text-xs text-slate-500">{products.find(p => p.id === s.productId)?.name ?? "Produk"} · {s.status}{s.saleId ? ` · ${s.saleId}` : ""}{s.warrantyUntil ? ` · Garansi sampai ${s.warrantyUntil}` : ""}</p></div>{s.status === "terjual" && <div className="flex gap-2"><button onClick={() => resolveDemoSerial(s.id,"return")} className="rounded-lg border px-3 py-1.5 text-xs font-semibold">Retur layak jual</button><button onClick={() => resolveDemoSerial(s.id,"warranty")} className="rounded-lg border px-3 py-1.5 text-xs font-semibold">Klaim garansi</button><button onClick={() => resolveDemoSerial(s.id,"lost")} className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700">Tandai hilang</button></div>}{s.status === "garansi" && <button onClick={() => resolveDemoSerial(s.id,"repair")} className="rounded-lg border px-3 py-1.5 text-xs font-semibold">Selesai perbaikan</button>}</div>)}{!serials.some(s => s.branchId === activeBranchId) && <p className="text-sm text-slate-400">Belum ada nomor seri pada cabang ini.</p>}</div>
          </section>
          <section className="rounded-2xl border border-amber-200 bg-amber-50/50 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-bold text-amber-950">Peringatan kedaluwarsa</h3><p className="mt-1 text-xs text-amber-900/70">Produk aktif dengan tanggal kedaluwarsa dalam 30 hari atau sudah terlewat.</p></div><span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-amber-900">{expiryAlerts.length} produk</span></div>
            {expiryAlerts.length ? <div className="mt-3 grid gap-2 sm:grid-cols-2">{expiryAlerts.map(p => <div key={p.id} className="rounded-xl border border-amber-200 bg-white p-3 text-sm"><div className="flex justify-between gap-2"><strong>{p.name}</strong><span className="text-xs font-semibold text-amber-800">{p.expiryDate! < dateAfter(0) ? "Terlewat" : "Segera"}</span></div><p className="mt-1 text-xs text-slate-500">{p.sku} · Stok {p.stock} · {p.expiryDate}</p></div>)}</div> : <p className="mt-3 text-sm text-amber-900/70">Tidak ada produk yang mendekati kedaluwarsa.</p>}
          </section>
          <section className="overflow-hidden rounded-2xl border bg-white shadow-sm"><div className="border-b p-4"><h3 className="font-bold">Kelola persediaan</h3><p className="text-xs text-slate-500">Ubah stok contoh; hasilnya langsung terlihat pada stok POS dan ringkasan pemilik.</p></div><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Produk</th><th className="p-3">Harga jual</th><th className="p-3">Stok saat ini</th><th className="p-3">Stok baru</th><th className="p-3">Aksi</th></tr></thead><tbody>{branchProducts.map(p => <tr key={p.id} className="border-t"><td className="p-3 font-semibold">{p.name}{p.variantLabel && <span className="block text-xs font-normal text-slate-500">{p.variantLabel}</span>}<span className="block text-xs font-normal text-slate-400">{p.sku}</span></td><td className="p-3">{money(p.price)}</td><td className="p-3 font-bold">{p.stock}<span className="block text-xs font-normal text-slate-400">Min. {p.minStock ?? 5}</span></td><td className="p-3"><input aria-label={`Stok baru ${p.name}`} type="number" min="0" value={stockDraft[p.id] ?? String(p.stock)} onChange={e => setStockDraft(v => ({ ...v, [p.id]: e.target.value }))} className="w-24 rounded-lg border px-2 py-1.5" /></td><td className="p-3"><div className="flex flex-wrap gap-1"><button onClick={() => updateStock(p)} className="rounded-lg bg-emerald-900 px-3 py-1.5 text-xs font-bold text-white">Stok</button><button onClick={() => editProduct(p)} className="rounded-lg border px-3 py-1.5 text-xs font-bold">Edit</button><button onClick={() => removeProduct(p)} className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-bold text-red-700">Hapus</button></div></td></tr>)}</tbody></table></div></section>


          <section className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border bg-white p-5 shadow-sm"><div className="flex items-center justify-between gap-3"><div><h3 className="text-lg font-bold">Manajemen multi-cabang</h3><p className="text-xs text-slate-500">Maksimal lima cabang pada simulasi.</p></div><span className="text-xs font-bold text-emerald-800">{branches.length}/5 cabang</span></div>
              <form onSubmit={e => { e.preventDefault(); createBranch(); }} className="mt-4 flex gap-2"><input value={newBranchName} onChange={e => setNewBranchName(e.target.value)} placeholder="Nama cabang baru" className="min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm"/><button className="rounded-lg bg-emerald-900 px-4 py-2 text-xs font-bold text-white">Tambah</button></form>
              <div className="mt-4 space-y-2">{branches.map(b => <div key={b.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm"><span>{b.name}</span><strong>{Object.values(branchStocks[b.id] || {}).reduce((n,v) => n + v, 0)} unit stok</strong></div>)}</div>
              <div className="mt-4 grid gap-2 sm:grid-cols-3"><select value={activeBranchId} onChange={e => { const id = Number(e.target.value); setActiveBranchId(id); if (id === transferTargetId) setTransferTargetId(branches.find(b => b.id !== id)?.id ?? id); }} className="rounded-lg border px-3 py-2 text-sm">{branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select><select value={transferProductId} onChange={e => setTransferProductId(Number(e.target.value))} className="rounded-lg border px-3 py-2 text-sm">{products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select><input type="number" min="1" value={transferQty} onChange={e => setTransferQty(e.target.value)} className="rounded-lg border px-3 py-2 text-sm"/><select value={transferTargetId} onChange={e => setTransferTargetId(Number(e.target.value))} className="rounded-lg border px-3 py-2 text-sm">{branches.filter(b => b.id !== activeBranchId).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
              <button onClick={transferDemoStock} className="mt-2 w-full rounded-lg border border-emerald-800 px-4 py-2 text-sm font-bold text-emerald-900">Transfer stok ke cabang lain</button><p className="mt-2 text-xs text-slate-500">Sumber: {branches.find(b => b.id === activeBranchId)?.name}; tujuan: {branches.find(b => b.id === transferTargetId)?.name ?? "pilih cabang lain"}.</p>
            </div>

          </section>
                </div>}
        {role === "staff-store" && <div className="space-y-5">
          <div><p className="text-sm font-semibold text-emerald-800">Workspace staf</p><h2 className="text-2xl font-extrabold">Kasir & shift</h2><p className="text-sm text-slate-500">Cabang aktif: {branches.find(b => b.id === activeBranchId)?.name} · Layani transaksi langsung dengan kontrol shift dan antrean offline.</p><label className="mt-2 inline-flex items-center gap-2 text-xs font-semibold text-slate-600">Pindah cabang <select value={activeBranchId} onChange={e => { setActiveBranchId(Number(e.target.value)); setStaffCart({}); }} className="rounded-lg border px-2 py-1.5">{branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label></div>
          <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border bg-white p-4"><div><p className="text-sm font-bold">Shift Ayu · Kasir 01</p><p className="text-xs text-slate-500">Modal awal {money(openingCash)} · {shiftOpen ? "Shift sedang berjalan" : "Shift ditutup"}</p><p className="mt-1 text-xs text-slate-500">Kas seharusnya: {money(expectedCash)}</p></div><div className="flex flex-wrap items-end gap-2"><label className="text-xs font-semibold">Uang fisik saat tutup<input type="number" min="0" value={closingCash} onChange={e => setClosingCash(e.target.value)} disabled={!shiftOpen} className="mt-1 block w-36 rounded-lg border px-3 py-2 text-sm" /></label><button onClick={() => { if (shiftOpen) { if (offlineQueue.some(q => q.branchId === activeBranchId)) { setNotice("Selesaikan antrean transaksi offline cabang ini sebelum menutup shift."); return; } const counted = Number(closingCash); if (closingCash.trim() === "" || !Number.isSafeInteger(counted) || counted < 0) { setNotice("Masukkan jumlah uang fisik berupa angka rupiah bulat 0 atau lebih."); return; } const diff = counted - expectedCash; setShiftOpen(false); setNotice("Shift ditutup. Selisih kas: " + money(diff) + " (" + (diff > 0 ? "lebih" : diff < 0 ? "kurang" : "sesuai") + ")."); } else { setShiftOpen(true); setNotice("Shift demo dibuka kembali."); } }} className="rounded-lg border border-emerald-800 px-4 py-2 text-sm font-bold text-emerald-900">{shiftOpen ? "Tutup & hitung kas" : "Buka shift demo"}</button></div></div>
          <section className="grid gap-5 lg:grid-cols-[1fr_370px]"><div className="rounded-2xl border bg-white p-4 shadow-sm"><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h3 className="font-bold">Pilih produk untuk transaksi</h3><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Cari produk / SKU..." className="w-full rounded-lg border px-3 py-2 text-sm sm:w-60" /></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{filtered.map(p => <button key={p.id} onClick={() => addToCart(p.id)} disabled={!shiftOpen || p.stock === 0} className="rounded-xl border p-3 text-left hover:border-emerald-600 hover:bg-emerald-50 disabled:opacity-40"><span className="text-[11px] text-slate-400">{p.category} · {p.sku}</span><strong className="mt-2 block">{p.name}</strong><span className="mt-2 block text-sm font-bold text-emerald-900">{money(p.price)}</span><span className="text-xs text-slate-500">Stok {p.stock}</span></button>)}</div></div>
            <aside className="h-fit rounded-2xl border bg-white p-4 shadow-sm"><h3 className="font-bold">Keranjang kasir</h3><label className="mt-3 block text-xs font-semibold">Pelanggan / member<select value={selectedCustomerId} onChange={e => setSelectedCustomerId(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"><option value="">Tanpa pelanggan</option>{initialDemoCustomers.map(c => <option key={c.id} value={c.id}>{c.name} · {c.memberCode} · diskon {c.discountPercent}%</option>)}</select></label><div className="mt-3 space-y-3">{cartRows.map(p => <div key={p.id} className="border-b pb-3 text-sm"><div className="flex justify-between gap-2"><strong>{p.name}</strong><span>{money(p.price*p.qty)}</span></div><div className="mt-2 flex items-center gap-2"><button onClick={() => setQty(p.id,p.qty-1)} className="rounded border px-2">−</button>{p.qty}<button onClick={() => setQty(p.id,p.qty+1)} className="rounded border px-2">+</button></div></div>)}</div>{!cartRows.length && <p className="py-6 text-center text-sm text-slate-400">Keranjang kosong.</p>}<div className="mt-3 border-t pt-3"><label className="mt-3 block text-xs font-semibold">Kode event / diskon</label><input value={promoInput} onChange={e => setPromoInput(e.target.value.toUpperCase())} placeholder="Masukkan kode promo" className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"/>{promoInput && !appliedPromotion && <p className="mt-1 text-xs text-amber-700">Kode tidak aktif atau tidak ditemukan.</p>}{appliedPromotion && <p className="mt-1 text-xs text-emerald-700">{appliedPromotion.name} · Hemat {money(promotionDiscount)}</p>}<div className="mt-2 flex justify-between text-xs text-slate-500"><span>Subtotal</span><span>{money(subtotal)}</span></div>{selectedCustomer && <div className="flex justify-between text-xs text-emerald-700"><span>Diskon member ({memberDiscountPercent}%)</span><span>−{money(memberDiscountAmount)}</span></div>}{promotionDiscount > 0 && <div className="flex justify-between text-xs text-emerald-700"><span>Diskon event</span><span>−{money(promotionDiscount)}</span></div>}<div className="mt-2 flex justify-between font-bold"><span>Total</span><span>{money(total)}</span></div><label className="mt-3 block text-xs font-semibold">Pembayaran</label><select value={method} onChange={e => setMethod(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"><option>Tunai</option><option>Transfer</option><option>QRIS</option></select>{method === "Tunai" && <><label className="mt-3 block text-xs font-semibold">Uang diterima</label><input aria-label="Uang diterima" type="number" min="0" value={cash} onChange={e => setCash(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" /><p className="mt-2 flex justify-between text-sm"><span>Kembalian</span><strong>{money(change)}</strong></p></>}<button onClick={checkoutPOS} disabled={!shiftOpen || !cartRows.length} className="mt-4 w-full rounded-lg bg-emerald-900 py-3 text-sm font-bold text-white disabled:opacity-40">Selesaikan transaksi</button></div></aside></section>
          <section className="rounded-2xl border bg-white p-4 shadow-sm"><h3 className="font-bold">Riwayat penjualan</h3><div className="mt-3 space-y-2">{sales.slice(0,6).map(s => <div key={s.id} className="flex justify-between border-b pb-2 text-sm"><span>{s.id} · {s.time} · {s.method}</span><strong>{money(s.total)}</strong></div>)}</div></section>


          <section className="rounded-2xl border bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-bold">Mode transaksi offline</h3><p className="mt-1 text-xs text-slate-500">Hanya pembayaran tunai dapat masuk antrean. Ini simulasi UI, bukan IndexedDB/DB produksi.</p></div><button onClick={() => setIsOnline(v => !v)} className={`rounded-full px-4 py-2 text-xs font-bold ${isOnline ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900"}`}>{isOnline ? "Online · klik untuk offline" : "Offline · klik untuk online"}</button></div>
            <p className="mt-3 text-sm">Status: <strong>{isOnline ? "Terhubung" : "Tidak terhubung"}</strong> · Antrean: <strong>{offlineQueue.length}</strong></p><button onClick={syncOfflineQueue} disabled={!isOnline || offlineQueue.length === 0} className="mt-3 rounded-lg bg-emerald-900 px-4 py-2 text-xs font-bold text-white disabled:opacity-40">Sinkronkan antrean</button>
            <div className="mt-3 space-y-2">{offlineQueue.map(q => <div key={q.id} className="rounded-lg border p-3 text-sm"><div className="flex justify-between"><strong>{q.id}</strong><span className="text-xs">{q.status}</span></div><p className="mt-1 text-xs text-slate-500">{branches.find(b => b.id === q.branchId)?.name ?? "Cabang"} · {q.items.map(i => `${i.name} × ${i.qty}`).join(", ")} · {money(q.total)}</p></div>)}{offlineQueue.length === 0 && <p className="text-xs text-slate-400">Tidak ada transaksi offline tertunda.</p>}</div>
          </section>        </div>}
                {role === "owner-rental" && <div className="space-y-5">
          <div><p className="text-sm font-semibold text-emerald-800">Workspace pemilik rental</p><h2 className="text-2xl font-extrabold">Manajemen armada & penyewaan</h2><p className="text-sm text-slate-500">Kelola ketersediaan kendaraan, booking pelanggan, dan status perjalanan dalam workspace rental terpisah.</p></div>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[["Total armada",rentalUnits.length],["Tersedia",rentalUnits.filter(u=>u.status==="tersedia").length],["Sedang disewa",rentalUnits.filter(u=>u.status==="disewa").length],["Booking menunggu",pendingRentalBookings]].map(([label,value])=><div key={String(label)} className="rounded-2xl border bg-white p-4 shadow-sm"><p className="text-sm text-slate-500">{label}</p><p className="mt-2 text-2xl font-extrabold">{value}</p></div>)}</section>
          <section className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border bg-white p-5 shadow-sm"><h3 className="text-lg font-bold">Tambah armada</h3><form className="mt-4 space-y-3" onSubmit={event=>{event.preventDefault();addRentalUnit();}}><label className="block text-sm font-medium">Nama kendaraan<input value={newRentalName} onChange={event=>setNewRentalName(event.target.value)} className="mt-1 w-full rounded-lg border p-2.5" placeholder="Toyota Innova Reborn" /></label><label className="block text-sm font-medium">Nomor polisi<input value={newRentalPlate} onChange={event=>setNewRentalPlate(event.target.value)} className="mt-1 w-full rounded-lg border p-2.5" placeholder="BL 1234 XX" /></label><label className="block text-sm font-medium">Tarif per hari<input type="number" min="1" step="1000" value={newRentalRate} onChange={event=>setNewRentalRate(event.target.value)} className="mt-1 w-full rounded-lg border p-2.5" /></label><button type="button" onClick={addRentalUnit} className="min-h-12 rounded-lg bg-emerald-900 px-4 py-2.5 text-sm font-bold text-white">Tambah armada demo</button></form><div className="mt-5 border-t pt-4"><h4 className="font-semibold">Armada terdaftar</h4><div className="mt-3 space-y-3">{rentalUnits.map(u=><div key={u.id} className="flex items-center justify-between gap-3 border-b pb-3 text-sm"><div><strong>{u.name}</strong><p className="text-xs text-slate-500">{u.plate} · {money(u.rate)}/hari</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">{u.status}</span></div>)}</div></div></div>
            <div className="rounded-2xl border bg-white p-5 shadow-sm"><h3 className="text-lg font-bold">Buat booking</h3><form className="mt-4 space-y-3" onSubmit={event=>{event.preventDefault();createRentalBooking();}}><label className="block text-sm font-medium">Nama pelanggan<input value={newBookingCustomer} onChange={event=>setNewBookingCustomer(event.target.value)} className="mt-1 w-full rounded-lg border p-2.5" placeholder="Nama pelanggan" /></label><label className="block text-sm font-medium">Armada<select value={newBookingUnitId} onChange={event=>setNewBookingUnitId(event.target.value)} className="mt-1 w-full rounded-lg border p-2.5">{rentalUnits.filter(u=>u.status==="tersedia").map(u=><option key={u.id} value={u.id}>{u.name} · {money(u.rate)}/hari</option>)}</select></label><div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><label className="block text-sm font-medium">Mulai<input type="date" value={newBookingStart} onChange={event=>setNewBookingStart(event.target.value)} className="mt-1 w-full rounded-lg border p-2.5" /></label><label className="block text-sm font-medium">Selesai<input type="date" value={newBookingEnd} onChange={event=>setNewBookingEnd(event.target.value)} className="mt-1 w-full rounded-lg border p-2.5" /></label></div><button type="button" onClick={createRentalBooking} className="min-h-12 rounded-lg bg-emerald-900 px-4 py-2.5 text-sm font-bold text-white">Simpan booking demo</button></form><p className="mt-3 text-xs text-slate-500">Booking baru masuk status menunggu persetujuan. Tarif dihitung otomatis berdasarkan jumlah hari.</p></div>
          </section>
          <section className="rounded-2xl border bg-white p-5 shadow-sm"><h3 className="text-lg font-bold">Booking & persetujuan</h3><div className="mt-4 space-y-3">{rentalBookings.map(b=><div key={b.id} className="rounded-xl bg-slate-50 p-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><strong>{b.id} · {b.customer}</strong><span className="text-xs font-semibold">{b.status}</span></div><p className="mt-1 text-xs text-slate-500">{rentalUnits.find(u=>u.id===b.unitId)?.name} · {b.start} — {b.end} · {money(b.total)}</p><div className="mt-3 flex flex-wrap gap-2">{b.status==="menunggu"&&<button onClick={()=>updateRentalStatus(b.id,"dikonfirmasi")} className="rounded-lg bg-emerald-900 px-3 py-2 text-xs font-bold text-white">Konfirmasi booking</button>}{b.status==="dikonfirmasi"&&<button onClick={()=>updateRentalStatus(b.id,"berjalan")} className="rounded-lg bg-emerald-900 px-3 py-2 text-xs font-bold text-white">Mulai sewa</button>}{b.status==="berjalan"&&<button onClick={()=>updateRentalStatus(b.id,"selesai")} className="rounded-lg border px-3 py-2 text-xs font-bold">Tandai dikembalikan</button>}{["menunggu","dikonfirmasi"].includes(b.status)&&<button onClick={()=>updateRentalStatus(b.id,"dibatalkan")} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700">Batalkan</button>}</div></div>)}{!rentalBookings.length&&<p className="text-sm text-slate-400">Belum ada booking.</p>}</div></section>
        </div>}
        {role === "staff-rental" && <div className="space-y-5">
          <div><p className="text-sm font-semibold text-emerald-800">Workspace staf rental</p><h2 className="text-2xl font-extrabold">Booking & serah-terima kendaraan</h2><p className="text-sm text-slate-500">Fokus staf rental: cek booking, menyiapkan unit, memulai sewa, dan mencatat pengembalian. Tidak ada akses laporan keuangan atau pengaturan pemilik.</p></div>
          <section className="grid gap-3 sm:grid-cols-3">{[["Menunggu",rentalBookings.filter(b=>b.status==="menunggu").length],["Sedang berjalan",rentalBookings.filter(b=>b.status==="berjalan").length],["Unit tersedia",rentalUnits.filter(u=>u.status==="tersedia").length]].map(([label,value])=><div key={String(label)} className="rounded-xl border bg-white p-4"><p className="text-sm text-slate-500">{label}</p><p className="mt-1 text-2xl font-extrabold">{value}</p></div>)}</section>
          <section className="rounded-2xl border bg-white p-5 shadow-sm"><h3 className="font-bold">Daftar tugas penyewaan</h3><div className="mt-4 space-y-3">{rentalBookings.map(b=><div key={b.id} className="rounded-xl border p-4 text-sm"><div className="flex flex-wrap justify-between gap-2"><strong>{b.id} · {b.customer}</strong><span className="rounded-full bg-slate-100 px-3 py-1 text-xs">{b.status}</span></div><p className="mt-2 text-xs text-slate-500">{rentalUnits.find(u=>u.id===b.unitId)?.name} · {b.start} — {b.end}</p><div className="mt-3 flex flex-wrap gap-2">{b.status==="menunggu"&&<button onClick={()=>updateRentalStatus(b.id,"dikonfirmasi")} className="rounded-lg bg-emerald-900 px-3 py-2 text-xs font-bold text-white">Siapkan kendaraan</button>}{b.status==="dikonfirmasi"&&<button onClick={()=>updateRentalStatus(b.id,"berjalan")} className="rounded-lg bg-emerald-900 px-3 py-2 text-xs font-bold text-white">Serahkan kendaraan</button>}{b.status==="berjalan"&&<button onClick={()=>updateRentalStatus(b.id,"selesai")} className="rounded-lg border px-3 py-2 text-xs font-bold">Catat pengembalian</button>}</div></div>)}{!rentalBookings.length&&<p className="text-sm text-slate-400">Tidak ada tugas booking.</p>}</div></section>
          <section className="rounded-2xl border bg-white p-5"><h3 className="font-bold">Status armada</h3><div className="mt-3 grid gap-2 sm:grid-cols-2">{rentalUnits.map(u=><div key={u.id} className="rounded-lg bg-slate-50 p-3 text-sm"><strong>{u.name}</strong><p className="text-xs text-slate-500">{u.plate} · {u.status}</p></div>)}</div></section>
        </div>}
        {(role === "customer-store" || role === "customer-rental") && <div className="mx-auto max-w-2xl space-y-5">
          <div><p className="text-sm font-semibold text-emerald-800">Area pelanggan {role === "customer-rental" ? "rental" : "toko"}</p><h2 className="text-2xl font-extrabold">{role === "customer-rental" ? "Informasi penyewaan" : "Akun pelanggan aktif"}</h2><p className="text-sm text-slate-500">Tampilan demo pelanggan dengan akses yang terpisah dari workspace pemilik dan staf.</p></div>
          <section className="rounded-2xl border bg-white p-6 shadow-sm">
            <div className="flex items-center gap-3"><span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-xl font-bold text-emerald-900">P</span><div><p className="font-bold">{role === "customer-rental" ? "Nadia" : "Pelanggan Demo"}</p><p className="text-xs text-emerald-700">Status akun: aktif</p></div></div>
            <div className="mt-5 rounded-xl bg-slate-50 p-4"><p className="font-semibold">Hak akses akun</p><p className="mt-1 text-sm text-slate-600">Akun pelanggan tidak dapat membuka dashboard pemilik, mengelola produk/stok, mengakses POS, melihat laporan internal, atau mengatur cabang.</p></div>
            <div className="mt-4 flex flex-wrap gap-2"><Link href="/daftar" className="rounded-lg bg-emerald-900 px-4 py-2.5 text-sm font-bold text-white">Buat akun Kasira</Link><Link href="/" className="rounded-lg border px-4 py-2.5 text-sm font-semibold">Lihat website</Link></div>
          </section>
          {role === "customer-rental" ? <><div className="mt-4 rounded-xl border bg-slate-50 p-4"><h3 className="font-semibold">Booking saya</h3>{rentalBookings.filter(b=>b.customer.toLowerCase()==="nadia").map(b=><div key={b.id} className="mt-3 rounded-lg bg-white p-3 text-sm"><div className="flex justify-between gap-2"><strong>{b.id}</strong><span className="font-semibold">{b.status}</span></div><p className="mt-1 text-xs text-slate-500">{rentalUnits.find(u=>u.id===b.unitId)?.name} · {b.start} — {b.end}</p><p className="mt-1 font-semibold">{money(b.total)}</p></div>)}{!rentalBookings.some(b=>b.customer.toLowerCase()==="nadia")&&<p className="mt-2 text-sm text-slate-500">Belum ada booking aktif.</p>}</div><div className="mt-4 rounded-xl border bg-slate-50 p-4"><h3 className="font-semibold">Unit tersedia untuk disewa</h3><div className="mt-3 space-y-2">{rentalUnits.filter(u=>u.status==="tersedia").map(u=><div key={u.id} className="flex justify-between gap-3 text-sm"><span>{u.name}</span><span className="font-semibold">{money(u.rate)}/hari</span></div>)}</div><p className="mt-3 text-xs text-slate-500">Pelanggan dapat melihat contoh unit dan status ketersediaan. Pengajuan booking mandiri belum diaktifkan pada demo.</p></div></> : <p className="text-xs text-slate-500">Portal belanja online belum termasuk cakupan aplikasi kasir toko pada SRS.</p>}
        </div>}

        <footer className="mt-8 flex flex-col justify-between gap-2 border-t border-slate-200 py-5 text-xs text-slate-500 sm:flex-row"><span>Kasira Demo · Data simulasi tersimpan hanya selama sesi halaman ini.</span><Link href="/" className="font-semibold text-emerald-900">Kembali ke website Kasira</Link></footer>
      </div>
    </main>
  );
}
