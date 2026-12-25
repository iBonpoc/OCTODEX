/**
 * unit:opsDraftChange — #5318 PR 90-3 (spec 90 §3.9): a draft the app itself brought to the job's need, two phones and one server. Only the lines it
 * changed go, never over what another phone wrote; the order is another now — nothing goes, the phone reads and counts again. The server here
 * counts the versions of the order and of each line as its triggers do; `between` runs before the N-th request (another phone in the gap).
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const db = { orders: [] as Row[], lines: [] as Row[], costs: [] as Row[], log: [] as string[] };
let caller = "u-a";
/** whose request it is when two go at once, and how long each waits for its turn */
const who = new AsyncLocalStorage<string>();
let wait: (() => Promise<void>) | null = null;
let n = 0;
let between: { at: number; run: () => void } | null = null;
let cutAt = 0;
/** another phone's whole op in the gap before the N-th request */
let gap: { at: number; run: () => Promise<unknown> } | null = null;
const from = (table: string) => {
  let kind = "select";
  let body: Row | Row[] = {};
  let ignore = false;
  const eq: [string, unknown][] = [];
  let ids: unknown[] | null = null;
  const all = () => (table === "purchase_orders" ? db.orders : table === "purchase_order_lines" ? db.lines : db.costs);
  const match = (r: Row) => eq.every(([k, v]) => (r[k] ?? null) === v) && (!ids || ids.includes(r.id));
  const exec = async () => {
    await wait?.();
    n += 1;
    if (gap?.at === n) {
      const [g, was] = [gap, caller];
      gap = null;
      await g.run();
      caller = was;
    }
    if (between?.at === n) between.run();
    if (n === cutAt) return { data: null, error: { message: "Failed to fetch" }, status: 0 };
    const bump = (r: Row, x: Row) => Object.assign(r, x, { row_version: Number(r.row_version) + 1, updated_by: who.getStore() ?? caller });
    if (kind === "select") return { data: all().filter(match).map((r) => ({ ...r })), error: null, status: 200 };
    db.log.push(`${kind} ${table}`);
    if (kind === "update") {
      const hit = all().filter(match);
      hit.forEach((r) => bump(r, body as Row));
      return { data: hit.map((r) => ({ ...r })), error: null, status: 200 };
    }
    for (const r of [body].flat()) {
      const cur = all().find((x) => (table === "purchase_order_line_costs" ? x.line_id === r.line_id : x.id === r.id));
      if (!cur) all().push({ deleted_at: null, received_qty: 0, ...r, ...(table === "purchase_orders" ? { status: "draft", created_at: `t${db.orders.length}` } : {}), row_version: 1, updated_by: caller });
      else if (!ignore) bump(cur, r);
    }
    return { data: null, error: null, status: 201 };
  };
  const c: Record<string, unknown> = {
    then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve().then(exec).then(ok, bad),
    eq: (k: string, v: unknown) => (eq.push([k, v]), c),
    is: (k: string, v: unknown) => (eq.push([k, v]), c),
    in: (_k: string, v: unknown[]) => ((ids = v), c),
    maybeSingle: () => Promise.resolve().then(exec).then((r) => ({ ...r, data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data })),
  };
  for (const k of ["select", "order", "limit", "range"]) c[k] = () => c;
  c.update = (b: Row) => ((kind = "update"), (body = b), c);
  c.upsert = (b: Row | Row[], o?: { ignoreDuplicates?: boolean }) => ((kind = "upsert"), (body = b), (ignore = !!o?.ignoreDuplicates), c);
  return c;
};
vi.mock("../src/cloud/client", () => ({ supabase: { from: (t: string) => from(t) } }));
import { applyOp, type Op } from "../src/cloud/ops";
import { makeSeed } from "../src/data/seed";
import type { CatalogItem, DB, Estimate, Job, JobMaterial, PurchaseOrder } from "../src/data/types";
import { draftChangeOf, planJobOrders } from "../src/features/jobOrderPlan";
import { posFromRows } from "../src/features/purchaseOrderRows";

const mat = (id: string): CatalogItem => ({ id, kind: "material", name: id, unit: "ea", priceCents: 0, costCents: 10, supplierId: "s1", packSize: "1" });
let id = 0;
const company = (needs: [string, string][], own: [string, string][] = []): DB => {
  const seed = makeSeed();
  const est = { ...seed.estimates[0]!, id: "eM", status: "approved", approval: { optionId: "o", addonIds: [] }, doc: { settings: {}, options: [{ id: "o", name: "O", lines: needs.map(([i, quantity]) => ({ id: i, name: i, group: "material", quantity, unit: "ea", unitPriceCents: 0, catalogItemId: i })) }] } } as unknown as Estimate;
  return { ...seed, catalog: [mat("hanger"), mat("box"), mat("paint")], estimates: [est], jobs: [{ ...(seed.jobs[0] as Job), id: "jM", estimateId: "eM" }], purchaseOrders: [], jobMaterials: own.map(([i, ownQty]): JobMaterial => ({ id: `jM|${i}`, jobId: "jM", catalogItemId: i, ownQty, skipped: false, needSeen: "10" })) };
};
/** what a phone has after a read */
const read = (d: DB): DB => ({ ...d, purchaseOrders: posFromRows(db.orders.filter((o) => !o.deleted_at), db.lines.filter((l) => !l.deleted_at), db.costs).map((o) => structuredClone(o)) });
/** the ops the store puts in the queue for a plan (putOrder) */
const opsOf = (d: DB): Op[] => {
  const p = planJobOrders(d, "jM", [], { withCosts: true, newId: () => `n${++id}` });
  return [
    ...p.make.map((g): Op => ({ k: "po.save", removedLineIds: [], order: { id: `po${++id}`, jobId: "jM", status: "draft", revision: 0, fulfillment: "delivery", printPrices: false, createdAt: "t", rowVersion: 2, ...(g.supplierId ? { supplierId: g.supplierId } : {}), lines: g.lines.map((l, i) => ({ ...l, id: `n${++id}`, position: i })) } })),
    ...p.change.map((c): Op => {
      const prev = d.purchaseOrders!.find((x) => x.id === c.order.id)!;
      const order: PurchaseOrder = { ...c.order, rowVersion: prev.rowVersion! + 1 };
      return { k: "po.save", order, removedLineIds: c.removed, auto: draftChangeOf("jM", prev, order, c.after) };
    }),
  ];
};
const send = async (ops: Op[], who = "u-a") => {
  caller = who;
  const out = [];
  for (const op of ops) out.push(await applyOp(op, "c", who, []));
  return out;
};
const byHand = (name: string, qty: number, who = "u-b") => {
  const l = db.lines.find((x) => x.name === name && !x.deleted_at)!;
  Object.assign(l, { qty, row_version: Number(l.row_version) + 1 });
  const o = db.orders.find((x) => x.id === l.po_id)!;
  Object.assign(o, { row_version: Number(o.row_version) + 1, updated_by: who });
};
/** «Отправить» on a phone holding `d` (store.sendPurchaseOrder → putOrder) */
const sendOp = (d: DB, more: Partial<PurchaseOrder> = {}): Op => {
  const o = d.purchaseOrders![0]!;
  return { k: "po.save", removedLineIds: [], send: true, order: { ...o, status: "sent", revision: 1, sentAt: "2026-12-25T18:00:00.000Z", rowVersion: o.rowVersion! + 1, ...more } };
};
const pdf = (op: Op) => (op.k === "po.save" ? op.order.lines.map((l) => [l.name, Number(l.qty)]).sort() : []);
const there = () => db.lines.filter((l) => !l.deleted_at).map((l) => [l.name, Number(l.qty)]).sort();

const TWO: [string, string][] = [["box", "20"], ["hanger", "10"]];
beforeEach(() => {
  Object.assign(db, { orders: [], lines: [], costs: [], log: [] });
  [n, cutAt, between, caller] = [0, 0, null, "u-a"];
});
const made = async () => { await send(opsOf(company(TWO))); db.log = []; n = 0; };

describe("unit:opsDraftChange", () => {
  it("only the changed line goes, with its price; the order moves one step", async () => {
    await made();
    const before = db.lines.find((l) => l.name === "hanger")!.row_version;
    expect(await send(opsOf(read(company(TWO, [["box", "5"]]))))).toEqual([undefined]);
    expect(there()).toEqual([["box", 15], ["hanger", 10]]);
    expect(db.lines.find((l) => l.name === "hanger")!.row_version).toBe(before);
    expect(db.orders[0]!.row_version).toBe(3);
    expect(db.log).toEqual(["update purchase_orders", "update purchase_order_lines", "upsert purchase_order_line_costs"]);
  });
  it("two phones: 15 set by hand on B stays; A, with an old copy, writes nothing, reads and counts again — its own change is there too", async () => {
    await made();
    const a = read(company(TWO, [["box", "5"]]));
    byHand("hanger", 15);
    expect(await send(opsOf(a))).toEqual([{ recount: { jobId: "jM" } }]);
    expect(there()).toEqual([["box", 20], ["hanger", 15]]);
    expect(db.log).toEqual([]);
    expect(await send(opsOf(read(a)))).toEqual([undefined]);
    expect(there()).toEqual([["box", 15], ["hanger", 15]]);
    expect(opsOf(read(a))).toEqual([]);
  });
  it("the very line is B's by hand: it stays, A only says «needs another number now»", async () => {
    await made();
    const a = read(company(TWO, [["hanger", "3"]]));
    byHand("hanger", 15);
    expect(await send(opsOf(a))).toEqual([{ recount: { jobId: "jM" } }]);
    expect(opsOf(read(a))).toEqual([]);
    expect(there()).toEqual([["box", 20], ["hanger", 15]]);
    expect(planJobOrders(read(a), "jM", [], { withCosts: true, newId: () => "x" }).behind).toMatchObject([{ name: "hanger", qty: "15", now: "7" }]);
  });
  it("B writes in any gap between A's requests: his number is never overwritten", async () => {
    // A's requests: read the order, read its lines, take the version, write the line, the price
    for (let at = 1; at <= 5; at++) {
      Object.assign(db, { orders: [], lines: [], costs: [] });
      n = 0;
      between = null;
      await made();
      const a = read(company(TWO, [["hanger", "3"]]));
      between = { at, run: () => byHand("hanger", 15) };
      const [r] = await send(opsOf(a));
      expect(there(), `before request ${at}`).toEqual([["box", 20], ["hanger", 15]]);
      if (at < 5) expect(r, `before request ${at}`).toEqual({ recount: { jobId: "jM" } });
    }
  });
  it("B's lines are written, his header is not yet (the version is the old one): not over them either", async () => {
    await made();
    const a = read(company(TWO, [["hanger", "3"]]));
    Object.assign(db.lines.find((l) => l.name === "hanger")!, { qty: 15 });
    expect(await send(opsOf(a))).toEqual([{ recount: { jobId: "jM" } }]);
    expect(db.log).toEqual([]);
  });
  it("sent from another phone meanwhile: the sent order is not touched", async () => {
    await made();
    const a = read(company(TWO, [["hanger", "3"]]));
    Object.assign(db.orders[0]!, { status: "sent", row_version: 3 });
    expect(await send(opsOf(a))).toEqual([{ recount: { jobId: "jM" } }]);
    expect(there()).toEqual([["box", 20], ["hanger", 10]]);
  });
  it("cut off at any request and sent again: ends the same, the version moves once", async () => {
    for (let at = 1; at <= 7; at++) {
      Object.assign(db, { orders: [], lines: [], costs: [] });
      [n, cutAt] = [0, 0];
      await made();
      // one changed, one gone, one new
      const ops = opsOf(read(company([["hanger", "14"], ["paint", "2"]])));
      cutAt = at;
      await send(ops).catch(() => undefined);
      expect(await send(ops), `cut at ${at}`).toEqual([undefined]);
      expect(there(), `cut at ${at}`).toEqual([["hanger", 14], ["paint", 2]]);
      expect(db.orders[0]!.row_version, `cut at ${at}`).toBe(3);
      expect(db.costs.filter((x) => db.lines.some((l) => l.id === x.line_id && l.name === "paint")), `cut at ${at}`).toHaveLength(1);
    }
  });
  it("two phones made a draft each: one stays with the other's note; both phones say the same; the other changed meanwhile — not cancelled", async () => {
    const both = async () => {
      Object.assign(db, { orders: [], lines: [], costs: [] });
      await send(opsOf(company(TWO)));
      await send(opsOf(company(TWO)), "u-b");
      const [keep, out] = [...db.orders].sort((x, y) => (String(x.id) < String(y.id) ? -1 : 1));
      out!.note = "Gate 12";
      return { keep: keep!, out: out! };
    };
    const { keep, out } = await both();
    const [a, b] = [opsOf(read(company(TWO))), opsOf(read(company(TWO)))];
    expect(await send(a)).toEqual([undefined, undefined]);
    expect([keep.status, keep.note, out.status]).toEqual(["draft", "Gate 12", "cancelled"]);
    expect(await send(b, "u-b")).toEqual([{ recount: { jobId: "jM" } }, { recount: { jobId: "jM" } }]);
    expect(opsOf(read(company(TWO)))).toEqual([]);
    // the one that stays was changed before the note got into it: the note is not lost with the other draft
    const two = await both();
    const ops = opsOf(read(company(TWO)));
    Object.assign(two.keep, { row_version: 9 });
    expect(await send(ops)).toEqual([{ recount: { jobId: "jM" } }, { recount: { jobId: "jM" } }]);
    expect(two.out).toMatchObject({ status: "draft", note: "Gate 12" });
  });

  describe("sent: the order on the server is its PDF", () => {
    const CHANGED: [string, string][] = [["box", "20"], ["paint", "3"]];
    it("another phone changed the draft (one line gone, one new, one another number); the old copy is sent: exactly its lines", async () => {
      await made();
      const old = sendOp(read(company(TWO)));
      await send(opsOf(read(company([["box", "35"], ["paint", "3"]]))));
      expect(there()).toEqual([["box", 35], ["paint", 3]]);
      await send([old], "u-b");
      expect(db.orders[0]!.status).toBe("sent");
      expect(there()).toEqual(pdf(old));
      // a queue of an older build, without «send»
      Object.assign(db, { orders: [], lines: [], costs: [] });
      await made();
      const { send: _s, ...older } = sendOp(read(company(TWO))) as Extract<Op, { k: "po.save" }>;
      await send(opsOf(read(company(CHANGED))));
      await send([older], "u-b");
      expect(there()).toEqual(pdf(older));
    });
    it("one phone without the network: its own change is refused («recount»), the sending behind it goes: what it sent is there, no line of both", async () => {
      await made();
      const mine = read(company(CHANGED));
      const change = opsOf(mine) as Extract<Op, { k: "po.save" }>[];
      const sent = sendOp({ ...mine, purchaseOrders: [change[0]!.order] });
      byHand("box", 21);
      expect(await send([...change, sent])).toEqual([{ recount: { jobId: "jM" } }, undefined]);
      expect(there()).toEqual(pdf(sent));
      expect(pdf(sent)).toEqual([["box", 20], ["paint", 3]]);
    });
    it("the two at the same time, in every gap of either: exactly the PDF", async () => {
      for (const inside of ["change", "sending"]) for (let at = 1; at <= 16; at++) {
        Object.assign(db, { orders: [], lines: [], costs: [] });
        between = null;
        await made();
        const change = opsOf(read(company([["box", "35"], ["paint", "3"]])));
        const sent = sendOp(read(company(TWO)));
        let other: Promise<unknown> | undefined;
        const [outer, inner] = inside === "change" ? [change, [sent]] : [[sent], change];
        gap = { at, run: () => (other = send(inner, inside === "change" ? "u-b" : "u-a")) };
        n = 0;
        await send(outer, inside === "change" ? "u-a" : "u-b");
        gap = null;
        if (!other) continue;
        expect(db.orders[0]!.status, `${inside} ${at}`).toBe("sent");
        expect(there(), `${inside} ${at}`).toEqual(pdf(sent));
      }
    });
    it("the two mixed at random, one person or two: exactly the PDF", async () => {
      let seed = 7;
      const rnd = (k: number) => (seed = (seed * 48271) % 2147483647) % k;
      for (let i = 0; i < 100; i++) {
        Object.assign(db, { orders: [], lines: [], costs: [] });
        wait = null;
        await made();
        const change = opsOf(read(company([["box", "35"], ["paint", "3"]])));
        const sent = sendOp(read(company(TWO)));
        wait = async () => { for (let k = rnd(12); k > 0; k--) await Promise.resolve(); await new Promise((ok) => setImmediate(ok)); for (let k = rnd(3); k > 0; k--) await new Promise((ok) => setImmediate(ok)); };
        const as = (u: string, op: Op) => who.run(u, () => applyOp(op, "c", u, []));
        await Promise.all([as("u-a", change[0]!), as(i % 2 ? "u-a" : "u-b", sent)]);
        wait = null;
        expect([db.orders[0]!.status, there()], `round ${i}`).toEqual(["sent", pdf(sent)]);
      }
    }, 60000);
    it("the change stops at any request, the draft is sent, the change goes again: exactly the PDF; cut off, the sending goes again too", async () => {
      for (let at = 1; at <= 12; at++) {
        Object.assign(db, { orders: [], lines: [], costs: [] });
        [n, cutAt] = [0, 0];
        await made();
        const change = opsOf(read(company([["box", "35"], ["paint", "3"]])));
        const sent = sendOp(read(company(TWO)));
        cutAt = at;
        await send(change).catch(() => undefined);
        await send([sent], "u-b").catch(() => undefined);
        cutAt = 0;
        await send([sent], "u-b");
        await send(change);
        expect(there(), `cut at ${at}`).toEqual(pdf(sent));
        // …and the sending again, its answer lost: nothing moves
        const v = db.orders[0]!.row_version;
        await send([sent], "u-b");
        expect(db.orders[0]!.row_version, `cut at ${at}`).toBe(v);
      }
    });
  });
  it("one person, two devices (the phone and the web): the second does not take the first's change for its own", async () => {
    await made();
    const PAINT: [string, string][] = [...TWO, ["paint", "10"]];
    const [phone, web] = [opsOf(read(company(PAINT))), opsOf(read(company(PAINT)))];
    expect(await send(phone)).toEqual([undefined]);
    expect(await send(web)).toEqual([{ recount: { jobId: "jM" } }]);
    expect(there()).toEqual([["box", 20], ["hanger", 10], ["paint", 10]]);
    expect(opsOf(read(company(PAINT)))).toEqual([]);
    // a line the first took out
    Object.assign(db, { orders: [], lines: [], costs: [] });
    await made();
    const [less, more] = [opsOf(read(company([["box", "20"]]))), opsOf(read(company([["box", "35"], ["hanger", "10"]])))];
    await send(less);
    expect(await send(more)).toEqual([{ recount: { jobId: "jM" } }]);
    expect(there()).toEqual([["box", 20]]);
  });
});
