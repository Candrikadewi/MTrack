"use client";
// PKWT Monitoring chart: per review month, Continue / Terminate / not yet
// reviewed stacked, with the expected terminates among the unreviewed ones
// drawn dashed.
import { Bar, BarChart, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ReviewMonth } from "@/lib/engine/dashboard";

const COLORS = {
  continued: "#059669",
  terminated: "#dc2626",
  forecastFill: "#fecaca",
  forecastStroke: "#dc2626",
  pendingLight: "#cbd5e1",
  pendingDark: "#475569",
};

const NAMES: Record<string, string> = {
  continued: "Continue",
  terminated: "Terminate",
  forecast: "Perkiraan terminate",
  pending: "Belum direview",
};

export function ReviewStackChart({
  data,
  selectedMonth,
  onSelect,
}: {
  data: ReviewMonth[];
  selectedMonth: string;
  onSelect: (month: string) => void;
}) {
  const isDark = typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  const opacity = (m: string) => (m === selectedMonth ? 1 : 0.7);
  const cells = (fill: string, extra: Record<string, unknown> = {}) =>
    data.map((d) => (
      <Cell
        key={d.month}
        fill={fill}
        fillOpacity={opacity(d.month)}
        cursor="pointer"
        onClick={() => onSelect(d.month)}
        {...extra}
      />
    ));

  return (
    <div>
      <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700 dark:text-slate-300">
        <Legend swatch="bg-emerald-600" label="Continue" />
        <Legend swatch="bg-red-600" label="Terminate / ended" />
        <Legend swatch="bg-slate-300 dark:bg-slate-600" label="Belum direview" />
        <Legend swatch="border-2 border-dashed border-red-600 bg-red-100" label="Perkiraan terminate" />
      </ul>
      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 24, right: 8, left: -20, bottom: 0 }} barCategoryGap="15%">
            <XAxis
              dataKey="label"
              axisLine={{ stroke: isDark ? "#383835" : "#c3c2b7" }}
              tickLine={false}
              tick={{ fontSize: 12, fill: isDark ? "#a8a7a1" : "#6b6a64" }}
            />
            <YAxis
              allowDecimals={false}
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 12, fill: isDark ? "#a8a7a1" : "#6b6a64" }}
            />
            <Tooltip
              cursor={{ fill: "rgba(148,163,184,0.15)" }}
              contentStyle={{
                borderRadius: 8,
                border: "1px solid #e1e0d9",
                fontSize: 12,
                background: isDark ? "#1a1a19" : "#fcfcfb",
                color: isDark ? "#ffffff" : "#0b0b0b",
              }}
              formatter={(value, name, item) => {
                // The grey segment is drawn shorter by the forecast part;
                // the tooltip shows the full number still to review.
                const row = item?.payload as ReviewMonth | undefined;
                if (name === "pendingRest" && row) return [`${row.pending} orang`, NAMES.pending];
                if (name === "forecast") return [`${value} orang (dari yang belum direview)`, NAMES.forecast];
                return [`${value} orang`, NAMES[String(name)] ?? String(name)];
              }}
            />
            <Bar dataKey="continued" stackId="r" maxBarSize={44} isAnimationActive={false}>
              {cells(COLORS.continued)}
            </Bar>
            <Bar dataKey="terminated" stackId="r" maxBarSize={44} isAnimationActive={false}>
              {cells(COLORS.terminated)}
            </Bar>
            <Bar dataKey="pendingRest" stackId="r" maxBarSize={44} isAnimationActive={false}>
              {cells(isDark ? COLORS.pendingDark : COLORS.pendingLight)}
            </Bar>
            <Bar dataKey="forecast" stackId="r" maxBarSize={44} radius={[4, 4, 0, 0]} isAnimationActive={false}>
              {cells(COLORS.forecastFill, { stroke: COLORS.forecastStroke, strokeWidth: 1.5, strokeDasharray: "4 3" })}
              <LabelList dataKey="total" position="top" style={{ fontSize: 11, fill: isDark ? "#c3c2b7" : "#57564f" }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {data.map((d) => (
          <button
            key={d.month}
            type="button"
            onClick={() => onSelect(d.month)}
            aria-current={d.isCurrent ? "date" : undefined}
            aria-pressed={d.month === selectedMonth}
            className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition-colors ${
              d.month === selectedMonth
                ? "border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-500/10 dark:text-blue-300"
                : "border-slate-200 text-slate-500 hover:border-slate-300 dark:border-slate-700 dark:text-slate-400"
            }`}
          >
            {d.isCurrent && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />}
            {d.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Legend({ swatch, label }: { swatch: string; label: string }) {
  return (
    <li className="flex items-center gap-1.5">
      <span aria-hidden className={`inline-block h-3 w-3 rounded-sm ${swatch}`} />
      {label}
    </li>
  );
}
