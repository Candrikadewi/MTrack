// Refusing a demand's candidate, and the note for proposing a previously
// refused candidate again (see supabase/migration_17.sql).
import { demandStore, rejectionStore, utilPoolStore } from "../../repo";
import { createClient } from "../../supabase/client";
import { pushToast } from "../../toast";
import type { CandidateRejection, Demand } from "../../types";

type RpcResult = { error: { message: string } | null };

/** The department's earlier refusals of this person, newest first. */
export function rejectionsByDept(noreg: string, dept: string, rejections: CandidateRejection[]): CandidateRejection[] {
  if (!noreg || !dept) return [];
  return rejections.filter((r) => r.noreg === noreg && r.dept === dept).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** The note explaining why the current candidate is proposed again, or ""
 * when the note belongs to an earlier candidate. */
export function currentCandidateNote(d: Demand): string {
  return d.candidate_note && d.candidate_note_noreg === d.replacement_noreg ? d.candidate_note : "";
}

/** Shop or PAD turns down the demand's candidate: the refusal is recorded
 * on the person and the demand is back to having no candidate (a Supply
 * Pool candidate returns to Open). Resolves to an error message, or null. */
export async function rejectDemandCandidate(demandId: string, reason: string, note: string): Promise<string | null> {
  const demand = demandStore.get(demandId);
  if (!demand || !demand.replacement_noreg) return "Demand ini belum punya kandidat.";
  const previousDemand = demand;
  const assigned = utilPoolStore.list().find((e) => e.noreg === demand.replacement_noreg && e.status === "Assigned");

  demandStore.patchLocal(demandId, {
    replacement_noreg: "",
    replacement_nama: "",
    replacement_dept: "",
    replacement_batch: "",
    replacement_tgl_masuk: "",
    replacement_employment_status: "",
    fs_status: "",
    fulfillment_confirmed_date: "",
    candidate_note: "",
    candidate_note_noreg: "",
    status: "Open",
  });
  if (assigned) utilPoolStore.patchLocal(assigned.id, { status: "Open", action_note: "" });

  const res: RpcResult = await createClient().rpc("reject_demand_candidate", {
    p_demand_id: demandId,
    p_reason: reason,
    p_note: note,
  });
  if (res.error) {
    console.error("reject_demand_candidate failed:", res.error.message);
    demandStore.patchLocal(demandId, previousDemand);
    if (assigned) utilPoolStore.patchLocal(assigned.id, { status: assigned.status, action_note: assigned.action_note });
    return missingMigration(res.error.message)
      ? "Database belum diperbarui: jalankan supabase/migration_17.sql dulu."
      : res.error.message;
  }
  demandStore.refetch();
  utilPoolStore.refetch();
  rejectionStore.refetch();
  return null;
}

/** Records why the current candidate is proposed again despite an earlier
 * refusal by the same department. */
export function setCandidateNote(demandId: string, note: string): void {
  const demand = demandStore.get(demandId);
  if (!demand) return;
  const previous = { candidate_note: demand.candidate_note ?? "", candidate_note_noreg: demand.candidate_note_noreg ?? "" };
  const trimmed = note.trim();
  demandStore.patchLocal(demandId, {
    candidate_note: trimmed,
    candidate_note_noreg: trimmed ? demand.replacement_noreg : "",
  });
  createClient()
    .rpc("set_candidate_note", { p_demand_id: demandId, p_noreg: demand.replacement_noreg, p_note: trimmed })
    .then((res: RpcResult) => {
      if (res.error) {
        console.error("set_candidate_note failed:", res.error.message);
        demandStore.patchLocal(demandId, previous);
        pushToast(
          missingMigration(res.error.message)
            ? "Gagal menyimpan alasan: jalankan supabase/migration_17.sql dulu."
            : `Gagal menyimpan alasan: ${res.error.message}`
        );
        return;
      }
      demandStore.refetch();
    });
}

function missingMigration(message: string): boolean {
  return (
    /reject_demand_candidate|set_candidate_note|candidate_rejections|candidate_note/.test(message) &&
    /not find|does not exist|schema cache/i.test(message)
  );
}
