# CAMP di Power Apps: panduan langkah demi langkah (lisensi Microsoft 365 E3)

Panduan ini membuat **tahap 1** CAMP di Power Apps: tempat data, upload ZPAR otomatis, dan layar **Dashboard**.
Ikuti bagian A sampai G **berurutan**. Setiap langkah menyebut halaman yang dibuka dan tombol yang diklik.

> Nama menu ditulis dalam bahasa Inggris, sesuai tampilan Microsoft 365. Kalau tampilan Anda berbahasa Indonesia,
> namanya sedikit berbeda tapi letaknya sama. Microsoft juga kadang memindahkan tombol; kalau ada yang tidak
> ketemu, kirim screenshot-nya.

**Yang perlu disiapkan:**

- Laptop dengan **Microsoft Edge** atau Chrome, login dengan akun kantor.
- File dari paket ini:
  - `office-scripts/ZparRekap.ts`
  - `screens/Dashboard.pa.yaml`
- Satu file ZPAR asli untuk uji coba.

**Perkiraan waktu:** 1–2 jam untuk pertama kali.

| Bagian | Isi                                                     | Dibuka di                   |
| ------ | ------------------------------------------------------- | --------------------------- |
| A      | Membuat SharePoint site                                 | SharePoint                  |
| B      | Membuat 4 list + 1 library                              | SharePoint                  |
| C      | Mendaftarkan diri sebagai superadmin                    | SharePoint                  |
| D      | Memasang Office Script                                  | Excel for the web           |
| E      | Membuat flow upload ZPAR                                | Power Automate              |
| F      | Mencoba upload ZPAR                                     | SharePoint + Power Automate |
| G      | Membuat aplikasi Power Apps dan memasang layar Dashboard | Power Apps                  |
| H      | Akses privat dan menambah pengguna                      | SharePoint + Power Apps     |

---

## A. Membuat SharePoint site untuk CAMP

Semua data CAMP disimpan di satu SharePoint site.

1. Buka **https://www.office.com** dan login dengan akun kantor. (Alamat ini sekarang bisa langsung membuka
   aplikasi **Microsoft 365 Copilot**. Itu normal, karena Microsoft mengalihkannya ke sana.)
2. Klik ikon **App launcher** (titik-titik 3×3 di kiri atas), lalu pilih **SharePoint**. Kalau ikon itu tidak ada,
   buka langsung **https://namaperusahaan.sharepoint.com** (ganti dengan domain kantor Anda).
3. Di halaman SharePoint, klik **+ Create site** di kiri atas.
4. Pilih **Team site**.
5. Isi:
   - **Site name:** `CAMP`
   - **Privacy settings:** **Private – only members can access this site**
6. Klik **Next**. Di layar **Add members**, **jangan tambahkan siapa pun**. Langsung klik **Finish**, sehingga
   hanya Anda yang menjadi Owner. Pengguna lain ditambahkan nanti di bagian H, satu per satu, dengan izin baca saja.
7. Site terbuka. **Simpan alamatnya**, misalnya `https://namaperusahaan.sharepoint.com/sites/CAMP`, karena akan
   dipakai berkali-kali.

### A.8 Mengunci akses site (wajib)

Tujuannya: hanya Anda dan orang yang Anda tambahkan sendiri yang bisa membuka site ini.

1. Di site CAMP, klik **⚙ Settings** (kanan atas), lalu **Site permissions**.
2. Periksa tiga grup di panel itu:
   - **Site owners**: hanya Anda.
   - **Site members**: kosong.
   - **Site visitors**: kosong.

   Kalau ada **Everyone**, **Everyone except external users**, atau nama orang lain, klik panah di sebelahnya, lalu
   **Remove**.
3. Di panel yang sama, klik **Change how members can share** (di beberapa versi: **Site sharing**). Pilih **Only site
   owners can share files, folders, and the site**, lalu klik **Save**.
4. Masih di bagian itu, pastikan **Allow access requests** dimatikan, atau permintaan akses hanya dikirim ke email
   Anda. Dengan begitu, orang yang mencoba membuka link tidak otomatis mendapat akses.
5. Aturan berbagi selanjutnya:
   - Jangan pernah membagikan file atau list CAMP dengan link **Anyone** atau **People in your organization**.
   - Kalau terpaksa berbagi link, selalu pilih **Specific people**.
   - Jangan menambahkan tamu dari luar perusahaan (guest).

> Kalau tombol **+ Create site** tidak ada, berarti pembuatan site dibatasi oleh IT. Minta IT membuatkan site
> bernama **CAMP** dan menjadikan Anda **Owner**, lalu lanjut ke bagian B.

---

## B. Membuat 4 list dan 1 library

Lakukan langkah B.1 untuk setiap list, lalu B.2 dan B.3 untuk mengatur kolomnya.

### B.1 Cara membuat sebuah list

1. Buka site CAMP (alamat dari langkah A.7).
2. Klik **+ New**, pilih **List**, lalu pilih **Blank list**.
3. Isi **Name** (misalnya `CAMP_Users`). Kosongkan Description, hapus centang **Show in site navigation** kalau
   tidak ingin muncul di menu, lalu klik **Create**.
4. List kosong terbuka dengan satu kolom bawaan, **Title**.

### B.2 Cara menambah kolom

1. Di list yang terbuka, klik **+ Add column** (di sebelah kanan judul kolom terakhir).
2. Pilih tipe kolom sesuai tabel, lalu klik **Next**:
   - **Single line of text**
   - **Number**
   - **Yes/No**
   - **Date and time**
3. Isi **Name** **persis** seperti di tabel. Huruf besar/kecil sama dan tanpa spasi, karena aplikasi mencari kolom
   berdasarkan nama ini.
4. Klik **Save**. Ulangi untuk kolom berikutnya.

### B.3 Cara membuat kolom Title tidak wajib

Kolom Title bawaan tidak dipakai, jadi harus dibuat tidak wajib. Kalau tidak, flow akan gagal saat menulis data.

1. Di list tersebut, klik ikon **⚙ Settings** (kanan atas), lalu **List settings**.
2. Di bagian **Columns**, klik **Title**.
3. Pada **Require that this column contains information**, pilih **No**, lalu klik **OK**.

### B.4 Daftar list yang dibuat

Buat keempat list berikut, masing-masing dengan langkah B.1, B.2, dan B.3.

**1) `CAMP_Users`**: daftar orang yang boleh masuk ke aplikasi.

| Nama kolom | Tipe                 | Keterangan                                       |
| ---------- | -------------------- | ------------------------------------------------ |
| Noreg      | Single line of text  |                                                  |
| Nama       | Single line of text  |                                                  |
| Email      | Single line of text  | email kantor, persis seperti di Outlook          |
| Peran      | Single line of text  | isi salah satu: `Admin`, `HR`, `Shop`, `Guest`   |
| Superadmin | Yes/No               | default value: **No**                            |
| Aktif      | Yes/No               | default value: **Yes**                           |

**2) `CAMP_Periode`**: periode ZPAR yang sudah diupload. Diisi oleh flow.

| Nama kolom | Tipe                | Keterangan          |
| ---------- | ------------------- | ------------------- |
| Periode    | Single line of text | format `YYYY-MM`    |
| NamaFile   | Single line of text |                     |
| JumlahMP   | Number              | 0 decimal places    |
| Aktif      | Yes/No              | default value: No   |

**3) `CAMP_Rekap`**: rekap jumlah MP. Diisi oleh flow, **jangan diedit manual**.

| Nama kolom    | Tipe                | Keterangan                                   |
| ------------- | ------------------- | -------------------------------------------- |
| Periode       | Single line of text | **buat index**, lihat langkah di bawah tabel |
| Directorate   | Single line of text |                                              |
| Division      | Single line of text |                                              |
| Dept          | Single line of text |                                              |
| StatusKontrak | Single line of text |                                              |
| Kelompok      | Single line of text | `Permanen` / `Kontrak`                       |
| Laki          | Number              | 0 decimal places                             |
| Perempuan     | Number              | 0 decimal places                             |
| Total         | Number              | 0 decimal places                             |

Cara membuat index pada kolom **Periode**:

1. Buka **⚙ Settings**, lalu **List settings**.
2. Gulir ke bawah, klik **Indexed columns**, lalu **Create a new index**.
3. Pilih **Periode** dan klik **Create**.

**4) `CAMP_Vokasi`**: peserta Vokasi. Untuk sementara diisi manual; upload Vokasi menyusul di tahap berikutnya.

| Nama kolom | Tipe                | Keterangan                                |
| ---------- | ------------------- | ----------------------------------------- |
| Noreg      | Single line of text |                                           |
| Nama       | Single line of text |                                           |
| Batch      | Single line of text | contoh `Vokasi 2026-09`                   |
| Division   | Single line of text | ditulis sama persis seperti di ZPAR       |
| Dept       | Single line of text | ditulis sama persis seperti di ZPAR       |
| Gender     | Single line of text | `L` atau `P`                              |
| TglMasuk   | Date and time       | pilih **Date only**                       |
| TglEnded   | Date and time       | pilih **Date only**; **buat index** juga  |

> Cara cepat mengisi banyak baris Vokasi: buka list, klik **Edit in grid view**, lalu copy-paste kolom dari Excel.

### B.5 Membuat library `ZPAR Upload`

Library ini adalah tempat admin menaruh file ZPAR.

1. Di site CAMP, klik **+ New**, lalu **Document library**.
2. Pilih **Blank library**, isi **Name**: `ZPAR Upload`, lalu klik **Create**.

---

## C. Mendaftarkan diri sebagai superadmin

1. Buka list **CAMP_Users** (dari menu kiri site, atau lewat **⚙ Settings**, lalu **Site contents**).
2. Klik **+ New** dan isi:
   - **Noreg:** Noreg Anda
   - **Nama:** nama Anda
   - **Email:** email kantor Anda. Cara mengeceknya: klik foto profil di kanan atas Office; email tertulis di bawah
     nama.
   - **Peran:** `Admin`
   - **Superadmin:** Yes
   - **Aktif:** Yes
3. Klik **Save**.

Orang lain didaftarkan dengan cara yang sama.

- Peran **HR**, **Shop**, atau **Guest** sesuai tugasnya.
- Isi **Aktif = No** untuk mencabut akses tanpa menghapus datanya.

---

## D. Memasang Office Script (Excel for the web)

Office Script ini membaca file ZPAR dan menghitung rekapnya.

1. Buka site **CAMP** Anda di SharePoint, klik **Documents** di menu kiri, lalu **+ New** > **Excel workbook**.
   Excel for the web terbuka di tab baru. Workbook ini hanya dipakai untuk membuka editor script, dan boleh
   dihapus setelahnya.
   > Jangan lewat office.com: alamat itu sekarang dialihkan ke aplikasi **Microsoft 365 Copilot**
   > (copilot.cloud.microsoft), bukan ke Excel. Alternatif lain: buka langsung **https://excel.cloud.microsoft**.
2. Klik tab **Automate** di menu atas, lalu **New Script** (di beberapa versi: **New** dan **Create in Code
   Editor**). Editor kode terbuka di panel kanan.
3. Buka file `office-scripts/ZparRekap.ts` (dari lampiran atau dari GitHub), lalu salin **seluruh** isinya dengan
   **Ctrl+A** lalu **Ctrl+C**.
4. Di editor, hapus semua isi bawaan (**Ctrl+A**, lalu **Delete**), kemudian tempel dengan **Ctrl+V**.
5. Klik nama script di bagian atas panel (biasanya `Script 1`), lalu ganti menjadi **`ZparRekap`**.
6. Klik **Save script** kalau tombol itu ada. Editor versi baru **tidak punya tombol Save**: script tersimpan
   otomatis di OneDrive Anda (folder _Documents/Office Scripts_). Untuk memastikan, klik **← All scripts**; script
   **ZparRekap** harus ada di daftar.

> Kalau tab **Automate** tidak muncul, berarti Office Scripts belum diaktifkan untuk akun Anda. Minta IT
> mengaktifkan **Office Scripts** di Microsoft 365 admin center (_Settings > Org settings > Office Scripts_).

---

## E. Membuat flow "CAMP - Proses ZPAR" (Power Automate)

Flow ini otomatis berjalan setiap kali ada file baru di library **ZPAR Upload**.

### E.1 Membuat flow dan trigger

1. Buka **https://make.powerautomate.com**. Pastikan **Environment** di kanan atas sama dengan yang dipakai Power
   Apps (misalnya _PT TMMIN (Upgrade)_).
2. Klik **+ Create** di menu kiri, lalu **Automated cloud flow**.
3. Isi **Flow name**: `CAMP - Proses ZPAR`.
4. Di kotak pencarian trigger, ketik `When a file is created`, lalu pilih **When a file is created (properties only)**
   (SharePoint). Klik **Create**.
   > Ada beberapa trigger dengan nama yang sama. Pilih yang ikonnya **"S" hijau-toska (SharePoint)**, bukan yang ikonnya
   > **awan biru (OneDrive for Business)**. Kalau terlanjur salah: klik kotak trigger → **⋯** → **Delete**, lalu klik
   > **Add a trigger** dan cari lagi.
5. Klik kotak trigger di kanvas (tulisan _Invalid parameters_ hilang setelah diisi). Panel pengaturan terbuka di kiri.
   Isi:
   - **Site Address:** pilih site CAMP. Kalau tidak muncul, pilih **Enter custom value** dan tempel alamat dari A.7.
   - **Library Name:** `ZPAR Upload`

Cara menambah langkah berikutnya: klik tanda **+** di bawah langkah terakhir, lalu **Add an action**, ketik nama
aksinya, dan pilih.

### E.2 Langkah 1: Jalankan Office Script

1. Tambahkan aksi **Run script** (Excel Online (Business)).
2. Isi:
   - **Location:** pilih site **CAMP**
   - **Document Library:** `ZPAR Upload`
   - **File:** klik kotaknya, pilih ikon petir (**dynamic content**), lalu pilih **Identifier** dari trigger
   - **Script:** `ZparRekap`
   - **periodeManual:** biarkan kosong. Periode dibaca dari kolom _Period_ di file.
     > Jangan ketik `''` sebagai teks biasa: tanda kutip itu ikut terbaca sebagai periode. Kalau kotak
     > **periodeManual** muncul, kosongkan saja (atau buang lewat **Advanced parameters**, lalu **Clear all**).
     > Script terbaru mengabaikan isi yang bukan format `YYYY-MM`.

### E.3 Langkah 2: Hapus rekap lama untuk periode yang sama

Langkah ini membuat upload ulang periode yang sama mengganti data lama, bukan menggandakan.

1. Tambahkan aksi **Get items** (SharePoint):
   - **Site Address:** CAMP
   - **List Name:** `CAMP_Rekap`
   - Klik **Advanced parameters** (atau **Show all**), lalu isi **Filter Query** dengan:
     - ketik `Periode eq '`
     - sisipkan dynamic content **periode** (dari _Run script_)
     - ketik `'`

     Hasilnya terlihat seperti `Periode eq '[periode]'`.
   - **Top Count:** `5000`
2. Tambahkan aksi **Apply to each**. Di kotak **Select an output from previous steps**, pilih dynamic content
   **body/value** (atau **value**) dari _Get items_.
3. **Di dalam** Apply to each, tambahkan aksi **Delete item** (SharePoint):
   - **Site Address:** CAMP
   - **List Name:** `CAMP_Rekap`
   - **Id:** dynamic content **ID** (dari _Get items_)

### E.4 Langkah 3: Tulis rekap baru

1. **Di luar** Apply to each sebelumnya (klik **+** di bawahnya), tambahkan **Apply to each** baru. Pada **Select an
   output**, pilih dynamic content **rekap** dari _Run script_.
2. Di dalamnya, tambahkan **Create item** (SharePoint):
   - **Site Address:** CAMP
   - **List Name:** `CAMP_Rekap`
   - Isi setiap kolom dengan dynamic content dari **rekap** yang namanya sama (_Periode_, _Directorat_,
     _Division_, _Dept_, _StatusKontrak_, _Kelompok_, _Laki_, _Perempuan_, _Total_).
   - Kalau dynamic content-nya tidak muncul, klik ikon **fx** (Expression) dan ketik, misalnya,
     `items('Apply_to_each_1')?['Directorat']`. Ganti `Apply_to_each_1` dengan nama Apply to each ini, dan ganti
     `Directorat` sesuai kolomnya.
3. Supaya cepat: klik **…** pada Apply to each ini, lalu **Settings**. Nyalakan **Concurrency control** dan isi
   **Degree of Parallelism** = `20`.

### E.5 Langkah 4: Tandai periode aktif

1. Tambahkan **Get items** (SharePoint) dengan List Name `CAMP_Periode`, dan **Filter Query** `Aktif eq 1` (hanya
   periode yang sedang aktif, sekaligus menghilangkan peringatan Flow checker).
2. Tambahkan **Apply to each** atas **value** dari Get items tersebut. Di dalamnya, tambahkan **Update item**:
   - **Site Address:** CAMP
   - **List Name:** `CAMP_Periode`
   - **Id:** dynamic content **ID**
   - **Aktif:** **No**
3. Di luar loop itu, tambahkan **Create item** (SharePoint) dengan List Name `CAMP_Periode`:
   - **Periode:** dynamic content **periode** (dari _Run script_)
   - **NamaFile:** dynamic content **Name** (dari trigger)
   - **JumlahMP:** dynamic content **jumlahMP** (dari _Run script_)
   - **Aktif:** **Yes**

### E.6 Simpan

1. Klik **Save** (kanan atas).
2. Klik **Flow checker**. Pastikan tidak ada error merah.

---

## F. Mencoba upload ZPAR

1. Buka file ZPAR di Excel. Kalau formatnya **.xls** atau **.csv**, pilih **File > Save As** dengan tipe **Excel
   Workbook (.xlsx)**. Flow hanya bisa membaca **.xlsx**.
2. Buka site CAMP, lalu library **ZPAR Upload**. Klik **Upload**, lalu **Files**, dan pilih file .xlsx tadi.
3. Tunggu 1–3 menit.
4. Cek hasilnya di **https://make.powerautomate.com**: **My flows**, lalu **CAMP - Proses ZPAR**. Di **28-day run
   history**, status harus **Succeeded** (hijau).
   - Kalau **Failed**, klik run tersebut. Langkah yang merah menunjukkan masalahnya. Kirim screenshot langkah itu
     ke saya.
5. Buka list **CAMP_Rekap**: harus berisi beberapa puluh sampai ratusan baris dengan periode file tadi.
6. Buka list **CAMP_Periode**: ada satu baris dengan **Aktif = Yes** dan **JumlahMP** sesuai jumlah karyawan aktif.

---

## G. Membuat aplikasi Power Apps dan memasang layar Dashboard

### G.1 Membuat aplikasi kosong

1. Buka **https://make.powerapps.com**. Cek **Environment** di kanan atas; samakan dengan langkah E.1.
2. Klik **+ Create** di menu kiri, lalu **Blank app**, lalu **Create** pada kartu **Blank canvas app**.
3. Isi **App name**: `CAMP`, pilih **Format: Tablet**, lalu klik **Create**. Power Apps Studio terbuka dengan layar
   kosong `Screen1`.

### G.2 Menyambungkan ke list SharePoint

1. Di bilah kiri Studio, klik ikon **Data** (gambar tabung/silinder), lalu **+ Add data**.
2. Ketik `SharePoint` di kotak pencarian, lalu pilih **SharePoint**. Kalau diminta, pilih koneksi akun Anda atau
   **Connect directly (cloud services)**.
3. Pilih site **CAMP**. Kalau tidak ada di daftar, tempel alamat dari A.7 di kotak **Enter the SharePoint URL**.
4. Centang **CAMP_Users**, **CAMP_Periode**, **CAMP_Rekap**, dan **CAMP_Vokasi**, lalu klik **Connect**.
5. Keempat list muncul di panel Data.

### G.3 Mengatur batas baris data

1. Klik ikon **⚙ Settings** di **pojok kiri bawah** Studio (atau menu **…** di sebelah **Back**, lalu **Settings**).
   Jangan pakai ⚙ di bar ungu paling atas: itu pengaturan portal Power Apps, bukan pengaturan aplikasi.
2. Pilih **General** dan cari **Data row limit**. Ubah dari 500 menjadi **2000**, lalu tutup jendela Settings.

### G.4 Mengizinkan clipboard di Edge (sekali saja)

Paste YAML butuh akses clipboard.

1. Di Edge, buka `edge://settings/content/clipboard`.
2. Pada **Allow**, klik **Add** dan isi `https://make.powerapps.com`.

Di Chrome, caranya: `chrome://settings/content/clipboard`.

### G.5 Paste layar Dashboard

1. Buka file `screens/Dashboard.pa.yaml` dengan Notepad, salin **seluruh** isinya (**Ctrl+A**, **Ctrl+C**).
2. Kembali ke Power Apps Studio. Di bilah kiri, klik ikon **Tree view** (ikon lapisan).
3. Arahkan mouse ke **Screen1**, klik **…** di sebelahnya, lalu pilih **Paste** (atau klik Screen1 lalu tekan
   **Ctrl+V**).
4. Layar baru bernama **scrDashboard** muncul di Tree view.
   - Kalau muncul error, catat atau screenshot pesannya, lalu lihat bagian **Kalau ada masalah** di bawah.
5. Hapus Screen1: klik **…** pada **Screen1**, lalu **Delete**.
6. Pastikan **scrDashboard** berada paling atas di Tree view. Layar paling atas adalah layar yang dibuka pertama
   kali.

### G.6 Mencoba aplikasi

1. Tekan **F5** (atau klik ▶ **Play** di kanan atas).
2. Dashboard tampil dengan angka dari ZPAR yang diupload di bagian F.
   - Kalau muncul **"belum terdaftar"**, cek bahwa email di **CAMP_Users** sama persis dengan email login Anda,
     dan **Aktif = Yes**.
3. Coba filter Directorate, Division, dan Department.
4. Susunannya mengikuti Dashboard CAMP web: filter di atas, lalu dua tab **Demography** dan **Monitoring** (isi tab
   bisa di-scroll, filter tetap terlihat).
   - **Demography**: Total Manpower & Status, Rasio Permanen : Kontrak : Vokasi, Manpower Movement (per bulan tahun
     fiskal berjalan; upload ZPAR tiap bulan supaya lengkap), lalu Age Movement dan Labor Type Movement (menyusul).
   - **Monitoring**: PKWT Monitoring (menyusul bersama modul Demand), Vokasi Monitoring (klik batang untuk daftar
     nama, data dari **CAMP_Vokasi**), Project dan Takt Time Monitoring (menyusul).
   Tekan **Esc** untuk keluar dari mode Play.

### G.7 Simpan dan publish

1. Klik ikon **Save** (disket) di kanan atas.
2. Klik **Publish** (ikon di sebelah Save), lalu **Publish this version**.

---

## H. Akses privat dan menambah pengguna

Aturan aksesnya:

- **Hanya Anda** yang bisa mengubah apa pun: site, list, library, flow, dan aplikasi.
- Pengguna lain hanya **membaca**, dan hanya jika Anda tambahkan **satu per satu**.
- **File ZPAR mentah** (berisi data pribadi lengkap karyawan) **hanya bisa dibuka oleh Anda**.

Flow berjalan atas nama Anda, jadi tetap bisa menulis rekap walaupun pengguna lain hanya punya izin baca.

### H.1 Menutup library ZPAR Upload (wajib, lakukan sekali)

1. Buka library **ZPAR Upload**, lalu **⚙ Settings** dan **Library settings**. Kalau yang muncul panel kecil, klik
   **More library settings**.
2. Klik **Permissions for this document library**, lalu **Stop Inheriting Permissions**, dan klik **OK**.
3. Centang semua grup **kecuali** _CAMP Owners_ (grup Anda), lalu klik **Remove User Permissions**.
4. Hasilnya, hanya Anda yang bisa melihat dan mengupload file ZPAR. Pengguna yang nanti ditambahkan ke site tidak
   akan bisa membukanya.

### H.2 Menambah seorang pengguna

Lakukan tiga langkah ini untuk setiap orang yang akan memakai CAMP.

1. **Izin baca ke site (data rekap):**
   1. Buka site CAMP, klik **⚙ Settings**, lalu **Site permissions**.
   2. Klik **Share site only**. **Jangan** pakai _Add members to group_, karena itu memberi izin edit.
   3. Ketik nama atau email orangnya, pilih izin **Read**, hapus centang _Send email_ kalau tidak perlu, lalu klik
      **Add**.
2. **Akses aplikasi:**
   1. Buka **https://make.powerapps.com**, lalu **Apps**.
   2. Klik **…** pada aplikasi **CAMP**, lalu **Share**.
   3. Ketik nama atau email orang yang sama, lalu klik **Share**.
   4. **Jangan** centang _Co-owner_, dan **jangan** pernah membagikan ke _Everyone_ atau seluruh organisasi.
3. **Daftarkan di CAMP_Users** (langkah C) dengan perannya.

Orang itu lalu membuka aplikasi dari link di email undangan, atau dari **https://make.powerapps.com > Apps > CAMP**.

### H.3 Mencabut akses

1. Isi **Aktif = No** di CAMP_Users. Aplikasi langsung menolak orang itu.
2. Hapus izinnya di **Site permissions**: klik namanya, lalu **Remove**.
3. Hapus juga dari daftar **Share** aplikasi.

### H.4 Yang perlu diketahui

- Pengguna dengan izin **Read** bisa membuka list `CAMP_Rekap`, `CAMP_Periode`, `CAMP_Users`, dan `CAMP_Vokasi`
  langsung di SharePoint. Tidak hanya lewat aplikasi, karena begitulah cara Power Apps membaca data. Mereka tidak
  bisa mengubahnya.
  - Rekap hanya berisi angka per departemen, bukan data per karyawan.
  - `CAMP_Vokasi` berisi nama peserta Vokasi. Kalau ini dianggap sensitif, beri tahu saya; tahap berikutnya bisa
    memindahkan data Vokasi ke rekap juga.
- Flow, Office Script (di OneDrive Anda), dan aplikasi semuanya **milik Anda**. Kalau suatu saat Anda pindah tugas,
  tambahkan satu orang kepercayaan sebagai **Owner** site dan **Co-owner** aplikasi/flow supaya CAMP tetap berjalan.
- Cek berkala di **⚙ Settings > Site permissions** bahwa hanya orang yang Anda kenal yang terdaftar.

---

## I. Data tambahan Dashboard: Posisi, Labor Type, Age Movement

Bagian ini mengisi **Breakdown Posisi (Struktural)**, **Labor Type Movement**, dan **Age Movement**. Datanya ikut
direkap oleh Office Script ke 4 kolom baru di **CAMP_Rekap** (berisi teks JSON), jadi tidak perlu list atau flow baru.
Kerjakan berurutan: kolom dulu, lalu script, flow, upload ulang, baru aplikasi.

### I.1 Menambah 4 kolom di CAMP_Rekap

1. Buka site **CAMP**, lalu klik **CAMP_Rekap** di menu kiri.
2. Klik **+ Add column** (di kanan judul kolom terakhir), pilih **Multiple lines of text**, lalu **Next**.
3. Isi **Name**: `PosisiJson`. Pastikan **Use enhanced rich text** _mati_ (teks biasa). Klik **Save**.
4. Ulangi untuk `LaborJson`, `UmurJson`, dan `PensiunJson`. Nama harus persis sama (huruf besar/kecil
   berpengaruh).

### I.2 Mengganti Office Script

1. Buka Excel for the web (site CAMP, lalu **Documents**, **+ New**, **Excel workbook**), lalu tab **Automate**.
2. Klik **All scripts**, lalu buka **ZparRekap**.
3. Di editor: **Ctrl+A**, **Delete**, lalu tempel isi terbaru `office-scripts/ZparRekap.ts`. Tersimpan otomatis.

### I.3 Memperbarui flow

1. Buka flow **CAMP - Proses ZPAR**, lalu klik **Edit**.
2. Klik aksi **Run script**. Pada **Script**, pilih ulang **ZparRekap** (supaya Power Automate membaca output
   baru). Biarkan **periodeManual** kosong.
3. Buka **Apply to each** yang berisi **Create item** ke **CAMP_Rekap**, lalu klik **Create item**.
4. Klik **Show all** (Advanced parameters). Empat kolom baru muncul. Isi masing-masing dengan dynamic content
   bernama sama dari _Run script_ (**PosisiJson**, **LaborJson**, **UmurJson**, **PensiunJson**). Kalau tidak
   muncul, pakai ekspresi (**fx**) `items('Apply_to_each')?['PosisiJson']` dan seterusnya (ganti
   `Apply_to_each` dengan nama loop itu, spasi jadi `_`).
5. Klik **Save**.

### I.4 Upload ulang ZPAR

1. Klik **Test**, lalu **Manually**, lalu **Test**.
2. Di library **ZPAR Upload**, hapus file ZPAR lalu upload lagi.
3. Setelah semua langkah hijau, buka **CAMP_Rekap**: kolom **PosisiJson** dan lainnya terisi teks seperti
   `[{"k":"TM","n":12}]`.
4. Ulangi upload untuk ZPAR bulan-bulan lain tahun fiskal ini kalau ingin Labor Type Movement terisi per bulan.

### I.5 Memperbarui aplikasi

1. Di Power Apps Studio, buka panel **Data**, klik **⋯** pada **CAMP_Rekap**, lalu **Refresh**.
2. Ganti layar Dashboard dengan `screens/Dashboard.pa.yaml` terbaru (layar kosong sementara, hapus
   **scrDashboard**, paste, **Move up**, hapus layar kosong).
3. Tekan **F5**. Di tab **Demography**: Breakdown Posisi terisi, **Age Movement** menampilkan forecast (klik batang
   untuk daftar yang pensiun), dan **Labor Type Movement** menampilkan tabel Labor Type per bulan.

Catatan: berbeda dengan CAMP web, filter Labor Type/Status/Posisi di Age Movement dan detail New In/Retagging di
Labor Type Movement belum ada, karena keduanya butuh data per karyawan.

## J. Dashboard Tahap 1: filter lengkap, Pergerakan Bulan Ini, Span of Control

Layar Dashboard versi ini memakai 3 kolom baru dan ZPAR lengkap (Active **dan** Terminated). Urutkan langkahnya:

1. Di list **CAMP_Rekap**, tambah kolom:
   - **PersArea**: Single line of text.
   - **DetailJson**: Multiple lines of text, plain text.
   - **MoveJson**: Multiple lines of text, plain text.
2. Buka Office Script **ZparRekap2** di Excel online, ganti seluruh isinya dengan `office-scripts/ZparRekap.ts`, lalu
   klik **Save script**.
3. Di flow **CAMP - Proses ZPAR**:
   - Di **Run script**, pilih ulang script **ZparRekap2** supaya output barunya terbaca. Biarkan **periodeManual**
     kosong.
   - Di **Create item** (CAMP_Rekap), isi **PersArea**, **DetailJson** dan **MoveJson** dari dynamic content
     _Run script_ dengan nama yang sama. **Save**.
4. Upload ZPAR bulan ini ke library **ZPAR Upload** dengan nama file baru. Baris EG **Terminated** ikut di dalam
   file: dari situ dihitung angka **Out**.
5. Di Power Apps Studio, refresh **CAMP_Rekap** di panel Data, lalu ganti layar Dashboard dengan
   `screens/Dashboard.pa.yaml` (cara sama dengan I.5).
6. Tekan **F5**.

Isi tab Demography, berurutan: Executive Summary (bisa ditutup, tombol **Salin teks**), Total Manpower, Manpower
Movement, Pergerakan Bulan Ini (klik kotak untuk ringkasan dan daftar nama), Span of Control, Jumlah MP per Labor Type,
Labor Type Movement, Age Movement.

Batasan Tahap 1:

- Filter Labor Type dan Posisi tidak berlaku untuk Manpower Movement, Age Movement dan Vokasi (datanya belum per labor
  type/posisi). Angka Vokasi juga 0 jika filter Pers Area atau Status dipakai.
- Kolom **Naik/turun** dan perbandingan bulan lalu hanya muncul jika ZPAR bulan sebelumnya sudah pernah diupload.
- Ganti Labor Type dan pengecekan Out terhadap ZPAR bulan lalu masuk Tahap 2.

## K. Tab Perbandingan dan rincian Labor Type

Tab **Perbandingan** membandingkan dua bulan orang per orang (Masuk, Keluar, Pindah labor, Pindah unit, Ganti posisi,
Naik kelas, jumlah per dimensi). Angka **Naik / turun** di card Jumlah MP per Labor Type kini
bisa diklik untuk rinciannya. Keduanya memakai kolom baru **PeopleJson**:

1. Di list **CAMP_Rekap**, tambah kolom **PeopleJson**: Multiple lines of text, plain text.
2. Ganti isi Office Script **ZparRekap2** dengan `office-scripts/ZparRekap.ts`, lalu **Save script**.
3. Di flow, buka **Run script** dan pilih ulang script-nya, lalu di **Create item** isi **PeopleJson** dari dynamic
   content _Run script_. **Save**.
4. Di **All runs**, centang semua run yang **Succeeded** (setiap bulan ZPAR) lalu **Resubmit**, supaya PeopleJson
   terisi untuk semua bulan.
5. Di Power Apps, refresh **CAMP_Rekap**, ganti layar Dashboard dengan `screens/Dashboard.pa.yaml`, lalu tekan **F5**.

Catatan: perbandingan hanya bisa untuk bulan yang PeopleJson-nya sudah terisi. Alasan keluar diambil dari baris EG
Terminated di ZPAR bulan-bulan di antaranya; jika tidak ada, tertulis "Tidak tercatat".

---

## L. Tab Monitoring (layar baru) dan rincian Perbandingan

Tab **Monitoring** sekarang berada di layar terpisah, **scrMonitoring**, karena isinya terlalu besar untuk digabung
dengan Dashboard. Tab di atas tetap sama; klik **Monitoring** akan pindah layar, lalu klik **Demography** atau
**Perbandingan** untuk kembali (filter dan hasil perbandingan tidak hilang). Monitoring memakai filter Pers Area,
Directorate, Division, Department, Labor Type, dan Posisi yang sedang dipilih di Dashboard.

Isi Monitoring, berurutan: Total Demand vs Total Supply, Simulasi Demand & Supply Total, PKWT Monitoring, Vokasi
Monitoring, Permanen Monitoring, Project Monitoring, Takt Time Monitoring, dan Kaizen Labor A/F & B/C. Semua kotak
ringkasan bisa diklik; daftar di bawahnya menyesuaikan.

Di tab **Perbandingan**, tabel _Jumlah per dimensi_ (Labor Type, Posisi, Status, Department) menampilkan Bulan X,
Bulan Y, dan Naik / turun. Klik angka **Naik / turun** untuk rinciannya: Masuk baru, Pindahan dari dimensi lain,
Keluar, Pindah ke dimensi lain, dan daftar namanya. Matriks pindah Labor Type dihapus.

### L.1 Tanggal masuk untuk PKWT

Tanggal kontrak berakhir dihitung dari **Tgl Masuk** di ZPAR: + 24 bulan untuk Kontrak 1.1 / 1.2, + 36 bulan untuk
Kontrak 2. Office Script sekarang ikut menyimpan Tgl Masuk karyawan kontrak.

1. Ganti isi Office Script **ZparRekap2** dengan `office-scripts/ZparRekap.ts`, lalu **Save script**.
2. Upload ulang (atau **Resubmit** run) ZPAR bulan terakhir supaya PeopleJson-nya berisi Tgl Masuk. Bulan-bulan
   lama tidak perlu.

### L.2 Empat list baru

Keempat list ini **tidak diisi oleh flow ZPAR**; isinya diinput sendiri. File `templates/CAMP_list_baru.xlsx` berisi
satu sheet per list dengan nama kolom yang sudah benar, dan sheet `CAMP_Area` sudah terisi Pers Area dari ZPAR (cek
pengelompokannya). Cara cepat mengisi: buka list, klik **Edit in grid view**, lalu copy-paste baris dari Excel. Kolom
**Rencana** di `CAMP_RencanaBaris` diisi dengan memilih nama rencananya di grid.

Buat dengan cara B.1 dan B.3. Ada dua tipe kolom baru yang belum ada di B.2:

- **Choice**: saat **+ Add column**, pilih **Choice**, isi pilihannya satu per baris persis seperti di tabel.
- **Lookup**: pilih **Lookup**, lalu pada **Select a list as a source** pilih list yang disebut di tabel dan kolom
  **Title**.

**1) `CAMP_Area`**: pengelompokan Pers Area untuk aturan _Cross area_. Kolom **Title** diisi nama Pers Area
**persis** seperti di ZPAR (lihat filter Pers Area di Dashboard). Satu baris per Pers Area.

| Nama kolom | Tipe                | Keterangan                                                                      |
| ---------- | ------------------- | ------------------------------------------------------------------------------- |
| Title      | (bawaan)            | nama Pers Area, misalnya `Karawang 1`                                           |
| Grup       | Single line of text | plant yang boleh saling mengisi saat _Cross area: Tidak_: `STR`, `KRW 1-2`, `KRW 3` |
| Kota       | Single line of text | `STR` atau `KRW`; dipakai saat _Cross area: Partial_                           |

Contoh: Sunter 1 dan Sunter 2 → Grup `STR`, Kota `STR`; Karawang 1 dan Karawang 2 → Grup `KRW 1-2`, Kota `KRW`;
Karawang 3 → Grup `KRW 3`, Kota `KRW`. Head Office → Grup `HO`, Kota `HO` (hanya tercampur dengan area lain saat _All Area_). Pers Area yang tidak terdaftar dianggap grup sendiri.

**2) `CAMP_Pemenuhan`**: hasil review dan pemenuhan pengganti untuk PKWT, Vokasi, dan Permanen. Satu baris per orang
yang kontraknya berakhir, pensiun, atau resign.

| Nama kolom     | Tipe                | Keterangan                                                        |
| -------------- | ------------------- | ----------------------------------------------------------------- |
| Noreg          | Single line of text | Noreg orang yang berakhir                                         |
| Nama           | Single line of text |                                                                   |
| Jenis          | Choice              | `PKWT`, `Vokasi`, `Permanen`                                      |
| Division       | Single line of text | persis seperti di ZPAR                                            |
| Dept           | Single line of text | persis seperti di ZPAR                                            |
| TglBerakhir    | Date and time       | tanggal saja                                                      |
| Hasil          | Choice              | `Continue`, `Terminate` (PKWT); `Lanjut`, `Selesai` (Vokasi); kosongkan untuk Permanen |
| Diganti        | Choice              | `Ya`, `Tidak`                                                     |
| PenggantiNama  | Single line of text | diisi saat pengganti sudah ada                                    |
| PenggantiNoreg | Single line of text |                                                                   |
| TglTerisi      | Date and time       | tanggal saja                                                      |

- PKWT dan Vokasi tanpa baris di list ini dianggap **Belum direview**. Permanen tanpa baris dianggap **Belum
  ditentukan** (tetap dihitung sebagai demand).
- **Resign permanen** dimasukkan dengan Jenis `Permanen` dan TglBerakhir = tanggal keluar.

**3) `CAMP_Rencana`**: satu baris per Project, perubahan Takt Time, atau kelompok Kaizen. Kolom **Title** = nama.

| Nama kolom  | Tipe                | Keterangan                                       |
| ----------- | ------------------- | ------------------------------------------------ |
| Title       | (bawaan)            | nama project / plant takt / nama kaizen          |
| Jenis       | Choice              | `Project`, `Takt`, `Kaizen`                      |
| Status      | Choice              | `Persiapan`, `Berjalan`, `Selesai`               |
| TglSOP      | Date and time       | SOP project atau tanggal berlaku takt            |
| Plant       | Single line of text | untuk Takt                                       |
| TaktSebelum | Number              | menit, 2 desimal                                 |
| TaktSesudah | Number              | menit, 2 desimal                                 |
| LaborGroup  | Choice              | `A/F`, `B/C` (untuk Kaizen)                      |

**4) `CAMP_RencanaBaris`**: kebutuhan dan release MP per departemen untuk setiap rencana. Satu rencana bisa punya
banyak baris dengan tanggal yang berbeda-beda (bertahap).

| Nama kolom  | Tipe                | Keterangan                                                          |
| ----------- | ------------------- | ------------------------------------------------------------------- |
| Title       | (bawaan)            | aktivitas / keterangan (boleh kosong)                               |
| Rencana     | Lookup              | ke list **CAMP_Rencana**, kolom Title                               |
| Division    | Single line of text | persis seperti di ZPAR                                              |
| Dept        | Single line of text | persis seperti di ZPAR                                              |
| PersArea    | Single line of text | kosongkan untuk memakai Pers Area dept tersebut                     |
| StatusMP    | Choice              | `Kontrak`, `Permanen`, `Vokasi`                                     |
| MPRole      | Single line of text | misalnya `Proses`, `Backup`                                         |
| LaborType   | Single line of text | `A`, `F`, `B1`, ... (kosong = bebas)                                |
| Posisi      | Single line of text | `TM`, `TL`, `GL`, ... (kosong = bebas)                              |
| Qty         | Number              |                                                                     |
| TglButuh    | Date and time       | mulai butuh MP (kosong jika baris ini hanya release)                |
| TglRelease  | Date and time       | MP dilepas (kosong = tidak dilepas)                                 |
| Terisi      | Number              | kebutuhan yang sudah terpenuhi                                      |
| AdaNama     | Number              | MP release yang sudah ada namanya (Kaizen)                          |
| Diutilisasi | Number              | MP release yang sudah terserap                                      |

### L.3 Akses tetap privat

Keempat list baru ada di site CAMP, jadi otomatis mengikuti izin site dari bagian H: hanya Anda yang bisa mengubah,
pengguna yang Anda tambahkan hanya bisa membaca. **Jangan** klik _Share_ pada list-list ini dan jangan membuat izin
khusus. `CAMP_Pemenuhan` berisi nama karyawan; perlakukan sama seperti `CAMP_Vokasi` (lihat H.4).

### L.4 Memasang layar

1. Di Power Apps Studio, panel **Data** > **+ Add data** > **SharePoint** > site CAMP, centang **CAMP_Area**,
   **CAMP_Pemenuhan**, **CAMP_Rencana**, **CAMP_RencanaBaris**, lalu **Connect**. Refresh juga **CAMP_Rekap**.
2. Ganti layar Dashboard dengan `screens/Dashboard.pa.yaml`: hapus **scrDashboard** lama, lalu paste seperti G.5.
3. Buka `screens/Monitoring.pa.yaml`, salin seluruh isinya, lalu di Tree view klik **…** pada **scrDashboard** dan
   pilih **Paste**. Layar **scrMonitoring** muncul. File ini besar; tunggu sampai paste selesai.
4. Pastikan **scrDashboard** tetap paling atas di Tree view.
5. Tekan **F5**, buka tab **Monitoring**. Card yang list-nya masih kosong menampilkan pesan "Belum ada data".

### L.5 Cara kerja simulasi

- **Demand** per bulan: PKWT Terminate yang belum terisi, plus PKWT yang belum direview × persentase terminate
  bulan itu; Vokasi dan Permanen yang belum terisi atau belum ditentukan; kebutuhan Project dan Takt Time yang
  belum terisi. Demand bulan lalu yang belum terisi ikut dihitung di bulan pertama.
- **Supply**: release Kaizen A/F, Kaizen B/C, Project, dan Takt Time sesuai TglRelease (bisa dimatikan satu per satu),
  plus angka **MP excess di Supply Pool** yang Anda isi sendiri.
- Pencocokan: demand paling awal diisi lebih dulu dari supply yang paling lama tersedia. Vokasi hanya boleh mengisi
  demand Vokasi. Shop, Plant, Labor type, dan Posisi bisa diatur **Sama** atau **Boleh beda**. Jika Plant boleh beda,
  **Cross area** menentukan jangkauannya: _Tidak_ (dalam grup `CAMP_Area`), _Partial_ (dalam kota yang sama), atau
  _All Area_. **Leader: Exclude** berarti supply berposisi DpH, SH, GL, atau TL tidak dipakai.
- **Hasil per skenario** dihitung saat panelnya dibuka; klik satu baris untuk memakai aturannya.

---

## M. Mempercepat flow ZPAR (tulis per 50 baris)

Satu ZPAR menghasilkan sekitar 550 baris rekap. Dengan langkah E.3 dan E.4, flow menjalankan sekitar 1.100 aksi per
upload (hapus satu per satu, lalu buat satu per satu). Lisensi Microsoft 365 punya batas jumlah aksi per hari, jadi
kalau beberapa bulan di-upload atau di-resubmit sekaligus, Power Automate menahan flow (_throttling_) dan run
terlihat berhenti-jalan. Cara di bawah memakai **$batch** SharePoint: puluhan baris dikirim dalam satu aksi, sehingga
satu upload hanya sekitar 30 aksi. Semua aksi yang dipakai standar (tidak perlu Premium).

Office Script terbaru (bagian L.1) sudah menyiapkan isi batch-nya. Kalau belum, ganti dulu script **ZparRekap2**
dengan `office-scripts/ZparRekap.ts`.

### M.1 Run script: isi siteUrl

1. Buka flow **CAMP - Proses ZPAR**, klik **Edit**, lalu klik aksi **Run script**. Kalau kotak **siteUrl** belum
   muncul, pilih ulang **Script**-nya.
2. Isi **siteUrl**: `https://tmmin.sharepoint.com/sites/CAMP`

### M.2 Compose CRLF (baris baru)

1. Tepat di bawah **Run script**, tambahkan aksi **Compose** (Data Operation). Klik **…**, **Rename**, beri nama
   `CRLF`.
2. Di **Inputs**, klik ikon **fx** dan isi: `decodeUriComponent('%0D%0A')`, lalu **Add**.

### M.3 Ganti cara menghapus rekap lama (E.3)

1. Biarkan aksi **Get items** dari E.3. Hapus **Apply to each** yang berisi **Delete item** (klik **…** pada Apply to
   each itu, lalu **Delete**).
2. Di bawah Get items, tambahkan aksi **Select** (Data Operation):
   - **From:** dynamic content **value** (dari Get items).
   - Klik ikon **Switch Map to text mode** (ikon T di kanan kotak Map), lalu klik **fx** dan tempel:

     ```
     concat('--changeset_hapus', outputs('CRLF'), 'Content-Type: application/http', outputs('CRLF'), 'Content-Transfer-Encoding: binary', outputs('CRLF'), outputs('CRLF'), 'DELETE https://tmmin.sharepoint.com/sites/CAMP/_api/web/lists/getbytitle(''CAMP_Rekap'')/items(', item()?['ID'], ') HTTP/1.1', outputs('CRLF'), 'If-Match: *', outputs('CRLF'), outputs('CRLF'))
     ```

3. Tambahkan **Apply to each**. Pada **Select an output**, klik **fx** dan isi: `chunk(body('Select'), 100)`
4. Di dalamnya, tambahkan **Send an HTTP request to SharePoint**:
   - **Site Address:** CAMP
   - **Method:** POST
   - **Uri:** `_api/$batch`
   - **Headers:** `Content-Type` = `multipart/mixed; boundary=batch_hapus`, dan `Accept` = `application/json;odata=nometadata`
   - **Body:** klik **fx** dan tempel:

     ```
     concat('--batch_hapus', outputs('CRLF'), 'Content-Type: multipart/mixed; boundary=changeset_hapus', outputs('CRLF'), outputs('CRLF'), join(item(), ''), '--changeset_hapus--', outputs('CRLF'), '--batch_hapus--', outputs('CRLF'))
     ```

### M.4 Ganti cara menulis rekap baru (E.4)

1. Hapus **Apply to each** yang berisi **Create item** (CAMP_Rekap).
2. Tambahkan **Apply to each** baru. Pada **Select an output**, pilih dynamic content **batches** (dari Run script).
3. Di dalamnya, tambahkan **Send an HTTP request to SharePoint**:
   - **Site Address:** CAMP
   - **Method:** POST
   - **Uri:** `_api/$batch`
   - **Headers:** `Content-Type` = `multipart/mixed; boundary=batch_camp`, dan `Accept` = `application/json;odata=nometadata`
   - **Body:** dynamic content **Current item** (atau **fx**: `item()`)
4. Klik **…** pada Apply to each ini, **Settings**, nyalakan **Concurrency control**, isi **Degree of Parallelism** =
   `4`.

### M.5 Cek hasilnya

SharePoint menjawab "berhasil" untuk satu batch walaupun ada baris di dalamnya yang gagal, jadi flow perlu menghitung
ulang.

1. Di bawah Apply to each M.4, tambahkan **Get items** (SharePoint). Rename menjadi `Cek rekap`.
   - **List Name:** `CAMP_Rekap`, **Filter Query:** `Periode eq '[periode]'` (sama seperti E.3), **Top Count:**
     `5000`
2. Tambahkan **Condition**. Kiri: **fx** `length(body('Cek_rekap')?['value'])`. Operator: **is not equal to**.
   Kanan: dynamic content **jumlahBaris** (dari Run script).
3. Di cabang **True**, tambahkan **Terminate**: **Status** = Failed, **Message** =
   `Jumlah baris CAMP_Rekap tidak sesuai. Buka output Send an HTTP request dan cari kata "error".`
4. Langkah E.5 (CAMP_Periode) tetap seperti semula, di bawah Condition.
5. **Save**, lalu upload satu file ZPAR untuk mencoba. Jika run **Succeeded**, jumlah baris CAMP_Rekap untuk
   periode itu sama dengan **jumlahBaris** di output Run script.

Upload beberapa bulan sekaligus: upload file **satu per satu**, tunggu run sebelumnya **Succeeded** baru upload
berikutnya, mulai dari bulan paling lama. Dengan begitu periode terakhir yang tertandai **Aktif** adalah bulan terbaru.

Kalau ingin kembali ke cara lama, kosongkan **siteUrl**: script kembali mengeluarkan **rekap** seperti biasa.

## N. Profil MP (di tab Perbandingan)

Di bawah tabel _Jumlah per dimensi_ pada tab **Perbandingan** sekarang ada card **Profil MP**. Ketik nama atau noreg,
pilih orangnya, lalu card menampilkan:

- **Posisi saat ini**: noreg, posisi, labor type, kelas (EG/ESG), status, pendidikan, usia, Pers Area, Directorate,
  Division, Department, Section, Line, dan Group (Line dan Group hanya muncul kalau ada isinya).
- **Service year**, **lama di kelas**, **posisi pernah dijabat**, **ICT/GST**, dan **hitung mundur** ke tanggal
  pensiun (Permanen), review kontrak (Kontrak), atau akhir vokasi (Vokasi), dalam format _X th X bl X hari_.
- **Perjalanan kelas**: bulatan per kelas dengan lamanya di kelas itu.
- **Riwayat perubahan**: baris teratas adalah perubahan terakhir sampai sekarang.
- **Riwayat ICT / GST** dan **Riwayat MP release** (Kaizen / Attarimae / TT Down / Project).
- **Catatan MP**: tambah catatan dan lihat riwayatnya (isi, siapa yang membuat, tanggal dan jam).

### N.1 Tiga list baru

Buat dengan cara B.1 dan B.3 (kolom **Title** dibuat tidak wajib). Tipe **Choice** dijelaskan di L.2.

**1) `CAMP_Riwayat`**: riwayat per orang per bulan. **Diisi otomatis oleh flow**, jangan diisi manual.

| Nama kolom | Tipe                                   | Keterangan                                   |
| ---------- | -------------------------------------- | -------------------------------------------- |
| Periode    | Single line of text                    | `YYYY-MM`; **buat index**                    |
| Bucket     | Single line of text                    | 2 karakter terakhir noreg; **buat index**    |
| Data       | Multiple lines of text, **plain text** | data orang-orang di bucket itu bulan itu     |

**2) `CAMP_ReleaseMP`**: nama MP hasil release. **Diisi manual** (copy-paste dari Excel lewat _Edit in grid view_).

| Nama kolom | Tipe                | Keterangan                                                   |
| ---------- | ------------------- | ------------------------------------------------------------ |
| Title      | (bawaan)            | **Noreg** MP yang di-release; **buat index**                 |
| Nama       | Single line of text |                                                              |
| Jenis      | Choice              | `Kaizen`, `Attarimae`, `TT Down`, `Project`                  |
| Rencana    | Single line of text | nama kaizen / plant takt / project                           |
| TglRelease | Date and time       | pilih **Date only**                                          |
| DeptAsal   | Single line of text | persis seperti di ZPAR                                       |
| DeptTujuan | Single line of text | kosongkan kalau belum ditempatkan                            |

**3) `CAMP_Catatan`**: catatan per MP. **Diisi dari aplikasi.**

| Nama kolom | Tipe                                   | Keterangan                                        |
| ---------- | -------------------------------------- | ------------------------------------------------- |
| Title      | (bawaan)                               | **Noreg** MP; **buat index**                      |
| Nama       | Single line of text                    |                                                   |
| Isi        | Multiple lines of text, **plain text** | isi catatan                                       |
| Asal       | Single line of text                    | menu tempat catatan dibuat, misalnya `Profil MP`  |

Siapa yang membuat dan kapan tidak perlu kolom sendiri: SharePoint mengisi **Created By** dan **Created** otomatis,
jadi nama pembuat tidak bisa dipalsukan.

### N.2 Izin menulis khusus untuk `CAMP_Catatan`

Semua list lain tetap **hanya baca** untuk pengguna. Hanya `CAMP_Catatan` yang boleh ditulis, dan setiap orang
hanya bisa mengubah catatannya sendiri.

1. Buka list **CAMP_Catatan**, **⚙ Settings** > **List settings** > **Permissions for this list**.
2. Klik **Stop Inheriting Permissions**, lalu **OK**.
3. Centang grup pembaca (biasanya _CAMP Visitors_, atau nama-nama orang yang Anda tambahkan di H.2), klik **Edit
   User Permissions**, pilih **Contribute**, lalu **OK**. Jangan ubah grup _CAMP Owners_.
4. Kembali ke **List settings** > **Advanced settings**:
   - **Read access**: _Read all items_.
   - **Create and Edit access**: _Create items and edit items that were created by the user_.
   - Klik **OK**.
5. Pengguna baru yang nanti ditambahkan lewat H.2 juga perlu langkah 3 ini kalau tidak masuk grup _CAMP Visitors_.

### N.3 Office Script dan flow

1. Ganti isi Office Script **ZparRekap2** dengan `office-scripts/ZparRekap.ts` terbaru, lalu **Save script**.
   Script sekarang juga membaca kolom **Line**, **Group**, dan **Tingkat Pendidikan** dari ZPAR, dan menambah
   data `CAMP_Riwayat` (di **batches** untuk cara cepat, atau di output **riwayat** untuk cara lama).
2. Buka flow **CAMP - Proses ZPAR** > **Edit**. Di **Run script**, pilih ulang script-nya supaya output barunya
   terbaca.
3. Tambahkan penghapusan riwayat lama, supaya upload ulang bulan yang sama tidak membuat data ganda. Letakkan di
   jalur utama (tidak di dalam loop), di bawah **For each** / **Apply to each** yang menghapus rekap lama dan
   **sebelum** Apply to each yang menulis rekap:
   1. **Get items** (SharePoint). Rename menjadi `Riwayat lama`. **Site Address:** CAMP, **List Name:**
      `CAMP_Riwayat`, **Top Count:** `5000`. **Filter Query:** klik ikon **fx** (bukan ikon petir), tempel rumus
      di bawah, lalu **Add**. Jangan memilih periode dari daftar dynamic content: chip yang namanya mirip bisa
      berasal dari daftar, lalu Power Automate membungkus aksi ini dengan For each.

      ```
      concat('Periode eq ''', outputs('Run_script')?['body/result/periode'], '''')
      ```

      Kalau aksi Office Script di flow Anda bernama lain (misalnya _Run script 1_), ganti `Run_script` menjadi
      `Run_script_1`.

   
2. **For each** di bawahnya. **Select an output:** **value** dari _Riwayat lama_.
   3. Di dalam For each itu: **Delete item**. **Site Address:** CAMP, **List Name:** `CAMP_Riwayat`, **Id:** klik
      **fx**, isi `item()?['ID']`, lalu **Add**. (Jangan pilih ID dari daftar dynamic content, supaya tidak
      dibungkus loop tambahan.)
4. Penulisan riwayat baru tergantung cara flow menulis rekap:
   - **Apply to each berisi Send an HTTP request** (cara cepat, bagian M): tidak perlu apa-apa, riwayat sudah ikut
     di **batches**.
   - **Apply to each berisi Create item** (cara lama): di bawah Apply to each itu, tambahkan **Apply to each** baru.
     **Select an output:** dynamic content **riwayat** dari Run script. Di dalamnya tambahkan **Create item**:
     **Site Address:** CAMP, **List Name:** `CAMP_Riwayat`, lalu isi **Periode**, **Bucket**, dan **Data** dengan
     dynamic content yang bernama sama dari **riwayat** (Run script).
5. **Save**.
6. Isi riwayat bulan-bulan lama: di **All runs**, **Resubmit** run yang **Succeeded** untuk setiap bulan ZPAR,
   **satu per satu dari bulan paling lama**, tunggu sampai Succeeded baru lanjut. Bulan terakhir di-resubmit paling
   akhir supaya tetap tertandai **Aktif**. Riwayat hanya sejauh bulan yang ada di CAMP_Riwayat.

### N.4 Memasang layar

1. Di Power Apps Studio, panel **Data** > **+ Add data** > **SharePoint** > site CAMP, centang **CAMP_Riwayat**,
   **CAMP_ReleaseMP**, dan **CAMP_Catatan**, lalu **Connect**.
2. Ganti layar Dashboard dengan `screens/Dashboard.pa.yaml` seperti L.4 langkah 2. Layar Monitoring tidak berubah.
3. Tekan **F5**, buka tab **Perbandingan**, gulir ke bawah sampai card **Profil MP**, ketik nama, lalu pilih orangnya.

### N.5 Cara kerja

- **Riwayat perubahan** membandingkan data ZPAR orang itu bulan per bulan. Baris baru dimulai setiap kali
  **Posisi, Labor type, Kelas, Department, Section, Line, atau Status** berubah. Group tidak dihitung. Nilai yang
  berubah dibanding baris sebelumnya ditulis tebal biru.
- Tanda **≥** berarti orang itu sudah seperti itu sejak bulan pertama yang ada di CAMP_Riwayat, jadi lama
  sebenarnya bisa lebih panjang. ZPAR tidak punya kolom tanggal naik kelas, jadi **lama di kelas** dihitung dari data
  bulanan ini.
- **ICT / GST** dibaca dari Status: _Outgoing ICT_ dengan kelas 7 ke atas dihitung ICT, di bawah 7 dihitung GST
  (sama seperti Pergerakan Bulan Ini); _Incoming ICT_ ditampilkan sebagai ICT Incoming.
- **Hitung mundur**: Permanen ke tanggal 1 bulan setelah usia 55; Kontrak 1.1 / 1.2 ke Tgl Masuk + 24 bulan,
  Kontrak 2 ke Tgl Masuk + 36 bulan; Vokasi ke **TglEnded** di CAMP_Vokasi. Kotaknya berwarna oranye kalau kurang
  dari 3 bulan.
- **Pencarian** memakai MP di periode terbaru dan peserta Vokasi yang masih aktif.
- Kolom **Asal** di CAMP_Catatan disiapkan untuk menu lain (misalnya Demand & Supply) yang nanti juga bisa menulis
  catatan ke list yang sama.

### N.6 Privasi

`CAMP_Riwayat` berisi data per orang, termasuk **tanggal lahir** dan **pendidikan**, dan `CAMP_Catatan` berisi
catatan tentang orang. Pengguna yang punya izin baca bisa membuka list ini langsung di SharePoint (begitulah cara
Power Apps membaca data, lihat H.4). Jadi tetap tambahkan pengguna **satu per satu** dan hanya orang yang memang
boleh melihat data karyawan. Jangan klik _Share_ pada list-list ini.

---

## Kalau ada masalah

| Masalah                                                    | Yang dicek                                                                                                   |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Tab **Automate** tidak ada di Excel                        | Office Scripts belum aktif; minta IT (langkah D).                                                           |
| Flow **Run script** gagal: _script not found_              | Nama script harus persis `ZparRekap`, disimpan dengan akun yang sama dengan pemilik flow.                   |
| Flow gagal: _Kolom wajib tidak ditemukan_                  | File ZPAR harus punya header di baris 1, dengan kolom `Noreg` dan `Status`.                                 |
| Flow gagal: _Periode tidak ditemukan_                      | Kolom `Period` kosong atau tidak ada; isi **periodeManual** di langkah E.2 dengan format `YYYY-MM`.          |
| Create item gagal: _Title is required_                     | Langkah B.3 terlewat di list itu.                                                                            |
| Paste YAML: error pada kontrol tertentu (Gallery/Container) | Sisipkan kontrol itu manual (**Insert**), klik kanan, pilih **View code**, salin, lalu kirim ke saya untuk disesuaikan. |
| Flow berhenti di **Cek rekap** (M.5)                       | Buka output **Send an HTTP request**; pesan `error` biasanya berarti nama kolom di CAMP_Rekap berbeda ejaan dengan bagian B.4/I/K. |
| Paste tidak melakukan apa-apa                              | Izin clipboard (G.4) belum diberikan.                                                                        |
| Rumus bergaris merah setelah paste                         | Nama list atau kolom berbeda ejaan dengan panduan ini. Cek huruf besar/kecil.                               |
| Dashboard kosong atau angka 0                              | Belum ada baris **Aktif = Yes** di CAMP_Periode, atau flow belum berhasil (bagian F).                       |
| Profil MP: "Riwayat MP ini belum ada"                      | List CAMP_Riwayat belum dibuat saat ZPAR di-upload, atau run lama belum di-**Resubmit** (N.3 langkah 5). |
| Profil MP: catatan gagal disimpan                          | Izin Contribute di CAMP_Catatan belum diberikan untuk orang itu (N.2).                                       |

---

## Lampiran: cara kerja dan isi paket

```
powerapps/
├─ README.md                      panduan ini
├─ preview-dashboard.png          perkiraan tampilan Dashboard
├─ office-scripts/ZparRekap.ts    Office Script: ZPAR (.xlsx) -> rekap per Dept × Status
├─ screens/Dashboard.pa.yaml      layar Dashboard (paste ke canvas app)
└─ screens/Monitoring.pa.yaml     layar Monitoring (paste ke canvas app, lihat bagian L)
```

Perkiraan tampilannya: simulasi dari YAML yang sama dengan angka contoh, bukan screenshot Power Apps.

![Perkiraan tampilan Dashboard](preview-dashboard.png)

**Kenapa datanya direkap?**

- Power Apps dengan SharePoint hanya menghitung maksimal **2.000 baris** untuk fungsi seperti `CountRows` dan `Sum`,
  padahal ZPAR berisi ±20.000 baris per bulan.
- Karena itu, saat upload, Office Script menghitung rekap per Directorat × Division × Dept × Status Kontrak, dan
  Dashboard membaca rekap itu.
- Aturannya sama dengan Upload Center CAMP:
  - Hanya EG `Active` yang dihitung.
  - **Kontrak** = Kontrak 1.1, 1.2, 2, dan AKTI.
  - Status lain masuk **Permanen**.
- Sudah dicek dengan file ZPAR uji: 3.008 MP, 1.290 Kontrak, 752 P. Angkanya sama persis dengan CAMP.

**Tahap berikutnya:** Monitoring PKWT dan Enrollment Review, Demand (add demand), Supply (add supply), dan halaman
Pengguna.
