# Pijar API

Backend untuk [aplikasi Android Pijar](https://github.com/Piijarr/Pijar-FE). Layanan ini menyediakan katalog film, jadwal tayang dalam WIB, reservasi sofa untuk dua orang, dan riwayat e-tiket per akun.

[Status layanan](https://pijar-be.yanzz.dev/health) · [Katalog contoh](https://pijar-be.yanzz.dev/api/v1/catalog) · [GitHub Actions](https://github.com/Piijarr/Pijar-BE/actions/workflows/backend.yml)

**Semua pembayaran adalah simulasi.** Klien hanya mengirim pilihan `SALDO` atau `DEBIT`. Server menetapkan harga dan biaya layanan. Tidak ada koneksi ke bank atau penyimpanan nomor kartu. QR bertanda `PIJAR:DEMO:` tidak berlaku di bioskop.

## Menjalankan secara lokal

Gunakan Node.js 24 dan PostgreSQL 16. Salin [.env.example](.env.example) menjadi `.env`, lalu sesuaikan tiga variabel berikut.

| Variabel | Nilai yang dibutuhkan |
| --- | --- |
| `DATABASE_URL` | URL koneksi PostgreSQL pengembangan |
| `FIREBASE_PROJECT_ID` | ID proyek Firebase yang sama dengan klien Android |
| `PORT` | Port HTTP, secara bawaan `3000` |

```sh
npm ci
npm run build
npm run migrate
npm run dev
```

`npm run build` membuat Prisma Client dan mengompilasi TypeScript. Gunakan `npm start` untuk menjalankan hasil kompilasi. Express 5 melayani HTTP dan Socket.IO melalui port yang sama.

## Reservasi dan tiket

Semua jalur di tabel ini memakai awalan `/api/v1`. Untuk rute akun, kirim token ID Firebase melalui header `Authorization: Bearer <ID_TOKEN>`. Firebase Admin memverifikasi identitas dan metode masuk. Server menentukan pemilik pesanan dari token tersebut.

| Metode dan jalur | Akses | Fungsi |
| --- | --- | --- |
| `GET /catalog` | Publik | Film, bioskop, harga, waktu server, dan jadwal enam hari |
| `GET /shows/:show/seats` | Publik | Kode sofa yang sedang ditahan atau telah dibayar |
| `POST /bookings` | Akun | Kirim `show`, `sofa`, dan UUID `key` untuk menahan sofa selama lima menit |
| `DELETE /bookings/:id` | Pemilik | Batalkan reservasi yang belum dibayar |
| `POST /bookings/:id/simulate` | Pemilik | Konfirmasi dengan `{"method":"SALDO"}` atau `{"method":"DEBIT"}` |
| `GET /tickets` | Akun | Pesanan yang masih aktif dan tiket milik akun tersebut |

Sofa `C3` mencakup kursi C3 dan C4. Satu akun dapat menahan satu sofa pada satu waktu. Jika respons pemesanan terputus, kirim ulang permintaan dengan `key` yang sama. Konfirmasi ulang pesanan yang sudah dibayar mengembalikan tiket semula.

[Indeks unik parsial PostgreSQL](prisma/migrations/20270101000000_init/migration.sql) menjaga agar satu sofa pada satu jam tayang hanya bisa dimiliki satu pesanan aktif. Klien Socket.IO memakai transport `websocket` dengan parameter `show`. Saat menerima `seats:changed`, ambil kembali denah dari API. Peristiwa tersebut hanya memuat ID jadwal.

## Pengujian

Gunakan database tersendiri dengan nama berakhiran `_test`. Arahkan `DATABASE_URL` ke database itu sebelum menjalankan migrasi dan tes.

```sh
npm run lint
npm run typecheck
npm run migrate
npm test
```

[Tes integrasi](tests/api.test.ts) memakai PostgreSQL dan dua identitas uji untuk memeriksa perebutan sofa, hak akses tiket, pengulangan pembayaran, pembatalan, kedaluwarsa, dan pembaruan WebSocket. Identitas uji hanya digunakan di proses tes.

## Deployment

[Workflow API](.github/workflows/backend.yml) menguji pull request dan push ke `main`. Setelah tes lulus di `main`, workflow meminta Coolify membangun [Dockerfile](Dockerfile) dari root repo, lalu memeriksa revisi di `/health`. Kolom `revision` memuat 12 karakter awal commit saat `SOURCE_COMMIT` tersedia.

GitHub Actions menyimpan `COOLIFY_WEBHOOK` dan `COOLIFY_DEPLOY_TOKEN` dengan akses deploy khusus aplikasi Pijar. Konfigurasi database produksi hanya tersedia di Coolify. Kontainer menjalankan migrasi sebelum memulai API.
