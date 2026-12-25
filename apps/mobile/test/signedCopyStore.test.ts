/**
 * unit:signedCopyStore — #5330: store.signedCopyLink in the cloud, on the provider itself. It waits for the signature to leave
 * the «Отменить» window by itself (never forces it), says `stuck`, gives no link for another client or an undone signature, and
 * without network (or on an old database) hands out the link the phone already has.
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
vi.mock("@/cloud/auth", () => {
  const auth = { ready: true, session: {}, userId: "u1", company: { companyId: "c1", role: "owner", companyName: "Co" } };
  return { useAuth: () => auth };
});
const server = { loads: [] as ((db: unknown) => void)[], sends: 0 };
vi.mock("@/cloud/repo", async (orig) => ({ ...(await orig<object>()), loadCompanyDB: () => new Promise((r) => server.loads.push(r)) }));
vi.mock("@/cloud/ops", async (orig) => ({
  ...(await orig<object>()),
  applyOp: async () => void (server.sends += 1),
  renewSession: async () => {},
  estimateBaseNow: async () => null,
  estimateBaseAfter: async () => null,
}));
/** the «Отменить» window of these tests */
const WINDOW = 700;
vi.mock("@/cloud/outboxTiming", () => ({ SEND_AFTER_MS: 700, readyToSend: (i: { at: string }, now: number) => now - new Date(i.at).getTime() >= 700 }));
vi.mock("@/data/appActive", () => ({ onAppActive: () => () => {}, onAppLeave: () => () => {} }));
const rpc = vi.fn();
vi.mock("@/cloud/signedCopyLink", () => ({ signedCopyLinkRpc: (...a: unknown[]) => rpc(...a) }));

import { render, settle, type Root } from "./support/miniReact";
import { StoreProvider } from "../src/data/store";
import { makeSeed } from "../src/data/seed";
import type { DB } from "../src/data/types";
import type { SignedCopyLink, SignedDoc } from "../src/cloud/signedCopyLink";

type Value = {
  db: DB;
  queue: { at: string }[];
  refresh: () => Promise<void>;
  setOnline: (v: boolean) => number;
  approveEstimate: (id: string, a: { optionId: string; addonIds: string[]; signerName: string; signature: string; channel: "on_site" }, seen: string) => () => void;
  signedCopyLink: (doc: SignedDoc, seen: string) => Promise<SignedCopyLink>;
};
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
let root: Root<P> | null = null;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const LOCAL = "local0token000000000000000000000";
const SERVER = "server0token00000000000000000000";
// the queue knows an estimate by a uuid, as the cloud does
const E = "11111111-1111-4111-8111-111111111111";
const DOC: SignedDoc = { kind: "estimate", id: E };

function signedDb(over: Record<string, unknown> = {}): DB {
  const db = makeSeed();
  db.estimates = db.estimates.map((e) =>
    e.id === "e6" ? { ...e, id: E, status: "approved", token: LOCAL, linkRevokedAt: undefined, approval: { ...(e.approval ?? {}), signerName: "Ann", at: "2026-01-01T12:00:00.000Z" } as never, ...over } : e,
  );
  return db;
}
const CLIENT = () => makeSeed().estimates.find((e) => e.id === "e6")!.customerId;

/** the client signs on this phone — a real change of the queue */
async function sign(r: Root<P>) {
  const optionId = valueOf(r).db.estimates.find((e) => e.id === E)!.doc!.options[0]!.id;
  valueOf(r).approveEstimate(E, { optionId, addonIds: [], signerName: "Ann", signature: "M0 0L9 9 20 20", channel: "on_site" }, CLIENT());
  await settle();
}
const UNSIGNED = { status: "sent", approval: undefined };
async function start(db: DB, op?: { stuck?: true }) {
  if (op) storage.set("octo.outbox.v1", JSON.stringify([{ id: "o1", op: { k: "estimate.sign", id: E, customerId: CLIENT(), signature: "M0 0L9 9" }, at: new Date().toISOString(), tries: 0, ...op }]));
  const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
  await settle();
  server.loads[0]!(db);
  await settle();
  return r;
}

beforeEach(() => {
  storage.clear();
  server.loads.length = 0;
  server.sends = 0;
  rpc.mockReset();
  rpc.mockResolvedValue({ ok: true, token: SERVER });
});
afterEach(() => {
  root?.unmount();
  root = null;
});

describe("unit:signedCopyStore — the queue first", () => {
  it("waits for the «Отменить» window to close by itself: the signature is not forced out", { timeout: 15_000 }, async () => {
    const r = await start(signedDb(UNSIGNED));
    await sign(r);
    expect(valueOf(r).queue).toHaveLength(1);
    const at = valueOf(r).queue[0]!.at;
    const got = valueOf(r).signedCopyLink(DOC, CLIENT());
    await wait(WINDOW / 2);
    expect(server.sends).toBe(0);
    expect(rpc).not.toHaveBeenCalled();
    expect(valueOf(r).queue[0]?.at).toBe(at);
    expect(await got).toEqual({ ok: true, token: SERVER });
    expect(server.sends).toBe(1);
  });
  it("a stuck change — said at once, the server is not asked", async () => {
    const r = await start(signedDb(), { stuck: true });
    expect(await valueOf(r).signedCopyLink(DOC, CLIENT())).toEqual({ ok: false, reason: "stuck" });
    expect(rpc).not.toHaveBeenCalled();
  });
  it("the signature undone — «unsigned», no link", async () => {
    const r = await start(signedDb({ status: "sent", approval: undefined }));
    expect(await valueOf(r).signedCopyLink(DOC, CLIENT())).toEqual({ ok: false, reason: "unsigned" });
    expect(rpc).not.toHaveBeenCalled();
  });
  it("the client changed while the server was answering — no link", async () => {
    const r = await start(signedDb());
    let answer!: (l: SignedCopyLink) => void;
    rpc.mockReturnValue(new Promise((res) => (answer = res)));
    const got = valueOf(r).signedCopyLink(DOC, CLIENT());
    await settle();
    void valueOf(r).refresh();
    await settle();
    server.loads[1]!(signedDb({ customerId: "c1" }));
    await settle();
    answer({ ok: true, token: SERVER });
    expect(await got).toEqual({ ok: false, reason: "client_changed" });
  });
});

describe("unit:signedCopyStore — the link the phone has", () => {
  it("no network, nothing queued — the local link", async () => {
    const r = await start(signedDb());
    valueOf(r).setOnline(false);
    await settle();
    expect(await valueOf(r).signedCopyLink(DOC, CLIENT())).toEqual({ ok: true, token: LOCAL });
  });
  it("an old database without the function — the local link; another server refusal — none", async () => {
    const r = await start(signedDb());
    rpc.mockResolvedValueOnce({ ok: false, reason: "server", noFunction: true });
    expect(await valueOf(r).signedCopyLink(DOC, CLIENT())).toEqual({ ok: true, token: LOCAL });
    rpc.mockResolvedValueOnce({ ok: false, reason: "server" });
    expect(await valueOf(r).signedCopyLink(DOC, CLIENT())).toEqual({ ok: false, reason: "server" });
  });
  it("never after «another client» or null", async () => {
    const r = await start(signedDb());
    for (const reason of ["client_changed", "none"] as const) {
      rpc.mockResolvedValueOnce({ ok: false, reason });
      expect(await valueOf(r).signedCopyLink(DOC, CLIENT())).toEqual({ ok: false, reason });
    }
  });
  it("no network but the signature still on the phone, or the link revoked — none", async () => {
    let r = await start(signedDb(UNSIGNED));
    await sign(r);
    valueOf(r).setOnline(false);
    await settle();
    expect(await valueOf(r).signedCopyLink(DOC, CLIENT())).toEqual({ ok: false, reason: "offline" });
    r.unmount();
    storage.clear();
    server.loads.length = 0;
    r = await start(signedDb({ linkRevokedAt: "2026-01-02T00:00:00.000Z" }));
    valueOf(r).setOnline(false);
    await settle();
    expect(await valueOf(r).signedCopyLink(DOC, CLIENT())).toEqual({ ok: false, reason: "offline" });
  });
});
