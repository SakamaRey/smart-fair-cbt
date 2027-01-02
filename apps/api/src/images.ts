import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Hono } from 'hono';
import sharp from 'sharp';
import type { Db } from './db/client.ts';
import { fail, signedIn, requireTeacher, type Config, type Env } from './http.ts';

export const IMAGE_NAME = /^[0-9a-f-]{36}\.webp$/;
export const MAX_UPLOAD = 5 * 1024 * 1024;

async function toWebp(data: Buffer) {
  try {
    const source = sharp(data, { limitInputPixels: 40_000_000 });
    if (!['jpeg', 'png', 'webp'].includes((await source.metadata()).format ?? '')) throw new Error();
    let out = Buffer.alloc(0);
    for (const quality of [80, 65, 50]) {
      out = await sharp(data).rotate().resize({ width: 1000, withoutEnlargement: true }).webp({ quality }).toBuffer();
      if (out.length <= 150 * 1024) break;
    }
    return out;
  } catch {
    fail(400, 'File harus berupa gambar JPG, PNG, atau WebP.');
  }
}

export function imageRoutes(db: Db, config: Config) {
  const app = new Hono<Env>();

  app.post('/teacher/images', signedIn(db), requireTeacher, async (c) => {
    const { file } = await c.req.parseBody().catch(() => fail(400, 'Data unggahan tidak valid.'));
    if (!(file instanceof File)) fail(400, 'Pilih file gambar.');
    const webp = await toWebp(Buffer.from(await file.arrayBuffer()));
    const image = `${randomUUID()}.webp`;
    await mkdir(config.uploadDir, { recursive: true });
    await writeFile(join(config.uploadDir, image), webp);
    return c.json({ image }, 201);
  });

  app.get('/images/:name', signedIn(db), async (c) => {
    const name = c.req.param('name');
    const data = IMAGE_NAME.test(name) ? await readFile(join(config.uploadDir, name)).catch(() => null) : null;
    if (!data) fail(404, 'Gambar tidak ditemukan.');
    return c.body(new Uint8Array(data), 200, { 'content-type': 'image/webp', 'cache-control': 'private, max-age=86400' });
  });

  return app;
}
