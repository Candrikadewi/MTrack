// Kaizen Monitoring on the Dashboard: per labor group, how many activities
// are on track, late or done, how far their MP impact is utilized, and the
// activities running late.
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/Table";
import { kaizenActivities, kaizenSummary } from "@/lib/engine/kaizenMonitoring";
import type { KaizenPlan, UtilPoolEntry } from "@/lib/types";

export function KaizenSummaryBlock({
  plans,
  utilPool,
  linkToPage,
}: {
  plans: KaizenPlan[];
  utilPool: UtilPoolEntry[];
  /** Guests can't open the Kaizen page. */
  linkToPage: boolean;
}) {
  const all = kaizenActivities(plans, utilPool);
  const late = all.filter((a) => a.status === "delay").slice(0, 5);

  return (
    <Card
      title="Kaizen Monitoring"
      action={
        linkToPage ? (
          <Link
            href="/kaizen"
            className="text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
          >
            Lihat semua →
          </Link>
        ) : undefined
      }
    >
      {all.length === 0 ? (
        <EmptyState text="Belum ada activity Kaizen." />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {(["A/F", "B/C"] as const).map((group) => {
              const s = kaizenSummary(all.filter((a) => a.laborGroup === group));
              const pct = (n: number) => `${s.mp ? (n / s.mp) * 100 : 0}%`;
              return (
                <div key={group} className="space-y-2.5 rounded-2xl border border-slate-200 p-3.5 dark:border-slate-800">
                  <div className="text-sm font-bold text-slate-800 dark:text-slate-100">Labor {group}</div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone="blue">{s.ontrack} on track</Badge>
                    <Badge tone="red">{s.delay} delay</Badge>
                    <Badge tone="green">{s.done} selesai</Badge>
                  </div>
                  {s.mp > 0 && (
                    <div>
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Utilisasi MP impact</span>
                        <span className="text-slate-600 dark:text-slate-300">
                          <strong className="text-slate-800 dark:text-slate-100">{s.utilized}</strong>/{s.mp} diutilize
                        </span>
                      </div>
                      <div className="mt-1.5 flex h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800" aria-hidden>
                        <div className="h-full bg-blue-700 dark:bg-blue-500" style={{ width: pct(s.utilized) }} />
                        <div className="h-full bg-amber-300 dark:bg-amber-500/60" style={{ width: pct(s.inPool) }} />
                      </div>
                      <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                        {s.utilized} diutilize · {s.inPool} di pool · {s.notReleased} belum rilis
                      </div>
                    </div>
                  )}
                  {s.manhour > 0 && (
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      Improve Manhour <strong className="text-slate-800 dark:text-slate-100">{s.manhour} jam</strong>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {late.length > 0 && (
            <div>
              <div className="text-xs font-semibold text-red-800 dark:text-red-300">Activity delay</div>
              <ul className="mt-1 divide-y divide-slate-100 text-sm dark:divide-slate-800">
                {late.map((a) => (
                  <li key={a.key} className="flex justify-between gap-3 py-2">
                    <span className="min-w-0 truncate">
                      <strong className="text-slate-800 dark:text-slate-100">{a.activity}</strong>
                      <span className="text-slate-600 dark:text-slate-400">
                        {" "}
                        · {a.dept} · {a.laborGroup}
                      </span>
                    </span>
                    <span className="shrink-0 font-semibold text-red-700 dark:text-red-300">{a.days} hari</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
