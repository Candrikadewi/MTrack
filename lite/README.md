# CAMP Lite

CAMP Lite is **the real CAMP app in a single HTML file**. It runs the same pages, components, and engine as the
online version (`app/`, `components/`, `lib/`), bundled into [`dist/CAMP-Lite.html`](dist/CAMP-Lite.html)
(± 1.6 MB). It needs no server, login, or Supabase. Data is stored in a **OneDrive / SharePoint folder synced to
the laptop**, and everyone uses that same folder.

Supabase is replaced by a local database ([`app/localdb.ts`](app/localdb.ts)) that keeps the same
`createClient()` interface, including the database functions (RPCs) from `supabase/*.sql`. This means Dashboard,
Demand (Enrollment Review, Input Demand Baru: Project / Takt Up / Manual, Detail & Mapping), Supply (Takt Down,
Kaizen, Potential, Supply Pool), History, Handover, Project/Takt, and Upload Center all work as they do in CAMP.

## Data folder

```
CAMP Data/                    (shared folder in SharePoint/OneDrive)
├─ CAMP-Lite.html
└─ CAMP-Lite-data/            created automatically
   ├─ users.json                   accounts (Noreg, name, role), managed by the superadmin
   ├─ events/<noreg>.json          each person's input (only they write to it, signed)
   ├─ zpar/<id>.json.gz            employees for each ZPAR snapshot (from Upload Center)
   └─ blobs/…                      large data: Vokasi, PKWT reviews
```

- Every change (review result, candidate, verification, new project, Takt Down, and so on) is saved as an
  _event_ in the file of the person who made it. When the app opens, everyone's events are merged in time
  order. If two people change the same field, the later change wins.
- Large items (ZPAR employees, Vokasi uploads, PKWT reviews) are stored as compressed files: 3,000 employees
  take about 60 KB.
- Changes from others show up once OneDrive has synced. The app checks for them every 30 seconds, and the
  **Muat ulang** button forces it.
- The **Data Folder** page (click the folder name at the top of the page) lists the users and their recent
  activity.

## How to use

1. In SharePoint, click **Add shortcut to My files** (or **Sync**) on the `CAMP Data` folder.
2. Open `CAMP-Lite.html` in **Edge or Chrome** on a laptop.
3. Click **Pilih folder data**, choose `CAMP Data`, and allow _lihat dan edit_ (view and edit). Then log in
   with your **Noreg and password**. On later visits the folder and the session (12 hours) open automatically.
   - **First time on an empty folder:** the app asks you to create the **superadmin** account (Noreg, name,
     password). Only a superadmin can create other accounts.
   - The superadmin adds people on the **Pengguna** page (top bar): Noreg, name, role, and an initial password.
     From the same page they can change roles, deactivate accounts, reset forgotten passwords, and make someone
     else a superadmin.
   - Each person can change their own password in **Akun saya**.
4. The admin uploads ZPAR (and Vokasi) through **Upload Center**, just like in CAMP. PKWT reviews and Vokasi
   Ended demands are created automatically. CAMP's daily job runs when an admin or HR user opens the app.

| Role        | Access (same as CAMP)                                                          |
| ----------- | ------------------------------------------------------------------------------ |
| Superadmin  | Admin / PAD, plus managing users (Pengguna)                                     |
| HR          | Dashboard, Demand (Enrollment Review, verification), Supply, History           |
| Shop        | Dashboard, Demand (propose Kontrak candidates, confirm received), Supply        |
| Admin / PAD | Everything, including Upload Center, Input Demand Baru, New Supply, Handover   |
| Guest       | Dashboard only                                                                 |

### How login is protected without a server

- Passwords are stored only as PBKDF2 hashes (250,000 rounds) in `users.json`.
- `users.json` is **signed** with a key that only superadmins hold, and that key is encrypted with their
  password. If someone edits roles or accounts by hand, the signature fails and nobody can log in until the
  file is restored from OneDrive's Version history. Each browser also remembers the folder's key (the
  **kode** shown on the login screen), so replacing the whole file is detected too.
- Every person's input file is **signed** with their own key. A file edited by hand or written under someone
  else's name is ignored and listed as _Ditolak_ on the Data Folder page. Input made under a role the person
  never had is ignored too. Blob and ZPAR files must match the hash their writer signed.
- Limits: anyone with access to the folder can still read the data files (as they could before), and can
  delete them. Restrict the SharePoint folder to the CAMP team and keep Version history on. Choose strong
  passwords, because `users.json` is readable by everyone with folder access.

Other ways to open it:

- **Buka folder (lihat saja)**: for Firefox/Safari, phones, or when the HTML is opened inside another page. All
  data is shown, but changes are not saved.
- **Coba data contoh**: a synthetic plant (about 1,200 MP, 3 ZPAR months, Vokasi, a project, Takt Up/Down,
  Kaizen) run through CAMP's engine, with demo accounts (SA001 superadmin, PAD001, HR001, SHOP01, GUEST1;
  password `contoh123`). Nothing is saved.

## Limitations

- Not real-time like Supabase. Changes from others appear after sync (about 30 seconds to a few minutes).
- Edge/Chrome on desktop only (requires the File System Access API).
- SharePoint Online does not open `.html` files directly in the browser, so open the file from the synced
  folder.
- Do not edit or delete files inside `CAMP-Lite-data` by hand.

## Rebuilding

The UI comes straight from CAMP's source. Changes to `app/`, `components/`, or `lib/` are picked up on the
next build:

```
npm run build:lite
```

`lite/build.mjs` bundles `lite/app/main.tsx` with esbuild, swapping in `next/link`, `next/navigation`, and the
Supabase client from `lite/app/`. It compiles CAMP's Tailwind CSS (`app/globals.css`) and writes everything
into `dist/CAMP-Lite.html`.
