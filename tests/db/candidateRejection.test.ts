import { beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { actAs, asOwner, createTestDatabase } from "./testDatabase";

let db: PGlite;
let demandId: string;
let poolId: string;

beforeEach(async () => {
  db = await createTestDatabase();
  demandId = crypto.randomUUID();
  poolId = crypto.randomUUID();
  await db.query(
    `insert into util_pool (id, noreg, nama, type, source, source_label, prev_div, prev_dept, entered_pool_date, status)
     values ($1, '026001', 'Rizky', 'PKWT', 'ProjectFinish', 'Project X', 'Assy', 'Assy 1', '2026-07-31', 'Assigned')`,
    [poolId]
  );
  await db.query(
    `insert into demands (id, category, origin_type, div, dept, replacement_status, replacement_noreg, replacement_nama,
       replacement_dept, fulfillment_confirmed_date)
     values ($1, 'PKWT', 'PkwtTerminate', 'Body', 'Body Shop 1', 'MP Excess', '026001', 'Rizky', 'Assy 1', '2026-08-10')`,
    [demandId]
  );
}, 60000);

const reject = (reason = "Skill tidak sesuai", note = "Belum bisa welding") =>
  db.query("select reject_demand_candidate($1, $2, $3)", [demandId, reason, note]);

describe("reject_demand_candidate", () => {
  it("records the refusal and frees the demand and the Supply Pool entry", async () => {
    await actAs(db, "shop");
    await reject();
    await asOwner(db);

    const rej = await db.query<Record<string, string>>(
      "select noreg, nama, dept, reason, note, rejected_by_role, demand_origin from candidate_rejections"
    );
    expect(rej.rows).toEqual([
      {
        noreg: "026001",
        nama: "Rizky",
        dept: "Body Shop 1",
        reason: "Skill tidak sesuai",
        note: "Belum bisa welding",
        rejected_by_role: "shop",
        demand_origin: "PkwtTerminate",
      },
    ]);
    const d = await db.query<Record<string, unknown>>(
      "select replacement_noreg, fulfillment_confirmed_date, status, replacement_status from demands"
    );
    expect(d.rows[0]).toEqual({
      replacement_noreg: "",
      fulfillment_confirmed_date: null,
      status: "Open",
      replacement_status: "MP Excess",
    });
    expect((await db.query("select status from util_pool")).rows).toEqual([{ status: "Open" }]);
  }, 60000);

  it("is allowed for PAD (admin) but not HR or guest", async () => {
    await actAs(db, "hr");
    await expect(reject()).rejects.toThrow(/Not permitted/);
    await actAs(db, "guest");
    await expect(reject()).rejects.toThrow(/Not permitted/);
    await actAs(db, "admin");
    await reject();
  }, 60000);

  it("refuses once the shop has confirmed receipt, or without a reason", async () => {
    await actAs(db, "admin");
    await expect(reject("  ")).rejects.toThrow(/Alasan/);
    await asOwner(db);
    await db.query("update demands set shop_confirmed_date = '2026-08-20'");
    await actAs(db, "admin");
    await expect(reject()).rejects.toThrow(/diterima shop/);
  }, 60000);

  it("is hidden from guests", async () => {
    await actAs(db, "shop");
    await reject();
    await actAs(db, "guest");
    expect((await db.query("select id from candidate_rejections")).rows).toEqual([]);
    await actAs(db, "hr");
    expect((await db.query("select id from candidate_rejections")).rows).toHaveLength(1);
  }, 60000);
});

describe("set_candidate_note", () => {
  it("keeps the note with the candidate it was written for", async () => {
    await actAs(db, "shop");
    await db.query("select set_candidate_note($1, '026001', 'Sudah ikut training welding')", [demandId]);
    await asOwner(db);
    expect((await db.query("select candidate_note, candidate_note_noreg from demands")).rows).toEqual([
      { candidate_note: "Sudah ikut training welding", candidate_note_noreg: "026001" },
    ]);
  }, 60000);
});
