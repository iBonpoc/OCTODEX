/**
 * #1521 (photo PR-0, G-photo-path §7.10, ТМ4): files.taken_at is the moment the photo was taken on the phone, carried by the
 * op, never the moment the queue sent it — a visit's photo, a client's file, an expense's receipt and a Gutters measurement's
 * photo. An op from an older build (no `at`) still goes, with the send time (rule 16 for phones whose queue is already there).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const rows: { table: string; row: Record<string, unknown> }[] = [];
const thenable = (v: unknown) => ({ then: (r: (x: unknown) => unknown, j?: (e: unknown) => unknown) => Promise.resolve(v).then(r, j) });
vi.mock("@/cloud/client", () => ({
  supabase: {
    from: (table: string) => ({
      upsert: (row: Record<string, unknown>) => (rows.push({ table, row }), thenable({ error: null, status: 201 })),
      update: () => ({ eq: () => thenable({ error: null, status: 200 }) }),
    }),
  },
}));
const { applyOp, takenAt } = await import("../src/cloud/ops");
const { guttersOps, K } = await import("../src/modules/gutters/data");

const TAKEN = "2026-11-20T09:00:00.000Z"; // taken offline at 9:00 …
const SENT = new Date("2026-11-20T17:00:00.000Z"); // … sent at 17:00
const takenOf = (id: string) => rows.find((r) => r.table === "files" && r.row.id === id)?.row.taken_at;
const run = async <T,>(p: PromiseLike<T>) => {
  const r = (await p) as { error?: unknown };
  if (r?.error) throw r.error;
  return r;
};

beforeEach(() => {
  rows.length = 0;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(SENT);
});

describe("taken_at = the moment the photo was taken (#1521)", () => {
  it("a visit's photo", async () => {
    await applyOp({ k: "photo.add", id: "p1", visitId: "v1", stage: "before", at: TAKEN }, "c1", "u1");
    expect(takenOf("p1")).toBe(TAKEN);
  });
  it("a client's file", async () => {
    await applyOp({ k: "file.add", id: "f1", customerId: "cu1", at: TAKEN }, "c1", "u1");
    expect(takenOf("f1")).toBe(TAKEN);
  });
  it("an expense's receipt", async () => {
    await applyOp({ k: "expense.add", id: "x1", jobId: null, vendor: "Depot", category: "materials", amountCents: 1200, receiptFileId: "r1", at: TAKEN }, "c1", "u1");
    expect(takenOf("r1")).toBe(TAKEN);
  });
  it("a Gutters measurement's photo", async () => {
    await guttersOps({ kind: K.pAdd, payload: { f: { id: "g1", measurementId: "m1", elementId: null, uri: null, at: TAKEN } } }, { companyId: "c1", userId: "u1", run } as never);
    expect(takenOf("g1")).toBe(TAKEN);
  });
});

describe("an op from an older build (no `at`) or a broken one — the send time, as before", () => {
  it("core and Gutters", async () => {
    await applyOp({ k: "photo.add", id: "p2", visitId: "v1", stage: "after" }, "c1", "u1");
    await guttersOps({ kind: K.pAdd, payload: { f: { id: "g2", measurementId: "m1" } } }, { companyId: "c1", userId: "u1", run } as never);
    expect(takenOf("p2")).toBe(SENT.toISOString());
    expect(takenOf("g2")).toBe(SENT.toISOString());
  });
  it("takenAt: a date string kept; nothing, garbage, a number → now", () => {
    expect(takenAt(TAKEN)).toBe(TAKEN);
    for (const x of [undefined, null, "", "not a date", 42]) expect(takenAt(x)).toBe(SENT.toISOString());
  });
});

describe("#4185: the stage goes to files as it is", () => {
  it("С5: photo.add with stage «during» writes files.stage 'during' (the server's check has allowed it since 20261104010000_app_fields.sql)", async () => {
    await applyOp({ k: "photo.add", id: "pd", visitId: "v1", stage: "during", at: TAKEN }, "c1", "u1");
    expect(rows.find((r) => r.table === "files" && r.row.id === "pd")?.row.stage).toBe("during");
  });
  it("an op from an older build («before» / «after») — unchanged", async () => {
    await applyOp({ k: "photo.add", id: "pb", visitId: "v1", stage: "before" }, "c1", "u1");
    await applyOp({ k: "photo.add", id: "pa", visitId: "v1", stage: "after" }, "c1", "u1");
    expect(["pb", "pa"].map((id) => rows.find((r) => r.table === "files" && r.row.id === id)?.row.stage)).toEqual(["before", "after"]);
  });
});
