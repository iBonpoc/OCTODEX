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
const MOVES: Record<string, string[]> = { draft: ["sent", "cancelled"], sent: ["cancelled"], partially_received: ["cancelled"] };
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
    // t25_po_line_lock: no line of an order being received or closed
    const lock = (r: Row) => {
      const st = table === "purchase_order_lines" ? db.orders.find((o) => o.id === r.po_id)?.status : undefined;
      const hint = st === "cancelled" ? "po_cancelled" : st === "partially_received" || st === "received" ? "po_receiving" : null;
      return hint && { data: null, error: { message: `purchase order is ${st}`, code: "23514", hint }, status: 400 };
    };
    if (kind === "update") {
      const hit = all().filter(match);
      const no = hit.map(lock).find(Boolean);
      if (no) return no;
      hit.forEach((r) => {
        // t26_po_guard: a closed order stays; a move the server does not allow keeps the stored status and takes the rest
        if (table === "purchase_orders" && ["received", "cancelled"].includes(String(r.status))) return;
        const b = { ...(body as Row) };
        if (table === "purchase_orders" && !(MOVES[String(r.status)] ?? []).includes(String(b.status ?? r.status))) b.status = r.status;
        bump(r, b);
      });
      return { data: hit.map((r) => ({ ...r })), error: null, status: 200 };
    }
    const no = [body].flat().map(lock).find(Boolean);
    if (no) return no;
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
import { lineIsCounted } from "../src/features/purchaseOrders";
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
const opsOf = (d: DB, withCosts = true): Op[] => {
  const p = planJobOrders(d, "jM", [], { withCosts, newId: () => `n${++id}` });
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
  describe("a person's save of a draft (№1)", () => {
    const saveOp = (d: DB, set: Partial<Record<string, string>>, more: Partial<PurchaseOrder> = {}): Op => {
      const o = d.purchaseOrders![0]!;
      return { k: "po.save", removedLineIds: [], order: { ...o, ...more, rowVersion: o.rowVersion! + 1, lines: o.lines.map((l) => ({ ...l, qty: set[l.name] ?? l.qty })) } };
    };
    const fresh = async () => { Object.assign(db, { orders: [], lines: [], costs: [] }); [n, cutAt, wait, gap] = [0, 0, null, null]; await made(); };
    const refusedAs = (hint: string) => expect.objectContaining({ name: "PermanentError", hint });
    it("the order was sent (cancelled, being received) meanwhile: not a line, not the header, and it is said which", async () => {
      for (const [status, hint] of [["sent", "po_sent"], ["cancelled", "po_cancelled"], ["partially_received", "po_receiving"], ["received", "po_receiving"]] as const) {
        await fresh();
        const old = read(company(TWO));
        const sent = sendOp(read(company(TWO)));
        await send([sent]);
        db.orders[0]!.status = status;
        const was = structuredClone([db.orders, db.lines]);
        await expect(send([saveOp(old, { hanger: "3" }, { note: "Gate" })], "u-b"), status).rejects.toEqual(refusedAs(hint));
        // …also by a form that has the fresh version (it was open while the order was read again)
        const now = read(company(TWO)).purchaseOrders![0]!;
        await expect(send([saveOp({ ...old, purchaseOrders: [{ ...old.purchaseOrders![0]!, rowVersion: now.rowVersion }] }, { hanger: "3" })], "u-b"), status).rejects.toEqual(refusedAs(hint));
        expect([db.orders, db.lines], status).toEqual(was);
      }
    });
    it("review 6: a cancel made on a draft: the order was sent (being received) meanwhile — it stays, and it is said; a sent one is cancelled as before", async () => {
      const cancelOf = (d: DB): Op => { const o = d.purchaseOrders![0]!; return { k: "po.save", removedLineIds: [], order: { ...o, status: "cancelled", rowVersion: o.rowVersion! + 1 } }; };
      for (const [status, hint] of [["sent", "po_sent"], ["partially_received", "po_receiving"], ["received", "po_receiving"]] as const) {
        await fresh();
        const old = read(company(TWO));
        await send([sendOp(read(company(TWO)))]);
        db.orders[0]!.status = status;
        const was = structuredClone([db.orders, db.lines]);
        await expect(send([cancelOf(old)], "u-b"), status).rejects.toEqual(refusedAs(hint));
        expect([db.orders, db.lines], status).toEqual(was);
      }
      // the sending in any gap of the cancel
      for (let at = 1; at <= 4; at++) {
        await fresh();
        const [old, sent] = [read(company(TWO)), sendOp(read(company(TWO)))];
        let told: unknown = "no";
        gap = { at, run: () => send([sent]) };
        n = 0;
        await send([cancelOf(old)], "u-b").catch((e: unknown) => { told = e; });
        const ran = !gap;
        gap = null;
        // cancelled before the sending came: the sending is the one refused, not this
        if (ran && db.orders[0]!.status === "sent") expect(told, `gap ${at}`).toEqual(refusedAs("po_sent"));
      }
      // still a draft: cancelled, one step; its answer lost — the same again moves nothing
      await fresh();
      const old = read(company(TWO));
      await send([cancelOf(old)], "u-b");
      const v = db.orders[0]!.row_version;
      await send([cancelOf(old)], "u-b");
      expect(db.orders[0]).toMatchObject({ status: "cancelled", row_version: v });
      // knowingly: the order he cancels is the sent one
      await fresh();
      await send([sendOp(read(company(TWO)))]);
      await send([cancelOf(read(company(TWO)))], "u-b");
      expect(db.orders[0]!.status).toBe("cancelled");
    });
    it("in every gap of the save the sending, in every gap of the sending the save: exactly the PDF, and the person is told", async () => {
      for (const inside of ["save", "sending"]) for (let at = 1; at <= 20; at++) {
        await fresh();
        const save = saveOp({ ...read(company(TWO)) }, { hanger: "3", box: "7" });
        // …with a line of his own
        (save as Extract<Op, { k: "po.save" }>).order.lines.push({ id: `own${at}`, position: 5, name: "Own", qty: "1", unit: "ea", receivedQty: "0", checkPack: false });
        const sent = sendOp(read(company(TWO)));
        let ran = false;
        let told: unknown;
        const saving = () => send([save], "u-b").catch((e: unknown) => { told = e; });
        gap = { at, run: async () => { ran = true; await (inside === "save" ? send([sent]) : saving()); } };
        n = 0;
        await (inside === "save" ? saving() : send([sent]));
        gap = null;
        if (!ran) continue;
        expect([db.orders[0]!.status, there()], `${inside} ${at}`).toEqual(["sent", pdf(sent)]);
        // told, unless the whole save was there before the sending began
        if (inside === "save" && at < 7) expect(told, `${inside} ${at}`).toEqual(refusedAs("po_sent"));
      }
    });
    it("the two mixed at random: exactly the PDF", async () => {
      let seed = 5;
      const rnd = (k: number) => (seed = (seed * 48271) % 2147483647) % k;
      for (let i = 0; i < 300; i++) {
        await fresh();
        const save = saveOp(read(company(TWO)), { hanger: "3", box: "7" });
        const sent = sendOp(read(company(TWO)));
        wait = async () => { for (let k = rnd(4); k > 0; k--) await new Promise((ok) => setImmediate(ok)); };
        const as = (u: string, op: Op) => who.run(u, () => applyOp(op, "c", u, []));
        await Promise.all([as("u-b", save).catch(() => 0), as(i % 2 ? "u-b" : "u-a", sent)]);
        wait = null;
        expect([db.orders[0]!.status, there()], `round ${i}`).toEqual(["sent", pdf(sent)]);
      }
    }, 60000);
    it("the save cut off at any request, sent again with the sending in any gap of it: exactly the PDF", async () => {
      for (let cut = 4; cut <= 9; cut++) for (let at = 1; at <= 12; at++) for (const inside of ["save", "sending"]) {
        await fresh();
        const save = saveOp(read(company(TWO)), { hanger: "3", box: "7" });
        const old = read(company(TWO));
        n = 0;
        cutAt = cut;
        await send([save], "u-b").catch(() => 0);
        [n, cutAt] = [0, 0];
        const sent = sendOp(old);
        let ran = false;
        gap = { at, run: async () => { ran = true; await send([inside === "save" ? sent : save], inside === "save" ? "u-a" : "u-b").catch(() => 0); } };
        await send([inside === "save" ? save : sent], inside === "save" ? "u-b" : "u-a").catch(() => 0);
        gap = null;
        if (ran) expect([db.orders[0]!.status, there()], `${inside} cut ${cut} gap ${at}`).toEqual(["sent", pdf(sent)]);
      }
    });
    it("between two drafts the last save wins; cut off at any request and sent again — the same, the version moves once", async () => {
      for (let at = 1; at <= 9; at++) {
        await fresh();
        const mine = saveOp(read(company(TWO)), { hanger: "3", box: "7" }, { note: "Gate" });
        const v = Number(db.orders[0]!.row_version);
        n = 0;
        cutAt = at;
        await send([mine], "u-b").catch(() => 0);
        cutAt = 0;
        await send([mine], "u-b");
        expect([there(), db.orders[0]!.note, Number(db.orders[0]!.row_version) - v], `cut at ${at}`).toEqual([[["box", 7], ["hanger", 3]], "Gate", 1]);
      }
      await fresh();
      const old = saveOp(read(company(TWO)), { hanger: "3" });
      byHand("hanger", 15, "u-a");
      await send([old], "u-b");
      expect(there()).toEqual([["box", 20], ["hanger", 3]]);
    });
    it("saved and sent in one go by the same person: the save behind which the sending waits says nothing", async () => {
      await fresh();
      const save = saveOp(read(company(TWO)), { hanger: "3" });
      const sent = sendOp(read(company(TWO)));
      await send([sent]);
      caller = "u-b";
      const again = { ...(sent as Extract<Op, { k: "po.save" }>) };
      expect(await applyOp(save, "c", "u-b", [again])).toBeUndefined();
      expect(there()).toEqual(pdf(sent));
    });
  });
  const sentAt = (k: number) => `2026-12-25T18:00:0${k}.000Z`;
  const again = async () => { Object.assign(db, { orders: [], lines: [], costs: [] }); [n, cutAt, wait, gap, between] = [0, 0, null, null, null]; await made(); };
  it("review 4 №1: the app's change without a new line (one changed, one out), whole or cut and sent again, the sending in every gap, also between the two reads: exactly the PDF", async () => {
    for (let cut = 0; cut <= 6; cut++) for (let at = 1; at <= 12; at++) for (const user of ["u-a", "u-b"]) {
      await again();
      const old = read(company(TWO));
      const change = opsOf(read(company([["box", "35"]])));
      if (cut) {
        cutAt = cut;
        await send(change).catch(() => 0);
      }
      [n, cutAt] = [0, 0];
      // the other phone has the order as it was, or as the first try left it
      const sent = sendOp(cut % 2 ? old : read(company(TWO)));
      let ran = false;
      gap = { at, run: async () => { ran = true; await send([sent], user); } };
      await send(change).catch(() => 0);
      gap = null;
      if (ran) expect([db.orders[0]!.status, there()], `cut ${cut} gap ${at} ${user}`).toEqual(["sent", pdf(sent)]);
    }
  });
  it("review 4 №2: the app took the line out, the person has it in the open form and saves 15: it is there; sent in any gap — it is as the PDF says", async () => {
    await again();
    const form = read(company(TWO));
    const save = (): Op => { const o = form.purchaseOrders![0]!; return { k: "po.save", removedLineIds: [], order: { ...o, rowVersion: o.rowVersion! + 1, lines: o.lines.map((l) => (l.name === "hanger" ? { ...l, qty: "15" } : l)) } }; };
    await send(opsOf(read(company([["box", "20"]]))));
    expect(there()).toEqual([["box", 20]]);
    await send([save()], "u-b");
    expect(there()).toEqual([["box", 20], ["hanger", 15]]);
    for (let at = 1; at <= 12; at++) {
      await again();
      const o = read(company(TWO));
      form.purchaseOrders = o.purchaseOrders;
      await send(opsOf(read(company([["box", "20"]]))));
      const sent = sendOp(read(company(TWO)));
      let ran = false;
      gap = { at, run: async () => { ran = true; await send([sent]); } };
      n = 0;
      await send([save()], "u-b").catch(() => 0);
      gap = null;
      if (ran) expect(there(), `gap ${at}`).toEqual(pdf(sent));
    }
  });
  describe("review 4 №3: one order sent from two phones", () => {
    const two = () => {
      const first = sendOp(read(company(TWO)), { sentAt: sentAt(1) });
      const o = read(company(TWO)).purchaseOrders![0]!;
      const own = { ...o.lines[0]!, id: `own${++id}`, name: "Own", position: 9 };
      const second = sendOp({ ...company(TWO), purchaseOrders: [{ ...o, lines: [...o.lines.filter((l) => l.name === "box").map((l) => ({ ...l, qty: "7" })), own] }] }, { sentAt: sentAt(2), note: "second" });
      return [first, second] as const;
    };
    const twice = expect.objectContaining({ name: "PermanentError", hint: "po_sent_twice" });
    /** the server has one of them whole, and the other was refused */
    const oneOf = (ops: readonly Op[], failed: unknown[], what: string) => {
      const won = ops.findIndex((x) => x.k === "po.save" && x.order.sentAt === db.orders[0]!.sent_at);
      expect([db.orders[0]!.status, there(), db.orders[0]!.note ?? null], what).toEqual(["sent", pdf(ops[won]!), won ? "second" : null]);
      expect(failed[1 - won], what).toEqual(twice);
      expect(failed[won], what).toBeUndefined();
    };
    it("the late one writes nothing, also when the order is being received; the first one's repeat passes; a sending over the one it knows (the next revision) passes", async () => {
      await again();
      const [first, second] = two();
      await send([first]);
      const was = structuredClone([db.orders, db.lines]);
      await expect(send([second], "u-b")).rejects.toEqual(twice);
      // the same person from his other device is another sending too
      await expect(send([second], "u-a")).rejects.toEqual(twice);
      expect([db.orders, db.lines]).toEqual(was);
      await send([first]);
      expect([db.orders, db.lines]).toEqual(was);
      db.orders[0]!.status = "partially_received";
      await expect(send([second], "u-b")).rejects.toEqual(twice);
      expect(db.orders[0]).toMatchObject({ status: "partially_received", sent_at: sentAt(1) });
      db.orders[0]!.status = "sent";
      const next = { ...second, order: { ...(second as Extract<Op, { k: "po.save" }>).order, revision: 2, rowVersion: Number(db.orders[0]!.row_version) + 1 } } as Op;
      await send([next], "u-b");
      expect([db.orders[0]!.revision, there()]).toEqual([2, pdf(next)]);
      // …the first again after it: this phone has nothing to say any more — refused, nothing moves
      await expect(send([first])).rejects.toEqual(twice);
      expect(there()).toEqual(pdf(next));
      // his own two sendings, the first one's answer lost, the second is there: the first says nothing
      caller = "u-b";
      expect(await applyOp(first, "c", "u-b", [next as Extract<Op, { k: "po.save" }>])).toBeUndefined();
      expect(there()).toEqual(pdf(next));
    });
    it("one in every gap of the other, also between the two reads: the server has one of the two whole, the other is told", async () => {
      for (const late of [0, 1]) for (let at = 1; at <= 24; at++) {
        await again();
        const ops = two();
        const failed: unknown[] = [undefined, undefined];
        const go = (i: number) => send([ops[i]!], i ? "u-b" : "u-a").catch((e: unknown) => { failed[i] = e; });
        let ran = false;
        gap = { at, run: async () => { ran = true; await go(1 - late); } };
        n = 0;
        await go(late);
        gap = null;
        if (ran) oneOf(ops, failed, `late ${late} gap ${at}`);
      }
    });
    it("cut off at any request and sent again, the other one before the repeat or in it: one of the two whole", async () => {
      for (let cut = 1; cut <= 12; cut++) for (let at = 0; at <= 12; at++) {
        await again();
        const ops = two();
        n = 0;
        cutAt = cut;
        await send([ops[0]!]).catch(() => 0);
        [n, cutAt] = [0, 0];
        const failed: unknown[] = [undefined, undefined];
        const other = () => send([ops[1]!], "u-b").catch((e: unknown) => { failed[1] = e; });
        if (at) gap = { at, run: other };
        else await other();
        await send([ops[0]!]).catch((e: unknown) => { failed[0] = e; });
        const ran = !gap;
        gap = null;
        if (ran) oneOf(ops, failed, `cut ${cut} gap ${at}`);
      }
    });
    it("mixed at random, with a person's save or the app's change of the draft on a third phone: one of the two whole", async () => {
      let seed = 23;
      const rnd = (k: number) => (seed = (seed * 48271) % 2147483647) % k;
      for (let i = 0; i < 400; i++) {
        await again();
        const ops = two();
        const o = read(company(TWO)).purchaseOrders![0]!;
        const third: Op[] = i % 3 === 0 ? [] : i % 3 === 1 ? opsOf(read(company([["box", "35"]])))
          : [{ k: "po.save", removedLineIds: [], order: { ...o, rowVersion: o.rowVersion! + 1, lines: o.lines.map((l) => ({ ...l, qty: "3" })) } }];
        const failed: unknown[] = [undefined, undefined];
        wait = async () => { for (let k = rnd(4); k > 0; k--) await new Promise((ok) => setImmediate(ok)); };
        const as = (u: string, op: Op) => who.run(u, () => applyOp(op, "c", u, []));
        await Promise.all([
          ...ops.map((op, k) => as(k ? "u-b" : "u-a", op).catch((e: unknown) => { failed[k] = e; })),
          ...third.map((op) => as("u-c", op).catch(() => 0)),
        ]);
        wait = null;
        oneOf(ops, failed, `round ${i}`);
      }
    }, 60000);
  });
  it("№5: receiving began (or the order was closed) between the app's own requests: no error of the person's, counted again", async () => {
    for (const status of ["partially_received", "received", "cancelled"]) for (let at = 1; at <= 7; at++) {
      Object.assign(db, { orders: [], lines: [], costs: [] });
      [n, between] = [0, null];
      await made();
      const ops = opsOf(read(company([["box", "35"], ["paint", "3"]])));
      n = 0;
      between = { at, run: () => { db.orders[0]!.status = status; } };
      const [r] = await send(ops);
      if (at < 7) expect(r, `${status} ${at}`).toEqual({ recount: { jobId: "jM" } });
    }
  });
  it("№4: one person's two devices put the same new material in, in any gap: counted again, one line in the end", async () => {
    const P: [string, string][] = [...TWO, ["paint", "10"]];
    for (let at = 1; at <= 9; at++) {
      Object.assign(db, { orders: [], lines: [], costs: [] });
      await made();
      const [x, y] = [opsOf(read(company(P))), opsOf(read(company(P)))];
      let other: unknown[] = [];
      gap = { at, run: async () => { other = await send(y); } };
      const mine = await send(x);
      gap = null;
      if (there().filter(([i]) => i === "paint").length > 1) expect([...mine, ...other], `${at}`).toContainEqual({ recount: { jobId: "jM" } });
      for (let k = 0; k < 3; k++) await send(opsOf(read(company(P))));
      expect(there(), `${at}`).toEqual([["box", 20], ["hanger", 10], ["paint", 10]]);
    }
  });
  it("№2: the pack changed and the office that counts sees no prices: «no price» on the server, the right one after who sees them", async () => {
    await made();
    const pack = (d: DB): DB => ({ ...d, catalog: d.catalog.map((c) => (c.id === "hanger" ? { ...c, packSize: "10" } : c)) });
    const blind = (d: DB): DB => ({ ...d, purchaseOrders: d.purchaseOrders!.map((o) => ({ ...o, lines: o.lines.map(({ costCents: _c, ...l }) => l) })), catalog: d.catalog.map(({ costCents: _c, ...c }) => c) as CatalogItem[] });
    const hanger = () => read(company(TWO)).purchaseOrders![0]!.lines.find((l) => l.name === "hanger")!;
    expect(hanger().costCents).toBe(10);
    await send(opsOf(blind(pack(read(company(TWO)))), false), "u-b");
    expect([hanger().qty, hanger().packSize, hanger().costCents]).toEqual(["1", "10", undefined]);
    expect(opsOf(blind(pack(read(company(TWO)))), false)).toEqual([]);
    await send(opsOf(pack(read(company(TWO)))));
    expect(hanger().costCents).toBe(100);
    expect(opsOf(pack(read(company(TWO))))).toEqual([]);
  });
  it("chains at random — need, our own, a number by hand, the colour, the pack, sent, received in part, cancelled, a stale phone, a cut: nothing twice, nothing short", async () => {
    let seed = 11;
    const rnd = (k: number) => (seed = (seed * 48271) % 2147483647) % k;
    const items = ["hanger", "box", "paint", "coil"];
    const packs = ["1", "3", "2.5", "50"];
    for (let round = 0; round < 60; round++) {
      Object.assign(db, { orders: [], lines: [], costs: [], log: [] });
      [cutAt, gap, between, wait] = [0, null, null, null];
      const need: Record<string, string> = {};
      const own: Record<string, string> = {};
      const pk: Record<string, string> = {};
      let colour = "white";
      const hist: string[] = [];
      items.forEach((i) => { need[i] = String(rnd(400) / 4); pk[i] = packs[rnd(4)]!; });
      const world = (): DB => {
        const d = company(items.filter((i) => Number(need[i]) > 0).map((i) => [i, need[i]!]), Object.entries(own) as [string, string][]);
        const coil = { ...mat("coil"), variants: { color: { white: {}, bronze: {} } } } as unknown as CatalogItem;
        const est = structuredClone(d.estimates[0]!) as unknown as { doc: { options: { lines: Record<string, unknown>[] }[] } };
        est.doc.options[0]!.lines.forEach((l) => { if (l.catalogItemId === "coil") l.source = { module: "m", key: "k", variant: { attr: "color", value: colour } }; });
        return { ...d, estimates: [est as unknown as Estimate], catalog: [...d.catalog, coil].map((c) => ({ ...c, packSize: pk[c.id] ?? "1" })) };
      };
      const plan = (d: DB) => planJobOrders(d, "jM", [], { withCosts: true, newId: () => `n${++id}` });
      let stale = read(world());
      const pick = (status: string[]) => db.orders.find((x) => status.includes(String(x.status)) && db.lines.some((l) => l.po_id === x.id && !l.deleted_at));
      for (let s = 0; s < 12; s++) {
        const i = items[rnd(4)]!;
        const what = ["need", "own", "send", "cancel", "stale", "read", "pack", "cut", "hand", "colour", "receive", "late", "order"][rnd(13)]!;
        hist.push(`${what} ${i}`);
        if (what === "need") need[i] = String(rnd(400) / 4);
        else if (what === "own" && i !== "coil") own[i] = String(rnd(100) / 4);
        else if (what === "pack") pk[i] = packs[rnd(4)]!;
        else if (what === "colour") colour = colour === "white" ? "bronze" : "white";
        else if (what === "read") stale = read(world());
        else if (what === "stale") await send(opsOf(stale), "u-b");
        else if (what === "send") {
          const o = pick(["draft"]);
          const d = read(world());
          if (o) {
            const op = sendOp({ ...d, purchaseOrders: d.purchaseOrders!.filter((x) => x.id === o.id) });
            await send([op]);
            expect(db.lines.filter((l) => l.po_id === o.id && !l.deleted_at).map((l) => [l.name, Number(l.qty)]).sort(), hist.join("; ")).toEqual(pdf(op));
          }
        } else if (what === "cancel" || what === "receive") {
          const o = pick(what === "cancel" ? ["sent", "partially_received"] : ["sent"]);
          if (o) {
            Object.assign(o, { status: what === "cancel" ? "cancelled" : "partially_received", row_version: Number(o.row_version) + 1 });
            if (what === "receive") { const l = db.lines.find((x) => x.po_id === o.id && !x.deleted_at)!; l.received_qty = 1; }
          }
        } else if (what === "hand") {
          const o = pick(["draft"]);
          const l = o && db.lines.find((x) => x.po_id === o.id && !x.deleted_at);
          if (l) byHand(String(l.name), Number(l.qty) + 1 + rnd(5));
        } else if (what === "late" && stale.purchaseOrders![0]) {
          // a form of a stale draft saved late: never over what was sent
          const was = structuredClone(db.lines);
          const o = db.orders.find((x) => x.id === stale.purchaseOrders![0]!.id)!;
          const form = stale.purchaseOrders![0]!;
          if (form.status === "draft" && o.status !== "draft") {
            await send([{ k: "po.save", removedLineIds: [], order: { ...form, rowVersion: form.rowVersion! + 1, lines: form.lines.map((l) => ({ ...l, qty: "99" })) } }], "u-b").catch(() => 0);
            expect(db.lines, hist.join("; ")).toEqual(was);
          }
        } else if (what === "cut") {
          const ops = opsOf(read(world()));
          n = 0;
          cutAt = 1 + rnd(8);
          await send(ops).catch(() => 0);
          cutAt = 0;
          if (rnd(2)) await send(ops).catch(() => 0);
        }
        for (let k = 0; k < 5; k++) await send(opsOf(read(world())));
        const at = `round ${round}: ${hist.join("; ")}`;
        expect(opsOf(read(world())), at).toEqual([]);
        const d = read(world());
        const p = plan(d);
        for (const r of p.rows) {
          if (!r.ready) continue;
          const mine = (o: PurchaseOrder) => o.lines.filter((l) => l.catalogItemId === r.item.id && (!r.variant || l.variant?.value === r.variant.value));
          const ls = d.purchaseOrders!.filter((o) => o.status === "draft").flatMap(mine);
          const has = ls.reduce((a, l) => a + Number(l.qty) * Number(l.packSize ?? 1), 0);
          // a person's number is his: more or less than needed it stays, and is said when the need is another now
          if (ls.some((l) => !lineIsCounted(l, pk[r.item.id] ?? null)) || p.elsewhere.length) continue;
          expect(ls.length, `${at} — ${r.key}`).toBeLessThanOrEqual(1);
          expect(has, `${at} — ${r.key} short`).toBeGreaterThanOrEqual(Number(r.order) - 1e-6);
          expect(has - Number(r.order), `${at} — ${r.key} too much`).toBeLessThan(Number(pk[r.item.id] ?? 1) + 1e-6);
        }
      }
    }
  }, 120000);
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
