// The two progress lines shared by Project and Takt Time cards: MP needed
// (received / candidate / open) and MP released (utilized / in pool / not
// released yet).
import { fmtDate } from "@/lib/engine/compute";
import { taktProgress, type NeedProgress, type ReleaseProgress } from "@/lib/engine/progress";
import type { Demand, TaktCase, UtilPoolEntry } from "@/lib/types";

function pct(n: number, total: number): string {
  return `${total ? (n / total) * 100 : 0}%`;
}

export function NeedProgressRow({ need, label = "Kebutuhan MP" }: { need: NeedProgress; label?: string }) {
  if (need.total === 0) return null;
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs">
        <span className="font-semibold text-slate-700 dark:text-slate-200">{label}</span>
        <span className="text-slate-600 dark:text-slate-300">
          <strong className="text-slate-800 tabular-nums dark:text-slate-100">{need.received}</strong>/{need.total} diterima shop
          {need.candidate > 0 && <> · {need.candidate} ada kandidat</>}
          {need.open > 0 && <span className="font-semibold text-amber-700 dark:text-amber-300"> · {need.open} belum</span>}
        </span>
      </div>
      <div
        className="mt-1.5 flex h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
        role="img"
        aria-label={`${need.received} diterima shop, ${need.candidate} ada kandidat, ${need.open} belum, dari ${need.total}`}
      >
        <div className="h-full bg-emerald-600" style={{ width: pct(need.received, need.total) }} />
        <div className="h-full bg-blue-300 dark:bg-blue-500/60" style={{ width: pct(need.candidate, need.total) }} />
      </div>
    </div>
  );
}

export function ReleaseProgressRow({ release, label = "Release ke Supply Pool" }: { release: ReleaseProgress; label?: string }) {
  const released = release.utilized + release.open;
  const notYet = release.upcoming + release.needName;
  if (released + notYet === 0) return null;
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs">
        <span className="font-semibold text-slate-700 dark:text-slate-200">{label}</span>
        <span className="text-slate-600 dark:text-slate-300">
          {released > 0 && (
            <>
              <strong className="text-slate-800 tabular-nums dark:text-slate-100">{release.utilized}</strong>/{released} diutilize
            </>
          )}
          {release.upcoming > 0 && (
            <>
              {released > 0 && " · "}
              {release.upcoming} rilis {fmtDate(release.nextRelease)}
            </>
          )}
          {release.needName > 0 && (
            <span className="font-semibold text-amber-700 dark:text-amber-300"> · {release.needName} need name</span>
          )}
        </span>
      </div>
      {released > 0 ? (
        <div
          className="mt-1.5 flex h-2 w-full overflow-hidden rounded-full bg-amber-300 dark:bg-amber-500/60"
          role="img"
          aria-label={`${release.utilized} dari ${released} MP yang dirilis sudah diutilize`}
        >
          <div className="h-full bg-blue-700 dark:bg-blue-500" style={{ width: pct(release.utilized, released) }} />
        </div>
      ) : (
        <div
          aria-hidden
          className="mt-1.5 h-2 w-full rounded-full border-2 border-dashed border-slate-400 dark:border-slate-600"
        />
      )}
    </div>
  );
}

/** Takt Up: MP needed and how far it's filled. Takt Down: MP released,
 * named so far, and how many are utilized. */
export function TaktProgressRows({ takt, demands, utilPool }: { takt: TaktCase; demands: Demand[]; utilPool: UtilPoolEntry[] }) {
  const p = taktProgress(takt, demands, utilPool);
  if (p.need) return <NeedProgressRow need={p.need} />;
  if (!p.release) return null;
  return (
    <div className="space-y-2">
      {p.planned > 0 && (
        <div className="flex flex-wrap justify-between gap-x-3 text-xs">
          <span className="font-semibold text-slate-700 dark:text-slate-200">MP dilepas</span>
          <span className="text-slate-600 dark:text-slate-300">
            {p.planned} rencana · {p.named} ada nama
            {p.release.needName > 0 && (
              <span className="font-semibold text-amber-700 dark:text-amber-300"> · {p.release.needName} need name</span>
            )}
          </span>
        </div>
      )}
      <ReleaseProgressRow release={{ ...p.release, needName: 0 }} label="Utilisasi" />
    </div>
  );
}
