import { expect, test } from '@playwright/test';

test('guru membuat bank, soal bergambar dengan rumus, versi serupa, dan impor', async ({ page }) => {
  let dialogs = 0;
  page.on('dialog', (d) => { dialogs++; d.accept(); });
  await page.goto('/daftar-guru');
  await page.getByLabel('Nama Lengkap').fill('Pak Budi');
  await page.getByLabel('Email').fill('budi@smpn1.sch.id');
  await page.getByLabel(/^Kata Sandi/).fill('sandiguru1');
  await page.getByLabel('Konfirmasi').fill('sandiguru1');
  await page.getByLabel('Kode Sekolah').fill('KODE-SEKOLAH-E2E');
  await page.getByRole('button', { name: 'Buat Akun Guru' }).click();
  await page.getByRole('link', { name: 'Bank Soal' }).click();

  await page.getByLabel('Mata pelajaran baru').fill('Matematika');
  await page.getByRole('button', { name: '+ Buat Bank' }).click();
  await expect(page.getByRole('heading', { name: 'Bank Soal Matematika' })).toBeVisible();

  await page.getByRole('button', { name: '+ Tambah Soal' }).click();
  await page.getByLabel('Topik / Bab').fill('Aljabar');
  await page.getByLabel('Pertanyaan').fill('<img src=x onerror=alert(1)> Harga $5 dan $10, hitung $x^2$');
  for (const [letter, value] of [['A', '7'], ['B', '9'], ['C', '11'], ['D', '13']]) await page.getByLabel(`Opsi ${letter}`).fill(value);
  await page.getByLabel('Kunci B').check();
  const png = await page.screenshot({ clip: { x: 0, y: 0, width: 200, height: 100 } });
  await page.locator('[role=dialog] input[type=file]').setInputFiles({ name: 'g.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByRole('dialog').getByAltText('Gambar soal')).toBeVisible();
  await page.getByRole('button', { name: 'Simpan ke Bank Soal' }).click();

  const card = page.getByRole('listitem').filter({ hasText: 'Aljabar' }).first();
  await expect(card).toContainText('<img src=x onerror=alert(1)> Harga $5 dan $10');
  await expect(card.locator('.katex')).toHaveCount(1);
  await expect.poll(() => card.getByAltText('Gambar soal').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);

  await card.getByRole('button', { name: 'Tambah versi serupa' }).click();
  await page.getByLabel('Pertanyaan').fill('Versi kedua');
  await page.getByRole('button', { name: 'Simpan ke Bank Soal' }).click();
  await expect(page.getByText('2 versi')).toHaveCount(2);

  await page.locator('input[type=file]').setInputFiles('e2e/soal.xlsx');
  const preview = page.getByRole('dialog', { name: 'Pratinjau Import Soal' });
  await expect(preview).toContainText('1 soal valid');
  await expect(preview).toContainText('Pilih kunci jawaban A-D.');
  await preview.getByRole('button', { name: 'Impor 1 Soal Valid' }).click();
  await expect(page.getByRole('status')).toHaveText('1 soal diimpor.');
  await page.getByLabel('Filter topik').selectOption('Pecahan');
  await expect(page.getByText('Hasil 1/2 + 1/2')).toBeVisible();
  await expect(page.getByText('Versi kedua')).toHaveCount(0);
  expect(dialogs).toBe(0);
});
