# Smart & Fair CBT

Aplikasi ujian berbasis web untuk SMP. **Masih dalam pengembangan.**

Sudah ada (Fase 1A): daftar/login guru, kelola kelas dan siswa (termasuk impor Excel), login siswa dengan NIS, wajib ganti sandi, kunci setelah 5 kali salah, dan satu akun satu perangkat.
Belum ada: bank soal, sesi ujian, layar ujian, pengawasan, dan laporan.

## Menjalankan
Butuh Node.js 22+, pnpm 10, dan Docker (atau PostgreSQL 16 sendiri).

```sh
pnpm install
docker compose up -d          # database
cp .env.example .env          # lalu ganti TEACHER_SIGNUP_CODE
pnpm db:migrate
pnpm build
pnpm start                    # buka http://localhost:3000
```

Mode pengembangan: `pnpm dev`, lalu buka http://localhost:5173.

## Akun
- **Guru:** buka "Guru" > "Daftar". Perlu kode sekolah (`TEACHER_SIGNUP_CODE`, minimal 12 karakter). Setelah 10 kali gagal dari satu alamat IP, harus menunggu 5 menit.
- **Siswa:** dibuat guru di "Kelas & Siswa". Sandi pertama sama dengan NIS.
- **Excel siswa (.xlsx):** baris pertama berisi `NIS`, `Nama`, `Kelas`. Kolom NIS harus berformat Teks (sel angka ditolak, supaya angka 0 di depan tidak hilang). Pakai template di halaman Kelas & Siswa.
- **Akun terkunci:** terbuka sendiri setelah 5 menit, atau lewat "Reset Sesi".

## Tes
```sh
docker compose exec db createdb -U postgres cbt_test
docker compose exec db createdb -U postgres cbt_e2e
pnpm test     # tes server
pnpm e2e      # tes di browser, butuh Google Chrome
```
Tes **menghapus isi** database tes. Jangan arahkan ke database asli.

## Sebelum dipakai di sekolah
Pakai HTTPS (lalu set `COOKIE_SECURE=true`). Tanpa HTTPS, kata sandi terkirim tanpa enkripsi.
