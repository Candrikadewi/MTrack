"use client";
// "Cari profil MP" on the Dashboard: find anyone by noreg or name and open
// their profile pop up.
import { useId, useMemo, useState, type KeyboardEvent } from "react";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { peopleIndex, periodLabel, searchPeople } from "@/lib/engine/mpProfile";
import { useStoreList } from "@/lib/useStore";
import { useRole } from "@/lib/RoleContext";
import { rejectionStore, vokasiStore, zparStore } from "@/lib/repo";
import { useOpenMpProfile } from "./MpProfileContext";

export function MpSearch() {
  const role = useRole();
  const snapshots = useStoreList(zparStore);
  const vokasi = useStoreList(vokasiStore);
  const rejections = useStoreList(rejectionStore);
  const openProfile = useOpenMpProfile();
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const listId = useId();
  const inputId = useId();

  const index = useMemo(() => peopleIndex(snapshots, vokasi), [snapshots, vokasi]);
  const hits = useMemo(() => searchPeople(index, query), [index, query]);
  const refusedDepts = useMemo(() => {
    const m = new Map<string, Set<string>>();
    if (role === "guest") return m;
    for (const r of rejections) {
      if (!m.has(r.noreg)) m.set(r.noreg, new Set());
      m.get(r.noreg)!.add(r.dept);
    }
    return m;
  }, [rejections, role]);

  const open = focused && query.trim().length >= 2;

  function choose(noreg: string) {
    openProfile(noreg);
    setFocused(false);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!open) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlight((h) => Math.min(h + 1, hits.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === "Enter" && hits[highlight]) {
      e.preventDefault();
      choose(hits[highlight].noreg);
    } else if (e.key === "Escape") {
      setFocused(false);
    }
  }

  return (
    <div className="relative w-full sm:w-96">
      <label htmlFor={inputId} className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
        Cari profil MP
      </label>
      <div className="relative">
        <Search size={15} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          id={inputId}
          type="search"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && hits[highlight] ? `${listId}-${hits[highlight].noreg}` : undefined}
          autoComplete="off"
          placeholder="Noreg atau nama"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setHighlight(0);
            setFocused(true);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          onKeyDown={onKeyDown}
          className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-800 outline-none transition-colors focus:border-blue-500 focus:ring-1 focus:ring-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
      </div>
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Hasil pencarian MP"
          className="absolute right-0 z-40 mt-1.5 max-h-96 w-full overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10 dark:border-slate-700 dark:bg-slate-900"
        >
          {hits.length === 0 ? (
            <li className="px-3 py-2.5 text-sm text-slate-500 dark:text-slate-400">Tidak ada MP yang cocok.</li>
          ) : (
            hits.map((h, i) => {
              const refused = refusedDepts.get(h.noreg)?.size ?? 0;
              return (
                <li
                  key={h.noreg}
                  id={`${listId}-${h.noreg}`}
                  role="option"
                  aria-selected={i === highlight}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(h.noreg)}
                  onMouseEnter={() => setHighlight(i)}
                  className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm ${
                    i === highlight ? "bg-blue-50 dark:bg-blue-500/10" : ""
                  }`}
                >
                  <span className="min-w-0">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">{h.nama}</span>
                    <span className="text-slate-500 dark:text-slate-400"> · {h.noreg}</span>
                    <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                      {h.active
                        ? [h.place, h.status].filter(Boolean).join(" · ")
                        : `Sudah keluar · terakhir ${h.place || "-"}${h.lastSeen ? ` (${periodLabel(h.lastSeen)})` : ""}`}
                    </span>
                  </span>
                  {refused > 0 && <Badge tone="red">Ditolak {refused} dept</Badge>}
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
