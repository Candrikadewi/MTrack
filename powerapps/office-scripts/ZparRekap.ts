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
}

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
  };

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
      if (key !== "period" && key !== "eg") missing.push(key);
      cols[key] = [];
      continue;
    }
    const values = sheet.getRangeByIndexes(startRow + 1, startCol + idx, rowCount - 1, 1).getValues();
    cols[key] = values.map((v) => v[0]);
  }
  if (missing.indexOf("status") >= 0 || missing.indexOf("noreg") >= 0) {
    throw new Error("Kolom wajib tidak ditemukan: " + missing.join(", "));
  }

  let periode = (periodeManual || "").trim();
  const groups: { [key: string]: RekapRow } = {};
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
      };
      groups[key] = g;
    }
    if (isPerempuan(text(cols.gender[i]))) g.Perempuan++;
    else g.Laki++;
    g.Total++;
    counted++;
  }
  if (!periode) throw new Error("Periode tidak ditemukan di file (kolom Period). Isi periode manual, format YYYY-MM.");

  const rekap: RekapRow[] = [];
  for (const key of Object.keys(groups)) {
    groups[key].Periode = periode;
    rekap.push(groups[key]);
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
