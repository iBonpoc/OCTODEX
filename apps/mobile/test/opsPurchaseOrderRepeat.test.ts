/**
 * #5257: a purchase order's save (or a marking) repeated after a lost answer does not move the order's version a second
 * time — the marking that waits after it is taken; another phone's edit still refuses it. The server here counts the
 * versions as tg_service_fields and po_receive do.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const ME = "u-1";
const db = { order: null as Row | null, lines: [] as Row[], costs: [] as Row[], headerWrites: 0, offline: false, old: false, cutAfterHeader: false, afterRead: null as (() => void) | null };
let caller = ME;

const save = (row: Row, patch: Row) => Object.assign(row, patch);
const from = (table: string) => {
  let kind = "select";
  let body: unknown;
  const eq: [string, unknown][] = [];
  const not: [string, unknown][] = [];
  let ids: unknown[] | null = null;
  const match = (r: Row) => eq.every(([k, v]) => r[k] === v) && not.every(([k, v]) => r[k] !== v) && (!ids || ids.includes(r.id));
  const exec = () => {
    if (db.offline) return { data: null, error: { message: "Failed to fetch" }, status: 0 };
    const ok = (data: unknown) => ({ data, error: null, status: 200 });
    if (table === "purchase_orders") {
      if (kind === "upsert") {
        if (!db.order) db.order = { ...(body as Row), status: "draft", row_version: 1, updated_by: caller };
        return ok(null);
      }
      if (!db.order || !match(db.order)) return ok([]);
      if (kind === "select" && db.afterRead) queueMicrotask(db.afterRead);
      if (kind === "update") {
        db.headerWrites += 1;
        // t26_po_guard: a closed order stays as it is; the receiving statuses are po_receive's
        if (["received", "cancelled"].includes(String(db.order.status))) return ok([{ ...db.order }]);
        const st = (body as Row).status;
        const keep = st === "received" || st === "partially_received" || (db.order.status === "partially_received" && st === "sent") || (db.order.status === "sent" && st === "draft");
        save(db.order, { ...(body as Row), ...(keep ? { status: db.order.status } : {}), row_version: Number(db.order.row_version) + 1, updated_by: caller });
        // the network goes with the answer of the header
        if (db.cutAfterHeader && db.order.status === "sent") {
          db.offline = true;
          return { data: null, error: { message: "Failed to fetch" }, status: 0 };
        }
      }
      return ok([{ ...db.order }]);
    }
    if (table === "purchase_order_lines") {
      // t25_po_line_lock
      if (kind !== "select" && ["partially_received", "received"].includes(String(db.order?.status))) return { data: null, error: { message: "receiving", code: "23514", hint: "po_receiving" }, status: 400 };
      // a server before 20261226290000 (#5318) refuses the columns it does not have
      if (kind === "upsert" && db.old && (body as Row[]).some((l) => "variant_attr" in l || "pack_size" in l)) return { data: null, error: { message: "no column", code: "PGRST204" }, status: 400 };
      if (kind === "upsert") {
        for (const l of body as Row[]) {
          const cur = db.lines.find((x) => x.id === l.id);
          if (cur) save(cur, { ...l, row_version: Number(cur.row_version) + 1 });
          else db.lines.push({ received_qty: 0, deleted_at: null, row_version: 1, ...l });
        }
      }
      if (kind === "update") db.lines.filter(match).forEach((l) => save(l, { ...(body as Row), row_version: Number(l.row_version) + 1 }));
      return ok(db.lines.filter(match).map((l) => ({ ...l })));
    }
    if (kind === "upsert") db.costs.push(...(body as Row[]));
    return ok([]);
  };
  const c: Record<string, unknown> = {
    then: (r: (v: unknown) => unknown, j?: (e: unknown) => unknown) => Promise.resolve().then(exec).then(r, j),
    eq: (k: string, v: unknown) => (eq.push([k, v]), c),
    neq: (k: string, v: unknown) => (not.push([k, v]), c),
    is: (k: string, v: unknown) => (eq.push([k, v]), c),
    in: (_k: string, v: unknown[]) => ((ids = v), c),
    maybeSingle: () => Promise.resolve().then(exec).then((r) => ({ ...r, data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data })),
  };
  for (const k of ["select", "order", "limit", "range"]) c[k] = () => c;
  for (const k of ["upsert", "update"]) c[k] = (b: unknown) => ((kind = k), (body = b), c);
  return c;
};
/** public.po_unsend (db T818) */
const unsendRpc = (version: number) => {
  const o = db.order!;
  if (db.offline) return Promise.resolve({ data: null, error: { message: "Failed to fetch" }, status: 0 });
  if (o.status !== "draft") {
    if (o.status !== "sent" || o.revision !== 1 || version !== o.row_version || db.lines.some((l) => Number(l.received_qty) > 0)) return Promise.resolve({ data: null, error: { message: "changed", code: "23514", hint: "po_unsend_stale" }, status: 400 });
    save(o, { status: "draft", revision: 0, sent_at: null, supplier_name: null, supplier_phone: null, supplier_email: null, supplier_address: null, row_version: version + 1, updated_by: caller });
  }
  return Promise.resolve({ data: "draft", error: null, status: 200 });
};
const rpc = (fn: string, a: { p_lines: { id: string; received: number }[]; p_row_version?: number }) => {
  if (fn === "po_unsend") return unsendRpc(a.p_row_version!);
  expect(fn).toBe("po_receive");
  const no = (hint: string) => Promise.resolve({ data: null, error: { message: hint, code: "23514", hint }, status: 400 });
  const o = db.order!;
  if (!["sent", "partially_received", "received"].includes(String(o.status))) return no("po_not_open");
  if (caller === TECH && o.status === "received") return no("po_received_office");
  if (a.p_row_version !== undefined && a.p_row_version !== o.row_version) return no("po_stale");
  for (const l of a.p_lines) save(db.lines.find((x) => x.id === l.id)!, { received_qty: Math.round(l.received * 1000 + 1e-6) / 1000 });
  const st = db.lines.every((l) => Number(l.received_qty) >= Number(l.qty)) ? "received" : db.lines.some((l) => Number(l.received_qty) > 0) ? "partially_received" : "sent";
  save(o, { status: st, row_version: Number(o.row_version) + 1, updated_by: caller });
  return Promise.resolve({ data: st, error: null, status: 200 });
};
vi.mock("../src/cloud/client", () => ({ supabase: { from: (t: string) => from(t), rpc: (f: string, a: never) => rpc(f, a) } }));
import { applyOp, PermanentError, type Op } from "../src/cloud/ops";
import { laterOrderOps } from "../src/data/purchaseOrderVersion";
import type { PurchaseOrder } from "../src/data/types";

const TECH = "u-tech";
const line = { id: "l-1", position: 0, name: "Bracket (test)", qty: "2", unit: "box", receivedQty: "0", checkPack: false, costCents: 1850 };
const draft: PurchaseOrder = { id: "po-1", status: "draft", revision: 0, fulfillment: "pickup", printPrices: false, createdAt: "t", rowVersion: 2, lines: [line] };
const sent: PurchaseOrder = { ...draft, status: "sent", revision: 1, sentAt: "2026-12-24T08:09:58.120Z", supplierName: "ABC (test)", rowVersion: 3 };
const saveOp = (order: PurchaseOrder): Op => ({ k: "po.save", order, removedLineIds: [] });
const receive = (rowVersion: number, received = "2"): Op => ({ k: "po.receive", id: "po-1", lines: [{ id: "l-1", received }], rowVersion });
/** the queue sends its ops in order; each knows the ones behind it */
const send = async (ops: Op[], user = ME) => {
  caller = user;
  for (const [i, op] of ops.entries()) await applyOp(op, "co-1", user, laterOrderOps(op, ops.slice(i + 1)));
};
const refusal = (p: Promise<unknown>) => p.then(() => undefined, (e: unknown) => e as PermanentError);
/** another phone wrote the header */
const foreign = (patch: Row, by = "u-2") => save(db.order!, { ...patch, row_version: Number(db.order!.row_version) + 1, updated_by: by });

beforeEach(() => {
  Object.assign(db, { order: null, lines: [], costs: [], headerWrites: 0, offline: false, old: false, cutAfterHeader: false, afterRead: null });
  caller = ME;
});

describe("unit:opsPurchaseOrderRepeat — #5257", () => {
  it("#5318: cut off right after the header, received meanwhile, sent again: the prices were there before it, and the sending is not refused", async () => {
    const op = { ...saveOp(sent), send: true } as Op;
    for (const [got, status] of [["1", "partially_received"], ["3", "received"]] as const) {
      Object.assign(db, { order: null, lines: [], costs: [], offline: false });
      await send([saveOp(draft)]);
      db.costs = [];
      db.cutAfterHeader = true;
      expect(await refusal(send([op]))).toBeDefined();
      expect(db.order).toMatchObject({ status: "sent" });
      // what po_receive writes into the cost history
      expect(db.costs).toEqual([{ line_id: "l-1", company_id: "co-1", unit_cost_cents: 1850 }]);
      Object.assign(db, { offline: false, cutAfterHeader: false });
      await send([{ ...receive(0, got), rowVersion: undefined } as Op], TECH);
      expect(await refusal(send([op]))).toBeUndefined();
      expect(db.order).toMatchObject({ status });
      expect(db.lines[0]).toMatchObject({ received_qty: Number(got) });
    }
  });
  it("С1: the save's answer was lost and it went again: the marking after it is written (red before)", async () => {
    await send([saveOp(sent)]); // a new order sent at once: rowVersion of a new one is 2
    expect(db.order!.row_version).toBe(2);
    const o = { ...sent, rowVersion: 2 };
    await send([saveOp(o), receive(2)]);
    expect(db.order).toMatchObject({ status: "received", row_version: 3 });
    expect(db.headerWrites).toBe(1);
  });
  it("С1 as in the journal: «save» and «send» both went again after a reload — nothing goes back, the marking is written (red before)", async () => {
    await send([saveOp(draft), saveOp(sent)]);
    expect(db.order!.row_version).toBe(3);
    await send([saveOp(draft), saveOp(sent), receive(3)]);
    expect(db.order).toMatchObject({ status: "received", revision: 1, supplier_name: "ABC (test)", row_version: 4 });
    expect(db.headerWrites).toBe(2);
  });
  // #5318: the variant and the pack of a line
  const packed = (packSize: string): PurchaseOrder => ({ ...sent, lines: [{ ...line, variant: { attr: "color", value: "white" }, packSize }] });
  it("#5318: the pack as the server writes it (50.0000) is the same pack: a repeat writes nothing", async () => {
    await send([saveOp(draft), saveOp(packed("50"))]);
    db.lines[0]!.pack_size = "50.0000";
    const writes = db.headerWrites;
    await send([saveOp(packed("50"))]);
    expect(db.headerWrites).toBe(writes);
  });
  it("#5318: another pack, or another colour, on the server is not this save: it is written again", async () => {
    for (const patch of [{ pack_size: "25.0000" }, { pack_size: null }, { variant_value: "bronze" }]) {
      Object.assign(db, { order: null, lines: [], costs: [], headerWrites: 0 });
      await send([saveOp(draft), saveOp(packed("50"))]);
      save(db.lines[0]!, patch);
      await send([saveOp(packed("50"))]).catch(() => undefined);
      expect(db.lines[0], JSON.stringify(patch)).toMatchObject({ pack_size: 50, variant_value: "white" });
    }
  });
  it("#5318: a server without the columns: the order goes without them, and a repeat still writes nothing", async () => {
    db.old = true;
    await send([saveOp(draft), saveOp(packed("50"))]);
    expect(db.lines[0]).not.toHaveProperty("pack_size");
    const writes = db.headerWrites;
    await send([saveOp(packed("50"))]);
    expect(db.headerWrites).toBe(writes);
  });
  it("the server's own way to write a time (+00:00) is the same time", async () => {
    await send([saveOp(draft), saveOp(sent)]);
    db.order!.sent_at = "2026-12-24T08:09:58.12+00:00";
    await send([saveOp(sent), receive(3)]);
    expect(db.order!.status).toBe("received");
  });
  it("cut off after the lines, before the header: the repeat finishes it, one step of the version", async () => {
    await send([saveOp(draft)]);
    save(db.lines[0]!, { qty: 5 });
    await send([saveOp({ ...sent, lines: [{ ...line, qty: "5" }] }), receive(3, "5")]);
    expect(db.order).toMatchObject({ status: "received", row_version: 4 });
  });
  it("cut off before the header, then the tech marked it: the repeat brings the note and is not refused for its lines", async () => {
    await send([saveOp(draft), saveOp(sent)]);
    save(db.lines[0]!, { qty: 5 });
    await send([receive(3, "2")], TECH);
    await send([saveOp({ ...sent, note: "x (test)", rowVersion: 4, lines: [{ ...line, qty: "5" }] })]);
    expect(db.order).toMatchObject({ status: "partially_received", note: "x (test)" });
    expect(db.lines[0]).toMatchObject({ qty: 5, received_qty: 2 });
  });
  it("a line taken out, sent again: it stays out, the version makes one step", async () => {
    const two: PurchaseOrder = { ...draft, lines: [line, { ...line, id: "l-2", position: 1 }] };
    await send([saveOp(two)]);
    const op: Op = { k: "po.save", order: sent, removedLineIds: ["l-2"] };
    await send([op]);
    await send([op]);
    expect(db.order!.row_version).toBe(3);
    expect(db.lines.filter((l) => l.deleted_at === null).map((l) => l.id)).toEqual(["l-1"]);
  });
  it("the marking's answer was lost: its repeat is no refusal, also after the save before it went again", async () => {
    await send([saveOp(draft), saveOp(sent), receive(3)]);
    await send([receive(3)]);
    await send([saveOp(sent), receive(3)]);
    expect(db.order).toMatchObject({ status: "received", row_version: 4 });
    expect(db.headerWrites).toBe(2);
  });
  it("two markings went again: neither is refused", async () => {
    await send([saveOp(draft), saveOp(sent), receive(3, "1"), receive(4, "2")]);
    await send([receive(3, "1"), receive(4, "2")]);
    expect(db.order).toMatchObject({ status: "received", row_version: 5 });
    expect(db.lines[0]!.received_qty).toBe(2);
  });
  it("the tech's marking that closed the order, sent again: no refusal «the office changes it»", async () => {
    await send([saveOp(draft), saveOp(sent)]);
    await send([receive(3)], TECH);
    await send([receive(3)], TECH);
    expect(db.order!.row_version).toBe(4);
  });
  it("С2: another phone changed the order — the marking with the old version is refused, as before", async () => {
    await send([saveOp(draft), saveOp(sent)]);
    foreign({ note: "gate code (test)" });
    expect((await refusal(send([receive(3)])))?.hint).toBe("po_stale");
    expect(db.lines[0]!.received_qty).toBe(0);
  });
  it("С2: another phone changed it between the save and its repeat — the marking is still refused", async () => {
    await send([saveOp(draft), saveOp(sent)]);
    foreign({ note: "gate code (test)" });
    expect((await refusal(send([saveOp(sent), receive(3)])))?.hint).toBe("po_stale");
  });
  it("С2: the same person's other phone changed it — also refused", async () => {
    await send([saveOp(draft), saveOp(sent)]);
    foreign({ note: "gate code (test)" }, ME);
    expect((await refusal(send([saveOp(sent), receive(3)])))?.hint).toBe("po_stale");
  });
  it("С2: the same person's other phone changed only the lines — my lines go over them as before, the marking is refused", async () => {
    await send([saveOp(draft), saveOp(sent)]);
    await send([saveOp({ ...sent, rowVersion: 4, lines: [{ ...line, qty: "5" }] })]);
    const mine = { ...sent, rowVersion: 4, lines: [{ ...line, qty: "3" }] };
    expect((await refusal(send([saveOp(mine), receive(4, "3")])))?.hint).toBe("po_stale");
    expect(db.lines[0]).toMatchObject({ qty: 3, received_qty: 0 });
  });
  it("С2: the same person's other phone marked the same — my edit of the note is not thrown away", async () => {
    await send([saveOp(draft), saveOp(sent)]);
    foreign({ note: "other (test)" }, ME);
    await send([receive(4, "1")]);
    await refusal(send([saveOp({ ...sent, note: "mine (test)", rowVersion: 4 }), receive(4, "1")]));
    expect(db.order!.note).toBe("mine (test)");
  });
  it("the tech marked it while the office's «sent» had no answer: the office's repeat writes nothing and is no refusal", async () => {
    await send([saveOp(draft), saveOp(sent)]);
    await send([receive(3, "1")], TECH);
    await send([saveOp(sent)]);
    expect(db.order).toMatchObject({ status: "partially_received", row_version: 4 });
    await send([receive(4, "2")], TECH);
    expect(db.order!.status).toBe("received");
  });
  it("a marking and then «cancelled» went again: no refusal «not open»", async () => {
    const partly: PurchaseOrder = { ...sent, status: "cancelled", rowVersion: 5, lines: [{ ...line, receivedQty: "1" }] };
    await send([saveOp(draft), saveOp(sent), receive(3, "1"), saveOp(partly)]);
    await send([receive(3, "1"), saveOp(partly)]);
    expect(db.order).toMatchObject({ status: "cancelled", row_version: 5 });
  });
  it("a quantity with a 4th digit is the server's rounded one", async () => {
    await send([saveOp(draft), saveOp(sent), receive(3, "1.2345")]);
    await send([receive(3, "1.2345")]);
    expect(db.order!.row_version).toBe(4);
  });
  it("С2: another person marked the same quantities — the marking is refused, not taken for mine", async () => {
    await send([saveOp(draft), saveOp(sent)]);
    await send([receive(3)], "u-2");
    expect((await refusal(send([receive(3)])))?.hint).toBe("po_stale");
  });
  it("a marking with no lines is never taken for one already there", async () => {
    await send([saveOp(draft), saveOp(sent)]);
    foreign({ note: "x" }, ME);
    expect((await refusal(send([{ k: "po.receive", id: "po-1", lines: [], rowVersion: 3 }])))?.hint).toBe("po_stale");
  });
  it("an order whose version the phone does not know is saved as before", async () => {
    await send([saveOp(draft)]);
    const { rowVersion: _v, ...old } = draft;
    await send([saveOp({ ...old, note: "x" })]);
    expect(db.order).toMatchObject({ note: "x", row_version: 3 });
  });
  describe("#5411: «Вернуть» after the sending (po.unsend)", () => {
    const first = { ...saveOp(sent), send: true } as Op;
    const unsend: Op = { k: "po.unsend", id: "po-1", rowVersion: 3 };
    const again = { ...saveOp({ ...sent, sentAt: "2026-12-24T09:00:00.000Z", rowVersion: 5 }), send: true } as Op;
    const isDraft = { status: "draft", revision: 0, sent_at: null, supplier_name: null, row_version: 4 };
    it("С1, С6: the sending and «Вернуть», one after the other: a draft on the server, as before the sending", async () => {
      await send([saveOp(draft), first, unsend]);
      expect(db.order).toMatchObject(isDraft);
      expect(db.lines).toMatchObject([{ qty: 2, deleted_at: null }]);
    });
    it("С5: all of it goes again (the answers were lost): nothing moves, it is never sent once more", async () => {
      await send([saveOp(draft), first, unsend]);
      const writes = db.headerWrites;
      for (const ops of [[saveOp(draft), first, unsend], [first, unsend], [unsend]]) {
        await send(ops);
        expect(db.order).toMatchObject(isDraft);
      }
      expect(db.headerWrites).toBe(writes);
    });
    it("С5: …also when another phone changed the draft since: its note stays, the order stays a draft", async () => {
      await send([saveOp(draft), first, unsend]);
      foreign({ note: "theirs (test)" });
      await send([first, unsend]);
      expect(db.order).toMatchObject({ status: "draft", note: "theirs (test)", row_version: 5 });
    });
    it("С7: sent again after it; the three go again — no refusal, nothing moves", async () => {
      await send([saveOp(draft), first, unsend, again]);
      expect(db.order).toMatchObject({ status: "sent", revision: 1, row_version: 5 });
      await send([first, unsend, again]);
      await send([unsend, again]);
      expect(db.order).toMatchObject({ status: "sent", revision: 1, row_version: 5 });
      // …and received meanwhile
      await send([receive(5, "1")], TECH);
      await send([unsend, again]);
      expect(db.order).toMatchObject({ status: "partially_received", row_version: 6 });
    });
    it("С2: marked received, or changed, on another phone: refused, the order as it was", async () => {
      await send([saveOp(draft), first]);
      await send([receive(3, "1")], TECH);
      expect((await refusal(send([unsend])))?.hint).toBe("po_unsend_stale");
      expect(db.order).toMatchObject({ status: "partially_received", revision: 1 });
    });
    it("С3: a phone that does not know it: an edit of the sent order is refused, it never sends the draft again (red before)", async () => {
      await send([saveOp(draft), first, unsend]);
      const edit = { ...saveOp({ ...sent, note: "stale (test)", rowVersion: 4 }), of: "sent" } as Op;
      expect((await refusal(send([edit], "u-2")))?.hint).toBe("po_unsent");
      expect(db.order).toMatchObject(isDraft);
      expect(db.order!.note ?? null).toBeNull();
    });
    it.each([1, 2])("С3: …also when it is taken back between the reads of that edit and its writing (read %i)", async (nth) => {
      await send([saveOp(draft), first]);
      let reads = 0;
      db.afterRead = () => {
        reads += 1;
        if (reads === nth) void unsendRpc(3);
      };
      const edit = { ...saveOp({ ...sent, note: "stale (test)", rowVersion: 4, lines: [{ ...line, qty: "9" }, { ...line, id: "l-2", position: 1 }] }), of: "sent" } as Op;
      expect((await refusal(send([edit], "u-2")))?.hint).toBe("po_unsent");
      expect(db.order).toMatchObject(isDraft);
      // the draft's lines too
      expect(db.lines.filter((l) => !l.deleted_at)).toMatchObject([{ id: "l-1", qty: 2 }]);
    });
    it("С3: a stale cancel of the sent order does not cancel the draft (red before)", async () => {
      await send([saveOp(draft), first, unsend]);
      const cancel = { ...saveOp({ ...sent, status: "cancelled", rowVersion: 4 }), of: "sent" } as Op;
      expect((await refusal(send([cancel], "u-2")))?.hint).toBe("po_unsent");
      expect(db.order).toMatchObject(isDraft);
    });
  });
  it("only this order's ops behind it are looked at", () => {
    const other = saveOp({ ...sent, id: "po-2" });
    expect(laterOrderOps(saveOp(draft), [other, receive(3), { k: "supplier.tax", supplierId: "s", taxBps: 1, seenBps: null } as unknown as Op])).toEqual([receive(3)]);
    expect(laterOrderOps({ k: "supplier.tax" } as unknown as Op, [receive(3)])).toEqual([]);
  });
});
