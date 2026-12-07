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
   ├─ events/<nama>-<peran>.json   each person's input (only they write to it)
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
3. Enter a name, choose a role, click **Pilih folder data**, choose `CAMP Data`, and allow _lihat dan edit_
   (view and edit). On later visits it opens automatically, or asks for permission once.
4. The admin uploads ZPAR (and Vokasi) through **Upload Center**, just like in CAMP. PKWT reviews and Vokasi
   Ended demands are created automatically. CAMP's daily job runs when an admin or HR user opens the app.

| Role        | Access (same as CAMP)                                                          |
| ----------- | ------------------------------------------------------------------------------ |
| HR          | Dashboard, Demand (Enrollment Review, verification), Supply, History           |
| Shop        | Dashboard, Demand (propose Kontrak candidates, confirm received), Supply        |
| Admin / PAD | Everything, including Upload Center, Input Demand Baru, New Supply, Handover   |
| Guest       | Dashboard only                                                                 |

The role is chosen by each user, so it is **not a security control**. Real write access is set by the folder
permissions in SharePoint. Every change is recorded with the user's name.

Other ways to open it:

- **Buka folder (lihat saja)**: for Firefox/Safari, phones, or when the HTML is opened inside another page. All
  data is shown, but changes are not saved.
- **Coba data contoh**: a synthetic plant (about 1,200 MP, 3 ZPAR months, Vokasi, a project, Takt Up/Down,
  Kaizen) run through CAMP's engine. Nothing is saved.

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
