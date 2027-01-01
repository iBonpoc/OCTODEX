/**
 * #5461, К1 second review: В — a line of an older build does not say whose its cost is; the item's cost history is read before a recount, and not read —
 * the line keeps the price and the cost both. Г — a send holds the recount until the estimate is marked sent.
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
const asked: { eq: unknown[]; ids: string[]; from: number }[] = [];
let answer: (ids: string[], from: number) => { data: unknown; error: unknown; status?: number };
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => {} } }));
vi.mock("@/cloud/client", () => {
  const build = () => {
    const x = { eq: [] as unknown[], ids: [] as string[] };
    const b = {
      select: () => b, order: () => b,
      eq: (...a: unknown[]) => (x.eq.push(...a), b),
      in: (_c: string, ids: string[]) => ((x.ids = ids), b),
      range: async (from: number) => (asked.push({ ...x, from }), answer(x.ids, from)),
    };
    return b;
  };
  return { supabase: { from: build } };
});
import { loadCostHistoryOf } from "../src/cloud/repo";
import type { CatalogItem, CostHistoryEntry } from "../src/data/types";
import { costMemory } from "../src/features/recountCosts";
import { heldWhile, isRecountHeld, onRecountFree } from "../src/features/recountHold";
import { deliverThenMark } from "../src/features/sendOrder";

const item = (id: string, costCents: number) => ({ id, costCents, vendorTaxBps: 0 }) as CatalogItem;
const row = (itemId: string, costCents: number): CostHistoryEntry => ({ id: `${itemId}-${costCents}`, itemId, costCents, source: "manual", at: "2026-12-01T00:00:00Z" });

describe("the cost history a recount asks for", () => {
  it("read once a run, asked again only when the item's cost has moved", async () => {
    const calls: string[][] = [];
    const read = async (ids: string[]) => (calls.push(ids), ids.flatMap((id) => (id === "none" ? [] : [row(id, 1234)])));
    const of = costMemory();
    const a = await of([item("a", 1), item("none", 1)], ["a", "none"], read);
    expect([a.rows.map((x) => x.itemId), a.read("a"), a.read("none"), a.read("z")]).toEqual([["a"], true, true, false]);
    await of([item("a", 1), item("none", 1)], ["a", "none"], read);
    expect(calls).toEqual([["a", "none"]]);
    await of([item("a", 2), item("none", 1)], ["a", "none"], read);
    expect(calls).toEqual([["a", "none"], ["a"]]);
    await of([], [], read);
    expect(calls).toHaveLength(2);
  });
  it("no answer, a refusal, no network: not read — and asked again the next time", async () => {
    const of = costMemory(5);
    for (const read of [async () => null, async () => Promise.reject(new Error("x")), () => new Promise<null>(() => {})]) {
      const k = await of([item("a", 1)], ["a"], read);
      expect([k.rows, k.read("a")]).toEqual([[], false]);
    }
    expect((await of([item("a", 1)], ["a"], async () => [])).read("a")).toBe(true);
  });
});

describe("the read of the server", () => {
  beforeEach(() => void (asked.length = 0));
  it("every row of the company's items, by 100 of them, page by page", async () => {
    const ids = Array.from({ length: 150 }, (_, i) => `i${i}`);
    answer = (some, from) => ({ error: null, data: some.includes("i0") && from === 0 ? Array.from({ length: 1000 }, (_, i) => ({ id: `r${i}`, item_id: "i0", unit_cost_cents: i, vendor_tax_bps: 1025, source: "manual", at: "2026-12-01" })) : [{ id: `x${some[0]}${from}`, item_id: some[0], unit_cost_cents: 7, vendor_tax_bps: 0, source: "manual", at: "2026-12-01" }] });
    const rows = await loadCostHistoryOf("c1", ids);
    expect(rows).toHaveLength(1002);
    expect(rows[5]).toMatchObject({ itemId: "i0", costCents: 5, vendorTaxBps: 1025 });
    expect(asked.map((x) => [x.eq, x.ids.length, x.from])).toEqual(expect.arrayContaining([[["company_id", "c1"], 100, 0], [["company_id", "c1"], 50, 0], [["company_id", "c1"], 100, 1000]]));
  });
  it("a server without the table has no history; another failure is not «no history»", async () => {
    answer = () => ({ data: null, error: { message: "no table", code: "42P01" }, status: 404 });
    expect(await loadCostHistoryOf("c1", ["a"])).toEqual([]);
    answer = () => ({ data: null, error: { message: "down" }, status: 503 });
    await expect(loadCostHistoryOf("c1", ["a"])).rejects.toThrow("down");
  });
});

describe("a send holds the recount to its end (Г)", () => {
  it("the SMS is opening, the sheet has gone: held; marked sent — free, and asked again", async () => {
    const steps: string[] = [];
    let open!: (v: boolean) => void;
    const off = onRecountFree(() => steps.push("free"));
    const go = heldWhile(() => deliverThenMark(() => 1, () => new Promise<boolean>((r) => (open = r)), () => void steps.push(`sent, held: ${isRecountHeld()}`)));
    await new Promise((r) => setTimeout(r, 5));
    expect([isRecountHeld(), steps]).toEqual([true, []]);
    open(true);
    await go;
    await new Promise((r) => setTimeout(r, 5));
    expect([isRecountHeld(), steps]).toEqual([false, ["sent, held: true", "free"]]);
    off();
  });
  it("a window that did not open, a failure — not held for ever", async () => {
    await heldWhile(async () => null);
    await expect(heldWhile(async () => Promise.reject(new Error("x")))).rejects.toThrow();
    expect(isRecountHeld()).toBe(false);
  });
  it("the send sheet sends under it", () => {
    const src = readFileSync(new URL("../src/features/estimate/send/SendSheet.tsx", import.meta.url), "utf8");
    expect(src).toMatch(/void heldWhile\(\(\) => send\(how\)\)/);
    expect(src).not.toMatch(/void send\(how\)/);
  });
});
