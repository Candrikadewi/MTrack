// Release plans (Takt Down, Kaizen): rows of "how many MP from this shop /
// status MP", and the people named against them. A row's qty beyond the
// people named for it is "need name".
import type { TaktDownPerson } from "../types";

export interface PlanRowLike {
  id: string;
  division: string;
  dept: string;
  status_mp: string;
  qty: number;
}

/** The plan row a person counts toward: the row they were picked for, else
 * the first row with the same division / dept / status MP. */
export function planRowOf<R extends PlanRowLike>(person: TaktDownPerson, rows: R[]): R | undefined {
  return (
    (person.plan_row_id ? rows.find((r) => r.id === person.plan_row_id) : undefined) ??
    rows.find((r) => r.division === person.div && r.dept === person.dept && r.status_mp === person.type)
  );
}

/** Per plan row: how many are planned, named, and still need a name. */
export function planRowFill<R extends PlanRowLike>(
  rows: R[],
  persons: TaktDownPerson[]
): { row: R; named: number; needName: number }[] {
  const named = new Map<string, number>();
  for (const p of persons) {
    const row = planRowOf(p, rows);
    if (row) named.set(row.id, (named.get(row.id) ?? 0) + 1);
  }
  return rows.map((row) => {
    const n = named.get(row.id) ?? 0;
    return { row, named: n, needName: Math.max(0, row.qty - n) };
  });
}
