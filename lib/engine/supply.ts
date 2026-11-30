// Supply Pool over time: who is available now (released and named), and the
// potential supply still to come — MP whose release date hasn't arrived,
// planned Takt Down / Kaizen slots with no name yet, and project rows that
// release their people later.
import { addMonths, format, parseISO } from "date-fns";
import { todayKey } from "../dates";
import { planRowFill, planRowOf } from "./planRows";
import { kaizenPlanStore, utilPoolStore } from "../repo";
import { rowReleaseDate } from "../types";
import type { Demand, KaizenPlan, Project, ProjectMpNeedRow, TaktCase, UtilPoolEntry } from "../types";

let heldCache: { plans: KaizenPlan[]; pool: UtilPoolEntry[]; ids: Set<string> } | null = null;

/** Supply Pool entries of Kaizen activities not marked done yet: their MP
 * stay potential supply until the activity is done, whatever the date. */
export function kaizenHeldIds(
  plans: KaizenPlan[] = kaizenPlanStore.list(),
  pool: UtilPoolEntry[] = utilPoolStore.list()
): Set<string> {
  if (heldCache && heldCache.plans === plans && heldCache.pool === pool) return heldCache.ids;
  const byId = new Map(pool.map((e) => [e.id, e]));
  const ids = new Set<string>();
  for (const plan of plans) {
    const heldNoregs = new Set(
      plan.released_persons.filter((p) => !planRowOf(p, plan.plan_rows)?.actual_date).map((p) => p.noreg)
    );
    for (const id of plan.released_pool_ids) {
      const e = byId.get(id);
      if (e && heldNoregs.has(e.noreg)) ids.add(id);
    }
  }
  heldCache = { plans, pool, ids };
  return ids;
}

/** On or after its release date, and — for a Kaizen activity — the
 * activity marked done. Entries never dated count as released. */
export function isReleased(e: Pick<UtilPoolEntry, "entered_pool_date"> & { id?: string }, today: string = todayKey()): boolean {
  if (e.id && kaizenHeldIds().has(e.id)) return false;
  return !e.entered_pool_date || e.entered_pool_date <= today;
}

/** In the pool, released and not yet utilized: the only MP that can be
 * proposed for a demand. */
export function isAvailableSupply(e: UtilPoolEntry, today: string = todayKey()): boolean {
  return e.status === "Open" && isReleased(e, today);
}

export type PotentialSource = "Project" | "Takt Down" | "Kaizen";

export interface PotentialItem {
  key: string;
  source: PotentialSource;
  batch: string;
  dept: string;
  status: string;
  /** yyyy-MM-dd */
  releaseDate: string;
  /** People already named (they're in the pool, or hold the seat). */
  named: number;
  /** Planned slots with no name yet. */
  needName: number;
  /** Supply Pool entries behind `named`, when they are pool entries. */
  entries: UtilPoolEntry[];
  /** Where to fill in the names. */
  taktId?: string;
  kaizenPlanId?: string;
  projectId?: string;
}

export interface PotentialInput {
  pool: UtilPoolEntry[];
  taktCases: TaktCase[];
  kaizenPlans: KaizenPlan[];
  projects: Project[];
  demands: Demand[];
  /** Which project need-row a seat demand belongs to (projectRowOfDemand). */
  rowOfDemand: (project: Project, d: Demand) => ProjectMpNeedRow | undefined;
}

/** Everything still to come into the Supply Pool, one item per batch / shop
 * / release date. */
export function potentialSupply(input: PotentialInput, today: string = todayKey()): PotentialItem[] {
  const items = new Map<string, PotentialItem>();
  function add(
    item: Omit<PotentialItem, "key" | "named" | "needName" | "entries">,
    named: number,
    needName: number,
    entry?: UtilPoolEntry
  ) {
    const key = [item.source, item.batch, item.dept, item.status, item.releaseDate].join("|");
    const existing = items.get(key) ?? { ...item, key, named: 0, needName: 0, entries: [] };
    existing.named += named;
    existing.needName += needName;
    if (entry) existing.entries.push(entry);
    items.set(key, existing);
  }

  const taktOfEntry = new Map<string, TaktCase>();
  for (const t of input.taktCases) for (const id of t.released_pool_ids ?? []) taktOfEntry.set(id, t);
  const planOfEntry = new Map<string, KaizenPlan>();
  for (const p of input.kaizenPlans) for (const id of p.released_pool_ids) planOfEntry.set(id, p);

  // Named but not yet released.
  for (const e of input.pool) {
    if (e.status === "Released" || isReleased(e, today)) continue;
    const source: PotentialSource = e.source === "Kaizen" ? "Kaizen" : e.source === "TaktDown" ? "Takt Down" : "Project";
    const takt = taktOfEntry.get(e.id);
    const plan = planOfEntry.get(e.id);
    add(
      {
        source,
        batch: takt ? `Takt Down ${takt.plant}` : e.source_label,
        dept: e.prev_dept,
        status: e.type,
        releaseDate: e.entered_pool_date,
        taktId: takt?.id,
        kaizenPlanId: plan?.id,
      },
      1,
      0,
      e
    );
  }

  // Planned slots with no name yet.
  for (const t of input.taktCases) {
    if (t.category !== "down" || !t.plan_rows?.length) continue;
    for (const { row, needName } of planRowFill(t.plan_rows, t.released_persons ?? [])) {
      if (needName > 0)
        add(
          {
            source: "Takt Down",
            batch: `Takt Down ${t.plant}`,
            dept: row.dept,
            status: row.status_mp,
            releaseDate: row.release_date || t.date,
            taktId: t.id,
          },
          0,
          needName
        );
    }
  }
  for (const p of input.kaizenPlans) {
    for (const { row, needName } of planRowFill(p.plan_rows, p.released_persons)) {
      if (needName > 0)
        add(
          {
            source: "Kaizen",
            batch: `Kaizen Labor ${p.labor_group} · ${row.activity}`,
            dept: row.dept,
            status: row.status_mp,
            releaseDate: row.release_date,
            kaizenPlanId: p.id,
          },
          0,
          needName
        );
    }
  }

  // Project rows releasing later: whoever holds a seat then enters the pool.
  for (const project of input.projects) {
    const seats = input.demands.filter((d) => project.demand_ids.includes(d.id));
    for (const row of project.rows) {
      const release = rowReleaseDate(row, project);
      if (!release || row.released || release <= today) continue;
      const held = seats.filter((d) => d.status === "Fulfilled" && input.rowOfDemand(project, d)?.id === row.id).length;
      if (held > 0)
        add(
          {
            source: "Project",
            batch: project.name,
            dept: row.dept,
            status: row.status_mp,
            releaseDate: release,
            projectId: project.id,
          },
          held,
          0
        );
    }
  }

  return [...items.values()].sort((a, b) => a.releaseDate.localeCompare(b.releaseDate) || a.batch.localeCompare(b.batch));
}

export interface SupplyMonth {
  /** yyyy-MM */
  month: string;
  utilized: number;
  open: number;
  potential: number;
  isCurrent: boolean;
}

/** One bar per month by release date: released MP split into utilized and
 * not yet utilized, and potential still to come. Potential whose date has
 * passed (a planned slot still without a name) counts in the current month. */
export function supplyByMonth(
  pool: UtilPoolEntry[],
  potential: PotentialItem[],
  options: { monthsBefore?: number; monthsAfter?: number; today?: string } = {}
): SupplyMonth[] {
  const today = options.today ?? todayKey();
  const current = today.slice(0, 7);
  const base = parseISO(`${current}-01`);
  const months: SupplyMonth[] = [];
  for (let i = -(options.monthsBefore ?? 3); i <= (options.monthsAfter ?? 6); i++) {
    const month = format(addMonths(base, i), "yyyy-MM");
    months.push({ month, utilized: 0, open: 0, potential: 0, isCurrent: month === current });
  }
  const byMonth = new Map(months.map((m) => [m.month, m]));
  for (const e of pool) {
    if (e.status === "Released" || !isReleased(e, today)) continue;
    const m = byMonth.get((e.entered_pool_date || today).slice(0, 7));
    if (!m) continue;
    if (e.status === "Assigned") m.utilized++;
    else m.open++;
  }
  for (const p of potential) {
    const month = p.releaseDate && p.releaseDate.slice(0, 7) > current ? p.releaseDate.slice(0, 7) : current;
    const m = byMonth.get(month);
    if (m) m.potential += p.named + p.needName;
  }
  return months;
}

/** Potential supply due within the next `months` months (including what is
 * overdue for a name), and how much of it still needs a name. */
export function potentialSummary(potential: PotentialItem[], months = 6, today: string = todayKey()) {
  const limit = format(addMonths(parseISO(`${today.slice(0, 7)}-01`), months), "yyyy-MM");
  const within = potential.filter((p) => (p.releaseDate || today).slice(0, 7) <= limit);
  return {
    total: within.reduce((s, p) => s + p.named + p.needName, 0),
    needName: within.reduce((s, p) => s + p.needName, 0),
  };
}
