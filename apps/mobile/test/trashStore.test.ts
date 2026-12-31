/**
 * unit:trashStore — #5432 «Удалить» and «Вернуть» through the store: at once on the phone, by the queue to the server; «Вернуть» of the
 * toast takes it back without a send; the server's refusal puts the record back in its list and leaves a card; a read keeps what waits.
 * Harness as test/rejectedClientResave.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react", () => import("./support/miniReact"));
vi.mock("react/jsx-runtime", () => import("./support/miniReact"));
vi.mock("react/jsx-dev-runtime", () => import("./support/miniReact"));
vi.mock("expo-crypto", () => ({ randomUUID: () => globalThis.crypto.randomUUID() }));
const storage = new Map<string, string>();
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => storage.get(k) ?? null,
    setItem: async (k: string, v: string) => void storage.set(k, v),
    getAllKeys: async () => [...storage.keys()],
    multiRemove: async (ks: string[]) => ks.forEach((k) => storage.delete(k)),
    removeItem: async (k: string) => void storage.delete(k),
  },
}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
const auth = { ready: true, session: null as object | null, company: null as object | null, userId: null as string | null };
vi.mock("@/cloud/auth", () => ({ useAuth: () => auth }));
type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void };
const deferred = <T,>(): Deferred<T> => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => ((resolve = a), (reject = b)));
  return { promise, resolve, reject };
};
const server = { loads: [] as Deferred<unknown>[], sends: [] as { op: { k: string } & Record<string, unknown>; d: Deferred<void> }[] };
vi.mock("@/cloud/repo", async (orig) => ({
  ...(await orig<object>()),
  loadCompanyDB: () => {
    const d = deferred<unknown>();
    server.loads.push(d);
    return d.promise;
  },
}));
vi.mock("@/cloud/ops", async (orig) => ({
  ...(await orig<object>()),
  applyOp: (op: { k: string }) => {
    const d = deferred<void>();
    server.sends.push({ op: op as { k: string } & Record<string, unknown>, d });
    return d.promise;
  },
  renewSession: async () => {},
  sendVisitPoint: () => new Promise(() => {}),
}));
vi.mock("@/cloud/outboxTiming", () => ({ SEND_AFTER_MS: 0, readyToSend: () => true }));
vi.mock("@/data/appActive", () => ({ onAppActive: () => () => {}, onAppLeave: () => () => {} }));
vi.mock("@/data/outboxRetry", async (orig) => ({ ...(await orig<object>()), backoffMs: () => 0 }));

import { render, settle, type Root } from "./support/miniReact";
import { StoreProvider } from "../src/data/store";
import { makeSeed } from "../src/data/seed";
import { PermanentError, TrashRefusal, type Op } from "../src/cloud/ops";
import { laterOfRecord, withLaterOfRecord, type RejectedOp } from "../src/data/outboxRejected";
import { NO_UNDO } from "../src/data/undo";
import { conflictLabel } from "../src/features/estimateConflict";
import type { DB, Expense, Lead, TrashEntry } from "../src/data/types";

type Value = {
  db: DB;
  mode: string;
  [k: string]: unknown;
};
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
const tick = async () => {
  await wait(1700); // the outbox tick
  await settle();
};
let root: Root<P> | null = null;

function company(): DB {
  const d = makeSeed();
  return { ...d, me: "u1" };
}
async function signedIn(over: Partial<DB> = {}): Promise<Root<P>> {
  Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role: "owner", companyName: "Co" } });
  const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
  await settle();
  server.loads.splice(0).forEach((d) => d.resolve({ ...company(), ...over }));
  await settle();
  expect(valueOf(r).mode).toBe("cloud");
  return r;
}

beforeEach(() => {
  storage.clear();
  server.loads.length = 0;
  server.sends.length = 0;
  Object.assign(auth, { session: null, userId: null, company: null });
});
afterEach(() => {
  root?.unmount();
  root = null;
});



const L = "lead-5432";
const mine = (): Partial<DB> => {
  const d = company();
  const lead = { ...d.leads[0]!, id: L, status: "new", customerId: undefined, createdBy: "u1", name: "Spam Lead" } as Lead;
  return { leads: [lead, ...d.leads], tasks: [{ ...d.tasks[0]!, id: "task-5432", subjectType: "lead", subjectId: L, createdBy: "u1" }, ...d.tasks], trash: [], trashedEstimates: [] };
};
type Trash = (kind: string, ids: string[]) => () => unknown;
const st = (r: Root<P>) => valueOf(r);
const del = (r: Root<P>, kind = "lead", id = L) => (st(r).trashRecords as Trash)(kind, [id]);
const has = (r: Root<P>, id = L) => st(r).db.leads.some((l) => l.id === id);
const inTrash = (r: Root<P>) => (st(r).db.trash ?? []).map((x: TrashEntry) => x.objectId);
const refuse = (hint: string) => new PermanentError("trash", 409, "23514", hint);

describe("unit:trashStore — #5432", () => {
  it("goes from its list at once, with its task, and by the queue to the server", async () => {
    const r = await signedIn(mine());
    del(r);
    await settle();
    expect(has(r)).toBe(false);
    expect(st(r).db.tasks.some((k) => k.id === "task-5432")).toBe(false);
    expect(inTrash(r)).toEqual([L]);
    await tick();
    expect(server.sends.map((x) => x.op)).toMatchObject([{ k: "trash.put", kind: "lead", ids: [L] }]);
  });
  it("«Вернуть» of the toast: the record and its task are back, nothing is sent", async () => {
    const r = await signedIn(mine());
    const undo = del(r);
    await settle();
    undo();
    await settle();
    expect(has(r)).toBe(true);
    expect(st(r).db.tasks.some((k) => k.id === "task-5432")).toBe(true);
    expect(inTrash(r)).toEqual([]);
    await tick();
    expect(server.sends.filter((x) => x.op.k === "trash.put")).toEqual([]);
  });
  it("«Вернуть» in «Корзина» — at once", async () => {
    const r = await signedIn(mine());
    del(r);
    await tick();
    server.sends[0]!.d.resolve();
    await settle();
    expect((st(r).restoreTrash as (id: string) => string)(L)).toBe("back");
    await settle();
    expect(has(r)).toBe(true);
    expect(inTrash(r)).toEqual([]);
    await tick();
    expect(server.sends.map((x) => x.op).at(-1)).toMatchObject({ k: "trash.restore", kind: "lead", ids: [L] });
    expect((st(r).restoreTrash as (id: string) => string)("nobody")).toBe("gone");
  });
  it("С9: a task made for a lead deleted on another phone — «Вернуть лид» on its card brings the lead back and sends the task again", async () => {
    const LID = "c5432000-0000-4000-8000-0000000000aa";
    const d = mine();
    const r = await signedIn({ ...d, leads: d.leads!.map((l) => (l.id === L ? { ...l, id: LID } : l)), tasks: [] });
    const save = st(r).saveTask as unknown as (t: object) => void;
    save({ id: "task-new", subjectType: "lead", subjectId: LID, title: "Call back" });
    await tick();
    const at = server.sends.findIndex((x) => x.op.k === "task.save");
    expect(at).toBeGreaterThanOrEqual(0);
    server.sends[at]!.d.reject(new PermanentError(`lead_in_trash: ${LID}`, 409, "22023", "lead_in_trash"));
    await settle();
    await tick();
    const entry = { id: "tr1", kind: "lead", objectId: LID, label: "Spam Lead", at: new Date().toISOString(), byId: "u1" } as TrashEntry;
    server.loads.splice(0).forEach((x) => x.resolve({ ...company(), leads: company().leads, tasks: [], trash: [entry], trashedEstimates: [] }));
    await settle();
    const card = (st(r).rejectedOps as { id: string; reason?: string }[]).find((x) => x.reason === "lead_in_trash")!;
    expect(card).toBeTruthy();
    const n = server.sends.length;
    expect((st(r).resendAfterTrash as (id: string) => boolean)(card.id)).toBe(true);
    await tick();
    server.sends[n]!.d.resolve();
    await tick();
    expect(server.sends.slice(n).map((x) => x.op)).toMatchObject([{ k: "trash.restore", kind: "lead", ids: [LID] }, { k: "task.save", task: { id: "task-new", title: "Call back" } }]);
    expect((st(r).rejectedOps as { id: string }[]).some((x) => x.id === card.id)).toBe(false);
  }, 30_000);
  it("С9: a new lead for a deleted client, edited before the send — one card with both; he is back already, «Отправить снова» pressed three times sends each once, in order", async () => {
    const CID = "c5432000-0000-4000-8000-0000000000bb";
    const d0 = company();
    const client = { ...d0.customers[0]!, id: CID };
    const r = await signedIn({ customers: [client, ...d0.customers], trash: [], trashedEstimates: [] });
    const { sourceId } = d0.leads[0]!;
    const { id } = (st(r).addLead as (l: object) => { id: string })({ name: "New Lead", phone: "6265550134", city: "Pasadena", sourceId, message: "", customerId: CID });
    (st(r).updateLead as (id: string, p: object) => void)(id, { name: "New Lead, edited" });
    await tick();
    const at = server.sends.findIndex((x) => x.op.k === "lead.add");
    expect(at).toBeGreaterThanOrEqual(0);
    server.sends[at]!.d.reject(new PermanentError(`customer_in_trash: ${CID}`, 409, "22023", "customer_in_trash"));
    await settle();
    await tick();
    expect(server.sends.slice(at + 1).filter((x) => x.op.k.startsWith("lead."))).toEqual([]); // alone it would vanish: 0 rows, no error
    server.loads.splice(0).forEach((x) => x.resolve({ ...company(), customers: [client, ...d0.customers], trash: [], trashedEstimates: [] }));
    await settle();
    const cards = (st(r).rejectedOps as { id: string; reason?: string }[]).filter((x) => x.reason === "customer_in_trash");
    expect(cards).toHaveLength(1);
    const n = server.sends.length;
    const resend = st(r).resendAfterTrash as (id: string) => boolean;
    expect([resend(cards[0]!.id), resend(cards[0]!.id), resend(cards[0]!.id)]).toEqual([true, false, false]);
    for (let i = 0; i < 3; i++) {
      await tick();
      server.sends.at(-1)!.d.resolve();
    }
    expect(server.sends.slice(n).map((x) => x.op)).toMatchObject([{ k: "lead.add", id }, { k: "lead.update", id, cols: { contact_name: "New Lead, edited" } }]);
  }, 30_000);
  it("what cannot be deleted and another person's record are not touched", async () => {
    const d = company();
    const sent = d.estimates.find((e) => e.status !== "draft")!;
    const r = await signedIn(mine());
    del(r, "estimate", sent.id);
    await tick();
    expect(st(r).db.estimates.some((e) => e.id === sent.id)).toBe(true);
    expect(server.sends).toEqual([]);
  });
  it("С4: the server refuses (a visit was booked on another phone): a card with the reason, the record is back with the read", async () => {
    const r = await signedIn(mine());
    del(r);
    await tick();
    server.sends[0]!.d.reject(refuse("trash_hasDocs"));
    await settle();
    expect(st(r).rejectedOps).toMatchObject([{ kind: "trash.put", reason: "trash_hasDocs", labelKey: "c5432.rej.put", href: `/lead/${L}` }]);
    await tick();
    server.loads.splice(0).forEach((d) => d.resolve({ ...company(), ...mine() }));
    await settle();
    expect(has(r)).toBe(true);
    expect(inTrash(r)).toEqual([]);
  });
  describe("«Выбрать» (DS Б14): several leads at once", () => {
    const P = ["pack-1", "pack-2", "pack-3"];
    const pack = () => ({ leads: [...P.map((id, i) => ({ ...mine().leads![0]!, id, name: `Lead ${i + 1}` })), ...mine().leads!] });
    const put = (r: Root<{ children: null }>, ids = P) => (st(r).trashRecords as (k: string, ids: string[]) => () => void)("lead", ids);
    const left = (r: Root<{ children: null }>) => st(r).db.leads.map((l) => l.id).filter((id) => P.includes(id));
    it("one write for the pack, «Вернуть» brings all of them back and nothing is sent", async () => {
      const r = await signedIn(pack());
      const undo = put(r);
      await settle();
      expect(left(r)).toEqual([]);
      undo();
      await settle();
      expect(left(r)).toEqual(P);
      await tick();
      expect(server.sends).toEqual([]);
    });
    it("again, or an id the phone does not have: NO_UNDO, nothing in the queue", async () => {
      const r = await signedIn(pack());
      put(r);
      await settle();
      expect(put(r)).toBe(NO_UNDO);
      expect(put(r, ["nobody"])).toBe(NO_UNDO);
      await tick();
      expect(server.sends).toHaveLength(1);
    });
    it("offline: one record of the queue with all of them", async () => {
      const r = await signedIn(pack());
      put(r);
      await settle();
      const queued = [...storage.entries()].filter(([k]) => k.includes("outbox")).map(([, v]) => v).join("");
      expect(queued.match(/trash\.put/g)).toHaveLength(1);
      for (const id of P) expect(queued).toContain(id);
    });
    it("one that cannot be deleted is left out, the rest go", async () => {
      const d = pack();
      const r = await signedIn({ ...d, estimates: [{ ...company().estimates[0]!, id: "est-pack", leadId: P[1] }] });
      put(r);
      await tick();
      expect(server.sends.map((x) => x.op)).toMatchObject([{ k: "trash.put", ids: [P[0], P[2]] }]);
      expect(left(r)).toEqual([P[1]]);
    });
    it("the server refuses two of three: a card for each — its reason, its lead; the third stays deleted", async () => {
      const r = await signedIn(pack());
      put(r);
      await tick();
      server.sends[0]!.d.reject(new TrashRefusal([{ id: P[1]!, hint: "trash_hasDocs" }, { id: P[2]!, hint: "trash_noRight" }]));
      await settle();
      const cards = st(r).rejectedOps as RejectedOp[];
      expect(cards.map((x) => [x.href, x.reason])).toEqual([[`/lead/${P[1]}`, "trash_hasDocs"], [`/lead/${P[2]}`, "trash_noRight"]]);
      expect(new Set(cards.map((x) => x.id)).size).toBe(2);
      await tick();
      const trash = [{ kind: "lead", objectId: P[0], title: "Lead 1", at: new Date().toISOString() }];
      server.loads.splice(0).forEach((d) => d.resolve({ ...company(), ...pack(), leads: pack().leads.filter((l) => l.id !== P[0]), trash }));
      await settle();
      expect(left(r)).toEqual([P[1], P[2]]);
      expect(cards.map((c) => conflictLabel(st(r).db, c))).toEqual([{ key: "c5432.sel.stays", params: { who: "Lead 2" } }, { key: "c5432.sel.stays", params: { who: "Lead 3" } }]);
    });
    it("a failure of the moment is tried again; it stays — a card for each at the last try", async () => {
      const r = await signedIn(pack());
      put(r);
      for (let i = 0; i < 5; i++) {
        expect(st(r).rejectedOps).toEqual([]);
        await tick();
        server.sends[i]!.d.reject(new TrashRefusal([{ id: P[0]!, hint: "trash_hasDocs" }, { id: P[1]!, hint: "trash_refused" }]));
        await settle();
      }
      expect((st(r).rejectedOps as RejectedOp[]).map((x) => x.href)).toEqual([`/lead/${P[0]}`, `/lead/${P[1]}`]);
    }, 30_000);
    it("the second part of a long pack refused whole: the names of the first stay, one card for the rest", async () => {
      const r = await signedIn(pack());
      put(r);
      await tick();
      server.sends[0]!.d.reject(new TrashRefusal([{ id: P[0]!, hint: "trash_hasDocs" }], [P[1]!, P[2]!], refuse("trash_noRight") as PermanentError));
      await settle();
      expect((st(r).rejectedOps as RejectedOp[]).map((x) => [x.href, x.reason])).toEqual([[`/lead/${P[0]}`, "trash_hasDocs"], ["/leads", "trash_noRight"]]);
    });
    it("the pack refused whole: one card, it opens the list", async () => {
      const r = await signedIn(pack());
      put(r);
      await tick();
      server.sends[0]!.d.reject(refuse("trash_noRight"));
      await settle();
      expect(st(r).rejectedOps).toMatchObject([{ kind: "trash.put", href: "/leads" }]);
    });
  });
  it("offline: the deletion waits in the queue and stands after a restart", async () => {
    const r = await signedIn(mine());
    del(r);
    await settle();
    const queued = [...storage.entries()].filter(([k]) => k.includes("outbox")).map(([, v]) => v).join("");
    expect(queued).toContain("trash.put");
    expect(queued).toContain(L);
  });
  it("an expense", async () => {
    const x = { ...company().expenses[0]!, id: "exp-5432", memberId: "u1" } as Expense;
    const r = await signedIn({ ...mine(), expenses: [x, ...company().expenses] });
    del(r, "expense", x.id);
    await settle();
    expect(st(r).db.expenses.some((y) => y.id === x.id)).toBe(false);
    expect(st(r).db.trash).toMatchObject([{ kind: "expense", amountCents: x.amountCents }]);
  });
});

describe("unit:trashStore — what goes to the card of a refused new record (laterOfRecord)", () => {
  const id = (n: number) => `c5432000-0000-4000-8000-00000000000${n}`;
  const q = (...ops: object[]) => ops.map((op, i) => ({ id: `q${i}`, op: op as Op, tries: 0, ...((op as { k: string }).k.endsWith(".save") ? { made: [id(1)] } : {}) }));
  const who = { userId: "u1", companyId: "c1" };
  const later = (items: ReturnType<typeof q>, of = 0) => laterOfRecord(items as never, items[of] as never, who).map((x) => x.op.k);
  it("the same lead, estimate or task, only what came after it; another record stays in the queue", () => {
    expect(later(q({ k: "lead.touch", leadId: id(1) }, { k: "lead.add", id: id(1) }, { k: "lead.update", id: id(1) }, { k: "lead.update", id: id(2) }, { k: "lead.close", leadId: id(1) }, { k: "lead.contactRemove", id: id(1) }), 1)).toEqual(["lead.update", "lead.close"]);
    expect(later(q({ k: "estimate.save", id: id(1) }, { k: "estimate.send", id: id(1) }, { k: "task.save", task: { id: id(3) } }))).toEqual(["estimate.send"]);
    expect(later(q({ k: "task.save", task: { id: id(1) } }, { k: "task.save", task: { id: id(1), doneAt: "x" } }))).toEqual(["task.save"]);
  });
  it("a change of a record that is on the server takes nothing with it", () => {
    expect(later(q({ k: "lead.link", leadId: id(1) }, { k: "lead.update", id: id(1) }))).toEqual([]);
  });
  it("a deposit among them is said on the card with its sum", () => {
    const items = q({ k: "estimate.save", id: id(1) }, { k: "estimate.deposit", id: id(1), depositCents: 50000 });
    const card = { id: "x", again: { parent: { kind: "customer", id: id(2) }, op: items[0]!.op } } as unknown as RejectedOp;
    expect(withLaterOfRecord(card, items.slice(1) as never)).toMatchObject({ amountCents: 50000, again: { rest: [{ k: "estimate.deposit" }] } });
  });
});
