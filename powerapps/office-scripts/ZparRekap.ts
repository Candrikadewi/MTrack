// Office Script "ZparRekap" for CAMP in Power Apps.
//
// Reads a ZPAR export (.xlsx, first sheet, header in row 1) and returns the
// headcount summary that CAMP_Rekap stores: one row per Directorat ×
// Division × Dept × Status Kontrak, with men/women/total. Same rules as
// CAMP's Upload Center (lib/parseFile.ts):
//   * only EG "Active" (or "A", or blank) is counted;
//   * rows whose Status can't be recognised are skipped (reported back);
//   * Kelompok "Kontrak" = Kontrak 1.1 / 1.2 / 2 and AKTI, everything else
//     (Permanen, Kontrak Profesi, Prolongation, Expatriate, ICT) = "Permanen".
//
// Each rekap row also carries JSON texts for the Dashboard, so no extra
// list (and no extra flow requests) is needed:
//   * PosisiJson  [{k:"DpH", n:1}, ...]   Breakdown Posisi (Struktural)
//   * LaborJson   [{k:"A", n:10}, ...]    Labor Type per period
//   * UmurJson    [{i:0, c:"Saat Ini", d:"yyyy-mm-dd", b1..b6, p}, ...]  Age Movement
//                 (buckets <20, 21-30, 31-40, 41-50, 51-54, 55; p = pensiun
//                 kumulatif; only Permanen retire, 1st of the month after 55)
//   * PensiunJson [{r:noreg, n:nama, t:"yyyy-mm-01"}, ...] Permanen retiring
//                 up to the last checkpoint
//   * DetailJson  [{l, p, L, P}, ...]  headcount by Labor Type x Posisi
//   * MoveJson    [{t, r, n, ...}, ...]  Pergerakan Bulan Ini (in, out, ICT/GST, mutasi, ...)
//   * PeopleJson  [{r, n, l, p, k, v, m}, ...]  every active person, for Perbandingan
//                 (m = Tgl Masuk yyyy-mm-dd, contracts only, for PKWT Monitoring)
//
// Profil MP history goes to a second list, CAMP_Riwayat: one row per period per
// noreg bucket (last two characters of the noreg), Data = people joined by "~",
// fields joined by "|" in RIWAYAT_FIELDS order. The app loads one bucket (about
// one row per month) to rebuild a person's month-by-month history.
//
// Install: in Excel for the web, Automate > New script, paste this file,
// save as "ZparRekap". Power Automate runs it with "Run script".

interface RekapRow {
  Periode: string;
  PersArea: string;
  Directorat: string;
  Division: string;
  Dept: string;
  StatusKontrak: string;
  Kelompok: string;
  Laki: number;
  Perempuan: number;
  Total: number;
  PosisiJson: string;
  LaborJson: string;
  UmurJson: string;
  PensiunJson: string;
  DetailJson: string;
  MoveJson: string;
  PeopleJson: string;
}

/** One person in "Pergerakan Bulan Ini". t = in | out | dep | ong | arr | mut | pos | kls | sub;
 * g = the summary bucket; a, b, c = the columns the Dashboard shows for that type. */
interface Move {
  t: string;
  r: string;
  n: string;
  l: string;
  p: string;
  a: string;
  b: string;
  c: string;
  d: string;
  g: string;
}

/** One active person, for comparing two months: r noreg, n nama, l labor, p posisi group,
 * k kelas ("6B"), v kelas as a number (6B -> 62) so a promotion is v going up. */
interface Person {
  r: string;
  n: string;
  l: string;
  p: string;
  k: string;
  v: number;
  m?: string;
}

interface Detail {
  cross: { [k: string]: { L: number; P: number } };
  moves: Move[];
  posisi: { [k: string]: number };
  labor: { [k: string]: number };
  lahir: { noreg: string; nama: string; lahir: Date }[];
  people: Person[];
}

const POSISI_GROUPS: [string, string][] = [
  ["department head", "DpH"],
  ["master", "Master"],
  ["senior officer", "SO"],
  ["section head", "SH"],
  ["staff", "Staff"],
  ["group leader", "GL"],
  ["team leader", "TL"],
  ["group expert", "GX"],
  ["team expert", "TX"],
  ["team member", "TM"],
];

interface Hasil {
  periode: string;
  jumlahMP: number;
  dilewati: number;
  alasanDilewati: string;
  kolomHilang: string;
  rekap: RekapRow[];
  /** Number of rows in rekap; the flow checks CAMP_Rekap against it after writing. */
  jumlahBaris: number;
  /** CAMP_Riwayat rows (Profil MP history) for a flow that writes with Create item;
   * empty when the flow passes siteUrl (then they are in batches). */
  riwayat: RiwayatRow[];
  /** Number of CAMP_Riwayat rows for this period. */
  jumlahRiwayat: number;
  /** Ready-made SharePoint $batch bodies (boundary "batch_camp"), BATCH_SIZE rows each.
   * Only filled when the flow passes siteUrl. */
  batches: string[];
}

/** One CAMP_Riwayat item: the people of one noreg bucket in one period. */
interface RiwayatRow {
  Periode: string;
  Bucket: string;
  Data: string;
}

/** Field order of one person in CAMP_Riwayat.Data (kept in step with the Profil MP screen). */
const RIWAYAT_FIELDS = [
  "noreg",
  "nama",
  "posisi",
  "labor",
  "kelas",
  "status",
  "area",
  "directorat",
  "division",
  "dept",
  "section",
  "line",
  "group",
  "pendidikan",
  "tgl lahir",
  "tgl masuk",
  "posisi asli",
];

/** Rows per $batch request: small enough to finish well inside the HTTP action's timeout. */
const BATCH_SIZE = 50;

function main(workbook: ExcelScript.Workbook, periodeManual?: string, siteUrl?: string): Hasil {
  const aliases: { [key: string]: string[] } = {
    noreg: ["noreg", "no reg", "nik", "employee id", "emp id"],
    status: ["status kontrak", "status_kontrak", "contract status", "status"],
    eg: ["eg", "employee group", "employment group"],
    gender: ["gender", "jk", "jenis kelamin", "sex"],
    directorat: ["directorat", "direktorat", "directorate"],
    division: ["division", "divisi"],
    dept: ["department", "dept", "departemen"],
    period: ["period", "periode", "payroll period", "periode data", "bulan", "month"],
    nama: ["nama", "name", "nama lengkap", "employee name"],
    labor: ["labor type", "labor_type", "tipe tenaga kerja"],
    lahir: ["tgl lahir", "tanggal lahir", "birth date", "dob"],
    masuk: ["tgl masuk", "tanggal masuk", "hire date", "join date", "entry date"],
    posisi: ["posisi (struktural)", "posisi struktural", "jabatan struktural", "structural position"],
    area: ["pers area", "personnel area", "persarea"],
    esg: ["esg", "kelas"],
    trans: ["transaction", "transaksi"],
    tgltrans: ["tgl transaksi", "tanggal transaksi"],
    tglkeluar: ["tgl keluar", "tanggal keluar", "leaving date", "termination date"],
    reason: ["reason transaksi", "reason"],
    section: ["section", "seksi"],
    line: ["line"],
    grup: ["group", "grup"],
    pendidikan: ["tingkat pendidikan", "pendidikan", "pendidikan terakhir", "education"],
    posBefore: ["posisi (struktural) before", "posisi struktural before"],
    esgBefore: ["esg before"],
    dirBefore: ["directorat before", "directorate before", "direktorat before"],
    divBefore: ["division before", "divisi before"],
    deptBefore: ["department before", "dept before"],
    sectBefore: ["section before"],
  };
  const required = ["noreg", "status", "gender", "directorat", "division", "dept"];

  // Find the ZPAR data: it need not be on the first sheet (files can carry
  // pivot or summary sheets) and title rows may sit above the header.
  const has = (row: string[], key: string) => aliases[key].some((a) => row.indexOf(norm(a)) >= 0);
  let sheet: ExcelScript.Worksheet | undefined;
  let header: string[] = [];
  let startRow = 0;
  let startCol = 0;
  let rowCount = 0;
  const seen: string[] = [];
  for (const ws of workbook.getWorksheets()) {
    const used = ws.getUsedRange(true);
    if (!used) continue;
    seen.push(ws.getName());
    const top = Math.min(20, used.getRowCount());
    const rows = ws
      .getRangeByIndexes(used.getRowIndex(), used.getColumnIndex(), top, used.getColumnCount())
      .getValues()
      .map((r) => r.map((h) => norm(String(h))));
    const r = rows.findIndex((row) => has(row, "noreg") && has(row, "status"));
    if (r < 0) continue;
    sheet = ws;
    header = rows[r];
    startRow = used.getRowIndex() + r;
    startCol = used.getColumnIndex();
    rowCount = used.getRowCount() - r;
    break;
  }
  if (!sheet) {
    throw new Error(
      "Data ZPAR tidak ditemukan: tidak ada sheet dengan kolom Noreg dan Status. Sheet yang dicek: " +
        (seen.join(", ") || "(semua kosong)")
    );
  }

  // Read only the columns we need (much faster than the whole sheet).
  const cols: { [key: string]: (string | number | boolean)[] } = {};
  const missing: string[] = [];
  for (const key of Object.keys(aliases)) {
    let idx = -1;
    for (const a of aliases[key]) {
      idx = header.indexOf(norm(a));
      if (idx >= 0) break;
    }
    if (idx < 0) {
      if (required.indexOf(key) >= 0) missing.push(key);
      cols[key] = [];
      continue;
    }
    const values = sheet.getRangeByIndexes(startRow + 1, startCol + idx, rowCount - 1, 1).getValues();
    cols[key] = values.map((v) => v[0]);
  }
  if (missing.indexOf("status") >= 0 || missing.indexOf("noreg") >= 0) {
    throw new Error("Kolom wajib tidak ditemukan: " + missing.join(", "));
  }

  // Only a real "yyyy-mm" counts as a manual period; anything else (blank,
  // or the literal '' Power Automate sends when the field holds text) is
  // ignored and the period is read from the file.
  const manual = (periodeManual || "").trim();
  let periode = /^\d{4}-\d{2}$/.test(manual) ? manual : "";
  if (!periode) {
    for (const v of cols.period) {
      periode = periodOf(v);
      if (periode) break;
    }
  }
  const groups: { [key: string]: RekapRow } = {};
  const riwayat: { [bucket: string]: string[] } = {};
  const details: { [key: string]: Detail } = {};
  let counted = 0;
  let skipped = 0;
  const reasons: { [key: string]: number } = {};

  // A rekap row for this unit; units that only have movements get one with zero headcount.
  const rowFor = (area: string, dir: string, div: string, dept: string, status: string): Detail => {
    const key = [dir, div, dept, status, area].join("|");
    if (!groups[key]) {
      groups[key] = {
        Periode: "",
        PersArea: area,
        Directorat: dir,
        Division: div,
        Dept: dept,
        StatusKontrak: status,
        Kelompok: isKontrak(status) ? "Kontrak" : "Permanen",
        Laki: 0,
        Perempuan: 0,
        Total: 0,
        PosisiJson: "",
        LaborJson: "",
        UmurJson: "",
        PensiunJson: "",
        DetailJson: "",
        MoveJson: "",
        PeopleJson: "",
      };
      details[key] = { cross: {}, moves: [], posisi: {}, labor: {}, lahir: [], people: [] };
    }
    return details[key];
  };

  for (let i = 0; i < rowCount - 1; i++) {
    const noreg = text(cols.noreg[i]);
    if (!noreg) continue;
    const eg = text(cols.eg[i]).toLowerCase();
    const active = !eg || eg === "active" || eg === "a";
    const terminated = !active && /termin|withdraw|resign|keluar/.test(eg);
    if (!active && !terminated) continue;
    const statusRaw = text(cols.status[i]);
    const status = normalizeStatus(statusRaw);
    const area = text(cols.area[i]) || "(Tanpa area)";
    const ict = status === "Outgoing ICT";
    const unit = (v: string) => v || (ict ? "(Sedang ICT/GST)" : "(Tanpa unit)");
    const dir = unit(text(cols.directorat[i]));
    const div = unit(text(cols.division[i]));
    const dept = unit(text(cols.dept[i]));
    const nama = text(cols.nama[i]);
    const posisiRaw = text(cols.posisi[i]);
    const posisi = posisiGroup(posisiRaw);
    let labor = text(cols.labor[i]).toUpperCase();
    if (labor === "B") labor = "B1";
    const lahir = toDate(cols.lahir[i]);
    const trans = text(cols.trans[i]).toLowerCase();
    const tgl = toDate(cols.tgltrans[i]);
    const inMonth = !!tgl && !!periode && ymd(tgl).slice(0, 7) === periode;
    const kelas = parseKelas(text(cols.esg[i]));
    const base = { r: noreg, n: nama, l: labor, p: posisi };

    if (terminated) {
      const out = toDate(cols.tglkeluar[i]) || tgl;
      if (!out || !periode || ymd(out).slice(0, 7) !== periode) continue;
      const cat = outCategory(text(cols.reason[i]), status, lahir, out);
      rowFor(area, dir, div, dept, status || "Lainnya").moves.push({
        t: "out",
        ...base,
        a: cat,
        b: [posisiRaw, labor].filter((x) => x).join(" · "),
        c: dept,
        d: ymd(out),
        g: cat,
      });
      continue;
    }
    if (!status) {
      skipped++;
      const r = statusRaw ? `Status tidak dikenali (${statusRaw})` : "Status kosong";
      reasons[r] = (reasons[r] || 0) + 1;
      continue;
    }

    const det = rowFor(area, dir, div, dept, status);
    const g = groups[[dir, div, dept, status, area].join("|")];
    const perempuan = isPerempuan(text(cols.gender[i]));
    const ck = labor + "|" + posisi;
    if (!det.cross[ck]) det.cross[ck] = { L: 0, P: 0 };
    if (perempuan) det.cross[ck].P++;
    else det.cross[ck].L++;
    if (POSISI_GROUPS.some((pg) => pg[1] === posisi)) det.posisi[posisi] = (det.posisi[posisi] || 0) + 1;
    if (labor) det.labor[labor] = (det.labor[labor] || 0) + 1;
    if (lahir) det.lahir.push({ noreg, nama, lahir });
    const person: Person = {
      r: noreg,
      n: nama.slice(0, 40),
      l: labor,
      p: posisi,
      k: kelas.n ? `${kelas.n}${kelas.s}` : "",
      v: kelas.n ? kelas.n * 10 + "ABCDEFGH".indexOf(kelas.s) + 1 : 0,
    };
    // Tgl Masuk only for contracts: PKWT Monitoring derives the end date from it.
    const masuk = isKontrak(status) ? toDate(cols.masuk[i]) : null;
    if (masuk) person.m = ymd(masuk);
    det.people.push(person);
    const masukAll = toDate(cols.masuk[i]);
    const bucket = noreg.slice(-2).toUpperCase();
    if (!riwayat[bucket]) riwayat[bucket] = [];
    riwayat[bucket].push(
      [
        noreg,
        nama.slice(0, 40),
        posisi,
        labor,
        person.k,
        status,
        area,
        dir,
        div,
        dept,
        text(cols.section[i]),
        text(cols.line[i]),
        text(cols.grup[i]),
        text(cols.pendidikan[i]),
        lahir ? ymd(lahir) : "",
        masukAll ? ymd(masukAll) : "",
        posisiRaw,
      ]
        .map((x) => x.replace(/[|~\r\n]+/g, " ").trim())
        .join("|")
    );
    if (perempuan) g.Perempuan++;
    else g.Laki++;
    g.Total++;
    counted++;

    // Pergerakan bulan ini (and the ICT/GST still away).
    const dt = tgl ? ymd(tgl) : "";
    const ictGst = kelas.n >= 7 ? "ICT" : "GST";
    const kelasTxt = text(cols.esg[i]);
    const posBefore = text(cols.posBefore[i]);
    const deptBefore = text(cols.deptBefore[i]);
    if (ict || (trans === "ict" && inMonth)) {
      // Away units are filed under the unit they left, so Dept filters and span notes find them.
      const home = rowFor(area, unit(text(cols.dirBefore[i])), unit(text(cols.divBefore[i])), unit(deptBefore), status);
      const m = {
        ...base,
        p: posisiGroup(posBefore) || posisi,
        a: `${ictGst} · ${kelasTxt}`,
        b: posBefore,
        c: deptBefore || "(tidak tercatat)",
        d: dt,
        g: ictGst,
      };
      if (ict) home.moves.push({ t: "ong", ...m });
      if (trans === "ict" && inMonth) home.moves.push({ t: "dep", ...m });
    }
    if (!inMonth) continue;
    if (trans.indexOf("penerimaan") === 0) {
      det.moves.push({ t: "in", ...base, a: posisiRaw, b: [labor, status].join(" · "), c: dept, d: dt, g: dept });
    } else if (trans === "rotasi" || trans === "mutasi") {
      const from = [deptBefore, text(cols.sectBefore[i])].filter((x) => x).join(" / ");
      const to = [dept, text(cols.section[i])].filter((x) => x).join(" / ");
      det.moves.push({ t: "mut", ...base, a: from, b: to, c: trans === "rotasi" ? "Rotasi" : "Mutasi", d: dt, g: dept });
    } else if (trans === "kembali dari ict") {
      det.moves.push({ t: "arr", ...base, a: `${ictGst} · ${kelasTxt}`, b: posisiRaw, c: dept, d: dt, g: ictGst });
    }
    const pb = posBefore.toLowerCase();
    if (posBefore && pb !== posisiRaw.toLowerCase() && pb.indexOf("ict") < 0 && posisiRaw.toLowerCase().indexOf("ict") < 0) {
      const gb = posisiGroup(posBefore);
      det.moves.push({ t: "pos", ...base, a: posBefore, b: posisiRaw, c: dept, d: dt, g: `${gb} → ${posisi}` });
    }
    const kb = parseKelas(text(cols.esgBefore[i]));
    if (kb.n > 0 && kelas.n > kb.n) {
      det.moves.push({
        t: "kls",
        ...base,
        a: text(cols.esgBefore[i]),
        b: kelasTxt,
        c: dept,
        d: dt,
        g: `Kelas ${kb.n} → ${kelas.n}`,
      });
    } else if (kb.n > 0 && kelas.n === kb.n && kb.s && kelas.s && kelas.s > kb.s) {
      det.moves.push({ t: "sub", ...base, a: text(cols.esgBefore[i]), b: kelasTxt, c: dept, d: dt, g: `Kelas ${kelas.n}` });
    }
  }
  if (!periode) {
    const sample = cols.period.map(text).filter((x) => x)[0];
    throw new Error(
      cols.period.length === 0
        ? "Kolom Period tidak ada di sheet " + sheet.getName() + ". Isi periodeManual di flow, format YYYY-MM."
        : "Isi kolom Period tidak dikenali (contoh: " + (sample || "kosong") + "). Isi periodeManual di flow, format YYYY-MM."
    );
  }

  const rekap: RekapRow[] = [];
  const checkpoints = makeCheckpoints(new Date());
  for (const key of Object.keys(groups)) {
    const g = groups[key];
    const det = details[key];
    g.Periode = periode;
    g.PosisiJson = JSON.stringify(
      POSISI_GROUPS.filter((pg) => det.posisi[pg[1]]).map((pg) => ({ k: pg[1], n: det.posisi[pg[1]] }))
    );
    g.LaborJson = JSON.stringify(
      Object.keys(det.labor)
        .sort()
        .map((k) => ({ k, n: det.labor[k] }))
    );
    const umur = ageForecast(det.lahir, g.StatusKontrak === "Permanen", checkpoints);
    g.UmurJson = JSON.stringify(umur.rows);
    g.PensiunJson = JSON.stringify(umur.pensiun);
    g.DetailJson = JSON.stringify(
      Object.keys(det.cross).map((k) => ({ l: k.split("|")[0], p: k.split("|")[1], L: det.cross[k].L, P: det.cross[k].P }))
    );
    g.MoveJson = JSON.stringify(det.moves);
    g.PeopleJson = JSON.stringify(det.people);
    rekap.push(g);
  }
  const riwayatRows: RiwayatRow[] = Object.keys(riwayat)
    .sort()
    .map((b) => ({ Periode: periode, Bucket: b, Data: riwayat[b].join("~") }));
  const batches = buildBatches(rekap, siteUrl);
  if (batches.length) batches.push(...batchBodies(siteUrl || "", "CAMP_Riwayat", riwayatRows));
  return {
    periode,
    jumlahMP: counted,
    dilewati: skipped,
    alasanDilewati: Object.keys(reasons)
      .map((r) => `${r}: ${reasons[r]}`)
      .join("; "),
    kolomHilang: missing.join(", "),
    // With siteUrl the flow writes through batches, so rekap is left out to keep the
    // script's output well below the Run script size limit.
    rekap: batches.length ? [] : rekap,
    jumlahBaris: rekap.length,
    riwayat: batches.length ? [] : riwayatRows,
    jumlahRiwayat: riwayatRows.length,
    batches,
  };
}

/** SharePoint $batch bodies that create the CAMP_Rekap items, so the flow needs one HTTP
 * action per BATCH_SIZE rows instead of one Create item per row. */
function buildBatches(rekap: RekapRow[], siteUrl?: string): string[] {
  // List column names: the script's "Directorat" is the "Directorate" column.
  const items = rekap.map((g) => ({
    Periode: g.Periode,
    PersArea: g.PersArea,
    Directorate: g.Directorat,
    Division: g.Division,
    Dept: g.Dept,
    StatusKontrak: g.StatusKontrak,
    Kelompok: g.Kelompok,
    Laki: g.Laki,
    Perempuan: g.Perempuan,
    Total: g.Total,
    PosisiJson: g.PosisiJson,
    LaborJson: g.LaborJson,
    UmurJson: g.UmurJson,
    PensiunJson: g.PensiunJson,
    DetailJson: g.DetailJson,
    MoveJson: g.MoveJson,
    PeopleJson: g.PeopleJson,
  }));
  return batchBodies(siteUrl || "", "CAMP_Rekap", items);
}

/** $batch bodies (boundary "batch_camp") that create items in one list, BATCH_SIZE per body. */
function batchBodies(siteUrl: string, list: string, items: object[]): string[] {
  const site = siteUrl.trim().replace(/\/+$/, "");
  if (!/^https:\/\//.test(site)) return [];
  const CRLF = "\r\n";
  const url = `${site}/_api/web/lists/getbytitle('${list}')/items`;
  // ASCII only, so the body survives any re-encoding on the way to SharePoint.
  const ascii = (t: string) => t.replace(/[\u007f-\uffff]/g, (c) => "\\u" + ("0000" + c.charCodeAt(0).toString(16)).slice(-4));
  const out: string[] = [];
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const parts = items
      .slice(i, i + BATCH_SIZE)
      .map((item) =>
        [
          "--changeset_camp",
          "Content-Type: application/http",
          "Content-Transfer-Encoding: binary",
          "",
          `POST ${url} HTTP/1.1`,
          "Content-Type: application/json;odata=nometadata",
          "Accept: application/json;odata=nometadata",
          "",
          ascii(JSON.stringify(item)),
          "",
        ].join(CRLF)
      );
    out.push(
      [
        "--batch_camp",
        "Content-Type: multipart/mixed; boundary=changeset_camp",
        "",
        parts.join(CRLF),
        "--changeset_camp--",
        "--batch_camp--",
        "",
      ].join(CRLF)
    );
  }
  return out;
}

function norm(s: string): string {
  return s
    .replace(/﻿/g, "")
    .toLowerCase()
    .replace(/[\s()]+/g, "");
}

/** Excel serial number, "yyyy-mm-dd" or "dd.mm.yyyy" -> Date (local). */
function toDate(v: string | number | boolean | undefined): Date | null {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v === "number") {
    if (v < 1) return null;
    const d = new Date(Math.round((v - 25569) * 86400000));
    return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  }
  const s = String(v).trim();
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  const dmy = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dmy) return new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
  return null;
}

interface Checkpoint {
  key: string;
  date: Date;
}

/** Same checkpoints as CAMP's Age Movement: now, end of this year, then the
 * end of each of the next 5 years. */
function makeCheckpoints(today: Date): Checkpoint[] {
  const y = today.getFullYear();
  const out: Checkpoint[] = [{ key: "Saat Ini", date: today }];
  for (let i = 0; i <= 5; i++) out.push({ key: `Akhir ${y + i}`, date: new Date(y + i, 11, 31) });
  return out;
}

function fullYears(from: Date, to: Date): number {
  let age = to.getFullYear() - from.getFullYear();
  if (to.getMonth() < from.getMonth() || (to.getMonth() === from.getMonth() && to.getDate() < from.getDate())) age--;
  return age;
}

function ymd(d: Date): string {
  const m = d.getMonth() + 1;
  const day = d.getDate();
  return `${d.getFullYear()}-${m < 10 ? "0" + m : m}-${day < 10 ? "0" + day : day}`;
}

/** Age buckets per checkpoint, assuming nobody is replaced. Permanen MP
 * retire the 1st of the month after their 55th birthday and leave the
 * buckets; everyone else just keeps aging (last bucket = 55 and up). */
function ageForecast(
  people: { noreg: string; nama: string; lahir: Date }[],
  permanen: boolean,
  checkpoints: Checkpoint[]
): { rows: object[]; pensiun: object[] } {
  const rows: object[] = [];
  const last = checkpoints[checkpoints.length - 1].date;
  const pensiun: object[] = [];
  for (const cp of checkpoints) {
    const b = [0, 0, 0, 0, 0, 0];
    let p = 0;
    for (const e of people) {
      const pensiunAt = permanen ? new Date(e.lahir.getFullYear() + 55, e.lahir.getMonth() + 1, 1) : null;
      if (pensiunAt && cp.date >= pensiunAt) {
        p++;
        continue;
      }
      const age = fullYears(e.lahir, cp.date);
      const idx = age <= 20 ? 0 : age <= 30 ? 1 : age <= 40 ? 2 : age <= 50 ? 3 : age <= 54 ? 4 : 5;
      b[idx]++;
    }
    rows.push({
      i: checkpoints.indexOf(cp),
      c: cp.key,
      d: ymd(cp.date),
      b1: b[0],
      b2: b[1],
      b3: b[2],
      b4: b[3],
      b5: b[4],
      b6: b[5],
      p,
    });
  }
  if (permanen) {
    for (const e of people) {
      const pensiunAt = new Date(e.lahir.getFullYear() + 55, e.lahir.getMonth() + 1, 1);
      if (pensiunAt <= last) pensiun.push({ r: e.noreg, n: e.nama, t: ymd(pensiunAt) });
    }
  }
  return { rows, pensiun };
}

/** "Team Leader" -> "TL" (CAMP's structural groups); ICT stays "ICT", the rest "Lainnya". */
function posisiGroup(raw: string): string {
  const s = raw.toLowerCase();
  if (!s) return "";
  for (const pg of POSISI_GROUPS) if (s.indexOf(pg[0]) >= 0) return pg[1];
  return s === "ict" ? "ICT" : "Lainnya";
}

/** "Kelas 6B" -> {n: 6, s: "B"}; "Kelas 10 MGR" -> {n: 10, s: ""}. */
function parseKelas(raw: string): { n: number; s: string } {
  const m = raw.match(/(\d+)\s*([A-Za-z])?(?![A-Za-z])/);
  return m ? { n: Number(m[1]), s: (m[2] || "").toUpperCase() } : { n: 0, s: "" };
}

/** Why someone left: from Reason Transaksi when it says so, otherwise a guess from age and status. */
function outCategory(reason: string, status: string, lahir: Date | null, out: Date): string {
  const r = reason.toLowerCase();
  if (r.indexOf("dini") >= 0) return "Pensiun dini";
  if (r.indexOf("pensiun") >= 0 || r.indexOf("retire") >= 0) return "Pensiun";
  if (r.indexOf("waktu tertentu") >= 0 || r.indexOf("kontrak") >= 0 || r.indexOf("pkwt") >= 0) return "Kontrak habis";
  if (r.indexOf("undur") >= 0 || r.indexOf("resign") >= 0) return "Resign";
  if (r) return "Lainnya";
  const age = lahir ? fullYears(lahir, out) : 0;
  if (age >= 55) return "Pensiun";
  if (age >= 50) return "Pensiun dini";
  if (isKontrak(status)) return "Kontrak habis";
  return "Resign";
}

function text(v: string | number | boolean | undefined): string {
  return v === undefined || v === null ? "" : String(v).trim();
}

const MONTHS: { [key: string]: number } = {
  jan: 1,
  feb: 2,
  peb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  mei: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  agu: 8,
  agt: 8,
  sep: 9,
  oct: 10,
  okt: 10,
  nov: 11,
  nop: 11,
  dec: 12,
  des: 12,
};

function ym(y: number, m: number): string {
  if (y < 100) y += 2000;
  return m >= 1 && m <= 12 && y >= 2000 && y <= 2100 ? `${y}-${m < 10 ? "0" + m : m}` : "";
}

/**
 * The period of a Period cell: "09.2026", "2026-09", "202609", "30.09.2026",
 * "Sep 2026", "September 2026", "Sep-26" or an Excel date -> "2026-09".
 */
function periodOf(v: string | number | boolean | undefined): string {
  if (typeof v === "number") {
    if (v > 20000 && v < 80000) {
      const d = toDate(v);
      return d ? ym(d.getFullYear(), d.getMonth() + 1) : "";
    }
    return toPeriod(String(v));
  }
  return toPeriod(text(v));
}

function toPeriod(raw: string): string {
  const s = raw.trim();
  let m = s.match(/^(\d{1,2})[./-](\d{4})$/);
  if (m) return ym(Number(m[2]), Number(m[1]));
  m = s.match(/^(\d{4})[./-](\d{1,2})(?:[./-]\d{1,2})?(?:[ T].*)?$/);
  if (m) return ym(Number(m[1]), Number(m[2]));
  m = s.match(/^(\d{4})(\d{2})$/);
  if (m) return ym(Number(m[1]), Number(m[2]));
  m = s.match(/^\d{1,2}[./-](\d{1,2})[./-](\d{4})/);
  if (m) return ym(Number(m[2]), Number(m[1]));
  m = s.toLowerCase().match(/^([a-z]{3})[a-z]*[\s.,'-]*(\d{4}|\d{2})$/);
  if (m && MONTHS[m[1]]) return ym(Number(m[2]), MONTHS[m[1]]);
  return "";
}

function normalizeStatus(raw: string): string {
  const s = raw.toLowerCase().replace(/\s+/g, " ").trim();
  if (!s) return "";
  if (s.indexOf("perman") >= 0) return "Permanen";
  if (s.indexOf("akti") >= 0) return "AKTI";
  if (s.indexOf("profesi") >= 0) return "Kontrak Profesi";
  if (s.indexOf("prolong") >= 0) return "Prolongation";
  if (s.indexOf("expat") >= 0) return "Expatriate";
  if (s.indexOf("ict") >= 0) return s.indexOf("outgoing") >= 0 ? "Outgoing ICT" : "Incoming ICT";
  if (s.indexOf("1.1") >= 0 || s.indexOf("1,1") >= 0) return "Kontrak 1.1";
  if (s.indexOf("1.2") >= 0 || s.indexOf("1,2") >= 0) return "Kontrak 1.2";
  if (s.indexOf("2") >= 0) return "Kontrak 2";
  if (s.indexOf("kontrak") >= 0 || s.indexOf("pkwt") >= 0) return "Kontrak 1.1";
  return "";
}

function isKontrak(status: string): boolean {
  return status === "AKTI" || status === "Kontrak 1.1" || status === "Kontrak 1.2" || status === "Kontrak 2";
}

/** ZPAR uses Male/Female; "PRIA" also starts with P, so check words. */
function isPerempuan(raw: string): boolean {
  const s = raw.toLowerCase().trim();
  return s === "p" || s.indexOf("perempuan") === 0 || s.indexOf("wanita") === 0 || s.indexOf("female") === 0 || s === "f";
}
