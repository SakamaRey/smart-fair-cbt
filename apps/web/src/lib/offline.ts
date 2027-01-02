import { gcm } from '@noble/ciphers/aes.js';
import Dexie, { type Table } from 'dexie';

export type Answer = { c: number | null; doubt: boolean; rev: number; sent: boolean };
export type Score = { value: number; correct: number; total: number };
export type Leave = { id: string; at: number; seconds: number; sent: boolean };
export type Saved = {
  examId: number; nis: string; name: string; bankName: string; count: number; paperId: string; iv: string; data: string;
  key?: string; deadline?: number;
  student?: { name: string; className: string };
  answers?: Record<number, Answer>;
  submitting?: boolean; // tombol Kumpulkan ditekan atau waktu habis: jawaban terkunci
  auto?: boolean; // terkunci karena waktu habis, bukan karena tombol
  seen?: number; // jam terakhir yang diketahui, supaya jam HP yang dimundurkan tidak menambah waktu
  times?: Record<number, number>; // detik soal tampil di layar
  events?: Leave[]; // keluar dari layar ujian
  warnAck?: string; // peringatan pengawas yang sudah dibaca
  submitted?: boolean; // sudah dipastikan diterima server
  score?: Score;
};
export type Paper = { questions: { id: number; topic?: string; text: string; options: string[]; image: string | null }[] };

const db = new Dexie('cbt') as Dexie & { packages: Table<Saved, [number, string]> };
db.version(1).stores({ packages: '[examId+nis]' });
export const packages = db.packages;

/** Menggabungkan isi perangkat ke salinan tab ini, supaya tab lain tidak tertimpa. */
function combine(mine: Saved, disk: Saved) {
  mine.answers ??= {};
  const answers = mine.answers; // dibaca ulang: hasil `??=` bukan proxy reaktif
  for (const [q, a] of Object.entries(disk.answers ?? {})) {
    const have = answers[Number(q)];
    if (!have || a.rev > have.rev) answers[Number(q)] = a;
    else if (a.rev === have.rev && a.sent) have.sent = true;
  }
  mine.events ??= [];
  const events = mine.events;
  for (const e of disk.events ?? []) {
    const have = events.find((x) => x.id === e.id);
    if (!have) events.push(e);
    else if (e.seconds > have.seconds) Object.assign(have, e);
    else if (e.seconds === have.seconds && e.sent) have.sent = true;
  }
  mine.times ??= {};
  const times = mine.times;
  for (const [q, s] of Object.entries(disk.times ?? {})) times[Number(q)] = Math.max(times[Number(q)] ?? 0, s);
  // Tombol Kumpulkan dari tab mana pun mengunci. Kunci karena waktu habis tidak ditularkan:
  // tiap tab menghitungnya sendiri dan server bisa membukanya lagi.
  if (disk.submitting && !disk.auto) { mine.submitting = true; mine.auto = false; }
  if (disk.submitted) { mine.submitted = mine.submitting = true; mine.score ??= disk.score; }
  mine.key ??= disk.key;
  mine.deadline ??= disk.deadline;
  mine.warnAck ??= disk.warnAck;
  mine.seen = Math.max(mine.seen ?? 0, disk.seen ?? 0);
}

/** Baca, gabung, tulis dalam satu transaksi. `copy` mengubah proxy Svelte menjadi data biasa. */
export const save = (mine: Saved, copy: () => Saved) => db.transaction('rw', packages, async () => {
  const disk = await packages.get([mine.examId, mine.nis]);
  if (disk && disk.paperId === mine.paperId) combine(mine, disk);
  await packages.put(copy());
});

const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

// Web Crypto tidak ada di HTTP biasa (LAN sekolah), jadi dekripsi memakai @noble/ciphers.
export function open(saved: Saved): Paper {
  const plain = gcm(bytes(saved.key!), bytes(saved.iv)).decrypt(bytes(saved.data));
  return JSON.parse(new TextDecoder().decode(plain));
}
