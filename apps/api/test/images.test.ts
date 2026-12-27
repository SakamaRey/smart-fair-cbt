import sharp from 'sharp';
import { beforeEach, expect, test } from 'vitest';
import { app, teacherCookie } from './helpers.ts';
import { resetDb } from './setup.ts';

let cookie: string;
beforeEach(async () => { await resetDb(); cookie = await teacherCookie(); });

const upload = (data: Uint8Array | string, auth = cookie) => {
  const form = new FormData();
  form.set('file', new Blob([data as BlobPart]), 'gambar.png');
  return app.request('/api/teacher/images', { method: 'POST', body: form, headers: { cookie: auth } });
};

test('PNG besar menjadi WebP lebar 1000 dan hanya bisa dibuka setelah masuk', async () => {
  const png = await sharp({ create: { width: 3000, height: 1500, channels: 3, background: '#369' } }).png().toBuffer();
  const res = await upload(png);
  expect(res.status).toBe(201);
  const { image } = (await res.json()) as { image: string };
  const got = await app.request(`/api/images/${image}`, { headers: { cookie } });
  expect(got.headers.get('content-type')).toBe('image/webp');
  const meta = await sharp(Buffer.from(await got.arrayBuffer())).metadata();
  expect([meta.format, meta.width]).toEqual(['webp', 1000]);
  expect((await app.request(`/api/images/${image}`)).status).toBe(401);
});

test('bukan gambar atau SVG ditolak 400', async () => {
  expect((await upload('halo')).status).toBe(400);
  expect((await upload('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>')).status).toBe(400);
});

test('lebih dari 5 MB ditolak 413; nama di luar pola 404', async () => {
  expect((await upload(new Uint8Array(6 * 1024 * 1024))).status).toBe(413);
  expect((await app.request('/api/images/..%2F..%2Fpackage.json', { headers: { cookie } })).status).toBe(404);
});
