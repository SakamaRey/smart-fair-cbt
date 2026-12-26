import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import type { Db } from './db/client.ts';
import type { Config } from './http.ts';
import { authRoutes } from './routes/auth.ts';
import { teacherRoutes } from './routes/teacher.ts';

export function createApp(db: Db, config: Config) {
  const app = new Hono();
  app.use('*', bodyLimit({ maxSize: 1024 * 1024 }));
  app.get('/api/health', (c) => c.json({ ok: true }));
  app.route('/api', authRoutes(db, config)); // daftar dulu: rute masuk tidak boleh kena penjaga guru
  app.route('/api/teacher', teacherRoutes(db));
  app.all('/api/*', (c) => c.json({ error: 'Alamat tidak ditemukan.' }, 404));

  // Hasil build web (satu proses saja, praktis untuk server sekolah)
  const web = relative(process.cwd(), fileURLToPath(new URL('../../web/build', import.meta.url)));
  app.use('*', serveStatic({ root: web }));
  app.get('*', serveStatic({ path: `${web}/index.html` }));

  app.onError((err, c) => {
    if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
    console.error(err);
    return c.json({ error: 'Terjadi kesalahan di server.' }, 500);
  });
  return app;
}
