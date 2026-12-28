import { expect, test, type Page } from '@playwright/test';

test.describe.configure({ mode: 'serial' });

const xlsx = 'e2e/siswa.xlsx';

async function guru(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'guru' }).click();
  await page.getByLabel('Email').fill('sari@smpn1.sch.id');
  await page.getByLabel('Kata Sandi').fill('sandiguru1');
  await page.getByRole('button', { name: 'Masuk' }).click();
  await page.getByRole('link', { name: 'Kelas & Siswa' }).click();
  await expect(page.getByRole('heading', { name: 'Kelas & Daftar Siswa' })).toBeVisible();
}

async function siswa(page: Page, password: string, nis = '0012345') {
  await page.goto('/');
  await page.getByLabel('NIS').fill(nis);
  await page.getByLabel('Kata Sandi').fill(password);
  await page.getByRole('button', { name: 'Masuk' }).click();
}

test('guru daftar, membuat kelas, mengimpor siswa', async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  await page.goto('/daftar-guru');
  await page.getByLabel('Nama Lengkap').fill('Bu Sari');
  await page.getByLabel('Email').fill('sari@smpn1.sch.id');
  await page.getByLabel(/^Kata Sandi/).fill('sandiguru1');
  await page.getByLabel('Konfirmasi').fill('sandiguru1');
  await page.getByLabel('Kode Sekolah').fill('KODE-SEKOLAH-E2E');
  await page.getByRole('button', { name: 'Buat Akun Guru' }).click();
  await page.getByRole('link', { name: 'Kelas & Siswa' }).click();

  await page.getByLabel('Nama kelas baru').fill('8A');
  await page.getByRole('button', { name: '+ Kelas Baru' }).click();
  await expect(page.getByRole('button', { name: 'Kelas 8A (0)' })).toBeVisible();

  await page.locator('input[type=file]').setInputFiles(xlsx);
  await expect(page.getByRole('status')).toHaveText('2 siswa diimpor, 1 baris ditolak.');
  await expect(page.getByText('Baris 4: NIS ganda')).toBeVisible();
  await expect(page.getByRole('row', { name: /0012345.*Belum aktivasi/ })).toBeVisible();
});

test.describe('HP 390px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('siswa login pertama, ganti sandi, sampai halaman kode sesi', async ({ page }) => {
    await siswa(page, 'salah');
    await expect(page.getByRole('alert')).toHaveText('NIS atau kata sandi salah.');
    await siswa(page, '0012345');
    await expect(page.getByRole('heading', { name: 'Ganti Kata Sandi' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.getByLabel('Kata Sandi Baru').fill('rahasia99');
    await page.getByLabel('Ulangi').fill('rahasia99');
    await page.getByRole('button', { name: 'Simpan' }).click();
    await expect(page.getByRole('heading', { name: 'Masukkan Kode Sesi' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});

test('perangkat lain ditolak, guru mereset sandi', async ({ page, browser }) => {
  page.on('dialog', (d) => d.accept());
  const lain = await (await browser.newContext()).newPage();
  await siswa(lain, 'rahasia99');
  await expect(lain.getByRole('alert')).toContainText('perangkat lain');

  await guru(page);
  const row = page.getByRole('row', { name: /0012345/ });
  await expect(row).toContainText('Sudah aktivasi');
  await row.getByRole('button', { name: 'Reset Sandi' }).click();
  await expect(row).toContainText('Belum aktivasi');

  await siswa(lain, '0012345');
  await expect(lain.getByRole('heading', { name: 'Ganti Kata Sandi' })).toBeVisible();
});

test('salah lima kali mengunci akun', async ({ page }) => {
  for (let i = 0; i < 5; i++) await siswa(page, 'salah', '777');
  await expect(page.getByRole('alert')).toContainText('dikunci');
});

test('sel NIS berformat angka ditolak, bukan disimpan tanpa angka nol', async ({ page }) => {
  await guru(page);
  await page.locator('input[type=file]').setInputFiles('e2e/nis-angka.xlsx');
  await expect(page.getByText('Baris 2: NIS harus berformat Teks')).toBeVisible();
  await expect(page.getByRole('cell', { name: '12345', exact: true })).toHaveCount(0);
});
