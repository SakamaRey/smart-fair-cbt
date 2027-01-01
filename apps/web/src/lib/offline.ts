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

const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

// Web Crypto tidak ada di HTTP biasa (LAN sekolah), jadi dekripsi memakai @noble/ciphers.
export function open(saved: Saved): Paper {
  const plain = gcm(bytes(saved.key!), bytes(saved.iv)).decrypt(bytes(saved.data));
  return JSON.parse(new TextDecoder().decode(plain));
}
