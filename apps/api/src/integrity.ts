/** Satu kali keluar dari layar ujian. `received` = saat server menerimanya (bisa jauh setelah `at` bila offline). */
export type LeaveEvent = { id: string; at: string; received: string; seconds: number };
export type Level = 'aman' | 'cek' | 'risiko';

const FREE_SHORT_LEAVES = 2; // gangguan tidak sengaja tidak dihukum

export function assess(events: LeaveEvent[], graceSec: number, reviewedAt: Date | null) {
  const counted = events.filter((e) => !reviewedAt || Date.parse(e.received) > +reviewedAt);
  let penalty = 0, short = 0;
  for (const { seconds } of counted) {
    if (seconds > graceSec) penalty += Math.min(30, 12 + Math.floor((seconds - graceSec) / 10));
    else if (++short > FREE_SHORT_LEAVES) penalty += 3;
  }
  const score = Math.max(0, 100 - penalty);
  const level: Level = score >= 90 ? 'aman' : score >= 70 ? 'cek' : 'risiko';
  return { score, level, leaves: counted.length };
}

/** "Chrome • Android" dari user agent; cukup untuk mengenali perangkat di pantauan. */
export function deviceName(ua = '') {
  const browser = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung' : /Firefox|FxiOS/.test(ua) ? 'Firefox'
    : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Browser';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows'
    : /CrOS/.test(ua) ? 'Chromebook' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return os ? `${browser} • ${os}` : browser;
}
