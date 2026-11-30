import { describe, expect, it } from "vitest";
import { buildMpProfile, peopleIndex, positionHistory, searchPeople, type ProfileData } from "@/lib/engine/mpProfile";
import { currentCandidateNote, rejectionsByDept } from "@/lib/engine/actions";
import type { CandidateRejection, EmployeeRecord, ZparSnapshot } from "@/lib/types";
import { demand, employee, poolEntry, review, vokasi } from "../helpers/fixtures";

function snap(period: string, employees: EmployeeRecord[], is_active = false): ZparSnapshot {
  return { id: `s-${period}`, period, filename: "", upload_date: `${period}-01T00:00:00Z`, is_active, employees };
}

function rejection(overrides: Partial<CandidateRejection> = {}): CandidateRejection {
  return {
    id: "r1",
    noreg: "026001",
    nama: "Rizky",
    div: "Body",
    dept: "Body Shop 1",
    demand_id: null,
    demand_origin: "PkwtTerminate",
    reason: "Skill tidak sesuai",
    note: "",
    rejected_by: null,
    rejected_by_name: "shop@test",
    rejected_by_role: "shop",
    created_at: "2026-08-14T03:00:00Z",
    ...overrides,
  };
}

const rizky = (o: Partial<EmployeeRecord> = {}) =>
  employee({ noreg: "026001", nama: "Rizky Pratama", status_kontrak: "Kontrak 1.1", dept: "Assy 1", section: "Chassis", ...o });

function data(overrides: Partial<ProfileData> = {}): ProfileData {
  return { snapshots: [], vokasi: [], reviews: [], demands: [], pool: [], rejections: [], ...overrides };
}

describe("positionHistory", () => {
  it("merges unchanged months, starts a new position on a move, and marks the latest as ongoing", () => {
    const snapshots = [
      snap("2026-07", [rizky()]),
      snap("2026-08", [rizky()]),
      snap("2026-09", [rizky({ dept: "Assy 2", section: "Trim" })]),
      snap("2026-10", [rizky({ dept: "Assy 2", section: "Trim", status_kontrak: "Kontrak 1.2" })], true),
    ];
    const positions = positionHistory("026001", snapshots, []);
    expect(positions.map((p) => [p.from, p.to, p.dept, p.status, p.moved])).toEqual([
      ["2026-10", "", "Assy 2", "Kontrak 1.2", false],
      ["2026-09", "2026-09", "Assy 2", "Kontrak 1.1", true],
      ["2026-07", "2026-08", "Assy 1", "Kontrak 1.1", false],
    ]);
  });

  it("does not bridge a month the person is missing from, and adds Vokasi placements", () => {
    const snapshots = [snap("2026-05", [rizky()]), snap("2026-06", []), snap("2026-07", [rizky()], true)];
    const positions = positionHistory("026001", snapshots, [
      vokasi({ noreg: "026001", tgl_masuk: "2025-10-01", tgl_ended: "2026-04-30", dept: "Assy 1" }),
    ]);
    expect(positions.map((p) => [p.source, p.from, p.to])).toEqual([
      ["ZPAR", "2026-07", ""],
      ["ZPAR", "2026-05", "2026-05"],
      ["Vokasi", "2025-10", "2026-04"],
    ]);
  });
});

describe("buildMpProfile", () => {
  it("collects refusals and activity, newest first, with ongoing proposals on top", () => {
    const profile = buildMpProfile(
      "026001",
      data({
        snapshots: [snap("2026-10", [rizky()], true)],
        reviews: [review({ noreg: "026001", tgl_review: "2026-04-15", review_result: "Continue" })],
        pool: [poolEntry({ noreg: "026001", entered_pool_date: "2026-07-31", source_label: "Project X" })],
        demands: [demand({ id: "d1", dept: "Assy 2", replacement_noreg: "026001", replacement_nama: "Rizky Pratama" })],
        rejections: [rejection(), rejection({ id: "other", noreg: "999" })],
      })
    )!;
    expect(profile.nama).toBe("Rizky Pratama");
    expect(profile.current?.dept).toBe("Assy 1");
    expect(profile.rejections.map((r) => r.id)).toEqual(["r1"]);
    expect(profile.events.map((e) => e.title)).toEqual([
      "Diusulkan ke Assy 2",
      "Ditolak Body Shop 1",
      "Masuk Supply Pool",
      "Review Kontrak 1.1: Continue",
    ]);
  });

  it("is null for a noreg CAMP has never seen", () => {
    expect(buildMpProfile("nobody", data())).toBeNull();
  });

  it("keeps the last known place for someone no longer in the active snapshot", () => {
    const profile = buildMpProfile(
      "026001",
      data({ snapshots: [snap("2026-08", [rizky()]), snap("2026-10", [], true)] })
    )!;
    expect(profile.current).toBeNull();
    expect(profile.latest?.period).toBe("2026-08");
  });
});

describe("searchPeople", () => {
  const index = peopleIndex(
    [
      snap("2026-08", [employee({ noreg: "187432", nama: "M. Rizky Hidayat" })]),
      snap("2026-10", [rizky(), employee({ noreg: "305577", nama: "Rizki Amalia" })], true),
    ],
    [vokasi({ noreg: "TM900", nama: "Rizky Vokasi", status_saat_ini: "Active" })]
  );

  it("finds by noreg or name word, active people first", () => {
    expect(searchPeople(index, "rizk").map((h) => h.noreg)).toEqual(["305577", "026001", "TM900", "187432"]);
    expect(searchPeople(index, "0260").map((h) => h.noreg)).toEqual(["026001"]);
    expect(searchPeople(index, "r")).toEqual([]);
  });

  it("marks people who left with the month they were last seen", () => {
    const left = searchPeople(index, "hidayat")[0];
    expect(left).toMatchObject({ active: false, lastSeen: "2026-08" });
  });
});

describe("refusals on a demand", () => {
  it("are per department", () => {
    const all = [rejection(), rejection({ id: "r2", dept: "Body Shop 2" })];
    expect(rejectionsByDept("026001", "Body Shop 1", all).map((r) => r.id)).toEqual(["r1"]);
    expect(rejectionsByDept("026001", "Assy 1", all)).toEqual([]);
  });

  it("only shows the re-proposal note while it belongs to the current candidate", () => {
    const d = demand({ replacement_noreg: "026001", candidate_note: "Sudah training", candidate_note_noreg: "026001" });
    expect(currentCandidateNote(d)).toBe("Sudah training");
    expect(currentCandidateNote({ ...d, replacement_noreg: "777" })).toBe("");
  });
});
