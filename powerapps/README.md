# CAMP di Power Apps (canvas app + YAML), lisensi Microsoft 365 E3

Versi CAMP yang berjalan di Power Apps memakai lisensi E3 saja, tanpa Premium. Isinya:

- **Login:** akun Microsoft kantor. Peran diatur di list `CAMP_Users`.
- **Data:** SharePoint List.
- **Upload ZPAR:** file Excel diolah Power Automate bersama Office Script.
- **Tampilan:** canvas app yang dibuat dengan menempelkan (paste) YAML dari folder `screens/`.

Dikerjakan bertahap. **Tahap ini: fondasi data, upload ZPAR, dan layar Dashboard (bagian Demography).**
Berikutnya: Monitoring PKWT dan Enrollment Review, Demand (add demand), Supply (add supply), lalu Pengguna.

```
powerapps/
├─ office-scripts/ZparRekap.ts   Office Script: ZPAR (.xlsx) -> rekap per Dept × Status
└─ screens/Dashboard.pa.yaml     layar Dashboard (paste ke canvas app)
```

## Kenapa datanya direkap

Power Apps dengan SharePoint hanya mengambil maksimal **2.000 baris** untuk fungsi seperti `CountRows` dan `Sum`.
ZPAR berisi sekitar 20.000 baris per bulan, jadi kalau dihitung langsung di Power Apps hasilnya salah.

Karena itu, saat upload, Office Script menghitung rekap per **Directorat × Division × Dept × Status Kontrak**
(jumlah L, P, dan total). Hasilnya beberapa ratus baris, disimpan di `CAMP_Rekap`. Dashboard membaca rekap ini,
sehingga angkanya selalu benar.

Aturannya sama dengan Upload Center CAMP:
- Hanya karyawan dengan EG `Active` yang dihitung.
- **Kontrak** = Kontrak 1.1, 1.2, 2, dan AKTI. Status lain (Permanen, Kontrak Profesi, Prolongation, Expatriate,
  ICT) masuk **Permanen**.

Hasilnya sudah dicek dengan file ZPAR uji: 3.008 MP, 1.290 Kontrak, 752 P. Angkanya sama persis dengan CAMP.

---

## Langkah 1: SharePoint site dan list

Buat (atau pakai) satu SharePoint site untuk CAMP, misalnya **CAMP**. Lalu buat 4 list dengan
**New > List > Blank list**, dan tambahkan kolom dengan **nama persis** seperti tabel di bawah.

Untuk setiap list, buka **List settings > Title**, lalu set _Require that this column contains information_ ke
**No**. Kolom Title tidak dipakai.

**`CAMP_Users`**: siapa yang boleh masuk, dan perannya.

| Kolom | Tipe |
|---|---|
| Noreg | Single line of text |
| Nama | Single line of text |
| Email | Single line of text (email Microsoft kantor, contoh `nama@perusahaan.co.id`) |
| Peran | Single line of text: `Admin`, `HR`, `Shop`, atau `Guest` |
| Superadmin | Yes/No |
| Aktif | Yes/No |

Isi satu baris untuk Anda sendiri: Peran `Admin`, Superadmin `Yes`, Aktif `Yes`.

**`CAMP_Periode`**: periode ZPAR yang sudah diupload.

| Kolom | Tipe |
|---|---|
| Periode | Single line of text (`YYYY-MM`) |
| NamaFile | Single line of text |
| JumlahMP | Number |
| Aktif | Yes/No |

**`CAMP_Rekap`**: diisi oleh flow, jangan diedit manual.

| Kolom | Tipe |
|---|---|
| Periode | Single line of text (**buat indexed**: List settings > Indexed columns) |
| Directorat | Single line of text |
| Division | Single line of text |
| Dept | Single line of text |
| StatusKontrak | Single line of text |
| Kelompok | Single line of text (`Permanen` / `Kontrak`) |
| Laki | Number |
| Perempuan | Number |
| Total | Number |

**`CAMP_Vokasi`**: peserta Vokasi. Untuk sementara diisi manual atau lewat Edit in grid view. Upload Vokasi
menyusul di tahap berikutnya.

| Kolom | Tipe |
|---|---|
| Noreg | Single line of text |
| Nama | Single line of text |
| Batch | Single line of text |
| Division | Single line of text |
| Dept | Single line of text |
| Gender | Single line of text (`L` / `P`) |
| TglMasuk | Date |
| TglEnded | Date (buat indexed) |

Buat juga satu **Document library** bernama **ZPAR Upload**, tempat admin menaruh file ZPAR.

**Hak akses yang disarankan:**
- `CAMP_Users`: hanya superadmin yang bisa edit, yang lain Read.
- `CAMP_Rekap` dan `CAMP_Periode`: Read untuk pengguna, karena yang menulis adalah flow.
- `ZPAR Upload`: hanya admin.

Atur lewat _Settings > Permissions for this list > Stop inheriting permissions_.

## Langkah 2: Office Script

1. Buka file Excel apa saja di **Excel for the web**, lalu pilih tab **Automate > New Script**.
2. Hapus isi editor, lalu tempel isi `office-scripts/ZparRekap.ts`.
3. Klik **Save script** dengan nama **ZparRekap**.

Kalau tab Automate tidak ada, Office Scripts belum diaktifkan oleh admin Microsoft 365.

## Langkah 3: Flow "CAMP - Proses ZPAR" (Power Automate, connector standar)

Buat flow di make.powerautomate.com dengan **Create > Automated cloud flow**.

1. **Trigger:** SharePoint _When a file is created (properties only)_. Site: CAMP, Library: ZPAR Upload.
2. **Excel Online (Business): Run script.**
   - Location: site CAMP. Document Library: ZPAR Upload.
   - File: _Identifier_ (dari trigger). Script: **ZparRekap**.
   - `periodeManual`: kosongkan. Periode dibaca dari kolom `Period` di file.
3. **SharePoint: Get items** dari `CAMP_Rekap`.
   - Filter Query: `Periode eq '` + _periode_ (hasil Run script) + `'`.
   - Top Count: 5000.
   - Lalu **Apply to each** pada hasilnya, berisi **Delete item**. Langkah ini membuat upload ulang periode yang
     sama mengganti data lama.
4. **Apply to each** pada _rekap_ (hasil Run script), berisi **SharePoint: Create item** ke `CAMP_Rekap`.
   - Petakan setiap kolom (Periode, Directorat, Division, Dept, StatusKontrak, Kelompok, Laki, Perempuan, Total)
     ke field rekap yang namanya sama.
   - Di _Settings_ Apply to each, nyalakan **Concurrency** (misalnya 20) supaya cepat.
5. **SharePoint: Get items** dari `CAMP_Periode`, lalu **Apply to each** berisi **Update item** dengan `Aktif` = **No**.
6. **SharePoint: Create item** ke `CAMP_Periode`.
   - Periode = _periode_, NamaFile = _Name_ (dari trigger), JumlahMP = _jumlahMP_, Aktif = **Yes**.

Catatan:
- File harus **.xlsx**. Kalau ZPAR berbentuk .xls atau .csv, buka di Excel lalu **Save As .xlsx**.
- Satu upload hanya memakai beberapa ratus aksi flow, jauh di bawah batas harian lisensi E3.
- Hasil Run script juga berisi _dilewati_ dan _alasanDilewati_ (baris dengan Status yang tidak dikenali). Hasil
  ini bisa dikirim ke email admin dengan langkah _Send an email (V2)_ kalau diperlukan.

## Langkah 4: Canvas app dan paste Dashboard

1. Di make.powerapps.com: **Create > Blank app > Blank canvas app**. Nama: **CAMP**, Format: **Tablet**.
2. Klik **Data > Add data > SharePoint**, pilih site CAMP, lalu centang `CAMP_Users`, `CAMP_Periode`, `CAMP_Rekap`,
   dan `CAMP_Vokasi`.
3. Buka **Settings > General > Data row limit** dan ubah menjadi **2000**.
4. Buka `screens/Dashboard.pa.yaml`, lalu salin **seluruh** isinya.
5. Di **Tree view**, klik **…** pada `Screen1`, lalu pilih **Paste**. Bisa juga dengan Ctrl+V. Layar baru
   **scrDashboard** akan muncul.
   - Kalau browser menolak clipboard, izinkan clipboard untuk make.powerapps.com di pengaturan Edge.
6. Hapus `Screen1`. Pastikan `scrDashboard` berada paling atas, atau set App **StartScreen** = `scrDashboard`.
7. Klik **Save**, **Publish**, lalu **Share** ke grup tim CAMP.
   - Orang yang di-share juga perlu akses Read ke list-list di atas.
   - Mereka hanya bisa masuk kalau sudah terdaftar dan Aktif di `CAMP_Users`.

Perkiraan tampilannya (simulasi dari YAML yang sama dengan angka contoh, bukan tangkapan layar Power Apps):

![Perkiraan tampilan Dashboard](preview-dashboard.png)

Yang ada di layar Dashboard:
- Sidebar bergaya CAMP. Menu menyesuaikan peran: Guest hanya Dashboard, Upload hanya Admin.
- Filter Directorat > Division > Department.
- Tile **Total Manpower**, **Permanen**, **Kontrak**, dan **Vokasi Aktif** (masing-masing dengan L/P).
- Bar **Rasio Permanen : Kontrak : Vokasi**.
- Tabel per Division. Kalau satu Division dipilih, tabel berubah menjadi per Department.
- Orang yang belum terdaftar di `CAMP_Users` hanya melihat pesan "belum terdaftar".

## Kalau paste gagal

YAML ini ditulis mengikuti format resmi Power Apps (code view), tetapi **belum dicoba di tenant Anda**.

- **Kontrol tertentu ditolak**, misalnya Gallery atau container:
  1. Sisipkan kontrol itu secara manual (Insert > Vertical gallery atau Container).
  2. Klik kanan kontrol itu, pilih **View code**, lalu salin kodenya.
  3. Kirim ke saya. Saya sesuaikan YAML-nya dengan versi kontrol di tenant Anda.
- **Muncul error rumus** (garis merah): biasanya karena nama kolom list berbeda dari tabel di atas. Cek ejaan
  nama kolomnya.
