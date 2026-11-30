"use client";
// Detail Supply → "Akan masuk": potential supply, one row per batch / shop /
// release date, with the slots still waiting for a name.
import { Badge } from "@/components/ui/Badge";
import { EmptyState, TableWrap, Th, Td } from "@/components/ui/Table";
import { MpName } from "@/components/mp-profile/MpName";
import { fmtDate } from "@/lib/engine/compute";
import type { PotentialItem } from "@/lib/engine/supply";

export function PotentialSupplyTable({
  items,
  onFillNames,
}: {
  items: PotentialItem[];
  /** Admin: open the Takt Down / Kaizen form to fill in the names. */
  onFillNames?: (item: PotentialItem) => void;
}) {
  if (items.length === 0) return <EmptyState text="Tidak ada supply yang akan masuk." />;
  return (
    <TableWrap>
      <thead>
        <tr>
          <Th>Sumber</Th>
          <Th>Batch</Th>
          <Th>Dept asal</Th>
          <Th>Status MP</Th>
          <Th>Tanggal rilis</Th>
          <Th>Nama</Th>
          {onFillNames && <Th>Aksi</Th>}
        </tr>
      </thead>
      <tbody>
        {items.map((p) => (
          <tr key={p.key} className="align-top">
            <Td>{p.source}</Td>
            <Td className="font-medium text-slate-800 dark:text-slate-100">{p.batch}</Td>
            <Td>{p.dept || "-"}</Td>
            <Td>{p.status}</Td>
            <Td>{fmtDate(p.releaseDate)}</Td>
            <Td className="min-w-[220px] whitespace-normal">
              {p.entries.length > 0 && (
                <div className="mb-1 flex flex-wrap gap-x-2 gap-y-0.5 text-xs">
                  {p.entries.map((e) => (
                    <MpName key={e.id} noreg={e.noreg}>
                      {e.nama}
                    </MpName>
                  ))}
                </div>
              )}
              <span className="flex flex-wrap gap-1.5">
                {p.named > 0 && <Badge>{p.named} ada nama</Badge>}
                {p.needName > 0 && <Badge tone="red">{p.needName} need name</Badge>}
              </span>
            </Td>
            {onFillNames && (
              <Td>
                {p.needName > 0 && (p.taktId || p.kaizenPlanId) ? (
                  <button
                    type="button"
                    onClick={() => onFillNames(p)}
                    className="min-h-8 rounded-lg px-2 text-xs font-medium text-blue-700 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-blue-300 dark:hover:bg-blue-500/10"
                  >
                    Isi nama
                  </button>
                ) : (
                  <span className="text-slate-400">-</span>
                )}
              </Td>
            )}
          </tr>
        ))}
      </tbody>
    </TableWrap>
  );
}
