import { expect, test } from "@playwright/test";
import { resolveStoreWorkspaceRole } from "../../src/lib/role-scope";

test.describe("public website screens W01–W04", () => {
  for (const route of ["/", "/fitur", "/harga", "/kontak"]) {
    test(`${route} renders without a server error`, async ({ page }) => {
      const response = await page.goto(route);
      expect(response?.status()).toBeLessThan(400);
      await expect(page.locator("h1").first()).toBeVisible();
    });
  }

  test("login explains when a session expires after 30 minutes of inactivity", async ({ page }) => {
    await page.goto("/login?reason=idle");
    await expect(page.getByRole("status")).toContainText("Sesi berakhir setelah 30 menit tanpa aktivitas");
  });

  test("pricing page clearly explains the 14-day Multi-cabang trial", async ({ page }) => {
    await page.goto("/harga");
    await expect(page.getByText(/Coba seluruh fitur Multi-cabang selama 14 hari/)).toBeVisible();
    await expect(page.getByText(/Tanpa kartu pembayaran, tanpa tagihan otomatis/)).toBeVisible();
    const trialFaq = page.locator("details").filter({ hasText: "Bagaimana cara kerja trial 14 hari?" });
    await trialFaq.locator("summary").click();
    await expect(trialFaq).toContainText("akun kembali ke batas paket Gratis");
    const retentionFaq = page.locator("details").filter({ hasText: "Apa yang terjadi pada data dan cabang setelah trial?" });
    await retentionFaq.locator("summary").click();
    await expect(retentionFaq).toContainText("tidak dihapus");
  });

  test("contact page exposes the required contact fields", async ({ page }) => {
    await page.goto("/kontak");
    await expect(page.getByLabel("Nama")).toBeVisible();
    await expect(page.getByLabel("Email")).toBeVisible();
    await expect(page.getByLabel("Jenis toko")).toBeVisible();
    await expect(page.getByLabel("Pertanyaan atau kebutuhan")).toBeVisible();
  });

  test("public W01–W04 pages fit mobile, tablet and desktop widths", async ({ page }) => {
    for (const viewport of [{ width: 360, height: 800 }, { width: 1024, height: 768 }, { width: 1366, height: 768 }]) {
      await page.setViewportSize(viewport);
      for (const route of ["/", "/fitur", "/harga", "/kontak"]) {
        await page.goto(route);
        await expect(page.locator("h1").first()).toBeVisible();
        const width = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(width, `${route} has horizontal overflow at ${viewport.width}px`).toBeLessThanOrEqual(viewport.width + 1);
      }
    }
  });

  test("contact form shows a success message after the API accepts a submission", async ({ page }) => {
    await page.route("**/api/contact", route => route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, message: "Pesan berhasil disimpan. Terima kasih sudah menghubungi Kasira." }),
    }));
    await page.goto("/kontak");
    await page.getByLabel("Nama").fill("Daviq Demo");
    await page.getByLabel("Email").fill("demo@example.com");
    await page.getByLabel("Jenis toko").selectOption("Warung / kelontong");
    await page.getByLabel("Pertanyaan atau kebutuhan").fill("Saya ingin mencoba aplikasi Kasira untuk toko.");
    await page.getByRole("button", { name: "Kirim pesan" }).click();
    await expect(page.getByRole("status")).toContainText("Pesan berhasil disimpan");
  });

  test("contact form exposes a failure message when the API is unavailable", async ({ page }) => {
    await page.route("**/api/contact", route => route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, message: "Layanan kontak sedang tidak tersedia. Silakan coba lagi nanti." }),
    }));
    await page.goto("/kontak");
    await page.getByLabel("Nama").fill("Daviq Demo");
    await page.getByLabel("Email").fill("demo@example.com");
    await page.getByLabel("Jenis toko").selectOption("Elektronik");
    await page.getByLabel("Pertanyaan atau kebutuhan").fill("Saya ingin mencoba aplikasi Kasira untuk toko.");
    await page.getByRole("button", { name: "Kirim pesan" }).click();
    await expect(page.getByRole("status")).toContainText("Layanan kontak sedang tidak tersedia");
  });

  test("contact API rejects invalid field values before attempting storage", async ({ request }) => {
    const invalidPayloads = [
      { name: "A", email: "demo@example.com", store_type: "Warung / kelontong", message: "Pertanyaan valid untuk Kasira." },
      { name: "Daviq Demo", email: "not-an-email", store_type: "Warung / kelontong", message: "Pertanyaan valid untuk Kasira." },
      { name: "Daviq Demo", email: "demo@example.com", store_type: "Jenis usaha palsu", message: "Pertanyaan valid untuk Kasira." },
      { name: "Daviq Demo", email: "demo@example.com", store_type: "Warung / kelontong", message: "Pendek" },
    ];
    for (const payload of invalidPayloads) {
      const response = await request.post("/api/contact", { data: payload });
      expect(response.status()).toBe(422);
      expect((await response.json()).ok).toBe(false);
    }
  });
});

test.describe("public demo role and branch workflows", () => {
  test("owner, cashier and customer views stay within the same demo session", async ({ page }) => {
    const externalWrites: string[] = [];
    page.on("request", request => {
      if (/supabase|\/api\//i.test(request.url())) externalWrites.push(request.url());
    });

    await page.goto("/demo");
    await expect(page.getByRole("heading", { name: "Pilih jenis usaha dan peran" })).toBeVisible();
    await expect(page.getByText("Peringatan kedaluwarsa")).toBeVisible();
    await expect(page.getByLabel("Varian / atribut")).toBeVisible();
    await expect(page.getByLabel("Stok minimum")).toBeVisible();
    await expect(page.getByLabel("Kedaluwarsa")).toBeVisible();
    await expect(page.getByLabel("Garansi (bulan)")).toBeVisible();

    await page.getByRole("button", { name: /Staf Toko \/ Kasir/ }).click();
    const branchSelect = page.getByLabel("Pindah cabang");
    await branchSelect.selectOption({ label: "Cabang Seulawah" });
    await expect(page.getByText(/Cabang aktif: Cabang Seulawah/)).toBeVisible();

    await page.getByRole("button", { name: /Online · klik untuk offline/ }).click();
    await page.getByLabel("Pelanggan / member").selectOption({ label: "Member Demo · MBR-0001 · diskon 5%" });
    await page.getByRole("button", { name: /Air Mineral 600 ml/ }).click();
    await expect(page.getByText("Diskon member (5%)")).toBeVisible();
    await expect(page.getByText(/3[.]800/)).toBeVisible();
    await page.getByRole("button", { name: "Selesaikan transaksi" }).click();
    await expect(page.getByRole("status")).toContainText("tersimpan di antrean perangkat");
    await expect(page.getByText(/Cabang Seulawah.*Air Mineral 600 ml/)).toBeVisible();

    await page.getByRole("button", { name: "Tutup & hitung kas" }).click();
    await expect(page.getByRole("status")).toContainText("Selesaikan antrean transaksi offline cabang ini");

    await page.getByRole("button", { name: /Offline · klik untuk online/ }).click();
    await page.getByRole("button", { name: "Sinkronkan antrean" }).click();
    await expect(page.getByRole("status")).toContainText("1 transaksi berhasil disinkronkan");
    await expect(page.getByRole("button", { name: /Air Mineral 600 ml/ })).toContainText("Stok 23");

    await branchSelect.selectOption({ label: "Cabang Utama" });
    await expect(page.getByText(/Shift sedang berjalan/)).toBeVisible();
    await expect(page.getByRole("button", { name: /Air Mineral 600 ml/ })).toContainText("Stok 48");

    await page.getByRole("button", { name: /Pelanggan Toko/ }).click();
    await expect(page.getByRole("heading", { name: "Akun pelanggan aktif" })).toBeVisible();
    await expect(page.getByText(/tidak dapat membuka dashboard pemilik/)).toBeVisible();
    expect(externalWrites).toEqual([]);
  });

  test("demo remains within common mobile, tablet and desktop widths", async ({ page }) => {
    await page.goto("/demo");
    for (const viewport of [{ width: 360, height: 800 }, { width: 1024, height: 768 }, { width: 1366, height: 768 }]) {
      await page.setViewportSize(viewport);
      await expect(page.getByRole("heading", { name: "Pilih jenis usaha dan peran" })).toBeVisible();
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width, `horizontal overflow at ${viewport.width}px`).toBeLessThanOrEqual(viewport.width + 1);
    }
  });

  test("touch controls meet the SRS 48px target on phones and tablets", async ({ browser }) => {
    for (const viewport of [{ width: 360, height: 800 }, { width: 1024, height: 768 }]) {
      const context = await browser.newContext({ viewport, hasTouch: true });
      const page = await context.newPage();
      await page.goto("http://127.0.0.1:3000/demo");
      expect(await page.evaluate(() => window.matchMedia("(pointer: coarse)").matches)).toBe(true);
      await page.getByRole("button", { name: /Staf Toko \/ Kasir/ }).click();
      const undersized = await page.locator("button:visible").evaluateAll((buttons) =>
        buttons.flatMap((button) => {
          const rect = button.getBoundingClientRect();
          return rect.width < 48 || rect.height < 48
            ? [{ label: (button.textContent ?? "").trim().slice(0, 40), width: rect.width, height: rect.height }]
            : [];
        }),
      );
      expect(undersized).toEqual([]);
      await context.close();
    }
  });
});

test("demo serial lifecycle blocks offline sale and reconciles a return", async ({ page }) => {
  await page.goto("/demo");
  await page.getByRole("button", { name: /Staf Toko \/ Kasir/ }).click();

  await page.getByRole("button", { name: /Online · klik untuk offline/ }).click();
  await page.getByRole("button", { name: /Router Wi-Fi AX1500/ }).click();
  await page.getByRole("button", { name: "Selesaikan transaksi" }).click();
  await expect(page.getByRole("status")).toContainText("Produk bernomor seri harus diproses online");

  await page.getByRole("button", { name: /Offline · klik untuk online/ }).click();
  await page.getByLabel("Uang diterima").fill("500000");
  await page.getByRole("button", { name: "Selesaikan transaksi" }).click();
  await expect(page.getByRole("status")).toContainText("Transaksi KS-");

  await page.getByRole("button", { name: /Pemilik Toko/ }).click();
  await expect(page.getByText("KSR-AX-0001")).toBeVisible();
  await page.getByRole("button", { name: "Retur layak jual" }).click();
  await expect(page.getByRole("status")).toContainText("Retur KSR-AX-0001 diterima");
});


test("private report, receipt history and export routes reject anonymous users", async ({ page, request }) => {
  const reportExport = await request.get("/laporan/export?from=2026-12-01&to=2026-12-28", { maxRedirects: 0 });
  expect([302, 303, 307, 308, 401, 403]).toContain(reportExport.status());

  const productExport = await request.get("/pengaturan/export", { maxRedirects: 0 });
  expect([302, 303, 307, 308, 401, 403]).toContain(productExport.status());

  await page.goto("/laporan");
  await expect(page).toHaveURL(/login/);

  await page.goto("/riwayat?q=DEADBEEF");
  await expect(page).toHaveURL(/login/);
});

test("workspace role respects global and active-branch permissions", async () => {
  expect(resolveStoreWorkspaceRole("admin", "kasir")).toEqual({ role: "admin", scope: "store" });
  expect(resolveStoreWorkspaceRole("kasir", "admin")).toEqual({ role: "admin", scope: "branch" });
  expect(resolveStoreWorkspaceRole("kasir", "kasir")).toEqual({ role: "kasir", scope: "branch" });
  expect(resolveStoreWorkspaceRole("unknown", "admin")).toBeNull();
});

test("store, rental and UMKM demos expose separate role workspaces", async ({ page }) => {
  await page.goto("/demo");
  await page.getByRole("button", { name: /Pemilik Rental/ }).click();
  await expect(page.getByRole("heading", { name: "Manajemen armada & penyewaan" })).toBeVisible();
  await page.getByLabel("Nama kendaraan").fill("Toyota Fortuner Demo");
  await page.getByLabel("Nomor polisi").fill("BL 7777 XY");
  await page.getByLabel("Tarif per hari").fill("850000");
  await page.getByRole("button", { name: "Tambah armada demo" }).click();
  await expect(page.getByRole("status")).toContainText("Armada Toyota Fortuner Demo berhasil ditambahkan");
  await expect(page.getByText("Toyota Fortuner Demo", { exact: true })).toBeVisible();

  const bookingStart = await page.evaluate(() => {
    const date = new Date();
    date.setDate(date.getDate() + 2);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  });
  const bookingEnd = await page.evaluate(() => {
    const date = new Date();
    date.setDate(date.getDate() + 4);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  });
  await page.getByLabel("Nama pelanggan").fill("Budi Demo");
  await page.getByLabel("Armada").selectOption("4");
  await page.getByLabel("Mulai").fill(bookingStart);
  await page.getByLabel("Selesai").fill(bookingEnd);
  await page.getByRole("button", { name: "Simpan booking demo" }).click();
  await expect(page.getByRole("status")).toContainText("berhasil dibuat dan menunggu persetujuan");

  await page.getByRole("button", { name: /Staf Rental/ }).click();
  await expect(page.getByRole("heading", { name: "Booking & serah-terima kendaraan" })).toBeVisible();
  await expect(page.getByText(/Tidak ada akses laporan keuangan/)).toBeVisible();

  await page.getByRole("button", { name: /Pelanggan Rental/ }).click();
  await expect(page.getByRole("heading", { name: "Informasi penyewaan" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Booking saya" })).toBeVisible();
  await expect(page.getByText("RNT-3001")).toBeVisible();

  await page.getByRole("button", { name: /Pemilik UMKM Lain/ }).click();
  await expect(page.getByText("Panel pemilik UMKM")).toBeVisible();
  await expect(page.getByRole("cell", { name: /Kopi Arabika 250 g/ })).toBeVisible();
  await expect(page.getByRole("cell", { name: /Air Mineral 600 ml/ })).toHaveCount(0);
});
