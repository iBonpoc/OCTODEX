/**
 * unit:answerNeedStore — #5318: the store's answer «по заказу / по чертежу»: kept at once, the draft follows, sent as one job.material,
 * «Вернуть» takes it back. Harness as test/purchaseOrdersStore.test.ts.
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
const server = { loads: [] as Deferred<unknown>[], sends: [] as { op: { k: string } & Record<string, unknown>; d: Deferred<unknown> }[] };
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
    const d = deferred<unknown>();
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
import { computeGutterParts } from "@octo/estimating-engine";
import { StoreProvider } from "../src/data/store";
import { makeSeed } from "../src/data/seed";
import type { CatalogItem, ChangeOrder, ChangeOrderLine, DB, Estimate, Job } from "../src/data/types";
import { fromElements } from "../src/modules/gutters/canvas/model";
import { linesFromParts } from "../src/modules/gutters/estimate";
import { toMeasurement } from "../src/modules/gutters/geometry";
import { matchKey, missingItems, partName } from "../src/modules/gutters/prices";
import { readRules, rulesOfVersion } from "../src/modules/gutters/settings";
import { tFor } from "../src/i18n/translate";
import gutters from "../src/modules/gutters/module";
import { registerModule } from "../src/modules/registry";

// Metro finds the modules itself; vitest is told
registerModule(gutters);

const en = tFor("en");
/** runs one after another round outside corners, a downspout on the first */
type Draw = { runs: number[]; color?: string; colors?: string[]; ds?: number };
const elementsOf = ({ runs, colors, ds = 1 }: Draw, id = "m1") => {
  let x = 0, y = 0;
  const rs = runs.map((ft, i) => {
    const a = [x, y];
    if (i % 2) y += ft * 12; else x += ft * 12;
    return { id: `${id}r${i}`, measurementId: id, kind: "run", geom: { a, b: [x, y] }, attrs: { story: 1, finish: "painted", color: colors?.[i] ?? "white" } };
  });
  return [...rs, ...Array.from({ length: ds }, (_, i) => ({ id: `${id}d${i}`, measurementId: id, kind: "downspout", geom: { runId: `${id}r0`, atIn: 24 + i * 60 }, attrs: { shape: "rect", size: "2x3", dsStyle: "plain", material: "aluminum", finish: "painted", color: "white", bottom: { kind: "none" } } }))] as never[];
};
const partsOf = (d: Draw, id = "m1") => computeGutterParts(toMeasurement(fromElements(elementsOf(d, id)), { method: readRules(undefined).corner }), rulesOfVersion(undefined, undefined)).parts;
const billed = (d: Draw) => partsOf(d).filter((p) => p.kind !== "labor" && p.use !== "purchase");
const START: Draw = { runs: [34, 22] };
const catalog: CatalogItem[] = missingItems("co", [START, { runs: [34, 22, 10], ds: 2, colors: ["white", "brown", "white"] }].flatMap(billed).filter((p, i, a) => a.findIndex((q) => matchKey(q) === matchKey(p)) === i).map((part) => ({ key: matchKey(part), part })), [], (p) => partName(en, p))
  .map((c) => ({ ...c, priceCents: 100, supplierId: "s1" }));
const itemOfPart = (part: string) => catalog.find((c) => c.attributes?.part === part)!;
const GUTTER = itemOfPart("gutter"), HANGER = itemOfPart("hanger"), CAP = itemOfPart("end_cap");

let n = 0;
type Line = ReturnType<typeof linesFromParts>[number];
const lineOf = (d: Draw, id = "m1") => linesFromParts(partsOf(d, id), catalog, (p) => partName(en, p), () => `l${n++}`, "rev", id, "t", undefined);
function company(signed: Draw = START, over: { drawn?: Draw; lines?: Line[]; elements?: never[]; addonIds?: string[] } = {}): DB {
  const db = makeSeed();
  const lines = over.lines ?? lineOf(signed);
  return {
    ...db, catalog, purchaseOrders: [], jobMaterials: [], changeOrders: [],
    company: { ...db.company!, modules: { ...db.company!.modules, gutters: { ...db.company!.modules?.gutters, settings: {}, enabled: true, unlimited: true, rowVersion: 0 } } },
    estimates: [{ ...(db.estimates[0] as Estimate), id: "eM", status: "approved", doc: { settings: {} as never, options: [{ id: "o", name: "O", lines }] }, approval: { optionId: "o", addonIds: over.addonIds ?? [] } } as unknown as Estimate],
    jobs: [{ ...(db.jobs[0] as Job), id: "jM", estimateId: "eM" }],
    moduleData: { ...db.moduleData, gutters: { elements: over.elements ?? elementsOf(over.drawn ?? signed) } },
  } as DB;
}
const cl = (it: CatalogItem, quantity: string, over: Partial<ChangeOrderLine> = {}): ChangeOrderLine => ({ id: `c${n++}`, name: it.name, quantity, unitPriceCents: 193, taxable: true, item: { id: it.id, unit: it.unit }, ...over });
const co = (lines: ChangeOrderLine[], status: ChangeOrder["status"] = "approved", over: Partial<ChangeOrder> = {}): ChangeOrder => ({ id: `co${n++}`, jobId: "jM", lines, amountCents: 1, taxCents: 0, status, ...over });
const agreed = (db: DB, ...cos: ChangeOrder[]): DB => ({ ...db, changeOrders: [...(db.changeOrders ?? []), ...cos] });

type Value = {
  db: DB;
  mode: string;
  makeJobOrders: (jobId: string) => { ids: string[] };
  jobOrderPlan: (jobId: string) => { rows: { item: CatalogItem; need: string; two?: { order: string; measured: string; by?: string } }[] };
  answerNeed: (jobId: string, what: { catalogItemId: string; variant?: { attr: string; value: string } }, by: "order" | "measured") => { ok: true; undo: () => boolean | undefined } | { ok: false; reason: string };
};
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
let root: Root<P> | null = null;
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

async function signedIn(db: DB): Promise<Root<P>> {
  Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role: "owner", companyName: "Co" } });
  const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
  await settle();
  server.loads.splice(0).forEach((d) => d.resolve({ ...db, me: "u1", costsVisible: true }));
  await settle();
  expect(valueOf(r).mode).toBe("cloud");
  return r;
}

describe("unit:answerNeedStore", () => {
  it("+20′ agreed with +10′ drawn: two numbers; the answer is kept, the draft follows, «Вернуть» takes it back", async () => {
    const signed = company(START);
    const base = company(START, { drawn: { runs: [34, 32] } });
    const db = { ...base, estimates: signed.estimates.map((e) => e), changeOrders: [co([cl(GUTTER, "20")])] };
    const r = await signedIn({ ...db, estimates: signed.estimates });
    const row = () => valueOf(r).jobOrderPlan("jM").rows.find((x) => x.item.id === GUTTER.id)!;
    const two = row().two!;
    expect(Number(two.order) - Number(two.measured)).toBe(10);
    expect(two.by).toBeUndefined();
    valueOf(r).makeJobOrders("jM");
    await settle();
    const bom = () => Number((valueOf(r).db.purchaseOrders ?? []).flatMap((o) => o.lines).find((l) => l.catalogItemId === GUTTER.id)!.bomQty);
    expect(bom()).toBe(Number(two.order));
    const x = row() as { item: CatalogItem; variant?: { attr: string; value: string } };
    const res = valueOf(r).answerNeed("jM", { catalogItemId: GUTTER.id, ...(x.variant ? { variant: x.variant } : {}) }, "measured");
    if (!res.ok) throw new Error(res.reason);
    await settle();
    expect(row()).toMatchObject({ need: two.measured, two: { by: "measured" } });
    expect(bom()).toBe(Number(two.measured));
    expect(valueOf(r).db.jobMaterials![0]!.pick).toEqual({ order: two.order, measured: two.measured, by: "measured" });
    expect(res.undo()).toBe(true);
    await settle();
    expect(row().two!.by).toBeUndefined();
    expect(bom()).toBe(Number(two.order));
  });
});
