import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import type { DB } from "../src/data/types";
import type { OwnedItem } from "../src/data/outboxOwner";
import { overlayModuleOps } from "../src/data/moduleOverlay";
import { replayGutters } from "../src/modules/gutters/data";

/** #812 (G-13, К1): a stuck change of the drawing does not vanish on a read from the server — my queued changes lie over it. */
const me = { userId: "u1", companyId: "c1" };
const other = { userId: "u2", companyId: "c1" };
const el = (id: string, len: number) => ({ id, measurementId: "m1", kind: "run", geom: { a: [0, 0], b: [len, 0] }, attrs: { story: 1 }, confidence: "drawn" });
const serverRead = (): DB => ({ moduleData: { gutters: { measurements: [{ id: "m1", label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape" }], elements: [el("e1", 120), el("e2", 60)] } } }) as unknown as DB;
const item = (id: string, kind: string, payload: Record<string, unknown>, owner: typeof me | null = me, at = "2026-12-20T00:00:00Z"): OwnedItem =>
  ({ id, op: { k: "module.op", module: "gutters", kind, payload }, at, tries: 3, ...(owner ? { owner } : {}), stuck: true }) as unknown as OwnedItem;
const replayOf = (m: string) => (m === "gutters" ? replayGutters : undefined);
const els = (d: DB) => ((d.moduleData?.gutters as { elements: { id: string; geom: { b: number[] } }[] }).elements);

describe("a read from the server under my queued module changes", () => {
  it("a stuck edit of a gutter stays as the phone has it (the read had the old length)", () => {
    const d = overlayModuleOps(serverRead(), [item("o1", "element.save", { e: el("e1", 240) })], me, replayOf);
    expect(els(d).find((x) => x.id === "e1")!.geom.b[0]).toBe(240);
  });
  it("a new element not yet on the server is there; a removed one is gone — in the queue's order", () => {
    const d = overlayModuleOps(serverRead(), [item("o1", "element.save", { e: el("e3", 30) }), item("o2", "element.remove", { id: "e2" }), item("o3", "element.save", { e: el("e3", 36) })], me, replayOf);
    expect(els(d).map((x) => x.id).sort()).toEqual(["e1", "e3"]);
    expect(els(d).find((x) => x.id === "e3")!.geom.b[0]).toBe(36);
  });
  it("another person's change in the shared outbox is not laid over (only mine)", () => {
    const d = overlayModuleOps(serverRead(), [item("o1", "element.save", { e: el("e1", 240) }, other)], me, replayOf);
    expect(els(d).find((x) => x.id === "e1")!.geom.b[0]).toBe(120);
  });
  it("a module without replay, or none of mine waiting: the read as it is (the same object)", () => {
    const read = serverRead();
    expect(overlayModuleOps(read, [item("o1", "element.save", { e: el("e1", 240) })], me, () => undefined)).toBe(read);
    expect(overlayModuleOps(read, [], me, replayOf)).toBe(read);
  });
  it("a replay that throws skips that change; the read is kept", () => {
    const read = serverRead();
    const d = overlayModuleOps(read, [item("o1", "element.save", { e: el("e1", 240) })], me, () => () => { throw new Error("x"); });
    expect(d).toBe(read);
  });
});

describe("review of #812", () => {
  const ms = (d: DB) => (d.moduleData?.gutters as { measurements: { id: string; updatedAt?: string; underlay?: unknown }[] }).measurements;
  it("an edit keeps the element in its place (the order of the gutters, #4230)", () => {
    const d = overlayModuleOps(serverRead(), [item("o1", "element.save", { e: el("e1", 240) })], me, replayOf);
    expect(els(d).map((x) => x.id)).toEqual(["e1", "e2"]);
  });
  it("the measurement is touched at the change's time — the newest drawing stays the newest (latestFor)", () => {
    const d = overlayModuleOps(serverRead(), [item("o1", "element.save", { e: el("e1", 240) }, me, "2026-12-20T10:00:00Z")], me, replayOf);
    expect(ms(d)[0]!.updatedAt).toBe("2026-12-20T10:00:00Z");
  });
  it("an element whose measurement is gone on the server is not added (no orphan)", () => {
    const read = serverRead();
    (read.moduleData!.gutters as { measurements: unknown[] }).measurements = [];
    const d = overlayModuleOps(read, [item("o1", "element.save", { e: el("e9", 10) })], me, replayOf);
    expect(els(d).some((x) => x.id === "e9")).toBe(false);
  });
  it("laid twice (over the phone's kept copy of a parked module) — the same", () => {
    const q = [item("o1", "element.save", { e: el("e3", 30) }), item("o2", "element.remove", { id: "e2" })];
    const once = overlayModuleOps(serverRead(), q, me, replayOf);
    const twice = overlayModuleOps(once, q, me, replayOf);
    expect(els(twice)).toEqual(els(once));
  });
  it("an op of an older build with no owner is mine; a module not read — skipped", () => {
    expect(els(overlayModuleOps(serverRead(), [item("o1", "element.save", { e: el("e1", 240) }, null)], me, replayOf)).find((x) => x.id === "e1")!.geom.b[0]).toBe(240);
    const read = { moduleData: {} } as unknown as DB;
    expect(overlayModuleOps(read, [item("o1", "element.save", { e: el("e1", 240) })], me, replayOf)).toBe(read);
  });
  it("the underlay: put, taken off; a broken one — as read", () => {
    const u = { photoId: "0b6f1c2e-5d1a-4f6e-9b1a-2c3d4e5f6a7b", corners: [[100, 120], [3900, 80], [3950, 2900], [60, 2950]], paper: "tabloid", landscape: true, scale: { a: [1, 14], b: [11, 14], lengthIn: 480 } };
    const put = overlayModuleOps(serverRead(), [item("o1", "measurement.underlay", { id: "m1", underlay: u })], me, replayOf);
    const had = ms(put)[0]!.underlay;
    expect(had).toBeTruthy();
    const off = overlayModuleOps(put, [item("o2", "measurement.underlay", { id: "m1", underlay: null })], me, replayOf);
    expect(ms(off)[0]!.underlay).toBeUndefined();
    const broken = overlayModuleOps(put, [item("o3", "measurement.underlay", { id: "m1", underlay: { nope: 1 } })], me, replayOf);
    expect(ms(broken)[0]!.underlay).toEqual(had);
  });
});

describe("replayGutters", () => {
  const g = () => (serverRead().moduleData!.gutters as Record<string, unknown>);
  it("a measurement's save keeps the underlay the read has (the save never carries it)", () => {
    const base = { ...g(), measurements: [{ id: "m1", label: null, underlay: { photoId: "f1" } }] };
    const out = replayGutters(base, { kind: "measurement.save", payload: { m: { id: "m1", label: "Front" } } }) as { measurements: Record<string, unknown>[] };
    expect(out.measurements[0]).toMatchObject({ id: "m1", label: "Front", underlay: { photoId: "f1" } });
  });
  it("a measurement removed: its elements go with it", () => {
    const out = replayGutters(g(), { kind: "measurement.remove", payload: { id: "m1" } }) as { measurements: unknown[]; elements: unknown[] };
    expect(out.measurements).toEqual([]);
    expect(out.elements).toEqual([]);
  });
  it("photos and a revision: the data as read", () => {
    const base = g();
    expect(replayGutters(base, { kind: "photo.add", payload: { f: { id: "f9" } } })).toBe(base);
    expect(replayGutters(base, { kind: "revision.add", payload: { r: {} } })).toBe(base);
  });
});
