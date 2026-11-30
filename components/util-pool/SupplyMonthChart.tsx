"use client";
// "Supply per Bulan": one bar per month by release date. Months gone by:
// utilized vs not yet utilized; what is still to come: a dashed bar.
import { useState } from "react";
import { format, parseISO } from "date-fns";
import { Badge } from "@/components/ui/Badge";
import { fmtDate } from "@/lib/engine/compute";
import { jenisOf } from "@/lib/engine/batches";
import { isReleased, type PotentialItem, type SupplyMonth } from "@/lib/engine/supply";
import { periodLabel } from "@/lib/engine/mpProfile";
import type { UtilPoolEntry } from "@/lib/types";

export function SupplyMonthChart({
  months,
  pool,
  potential,
}: {
  months: SupplyMonth[];
  pool: UtilPoolEntry[];
  potential: PotentialItem[];
}) {
  const [selected, setSelected] = useState<string>(() => months.find((m) => m.isCurrent)?.month ?? "");
  const max = Math.max(1, ...months.map((m) => m.utilized + m.open + m.potential));
  const current = months.find((m) => m.isCurrent)?.month ?? "";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-4 text-xs text-slate-700 dark:text-slate-300">
        <Legend className="bg-blue-700 dark:bg-blue-500" label="Sudah diutilize" />
        <Legend className="bg-amber-500" label="Belum diutilize" />
        <Legend className="border-2 border-dashed border-slate-500 bg-transparent" label="Potential (belum rilis / need name)" />
      </div>

      <div className="overflow-x-auto">
        <div
          className="grid min-w-[640px] grid-flow-col auto-cols-fr items-end gap-3 border-b border-slate-200 dark:border-slate-700"
          style={{ height: 220 }}
        >
          {months.map((m) => {
            const total = m.utilized + m.open + m.potential;
            const h = (n: number) => `${(n / max) * 170}px`;
            const isSel = selected === m.month;
            return (
              <button
                key={m.month}
                type="button"
                onClick={() => setSelected(m.month)}
                aria-pressed={isSel}
                aria-label={`${periodLabel(m.month)}: ${m.utilized} sudah diutilize, ${m.open} belum diutilize, ${m.potential} potential`}
                className={`flex h-full flex-col items-center justify-end gap-1 rounded-t-lg pt-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 ${
                  isSel ? "bg-blue-50 dark:bg-blue-500/10" : "hover:bg-slate-50 dark:hover:bg-slate-800/50"
                }`}
              >
                <span className="text-xs font-bold text-slate-800 tabular-nums dark:text-slate-100">{total}</span>
                <span className="flex w-3/5 flex-col">
                  {m.potential > 0 && (
                    <span
                      className="rounded-t-md border-2 border-b-0 border-dashed border-slate-500 bg-slate-50 dark:bg-slate-800"
                      style={{ height: h(m.potential) }}
                    />
                  )}
                  {m.open > 0 && (
                    <span className={`bg-amber-500 ${m.potential ? "" : "rounded-t-md"}`} style={{ height: h(m.open) }} />
                  )}
                  {m.utilized > 0 && (
                    <span
                      className={`bg-blue-700 dark:bg-blue-500 ${m.potential || m.open ? "" : "rounded-t-md"}`}
                      style={{ height: h(m.utilized) }}
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>
        <div className="grid min-w-[640px] grid-flow-col auto-cols-fr gap-3 pt-2 text-center text-xs">
          {months.map((m) => (
            <span
              key={m.month}
              className={m.isCurrent ? "font-bold text-blue-700 dark:text-blue-300" : "text-slate-600 dark:text-slate-400"}
            >
              {format(parseISO(`${m.month}-01`), "MMM yy")}
            </span>
          ))}
        </div>
      </div>

      {selected && <MonthDetail month={selected} current={current} pool={pool} potential={potential} />}
    </div>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className={`inline-block h-3 w-3 rounded-sm ${className}`} />
      {label}
    </span>
  );
}

interface Row {
  key: string;
  source: string;
  batch: string;
  dept: string;
  date: string;
  utilized: number;
  open: number;
  named: number;
  needName: number;
}

function MonthDetail({
  month,
  current,
  pool,
  potential,
}: {
  month: string;
  current: string;
  pool: UtilPoolEntry[];
  potential: PotentialItem[];
}) {
  const rows = new Map<string, Row>();
  for (const e of pool) {
    if (e.status === "Released" || !isReleased(e) || (e.entered_pool_date || "").slice(0, 7) !== month) continue;
    const key = `${jenisOf(e)}|${e.source_label}|${e.prev_dept}`;
    const r = rows.get(key) ?? {
      key,
      source: jenisOf(e),
      batch: e.source_label,
      dept: e.prev_dept,
      date: e.entered_pool_date,
      utilized: 0,
      open: 0,
      named: 0,
      needName: 0,
    };
    if (e.status === "Assigned") r.utilized++;
    else r.open++;
    rows.set(key, r);
  }
  for (const p of potential) {
    const m = p.releaseDate && p.releaseDate.slice(0, 7) > current ? p.releaseDate.slice(0, 7) : current;
    if (m !== month) continue;
    rows.set(`p|${p.key}`, {
      key: `p|${p.key}`,
      source: p.source,
      batch: p.batch,
      dept: p.dept,
      date: p.releaseDate,
      utilized: 0,
      open: 0,
      named: p.named,
      needName: p.needName,
    });
  }
  const list = [...rows.values()].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
      <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{periodLabel(month)}</h3>
      {list.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Tidak ada supply di bulan ini.</p>
      ) : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="bg-slate-50 text-left text-xs text-slate-600 dark:bg-slate-800/50 dark:text-slate-400">
                <th className="px-3 py-2 font-semibold">Sumber</th>
                <th className="px-3 py-2 font-semibold">Batch</th>
                <th className="px-3 py-2 font-semibold">Dept asal</th>
                <th className="px-3 py-2 font-semibold">Tanggal rilis</th>
                <th className="px-3 py-2 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.key} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-3 py-2">{r.source}</td>
                  <td className="px-3 py-2 font-medium text-slate-800 dark:text-slate-100">{r.batch}</td>
                  <td className="px-3 py-2">{r.dept || "-"}</td>
                  <td className="px-3 py-2">{fmtDate(r.date)}</td>
                  <td className="px-3 py-2">
                    <span className="flex flex-wrap gap-1.5">
                      {r.utilized > 0 && <Badge tone="blue">{r.utilized} diutilize</Badge>}
                      {r.open > 0 && <Badge tone="amber">{r.open} belum diutilize</Badge>}
                      {r.named > 0 && <Badge>{r.named} akan masuk</Badge>}
                      {r.needName > 0 && <Badge tone="red">{r.needName} need name</Badge>}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
