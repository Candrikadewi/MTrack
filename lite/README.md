# CAMP Lite

Versi ringan CAMP dalam **satu file HTML** dengan tampilan yang sama seperti aplikasi CAMP. Tidak butuh
server, login, atau Supabase. Datanya disimpan di **folder OneDrive / SharePoint yang di-sync**, sehingga
HTML ini berfungsi seperti penampil (mirip Power BI) sekaligus tempat input.

File siap pakai: [`dist/CAMP-Lite.html`](dist/CAMP-Lite.html) (± 650 KB). File ini sudah berisi
pembaca Excel SheetJS, jadi bisa jalan tanpa internet.

## Menu

1. **Dashboard Demografi**: total MP, Permanen : Kontrak, gender, usia, komposisi per status /
   labor type / posisi / area, pergerakan MP dibanding bulan sebelumnya (masuk, keluar, mutasi),
   tabel per unit, dan proyeksi pensiun (55 tahun, efektif tgl 1 bulan berikutnya, khusus Permanen).
2. **Monitoring Kontrak PKWT**: jadwal review Kontrak 1.1 / 1.2 / 2, pengingat H-40 hari kerja,
   batas isi H-30 hari kerja, dan **keputusan Continue / Terminate** (diisi HR).
3. **Demand**: kebutuhan MP pengganti yang berasal dari tiga sumber:
   - PKWT yang di-Terminate,
   - MP keluar (terdeteksi otomatis dari selisih ZPAR antar bulan),
   - input manual.

   Alurnya: Open → Kandidat diusulkan → Verifikasi PAD → Diterima → Selesai. Demand yang sudah
   lewat target hadir ditandai *Terlambat*.
4. **Supply**: pool kandidat dari karyawan di ZPAR. Status *tersedia / diusulkan / terpakai*
   dihitung otomatis dari demand.
5. **Pencarian MP**: cari noreg / nama di semua bulan ZPAR, lalu lihat profil beserta riwayat
   lintas bulan.

Aturan bisnisnya sama dengan aplikasi utama (`lib/parseFile.ts`, `lib/engine/*`).

## Struktur folder

Buat satu folder di SharePoint/OneDrive, misalnya `CAMP Data`, lalu bagikan ke tim:

```
CAMP Data/
├─ CAMP-Lite.html          (boleh juga ditaruh di tempat lain)
├─ ZPAR/
│  ├─ Zpar_2026-10.xlsx    1 file per bulan (maks. 24 bulan terbaru dibaca)
│  └─ Zpar_2026-11.xlsx
└─ CAMP-Lite-data/         dibuat otomatis
   ├─ andi-hr.json         input milik Andi (HR)
   └─ budi-pad.json        input milik Budi (PAD)
```

- **Setiap pengguna hanya menulis ke file miliknya sendiri** (`<nama>-<peran>.json`), jadi
  tidak ada yang saling menimpa. Saat dibuka, semua file dibaca dan digabung. Salinan konflik
  OneDrive (`... -LAPTOP.json`) juga ikut dibaca.
- Bulan ZPAR diambil dari isi kolom tanggal di file, bukan dari nama file. Admin bisa menambah
  ZPAR lewat tombol di aplikasi (file otomatis disalin ke `ZPAR/`) atau dengan langsung menaruh
  file di folder itu.
- Hasil parsing ZPAR di-cache di browser (IndexedDB), jadi pembukaan berikutnya lebih cepat.

## Cara pakai

1. Di SharePoint, klik **Add shortcut to My files** (atau **Sync**) pada folder `CAMP Data`
   supaya folder muncul di File Explorer laptop.
2. Buka `CAMP-Lite.html` dengan **Microsoft Edge atau Google Chrome** di laptop.
3. Isi nama dan peran, lalu klik **Pilih folder CAMP Data** dan izinkan akses *edit*. Browser
   akan mengingat folder itu. Pada pembukaan berikutnya cukup klik sekali untuk memberi izin lagi.

| Peran   | Bisa                                                                       |
| ------- | -------------------------------------------------------------------------- |
| HR      | Keputusan review PKWT, buka demand (dari Terminate / MP keluar / manual)   |
| Shop    | Usulkan kandidat, konfirmasi kandidat diterima, kelola supply              |
| PAD     | Buat demand, usulkan & verifikasi kandidat, kelola supply                  |
| Admin   | Semua, termasuk menambah file ZPAR                                         |
| Lihat   | Hanya melihat                                                              |

Peran dipilih sendiri oleh pengguna, jadi ini **bukan kontrol keamanan**. Hak tulis yang
sebenarnya mengikuti izin folder di SharePoint. Setiap input tercatat dengan nama dan waktu
(lihat *Riwayat* di tabel demand).

**Mode lihat saja**: di Firefox/Safari, di HP, atau saat HTML dibuka di dalam halaman lain
(iframe), folder dibaca lewat dialog pilih folder biasa. Semua data tampil, tetapi input
tidak bisa disimpan.

## Batasan

- Perubahan dari orang lain baru terlihat setelah OneDrive selesai sync dan pengguna menekan
  **Muat ulang**. Tidak real-time.
- Hanya untuk Edge/Chrome di desktop (butuh File System Access API).
- SharePoint Online tidak menampilkan file `.html` langsung di browser; file akan ter-download.
  Karena itu, buka file dari folder yang di-sync.

## Mengubah & membuat ulang

Edit `camp-lite.src.html` (HTML + CSS + JavaScript biasa, tanpa framework), lalu jalankan:

```
npm run build:lite
```

Hasilnya `dist/CAMP-Lite.html`, dengan SheetJS dari `node_modules/xlsx` disisipkan ke dalamnya.
