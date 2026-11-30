// Kaizen Monitoring: every Kaizen activity against its target date, and
// what it delivered — the MP it freed (and whether they're utilized) or
// the manhour it improved.
import { differenceInCalendarDays, parseISO } from "date-fns";
import { todayKey } from "../dates";
import { planRowFill, planRowOf } from "./planRows";
import { parseKaizenLabel } from "./actions/kaizen";
import type { KaizenImpact, KaizenLaborGroup, KaizenPlan, UtilPoolEntry } from "../types";
import { kaizenLaborGroupOf } from "../types";

export type ActivityStatus = "ontrack" | "delay" | "done-ontime" | "done-late";

export interface KaizenActivity {
  key: string;
  /** Kaizen plan and row, when entered as a plan (null: entered before). */
  planId: string | null;
  rowId: string | null;
  laborGroup: KaizenLaborGroup | null;
  activity: string;
  division: string;
  dept: string;
  impact: KaizenImpact;
  /** MP freed (planned). */
  mp: number;
  named: number;
  needName: number;
  manhour: number;
  target: string;
  actual: string;
  status: ActivityStatus;
  /** Days late (delay / done late) or left (on track). */
  days: number;
  utilized: number;
  inPool: number;
  /** Named but not released yet (activity not done, or date ahead). */
  notReleased: number;
}

export function activityStatus(
  target: string,
  actual: string,
  today: string = todayKey()
): { status: ActivityStatus; days: number } {
  const diff = (a: string, b: string) => differenceInCalendarDays(parseISO(a), parseISO(b));
  if (actual) {
    const late = target ? diff(actual, target) : 0;
    return late > 0 ? { status: "done-late", days: late } : { status: "done-ontime", days: 0 };
  }
  if (!target) return { status: "ontrack", days: 0 };
  const left = diff(target, today);
  return left < 0 ? { status: "delay", days: -left } : { status: "ontrack", days: left };
}

/** Every Kaizen activity: one per plan row, plus Kaizen entered before
 * plans existed (grouped by batch and department, counted as done on their
 * release date). */
export function kaizenActivities(plans: KaizenPlan[], pool: UtilPoolEntry[], today: string = todayKey()): KaizenActivity[] {
  const byId = new Map(pool.map((e) => [e.id, e]));
  const planned = new Set<string>();
  const out: KaizenActivity[] = [];

  for (const plan of plans) {
    plan.released_pool_ids.forEach((id) => planned.add(id));
    const fill = planRowFill(plan.plan_rows, plan.released_persons);
    for (const { row, named, needName } of fill) {
      const impact: KaizenImpact = row.impact ?? "MP";
      const noregs = new Set(
        plan.released_persons.filter((p) => planRowOf(p, plan.plan_rows)?.id === row.id).map((p) => p.noreg)
      );
      const entries = plan.released_pool_ids
        .map((id) => byId.get(id))
        .filter((e): e is UtilPoolEntry => Boolean(e) && noregs.has(e!.noreg) && e!.status !== "Released");
      const done = Boolean(row.actual_date);
      const releasedOn = (e: UtilPoolEntry) => done && (!e.entered_pool_date || e.entered_pool_date <= today);
      const { status, days } = activityStatus(row.release_date, row.actual_date ?? "", today);
      out.push({
        key: `${plan.id}|${row.id}`,
        planId: plan.id,
        rowId: row.id,
        laborGroup: plan.labor_group,
        activity: row.activity,
        division: row.division,
        dept: row.dept,
        impact,
        mp: impact === "MP" ? row.qty : 0,
        named: impact === "MP" ? named : 0,
        needName: impact === "MP" ? needName : 0,
        manhour: impact === "Manhour" ? (row.manhour ?? 0) : 0,
        target: row.release_date,
        actual: row.actual_date ?? "",
        status,
        days,
        utilized: entries.filter((e) => releasedOn(e) && e.status === "Assigned").length,
        inPool: entries.filter((e) => releasedOn(e) && e.status === "Open").length,
        notReleased: entries.filter((e) => !releasedOn(e)).length,
      });
    }
  }

  // Kaizen entered before plans: done on their release date.
  const legacy = new Map<string, UtilPoolEntry[]>();
  for (const e of pool) {
    if (e.source !== "Kaizen" || planned.has(e.id) || e.status === "Released") continue;
    const key = `${e.source_label}|${e.prev_dept}`;
    legacy.set(key, [...(legacy.get(key) ?? []), e]);
  }
  for (const [key, list] of legacy) {
    const first = list[0];
    const parts = parseKaizenLabel(first.source_label);
    const date = list.map((e) => e.entered_pool_date).sort()[0] ?? "";
    out.push({
      key: `legacy|${key}`,
      planId: null,
      rowId: null,
      laborGroup: kaizenLaborGroupOf(first.source_label),
      activity: parts?.activity ?? first.source_label,
      division: first.prev_div,
      dept: first.prev_dept,
      impact: "MP",
      mp: list.length,
      named: list.length,
      needName: 0,
      manhour: 0,
      target: date,
      actual: date,
      status: "done-ontime",
      days: 0,
      utilized: list.filter((e) => e.status === "Assigned").length,
      inPool: list.filter((e) => e.status === "Open").length,
      notReleased: 0,
    });
  }

  const order: Record<ActivityStatus, number> = { delay: 0, ontrack: 1, "done-late": 2, "done-ontime": 3 };
  return out.sort(
    (a, b) => order[a.status] - order[b.status] || (a.status === "delay" ? b.days - a.days : a.target.localeCompare(b.target))
  );
}

export interface KaizenSummary {
  total: number;
  ontrack: number;
  delay: number;
  done: number;
  mp: number;
  utilized: number;
  inPool: number;
  notReleased: number;
  manhour: number;
  manhourActivities: number;
}

export function kaizenSummary(list: KaizenActivity[]): KaizenSummary {
  const mpList = list.filter((a) => a.impact === "MP");
  const mh = list.filter((a) => a.impact === "Manhour");
  return {
    total: list.length,
    ontrack: list.filter((a) => a.status === "ontrack").length,
    delay: list.filter((a) => a.status === "delay").length,
    done: list.filter((a) => a.status === "done-ontime" || a.status === "done-late").length,
    mp: mpList.reduce((s, a) => s + a.mp, 0),
    utilized: mpList.reduce((s, a) => s + a.utilized, 0),
    inPool: mpList.reduce((s, a) => s + a.inPool, 0),
    notReleased: mpList.reduce((s, a) => s + a.mp - a.utilized - a.inPool, 0),
    manhour: mh.reduce((s, a) => s + a.manhour, 0),
    manhourActivities: mh.length,
  };
}
