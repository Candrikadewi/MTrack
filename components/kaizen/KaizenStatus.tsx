// Small shared pieces of Kaizen Monitoring: the activity status pill and
// what an activity delivered (MP utilization or manhour improved).
import { Badge } from "@/components/ui/Badge";
import type { KaizenActivity } from "@/lib/engine/kaizenMonitoring";

export function ActivityStatusBadge({ a }: { a: KaizenActivity }) {
  switch (a.status) {
    case "delay":
      return <Badge tone="red">Delay {a.days} hari</Badge>;
    case "ontrack":
      return <Badge tone="blue">{a.target ? `On track · ${a.days} hari lagi` : "On track"}</Badge>;
    case "done-late":
      return <Badge tone="amber">Selesai terlambat {a.days} hari</Badge>;
    default:
      return <Badge tone="green">Selesai tepat waktu</Badge>;
  }
}

export function ActivityImpact({ a }: { a: KaizenActivity }) {
  if (a.impact === "Manhour") {
    return (
      <div>
        <div className="text-xs text-slate-600 dark:text-slate-400">Improve Manhour</div>
        <div className="text-sm font-bold text-slate-800 tabular-nums dark:text-slate-100">{a.manhour} jam</div>
      </div>
    );
  }
  const released = a.utilized + a.inPool;
  if (released === 0) {
    return (
      <div>
        <div className="text-xs text-slate-600 dark:text-slate-400">
          {a.actual ? "Belum ada MP dirilis" : "Belum rilis (menunggu activity selesai)"}
        </div>
        <div
          aria-hidden
          className="mt-1.5 h-2 w-full rounded-full border-2 border-dashed border-slate-400 dark:border-slate-600"
        />
      </div>
    );
  }
  return (
    <div>
      <div className="text-xs text-slate-600 dark:text-slate-400">
        <strong className="text-slate-800 tabular-nums dark:text-slate-100">{a.utilized}</strong>/{released} diutilize
        {a.inPool > 0 && <> · {a.inPool} masih di pool</>}
      </div>
      <div
        className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-amber-300 dark:bg-amber-500/60"
        role="img"
        aria-label={`${a.utilized} dari ${released} MP diutilize`}
      >
        <div className="h-full bg-blue-700 dark:bg-blue-500" style={{ width: `${(a.utilized / released) * 100}%` }} />
      </div>
    </div>
  );
}
