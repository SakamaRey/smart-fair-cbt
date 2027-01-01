import { expect, test } from '@playwright/test';

test('guru membuat sesi, siswa masuk lewat QR, soal tetap ada saat offline', async ({ page, browser }) => {
  test.setTimeout(90_000);
  page.on('dialog', (d) => d.accept());
  await page.goto('/');
  const api = async (path: string, data: object) => (await page.request.post(`/api${path}`, { data })).json();
  await api('/teacher/register', { name: 'Bu Ujian', email: 'ujian@smpn1.sch.id', password: 'sandiguru1', signupCode: 'KODE-SEKOLAH-E2E' });
  const kelas = await api('/teacher/classes', { name: '7Z' });
  await api('/teacher/students', { nis: '900001', name: 'Citra', classId: kelas.id });
  const bank = await api('/teacher/banks', { name: 'IPS' });
  for (const n of [1, 2]) await api(`/teacher/banks/${bank.id}/questions`, { topic: 'Peta', text: `Soal peta ${n}`, options: ['a', 'b', 'c', 'd'], answer: 'A' });

  await page.goto('/guru/sesi/baru');
  await page.getByLabel('Nama Ujian').fill('Ulangan IPS');
  await page.getByLabel('Bank Soal').selectOption({ label: 'IPS' });
  await page.getByLabel(/7Z/).check();
  await page.getByRole('button', { name: 'Pilih semua' }).click();
  await page.getByLabel('Jeda toleransi').fill('5');
  await page.getByRole('button', { name: 'Simpan Sesi' }).click();
  await page.getByRole('button', { name: 'Buka Lobby' }).click();
  await expect(page.getByTestId('status')).toHaveText('Lobby dibuka');
  const code = (await page.getByTestId('code').textContent())!;

  const hp = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const siswa = await hp.newPage();
  await siswa.goto(`/siswa?kode=${code}`);
  await siswa.getByLabel('NIS').fill('900001');
  await siswa.getByLabel('Kata Sandi').fill('900001');
  await siswa.getByRole('button', { name: 'Masuk' }).click();
  await siswa.getByLabel('Kata Sandi Baru').fill('rahasia99');
  await siswa.getByLabel('Ulangi').fill('rahasia99');
  await siswa.getByRole('button', { name: 'Simpan' }).click();
  await expect(siswa.getByLabel('Kode sesi')).toHaveValue(code);
  await siswa.getByRole('button', { name: 'Masuk Lobby' }).click();
  await expect(siswa.getByText('Soal sudah tersimpan di perangkat')).toBeVisible();
  expect(await siswa.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await expect(page.getByText('Siswa masuk: 1 / 1')).toBeVisible();
  await expect(page.getByText('Soal tersimpan: 1')).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Mulai Ujian' }).click();
  await expect(siswa.getByText('Soal No. 1 dari 2')).toBeVisible({ timeout: 10_000 });
  expect(await siswa.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await siswa.getByRole('button', { name: 'A a' }).or(siswa.getByRole('button', { name: /^[A-D] a$/ })).click();
  await expect(siswa.getByTestId('kirim')).toHaveText('Tersimpan otomatis');
  await expect(page.getByRole('cell', { name: '1 / 2' })).toBeVisible({ timeout: 10_000 });

  // Memuat ulang bukan keluar. Back lalu maju lagi tidak boleh menghapus jawaban atau menambah catatan.
  await siswa.reload();
  await expect(siswa.getByText('Soal No. 1 dari 2')).toBeVisible();
  await expect(siswa.getByRole('alertdialog')).toHaveCount(0);

  // Keluar layar lebih lama dari toleransi: siswa diperingatkan, pengawas melihat catatannya.
  const tampak = (state: string) => siswa.evaluate((s) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
  await tampak('hidden');
  const dialog = siswa.getByRole('alertdialog');
  await expect(dialog).toContainText('detik');
  await expect(page.getByRole('cell', { name: '88 • Perlu Dicek' })).toBeVisible({ timeout: 15_000 });
  await tampak('visible');
  await expect(dialog).toContainText('Melewati jeda toleransi');
  await siswa.getByRole('button', { name: 'Kembali ke Ujian' }).click();
  await expect(page.getByRole('cell', { name: '88 • Perlu Dicek' })).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Citra' }).click();
  await expect(page.getByLabel('Rincian siswa')).toContainText('lewat toleransi');
  await page.screenshot({ path: '/tmp/monitor.png' });
  await page.getByRole('button', { name: 'Kirim Peringatan' }).click();
  await expect(dialog).toContainText('Peringatan dari Pengawas', { timeout: 10_000 });
  await siswa.screenshot({ path: '/tmp/warn.png' });
  await siswa.getByRole('button', { name: 'Mengerti' }).click();
  await page.getByRole('button', { name: 'Tandai Aman' }).click();
  await expect(page.getByRole('cell', { name: '100 • Aman' })).toBeVisible();

  // Back lalu maju, kemudian offline: timer halaman lama tidak boleh menimpa jawaban baru.
  await siswa.goBack();
  await expect(siswa.getByLabel('Kode sesi')).toBeVisible();
  await siswa.goForward();
  await expect(siswa.getByText('Soal No. 1 dari 2')).toBeVisible();
  await hp.setOffline(true);
  await siswa.getByRole('button', { name: /^[A-D] c$/ }).click();
  await siswa.waitForTimeout(7000);
  const tersimpan = () => siswa.evaluate(() => new Promise<number[]>((done) => {
    indexedDB.open('cbt').onsuccess = (open) => {
      const all = (open.target as IDBOpenDBRequest).result.transaction('packages').objectStore('packages').getAll();
      all.onsuccess = () => done(Object.values(all.result.at(-1).answers as Record<string, { c: number; sent: boolean }>).filter((a) => !a.sent).map((a) => a.c));
    };
  }));
  expect(await tersimpan()).toHaveLength(1);
  await hp.setOffline(false);
  await expect(siswa.getByTestId('kirim')).toHaveText('Tersimpan otomatis', { timeout: 10_000 });
  await siswa.getByRole('button', { name: /^[A-D] a$/ }).click();
  await expect(siswa.getByTestId('kirim')).toHaveText('Tersimpan otomatis');

  // Jam HP melompat maju saat tersambung: tidak boleh langsung mengumpulkan. Dimundurkan: waktu tidak bertambah.
  await siswa.evaluate(() => { const real = Date.now; (window as any).realNow = real; Date.now = () => real() + 2 * 3600_000; });
  await siswa.waitForTimeout(5000);
  await expect(siswa.getByText('Soal No. 1 dari 2')).toBeVisible();
  await siswa.evaluate(() => { const real = (window as any).realNow; Date.now = () => real() - 3 * 3600_000; });
  await siswa.waitForTimeout(1500);
  await expect(siswa.getByTestId('waktu')).toHaveText(/^00:/);
  await siswa.evaluate(() => (Date.now = (window as any).realNow));

  // Offline: muat ulang tetap bisa mengerjakan, jawaban tersimpan.
  await siswa.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await hp.setOffline(true);
  await siswa.reload();
  await expect(siswa.getByTestId('koneksi')).toContainText('Offline');
  await expect(siswa.getByRole('button', { name: /^[A-D] a$/ })).toHaveAttribute('aria-pressed', 'true');
  await siswa.getByRole('button', { name: 'Berikutnya' }).click();
  await siswa.getByRole('button', { name: /^[A-D] b$/ }).click();
  await siswa.getByLabel('Ragu-ragu').check();
  await expect(siswa.getByTestId('kirim')).toContainText('menunggu');

  await siswa.getByRole('button', { name: 'Navigasi Soal' }).click();
  await siswa.getByRole('button', { name: 'Kumpulkan Ujian' }).click();
  await siswa.getByRole('button', { name: 'Kumpulkan Sekarang' }).click();
  await expect(siswa.getByRole('status')).toContainText('akan terkirim otomatis');
  await siswa.reload();
  await expect(siswa.getByRole('status')).toContainText('akan terkirim otomatis');
  await hp.setOffline(false);
  await expect(siswa.getByTestId('nilai')).toHaveText('50 / 100', { timeout: 15_000 });
  await expect(page.getByRole('cell', { name: 'Dikumpulkan' })).toBeVisible({ timeout: 10_000 });

  // Sudah mengumpulkan: boleh keluar walau ujian masih berlangsung.
  await siswa.getByRole('link', { name: 'Kembali ke Halaman Awal' }).click();
  await siswa.getByRole('button', { name: 'Keluar' }).click();
  await expect(siswa.getByLabel('NIS')).toBeVisible();

  const unduhan = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Unduh Nilai (CSV)' }).click();
  expect((await unduhan).suggestedFilename()).toBe('Nilai Ulangan IPS.csv');

  await page.getByRole('button', { name: 'Akhiri Ujian' }).click();
  await expect(page.getByTestId('status')).toHaveText('Selesai');

  await page.getByRole('link', { name: 'Lihat Laporan' }).click();
  await expect(page.getByTestId('rata')).toHaveText('50');
  await page.getByLabel('Tampilkan semua soal').check();
  await expect(page.getByText(/rata-rata \d\d:\d\d/)).toHaveCount(2); // termasuk yang dijawab sekejap
  await page.screenshot({ path: '/tmp/report.png', fullPage: true });
  const laporan = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Ekspor Excel' }).click();
  expect((await laporan).suggestedFilename()).toBe('Laporan Ulangan IPS.csv');
  await page.getByRole('link', { name: 'Buat Sesi Remedial' }).click();
  await expect(page.getByLabel('Nama Ujian')).toHaveValue('Remedial Peta');
  await expect(page.getByText('2 soal dipilih')).toBeVisible();
});
