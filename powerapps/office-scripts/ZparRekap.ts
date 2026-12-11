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
// Each rekap row also carries four JSON texts for the Dashboard, so no extra
// list (and no extra flow requests) is needed:
//   * PosisiJson  [{k:"DpH", n:1}, ...]   Breakdown Posisi (Struktural)
//   * LaborJson   [{k:"A", n:10}, ...]    Labor Type per period
//   * UmurJson    [{i:0, c:"Saat Ini", d:"yyyy-mm-dd", b1..b6, p}, ...]  Age Movement
//                 (buckets <20, 21-30, 31-40, 41-50, 51-54, 55; p = pensiun
//                 kumulatif; only Permanen retire, 1st of the month after 55)
//   * PensiunJson [{r:noreg, n:nama, t:"yyyy-mm-01"}, ...] Permanen retiring
//                 up to the last checkpoint
//
// Install: in Excel for the web, Automate > New script, paste this file,
// save as "ZparRekap". Power Automate runs it with "Run script".

interface RekapRow {
  Periode: string;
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
}

interface Detail {
  posisi: { [k: string]: number };
  labor: { [k: string]: number };
  lahir: { noreg: string; nama: string; lahir: Date }[];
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
}

function main(workbook: ExcelScript.Workbook, periodeManual?: string): Hasil {
  const sheet = workbook.getWorksheets()[0];
  const used = sheet.getUsedRange(true);
  if (!used) throw new Error("Sheet pertama kosong");
  const rowCount = used.getRowCount();
  const colCount = used.getColumnCount();
  const startRow = used.getRowIndex();
  const startCol = used.getColumnIndex();
  const header = sheet
    .getRangeByIndexes(startRow, startCol, 1, colCount)
    .getValues()[0]
    .map((h) => norm(String(h)));

  const aliases: { [key: string]: string[] } = {
    noreg: ["noreg", "no reg", "nik", "employee id", "emp id"],
    status: ["status kontrak", "status_kontrak", "contract status", "status"],
    eg: ["eg", "employee group", "employment group"],
    gender: ["gender", "jk", "jenis kelamin", "sex"],
    directorat: ["directorat", "direktorat", "directorate"],
    division: ["division", "divisi"],
    dept: ["department", "dept", "departemen"],
    period: ["period", "periode"],
    nama: ["nama", "name", "nama lengkap", "employee name"],
    labor: ["labor type", "labor_type", "tipe tenaga kerja"],
    lahir: ["tgl lahir", "tanggal lahir", "birth date", "dob"],
    posisi: ["posisi (struktural)", "posisi struktural", "jabatan struktural", "structural position"],
  };
  const optional = ["period", "eg", "nama", "labor", "lahir", "posisi"];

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
      if (optional.indexOf(key) < 0) missing.push(key);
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
  const groups: { [key: string]: RekapRow } = {};
  const details: { [key: string]: Detail } = {};
  let counted = 0;
  let skipped = 0;
  const reasons: { [key: string]: number } = {};

  for (let i = 0; i < rowCount - 1; i++) {
    const noreg = text(cols.noreg[i]);
    if (!noreg) continue;
    const eg = text(cols.eg[i]).toLowerCase();
    if (eg && eg !== "active" && eg !== "a") continue;
    const statusRaw = text(cols.status[i]);
    const status = normalizeStatus(statusRaw);
    if (!status) {
      skipped++;
      const r = statusRaw ? `Status tidak dikenali (${statusRaw})` : "Status kosong";
      reasons[r] = (reasons[r] || 0) + 1;
      continue;
    }
    if (!periode && cols.period.length > 0) periode = toPeriod(text(cols.period[i]));
    const directorat = text(cols.directorat[i]);
    const division = text(cols.division[i]);
    const dept = text(cols.dept[i]);
    const key = [directorat, division, dept, status].join("|");
    let g = groups[key];
    if (!g) {
      g = {
        Periode: "",
        Directorat: directorat,
        Division: division,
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
      };
      groups[key] = g;
      details[key] = { posisi: {}, labor: {}, lahir: [] };
    }
    const det = details[key];
    const posisi = text(cols.posisi[i]).toLowerCase();
    for (const pg of POSISI_GROUPS) {
      if (posisi.indexOf(pg[0]) >= 0) {
        det.posisi[pg[1]] = (det.posisi[pg[1]] || 0) + 1;
        break;
      }
    }
    const labor = text(cols.labor[i]).toUpperCase();
    if (labor) det.labor[labor] = (det.labor[labor] || 0) + 1;
    const lahir = toDate(cols.lahir[i]);
    if (lahir) det.lahir.push({ noreg, nama: text(cols.nama[i]), lahir });
    if (isPerempuan(text(cols.gender[i]))) g.Perempuan++;
    else g.Laki++;
    g.Total++;
    counted++;
  }
  if (!periode) throw new Error("Periode tidak ditemukan di file (kolom Period). Isi periode manual, format YYYY-MM.");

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
    rekap.push(g);
  }
  return {
    periode,
    jumlahMP: counted,
    dilewati: skipped,
    alasanDilewati: Object.keys(reasons)
      .map((r) => `${r}: ${reasons[r]}`)
      .join("; "),
    kolomHilang: missing.join(", "),
    rekap,
  };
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

function text(v: string | number | boolean | undefined): string {
  return v === undefined || v === null ? "" : String(v).trim();
}

/** "09.2026" or "2026-09" -> "2026-09". */
function toPeriod(raw: string): string {
  const my = raw.match(/^(\d{1,2})[./-](\d{4})$/);
  if (my) return `${my[2]}-${my[1].length === 1 ? "0" + my[1] : my[1]}`;
  const ym = raw.match(/^(\d{4})[./-](\d{1,2})/);
  if (ym) return `${ym[1]}-${ym[2].length === 1 ? "0" + ym[2] : ym[2]}`;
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
