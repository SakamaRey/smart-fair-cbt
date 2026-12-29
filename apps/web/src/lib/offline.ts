import { gcm } from '@noble/ciphers/aes.js';
import Dexie, { type Table } from 'dexie';

export type Saved = {
  examId: number; nis: string; name: string; bankName: string; count: number; paperId: string; iv: string; data: string;
  key?: string; deadline?: number;
};
export type Paper = { questions: { id: number; text: string; options: string[]; image: string | null }[] };

const db = new Dexie('cbt') as Dexie & { packages: Table<Saved, [number, string]> };
db.version(1).stores({ packages: '[examId+nis]' });
export const packages = db.packages;

const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

// Web Crypto tidak ada di HTTP biasa (LAN sekolah), jadi dekripsi memakai @noble/ciphers.
export function open(saved: Saved): Paper {
  const plain = gcm(bytes(saved.key!), bytes(saved.iv)).decrypt(bytes(saved.data));
  return JSON.parse(new TextDecoder().decode(plain));
}
