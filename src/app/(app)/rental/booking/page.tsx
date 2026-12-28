import { requireManager, getActiveBranchId } from "@/lib/auth-role";
import { createClient } from "@/lib/supabase/server";
import { createRentalBooking, updateRentalBookingStatus, recordRentalPayment, recordRentalRefund } from "@/app/actions";
import Link from "next/link";

const input = "w-full rounded-xl border border-forest/15 bg-white px-3 py-2.5 text-sm outline-none focus:border-forest";
const money = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
const statusLabel: Record<string,string> = { pending: "Menunggu konfirmasi", confirmed: "Dikonfirmasi", ongoing: "Sedang disewa", completed: "Selesai", cancelled: "Dibatalkan" };
const dateLabel = (value: string) => new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(new Date(value));
const calendarStamp = (value: string) => new Date(value).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const calendarUrl = (booking: { booking_code: string; customer_name: string; starts_at: string; ends_at: string; notes: string }) => {
  const dates = `${calendarStamp(booking.starts_at)}/${calendarStamp(booking.ends_at)}`;
  const details = `Booking Kasira Rental untuk ${booking.customer_name}. ${booking.notes || ""}`;
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent("Rental " + booking.booking_code)}&dates=${dates}&details=${encodeURIComponent(details)}`;
};
const whatsappUrl = (booking: { booking_code: string; customer_name: string; customer_phone: string; starts_at: string; ends_at: string; rental_total: number }) => {
  const raw = booking.customer_phone.replace(/\D/g, "");
  const phone = raw.startsWith("0") ? "62" + raw.slice(1) : raw.startsWith("8") ? "62" + raw : raw;
  if (!/^62[0-9]{8,13}$/.test(phone)) return null;
  const message = `Halo ${booking.customer_name}, kami menghubungi terkait booking ${booking.booking_code}. Jadwal: ${dateLabel(booking.starts_at)} sampai ${dateLabel(booking.ends_at)}. Biaya sewa: ${money(Number(booking.rental_total))}. Terima kasih.`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
};

export default async function RentalBookingPage() {
  const me = await requireManager();
  const supabase = createClient();
  const branchId = await getActiveBranchId(me.storeId, me.userId);
  const [{ data: store }, { data: assets }, { data: bookings }] = await Promise.all([
    supabase.from("stores").select("business_type").eq("id", me.storeId).single(),
    supabase.from("rental_assets").select("id,asset_code,name").eq("store_id", me.storeId).eq("branch_id", branchId ?? "").eq("status","available").order("name"),
    supabase.from("rental_bookings").select("id,booking_code,asset_id,customer_name,customer_phone,starts_at,ends_at,status,rental_total,deposit_snapshot,notes,rental_payments(id,amount,status,method,reference,rental_refunds(amount))").eq("store_id", me.storeId).eq("branch_id", branchId ?? "").order("starts_at", { ascending: false }).limit(100),
  ]);
  if (store?.business_type !== "rental") return <section className="rounded-3xl border border-forest/10 bg-white p-7"><h1 className="text-2xl font-semibold">Mode rental belum aktif</h1><Link href="/pengaturan" className="mt-4 inline-flex text-sm font-semibold text-forest underline">Aktifkan di Pengaturan</Link></section>;
  const available = assets ?? [];
  return <div className="space-y-8">
    <header className="flex items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[.18em] text-forest/60">Operasional rental</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Booking & pembayaran</h1><p className="mt-2 text-sm text-ink/60">Jadwal WIB, status sewa, dan catatan pembayaran pelanggan.</p></div><Link href="/rental" className="text-sm font-semibold text-forest underline">Kelola aset</Link></header>
    <section className="rounded-2xl border border-forest/10 bg-white p-6"><h2 className="font-semibold">Buat booking</h2>{available.length ? <form action={createRentalBooking} className="mt-4 grid gap-4 sm:grid-cols-2">
      <label className="text-sm sm:col-span-2">Pilih unit<select name="asset_id" required className={input + " mt-1"}>{available.map((asset)=><option key={asset.id} value={asset.id}>{asset.asset_code} — {asset.name}</option>)}</select></label>
      <label className="text-sm">Nama pelanggan<input name="customer_name" required maxLength={120} className={input + " mt-1"}/></label>
      <label className="text-sm">Nomor telepon<input name="customer_phone" maxLength={32} className={input + " mt-1"}/></label>
      <label className="text-sm">Email<input name="customer_email" type="email" maxLength={160} className={input + " mt-1"}/></label>
      <label className="text-sm">Mulai (WIB)<input name="starts_at" type="datetime-local" required className={input + " mt-1"}/></label>
      <label className="text-sm">Selesai (WIB)<input name="ends_at" type="datetime-local" required className={input + " mt-1"}/></label>
      <label className="text-sm sm:col-span-2">Catatan<textarea name="notes" maxLength={1000} rows={2} className={input + " mt-1"}/></label>
      <div className="sm:col-span-2"><button className="rounded-full bg-forest px-6 py-3 text-sm font-semibold text-white">Simpan booking</button></div>
    </form> : <p className="mt-3 text-sm text-ink/60">Belum ada aset tersedia. Tambahkan aset terlebih dahulu.</p>}</section>
    <section className="space-y-4"><h2 className="font-semibold">Riwayat booking</h2>{bookings?.length ? bookings.map((booking) => {
      const payments = Array.isArray(booking.rental_payments) ? booking.rental_payments : [];
      const paid = payments.filter((p)=>p.status==="confirmed").reduce((sum,p)=>sum+Number(p.amount),0);
      const due = Math.max(0,Number(booking.rental_total)+Number(booking.deposit_snapshot)-paid);
      return <article key={booking.id} className="rounded-2xl border border-forest/10 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold tracking-wider text-forest/60">{booking.booking_code}</p><h3 className="mt-1 text-lg font-semibold">{booking.customer_name}</h3><p className="mt-1 text-sm text-ink/60">{dateLabel(booking.starts_at)} — {dateLabel(booking.ends_at)}</p><p className="mt-1 text-xs text-ink/50">{booking.customer_phone || "Tanpa nomor telepon"}</p></div><span className="rounded-full bg-sand px-3 py-1.5 text-xs font-semibold">{statusLabel[booking.status] ?? booking.status}</span></div>
        <div className="mt-3 flex flex-wrap gap-2">
          {whatsappUrl({ booking_code: booking.booking_code, customer_name: booking.customer_name, customer_phone: booking.customer_phone ?? "", starts_at: booking.starts_at, ends_at: booking.ends_at, rental_total: Number(booking.rental_total) }) ? <a href={whatsappUrl({ booking_code: booking.booking_code, customer_name: booking.customer_name, customer_phone: booking.customer_phone ?? "", starts_at: booking.starts_at, ends_at: booking.ends_at, rental_total: Number(booking.rental_total) })!} target="_blank" rel="noreferrer" className="rounded-full border border-forest/20 px-4 py-2 text-xs font-semibold text-forest">Hubungi via WhatsApp</a> : <span className="rounded-full bg-sand px-4 py-2 text-xs text-ink/50">Nomor WhatsApp belum valid</span>}
          <a href={calendarUrl({ booking_code: booking.booking_code, customer_name: booking.customer_name, starts_at: booking.starts_at, ends_at: booking.ends_at, notes: booking.notes ?? "" })} target="_blank" rel="noreferrer" className="rounded-full border border-forest/20 px-4 py-2 text-xs font-semibold text-forest">Tambahkan ke Google Calendar</a>
        </div>
        <div className="mt-4 grid gap-2 border-t border-forest/10 pt-4 text-sm sm:grid-cols-3"><p>Biaya sewa <strong className="block">{money(Number(booking.rental_total))}</strong></p><p>Deposit <strong className="block">{money(Number(booking.deposit_snapshot))}</strong></p><p>Sisa tagihan <strong className="block">{money(due)}</strong></p></div>
        {booking.notes ? <p className="mt-3 text-xs text-ink/60">Catatan: {booking.notes}</p> : null}
        <div className="mt-4 flex flex-wrap gap-2">
          {booking.status==="pending" ? <form action={updateRentalBookingStatus}><input type="hidden" name="id" value={booking.id}/><input type="hidden" name="status" value="confirmed"/><button className="rounded-full bg-forest px-4 py-2 text-xs font-semibold text-white">Konfirmasi</button></form> : null}
          {booking.status==="confirmed" ? <form action={updateRentalBookingStatus}><input type="hidden" name="id" value={booking.id}/><input type="hidden" name="status" value="ongoing"/><button className="rounded-full bg-forest px-4 py-2 text-xs font-semibold text-white">Mulai sewa</button></form> : null}
          {booking.status==="ongoing" ? <form action={updateRentalBookingStatus}><input type="hidden" name="id" value={booking.id}/><input type="hidden" name="status" value="completed"/><button className="rounded-full bg-forest px-4 py-2 text-xs font-semibold text-white">Selesaikan sewa</button></form> : null}
          {["pending","confirmed"].includes(booking.status) ? <form action={updateRentalBookingStatus}><input type="hidden" name="id" value={booking.id}/><input type="hidden" name="status" value="cancelled"/><button className="rounded-full border border-red-200 px-4 py-2 text-xs font-semibold text-red-700">Batalkan</button></form> : null}
        </div>
        {payments.length ? <div className="mt-4 border-t border-forest/10 pt-4"><p className="mb-2 text-xs font-semibold text-ink/60">Riwayat pembayaran</p><div className="space-y-2">{payments.map((payment) => {
          const refunded = Array.isArray(payment.rental_refunds) ? payment.rental_refunds.reduce((sum, refund) => sum + Number(refund.amount), 0) : 0;
          const refundable = Math.max(0, Number(payment.amount) - refunded);
          return <div key={payment.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-sand/40 px-3 py-2 text-xs"><span>{money(Number(payment.amount))} · {payment.method.toUpperCase()} · Dikembalikan {money(refunded)}</span>{refundable > 0 && payment.status === "confirmed" ? <form action={recordRentalRefund} className="flex flex-wrap items-center gap-2"><input type="hidden" name="payment_id" value={payment.id}/><input name="amount" type="number" min="1" max={Math.floor(refundable)} defaultValue={Math.floor(refundable)} required aria-label="Nominal pengembalian" className="w-28 rounded-lg border border-forest/15 bg-white px-2 py-1.5"/><select name="method" className="rounded-lg border border-forest/15 bg-white px-2 py-1.5"><option value="cash">Tunai</option><option value="transfer">Transfer</option><option value="other">Lainnya</option></select><input name="reason" maxLength={250} placeholder="Alasan (opsional)" className="w-36 rounded-lg border border-forest/15 bg-white px-2 py-1.5"/><button className="rounded-full border border-forest px-3 py-1.5 font-semibold text-forest">Catat refund</button></form> : <span className="text-ink/50">Tidak ada sisa refund</span>}</div>;
        })}</div></div> : null}
        {due>0 && booking.status !== "cancelled" ? <form action={recordRentalPayment} className="mt-4 grid gap-2 rounded-xl bg-sand/40 p-3 sm:grid-cols-[1fr_150px_130px_auto]"><input type="hidden" name="booking_id" value={booking.id}/><label className="text-xs">Nominal pembayaran<input name="amount" type="number" min="1" max={Math.floor(due)} required className={input + " mt-1"}/></label><label className="text-xs">Metode<select name="method" className={input + " mt-1"}><option value="cash">Tunai</option><option value="transfer">Transfer</option><option value="qris">QRIS manual</option><option value="card">Kartu</option><option value="other">Lainnya</option></select></label><label className="text-xs">Referensi<input name="reference" maxLength={120} className={input + " mt-1"}/></label><button className="self-end rounded-full border border-forest px-4 py-2.5 text-xs font-semibold text-forest">Catat pembayaran</button></form> : null}
      </article>;
    }) : <div className="rounded-2xl border border-dashed border-forest/20 bg-white p-10 text-center text-sm text-ink/50">Belum ada booking.</div>}</section>
  </div>;
}