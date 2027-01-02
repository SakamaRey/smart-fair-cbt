import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { connect } from './db/client.ts';

const { DATABASE_URL, TEACHER_SIGNUP_CODE, COOKIE_SECURE, PORT = '3000' } = process.env;
if (!DATABASE_URL || !TEACHER_SIGNUP_CODE || TEACHER_SIGNUP_CODE === 'ganti-kode-ini' || TEACHER_SIGNUP_CODE.length < 12) {
  throw new Error('Isi DATABASE_URL dan TEACHER_SIGNUP_CODE (minimal 12 karakter, bukan nilai contoh) di file .env.');
}
const app = createApp(connect(DATABASE_URL), {
  signupCode: TEACHER_SIGNUP_CODE, cookieSecure: COOKIE_SECURE === 'true',
  // Alamat relatif dihitung dari folder utama proyek, sama seperti bawaannya.
  uploadDir: resolve(fileURLToPath(new URL('../../..', import.meta.url)), process.env.UPLOAD_DIR || 'uploads'),
});
serve({ fetch: app.fetch, port: Number(PORT) }, () => console.log(`API di http://localhost:${PORT}`));
