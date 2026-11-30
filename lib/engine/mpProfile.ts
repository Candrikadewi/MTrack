// MP profile: one person's position history, activity in CAMP and the
// departments that refused them — pure functions over the stores' data.
import { format, parseISO } from "date-fns";
import { originTypeLabel } from "./enrollment";
import type { CandidateRejection, Demand, EmployeeRecord, PkwtReview, UtilPoolEntry, VokasiRecord, ZparSnapshot } from "../types";

export interface ProfileData {
  snapshots: ZparSnapshot[];
  vokasi: VokasiRecord[];
  reviews: PkwtReview[];
  demands: Demand[];
  pool: UtilPoolEntry[];
  rejections: CandidateRejection[];
}

export interface PositionSegment {
  /** "yyyy-MM" */
  from: string;
  /** "yyyy-MM"; "" while still in this position */
  to: string;
  source: "ZPAR" | "Vokasi";
  division: string;
  dept: string;
  section: string;
  line: string;
  status: string;
  posisi: string;
  laborType: string;
  /** Department, section or line differs from the position before it. */
  moved: boolean;
}

export type EventTone = "default" | "red" | "blue" | "green";

export interface ProfileEvent {
  /** ISO date or datetime; "" for something ongoing (shown first). */
  date: string;
  title: string;
  detail: string;
  tone: EventTone;
}

export interface MpProfile {
  noreg: string;
  nama: string;
  /** Their record in the active ZPAR snapshot. */
  current: EmployeeRecord | null;
  /** Their record in the newest snapshot that has them, and its period. */
  latest: { record: EmployeeRecord; period: string } | null;
  activePeriod: string;
  vokasi: VokasiRecord | null;
  /** In the Supply Pool, not yet utilized. */
  openPoolEntry: UtilPoolEntry | null;
  positions: PositionSegment[];
  events: ProfileEvent[];
  rejections: CandidateRejection[];
}

function byPeriod(snapshots: ZparSnapshot[]): ZparSnapshot[] {
  // One snapshot per period: the active one, else the newest upload.
  const chosen = new Map<string, ZparSnapshot>();
  for (const s of snapshots) {
    const had = chosen.get(s.period);
    if (!had || (s.is_active && !had.is_active) || (had.is_active === s.is_active && s.upload_date > had.upload_date)) {
      chosen.set(s.period, s);
    }
  }
  return [...chosen.values()].sort((a, b) => a.period.localeCompare(b.period));
}

function monthOf(date: string): string {
  return date ? date.slice(0, 7) : "";
}

function placeKey(r: { dept: string; section: string; line: string }): string {
  return [r.dept, r.section, r.line].join("|");
}

/** Positions newest first: consecutive monthly snapshots with the same
 * placement, status, position and labor type merge into one; a month
 * missing from the snapshots, or any change, starts a new one. Vokasi
 * placements come from the Vokasi records. */
export function positionHistory(noreg: string, snapshots: ZparSnapshot[], vokasi: VokasiRecord[]): PositionSegment[] {
  const ordered = byPeriod(snapshots);
  const latestPeriod = ordered.at(-1)?.period ?? "";
  const segments: PositionSegment[] = [];
  let lastIndex = -2;
  ordered.forEach((snap, i) => {
    const e = snap.employees.find((x) => x.noreg === noreg);
    if (!e) return;
    const prev = segments.at(-1);
    const same =
      prev &&
      prev.source === "ZPAR" &&
      lastIndex === i - 1 &&
      placeKey(prev) === placeKey(e) &&
      prev.division === e.division &&
      prev.status === e.status_kontrak &&
      prev.posisi === e.posisi_struktural &&
      prev.laborType === e.labor_type;
    if (same) {
      prev.to = snap.period;
    } else {
      segments.push({
        from: snap.period,
        to: snap.period,
        source: "ZPAR",
        division: e.division,
        dept: e.dept,
        section: e.section,
        line: e.line,
        status: e.status_kontrak,
        posisi: e.posisi_struktural,
        laborType: e.labor_type,
        moved: Boolean(prev && placeKey(prev) !== placeKey(e)),
      });
    }
    lastIndex = i;
  });
  const last = segments.at(-1);
  if (last && last.to === latestPeriod) last.to = "";

  for (const v of vokasi.filter((x) => x.noreg === noreg)) {
    segments.push({
      from: monthOf(v.tgl_masuk),
      to: monthOf(v.tgl_ended),
      source: "Vokasi",
      division: v.div,
      dept: v.dept,
      section: v.shop,
      line: v.lokasi,
      status: "Vokasi",
      posisi: v.batch ? `Batch ${v.batch}` : "",
      laborType: v.labor_type,
      moved: false,
    });
  }
  return segments.sort((a, b) => (b.from || "").localeCompare(a.from || ""));
}

/** What happened to this person in CAMP, newest first; ongoing items
 * (no date yet) come first. */
export function profileEvents(noreg: string, data: ProfileData): ProfileEvent[] {
  const events: ProfileEvent[] = [];

  for (const v of data.vokasi.filter((x) => x.noreg === noreg)) {
    if (v.tgl_masuk)
      events.push({
        date: v.tgl_masuk,
        title: "Mulai Vokasi",
        detail: [v.dept, v.batch && `batch ${v.batch}`].filter(Boolean).join(" · "),
        tone: "default",
      });
    if (v.tgl_ended) events.push({ date: v.tgl_ended, title: "Vokasi berakhir", detail: v.dept, tone: "default" });
  }

  for (const r of data.reviews.filter((x) => x.noreg === noreg)) {
    if (!r.tgl_review) continue;
    events.push({
      date: r.tgl_review,
      title: `Review ${r.status_kontrak}: ${r.review_result || "belum diisi"}`,
      detail: r.dept,
      tone: r.review_result === "Terminate" ? "red" : r.review_result === "Continue" ? "green" : "default",
    });
  }

  for (const e of data.pool.filter((x) => x.noreg === noreg)) {
    events.push({
      date: e.entered_pool_date,
      title: "Masuk Supply Pool",
      detail: [e.source_label, e.prev_dept && `dari ${e.prev_dept}`].filter(Boolean).join(" · "),
      tone: "blue",
    });
  }

  for (const d of data.demands) {
    if (d.outgoing_noreg === noreg && d.tgl_ended_outgoing) {
      events.push({
        date: d.tgl_ended_outgoing,
        title: "Demand pengganti dibuka",
        detail: `${originTypeLabel(d.origin_type)} · ${d.dept}`,
        tone: "default",
      });
    }
    if (d.replacement_noreg !== noreg) continue;
    if (d.shop_confirmed_date) {
      events.push({ date: d.shop_confirmed_date, title: `Diterima di ${d.dept}`, detail: "Konfirmasi shop", tone: "green" });
    }
    if (d.fulfillment_confirmed_date) {
      events.push({
        date: d.fulfillment_confirmed_date,
        title: `Diverifikasi untuk ${d.dept}`,
        detail: d.replacement_status,
        tone: "default",
      });
    } else {
      events.push({ date: "", title: `Diusulkan ke ${d.dept}`, detail: "Menunggu verifikasi", tone: "blue" });
    }
  }

  for (const r of data.rejections.filter((x) => x.noreg === noreg)) {
    events.push({
      date: r.created_at,
      title: `Ditolak ${r.dept}`,
      detail: [r.reason, r.note].filter(Boolean).join(": "),
      tone: "red",
    });
  }

  return events.sort((a, b) => {
    if (!a.date || !b.date) return a.date ? 1 : b.date ? -1 : 0;
    return b.date.localeCompare(a.date);
  });
}

export function buildMpProfile(noreg: string, data: ProfileData): MpProfile | null {
  const ordered = byPeriod(data.snapshots);
  const active = data.snapshots.find((s) => s.is_active);
  const current = active?.employees.find((e) => e.noreg === noreg) ?? null;
  let latest: MpProfile["latest"] = null;
  for (let i = ordered.length - 1; i >= 0 && !latest; i--) {
    const record = ordered[i].employees.find((e) => e.noreg === noreg);
    if (record) latest = { record, period: ordered[i].period };
  }
  const vokasi =
    data.vokasi.filter((v) => v.noreg === noreg).sort((a, b) => (b.tgl_masuk || "").localeCompare(a.tgl_masuk || ""))[0] ?? null;
  const poolEntries = data.pool.filter((e) => e.noreg === noreg);
  const demandName =
    data.demands.find((d) => d.replacement_noreg === noreg)?.replacement_nama ??
    data.demands.find((d) => d.outgoing_noreg === noreg)?.outgoing_nama;
  const nama = current?.nama || latest?.record.nama || vokasi?.nama || poolEntries[0]?.nama || demandName || "";
  if (!nama && !data.rejections.some((r) => r.noreg === noreg)) return null;

  return {
    noreg,
    nama: nama || data.rejections.find((r) => r.noreg === noreg)?.nama || noreg,
    current,
    latest,
    activePeriod: active?.period ?? "",
    vokasi,
    openPoolEntry: poolEntries.find((e) => e.status === "Open") ?? null,
    positions: positionHistory(noreg, data.snapshots, data.vokasi),
    events: profileEvents(noreg, data),
    rejections: data.rejections.filter((r) => r.noreg === noreg).sort((a, b) => b.created_at.localeCompare(a.created_at)),
  };
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

export interface PersonHit {
  noreg: string;
  nama: string;
  /** Where they are (or were last). */
  place: string;
  status: string;
  /** In the active ZPAR snapshot. */
  active: boolean;
  /** Period of the snapshot they were last seen in, when not active. */
  lastSeen: string;
}

/** Everyone CAMP knows: the newest ZPAR record per person, plus Vokasi
 * participants not in ZPAR. */
export function peopleIndex(snapshots: ZparSnapshot[], vokasi: VokasiRecord[]): PersonHit[] {
  const ordered = byPeriod(snapshots);
  const activeNoregs = new Set(snapshots.find((s) => s.is_active)?.employees.map((e) => e.noreg) ?? []);
  const hits = new Map<string, PersonHit>();
  for (let i = ordered.length - 1; i >= 0; i--) {
    for (const e of ordered[i].employees) {
      if (!e.noreg || hits.has(e.noreg)) continue;
      const active = activeNoregs.has(e.noreg);
      hits.set(e.noreg, {
        noreg: e.noreg,
        nama: e.nama,
        place: [e.dept, e.section].filter(Boolean).join(" · "),
        status: e.status_kontrak,
        active,
        lastSeen: active ? "" : ordered[i].period,
      });
    }
  }
  for (const v of vokasi) {
    if (!v.noreg || hits.has(v.noreg)) continue;
    hits.set(v.noreg, {
      noreg: v.noreg,
      nama: v.nama,
      place: [v.dept, v.batch && `Vokasi batch ${v.batch}`].filter(Boolean).join(" · "),
      status: "Vokasi",
      active: v.status_saat_ini !== "Ended",
      lastSeen: v.status_saat_ini === "Ended" ? monthOf(v.tgl_ended) : "",
    });
  }
  return [...hits.values()];
}

/** Matches noreg (from its start) or any word of the name; active people
 * and closer matches first. */
export function searchPeople(index: PersonHit[], query: string, limit = 8): PersonHit[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const scored: { hit: PersonHit; score: number }[] = [];
  for (const hit of index) {
    const nama = hit.nama.toLowerCase();
    let score = -1;
    if (hit.noreg.toLowerCase() === q) score = 0;
    else if (hit.noreg.toLowerCase().startsWith(q)) score = 1;
    else if (nama.startsWith(q)) score = 2;
    else if (nama.split(/\s+/).some((w) => w.startsWith(q))) score = 3;
    else if (nama.includes(q)) score = 4;
    if (score < 0) continue;
    scored.push({ hit, score: score + (hit.active ? 0 : 10) });
  }
  return scored
    .sort((a, b) => a.score - b.score || a.hit.nama.localeCompare(b.hit.nama))
    .slice(0, limit)
    .map((s) => s.hit);
}

/** "2026-10" → "Okt 2026". */
export function periodLabel(period: string): string {
  if (!period) return "";
  const d = parseISO(`${period}-01`);
  return Number.isNaN(d.getTime()) ? period : `${MONTHS_ID[d.getMonth()]} ${format(d, "yyyy")}`;
}

const MONTHS_ID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
