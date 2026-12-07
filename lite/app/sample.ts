// "Coba data contoh": a made-up plant (about 1,200 MP over three ZPAR
// months, three Vokasi batches) put through CAMP's own engine — reviews,
// demands, a project, Takt Up/Down, Kaizen and a few mapped candidates — so
// every page has something to show. Synthetic only; nothing real.
import { addDays, addMonths, format, subMonths } from "date-fns";
import {
  autoMatchVokasiBatch,
  confirmDemandFulfillment,
  confirmShopReceipt,
  createManualDemand,
  createProject,
  createTaktDown,
  createTaktUp,
  ensureVokasiEndedDemands,
  generatePkwtReviews,
  proposePoolCandidate,
  saveKaizenPlan,
  setDemandReplacementByNoreg,
  setReviewResult,
} from "@/lib/engine/actions";
import { demandStore, pkwtReviewStore, utilPoolStore, vokasiStore, getActiveSnapshot } from "@/lib/repo";
import { settleWrites } from "@/lib/storage";
import type { EmployeeRecord, StatusKontrak, VokasiRecord } from "@/lib/types";
import { DATA_DIR, gzName, packJson, type Backend } from "./folder";
import type { Identity } from "./identity";
import { flush, loadAll } from "./localdb";
import { loadStores } from "./maintenance";

function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ORG: { directorat: string; division: string; dept: string; persArea: string; size: number; shop?: string }[] = [
  {
    directorat: "Production Directorate",
    division: "Assembly Division",
    dept: "Assembly 1 Dept",
    persArea: "Vehicle Plant",
    size: 230,
    shop: "ASSEMBLY",
  },
  {
    directorat: "Production Directorate",
    division: "Assembly Division",
    dept: "Assembly 2 Dept",
    persArea: "Vehicle Plant",
    size: 190,
    shop: "ASSEMBLY",
  },
  {
    directorat: "Production Directorate",
    division: "Body Division",
    dept: "Welding Body Dept",
    persArea: "Vehicle Plant",
    size: 170,
    shop: "WELDING BODY",
  },
  {
    directorat: "Production Directorate",
    division: "Body Division",
    dept: "Press Dept",
    persArea: "Vehicle Plant",
    size: 110,
    shop: "PRESS",
  },
  {
    directorat: "Production Directorate",
    division: "Body Division",
    dept: "Painting Dept",
    persArea: "Vehicle Plant",
    size: 140,
    shop: "TOSO",
  },
  {
    directorat: "Production Directorate",
    division: "Quality Division",
    dept: "QA Inspection Dept",
    persArea: "Vehicle Plant",
    size: 120,
    shop: "QUALITY INSP.",
  },
  {
    directorat: "Production Directorate",
    division: "Unit Division",
    dept: "Engine Machining Dept",
    persArea: "Unit KRW Plant",
    size: 120,
  },
  { directorat: "Corporate Directorate", division: "HR Division", dept: "HR Dept", persArea: "Head Office", size: 35 },
  {
    directorat: "Corporate Directorate",
    division: "Finance Division",
    dept: "Accounting Dept",
    persArea: "Head Office",
    size: 25,
  },
];

const FIRST = [
  "Agus",
  "Budi",
  "Citra",
  "Dewi",
  "Eko",
  "Fajar",
  "Gita",
  "Hadi",
  "Indra",
  "Joko",
  "Kurnia",
  "Lina",
  "Maya",
  "Nanda",
  "Oki",
  "Putri",
  "Rizky",
  "Sari",
  "Teguh",
  "Umar",
  "Vina",
  "Wahyu",
  "Yogi",
  "Zahra",
  "Arif",
  "Bayu",
  "Dian",
  "Fitri",
  "Galih",
  "Hendra",
  "Intan",
  "Rahmat",
];
const LAST = [
  "Pratama",
  "Saputra",
  "Wijaya",
  "Lestari",
  "Hidayat",
  "Nugroho",
  "Kusuma",
  "Santoso",
  "Permana",
  "Siregar",
  "Utami",
  "Wibowo",
  "Ramadhan",
  "Setiawan",
  "Maulana",
  "Putra",
  "Anggraini",
  "Firmansyah",
];

const iso = (d: Date) => format(d, "yyyy-MM-dd");

function makeRoster(today: Date): EmployeeRecord[] {
  const r = rng(20261207);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
  const out: EmployeeRecord[] = [];
  let n = 0;
  for (const unit of ORG) {
    const production = unit.persArea !== "Head Office";
    for (let i = 0; i < unit.size; i++) {
      n++;
      const roll = r();
      let status: StatusKontrak;
      let tglMasuk: Date;
      if (!production || roll < 0.52) {
        status = "Permanen";
        tglMasuk = subMonths(today, 30 + Math.floor(r() * 300));
      } else if (roll < 0.68) {
        status = "Kontrak 1.1";
        tglMasuk = subMonths(today, 1 + Math.floor(r() * 23));
      } else if (roll < 0.8) {
        status = "Kontrak 1.2";
        tglMasuk = subMonths(today, 2 + Math.floor(r() * 22));
      } else if (roll < 0.94) {
        status = "Kontrak 2";
        tglMasuk = subMonths(today, 2 + Math.floor(r() * 33));
      } else {
        status = "AKTI";
        tglMasuk = subMonths(today, 1 + Math.floor(r() * 12));
      }
      tglMasuk = addDays(tglMasuk, Math.floor(r() * 27));
      const age = status === "Permanen" ? 27 + Math.floor(r() * 29) : 19 + Math.floor(r() * 8);
      const posRoll = r();
      const posisi = !production
        ? pick(["Staff", "Staff", "Senior Officer", "Section Head"])
        : status !== "Permanen"
          ? "Team Member"
          : posRoll < 0.06
            ? "Group Leader"
            : posRoll < 0.2
              ? "Team Leader"
              : posRoll < 0.23
                ? "Section Head"
                : "Team Member";
      out.push({
        noreg: String(1000000 + n * 7),
        nama: `${pick(FIRST)} ${pick(LAST)}`.toUpperCase(),
        labor_type: production ? (r() < 0.7 ? "A" : pick(["B1", "B2", "B3", "C1", "D", "E1", "F"])) : pick(["E1", "E2", "T"]),
        tgl_masuk: iso(tglMasuk),
        status_kontrak: status,
        eg: "Active",
        directorat: unit.directorat,
        division: unit.division,
        dept: unit.dept,
        section: `${unit.dept.replace(" Dept", "")} Sect ${1 + (i % 3)}`,
        line: production ? `Line ${1 + (i % 4)}` : "",
        tgl_lahir: iso(addDays(subMonths(today, age * 12), -Math.floor(r() * 360))),
        gender: r() < (production ? 0.12 : 0.45) ? "P" : "L",
        plant: unit.persArea as EmployeeRecord["plant"],
        posisi_struktural: posisi,
      });
    }
  }
  return out;
}

/** Earlier months: a few people who left since, fewer of this month's hires. */
function previousMonth(roster: EmployeeRecord[], seed: number): EmployeeRecord[] {
  const r = rng(seed);
  const kept = roster.filter((e) => !(e.status_kontrak === "Kontrak 1.1" && r() < 0.06));
  const extra = roster
    .slice(0, 14)
    .map((e, i) => ({ ...e, noreg: String(2000000 + seed + i), nama: `${e.nama.split(" ")[0]} LAMA` }));
  return [...kept, ...extra];
}

function makeVokasi(today: Date, roster: EmployeeRecord[]): VokasiRecord[] {
  const r = rng(77);
  const out: VokasiRecord[] = [];
  const batches = [
    { batch: "Vokasi 2026-06", start: addDays(subMonths(today, 6), 8), size: 36 },
    { batch: "Vokasi 2026-09", start: addDays(subMonths(today, 3), 1), size: 30 },
    { batch: "Vokasi 2026-12", start: addDays(today, -2), size: 26 },
  ];
  const prodUnits = ORG.filter((u) => u.shop);
  let n = 0;
  for (const b of batches) {
    for (let i = 0; i < b.size; i++) {
      n++;
      const unit = prodUnits[i % prodUnits.length];
      out.push({
        id: `vok-${n}`,
        noreg: `V${String(26000 + n)}`,
        nama: `${FIRST[(n * 5) % FIRST.length]} ${LAST[(n * 3) % LAST.length]}`.toUpperCase(),
        batch: b.batch,
        div: unit.division,
        dept: unit.dept,
        shop: unit.shop ?? "",
        lokasi: "Karawang",
        plant: "Vehicle Plant",
        tgl_masuk: iso(b.start),
        tgl_ended: iso(addDays(addMonths(b.start, 6), -1)),
        utilisasi: "",
        status_saat_ini: "Active",
        gender: r() < 0.15 ? "P" : "L",
        labor_type: "A",
        upload_date: new Date().toISOString(),
      });
    }
  }
  void roster;
  return out;
}

export async function seedSampleData(b: Backend, who: Identity): Promise<void> {
  const today = new Date(new Date().toDateString());
  const roster = makeRoster(today);
  const months = [
    { period: format(subMonths(today, 2), "yyyy-MM"), employees: previousMonth(previousMonth(roster, 11), 12) },
    { period: format(subMonths(today, 1), "yyyy-MM"), employees: previousMonth(roster, 13) },
    { period: format(today, "yyyy-MM"), employees: roster },
  ];
  const ops: unknown[] = [];
  for (const m of months) {
    const id = `zpar-${m.period}`;
    const file = `${DATA_DIR}/zpar/${gzName(id)}`;
    await b.write(file, await packJson(m.employees, file));
    ops.push({
      op: "insert",
      table: "zpar_snapshots",
      row: {
        id,
        period: m.period,
        filename: `ZPAR_${m.period}.xlsx`,
        upload_date: new Date().toISOString(),
        is_active: m.period === months[2].period,
        employees_file: file,
        employee_count: m.employees.length,
      },
    });
  }
  const vokasi = makeVokasi(today, roster);
  const vfile = `${DATA_DIR}/blobs/vokasi_records/${gzName("contoh")}`;
  await b.write(vfile, await packJson(vokasi, vfile));
  ops.push({ op: "blob", table: "vokasi_records", file: vfile, count: vokasi.length });
  const seeder: Identity = { name: "Data contoh", role: "admin" };
  const ts = `${new Date(Date.now() - 60_000).toISOString().slice(0, 23)}Z.0000`;
  await b.write(
    `${DATA_DIR}/events/data-contoh-admin.json`,
    JSON.stringify({
      app: "camp-lite",
      version: 3,
      user: seeder.name,
      role: seeder.role,
      updated: new Date().toISOString(),
      events: [{ id: "seed-upload", ts, by: seeder.name, role: seeder.role, ops }],
    })
  );

  // Through CAMP's own engine, as an admin would.
  await loadAll(b, seeder);
  await loadStores();
  await generatePkwtReviews();
  await ensureVokasiEndedDemands();
  await settleWrites();
  await loadStores();
  autoMatchVokasiBatch(vokasiStore.list().filter((v) => v.batch === "Vokasi 2026-12"));

  const soon = iso(addMonths(today, 4));
  const due = pkwtReviewStore
    .list()
    .filter((rv) => rv.tgl_review >= iso(today) && rv.tgl_review <= soon)
    .sort((a, c) => a.tgl_review.localeCompare(c.tgl_review));
  due.slice(0, 7).forEach((rv) => setReviewResult(rv.id, "Terminate"));
  due.slice(7, 19).forEach((rv) => setReviewResult(rv.id, "Continue"));
  await settleWrites();

  const emp = getActiveSnapshot()?.employees ?? roster;
  const resigned = emp.filter((e) => e.dept === "Press Dept" && e.status_kontrak === "Permanen").slice(0, 2);
  for (const e of resigned) {
    createManualDemand({
      category: "PKWT",
      origin_type: "Resign",
      outgoing_noreg: e.noreg,
      outgoing_nama: e.nama,
      div: e.division,
      dept: e.dept,
      fulfill_date: iso(addDays(today, 20)),
    });
  }

  createProject({
    name: "Model Baru 2027",
    sop_date: iso(addMonths(today, 2)),
    rows: [
      {
        division: "Assembly Division",
        dept: "Assembly 1 Dept",
        status_mp: "PKWT",
        mp_role: "Project",
        qty: 4,
        fulfill_date: iso(addMonths(today, 1)),
        release_date: iso(addMonths(today, 14)),
      },
      {
        division: "Quality Division",
        dept: "QA Inspection Dept",
        status_mp: "Vokasi",
        mp_role: "Backup",
        qty: 2,
        fulfill_date: iso(addMonths(today, 1)),
        release_date: iso(addMonths(today, 8)),
      },
    ],
  });

  createTaktUp({
    plant: "Plant 1",
    date: iso(addDays(today, 10)),
    takt_before: 1.5,
    takt_after: 1.25,
    need_rows: [
      {
        division: "Body Division",
        dept: "Painting Dept",
        status_mp: "PKWT",
        mp_role: "Project",
        qty: 3,
        fulfill_date: iso(addDays(today, 25)),
      },
    ],
  });

  const welding = emp.filter((e) => e.dept === "Welding Body Dept" && e.status_kontrak !== "Permanen").slice(0, 3);
  createTaktDown({
    plant: "Plant 2",
    date: iso(addDays(today, -12)),
    takt_before: 1.1,
    takt_after: 1.4,
    plan_rows: [
      { division: "Body Division", dept: "Welding Body Dept", status_mp: "PKWT", qty: 5, release_date: iso(addDays(today, -12)) },
    ],
    released_persons: welding.map((e) => ({ noreg: e.noreg, nama: e.nama, type: "PKWT", div: e.division, dept: e.dept })),
  });

  const asm = emp.find((e) => e.dept === "Assembly 2 Dept" && e.status_kontrak === "Kontrak 1.2");
  saveKaizenPlan({
    laborGroup: "A/F",
    plan_rows: [
      {
        id: "kz-row-1",
        division: "Assembly Division",
        dept: "Assembly 2 Dept",
        status_mp: "PKWT",
        qty: 3,
        activity: "Otomasi handling part",
        release_date: iso(addDays(today, -3)),
      },
    ],
    released_persons: asm
      ? [{ noreg: asm.noreg, nama: asm.nama, type: "PKWT", div: asm.division, dept: asm.dept, plan_row_id: "kz-row-1" }]
      : [],
  });
  await settleWrites();
  await loadStores();

  // A few demands already moving through the steps.
  const pkwt = demandStore
    .list()
    .filter((d) => d.origin_type === "PkwtTerminate")
    .sort((a, c) => a.tgl_ended_outgoing.localeCompare(c.tgl_ended_outgoing));
  const pool = utilPoolStore.list().filter((e) => e.status === "Open");
  if (pkwt[0] && pool[0]) proposePoolCandidate(pool[0].id, pkwt[0].id);
  const freshVokasi = vokasiStore.list().find((v) => v.batch === "Vokasi 2026-09");
  if (pkwt[1] && freshVokasi) setDemandReplacementByNoreg(pkwt[1].id, freshVokasi.noreg, "PKWT New Hire");
  await settleWrites();
  await loadStores();
  const matched = demandStore.list().filter((d) => d.origin_type === "VokasiEnded" && d.replacement_noreg);
  if (matched[0]) confirmDemandFulfillment(matched[0].id, iso(addDays(today, -1)));
  if (matched[1]) {
    confirmDemandFulfillment(matched[1].id, iso(addDays(today, -2)));
    confirmShopReceipt(matched[1].id, iso(today));
  }
  if (pkwt[1]) confirmDemandFulfillment(pkwt[1].id, iso(today));
  await settleWrites();
  await flush();
  void who;
}
