import { describe, expect, it } from "vitest";
import { isAvailableSupply, isReleased, potentialSummary, potentialSupply, supplyByMonth } from "@/lib/engine/supply";
import { eligiblePoolEntriesForDemand } from "@/lib/engine/enrollment";
import { needProgress, projectProgress, taktProgress } from "@/lib/engine/progress";
import { deleteKaizenPlan, saveKaizenPlan } from "@/lib/engine/actions";
import { kaizenPlanStore, utilPoolStore } from "@/lib/repo";
import type { KaizenPlan, Project, TaktCase } from "@/lib/types";
import { demand, poolEntry } from "../helpers/fixtures";

const TODAY = "2026-12-10";

function takt(overrides: Partial<TaktCase> = {}): TaktCase {
  return {
    id: "t1",
    plant: "Plant 2",
    date: "2027-01-20",
    category: "down",
    takt_before: 55,
    takt_after: 60,
    demand_ids: [],
    plan_rows: [{ id: "r1", division: "Body", dept: "Body 2", status_mp: "PKWT", qty: 5, release_date: "2027-01-20" }],
    released_persons: [
      { noreg: "1", nama: "A", type: "PKWT", div: "Body", dept: "Body 2" },
      { noreg: "2", nama: "B", type: "PKWT", div: "Body", dept: "Body 2" },
      { noreg: "3", nama: "C", type: "PKWT", div: "Body", dept: "Body 2" },
    ],
    released_pool_ids: ["p1", "p2", "p3"],
    ...overrides,
  };
}

const plan: KaizenPlan = {
  id: "k1",
  labor_group: "B/C",
  plan_rows: [
    { id: "kr1", division: "Body", dept: "Body 1", status_mp: "PKWT", qty: 2, activity: "Welding", release_date: "2027-02-01" },
  ],
  released_persons: [],
  released_pool_ids: [],
  created_at: "",
};

const project: Project = {
  id: "pr1",
  name: "688D",
  start_date: "2026-10-01",
  end_date: "2027-01-15",
  status: "Ongoing",
  rows: [
    {
      id: "row1",
      division: "Assy",
      dept: "Assy 1",
      status_mp: "PKWT",
      mp_role: "Project",
      qty: 2,
      fulfill_date: "2026-10-01",
      release_date: "2027-01-15",
    },
  ],
  demand_ids: ["d1", "d2"],
};

describe("released vs available", () => {
  it("only counts MP whose release date has come", () => {
    expect(isReleased(poolEntry({ entered_pool_date: "2026-12-10" }), TODAY)).toBe(true);
    expect(isReleased(poolEntry({ entered_pool_date: "2026-12-11" }), TODAY)).toBe(false);
    expect(isAvailableSupply(poolEntry({ entered_pool_date: "2026-12-01", status: "Assigned" }), TODAY)).toBe(false);
  });

  it("never offers an MP who isn't released yet for a demand", () => {
    const future = poolEntry({ id: "future", noreg: "9", entered_pool_date: "2099-01-01" });
    const now = poolEntry({ id: "now", noreg: "8", entered_pool_date: "2020-01-01" });
    expect(eligiblePoolEntriesForDemand([future, now], demand({ dept: "Assy 1" })).map((e) => e.id)).toEqual(["now"]);
  });
});

describe("potential supply", () => {
  const pool = [
    poolEntry({
      id: "p1",
      noreg: "1",
      source: "TaktDown",
      source_label: "Takt Down Plant 2",
      prev_dept: "Body 2",
      entered_pool_date: "2027-01-20",
    }),
    poolEntry({
      id: "p2",
      noreg: "2",
      source: "TaktDown",
      source_label: "Takt Down Plant 2",
      prev_dept: "Body 2",
      entered_pool_date: "2027-01-20",
    }),
    poolEntry({
      id: "p3",
      noreg: "3",
      source: "TaktDown",
      source_label: "Takt Down Plant 2",
      prev_dept: "Body 2",
      entered_pool_date: "2027-01-20",
    }),
    poolEntry({ id: "old", noreg: "4", entered_pool_date: "2026-11-02", status: "Assigned" }),
    poolEntry({ id: "old2", noreg: "5", entered_pool_date: "2026-11-05" }),
  ];
  const demands = [
    demand({ id: "d1", status: "Fulfilled", replacement_noreg: "x1", shop_confirmed_date: "2026-10-05" }),
    demand({ id: "d2", status: "Open" }),
  ];
  const input = {
    pool,
    taktCases: [takt()],
    kaizenPlans: [plan],
    projects: [project],
    demands,
    rowOfDemand: () => project.rows[0],
  };

  it("collects unreleased names, slots without a name, and later project releases", () => {
    const items = potentialSupply(input, TODAY);
    expect(items.map((i) => [i.source, i.releaseDate, i.named, i.needName])).toEqual([
      ["Project", "2027-01-15", 1, 0],
      ["Takt Down", "2027-01-20", 3, 2],
      ["Kaizen", "2027-02-01", 0, 2],
    ]);
    expect(potentialSummary(items, 6, TODAY)).toEqual({ total: 8, needName: 4 });
  });

  it("charts released MP by month and potential ahead", () => {
    const months = supplyByMonth(pool, potentialSupply(input, TODAY), { today: TODAY, monthsBefore: 1, monthsAfter: 2 });
    expect(months.map((m) => [m.month, m.utilized, m.open, m.potential])).toEqual([
      ["2026-11", 1, 1, 0],
      ["2026-12", 0, 0, 0],
      ["2027-01", 0, 0, 6],
      ["2027-02", 0, 0, 2],
    ]);
  });
});

describe("progress", () => {
  it("splits a need into received, with a candidate, and open", () => {
    expect(
      needProgress([
        demand({ id: "a", shop_confirmed_date: "2026-10-01", replacement_noreg: "1" }),
        demand({ id: "b", replacement_noreg: "2" }),
        demand({ id: "c" }),
        demand({ id: "d", replacement_status: "No Replace" }),
      ])
    ).toEqual({ total: 3, received: 1, candidate: 1, open: 1 });
  });

  it("shows a Takt Down's plan, names and utilization", () => {
    const pool = [
      poolEntry({ id: "p1", noreg: "1", entered_pool_date: "2026-11-01", status: "Assigned" }),
      poolEntry({ id: "p2", noreg: "2", entered_pool_date: "2026-11-01" }),
      poolEntry({ id: "p3", noreg: "3", entered_pool_date: "2027-01-20" }),
    ];
    const p = taktProgress(takt(), [], pool, TODAY);
    expect(p.planned).toBe(5);
    expect(p.named).toBe(3);
    expect(p.release).toMatchObject({ utilized: 1, open: 1, upcoming: 1, needName: 2, nextRelease: "2027-01-20" });
  });

  it("counts a project's seats held now as release still to come", () => {
    const seats = [demand({ id: "d1", status: "Fulfilled", replacement_noreg: "1" }), demand({ id: "d2" })];
    const p = projectProgress(project, seats, [], () => project.rows[0], TODAY);
    expect(p.release).toMatchObject({ upcoming: 1, nextRelease: "2027-01-15" });
  });
});

describe("Kaizen plans", () => {
  const row = {
    id: "kr1",
    division: "Body",
    dept: "Body 1",
    status_mp: "PKWT" as const,
    qty: 3,
    activity: "Welding",
    release_date: "2027-02-01",
  };

  it("can be saved with numbers only, then names added later", () => {
    const saved = saveKaizenPlan({ laborGroup: "B/C", plan_rows: [row], released_persons: [] });
    expect(utilPoolStore.list()).toEqual([]);
    saveKaizenPlan({
      id: saved.id,
      laborGroup: "B/C",
      plan_rows: [row],
      released_persons: [{ noreg: "026011", nama: "Sari", type: "PKWT", div: "Body", dept: "Body 1", plan_row_id: "kr1" }],
    });
    const entries = utilPoolStore.list();
    expect(entries.map((e) => [e.noreg, e.source, e.source_label, e.entered_pool_date])).toEqual([
      ["026011", "Kaizen", "Kaizen 2027 Labor B/C - Body (Welding)", "2027-02-01"],
    ]);
    expect(kaizenPlanStore.get(saved.id)?.released_pool_ids).toEqual([entries[0].id]);
  });

  it("deleting keeps people already utilized", () => {
    const saved = saveKaizenPlan({
      laborGroup: "B/C",
      plan_rows: [row],
      released_persons: [
        { noreg: "1", nama: "A", type: "PKWT", div: "Body", dept: "Body 1" },
        { noreg: "2", nama: "B", type: "PKWT", div: "Body", dept: "Body 1" },
      ],
    });
    const [first] = utilPoolStore.list();
    utilPoolStore.update(first.id, { status: "Assigned" });
    expect(deleteKaizenPlan(saved.id)).toBe(1);
    expect(utilPoolStore.list().map((e) => e.noreg)).toEqual([first.noreg]);
    expect(kaizenPlanStore.list()).toEqual([]);
  });
});
