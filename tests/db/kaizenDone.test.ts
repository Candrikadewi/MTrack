import { beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { actAs, asOwner, createTestDatabase } from "./testDatabase";

let db: PGlite;
const planId = crypto.randomUUID();
const poolId = crypto.randomUUID();

beforeEach(async () => {
  db = await createTestDatabase();
  await db.query(
    `insert into util_pool (id, noreg, nama, type, source, source_label, prev_div, prev_dept, entered_pool_date, status)
     values ($1, '026011', 'Sari', 'PKWT', 'Kaizen', 'Kaizen 2026 Labor B/C - Body (Welding)', 'Body', 'Body 1', '2026-11-15', 'Open')`,
    [poolId]
  );
  await db.query(
    `insert into kaizen_plans (id, labor_group, plan_rows, released_persons, released_pool_ids) values ($1, 'B/C', $2, $3, $4)`,
    [
      planId,
      JSON.stringify([
        {
          id: "r1",
          division: "Body",
          dept: "Body 1",
          status_mp: "PKWT",
          qty: 2,
          activity: "Welding",
          release_date: "2026-11-15",
        },
        { id: "r2", division: "Press", dept: "Press", status_mp: "PKWT", qty: 0, activity: "QCD", release_date: "2026-12-20" },
      ]),
      JSON.stringify([{ noreg: "026011", nama: "Sari", type: "PKWT", div: "Body", dept: "Body 1", plan_row_id: "r1" }]),
      JSON.stringify([poolId]),
    ]
  );
}, 60000);

const markDone = (date: string | null) => db.query("select set_kaizen_row_done($1, 'r1', $2)", [planId, date]);

describe("set_kaizen_row_done", () => {
  it("lets Shop mark an activity done and releases its MP on that date", async () => {
    await actAs(db, "shop");
    await markDone("2026-12-01");
    await asOwner(db);
    const rows = (await db.query<{ plan_rows: { id: string; actual_date?: string }[] }>("select plan_rows from kaizen_plans"))
      .rows[0].plan_rows;
    expect(rows.map((r) => [r.id, r.actual_date])).toEqual([
      ["r1", "2026-12-01"],
      ["r2", undefined],
    ]);
    const entry = (await db.query<{ d: string }>("select to_char(entered_pool_date, 'YYYY-MM-DD') as d from util_pool")).rows[0];
    expect(entry.d).toBe("2026-12-01");
  }, 60000);

  it("clearing puts the release back on the target date", async () => {
    await actAs(db, "admin");
    await markDone("2026-12-01");
    await markDone(null);
    await asOwner(db);
    const entry = (await db.query<{ d: string }>("select to_char(entered_pool_date, 'YYYY-MM-DD') as d from util_pool")).rows[0];
    expect(entry.d).toBe("2026-11-15");
  }, 60000);

  it("is not for HR or guests", async () => {
    await actAs(db, "hr");
    await expect(markDone("2026-12-01")).rejects.toThrow(/Not permitted/);
    await actAs(db, "guest");
    await expect(markDone("2026-12-01")).rejects.toThrow(/Not permitted/);
  }, 60000);
});
