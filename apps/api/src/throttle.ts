import { getConnInfo } from '@hono/node-server/conninfo';
import type { MiddlewareHandler } from 'hono';
import { fail } from './http.ts';

const MAX_FAILS = 10;
const WINDOW_MS = 5 * 60_000;

/** Membatasi percobaan gagal per alamat IP. Disimpan di memori: cukup untuk satu proses server. */
export function throttle(): MiddlewareHandler {
  const fails = new Map<string, { count: number; until: number }>();
  return async (c, next) => {
    let ip = 'lokal';
    try { ip = getConnInfo(c).remote.address ?? ip; } catch { /* tes tanpa socket */ }
    const now = Date.now();
    let entry = fails.get(ip);
    if (!entry || entry.until <= now) fails.set(ip, (entry = { count: 0, until: now + WINDOW_MS }));
    if (entry.count >= MAX_FAILS) fail(429, 'Terlalu banyak percobaan gagal. Coba lagi dalam 5 menit.');
    // Dihitung sebelum diproses, supaya permintaan serentak tidak lolos.
    entry.count++;
    await next();
    if (c.res.status !== 401 && c.res.status !== 403) entry.count--;
  };
}
