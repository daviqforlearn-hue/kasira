import { expect, test } from "@playwright/test";

test.describe("demo persona workspaces", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/demo");
    await expect(page.getByRole("heading", { name: "Pilih jenis usaha dan peran" })).toBeVisible();
  });

  test("shows separate owner choices for store, rental, and other UMKM", async ({ page }) => {
    await expect(page.getByRole("button", { name: /Pemilik Toko/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Pemilik Rental/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Pemilik UMKM Lain/ })).toBeVisible();
  });

  test("owner rental opens a rental-only workspace", async ({ page }) => {
    await page.getByRole("button", { name: /Pemilik Rental/ }).click();
    await expect(page.getByRole("heading", { name: "Manajemen armada & penyewaan" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Armada terdaftar" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Tambah armada" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Buat booking" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Kelola persediaan" })).toHaveCount(0);
  });

  test("staff rental has booking handover and return tasks", async ({ page }) => {
    await page.getByRole("button", { name: /Staf Rental/ }).click();
    await expect(page.getByRole("heading", { name: "Booking & serah-terima kendaraan" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Siapkan kendaraan" })).toBeVisible();
  });

  test("store and other UMKM owners have their own demo entry points", async ({ page }) => {
    await page.getByRole("button", { name: /Pemilik UMKM Lain/ }).click();
    await expect(page.getByText("UMKM Demo · Cabang Utama")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Ringkasan operasional" })).toBeVisible();
    await expect(page.getByRole("cell", { name: /Kopi Arabika 250 g/ })).toBeVisible();
    await page.getByRole("button", { name: /Pemilik Toko/ }).click();
    await expect(page.getByText("Toko Contoh Sejahtera · Cabang Utama")).toBeVisible();
    await expect(page.getByRole("cell", { name: /Air Mineral 600 ml/ })).toBeVisible();
  });

  test("new account registration remains closed until launch", async ({ page }) => {
    await page.goto("/login?mode=daftar");
    await expect(page.getByText("Pendaftaran belum dibuka")).toBeVisible();
    await expect(page.getByRole("link", { name: "Jelajahi demo" })).toHaveAttribute("href", "/demo");
  });

  test("customer rental and customer store are separate demo choices", async ({ page }) => {
    await expect(page.getByRole("button", { name: /Pelanggan Toko/ })).toBeVisible();
    await page.getByRole("button", { name: /Pelanggan Rental/ }).click();
    await expect(page.getByRole("heading", { name: "Informasi penyewaan" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Unit tersedia untuk disewa" })).toBeVisible();
  });

  test("reset keeps the active UMKM and rental persona", async ({ page }) => {
    await page.getByRole("button", { name: /Pemilik UMKM Lain/ }).click();
    await page.getByRole("button", { name: "Reset simulasi" }).click();
    await expect(page.getByText("UMKM Demo · Cabang Utama")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Ringkasan operasional" })).toBeVisible();
    await expect(page.getByLabel("Kategori")).toHaveValue("Kopi");

    await page.getByRole("button", { name: /Pemilik Rental/ }).click();
    await page.getByRole("button", { name: "Reset simulasi" }).click();
    await expect(page.getByRole("heading", { name: "Manajemen armada & penyewaan" })).toBeVisible();
  });
});
