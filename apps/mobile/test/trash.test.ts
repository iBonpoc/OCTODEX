/**
 * unit:trash — #5432 «Удалить» and «Корзина» (features/trash.ts): the reasons and the rights are the server's (`app.trash_reason`,
 * `app.trash_own_ok`, migration 20261226540000), a record goes with its tasks and comes back whole.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { makeSeed } from "../src/data/seed";
import type { DB, Estimate, Lead, TrashKind } from "../src/data/types";
import { packSaid } from "../src/features/trashPack";
import { packAfterAsk, trashCut, canTrash, newerEstimate, trashChain, clientHas, trashFacts, moveToTrash, restoreFromTrash, trashAfterRead, trashBlock, trashDaysLeft, trashFromServer, trashId, trashParent, trashShown, trashedEstimateIds } from "../src/features/trash";
import gutters from "../src/modules/gutters/module";
import { registerModule } from "../src/modules/registry";
import { newEstimateId } from "../src/modules/gutters/estimateLink";

registerModule(gutters);

const AT = "2026-12-30T18:00:00.000Z";
const seed = makeSeed();
const lead = (over: Partial<Lead> = {}): Lead => ({ ...seed.leads[0]!, id: "L", status: "new", customerId: undefined, createdBy: "me", ...over }) as Lead;
const est = (over: Partial<Estimate> = {}): Estimate => ({ ...seed.estimates[0]!, id: "E", status: "draft", sentAt: undefined, leadId: undefined, createdBy: "me", ...over }) as Estimate;
const base = (over: Partial<DB> = {}): DB => ({ ...seed, me: "me", leads: [], estimates: [], jobs: [], cancelledJobs: [], visits: [], cancelledVisits: [], tasks: [], invoices: [], payments: [], expenses: [], trash: undefined, trashedEstimates: undefined, ...over });
const task = (id: string, over: object) => ({ ...seed.tasks[0]!, id, title: id, createdBy: "me", ...over }) as DB["tasks"][number];

describe("unit:trash — a pack (DS Б14)", () => {
  const L = (id: string) => lead({ id });
  const ids = Array.from({ length: 25 }, (_, i) => `l${i}`);
  const db = (over: Partial<DB> = {}) => base({ leads: ids.map(L), ...over });
  it("an estimate made and a lead deleted while the question stood open: cut by what is known after the answer", async () => {
    let now = db();
    const cut = await packAfterAsk("lead", ids, async () => {
      now = db({ leads: ids.slice(1).map(L), estimates: [est({ leadId: "l5" })] });
      return true;
    }, () => ({ db: now, role: "director" }));
    expect(cut!.go).toHaveLength(23);
    expect(cut!.kept).toEqual(["l5"]);
    expect(packSaid(cut!, now)).toEqual({ key: "c5432.sel.partWhy", params: { n: 23, k: 1 }, why: "c5432.note.estimate" });
  });
  it("«Отмена» — nothing; 20 and fewer are not asked about", async () => {
    expect(await packAfterAsk("lead", ids, async () => false, () => ({ db: db(), role: "director" }))).toBeNull();
    const ask = vi.fn(async () => false);
    expect((await packAfterAsk("lead", ids.slice(0, 20), ask, () => ({ db: db(), role: "director" })))!.go).toHaveLength(20);
    expect(ask).not.toHaveBeenCalled();
  });
  it("nothing went — never «в Корзине»", () => {
    const d = db({ estimates: [est({ leadId: "l1" })], visits: [{ ...seed.visits[0]!, id: "V", leadId: "l2" }] });
    expect(packSaid(trashCut(d, "director", "lead", ["l1"]), d).key).toBe("c5432.sel.zeroWhy");
    expect(packSaid(trashCut(d, "director", "lead", ["l1", "l2"]), d).key).toBe("c5432.sel.zero");
    expect(packSaid(trashCut(d, "director", "lead", ["gone"]), d).key).toBe("c5432.sel.already");
    expect(packSaid(trashCut(d, "director", "lead", ["l3", "l4"]), d)).toEqual({ key: "c5432.sel.gone", params: { n: 2 } });
  });
});

describe("unit:trash — why it cannot be deleted", () => {
  it("an estimate: only a draft the client never saw", () => {
    const why = (over: Partial<Estimate>) => trashBlock(base({ estimates: [est(over)] }), "estimate", "E");
    expect(why({})).toBeNull();
    expect(why({ sentAt: AT })).toBe("sentOnce"); // changed after the sending — a draft again
    expect(why({ status: "sent" })).toBe("sentOnce");
    expect(why({ status: "declined" })).toBe("sentOnce");
    expect(why({ status: "approved" })).toBe("signed");
    expect(why({ status: "awaiting_countersign" })).toBe("signed");
  });
  it("a lead: an estimate, a visit (also a cancelled one)", () => {
    const why = (over: Partial<DB>) => trashBlock(base({ leads: [lead()], ...over }), "lead", "L");
    const v = { ...seed.visits[0]!, id: "V", leadId: "L" };
    expect(why({})).toBeNull();
    expect(why({ estimates: [est({ leadId: "L" })] })).toBe("hasEstimate");
    expect(why({ visits: [v] })).toBe("booked");
    expect(why({ cancelledVisits: [{ ...v, cancelReason: "other", cancelledAt: AT }] })).toBe("wasBooked");
  });
  it("a client: any document on him; nothing — may be deleted", () => {
    const c = { ...seed.customers[0]!, id: "C" };
    const why = (over: Partial<DB>) => trashBlock(base({ customers: [c], properties: [{ ...seed.properties[0]!, id: "P", customerId: "C" }], ...over }), "customer", "C");
    expect(why({})).toBeNull();
    expect(why({ leads: [lead({ customerId: "C" })] })).toBe("hasDocs");
    expect(why({ payments: [{ ...seed.payments[0]!, customerId: "C" }] })).toBe("hasDocs");
    expect(why({ visits: [{ ...seed.visits[0]!, id: "V", leadId: undefined, propertyId: "P" }] })).toBe("hasDocs");
  });
  it("a measurement stops the lead and the client", () => {
    const moduleData = { gutters: { measurements: [{ id: "M", leadId: "L", propertyId: "P" }], elements: [] } };
    expect(trashBlock(base({ leads: [lead()], moduleData } as Partial<DB>), "lead", "L")).toBe("measured");
    expect(trashBlock(base({ customers: [{ ...seed.customers[0]!, id: "C" }], properties: [{ ...seed.properties[0]!, id: "P", customerId: "C" }], moduleData } as Partial<DB>), "customer", "C")).toBe("hasDocs");
  });
});

describe("unit:trash — what a client has: «Удалить нельзя» names only that", () => {
  const c = { ...seed.customers[0]!, id: "C" };
  const has = (over: Partial<DB>) => clientHas(base({ customers: [c], properties: [{ ...seed.properties[0]!, id: "P", customerId: "C" }], ...over }), "C");
  it("С7: nothing; a lead and a payment; a visit at his address", () => {
    expect(has({})).toEqual([]);
    expect(has({ leads: [lead({ customerId: "C" })], payments: [{ ...seed.payments[0]!, customerId: "C" }] })).toEqual(["leads", "money"]);
    expect(has({ visits: [{ ...seed.visits[0]!, id: "V", leadId: undefined, propertyId: "P" }] })).toEqual(["visits"]);
  });
});

describe("unit:trash — the third line of «Корзина»: what the record is told by", () => {
  const w = { money: (c: number) => `$${(c / 100).toFixed(2)}`, moneyWhole: (c: number) => `$${Math.round(c / 100)}`, day: (iso: string) => iso.slice(0, 10) };
  const c = { ...seed.customers[0]!, id: "C", name: "Rosa", phone: "6265550100" };
  const line = (d: DB, kind: TrashKind, id: string) => {
    const gone = moveToTrash(d, kind, [id], AT, "director");
    return trashFacts(gone, gone.trash![0]!, w);
  };
  it("С8: an estimate — its number, client, sum; a draft with no number — without it", () => {
    const d = base({ customers: [c], estimates: [est({ number: "EST-0007", title: "Roof", customerId: "C", totalCents: 54000 })] });
    expect(line(d, "estimate", "E")).toBe("EST-0007 · Rosa · $540");
    expect(line({ ...d, estimates: [{ ...d.estimates[0]!, number: undefined }] } as unknown as DB, "estimate", "E")).toBe("Rosa · $540");
  });
  it("С8: a lead and a client — the address, else the phone", () => {
    const l = lead({ address: "1 Main St", city: "Reno, NV", phone: "6265550101" });
    expect(line(base({ leads: [l] }), "lead", "L")).toBe("1 Main St, Reno");
    expect(line(base({ leads: [{ ...l, address: undefined, city: undefined } as unknown as Lead] }), "lead", "L")).toBe("(626) 555-0101");
    expect(line(base({ customers: [c], properties: [] }), "customer", "C")).toBe("(626) 555-0100");
  });
  it("С8: a task — whose it is, also when that one is in «Корзина» or it is on an address; an expense — its sum and day", () => {
    const d = base({ customers: [c], properties: [{ ...seed.properties[0]!, id: "P", customerId: "C" }], tasks: [task("T", { subjectType: "property", subjectId: "P" })] });
    expect(line(d, "task", "T")).toBe("Rosa");
    const gone = moveToTrash(moveToTrash(d, "task", ["T"], AT, "director"), "customer", ["C"], AT, "director");
    expect(trashFacts(gone, gone.trash!.find((x) => x.kind === "task")!, w)).toBe("Rosa");
    expect(line(base({ expenses: [{ ...seed.expenses[0]!, id: "X", amountCents: 1234, at: "2026-12-01T18:00:00.000Z" }] }), "expense", "X")).toBe("$12.34 · 2026-12-01");
  });
  it("С8: the server's line says the same", () => {
    const r = trashFromServer({ items: [{ kind: "estimate", object_id: "E", number: "EST-1", title: "Roof", customer: "Rosa", amount_cents: 54000, deleted_at: AT }, { kind: "customer", object_id: "C", label: "Rosa", phone: "6265550100", deleted_at: AT }, { kind: "expense", object_id: "X", vendor: "Depot", amount_cents: 1234, entered_at: AT, deleted_at: AT }], estimate_ids: [] });
    const d = { trash: r.trash, leads: [], customers: [] };
    expect(r.trash!.map((x) => trashFacts(d, x, w))).toEqual(["EST-1 · Rosa · $540", "(626) 555-0100", "$12.34 · 2026-12-30"]);
  });
});

describe("unit:trash — what comes back with it (К1 review)", () => {
  it("С9: a lead whose client is in «Корзина» too: the client first; there already — nothing; not in it — no way", () => {
    const at = "2026-12-30T10:00:00.000Z";
    const x = (kind: "lead" | "customer", objectId: string, more = {}) => ({ id: `t-${objectId}`, kind, objectId, label: "", at, byId: "u", ...more });
    const d = base({ leads: [], customers: [], trash: [x("lead", "L", { customerId: "C" }), x("customer", "C")] as DB["trash"] });
    expect(trashChain(d, { kind: "lead", id: "L" })).toEqual(["C", "L"]);
    expect(trashChain({ ...d, customers: [{ ...seed.customers[0]!, id: "C" }] }, { kind: "customer", id: "C" })).toEqual([]);
    expect(trashChain(d, { kind: "lead", id: "nobody" })).toBeNull();
  });
  it("С10: an old draft is back and its measurement has a newer estimate — that one is named; an older or a declined one is not", () => {
    const e = (id: string, number: string, status = "draft") => ({ ...seed.estimates[0]!, id, number, status }) as DB["estimates"][number];
    const things = (x: { id: string }) => (x.id === "other" ? ["m2"] : ["m1"]);
    const find = (...list: DB["estimates"]) => newerEstimate({ estimates: list }, "old", things as never)?.id;
    expect(find(e("old", "EST-0009"), e("new", "EST-0010"), e("other", "EST-0011"))).toBe("new");
    expect(find(e("old", "EST-0009"), e("a", "EST-0008"), e("b", "EST-0012", "declined"))).toBeUndefined();
    expect(newerEstimate({ estimates: [e("old", "EST-0009"), e("new", "EST-0010")] }, "old", () => [])).toBeUndefined();
  });
});

describe("unit:trash — who may delete", () => {
  const d = base({ leads: [lead({ createdBy: "other" })], estimates: [est()], tasks: [task("T", {})], catalog: seed.catalog });
  it("С6: the owner and the office — any; the others — their own; nobody's catalog but the office's", () => {
    for (const role of ["director", "dispatcher"] as const) expect(canTrash(d, role, "lead", "L")).toBe(true);
    for (const role of ["sales", "tech"] as const) {
      expect(canTrash(d, role, "lead", "L")).toBe(false);
      expect(canTrash(d, role, "estimate", "E")).toBe(true);
      expect(canTrash(d, role, "task", "T")).toBe(true);
      expect(canTrash(d, role, "catalog_item", seed.catalog[0]!.id)).toBe(false);
    }
  });
});

describe("unit:trash — into «Корзина» and back", () => {
  it("a lead goes with its tasks and comes back whole; the rest of the data is untouched", () => {
    const d = base({ leads: [lead()], tasks: [task("T1", { subjectType: "lead", subjectId: "L" }), task("T2", { subjectType: "lead", subjectId: "X" })] });
    const gone = moveToTrash(d, "lead", ["L"], AT, "director");
    expect(gone.leads).toEqual([]);
    expect(gone.tasks.map((k) => k.id)).toEqual(["T2"]);
    expect(gone.trash).toMatchObject([{ id: trashId("L"), kind: "lead", objectId: "L", at: AT, byId: "me" }]);
    const back = restoreFromTrash(gone, "L");
    expect(back.trash).toEqual([]);
    expect(back.leads).toEqual(d.leads);
    expect(new Set(back.tasks)).toEqual(new Set(d.tasks));
  });
  it("a technician's lead leaves another person's task where it is", () => {
    const d = base({ leads: [lead()], tasks: [task("T1", { subjectType: "lead", subjectId: "L", createdBy: "boss" })] });
    expect(moveToTrash(d, "lead", ["L"], AT, "tech").tasks).toHaveLength(1);
  });
  it("what cannot be deleted stays", () => {
    const d = base({ estimates: [est({ status: "sent" })] });
    expect(moveToTrash(d, "estimate", ["E"], AT, "director")).toBe(d);
  });
  it("С3: the parent in «Корзина» — that one first", () => {
    const x = { id: trashId("E"), kind: "estimate" as const, objectId: "E", label: "", at: AT, byId: "me", leadId: "L", kept: { estimates: [est({ leadId: "L" })] } };
    const d = base({ trash: [x, { id: trashId("L"), kind: "lead", objectId: "L", label: "", at: AT, byId: "me", kept: { leads: [lead()] } }] });
    expect(trashParent(d, x)).toBe("lead");
    expect(restoreFromTrash(d, "E")).toBe(d);
    expect(restoreFromTrash(restoreFromTrash(d, "L"), "E").estimates).toHaveLength(1);
  });
  it("30 days; the others see only what they deleted", () => {
    const row = (id: string, byId: string, at: string) => ({ id: trashId(id), kind: "lead" as TrashKind, objectId: id, label: id, at, byId });
    const now = Date.parse(AT);
    const d = { me: "me", trash: [row("a", "me", "2026-12-29T18:00:00.000Z"), row("b", "boss", AT), row("old", "me", "2026-11-30T18:00:00.000Z")] };
    expect(trashDaysLeft("2026-12-29T18:00:00.000Z", now)).toBe(29);
    expect(trashShown(d, "director", now).map((x) => x.objectId)).toEqual(["b", "a"]);
    expect(trashShown(d, "tech", now).map((x) => x.objectId)).toEqual(["a"]);
  });
});

describe("unit:trash — the server's list", () => {
  const items = [{ kind: "estimate", object_id: "E", label: "x", title: "Roof line", deleted_at: AT, deleted_by: "u2", deleted_by_name: "Bo", lead_id: "L", customer_id: "C", address: "1 Main St", city: "Reno", parent: "lead" }, { kind: "payment", object_id: "Z", deleted_at: AT }];
  it("is read into lines; an unknown kind is left out", () => {
    const r = trashFromServer({ items, estimate_ids: ["E", "E2"] });
    expect(r.trash).toHaveLength(1);
    expect(r.trash![0]).toMatchObject({ kind: "estimate", objectId: "E", label: "Roof line", byId: "u2", byName: "Bo", leadId: "L", customerId: "C", parent: "lead" });
    expect(trashedEstimateIds(r)).toEqual(expect.arrayContaining(["E", "E2"]));
  });
  it("a read keeps this phone's records for its lines; a failed read keeps the whole list", () => {
    const prev = moveToTrash(base({ estimates: [est()] }), "estimate", ["E"], AT, "director");
    const next = trashAfterRead(trashFromServer({ items, estimate_ids: ["E"] }), prev);
    expect(next.trash![0]!.kept?.estimates?.[0]?.id).toBe("E");
    expect(trashAfterRead({}, prev).trash).toBe(prev.trash);
  });
});

describe("unit:trash — #5513: a new estimate never takes the id of one in «Корзина»", () => {
  it("С5: the drawing's estimate gets the next id", () => {
    const d = base();
    const M = "11111111-1111-4111-8111-111111111111";
    const first = newEstimateId(d, M);
    const second = newEstimateId({ ...d, trashedEstimates: [first] }, M);
    expect(second).not.toBe(first);
    expect(newEstimateId({ ...d, trashedEstimates: [first, second] }, M)).not.toBe(second);
  });
});
