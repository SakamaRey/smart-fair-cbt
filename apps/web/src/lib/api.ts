export class ApiError extends Error {
  /** 0 berarti server tidak terjangkau. */
  constructor(message: string, readonly status: number) { super(message); }
}

/** Memanggil API; melempar Error berisi pesan bahasa Indonesia dari server. */
export async function api<T = any>(method: string, path: string, body?: unknown, timeoutMs = 20_000): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    signal: AbortSignal.timeout(timeoutMs), // Wi-Fi lemah bisa membuat permintaan menggantung tanpa gagal
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => null);
  if (!res) throw new ApiError('Tidak bisa terhubung ke server. Periksa koneksi.', 0);
  const data = await res.json().catch(() => null);
  if (res.ok && data === null) throw new ApiError('Koneksi terputus. Coba lagi.', 0);
  if (!res.ok) throw new ApiError(data?.error ?? 'Terjadi kesalahan.', res.status);
  return data as T;
}

/** ID acak per perangkat. crypto.randomUUID tidak ada di HTTP biasa (LAN), jadi pakai getRandomValues. */
export function deviceId(): string {
  let id = '';
  try { id = localStorage.getItem('deviceId') ?? ''; } catch { /* penyimpanan diblokir */ }
  if (!id) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem('deviceId', id); } catch { /* abaikan */ }
  }
  return id;
}
