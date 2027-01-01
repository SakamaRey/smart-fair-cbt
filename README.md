# Smart & Fair CBT

Aplikasi ujian berbasis web untuk SMP. **Masih dalam pengembangan.**

Sudah ada (Fase 1A-1B): bank soal per mata pelajaran (pilihan ganda, gambar, rumus, versi serupa, impor Excel), daftar/login guru, kelola kelas dan siswa (termasuk impor Excel), login siswa dengan NIS, wajib ganti sandi, kunci setelah 5 kali salah, dan satu akun satu perangkat.
Sesi ujian (kode dan QR, lobby siswa, unduhan soal terenkripsi) juga sudah ada.
Layar ujian, pengumpulan jawaban, nilai otomatis, dan unduhan nilai (CSV) juga sudah ada.
Pengawasan (catatan keluar layar dan pantauan pengawas) juga sudah ada.
Laporan diagnostik pascaujian juga sudah ada.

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

## Bank soal
Tiap mata pelajaran punya bank sendiri. Semua guru bisa melihatnya (termasuk kunci); hanya pembuat soal yang bisa mengubah. Impor memakai template di halaman Bank Soal. Kolom `Kelompok` hanya untuk soal kembar: baris dengan isi yang sama menjadi satu nomor ujian (bisa dibatalkan lewat "Jadikan nomor terpisah"). Rumus ditulis di antara tanda `$`.

Gambar tersimpan di folder `uploads/` (atau `UPLOAD_DIR`). **Cadangkan folder ini bersama database.**

Sesudah mengambil kode baru: `pnpm install && pnpm db:migrate && pnpm build`.

## Sesi ujian
1. Guru: **Sesi Ujian** > **Buat Sesi**, lalu **Buka Lobby**. Siswa memindai QR atau mengetik kode.
2. Setelah siswa masuk dan soal terunduh, tekan **Mulai Ujian**.

Agar QR bisa dipindai HP, buka halaman guru lewat alamat IP komputer server (mis. `http://192.168.1.10:3000`), bukan `localhost`.

**Offline:** soal tersimpan di perangkat sejak di lobby, tetapi saat ujian dimulai perangkat harus tersambung sebentar untuk menerima kunci pembuka. Di HTTP biasa, jangan tutup atau muat ulang halaman saat sinyal putus. Di HTTPS, halaman bisa dibuka lagi.

## Pengerjaan dan nilai
- Jawaban disimpan di perangkat setiap kali dipilih, lalu dikirim otomatis. Saat waktu habis, jawaban dikumpulkan sendiri.
- Server menerima kiriman sampai **10 menit** sesudah ujian berakhir. Lewat dari itu, guru menekan **Izinkan susulan** (15 menit) pada nama siswa, lalu siswa membuka halaman ujiannya lagi.
- Nilai = benar / jumlah soal × 100, dihitung di server. Guru memilih saat membuat sesi apakah siswa melihatnya.
- Menghapus siswa tidak menghapus nilai ujiannya.

## Pengawasan
- Pindah aplikasi atau tab saat ujian dicatat. Tidak ada auto-submit. Keluar kurang dari 2 detik diabaikan.
- Jeda toleransi diatur per sesi (bawaan 10 detik). Dua kali keluar singkat tidak mengurangi skor.
- Pembuat sesi melihat skor **Aman / Perlu Dicek / Risiko Tinggi**, riwayat, serta tombol **Tandai Aman** dan **Kirim Peringatan**.
- Mengunci layar HP atau menerima telepon juga tercatat. Browser tidak bisa mencegah screenshot, split screen, atau HP kedua, jadi skor hanya petunjuk, bukan bukti.

## Laporan
Menu **Laporan** (hanya pembuat sesi, sesudah ujian berakhir): rata-rata, ketuntasan KKM per topik, soal yang perlu ditinjau, siswa yang diduga asal tebak, cetak ke PDF, dan ekspor CSV. Label pada soal dan siswa adalah petunjuk untuk diperiksa guru, bukan vonis.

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
