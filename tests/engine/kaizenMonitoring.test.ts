import { describe, expect, it } from "vitest";
import { activityStatus, kaizenActivities, kaizenSummary } from "@/lib/engine/kaizenMonitoring";
import { isAvailableSupply, isReleased } from "@/lib/engine/supply";
import { kaizenPlanStore, utilPoolStore } from "@/lib/repo";
import type { KaizenPlan } from "@/lib/types";
import { poolEntry } from "../helpers/fixtures";

const TODAY = "2026-12-10";

function plan(overrides: Partial<KaizenPlan> = {}): KaizenPlan {
  return {
    id: "k1",
    labor_group: "B/C",
    plan_rows: [
      { id: "r1", division: "Body", dept: "Body 1", status_mp: "PKWT", qty: 3, activity: "Welding", release_date: "2026-11-15" },
      {
        id: "r2",
        division: "Press",
        dept: "Press",
        status_mp: "PKWT",
        qty: 0,
        activity: "Quick change dies",
        release_date: "2026-12-20",
        impact: "Manhour",
        manhour: 80,
      },
    ],
    released_persons: [
      { noreg: "1", nama: "A", type: "PKWT", div: "Body", dept: "Body 1", plan_row_id: "r1" },
      { noreg: "2", nama: "B", type: "PKWT", div: "Body", dept: "Body 1", plan_row_id: "r1" },
    ],
    released_pool_ids: ["p1", "p2"],
    created_at: "",
    ...overrides,
  };
}

const pool = [
  poolEntry({ id: "p1", noreg: "1", entered_pool_date: "2026-11-15", prev_dept: "Body 1" }),
  poolEntry({ id: "p2", noreg: "2", entered_pool_date: "2026-11-15", prev_dept: "Body 1" }),
];

describe("activity status", () => {
  it("is delay once the target passes undone, and late or on time once done", () => {
    expect(activityStatus("2026-11-15", "", TODAY)).toEqual({ status: "delay", days: 25 });
    expect(activityStatus("2026-12-20", "", TODAY)).toEqual({ status: "ontrack", days: 10 });
    expect(activityStatus("2026-11-15", "2026-11-27", TODAY)).toEqual({ status: "done-late", days: 12 });
    expect(activityStatus("2026-11-15", "2026-11-10", TODAY)).toEqual({ status: "done-ontime", days: 0 });
  });
});

describe("Kaizen activities", () => {
  it("lists each plan row with its impact, need name and release state", () => {
    const list = kaizenActivities([plan()], pool, TODAY);
    expect(list.map((a) => [a.activity, a.impact, a.status, a.mp, a.needName, a.manhour, a.notReleased])).toEqual([
      ["Welding", "MP", "delay", 3, 1, 0, 2],
      ["Quick change dies", "Manhour", "ontrack", 0, 0, 80, 0],
    ]);
    expect(kaizenSummary(list)).toMatchObject({ total: 2, delay: 1, ontrack: 1, mp: 3, manhour: 80, manhourActivities: 1 });
  });

  it("counts Kaizen entered before plans as done on their release date", () => {
    const old = poolEntry({ id: "old", noreg: "9", status: "Assigned" });
    const [a] = kaizenActivities([], [old], TODAY);
    expect(a).toMatchObject({
      planId: null,
      status: "done-ontime",
      activity: "Line balancing",
      utilized: 1,
      actual: "2026-09-01",
    });
  });
});

describe("MP of an activity not done yet", () => {
  it("stay out of the Supply Pool until the activity is marked done", () => {
    utilPoolStore.insert(pool[0]);
    kaizenPlanStore.insert(plan());
    const entry = utilPoolStore.get("p1")!;
    expect(isReleased(entry, TODAY)).toBe(false);
    expect(isAvailableSupply(entry, TODAY)).toBe(false);

    kaizenPlanStore.update("k1", {
      plan_rows: plan().plan_rows.map((r) => (r.id === "r1" ? { ...r, actual_date: "2026-12-01" } : r)),
    });
    expect(isReleased(utilPoolStore.get("p1")!, TODAY)).toBe(true);
  });
});
