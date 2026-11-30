"use client";
import Link from "next/link";
import { MpName } from "@/components/mp-profile/MpName";
import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { MultiSelect } from "@/components/ui/MultiSelect";
import { Select } from "@/components/ui/Form";
import { EmptyState, FilteredEmptyState, TableWrap, Td, Th } from "@/components/ui/Table";
import { Skeleton } from "@/components/ui/Skeleton";
import { ConfirmDialog } from "@/components/ui/Modal";
import { BatchTileRow } from "@/components/ui/BatchTileRow";
import { buildSupplyBatchCategories, jenisOf } from "@/lib/engine/batches";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { SegmentedSwitch } from "@/components/ui/SegmentedSwitch";
import { KaizenModal } from "@/components/util-pool/KaizenModal";
import { KaizenBatchModal } from "@/components/util-pool/KaizenBatchModal";
import { SupplyMonthChart } from "@/components/util-pool/SupplyMonthChart";
import { PotentialSupplyTable } from "@/components/util-pool/PotentialSupplyTable";
import { isReleased, potentialSummary, potentialSupply, supplyByMonth, type PotentialItem } from "@/lib/engine/supply";
import { TaktDownModal } from "@/components/takt/TaktDownModal";
import { useStoreList, useStoreReady } from "@/lib/useStore";
import { pushToast } from "@/lib/toast";
import {
  demandStore,
  kaizenPlanStore,
  projectStore,
  taktStore,
  utilPoolStore,
  valueMappingStore,
  vokasiStore,
  zparStore,
} from "@/lib/repo";
import { contractRemainingLabel, contractUrgency, fmtDate, poolLeadTimeDays } from "@/lib/engine/compute";
import {
  autoProjectFinishCheck,
  deleteKaizenBatch,
  deleteKaizenPlan,
  deleteTaktDown,
  kaizenPlanOfLabel,
  naturalRelease,
  projectRowOfDemand,
} from "@/lib/engine/actions";
import { useRole } from "@/lib/RoleContext";
import { useSessionState } from "@/lib/useSessionState";
import type { UtilPoolEntry } from "@/lib/types";

const urgencyClass: Record<string, string> = {
  red: "font-semibold text-red-700 dark:text-red-300",
  orange: "font-semibold text-amber-700 dark:text-amber-300",
  green: "text-emerald-700 dark:text-emerald-300",
  none: "text-slate-600 dark:text-slate-400",
};

export function SupplyPageClient() {
  const role = useRole();
  const [kaizenOpen, setKaizenOpen] = useState(false);
  const [taktDownOpen, setTaktDownOpen] = useState(false);
  const poolList = useStoreList(utilPoolStore);
  const poolReady = useStoreReady(utilPoolStore);
  // Admin only: project rows whose release date has come put their MP into
  // the pool as MP Excess (see autoProjectFinishCheck).
  const projectsReady = useStoreReady(projectStore);
  const demandsReady = useStoreReady(demandStore);
  const vokasiReady = useStoreReady(vokasiStore);
  const zparReady = useStoreReady(zparStore);
  const mappingsReady = useStoreReady(valueMappingStore);
  const releaseInputsReady = poolReady && projectsReady && demandsReady && vokasiReady && zparReady && mappingsReady;
  useEffect(() => {
    if (role === "admin" && releaseInputsReady) autoProjectFinishCheck();
  }, [role, releaseInputsReady]);
  // Copy before sorting: list() hands back the store's live cache, and an
  // in-place sort would reshuffle it for every other reader mid-render.
  const entries = useMemo(() => [...poolList].sort((a, b) => b.entered_pool_date.localeCompare(a.entered_pool_date)), [poolList]);
  const taktCases = useStoreList(taktStore);
  const snapshots = useStoreList(zparStore);
  // Live lookup, not snapshotted — Posisi (Struktural) only exists on the
  // active ZPAR snapshot's EmployeeRecord, not on UtilPoolEntry itself, so
  // this always reflects the latest upload rather than whatever was true
  // when the person entered the pool. Built once per snapshot change instead
  // of scanning the employee list per row/option.
  const posisiByNoreg = useMemo(() => {
    const employees = snapshots.find((s) => s.is_active)?.employees ?? [];
    return new Map(employees.map((e) => [e.noreg, e.posisi_struktural]));
  }, [snapshots]);
  const posisiFor = (noreg: string) => posisiByNoreg.get(noreg) || "-";

  const batchCategories = useMemo(() => buildSupplyBatchCategories(entries, taktCases), [entries, taktCases]);

  const kaizenPlans = useStoreList(kaizenPlanStore);
  const projects = useStoreList(projectStore);
  const demands = useStoreList(demandStore);
  const potential = useMemo(
    () => potentialSupply({ pool: entries, taktCases, kaizenPlans, projects, demands, rowOfDemand: projectRowOfDemand }),
    [entries, taktCases, kaizenPlans, projects, demands]
  );
  const months = useMemo(() => supplyByMonth(entries, potential), [entries, potential]);
  const potentialTotals = useMemo(() => potentialSummary(potential), [potential]);
  const [detailTab, setDetailTab] = useSessionState<"tersedia" | "akan">("supply.detail.tab", "tersedia");
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const [editingKaizenPlanId, setEditingKaizenPlanId] = useState<string | null>(null);

  function showPotential() {
    setDetailTab("akan");
    document.getElementById("detail-supply")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function fillNames(item: PotentialItem) {
    if (item.taktId) setEditingTaktDownId(item.taktId);
    else if (item.kaizenPlanId) setEditingKaizenPlanId(item.kaizenPlanId);
  }

  const [editingTaktDownId, setEditingTaktDownId] = useState<string | null>(null);
  const [editingKaizenLabel, setEditingKaizenLabel] = useState<string | null>(null);
  const kaizenBatches = useMemo(() => {
    const map = new Map<string, UtilPoolEntry[]>();
    for (const e of entries) if (e.source === "Kaizen") map.set(e.source_label, [...(map.get(e.source_label) ?? []), e]);
    return map;
  }, [entries]);

  const [kontrapVokasi, setKontrapVokasi] = useSessionState<"kontrak" | "vokasi">("supply.detail.switch", "kontrak");
  const switchScoped = useMemo(
    () => entries.filter((e) => (kontrapVokasi === "vokasi" ? e.type === "Vokasi" : e.type !== "Vokasi")),
    [entries, kontrapVokasi]
  );

  const openAllEntries = useMemo(() => switchScoped.filter((e) => e.status === "Open" && isReleased(e)), [switchScoped]);

  const [selOpenSources, setSelOpenSources] = useSessionState<string[]>("utilpool.open.sources", []);
  const [selOpenDivs, setSelOpenDivs] = useSessionState<string[]>("utilpool.open.divs", []);
  const [selOpenDepts, setSelOpenDepts] = useSessionState<string[]>("utilpool.open.depts", []);
  const [selOpenStatus, setSelOpenStatus] = useSessionState<string[]>("utilpool.open.status", []);
  const [selOpenPosisi, setSelOpenPosisi] = useSessionState<string[]>("utilpool.open.posisi", []);
  const [selOpenMonth, setSelOpenMonth] = useSessionState<string>("utilpool.open.month", "");

  const openSourceOptions = useMemo(() => Array.from(new Set(openAllEntries.map(jenisOf))).sort(), [openAllEntries]);
  const openDivOptions = useMemo(
    () => Array.from(new Set(openAllEntries.map((e) => e.prev_div).filter(Boolean))).sort(),
    [openAllEntries]
  );
  const openDeptOptions = useMemo(
    () =>
      Array.from(
        new Set(
          openAllEntries
            .filter((e) => selOpenDivs.length === 0 || selOpenDivs.includes(e.prev_div))
            .map((e) => e.prev_dept)
            .filter(Boolean)
        )
      ).sort(),
    [openAllEntries, selOpenDivs]
  );
  const openStatusOptions = useMemo(() => Array.from(new Set(openAllEntries.map((e) => e.type))).sort(), [openAllEntries]);
  const openPosisiOptions = useMemo(
    () =>
      Array.from(new Set(openAllEntries.map((e) => posisiByNoreg.get(e.noreg)).filter((p): p is string => Boolean(p)))).sort(),
    [openAllEntries, posisiByNoreg]
  );
  const openMonthOptions = useMemo(
    () =>
      Array.from(new Set(openAllEntries.map((e) => e.entered_pool_date.slice(0, 7))))
        .sort()
        .reverse(),
    [openAllEntries]
  );

  const openEntries = useMemo(
    () =>
      openAllEntries.filter(
        (e) =>
          (selOpenSources.length === 0 || selOpenSources.includes(jenisOf(e))) &&
          (selOpenDivs.length === 0 || selOpenDivs.includes(e.prev_div)) &&
          (selOpenDepts.length === 0 || selOpenDepts.includes(e.prev_dept)) &&
          (selOpenStatus.length === 0 || selOpenStatus.includes(e.type)) &&
          (selOpenPosisi.length === 0 || selOpenPosisi.includes(posisiByNoreg.get(e.noreg) || "-")) &&
          (selOpenMonth === "" || e.entered_pool_date.slice(0, 7) === selOpenMonth)
      ),
    [openAllEntries, selOpenSources, selOpenDivs, selOpenDepts, selOpenStatus, selOpenPosisi, selOpenMonth, posisiByNoreg]
  );

  const [pendingRelease, setPendingRelease] = useState<UtilPoolEntry | null>(null);

  function resetOpenFilters() {
    setSelOpenSources([]);
    setSelOpenDivs([]);
    setSelOpenDepts([]);
    setSelOpenStatus([]);
    setSelOpenPosisi([]);
    setSelOpenMonth("");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">Supply</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Personil sementara tidak bertugas (Takt Down/Project Selesai/Kaizen), siap diutilize sebagai MP Excess/Back Up.
          </p>
        </div>
        <Link
          href="/kaizen"
          className="text-sm font-medium text-blue-700 hover:text-blue-800 dark:text-blue-300 dark:hover:text-blue-200"
        >
          Kaizen Monitoring →
        </Link>
      </div>

      <SectionHeading
        n={1}
        title="Ringkasan per Batch"
        subtitle="Sudah diutilize dari total yang sudah masuk Supply Pool. Yang belum rilis atau belum ada nama dihitung di Potential."
        divider={false}
      />
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1">
          <BatchTileRow
            categories={batchCategories}
            pendingLabel="belum diutilize"
            batchActions={
              role === "admin"
                ? (key, batch) => {
                    const keep =
                      "MP yang belum diutilize ikut dikeluarkan dari Supply Pool. MP yang sudah diutilize tetap tersimpan.";
                    if (key === "TaktDown" && taktCases.some((t) => t.id === batch.id)) {
                      return {
                        onEdit: () => setEditingTaktDownId(batch.id),
                        onDelete: () => {
                          deleteTaktDown(batch.id);
                          pushToast("Takt Down dihapus.", "success");
                        },
                        deleteNote: keep,
                      };
                    }
                    const plan = kaizenPlanOfLabel(batch.id);
                    if (plan) {
                      return {
                        onEdit: () => setEditingKaizenPlanId(plan.id),
                        onDelete: () => {
                          const kept = deleteKaizenPlan(plan.id);
                          pushToast(
                            kept ? `Kaizen dihapus. ${kept} MP yang sudah diutilize tetap tersimpan.` : "Kaizen dihapus.",
                            "success"
                          );
                        },
                        deleteNote: "Seluruh rencana Kaizen ini ikut dihapus. " + keep,
                      };
                    }
                    if (kaizenBatches.has(batch.id)) {
                      return {
                        onEdit: () => setEditingKaizenLabel(batch.id),
                        onDelete: () => {
                          const kept = deleteKaizenBatch(batch.id);
                          pushToast(
                            kept ? `Kaizen dihapus. ${kept} MP yang sudah diutilize tetap tersimpan.` : "Kaizen dihapus.",
                            "success"
                          );
                        },
                        deleteNote: keep,
                      };
                    }
                    return null;
                  }
                : undefined
            }
          />
        </div>
        <button
          type="button"
          onClick={showPotential}
          className="rounded-2xl border-2 border-dashed border-blue-300 bg-blue-50 px-4 py-3 text-left transition-colors hover:bg-blue-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 lg:w-56 dark:border-blue-500/40 dark:bg-blue-500/10 dark:hover:bg-blue-500/20"
        >
          <span className="block text-xs font-semibold text-blue-800 dark:text-blue-200">Potential · 6 bulan ke depan</span>
          <span className="mt-1 block text-2xl font-bold text-blue-900 tabular-nums dark:text-blue-100">
            {potentialTotals.total} <span className="text-sm font-medium">MP</span>
          </span>
          <span className="block text-[11px] text-blue-800 dark:text-blue-200">
            {potentialTotals.needName > 0 ? `${potentialTotals.needName} belum ada nama` : "Semua sudah ada nama"}
          </span>
        </button>
      </div>

      <SectionHeading
        n={2}
        title="Supply per Bulan"
        subtitle="Menurut tanggal rilis. Bulan yang lewat: sudah dan belum diutilize. Ke depan: potential (garis putus-putus)."
        action={
          role === "admin" ? (
            <div className="relative">
              <Button variant="primary" aria-expanded={newMenuOpen} onClick={() => setNewMenuOpen((v) => !v)}>
                + New Supply
              </Button>
              {newMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 z-30 mt-2 w-72 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10 dark:border-slate-700 dark:bg-slate-900"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setNewMenuOpen(false);
                      setTaktDownOpen(true);
                    }}
                    className="block w-full rounded-xl px-3 py-2.5 text-left text-sm hover:bg-blue-50 dark:hover:bg-blue-500/10"
                  >
                    <span className="font-semibold text-slate-800 dark:text-slate-100">Takt Down</span>
                    <span className="block text-xs text-slate-600 dark:text-slate-400">Rencana per shop, lalu mapping nama</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setNewMenuOpen(false);
                      setKaizenOpen(true);
                    }}
                    className="block w-full rounded-xl px-3 py-2.5 text-left text-sm hover:bg-blue-50 dark:hover:bg-blue-500/10"
                  >
                    <span className="font-semibold text-slate-800 dark:text-slate-100">Kaizen</span>
                    <span className="block text-xs text-slate-600 dark:text-slate-400">Hasil improvement Labor A/F atau B/C</span>
                  </button>
                </div>
              )}
            </div>
          ) : undefined
        }
      />
      <Card>
        <SupplyMonthChart months={months} pool={entries} potential={potential} />
      </Card>

      {role === "admin" && (
        <>
          {kaizenOpen && <KaizenModal open onClose={() => setKaizenOpen(false)} />}
          {taktDownOpen && <TaktDownModal onClose={() => setTaktDownOpen(false)} poolEntries={entries} />}
          {editingTaktDownId && taktCases.find((t) => t.id === editingTaktDownId) && (
            <TaktDownModal
              editing={taktCases.find((t) => t.id === editingTaktDownId)}
              onClose={() => setEditingTaktDownId(null)}
              poolEntries={entries}
            />
          )}
          {editingKaizenLabel && kaizenBatches.has(editingKaizenLabel) && (
            <KaizenBatchModal
              label={editingKaizenLabel}
              entries={kaizenBatches.get(editingKaizenLabel) ?? []}
              onClose={() => setEditingKaizenLabel(null)}
            />
          )}
          {editingKaizenPlanId && kaizenPlans.find((p) => p.id === editingKaizenPlanId) && (
            <KaizenModal
              open
              editing={kaizenPlans.find((p) => p.id === editingKaizenPlanId)}
              onClose={() => setEditingKaizenPlanId(null)}
            />
          )}
        </>
      )}

      <div id="detail-supply" className="scroll-mt-4" />
      <SectionHeading
        n={3}
        title="Detail Supply"
        subtitle="Hanya yang sudah rilis dan sudah ada namanya yang bisa diusulkan ke demand."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedSwitch
              label="Tampilkan"
              options={[
                { value: "tersedia", label: `Tersedia (${entries.filter((e) => e.status === "Open" && isReleased(e)).length})` },
                { value: "akan", label: `Akan masuk (${potential.reduce((s, p) => s + p.named + p.needName, 0)})` },
              ]}
              value={detailTab}
              onChange={setDetailTab}
            />
            {detailTab === "tersedia" && (
              <SegmentedSwitch
                label="Kategori supply"
                options={[
                  { value: "kontrak", label: "Kontrak" },
                  { value: "vokasi", label: "Vokasi" },
                ]}
                value={kontrapVokasi}
                onChange={setKontrapVokasi}
              />
            )}
          </div>
        }
      />
      {detailTab === "akan" ? (
        <Card>
          <PotentialSupplyTable items={potential} onFillNames={role === "admin" ? fillNames : undefined} />
        </Card>
      ) : null}
      {detailTab === "akan" ? null : !poolReady ? (
        <div className="space-y-2" aria-busy="true" aria-label="Memuat Supply Pool">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <EmptyState text="Supply Pool masih kosong. Supply baru masuk dari Takt Down, Project selesai, atau Kaizen." />
      ) : (
        <Card>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <MultiSelect label="Jenis" options={openSourceOptions} selected={selOpenSources} onChange={setSelOpenSources} />
            <MultiSelect
              label="Divisi"
              options={openDivOptions}
              selected={selOpenDivs}
              onChange={(v) => {
                setSelOpenDivs(v);
                setSelOpenDepts([]);
              }}
            />
            <MultiSelect label="Department" options={openDeptOptions} selected={selOpenDepts} onChange={setSelOpenDepts} />
            <MultiSelect label="Status MP" options={openStatusOptions} selected={selOpenStatus} onChange={setSelOpenStatus} />
            <MultiSelect label="Posisi" options={openPosisiOptions} selected={selOpenPosisi} onChange={setSelOpenPosisi} />
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">Bulan Masuk</span>
              <Select value={selOpenMonth} onChange={(e) => setSelOpenMonth(e.target.value)}>
                <option value="">Semua Bulan</option>
                {openMonthOptions.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
            </label>
          </div>
          {openEntries.length === 0 ? (
            openAllEntries.length === 0 ? (
              <EmptyState text="Tidak ada supply yang masih Open." />
            ) : (
              <FilteredEmptyState onReset={resetOpenFilters} />
            )
          ) : (
            <TableWrap>
              <thead>
                <tr>
                  <Th freeze="noreg">Noreg</Th>
                  <Th freeze="nama">Nama</Th>
                  <Th>Status MP</Th>
                  <Th>Posisi</Th>
                  <Th>Sumber</Th>
                  <Th>Divisi</Th>
                  <Th>Prev Dept</Th>
                  <Th>Tanggal Masuk Pool</Th>
                  <Th>Lead Time in Pool</Th>
                  <Th>Sisa Kontrak</Th>
                  {role === "admin" && <Th>Aksi</Th>}
                </tr>
              </thead>
              <tbody>
                {openEntries.map((e) => {
                  const urgency = contractUrgency(e.contract_end);
                  return (
                    <tr key={e.id}>
                      <Td freeze="noreg">{e.noreg}</Td>
                      <Td freeze="nama" className="font-medium text-slate-800 dark:text-slate-100">
                        <MpName noreg={e.noreg}>{e.nama}</MpName>
                      </Td>
                      <Td>{e.type}</Td>
                      <Td>{posisiFor(e.noreg)}</Td>
                      <Td>{e.source_label}</Td>
                      <Td>{e.prev_div}</Td>
                      <Td>{e.prev_dept}</Td>
                      <Td>{fmtDate(e.entered_pool_date)}</Td>
                      <Td>{poolLeadTimeDays(e.entered_pool_date)} hari</Td>
                      <Td className={urgencyClass[urgency]}>{contractRemainingLabel(e.contract_end)}</Td>
                      {role === "admin" && (
                        <Td>
                          <Button
                            size="sm"
                            variant="secondary"
                            className="text-red-700 dark:text-red-300"
                            aria-label={`Natural Release ${e.nama}`}
                            onClick={() => setPendingRelease(e)}
                          >
                            Natural Release
                          </Button>
                        </Td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </TableWrap>
          )}
        </Card>
      )}
      <ConfirmDialog
        open={pendingRelease !== null}
        title="Natural Release?"
        confirmLabel="Ya, Release"
        tone="danger"
        onCancel={() => setPendingRelease(null)}
        onConfirm={() => {
          if (pendingRelease) {
            naturalRelease(pendingRelease.id);
            pushToast(`${pendingRelease.nama} dikeluarkan dari Supply Pool (Natural Release).`, "success");
          }
          setPendingRelease(null);
        }}
      >
        {pendingRelease && (
          <>
            <strong className="font-semibold text-slate-800 dark:text-slate-100">{pendingRelease.nama}</strong> (
            {pendingRelease.noreg}) keluar dari Supply Pool dan tidak bisa lagi diusulkan ke demand. Tindakan ini tidak bisa
            dibatalkan.
          </>
        )}
      </ConfirmDialog>
    </div>
  );
}
