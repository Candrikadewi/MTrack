// Project and Takt Time Monitoring summaries on the Dashboard.
import Link from "next/link";
import { format } from "date-fns";
import { ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/Table";
import { NeedProgressRow, ReleaseProgressRow, TaktProgressRows } from "@/components/ui/ProgressRows";
import { projectRowOfDemand } from "@/lib/engine/actions";
import { fmtDate } from "@/lib/engine/compute";
import { hasRelease, projectProgress } from "@/lib/engine/progress";
import type { Demand, Plant, Project, TaktCase, UtilPoolEntry } from "@/lib/types";

/** Ongoing projects, plus finished ones whose released MP aren't all
 * utilized yet. */
export function ProjectSummaryBlock({
  projects,
  demands,
  utilPool,
}: {
  projects: Project[];
  demands: Demand[];
  utilPool: UtilPoolEntry[];
}) {
  const shown = projects
    .map((p) => ({ p, progress: projectProgress(p, demands, utilPool, projectRowOfDemand) }))
    .filter(({ p, progress }) => p.status === "Ongoing" || progress.release.open + progress.release.upcoming > 0);
  return (
    <Card
      title="Project Monitoring"
      action={
        <Link
          href="/projects"
          className="text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
        >
          Lihat semua →
        </Link>
      }
    >
      {shown.length === 0 ? (
        <EmptyState text="Tidak ada project yang berjalan." />
      ) : (
        <ul className="-mx-2 divide-y divide-slate-100 dark:divide-slate-800">
          {shown.map(({ p, progress }) => {
            const gap = progress.need.open + progress.need.candidate;
            return (
              <li key={p.id}>
                <Link
                  href={`/projects/${p.id}`}
                  className="flex items-start gap-3 rounded-xl px-2 py-3 text-sm transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60"
                >
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="truncate font-semibold text-slate-800 dark:text-slate-100">{p.name}</span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        SOP {fmtDate(p.start_date)} · {p.status}
                      </span>
                    </div>
                    <NeedProgressRow need={progress.need} />
                    {hasRelease(progress.release) && <ReleaseProgressRow release={progress.release} />}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {progress.need.total > 0 &&
                      (gap <= 0 ? <Badge tone="green">MP Terpenuhi</Badge> : <Badge tone="amber">Perlu {gap} MP lagi</Badge>)}
                    <ChevronRight size={15} aria-hidden className="text-slate-400" />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function taktMpDelta(t: TaktCase): number {
  if (t.category === "up") return (t.need_rows ?? []).reduce((sum, r) => sum + r.qty, 0);
  return -(t.released_persons?.length ?? t.released_pool_ids.length);
}

export function TaktSummaryBlock({
  taktCases,
  demands,
  utilPool,
}: {
  taktCases: TaktCase[];
  demands: Demand[];
  utilPool: UtilPoolEntry[];
}) {
  const plants: Plant[] = ["Plant 1", "Plant 2"];
  const todayStr = format(new Date(), "yyyy-MM-dd");
  return (
    <Card
      title="Takt Time Monitoring"
      action={
        <Link
          href="/takt"
          className="text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
        >
          Lihat semua →
        </Link>
      }
    >
      <div className="space-y-4">
        {plants.map((plant) => {
          const cases = taktCases.filter((t) => t.plant === plant);
          const current = cases.filter((t) => t.date <= todayStr).sort((a, b) => b.date.localeCompare(a.date))[0];
          const next = cases.filter((t) => t.date > todayStr).sort((a, b) => a.date.localeCompare(b.date))[0];

          return (
            <div key={plant} className="rounded-lg border border-slate-100 p-3 dark:border-slate-800">
              <div className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">{plant}</div>

              {!current ? (
                <div className="text-xs text-slate-600 dark:text-slate-400">Belum ada Takt Time berjalan.</div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">Takt Saat Ini ({current.date})</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {current.takt_after} menit{" "}
                      {/* Positive delta means the takt change created a
                        manpower need (a gap to fill), not a win — matches
                        the amber "Perlu N MP lagi" convention used for the
                        same concept elsewhere on this page, instead of
                        rendering a new headcount ask as a success color. */}
                      <span className={taktMpDelta(current) > 0 ? "text-amber-600" : "text-emerald-600"}>
                        ({taktMpDelta(current) >= 0 ? "+" : ""}
                        {taktMpDelta(current)} MP)
                      </span>
                    </span>
                  </div>
                  <TaktProgressRows takt={current} demands={demands} utilPool={utilPool} />
                </div>
              )}

              <div className="mt-2 border-t border-dashed border-slate-100 pt-2 dark:border-slate-800">
                {!next ? (
                  <div className="text-xs text-slate-600 dark:text-slate-400">Belum ada rencana Next Takt Time Prep.</div>
                ) : (
                  <div className="text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Next Takt Time Prep</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        {next.takt_after} menit · mulai {next.date}
                      </span>
                    </div>
                    <div className="mt-2">
                      <TaktProgressRows takt={next} demands={demands} utilPool={utilPool} />
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
