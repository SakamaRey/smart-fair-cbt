/** Memanggil API; melempar Error berisi pesan bahasa Indonesia dari server. */
export async function api<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => null);
  if (!res) throw new Error('Tidak bisa terhubung ke server. Periksa koneksi.');
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? 'Terjadi kesalahan.');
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
