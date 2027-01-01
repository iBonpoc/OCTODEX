/**
 * unit:estimateCoalesce — #5571 (PR 8 of the plan): the saves of one estimate waiting in the queue are one save. The newest document goes, over
 * what the OLDEST of them was made from (the server's version, the first client, the signature it takes off). Never past a send, a signature,
 * the trash, a job; never into one that has gone to the server once; never the app's own save with a person's. Pure (data/outboxCoalesce.ts).
 */
import { describe, expect, it } from "vitest";
import type { Op } from "../src/cloud/ops";
import { coalesceAt, coalesced, foldAt, unfolded } from "../src/data/outboxCoalesce";
import { withSentClient } from "../src/data/estimateClient";
import { madeOnQueue, nextToSend } from "../src/data/outboxDeps";
import type { OwnedItem } from "../src/data/outboxOwner";
import type { DB, EstimateDoc } from "../src/data/types";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const me = { userId: "u1", companyId: "c1" };
const EST = id(1), A = { customerId: id(10), propertyId: id(11) }, B = { customerId: id(20), propertyId: id(21) }, LEAD = id(30), LINE = id(40);
const V1 = { versionId: id(50), rowVersion: 3 }, V2 = { versionId: id(50), rowVersion: 4 };
type Save = Extract<Op, { k: "estimate.save" }>;
const doc = (lines: string[] = [LINE]) => ({ options: [{ id: id(60), name: "", lines: lines.map((l) => ({ id: l, name: "x" })) }], settings: {} }) as unknown as EstimateDoc;
let n = 100;
const save = (x: Partial<Save> = {}): Save => ({ k: "estimate.save", id: EST, versionId: id(n++), base: V1, ...A, clientFrom: A, title: "t", doc: doc(), costs: {}, totalCents: 1, depositCents: 0, marginPct: null, ...x });
const item = (op: Op, x: Partial<OwnedItem> = {}, before: object = { estimates: [{ id: EST }] }): OwnedItem => {
  const made = madeOnQueue(op, before);
  return { id: `q${n++}`, op, at: `2027-01-01T00:00:${String(n % 60).padStart(2, "0")}.000Z`, tries: 0, owner: me, marksTried: true, ...(made ? { made } : {}), ...x };
};
/** the queue after one more op, as the store puts it in */
const put = (q: OwnedItem[], x: OwnedItem, flight: string | null = null): OwnedItem[] => {
  const at = coalesceAt(q, x.op, me, flight);
  return at < 0 ? [...q, x] : foldAt(q, at, x);
};
const all = (ops: (Op | OwnedItem)[]) => ops.reduce<OwnedItem[]>((q, o) => put(q, "op" in o ? o : item(o)), []);
const op0 = (q: OwnedItem[]) => q[0]!.op as Save;

describe("unit:estimateCoalesce — one save of an estimate in the queue", () => {
  it("an hour without the network: one save, the last document, the version of the first", () => {
    const q = all([save({ totalCents: 1 }), ...Array.from({ length: 40 }, (_, i) => save({ totalCents: i + 2, title: `t${i}` }))]);
    expect(q).toHaveLength(1);
    expect(op0(q)).toMatchObject({ totalCents: 41, title: "t39", base: V1 });
  });
  it("another estimate between them is no tie; each has its own one", () => {
    const other = save({ id: id(2) });
    expect(all([save(), other, save({ totalCents: 5 }), save({ id: id(2), totalCents: 6 })]).map((x) => (x.op as Save).totalCents)).toEqual([5, 6]);
  });
  it("a save of an older build has no mark that it went: the server may have it — the next goes after it", () => {
    const { marksTried: _m, ...old } = item(save());
    expect(put([old], item(save()))).toHaveLength(2);
  });
  it("a payment behind them does not wait: neither for drafts that save themselves, nor for one more «Вернуть» window", () => {
    const at = (sec: number) => new Date(Date.UTC(2027, 0, 1, 0, 0, sec)).toISOString();
    const ms = (sec: number) => Date.UTC(2027, 0, 1, 0, 0, sec);
    const pay = item({ k: "payment.record", id: id(80), invoiceId: id(81), customerId: id(82), amountCents: 1, method: "cash" } as unknown as Op, { at: at(1) });
    const next = (q: OwnedItem[], sec: number) => nextToSend(q, me, () => false, ms(sec))?.id;
    const first = item(save(), { at: at(0) });
    // saved by themselves every second: the first one's time stays
    let q: OwnedItem[] = [first, pay];
    for (let s = 2; s < 8; s++) q = put(q, item(save(), { at: at(s), now: true }));
    expect(q).toHaveLength(2);
    expect(next(q, 7)).toBe(q[0]!.id);
    expect(next(q.slice(1), 7)).toBe(pay.id);
    // saved by hand just now: it waits its own «Вернуть», the payment goes before it
    const hand = item(save(), { at: at(5) });
    q = put([first, pay], hand);
    expect(q.map((x) => x.id)).toEqual([pay.id, hand.id]);
    expect(next(q, 7)).toBe(pay.id);
  });
  it("«Вернуть» after an earlier save or a send went through: the one before goes over the version of now, for the client of now", () => {
    const two = item(save({ title: "two", base: V1 }));
    const three = { ...item(save({ title: "three", base: V2, clientFrom: { ...A, customerId: id(12) } })) };
    expect(unfolded(two, three).op).toMatchObject({ title: "two", versionId: (two.op as Save).versionId, base: V2, clientFrom: { customerId: id(12) } });
    expect(unfolded(two, undefined)).toBe(two);
  });
  it("never into the one on its way, nor one that has gone once (its answer may be lost); the next goes after it, and they merge there", () => {
    const first = item(save());
    expect(put([first], item(save()), first.id)).toHaveLength(2);
    const tried = { ...first, tried: true as const };
    const q = [save(), save({ totalCents: 9 })].reduce((a, o) => put(a, item(o)), [tried] as OwnedItem[]);
    expect(q).toHaveLength(2);
    expect((q[1]!.op as Save).totalCents).toBe(9);
  });
  it.each<[string, Op]>([
    ["a send", { k: "estimate.send", id: EST, token: "k" }],
    ["a signature", { k: "estimate.sign", id: EST } as unknown as Op],
    ["the company's signature", { k: "estimate.countersign", id: EST, jobId: id(70), invoiceId: id(71) } as unknown as Op],
    ["«declined»", { k: "estimate.decline", id: EST } as unknown as Op],
    ["the trash", { k: "trash.put", kind: "estimate", id: EST } as unknown as Op],
    ["a job made from it", { k: "job.create", id: id(72), estimateId: EST } as unknown as Op],
  ])("never past %s", (_n, between) => {
    expect(all([save(), between, save()])).toHaveLength(3);
  });
  it("a new client made between them: the save that names him goes after him", () => {
    const made = { k: "customer.create", customerId: B.customerId, contactId: id(22), propertyId: B.propertyId } as unknown as Op;
    expect(all([save(), made, save({ ...B })])).toHaveLength(3);
    expect(all([save(), made, save()])).toHaveLength(2);
  });
  it("the client or the lead is another one in it, and something about them waits between: in their order", () => {
    const moved = { k: "lead.move", id: LEAD, toCustomerId: B.customerId } as unknown as Op;
    expect(all([save(), moved, save({ ...B })])).toHaveLength(3);
    expect(all([save(), moved, save({ leadId: LEAD })])).toHaveLength(3);
    expect(all([save({ leadId: LEAD }), moved, save({ leadId: LEAD })])).toHaveLength(2);
  });
  it("a new estimate and something about its client, address or lead between: made before it, in their order", () => {
    const fresh = (x: Partial<Save> = {}) => save({ base: undefined, clientFrom: undefined, leadId: LEAD, ...x });
    const blocked = { k: "customer.status", id: A.customerId, status: "do_not_service" } as unknown as Op;
    for (const between of [blocked, { k: "trash.put", kind: "customer", ids: [A.customerId] } as unknown as Op, { k: "trash.put", kind: "lead", ids: [LEAD] } as unknown as Op, { k: "property.update", id: A.propertyId } as unknown as Op]) {
      expect(all([fresh(), between, fresh()]).map((x) => x.op.k)).toEqual(["estimate.save", between.k, "estimate.save"]);
    }
    // nothing about them — one; the server has the estimate already — one, and the order does not matter
    expect(all([fresh(), save({ id: id(2), ...B, clientFrom: B }), fresh()])).toHaveLength(2);
    expect(all([save(), blocked, save()])).toHaveLength(2);
  });
  it("made from another version of the server: a conflict of its own, two saves", () => {
    expect(all([save(), save({ base: V2 })])).toHaveLength(2);
    expect(all([save({ base: undefined }), save({ base: V1 })])).toHaveLength(2);
    expect(all([save({ base: undefined, clientFrom: undefined }), save({ base: undefined })])).toHaveLength(1);
  });
  it("another person's, another company's, one without an owner: never", () => {
    for (const owner of [{ userId: "u2", companyId: "c1" }, { userId: "u1", companyId: "c2" }, undefined]) expect(put([item(save(), { owner })], item(save()))).toHaveLength(2);
  });
  it("the app's own save and a person's never: the app's one is refused without a card", () => {
    expect(all([save({ auto: true }), save()])).toHaveLength(2);
    expect(all([save(), save({ auto: true })])).toHaveLength(2);
    expect(all([save({ drawing: { module: "gutters", id: "m" } }), save()])).toHaveLength(2);
  });
  it("the client: from the first one the server has to the last one chosen", () => {
    expect(op0(all([save(), save({ ...B })]))).toMatchObject({ ...B, clientFrom: A });
    // the editor still remembers the client it opened with, or the one saved a moment ago
    expect(op0(all([save({ ...B }), save({ ...B })]))).toMatchObject({ ...B, clientFrom: A });
    expect(op0(all([save({ ...B }), save({ ...B, clientFrom: B })]))).toMatchObject({ ...B, clientFrom: A });
    // back to the first one: nobody changed him
    expect(op0(all([save({ ...B }), save({ clientFrom: B })]))).toMatchObject({ ...A, clientFrom: A });
    // another client came from the server in between: not one change
    expect(all([save(), save({ ...B, clientFrom: B })])).toHaveLength(2);
  });
  it("a new estimate given another client while it waits is still a new one: no «first client» the server never had", () => {
    const q = [save({ base: undefined, clientFrom: undefined }), save({ base: undefined, ...B })].reduce((a, o, i) => put(a, item(o, {}, { estimates: i ? [{ id: EST }] : [] })), [] as OwnedItem[]);
    expect(q).toHaveLength(1);
    expect(op0(q)).toMatchObject(B);
    expect(op0(q).clientFrom).toBeUndefined();
    expect(q[0]!.made).toContain(EST);
    // …and once it is there, he is the one the server knows
    const db = { estimates: [{ id: EST, ...B, clientUnsent: A }] } as unknown as DB;
    expect(withSentClient(db, op0(q)).estimates[0]!.clientUnsent).toBeUndefined();
    expect(withSentClient(db, save()).estimates[0]!.clientUnsent).toEqual(A);
  });
  it("«don't sign — change it» stays in the one save: the signature the phone saw, and where the lines came from", () => {
    const first = save({ fromStatus: "awaiting_countersign", signedOptionId: id(60), linesFrom: { [LINE]: id(90), [id(41)]: id(91) } });
    const q = all([first, save({ doc: doc([LINE, id(42)]) })]);
    expect(op0(q)).toMatchObject({ fromStatus: "awaiting_countersign", signedOptionId: id(60), linesFrom: { [LINE]: id(90) } });
    expect(op0(all([save(), save()])).linesFrom).toBeUndefined();
  });
  it("a save without a «Вернуть» does not wait longer for each next one", () => {
    const a = item(save()), b = item(save(), { now: true });
    expect(coalesced(a, b)).toMatchObject({ at: a.at });
    expect(coalesced({ ...a, now: true }, b).now).toBe(true);
  });
});
