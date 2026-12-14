/**
 * #2437 А (К1): the company's markup on materials — pure rules (data/companyMarkup.ts) and the store's two actions:
 * «apply the company's markup to N materials without one» in one step with «Вернуть», and the company's number that every
 * item «as the company» follows. The server's side: supabase/tests/core_rls.sql T650–T665.
 * Harness as test/checklistStore.test.ts (step 14 CH1b (docs/specs/08 §10.1, §11.3): the checklist mutations of the store. Locally at once (offline); in the
 * cloud a tick is one row's update (chk.item.set), never the whole list; a photo item's photo goes out FIRST — the
 * server takes only a photo of the visit on an item (migration 20261108140000), so the item's op waits behind it.
 * React's hooks: test/support/miniReact.ts; the server (repo, ops), the sign-in and AsyncStorage are stand-ins.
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
type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void };
const deferred = <T,>(): Deferred<T> => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((a) => (resolve = a));
  return { promise, resolve };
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
import type { CatalogItem, DB } from "../src/data/types";
import { companyMarkupBps, followCompanyMarkup, markupCandidates, ownMarkupOnSave, withCompanyMarkup } from "../src/data/companyMarkup";

type Value = {
  db: DB;
  applyCompanyMarkup: (ids?: string[]) => { n: number; undo: () => unknown };
  setCompanyMaterialMarkup: (bps: number) => () => unknown;
  setItemMarkupFromCompany: (id: string, on: boolean, bps?: number) => () => unknown;
};
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
const tick = async () => {
  await wait(1700); // the outbox tick
  await settle();
};
let root: Root<P> | null = null;

const BARE = "00000000-0000-4000-8000-00000000b001";
const OWN = "00000000-0000-4000-8000-00000000b002";
const LABOR = "00000000-0000-4000-8000-00000000b003";
const NOCOST = "00000000-0000-4000-8000-00000000b004";
const ITEMS: CatalogItem[] = [
  { id: BARE, kind: "material", name: "Coil", unit: "ft", priceCents: 1000, costCents: 1000, vendorTaxBps: 0, priceFromCost: true },
  { id: OWN, kind: "material", name: "Hanger", unit: "ea", priceCents: 1100, costCents: 1000, vendorTaxBps: 0, markupBps: 1000, priceFromCost: true },
  { id: LABOR, kind: "labor", name: "Install", unit: "hr", priceCents: 5000 },
  { id: NOCOST, kind: "material", name: "Caulk", unit: "ea", priceCents: 700 },
];
const item = (r: Root<P>, id: string) => valueOf(r).db.catalog.find((x) => x.id === id)!;

async function signedIn(over: Partial<DB> = {}, role = "owner"): Promise<Root<P>> {
  Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role, companyName: "Co" } });
  const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
  await settle();
  const db = makeSeed();
  server.loads.splice(0).forEach((d) => d.resolve({ ...db, me: "u1", catalog: ITEMS, costsVisible: true, ...over }));
  await settle();
  expect((valueOf(r) as unknown as { mode: string }).mode).toBe("cloud");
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

describe("unit:companyMarkup — the rules", () => {
  it("the default is 15 %; the company's own number wins", () => {
    expect(companyMarkupBps(undefined)).toBe(1500);
    expect(companyMarkupBps({ materialMarkupBps: 2000 })).toBe(2000);
  });
  it("candidates: materials with a cost and no markup — not labor, not an own markup, not without a cost", () => {
    expect(markupCandidates(ITEMS).map((x) => x.id)).toEqual([BARE]);
  });
  it("«as the company»: $10.00 at 15 % = $11.50; labor untouched", () => {
    expect(withCompanyMarkup(ITEMS[0]!, 1500)).toMatchObject({ markupFromCompany: true, markupBps: 1500, priceCents: 1150 });
    expect(withCompanyMarkup(ITEMS[2]!, 1500)).toBe(ITEMS[2]);
  });
  it("a card save with another markup than the company's drops the flag (as the server's t14); an echo keeps it", () => {
    const flagged = withCompanyMarkup(ITEMS[0]!, 1500);
    expect(ownMarkupOnSave(flagged, { ...flagged, markupBps: 3000 }, 1500).markupFromCompany).toBeUndefined();
    expect(ownMarkupOnSave(flagged, { ...flagged, name: "Coil 2" }, 1500).markupFromCompany).toBe(true);
    expect(ownMarkupOnSave(flagged, { ...flagged, markupBps: 2000 }, 2000).markupFromCompany).toBe(true);
  });
  it("the number changes: only items «as the company» follow", () => {
    const after = followCompanyMarkup([withCompanyMarkup(ITEMS[0]!, 1500), ITEMS[1]!], 2000);
    expect(after.map((x) => x.priceCents)).toEqual([1200, 1100]);
  });
});

describe("unit:companyMarkup — the store", () => {
  it("apply to N: one step, one op, and «Вернуть» takes it all back before it goes", async () => {
    const r = await signedIn();
    const { n, undo } = valueOf(r).applyCompanyMarkup();
    await settle();
    expect(n).toBe(1);
    expect(item(r, BARE)).toMatchObject({ markupFromCompany: true, markupBps: 1500, priceCents: 1150 });
    expect(item(r, OWN).markupFromCompany).toBeUndefined();
    undo();
    await settle();
    expect(item(r, BARE)).toEqual(ITEMS[0]);
    await tick();
    expect(server.sends.map((s) => s.op.k)).toEqual([]);
  });
  it("apply to N goes to the server as one call with the ids", async () => {
    const r = await signedIn();
    valueOf(r).applyCompanyMarkup();
    await settle();
    await tick();
    expect(server.sends.map((s) => s.op)).toEqual([{ k: "catalog.markupFromCompany", ids: [BARE], on: true, markupBps: null, onlyWithoutMarkup: true }]);
  });
  it("nothing to apply, or no right to our costs: nothing changes", async () => {
    const r = await signedIn({ costsVisible: false });
    expect(valueOf(r).applyCompanyMarkup().n).toBe(0);
    expect(item(r, BARE)).toEqual(ITEMS[0]);
  });
  it("the company's number: the director changes it, items «as the company» follow, own ones stay", async () => {
    const r = await signedIn();
    valueOf(r).applyCompanyMarkup();
    await settle();
    valueOf(r).setCompanyMaterialMarkup(2000);
    await settle();
    expect(valueOf(r).db.company?.materialMarkupBps).toBe(2000);
    expect(item(r, BARE).priceCents).toBe(1200);
    expect(item(r, OWN).priceCents).toBe(1100);
    await tick();
    expect(server.sends.map((s) => s.op.k)).toEqual(["catalog.markupFromCompany"]);
    server.sends[0]!.d.resolve();
    await tick();
    expect(server.sends.map((s) => s.op)).toEqual([expect.objectContaining({ k: "catalog.markupFromCompany" }), { k: "company.materialMarkup", bps: 2000 }]);
  });
  it("a bad number is never queued", async () => {
    const r = await signedIn();
    valueOf(r).setCompanyMaterialMarkup(-1);
    valueOf(r).setCompanyMaterialMarkup(100001);
    valueOf(r).setCompanyMaterialMarkup(12.5);
    await settle();
    await tick();
    expect(server.sends).toEqual([]);
  });
  // #2437 Б: the card's «как у компании / своя»
  it("the card: «как у компании» on one material — its price follows, one op with that id", async () => {
    const r = await signedIn();
    valueOf(r).setItemMarkupFromCompany(OWN, true);
    await settle();
    expect(item(r, OWN)).toMatchObject({ markupFromCompany: true, markupBps: 1500, priceCents: 1150 });
    await tick();
    expect(server.sends.map((s) => s.op)).toEqual([{ k: "catalog.markupFromCompany", ids: [OWN], on: true, markupBps: null }]);
  });
  it("the card: «своя» with the company's own number stays own (the flag off on the server too)", async () => {
    const r = await signedIn();
    valueOf(r).setItemMarkupFromCompany(BARE, true);
    await settle();
    valueOf(r).setItemMarkupFromCompany(BARE, false, 1500);
    await settle();
    expect(item(r, BARE).markupFromCompany).toBeUndefined();
    expect(item(r, BARE)).toMatchObject({ markupBps: 1500, priceCents: 1150 });
    await tick();
    server.sends[0]!.d.resolve();
    await tick();
    expect(server.sends.map((s) => s.op)[1]).toEqual({ k: "catalog.markupFromCompany", ids: [BARE], on: false, markupBps: 1500 });
  });
  it("the card: labor, no right to our costs, a bad number or nothing to change — nothing queued", async () => {
    const r = await signedIn();
    valueOf(r).setItemMarkupFromCompany(LABOR, true);
    valueOf(r).setItemMarkupFromCompany(OWN, false, 1000);
    valueOf(r).setItemMarkupFromCompany(OWN, false, -5);
    await settle();
    await tick();
    expect(server.sends).toEqual([]);
    const r2 = await signedIn({ costsVisible: false });
    valueOf(r2).setItemMarkupFromCompany(BARE, true);
    await settle();
    expect(item(r2, BARE)).toEqual(ITEMS[0]);
  });
  it("the card: «Вернуть» before it goes — the item as it was, nothing sent", async () => {
    const r = await signedIn();
    const undo = valueOf(r).setItemMarkupFromCompany(OWN, true);
    await settle();
    undo();
    await settle();
    expect(item(r, OWN)).toEqual(ITEMS[1]);
    await tick();
    expect(server.sends).toEqual([]);
  });
});

describe("unit:companyMarkup — #4376: the items Gutters makes take the company's markup (#4370 п.4)", () => {
  // an item «Создать позиции» makes: the price list's cost ($1.68 a foot), no tax, markup 0 — the client's price was the cost
  const COIL5 = "00000000-0000-4000-8000-00000000b005";
  const made: CatalogItem = { id: COIL5, kind: "material", name: "5″ K-Style Gutter", unit: "ft", priceCents: 168, costCents: 168, vendorTaxBps: 0, markupBps: 0 };
  const INSTALL = "00000000-0000-4000-8000-00000000b006";
  const labor: CatalogItem = { id: INSTALL, kind: "labor", name: "Монтаж gutter", unit: "ft", priceCents: 300 };
  type MakeValue = Value & import("../src/modules/gutters/prices").MakeItemsStore;
  const mv = (r: Root<P>) => valueOf(r) as unknown as MakeValue;

  it("made at the company's 15 %: $1.68 → $1.93 (cost × 1.15, the engine's rounding); labor as it is; one «Вернуть» takes both back", async () => {
    const { makeItems } = await import("../src/modules/gutters/prices");
    const { catalogPrice } = await import("@octo/estimating-engine");
    const r = await signedIn();
    const undo = makeItems(mv(r), [made, labor]);
    await settle();
    expect(item(r, COIL5)).toMatchObject({ markupFromCompany: true, markupBps: 1500, costCents: 168, priceCents: catalogPrice(168, 0, 1500) });
    expect(item(r, COIL5).priceCents).toBeGreaterThan(168);
    expect(item(r, INSTALL)).toMatchObject({ priceCents: 300 });
    expect(item(r, INSTALL).markupFromCompany).toBeUndefined();
    // what was there before is not touched (its own markup 0 stays the person's choice)
    expect(item(r, BARE)).toEqual(ITEMS[0]);
    undo();
    await settle();
    expect(valueOf(r).db.catalog.some((x) => x.id === COIL5 || x.id === INSTALL)).toBe(false);
    await tick();
    expect(server.sends).toEqual([]);
  });

  it("to the server: the items first, then one markup call with the new materials' ids only", async () => {
    const { makeItems } = await import("../src/modules/gutters/prices");
    const r = await signedIn();
    makeItems(mv(r), [made, labor]);
    await settle();
    await tick();
    const kinds = () => server.sends.map((s) => s.op.k);
    // one op at a time: let each go
    for (let i = 0; i < 4 && server.sends.length; i++) {
      server.sends[server.sends.length - 1]!.d.resolve();
      await tick();
    }
    expect(kinds()).toEqual(["catalog.save", "catalog.save", "catalog.markupFromCompany"]);
    expect(server.sends[2]!.op).toEqual({ k: "catalog.markupFromCompany", ids: [COIL5], on: true, markupBps: null, onlyWithoutMarkup: true });
  }, 20000);

  it("who does not see our costs: the items are made, the markup is the office's (nothing more is sent)", async () => {
    const { makeItems } = await import("../src/modules/gutters/prices");
    const r = await signedIn({ costsVisible: false });
    makeItems(mv(r), [made]);
    await settle();
    expect(item(r, COIL5)?.markupFromCompany).toBeUndefined();
  });
});
