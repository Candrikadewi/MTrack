"use client";
// The MP profile pop up: who they are now, departments that refused them,
// position history and what happened to them in CAMP.
import { useMemo } from "react";
import { Ban, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Badge, type Tone } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/Skeleton";
import { fmtDate } from "@/lib/engine/compute";
import { originTypeLabel } from "@/lib/engine/enrollment";
import { buildMpProfile, periodLabel, type EventTone, type PositionSegment } from "@/lib/engine/mpProfile";
import { useStoreList, useStoreReady } from "@/lib/useStore";
import { useRole } from "@/lib/RoleContext";
import { pushToast } from "@/lib/toast";
import { demandStore, pkwtReviewStore, rejectionStore, utilPoolStore, vokasiStore, zparStore } from "@/lib/repo";
import type { CandidateRejection } from "@/lib/types";

const EVENT_TONE: Record<EventTone, string> = {
  default: "text-slate-800 dark:text-slate-100",
  red: "text-red-700 dark:text-red-300",
  blue: "text-blue-700 dark:text-blue-300",
  green: "text-emerald-700 dark:text-emerald-300",
};

function statusTone(status: string): Tone {
  if (status === "Permanen") return "green";
  if (status === "Vokasi") return "violet";
  return "blue";
}

function initials(nama: string): string {
  return nama
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
}

export function MpProfileModal({ noreg, onClose }: { noreg: string; onClose: () => void }) {
  const role = useRole();
  const snapshots = useStoreList(zparStore);
  const vokasi = useStoreList(vokasiStore);
  const reviews = useStoreList(pkwtReviewStore);
  const demands = useStoreList(demandStore);
  const pool = useStoreList(utilPoolStore);
  const rejectionList = useStoreList(rejectionStore);
  const zparReady = useStoreReady(zparStore);
  const vokasiReady = useStoreReady(vokasiStore);
  const ready = zparReady && vokasiReady;
  const rejections = useMemo(() => (role === "guest" ? [] : rejectionList), [role, rejectionList]);

  const profile = useMemo(
    () => buildMpProfile(noreg, { snapshots, vokasi, reviews, demands, pool, rejections }),
    [noreg, snapshots, vokasi, reviews, demands, pool, rejections]
  );

  if (!ready) {
    return (
      <Modal open onClose={onClose} title="Profil MP" width="max-w-4xl">
        <div className="space-y-3">
          <Skeleton className="h-12 w-1/2" />
          <Skeleton className="h-24 w-full" />
        </div>
      </Modal>
    );
  }

  if (!profile) {
    return (
      <Modal open onClose={onClose} title="Profil MP" width="max-w-lg">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Noreg <span className="font-semibold">{noreg}</span> tidak ditemukan di data ZPAR maupun Vokasi.
        </p>
      </Modal>
    );
  }

  const rec = profile.current ?? profile.latest?.record ?? null;
  const status = rec?.status_kontrak ?? (profile.vokasi ? "Vokasi" : "");
  const left = !profile.current && profile.latest;

  return (
    <Modal open onClose={onClose} title={`Profil MP: ${profile.nama}`} width="max-w-4xl">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-4">
          <div
            aria-hidden
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-100 text-base font-bold text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200"
          >
            {initials(profile.nama)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-lg font-bold text-slate-800 dark:text-slate-100">{profile.nama}</div>
            <div className="text-sm text-slate-600 dark:text-slate-400">
              Noreg {profile.noreg}
              {profile.activePeriod && profile.current && <> · ZPAR {periodLabel(profile.activePeriod)}</>}
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {status && <Badge tone={statusTone(status)}>{status}</Badge>}
            {rec?.labor_type && <Badge>Labor {rec.labor_type}</Badge>}
            {rec?.posisi_struktural && <Badge>{rec.posisi_struktural}</Badge>}
            {profile.openPoolEntry && <Badge tone="blue">Di Supply Pool</Badge>}
            {left && <Badge tone="amber">Tidak ada di ZPAR aktif</Badge>}
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 text-sm sm:grid-cols-4 dark:border-slate-800">
          <Info label={left ? `Posisi terakhir (${periodLabel(profile.latest!.period)})` : "Posisi saat ini"}>
            {rec ? [rec.dept, rec.section, rec.line].filter(Boolean).join(" · ") || "-" : profile.vokasi?.dept || "-"}
          </Info>
          <Info label="Divisi / Plant">
            {rec ? [rec.division, rec.plant].filter(Boolean).join(" · ") || "-" : profile.vokasi?.div || "-"}
          </Info>
          <Info label="Tanggal masuk">{fmtDate(rec?.tgl_masuk || profile.vokasi?.tgl_masuk)}</Info>
          <Info label={profile.openPoolEntry ? "Masuk Supply Pool" : "Vokasi berakhir"}>
            {profile.openPoolEntry
              ? fmtDate(profile.openPoolEntry.entered_pool_date)
              : profile.vokasi
                ? fmtDate(profile.vokasi.tgl_ended)
                : "-"}
          </Info>
        </dl>

        {role !== "guest" && <Rejections rejections={profile.rejections} canDelete={role === "admin"} />}

        <div className="grid gap-5 md:grid-cols-2">
          <section className="min-w-0 rounded-2xl border border-slate-200 dark:border-slate-800">
            <SectionHead title="Riwayat posisi" subtitle="Dari snapshot ZPAR bulanan dan data Vokasi" />
            {profile.positions.length === 0 ? (
              <p className="px-4 py-4 text-sm text-slate-500 dark:text-slate-400">Belum ada data posisi.</p>
            ) : (
              <ol className="px-4 py-3">
                {profile.positions.map((p, i) => (
                  <PositionItem
                    key={`${p.source}-${p.from}-${i}`}
                    p={p}
                    first={i === 0}
                    last={i === profile.positions.length - 1}
                  />
                ))}
              </ol>
            )}
          </section>

          <section className="min-w-0 rounded-2xl border border-slate-200 dark:border-slate-800">
            <SectionHead title="Aktivitas di CAMP" subtitle="Review kontrak, Supply Pool, usulan ke demand, penolakan" />
            {profile.events.length === 0 ? (
              <p className="px-4 py-4 text-sm text-slate-500 dark:text-slate-400">Belum ada aktivitas tercatat.</p>
            ) : (
              <ul className="px-4 py-1 text-sm">
                {profile.events.map((e, i) => (
                  <li key={i} className="flex gap-3 border-b border-slate-100 py-2.5 last:border-0 dark:border-slate-800">
                    <span className="w-24 shrink-0 text-xs text-slate-500 dark:text-slate-400">
                      {e.date ? fmtDate(e.date) : "Sekarang"}
                    </span>
                    <span className="min-w-0">
                      <span className={`font-semibold ${EVENT_TONE[e.tone]}`}>{e.title}</span>
                      {e.detail && <span className="text-slate-600 dark:text-slate-400"> · {e.detail}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </Modal>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="mt-1 font-semibold text-slate-800 dark:text-slate-100">{children}</dd>
    </div>
  );
}

function SectionHead({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="border-b border-slate-100 px-4 py-3 dark:border-slate-800">
      <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{title}</h3>
      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
    </div>
  );
}

function PositionItem({ p, first, last }: { p: PositionSegment; first: boolean; last: boolean }) {
  const range = `${periodLabel(p.from) || "?"} – ${p.to ? periodLabel(p.to) : "sekarang"}`;
  const place = [p.dept, p.section, p.line].filter(Boolean).join(" · ") || p.division || "-";
  return (
    <li className="flex gap-3">
      <div className="flex flex-col items-center" aria-hidden>
        <span className={`mt-1 h-3 w-3 rounded-full ${first ? "bg-blue-600" : "bg-slate-400 dark:bg-slate-600"}`} />
        {!last && <span className="w-0.5 flex-1 bg-slate-200 dark:bg-slate-700" />}
      </div>
      <div className="min-w-0 pb-4">
        <div className="text-xs text-slate-500 dark:text-slate-400">{range}</div>
        <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
          {p.source === "Vokasi" ? `Vokasi · ${place}` : place}
        </div>
        <div className="text-xs text-slate-600 dark:text-slate-400">
          {[p.status, p.posisi, p.laborType && `Labor ${p.laborType}`].filter(Boolean).join(" · ")}
          {p.moved && <span className="font-semibold text-blue-700 dark:text-blue-300"> · mutasi</span>}
        </div>
      </div>
    </li>
  );
}

function Rejections({ rejections, canDelete }: { rejections: CandidateRejection[]; canDelete: boolean }) {
  if (rejections.length === 0) return null;
  const depts = new Set(rejections.map((r) => r.dept)).size;

  function remove(r: CandidateRejection) {
    if (!window.confirm(`Hapus catatan penolakan oleh ${r.dept}? Gunakan hanya bila catatan ini salah input.`)) return;
    rejectionStore.remove(r.id);
    pushToast(`Catatan penolakan oleh ${r.dept} dihapus.`, "success");
  }

  return (
    <section
      aria-label="Catatan penolakan"
      className="rounded-2xl border border-red-200 bg-red-50 p-4 dark:border-red-500/30 dark:bg-red-500/10"
    >
      <h3 className="flex items-center gap-2 text-sm font-bold text-red-800 dark:text-red-200">
        <Ban size={16} aria-hidden />
        Pernah ditolak oleh {depts} department
      </h3>
      <ul className="mt-3 space-y-2">
        {rejections.map((r) => (
          <li
            key={r.id}
            className="grid gap-3 rounded-xl bg-white p-3 text-sm sm:grid-cols-[1fr_1fr_1fr_1.4fr_auto] dark:bg-slate-900"
          >
            <RejField label="Department">
              <span className="font-bold">{r.dept}</span>
            </RejField>
            <RejField label="Tanggal · oleh">
              {fmtDate(r.created_at)} · {r.rejected_by_name || r.rejected_by_role || "-"}
            </RejField>
            <RejField label="Untuk demand">{r.demand_origin ? originTypeLabel(r.demand_origin) : "-"}</RejField>
            <RejField label="Alasan">{[r.reason, r.note].filter(Boolean).join(": ")}</RejField>
            {canDelete && (
              <button
                type="button"
                onClick={() => remove(r)}
                aria-label={`Hapus catatan penolakan oleh ${r.dept}`}
                className="self-start rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 disabled:opacity-50 dark:hover:bg-red-500/10"
              >
                <Trash2 size={14} aria-hidden />
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function RejField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
      <div className="mt-0.5 text-slate-800 dark:text-slate-100">{children}</div>
    </div>
  );
}
