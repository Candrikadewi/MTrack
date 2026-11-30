"use client";
// Kaizen Monitoring: each activity against its target date, and what it
// delivered — MP freed and utilized, or manhour improved.
import { useMemo, useState } from "react";
import { BackButton } from "@/components/ui/BackButton";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Field, Input } from "@/components/ui/Form";
import { Modal } from "@/components/ui/Modal";
import { SegmentedSwitch } from "@/components/ui/SegmentedSwitch";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState, TableWrap, Td, Th } from "@/components/ui/Table";
import { ActivityImpact, ActivityStatusBadge } from "@/components/kaizen/KaizenStatus";
import { fmtDate } from "@/lib/engine/compute";
import { kaizenActivities, kaizenSummary, type KaizenActivity } from "@/lib/engine/kaizenMonitoring";
import { setKaizenRowDone } from "@/lib/engine/actions";
import { useStoreList, useStoreReady } from "@/lib/useStore";
import { useSessionState } from "@/lib/useSessionState";
import { useRole } from "@/lib/RoleContext";
import { pushToast } from "@/lib/toast";
import { todayKey } from "@/lib/dates";
import { kaizenPlanStore, utilPoolStore } from "@/lib/repo";

type LaborTab = "all" | "A/F" | "B/C";

export function KaizenPageClient() {
  const role = useRole();
  const canMark = role === "admin" || role === "shop";
  const plans = useStoreList(kaizenPlanStore);
  const pool = useStoreList(utilPoolStore);
  const plansReady = useStoreReady(kaizenPlanStore);
  const poolReady = useStoreReady(utilPoolStore);
  const ready = plansReady && poolReady;
  const [tab, setTab] = useSessionState<LaborTab>("kaizen.tab", "all");
  const [marking, setMarking] = useState<KaizenActivity | null>(null);

  const all = useMemo(() => kaizenActivities(plans, pool), [plans, pool]);
  const list = useMemo(() => (tab === "all" ? all : all.filter((a) => a.laborGroup === tab)), [all, tab]);
  const sum = kaizenSummary(list);

  return (
    <div className="space-y-6">
      <BackButton fallback="/supply" />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">Kaizen Monitoring</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Progres activity Kaizen dan apakah MP yang dilepas sudah diutilize.
          </p>
        </div>
        <SegmentedSwitch
          label="Labor"
          options={[
            { value: "all", label: "Semua" },
            { value: "A/F", label: "Labor A/F" },
            { value: "B/C", label: "Labor B/C" },
          ]}
          value={tab}
          onChange={setTab}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <div className="text-xs text-slate-600 dark:text-slate-400">Total activity</div>
          <div className="mt-1 text-2xl font-bold text-slate-800 tabular-nums dark:text-slate-100">{sum.total}</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge tone="blue">{sum.ontrack} on track</Badge>
            <Badge tone="red">{sum.delay} delay</Badge>
            <Badge tone="green">{sum.done} selesai</Badge>
          </div>
        </Card>
        <Card>
          <div className="text-xs text-slate-600 dark:text-slate-400">MP impact diutilize</div>
          <div className="mt-1 text-2xl font-bold text-slate-800 tabular-nums dark:text-slate-100">
            {sum.utilized} <span className="text-sm font-medium text-slate-500">/{sum.mp}</span>
          </div>
          <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            {sum.inPool} masih di pool · {sum.notReleased} belum rilis
          </div>
        </Card>
        <Card>
          <div className="text-xs text-slate-600 dark:text-slate-400">Improve Manhour</div>
          <div className="mt-1 text-2xl font-bold text-slate-800 tabular-nums dark:text-slate-100">
            {sum.manhour} <span className="text-sm font-medium text-slate-500">jam</span>
          </div>
          <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">{sum.manhourActivities} activity</div>
        </Card>
      </div>

      {!ready ? (
        <div className="space-y-2" aria-busy="true" aria-label="Memuat Kaizen">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <EmptyState text="Belum ada activity Kaizen. Tambahkan lewat Supply → + New Supply → Kaizen." />
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <Th>Activity</Th>
              <Th>Labor</Th>
              <Th>Department</Th>
              <Th>Impact</Th>
              <Th>Target selesai</Th>
              <Th>Aktual selesai</Th>
              <Th>Status activity</Th>
              <Th>Utilisasi MP / Improve Manhour</Th>
              {canMark && <Th>Aksi</Th>}
            </tr>
          </thead>
          <tbody>
            {list.map((a) => (
              <tr key={a.key} className="align-top">
                <Td className="min-w-[180px] whitespace-normal font-medium text-slate-800 dark:text-slate-100">{a.activity}</Td>
                <Td>{a.laborGroup ?? "-"}</Td>
                <Td>
                  <div>{a.dept || "-"}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{a.division}</div>
                </Td>
                <Td>
                  {a.impact === "Manhour" ? (
                    "Manhour"
                  ) : (
                    <>
                      {a.mp} MP
                      {a.needName > 0 ? (
                        <span className="font-semibold text-amber-700 dark:text-amber-300"> · {a.needName} need name</span>
                      ) : (
                        <span className="text-slate-500"> · {a.named} ada nama</span>
                      )}
                    </>
                  )}
                </Td>
                <Td>{fmtDate(a.target)}</Td>
                <Td>{a.actual ? fmtDate(a.actual) : "-"}</Td>
                <Td>
                  <ActivityStatusBadge a={a} />
                </Td>
                <Td className="min-w-[190px]">
                  <ActivityImpact a={a} />
                </Td>
                {canMark && (
                  <Td>
                    {a.planId && a.rowId ? (
                      <Button size="sm" variant={a.actual ? "ghost" : "secondary"} onClick={() => setMarking(a)}>
                        {a.actual ? "Ubah" : "Tandai selesai"}
                      </Button>
                    ) : (
                      <span className="text-slate-400">-</span>
                    )}
                  </Td>
                )}
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}

      {marking && <MarkDoneModal activity={marking} onClose={() => setMarking(null)} />}
    </div>
  );
}

function MarkDoneModal({ activity: a, onClose }: { activity: KaizenActivity; onClose: () => void }) {
  const [date, setDate] = useState(a.actual || todayKey());
  const [saving, setSaving] = useState(false);

  async function save(value: string) {
    if (!a.planId || !a.rowId) return;
    setSaving(true);
    const error = await setKaizenRowDone(a.planId, a.rowId, value);
    setSaving(false);
    if (error) {
      pushToast(`Gagal menyimpan: ${error}`);
      return;
    }
    pushToast(value ? `${a.activity} ditandai selesai ${fmtDate(value)}.` : `Tanda selesai ${a.activity} dibatalkan.`, "success");
    onClose();
  }

  return (
    <Modal open onClose={() => !saving && onClose()} title={`Tandai selesai: ${a.activity}`}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (date && !saving) void save(date);
        }}
      >
        <Field label="Tanggal aktual selesai">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          {a.impact === "Manhour"
            ? `Improve manhour ${a.manhour} jam dicatat selesai pada tanggal ini.`
            : `${a.named} MP dari activity ini dirilis ke Supply Pool pada tanggal ini, lalu bisa diusulkan ke demand.`}
          {a.target && ` Target: ${fmtDate(a.target)}.`}
        </p>
        <div className="flex flex-wrap justify-between gap-2">
          {a.actual ? (
            <Button type="button" variant="ghost" disabled={saving} onClick={() => void save("")}>
              Batalkan tanda selesai
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
              Batal
            </Button>
            <Button type="submit" variant="primary" disabled={saving || !date}>
              {saving ? "Menyimpan..." : "Simpan"}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
