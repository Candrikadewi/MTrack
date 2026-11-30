// Progress of a Project or a Takt Time change, the same way on the
// Dashboard and on the Project / Takt pages:
//  - need: the MP it asks for — received by the shop, with a candidate,
//    or still open;
//  - release: the MP it lets go — utilized, still in the pool, or not
//    released yet (with the slots still needing a name).
import { todayKey } from "../dates";
import { isDemandDue } from "./enrollment";
import { isReleased } from "./supply";
import { planRowFill } from "./planRows";
import { rowReleaseDate } from "../types";
import type { Demand, Project, ProjectMpNeedRow, TaktCase, UtilPoolEntry } from "../types";

export interface NeedProgress {
  total: number;
  received: number;
  /** Candidate mapped (proposed or verified) but not yet received. */
  candidate: number;
  open: number;
}

export interface ReleaseProgress {
  /** Released into the pool and utilized. */
  utilized: number;
  /** Released, still in the pool. */
  open: number;
  /** Named but the release date hasn't come. */
  upcoming: number;
  /** Planned slots with no name yet. */
  needName: number;
  /** Earliest release date still to come, if any. */
  nextRelease: string;
}

export function needProgress(demands: Demand[]): NeedProgress {
  const list = demands.filter((d) => d.replacement_status !== "No Replace" && isDemandDue(d));
  const received = list.filter((d) => d.shop_confirmed_date).length;
  const candidate = list.filter((d) => !d.shop_confirmed_date && d.replacement_noreg).length;
  return { total: list.length, received, candidate, open: list.length - received - candidate };
}

function releaseFromEntries(entries: UtilPoolEntry[], today: string): ReleaseProgress {
  const live = entries.filter((e) => e.status !== "Released");
  const released = live.filter((e) => isReleased(e, today));
  const upcoming = live.filter((e) => !isReleased(e, today));
  return {
    utilized: released.filter((e) => e.status === "Assigned").length,
    open: released.filter((e) => e.status === "Open").length,
    upcoming: upcoming.length,
    needName: 0,
    nextRelease: upcoming.map((e) => e.entered_pool_date).sort()[0] ?? "",
  };
}

export function hasRelease(r: ReleaseProgress): boolean {
  return r.utilized + r.open + r.upcoming + r.needName > 0;
}

export function projectProgress(
  project: Project,
  demands: Demand[],
  pool: UtilPoolEntry[],
  rowOfDemand: (project: Project, d: Demand) => ProjectMpNeedRow | undefined,
  today: string = todayKey()
): { need: NeedProgress; release: ReleaseProgress } {
  const seats = demands.filter((d) => project.demand_ids.includes(d.id));
  const release = releaseFromEntries(
    pool.filter((e) => e.source === "ProjectFinish" && e.source_label === project.name),
    today
  );
  // Rows still to release: whoever holds a seat then enters the pool.
  for (const row of project.rows) {
    const date = rowReleaseDate(row, project);
    if (!date || row.released || date <= today) continue;
    const held = seats.filter((d) => d.status === "Fulfilled" && rowOfDemand(project, d)?.id === row.id).length;
    if (held === 0) continue;
    release.upcoming += held;
    if (!release.nextRelease || date < release.nextRelease) release.nextRelease = date;
  }
  return { need: needProgress(seats), release };
}

export function taktProgress(
  takt: TaktCase,
  demands: Demand[],
  pool: UtilPoolEntry[],
  today: string = todayKey()
): { need: NeedProgress | null; release: ReleaseProgress | null; planned: number; named: number } {
  if (takt.category === "up") {
    return { need: needProgress(demands.filter((d) => takt.demand_ids.includes(d.id))), release: null, planned: 0, named: 0 };
  }
  const ids = new Set(takt.released_pool_ids);
  const release = releaseFromEntries(
    pool.filter((e) => ids.has(e.id)),
    today
  );
  const persons = takt.released_persons ?? [];
  const fill = planRowFill(takt.plan_rows ?? [], persons);
  release.needName = fill.reduce((s, f) => s + f.needName, 0);
  const planned = takt.plan_rows?.length ? fill.reduce((s, f) => s + f.row.qty, 0) : persons.length;
  return { need: null, release, planned, named: persons.length };
}
