# CAMP Lite

Versi ringan CAMP dalam **satu file HTML**, dengan tampilan yang sama seperti aplikasi CAMP (sidebar, card, stat tile, tabel, badge) — tanpa server, tanpa login, tanpa Supabase.
File siap pakai: [`dist/CAMP-Lite.html`](dist/CAMP-Lite.html) (± 580 KB, sudah termasuk
pembaca Excel SheetJS, jadi jalan tanpa internet).

## Isi

1. **Dashboard Demografi** — total MP, rasio Permanen : Kontrak, gender, rata-rata usia,
   komposisi status kontrak / labor type / posisi struktural / area, tabel per unit organisasi,
   dan proyeksi Age Movement (pensiun 55, efektif tgl 1 bulan berikutnya, hanya Permanen).
2. **Monitoring Kontrak PKWT** — jadwal review Kontrak 1.1 / 1.2 / 2 per bulan (klik batang
   untuk daftar bulan itu), daftar review dengan tanggal pengingat (H-40 hari kerja), batas
   isi review (H-30 hari kerja) dan sisa hari, plus daftar pensiun mendatang.
3. **Pencarian MP** — cari noreg / nama, lihat profil (organisasi, usia, masa kerja, tgl
   review atau tgl pensiun). Klik nama di tabel mana pun untuk membuka profilnya.

Filter Directorat → Division → Department, Area dan Labor Type berlaku untuk tab 1 dan 2.
Aturan bisnisnya sama dengan aplikasi utama (`lib/parseFile.ts`, `lib/engine/compute.ts`,
`lib/engine/dashboard.ts`): hanya EG Active yang dihitung, status dan Pers Area dinormalisasi
dengan cara yang sama.

## Cara pakai

Buka file, pilih / tarik file ZPAR (.xlsx, .xls, .csv). Data dibaca di browser saja — tidak
dikirim ke mana pun dan **tidak disimpan**: setelah halaman ditutup, pilih file lagi.

Yang **tidak** ada di versi lite: keputusan Continue/Terminate, Demand/Supply, Vokasi,
Project/Takt, Handover, dan riwayat lintas bulan. Semua itu tetap di aplikasi CAMP utama.

## Menaruh di SharePoint

SharePoint Online, secara default, **tidak menampilkan** file `.html` dari document library —
file akan ter-download, bukan terbuka di browser (kebijakan keamanan Microsoft untuk custom
script). Pilihan yang berjalan:

- **Simpan di document library / OneDrive, buka setelah di-download** (paling mudah, selalu
  bisa). Pengguna klik *Download*, lalu buka file dari folder Downloads di Edge/Chrome.
  Sync folder SharePoint ke OneDrive di laptop juga bisa: file dibuka langsung dari folder itu.
- **Tampil langsung di halaman SharePoint** hanya bisa kalau admin SharePoint mengizinkan
  custom script di site tersebut, atau file di-host di domain yang diizinkan untuk web part
  *Embed*. Ini keputusan admin IT, bukan setelan file.

Saat memperbarui, cukup upload ulang `CAMP-Lite.html` dengan nama yang sama supaya
SharePoint menyimpan riwayat versinya.

## Mengubah & membuat ulang

Edit `camp-lite.src.html` (HTML + CSS + JavaScript biasa, tanpa framework), lalu:

```
npm run build:lite
```

Hasilnya `dist/CAMP-Lite.html` (SheetJS dari `node_modules/xlsx` disisipkan ke dalamnya).
