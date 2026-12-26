import { defineConfig } from '@playwright/test';

// Memakai database khusus tes. Isinya DIHAPUS setiap kali tes dijalankan.
const db = process.env.E2E_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/cbt_e2e';

export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  use: { baseURL: 'http://localhost:3100', channel: 'chrome' },
  webServer: {
    command: 'pnpm --filter api exec tsx test/e2e-reset.ts && pnpm build && pnpm --filter api start',
    url: 'http://localhost:3100/api/health',
    env: { DATABASE_URL: db, TEST_DATABASE_URL: db, TEACHER_SIGNUP_CODE: 'KODE-SEKOLAH-E2E', PORT: '3100' },
    timeout: 120_000,
  },
});
