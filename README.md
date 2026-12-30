# paylo — Website Kasir

Aplikasi kasir (POS) sederhana **tanpa login** untuk usaha makanan & minuman. Pilih menu, atur jumlah, pilih metode pembayaran, cetak struk, lalu pantau laporan keuangan bulanan lengkap dengan grafik.

Dibangun dengan **Node.js + Express 5 + PostgreSQL** dan frontend vanilla JavaScript (tanpa framework/build step, tanpa CDN).

## Fitur

- **Kasir**
  - Daftar menu bergaya kartu kaca (*glassmorphism*) yang tampak melayang, dengan **cover gambar 4:3** di bagian atas kartu (menu tanpa gambar memakai ikon kategori sebagai fallback) dan chip kategori.
  - Tab **Semua** selalu memisahkan seksi **Makanan** dan **Minuman** dengan judul, garis pembatas, dan jumlah menu — termasuk saat mencari; seksi yang kosong disembunyikan. Filter Makanan / Minuman menampilkan satu grid datar.
  - **Stepper jumlah langsung di kartu menu**: saat item belum dipesan tampil tombol `+`; setelah dipesan berubah menjadi `− [jumlah] +` yang bisa mengurangi sampai 0 (item dihapus dari pesanan). Sinkron dengan panel keranjang.
  - Pencarian nama menu dan ringkasan omzet & jumlah transaksi hari ini.
  - Metode pembayaran: **Tunai**, **QRIS**, **Debit/Kartu**, **E-Wallet**.
  - Khusus Tunai: input uang diterima (format ribuan otomatis), chip saran nominal (uang pas / pembulatan), hitung **kembalian**, dan tombol bayar nonaktif bila uang kurang.
  - Modal struk setelah pembayaran berhasil + tombol **Cetak struk** (layout khusus printer 72 mm).
  - Tampilan mobile: keranjang menjadi bottom sheet dengan tombol pesanan mengambang.
- **Kelola Menu**
  - Tambah, edit, hapus menu, serta ubah ketersediaan (Tersedia / Habis) langsung dari tabel.
  - **Gambar menu opsional** yang diunggah dari perangkat (JPG, PNG, atau WebP). Gambar dikompres otomatis di browser (sisi terpanjang maks. 1200 px, WebP) lalu disimpan sebagai file di server pada `public/uploads/menus/`, sehingga tidak bergantung layanan luar. Tersedia pratinjau, ganti gambar, dan hapus gambar di form; tabel menampilkan thumbnail gambar (atau ikon kategori bila kosong).
  - Menu berstatus Habis tidak muncul di halaman kasir.
  - Validasi di form dan di server (nama, kategori, harga, gambar).
- **Riwayat**
  - Daftar transaksi per tanggal (pilih tanggal atau tombol "Hari Ini") beserta ringkasan omzet & item terjual.
  - Lihat detail/struk tiap transaksi.
- **Laporan Bulanan**
  - Pilih bulan (navigasi bulan sebelumnya/berikutnya atau input bulan).
  - KPI: total omzet, jumlah transaksi, rata-rata per transaksi, item terjual.
  - Grafik pendapatan harian selama sebulan dengan tooltip & penanda hari puncak.
  - Rincian omzet per metode pembayaran (jumlah transaksi & persentase).
  - 5 menu terlaris.
  - Tabel seluruh transaksi pada bulan tersebut + detail struk.
- **Tanpa pajak (PPN) dan tanpa diskon** — total = jumlah harga × kuantitas.
- Menu contoh (10 makanan, 10 minuman) otomatis diisi saat tabel `menus` masih kosong.

## Teknologi

- Node.js (diuji dengan v24) + Express 5
- PostgreSQL (diuji dengan PostgreSQL 18) + driver `pg`
- `dotenv` untuk konfigurasi
- Frontend: HTML, CSS, JavaScript ES modules murni (hash routing: `#/kasir`, `#/riwayat`, `#/menu`, `#/laporan`)

## Prasyarat

- Node.js 18+ dan npm
- PostgreSQL yang sedang berjalan (service `postgresql-x64-18` di Windows) dengan database `db_kasir` yang sudah dibuat:

```sql
CREATE DATABASE db_kasir;
```

Tabel (`menus`, `transactions`, `transaction_items`) dan seed menu dibuat otomatis oleh aplikasi saat pertama kali dijalankan. Database lama yang dibuat sebelum fitur gambar menu otomatis mendapat kolom `menus.image_url` saat server start (tanpa kehilangan data).

## Konfigurasi

Salin `.env.example` menjadi `.env`, lalu sesuaikan:

```env
PORT=3000
PGHOST=localhost
PGPORT=5432
PGUSER=postgres
PGPASSWORD=password_postgres_anda
PGDATABASE=db_kasir
```

## Menjalankan

```bash
npm install
npm start
```

Buka **http://localhost:3000** di browser.

Mode pengembangan (server restart otomatis saat file berubah):

```bash
npm run dev
```

## Struktur Folder

```
.
├── .env                   # konfigurasi lokal (tidak di-commit)
├── .env.example
├── package.json
├── README.md
├── src/
│   ├── db.js              # koneksi pool, skema tabel, seed menu, helper transaksi DB
│   └── server.js          # REST API, validasi, server static
└── public/
    ├── index.html         # kerangka aplikasi (sidebar, topbar, view, modal, toast, area cetak)
    ├── css/
    │   └── styles.css     # seluruh gaya, responsif, dan aturan @media print
    ├── uploads/
    │   └── menus/         # file gambar menu hasil unggahan (dibuat otomatis, tidak di-commit)
    └── js/
        ├── app.js         # router hash, buka/tutup sidebar mobile, judul halaman
        ├── api.js         # wrapper fetch untuk API
        ├── utils.js       # format rupiah/tanggal, ikon SVG, konstanta pembayaran
        ├── components/
        │   ├── modal.js
        │   ├── toast.js
        │   ├── receipt.js            # tampilan struk, modal struk, cetak
        │   └── transactions-table.js # tabel transaksi bersama
        └── views/
            ├── kasir.js
            ├── riwayat.js
            ├── menu.js
            └── laporan.js
```

## API

Semua endpoint mengembalikan JSON. Error dikembalikan dengan bentuk `{ "error": "pesan" }`.

| Method | Endpoint | Keterangan |
| --- | --- | --- |
| GET | `/api/health` | Cek koneksi server & database |
| GET | `/api/menus?available=true` | Daftar menu (opsional hanya yang tersedia) |
| POST | `/api/menus` | Tambah menu `{ name, category, price, is_available?, image? }` |
| PUT | `/api/menus/:id` | Ubah menu `{ name, category, price, is_available, image?, remove_image? }` |
| DELETE | `/api/menus/:id` | Hapus menu (beserta file gambarnya) |
| GET | `/uploads/menus/<file>` | File gambar menu yang tersimpan di server |
| GET | `/api/dashboard/today` | Ringkasan omzet, transaksi, item terjual hari ini |
| GET | `/api/transactions?date=YYYY-MM-DD&limit=200` | Ringkasan + daftar transaksi pada tanggal tertentu (default hari ini) |
| POST | `/api/transactions` | Catat transaksi: `{ items: [{ menu_id, quantity }], payment_method, cash_received? }` |
| GET | `/api/reports/monthly?month=YYYY-MM` | Laporan bulanan: total, harian, per metode, menu terlaris, transaksi |

### Aturan bisnis & validasi

- `category`: `Makanan` atau `Minuman`.
- `image` (opsional): data URL `data:image/png|jpeg|webp;base64,...` (maks. 3 MB setelah decode, isi file diverifikasi). Server menyimpannya sebagai file acak di `public/uploads/menus/` dan mengembalikan `image_url` relatif (mis. `/uploads/menus/menu-<uuid>.webp`).
- `remove_image: true` (opsional saat `PUT`) menghapus gambar. Bila `image` dan `remove_image` tidak dikirim saat `PUT`, gambar lama dipertahankan. File lama otomatis dihapus saat gambar diganti, dihapus, atau menu dihapus.
- `name`: wajib, maksimal 80 karakter.
- `price`: bilangan bulat 1 – 1.000.000.000 (Rupiah, tanpa desimal).
- `quantity`: bilangan bulat 1 – 9999.
- `payment_method`: `Tunai`, `QRIS`, `Debit/Kartu`, atau `E-Wallet`.
- Untuk `Tunai`, `cash_received` wajib bilangan bulat dan tidak boleh kurang dari total; kembalian = `cash_received − total`.
- Harga, subtotal, dan total selalu dihitung ulang di server berdasarkan data menu di database.
- Menu yang sedang habis atau tidak ditemukan akan ditolak saat transaksi.
- Nomor invoice berformat `INV-YYYYMMDD-0001` (urut per hari) dan dibuat dalam transaksi database yang aman dari bentrokan.
- `transaction_items` menyimpan snapshot nama, kategori, dan harga menu, sehingga riwayat & laporan tetap utuh walau menu diubah/dihapus.
- Semua nominal disimpan sebagai integer Rupiah; tanggal memakai zona waktu lokal server (`LOCALTIMESTAMP`).

## Catatan Cetak Struk

Tombol **Cetak struk** memanggil dialog cetak browser. Saat mode cetak, hanya area struk yang ditampilkan (lebar ±72 mm, hitam-putih). Untuk hasil terbaik, pilih printer struk termal 58/80 mm atau simpan sebagai PDF dengan ukuran kertas kecil.

## Troubleshooting

- **Gagal terhubung ke PostgreSQL**: pastikan service PostgreSQL berjalan, database `db_kasir` ada, dan nilai `PG*` di `.env` benar.
- **Port 3000 sudah dipakai**: ubah `PORT` di `.env`.
- **Ingin mengulang data contoh**: kosongkan tabel `menus` (hati-hati, transaksi terkait tidak ikut terhapus) lalu jalankan ulang server; seed hanya diisi bila `menus` kosong.
- **Gambar menu gagal diunggah**: pastikan format JPG/PNG/WebP dan ukuran file sumber maksimal 15 MB. Server menolak gambar di atas 3 MB atau file yang isinya bukan gambar. Bila gambar tidak tampil setelah pindah folder proyek, periksa folder `public/uploads/menus/` dapat ditulis oleh proses Node.js.
