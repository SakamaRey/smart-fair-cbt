import { expect, test, type Browser, type Page } from '@playwright/test';

// Menyiapkan satu sesi lewat API lalu memasukkan satu siswa ke lobby.
async function siapkan(page: Page, browser: Browser, nis: string) {
  page.on('dialog', (d) => d.accept());
  const api = async (method: 'get' | 'post', path: string, data?: object) => (await page.request[method](`/api${path}`, { data })).json();
  await api('post', '/teacher/register', { name: 'Bu Baik', email: `baik${nis}@smpn1.sch.id`, password: 'sandiguru1', signupCode: 'KODE-SEKOLAH-E2E' });
  const kelas = await api('post', '/teacher/classes', { name: `K${nis}` });
  await api('post', '/teacher/students', { nis, name: 'Dina', classId: kelas.id });
  const bank = await api('post', '/teacher/banks', { name: `B${nis}` });
  await api('post', `/teacher/banks/${bank.id}/questions`, { topic: 'T', text: `Himpunan $A=\\{${Array.from({ length: 30 }, (_, i) => i + 1)}\\}$`, options: ['a', 'b', 'c', 'd'], answer: 'A' });
  const groupIds = (await api('get', `/teacher/banks/${bank.id}/questions`)).map((q: any) => q.groupId);
  const exam = await api('post', '/teacher/exams', { name: 'Uji', bankId: bank.id, classIds: [kelas.id], durationMin: 30, groupIds });
  await api('post', `/teacher/exams/${exam.id}/open`, {});
  const { code } = await api('get', `/teacher/exams/${exam.id}`);

  const hp = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const siswa = await hp.newPage();
  await siswa.goto(`/siswa?kode=${code}`);
  await siswa.getByLabel('NIS').fill(nis);
  await siswa.getByLabel('Kata Sandi').fill(nis);
  await siswa.getByRole('button', { name: 'Masuk' }).click();
  await siswa.getByLabel('Kata Sandi Baru').fill('rahasia99');
  await siswa.getByLabel('Ulangi').fill('rahasia99');
  await siswa.getByRole('button', { name: 'Simpan' }).click();
  await siswa.getByRole('button', { name: 'Masuk Lobby' }).click();
  await expect(siswa.getByText('Soal sudah tersimpan di perangkat')).toBeVisible();
  return { api, hp, siswa, id: exam.id as number };
}

const tersimpan = (page: Page) => page.evaluate(() => new Promise<any>((done) => {
  indexedDB.open('cbt').onsuccess = (e: any) => {
    e.target.result.transaction('packages').objectStore('packages').getAll().onsuccess = (r: any) => done(r.target.result[0]);
  };
}));

test('tab kedua tidak menghapus jawaban offline; Back saat offline tidak keluar akun', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const { api, hp, siswa, id } = await siapkan(page, browser, '910001');
  await api('post', `/teacher/exams/${id}/start`, {});
  await expect(siswa.getByText('Soal No. 1 dari 1')).toBeVisible({ timeout: 10_000 });
  expect(await siswa.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  const kedua = await hp.newPage();
  await kedua.goto(`/siswa/lobby?sesi=${id}`);
  await expect(kedua.getByText('Soal No. 1 dari 1')).toBeVisible({ timeout: 10_000 });
  await hp.setOffline(true);
  await kedua.getByRole('button', { name: /^[A-D] a$/ }).click();
  await kedua.getByRole('button', { name: 'Navigasi Soal' }).click();
  await kedua.getByRole('button', { name: 'Kumpulkan Ujian' }).click();
  await kedua.getByRole('button', { name: 'Kumpulkan Sekarang' }).click();
  await expect(kedua.getByText('Mengirim Jawaban')).toBeVisible();
  await siswa.waitForTimeout(7000); // beberapa putaran di tab lama
  const data = await tersimpan(siswa);
  expect(data.submitting).toBe(true);
  expect(Object.values(data.answers)).toHaveLength(1);
  await expect(siswa.getByText('Mengirim Jawaban')).toBeVisible();

  await kedua.close();
  await siswa.goBack();
  await expect(siswa.getByText('belum dikumpulkan')).toBeVisible();
  await expect(siswa.getByText('Tidak ada sambungan')).toBeVisible();
  await hp.setOffline(false);
  await siswa.getByText('belum dikumpulkan').click();
  await expect(siswa.getByText('Ujian Berhasil Dikumpulkan')).toBeVisible({ timeout: 15_000 });
  await hp.close();
});

test('sesi dibatalkan tidak disebut waktu habis', async ({ page, browser }) => {
  const { api, hp, siswa, id } = await siapkan(page, browser, '910002');
  await api('post', `/teacher/exams/${id}/cancel`, {});
  await expect(siswa.getByText('Sesi Dibatalkan')).toBeVisible({ timeout: 10_000 });
  await hp.close();
});
