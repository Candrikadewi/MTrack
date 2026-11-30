// Editing and deleting a Kaizen batch (entries sharing one source label).
import { genId, transaction } from "../../storage";
import { kaizenPlanStore, utilPoolStore } from "../../repo";
import { todayKey } from "../../dates";
import { createClient } from "../../supabase/client";
import { planRowOf } from "../planRows";
import type { KaizenLaborGroup, KaizenPlan, KaizenPlanRow, TaktDownPerson, UtilPoolEntry } from "../../types";
import { estimateContractEnd } from "./people";
import { pushToUtilPool, removePoolEntry } from "./pool";

const KAIZEN_LABEL = /^Kaizen (\d{4}) Labor (\S+) - (.*) \((.*)\)$/;

/** Parts of a Kaizen batch label ("Kaizen 2026 Labor A/F - Div (activity)"). */
export function parseKaizenLabel(label: string): { year: string; group: string; div: string; activity: string } | null {
  const m = KAIZEN_LABEL.exec(label);
  return m ? { year: m[1], group: m[2], div: m[3], activity: m[4] } : null;
}

/** Renames a Kaizen batch's activity and moves its release date. People
 * already utilized keep their entry as it is, except for the label, so the
 * batch stays one group. */
export function updateKaizenBatch(label: string, input: { activity: string; releaseDate: string }): string | null {
  return transaction(() => {
    const parts = parseKaizenLabel(label);
    if (!parts) return "Batch Kaizen tidak dikenali.";
    const entries = utilPoolStore.list().filter((e) => e.source === "Kaizen" && e.source_label === label);
    if (entries.length === 0) return "Batch Kaizen tidak ditemukan.";
    const nextLabel = `Kaizen ${input.releaseDate.slice(0, 4) || parts.year} Labor ${parts.group} - ${parts.div} (${input.activity})`;
    for (const e of entries) {
      utilPoolStore.update(e.id, {
        source_label: nextLabel,
        ...(e.status === "Open" && input.releaseDate ? { entered_pool_date: input.releaseDate } : {}),
      });
    }
    return null;
  });
}

/** Takes one person back out of a Kaizen batch while still Open. */
export function removeKaizenPerson(entryId: string): string | null {
  const e = utilPoolStore.get(entryId);
  if (!e || e.source !== "Kaizen") return "Data tidak ditemukan.";
  if (e.status !== "Open") return "Sudah diutilize, tidak bisa dihapus.";
  removePoolEntry(e);
  return null;
}

/** Deletes a Kaizen batch: Open people are removed; anyone already
 * utilized stays in the pool. Returns how many were kept. */
export function deleteKaizenBatch(label: string): number {
  return transaction(() => {
    let kept = 0;
    for (const e of utilPoolStore.list().filter((x) => x.source === "Kaizen" && x.source_label === label)) {
      if (e.status === "Open") removePoolEntry(e);
      else kept++;
    }
    return kept;
  });
}

// ---------------------------------------------------------------------------
// Kaizen plans (migration_18): numbers first, names later
// ---------------------------------------------------------------------------

function kaizenLabel(group: KaizenLaborGroup, row: KaizenPlanRow): string {
  const year = (row.release_date || todayKey()).slice(0, 4);
  return `Kaizen ${year} Labor ${group} - ${row.division} (${row.activity.trim()})`;
}

/** Creates or updates a Kaizen plan and keeps its Supply Pool entries in
 * step with the people named: a new name enters the pool (Open, on its
 * row's release date), a removed name that is still Open leaves it, and
 * someone already utilized stays on the plan. A plan may have no names at
 * all yet. Returns the saved plan. */
export function saveKaizenPlan(input: {
  id?: string;
  laborGroup: KaizenLaborGroup;
  plan_rows: KaizenPlanRow[];
  released_persons: TaktDownPerson[];
}): KaizenPlan {
  return transaction(() => {
    const existing = input.id ? kaizenPlanStore.get(input.id) : undefined;
    const rows = input.plan_rows;
    const poolByNoreg = new Map(
      (existing?.released_pool_ids ?? [])
        .map((id) => utilPoolStore.get(id))
        .filter((e): e is UtilPoolEntry => Boolean(e))
        .map((e) => [e.noreg, e])
    );
    const nextNoregs = new Set(input.released_persons.map((p) => p.noreg));
    const keptPoolIds: string[] = [];
    const lockedPersons: TaktDownPerson[] = [];

    for (const [noreg, entry] of poolByNoreg) {
      if (nextNoregs.has(noreg)) {
        keptPoolIds.push(entry.id);
        const person = input.released_persons.find((p) => p.noreg === noreg)!;
        const row = planRowOf(person, rows);
        if (entry.status === "Open" && row) {
          utilPoolStore.update(entry.id, {
            nama: person.nama,
            type: person.type,
            prev_div: person.div,
            prev_dept: person.dept,
            source_label: kaizenLabel(input.laborGroup, row),
            entered_pool_date: row.actual_date || row.release_date || entry.entered_pool_date,
          });
        }
      } else if (entry.status === "Open") {
        removePoolEntry(entry);
      } else {
        keptPoolIds.push(entry.id);
        const prev = existing?.released_persons.find((p) => p.noreg === noreg);
        if (prev) lockedPersons.push(prev);
      }
    }

    const newPoolIds = input.released_persons
      .filter((p) => !poolByNoreg.has(p.noreg))
      .map((p) => {
        const row = planRowOf(p, rows);
        return pushToUtilPool({
          noreg: p.noreg,
          nama: p.nama,
          type: p.type,
          source: "Kaizen",
          source_label: row
            ? kaizenLabel(input.laborGroup, row)
            : `Kaizen ${todayKey().slice(0, 4)} Labor ${input.laborGroup} - ${p.div} (-)`,
          prev_div: p.div,
          prev_dept: p.dept,
          contract_end: estimateContractEnd(p.noreg, p.type),
          entered_pool_date: row?.actual_date || row?.release_date || todayKey(),
        }).id;
      });

    const plan: KaizenPlan = {
      id: existing?.id ?? genId("kaizen"),
      labor_group: input.laborGroup,
      plan_rows: rows,
      released_persons: [...input.released_persons, ...lockedPersons],
      released_pool_ids: [...keptPoolIds, ...newPoolIds],
      created_at: existing?.created_at ?? new Date().toISOString(),
    };
    if (existing) {
      kaizenPlanStore.update(plan.id, plan);
    } else {
      kaizenPlanStore.insert(plan);
    }
    return plan;
  });
}

/** Deletes a Kaizen plan; people still Open leave the Supply Pool, anyone
 * already utilized stays. Returns how many were kept. */
export function deleteKaizenPlan(id: string): number {
  return transaction(() => {
    const plan = kaizenPlanStore.get(id);
    if (!plan) return 0;
    let kept = 0;
    for (const poolId of plan.released_pool_ids) {
      const e = utilPoolStore.get(poolId);
      if (!e) continue;
      if (e.status === "Open") removePoolEntry(e);
      else kept++;
    }
    kaizenPlanStore.remove(id);
    return kept;
  });
}

/** The Kaizen plan a Supply Pool batch (source_label) belongs to, if it was
 * entered as a plan. */
export function kaizenPlanOfLabel(label: string): KaizenPlan | undefined {
  const ids = new Set(
    utilPoolStore
      .list()
      .filter((e) => e.source_label === label)
      .map((e) => e.id)
  );
  return kaizenPlanStore.list().find((p) => p.released_pool_ids.some((id) => ids.has(id)));
}

/** Marks a Kaizen activity (plan row) done on `date`, or clears it with
 * "". Its MP still Open are released into the Supply Pool on that date.
 * Admin and Shop, through set_kaizen_row_done (migration_23). Resolves to
 * an error message, or null. */
export async function setKaizenRowDone(planId: string, rowId: string, date: string): Promise<string | null> {
  const plan = kaizenPlanStore.get(planId);
  const row = plan?.plan_rows.find((r) => r.id === rowId);
  if (!plan || !row) return "Activity tidak ditemukan.";
  const before = plan.plan_rows;
  kaizenPlanStore.patchLocal(planId, {
    plan_rows: plan.plan_rows.map((r) => (r.id === rowId ? { ...r, actual_date: date || undefined } : r)),
  });
  const res: { error: { message: string } | null } = await createClient().rpc("set_kaizen_row_done", {
    p_plan_id: planId,
    p_row_id: rowId,
    p_actual_date: date || null,
  });
  if (res.error) {
    kaizenPlanStore.patchLocal(planId, { plan_rows: before });
    return /set_kaizen_row_done/.test(res.error.message) && /not find|does not exist|schema cache/i.test(res.error.message)
      ? "Database belum diperbarui: jalankan supabase/migration_23.sql dulu."
      : res.error.message;
  }
  kaizenPlanStore.refetch();
  utilPoolStore.refetch();
  return null;
}
