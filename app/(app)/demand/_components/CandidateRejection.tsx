"use client";
// Refusing a demand's candidate (Shop / PAD), and the warning shown when a
// candidate this department refused before is proposed again.
import { useState } from "react";
import { Ban, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field, Select } from "@/components/ui/Form";
import { Modal } from "@/components/ui/Modal";
import { MpName } from "@/components/mp-profile/MpName";
import { fmtDate } from "@/lib/engine/compute";
import { currentCandidateNote, rejectDemandCandidate, rejectionsByDept, setCandidateNote } from "@/lib/engine/actions";
import { useRole } from "@/lib/RoleContext";
import { useStoreList } from "@/lib/useStore";
import { rejectionStore } from "@/lib/repo";
import { pushToast } from "@/lib/toast";
import { REJECTION_REASONS, type CandidateRejection, type Demand } from "@/lib/types";

const textareaClass =
  "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition-colors focus:border-blue-500 focus:ring-1 focus:ring-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";

export function canRejectCandidates(role: string): boolean {
  return role === "admin" || role === "shop";
}

/** This department's earlier refusals of `noreg` (empty for guests). */
export function useDeptRejections(noreg: string, dept: string): CandidateRejection[] {
  const role = useRole();
  const all = useStoreList(rejectionStore);
  return role === "guest" ? [] : rejectionsByDept(noreg, dept, all);
}

/** Noregs this department has refused before (empty for guests). */
export function useRefusedNoregs(dept: string): Set<string> {
  const role = useRole();
  const all = useStoreList(rejectionStore);
  return new Set(role === "guest" ? [] : all.filter((r) => r.dept === dept).map((r) => r.noreg));
}

function RefusalText({ refusal, dept }: { refusal: CandidateRejection; dept: string }) {
  return (
    <>
      <span className="font-semibold">Pernah ditolak {dept}</span> pada {fmtDate(refusal.created_at)}, alasan:{" "}
      {[refusal.reason, refusal.note].filter(Boolean).join(": ")}.
    </>
  );
}

/** Under the current candidate: warns that this department refused them
 * before and asks why they're proposed again. A warning only. */
export function RejectionWarning({ demand }: { demand: Demand }) {
  const role = useRole();
  const refusals = useDeptRejections(demand.replacement_noreg, demand.dept);
  const note = currentCandidateNote(demand);
  const [draft, setDraft] = useState("");
  if (refusals.length === 0) return null;
  const canEdit = canRejectCandidates(role) && !demand.shop_confirmed_date;

  return (
    <div
      role="alert"
      className="mt-1.5 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200"
    >
      <div className="flex gap-1.5">
        <TriangleAlert size={14} aria-hidden className="mt-px shrink-0" />
        <span>
          <RefusalText refusal={refusals[0]} dept={demand.dept} />
          {refusals.length > 1 && ` (${refusals.length}× ditolak)`}{" "}
          <MpName noreg={demand.replacement_noreg} className="font-semibold">
            Lihat profil
          </MpName>
        </span>
      </div>
      {note ? (
        <p className="mt-1.5 text-slate-700 dark:text-slate-300">
          <span className="font-semibold">Alasan diusulkan lagi:</span> {note}
        </p>
      ) : canEdit ? (
        <form
          className="mt-2 space-y-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.trim()) return;
            setCandidateNote(demand.id, draft);
            setDraft("");
          }}
        >
          <label className="block font-semibold" htmlFor={`note-${demand.id}`}>
            Wajib: kenapa tetap diusulkan ke {demand.dept}?
          </label>
          <textarea
            id={`note-${demand.id}`}
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className={textareaClass}
          />
          <Button type="submit" size="sm" variant="secondary" disabled={!draft.trim()}>
            Simpan alasan
          </Button>
        </form>
      ) : (
        <p className="mt-1.5 font-semibold">Belum ada alasan kenapa diusulkan lagi.</p>
      )}
    </div>
  );
}

/** Before proposing from the Supply Pool: the warning plus the note that
 * must be filled in to go ahead. */
export function DraftRejectionWarning({
  noreg,
  dept,
  note,
  onNoteChange,
}: {
  noreg: string;
  dept: string;
  note: string;
  onNoteChange: (v: string) => void;
}) {
  const refusals = useDeptRejections(noreg, dept);
  if (refusals.length === 0) return null;
  return (
    <div
      role="alert"
      className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200"
    >
      <div className="flex gap-1.5">
        <TriangleAlert size={14} aria-hidden className="mt-px shrink-0" />
        <span>
          <RefusalText refusal={refusals[0]} dept={dept} />{" "}
          <MpName noreg={noreg} className="font-semibold">
            Lihat profil
          </MpName>
        </span>
      </div>
      <label className="mt-2 block font-semibold" htmlFor={`draft-note-${noreg}`}>
        Tetap bisa diusulkan, tapi wajib isi alasannya:
      </label>
      <textarea
        id={`draft-note-${noreg}`}
        rows={2}
        value={note}
        onChange={(e) => onNoteChange(e.target.value)}
        className={`mt-1 ${textareaClass}`}
      />
    </div>
  );
}

/** "Tolak kandidat" with its reason form. */
export function RejectCandidateButton({ demand, who }: { demand: Demand; who: string }) {
  const role = useRole();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>(REJECTION_REASONS[0]);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  if (!canRejectCandidates(role) || !demand.replacement_noreg || demand.shop_confirmed_date) return null;
  const nama = demand.replacement_nama || demand.replacement_noreg;
  const needsNote = reason === "Lainnya";

  async function submit() {
    setSaving(true);
    const error = await rejectDemandCandidate(demand.id, reason, note.trim());
    setSaving(false);
    if (error) {
      pushToast(`Gagal menolak kandidat: ${error}`);
      return;
    }
    pushToast(`${nama} ditolak untuk ${demand.dept} dan dicatat di profilnya.`, "success");
    setOpen(false);
    setNote("");
    setReason(REJECTION_REASONS[0]);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-1 inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-red-700 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-red-300 dark:hover:bg-red-500/10"
      >
        <Ban size={12} aria-hidden /> Tolak kandidat
        <span className="sr-only">, {who}</span>
      </button>
      <Modal open={open} onClose={() => !saving && setOpen(false)} title={`Tolak kandidat: ${nama}`}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!saving && (!needsNote || note.trim())) void submit();
          }}
        >
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Demand {who} · {demand.dept}
          </p>
          <Field label="Alasan penolakan">
            <Select value={reason} onChange={(e) => setReason(e.target.value)}>
              {REJECTION_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={needsNote ? "Keterangan (wajib)" : "Keterangan"}>
            <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} className={textareaClass} />
          </Field>
          <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            Kandidat dilepas dari demand ini{demand.fulfillment_confirmed_date ? " (verifikasi ikut dibatalkan)" : ""}. Kandidat
            dari Supply Pool kembali Open. Penolakan dicatat di profil MP beserta department, tanggal, dan siapa yang menolak.
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)} disabled={saving}>
              Batal
            </Button>
            <Button type="submit" variant="danger" disabled={saving || (needsNote && !note.trim())}>
              {saving ? "Menyimpan..." : "Tolak kandidat"}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
