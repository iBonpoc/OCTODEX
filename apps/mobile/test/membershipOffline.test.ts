/**
 * unit:membershipOffline (#5370) — AuthProvider without the server's answer: a signed-in person opens their company kept on this phone,
 * never «no company» (the store's demo); none kept — `noAnswer`; a token that is over without the network is not a sign-out.
 * miniReact runs the provider; the server and supabase-js are stand-ins answered by hand (as membershipAuth.test.ts).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react", () => import("./support/miniReact"));
vi.mock("react/jsx-runtime", () => import("./support/miniReact"));
vi.mock("react/jsx-dev-runtime", () => import("./support/miniReact"));
vi.mock("react-native", () => ({ Platform: { OS: "web" }, AppState: { addEventListener: () => ({ remove: () => {} }) } }));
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
// the protected store is the web's here (react-native itself is not loaded in node)
vi.mock("@/cloud/sessionStore", async (real) => ({ ...(await real<object>()), sessionStore: { getItem: async (k: string) => { if (store.locked) throw new Error("locked"); return storage.get(k) ?? null; } } }));
/** iOS before the first unlock: the protected store refuses the read */
const store = { locked: false };
const KEY = "sb-test-auth-token";
type Answer = { data: unknown; error: unknown };
const srv = {
  /** the answer of the memberships; null — the server is silent */
  answer: null as Answer | null,
  waiting: [] as ((a: Answer) => void)[],
  /** the token is over and there is no network to renew it */
  over: false,
  /** the token is over and the server refuses to renew it (400 / 403): supabase-js takes the sign-in out and says SIGNED_OUT */
  refused: false,
  /** the renewal of the token hangs: supabase-js answers nobody about the sign-in until it ends */
  stuck: false,
  on: (() => {}) as (e: string, s: unknown) => void,
  signOuts: 0,
};
const stored = () => JSON.parse(storage.get(KEY) ?? "null") as { user: { id: string } } | null;
const query = () => {
  const q: Record<string, unknown> = {};
  for (const k of ["select", "eq", "is", "maybeSingle", "update"]) q[k] = () => q;
  q.then = (ok: (a: Answer) => unknown) => (srv.answer ? Promise.resolve(srv.answer) : new Promise<Answer>((r) => srv.waiting.push(r))).then(ok);
  return q;
};
vi.mock("@/cloud/client", () => ({
  supabase: {
    auth: {
      storageKey: "sb-test-auth-token",
      getSession: async () => {
        if (srv.stuck) await new Promise(() => {});
        if (srv.refused && storage.has("sb-test-auth-token")) {
          await new Promise((r) => setTimeout(r, 5)); // the round trip
          storage.delete("sb-test-auth-token");
          srv.on("SIGNED_OUT", null);
        }
        return { data: { session: srv.over ? null : stored() }, error: srv.over ? { name: "AuthRetryableFetchError" } : null };
      },
      // supabase-js: with the token over and no network the sign-in is kept, no event
      signOut: async () => {
        srv.signOuts += 1;
        if (srv.over) return { error: { name: "AuthRetryableFetchError" } };
        storage.delete(KEY);
        srv.on("SIGNED_OUT", null);
        return { error: null };
      },
      onAuthStateChange: (cb: (e: string, s: unknown) => void) => ((srv.on = cb), { data: { subscription: { unsubscribe: () => {} } } }),
    },
    from: () => query(),
    rpc: () => Promise.resolve({ data: [], error: null }),
  },
}));
vi.mock("@/cloud/legal", () => ({ acceptLegal: async () => ({}), legalStatus: async () => ({ ok: true }) }));
vi.mock("@/cloud/account", () => ({ finishDeletion: async () => {}, profileDeleted: async () => null, wipeIfPending: async () => {}, forgetSession: async () => void storage.delete(KEY) }));
const photos = { seen: 0, signed: 0 };
vi.mock("@/cloud/seenPhotos", () => ({ forgetSeenPhotos: () => void (photos.seen += 1) }));
vi.mock("@/cloud/signedPhotos", () => ({ forgetSignedPhotos: () => void (photos.signed += 1) }));
vi.mock("@/features/pushNative", () => ({ forgetThisPhone: async () => {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://x" }));

import { render, settle, type Root } from "./support/miniReact";
import { motion } from "@octo/design-tokens";
import { AuthProvider, forgetAuthMemory, KNOWN_AFTER_MS } from "../src/cloud/auth";
import { lastCompanyKey, type Membership } from "../src/cloud/membershipSync";
import { savedCompaniesKey } from "../src/cloud/savedCompanies";

interface V {
  ready: boolean;
  session: { user: { id: string } } | null;
  company: Membership | null;
  memberships: Membership[];
  membershipsFor: string | null;
  noAnswer: boolean;
  companyState: string;
  askAgain: () => Promise<string>;
  signOut: () => Promise<void>;
}
type P = { children: null };
let root: Root<P> | null = null;
const v = () => (root!.out as { props: { value: V } }).props.value;
const FAILED: Answer = { data: null, error: { message: "TypeError: Failed to fetch" } };
const DOWN: Answer = { data: null, error: { message: "Service Unavailable", code: "" } };
const yes = (...cs: [string, string][]): Answer => ({ data: cs.map(([c, role]) => ({ company_id: c, role, status: "active", companies: { name: c } })), error: null });
const signedAs = (id: string) => storage.set(KEY, JSON.stringify({ access_token: "a", refresh_token: "r", expires_at: srv.over ? 1 : 9e9, user: { id, email: "a@b.c" } }));
const copy = (me: string, role = "owner") => JSON.stringify({ day: "cloud", role, db: { me, visits: [], expenses: [], company: { name: "Kept Co" } } });
/** the list of `me`'s companies, each with its copy here */
const known = (...cs: [string, string][]) => {
  storage.set(savedCompaniesKey(me), saved(...cs));
  for (const [c, role] of cs) if (!storage.has(`octo.cloud.v1.${c}.${me}`)) storage.set(`octo.cloud.v1.${c}.${me}`, copy(me, role));
};
const saved = (...cs: [string, string][]) => JSON.stringify(cs.map(([companyId, role]) => ({ companyId, companyName: companyId, role })));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const open = async () => {
  root = render(AuthProvider as (p: P) => unknown, { children: null });
  await settle();
  await wait(20);
  await settle();
};
/** each test its own person: a wipe of the one before (a pass a second) may still run */
let n = 0;
let me = "";
beforeEach(() => {
  root?.unmount();
  storage.clear();
  Object.assign(srv, { answer: FAILED, waiting: [], over: false, refused: false, stuck: false, signOuts: 0 });
  store.locked = false;
  forgetAuthMemory();
  me = `p${++n}`;
  signedAs(me);
});

describe("unit:membershipOffline — signed in, the server gives no answer (#5370)", () => {
  it.each([["no network", FAILED], ["503", DOWN]])("%s: the kept company opens (the last one first), not confirmed", async (_, a) => {
    srv.answer = a;
    known(["c1", "tech"], ["c2", "owner"]);
    storage.set(lastCompanyKey(me), "c2");
    await open();
    expect(v()).toMatchObject({ ready: true, noAnswer: false, membershipsFor: null });
    expect(v().memberships.map((m) => m.companyId)).toEqual(["c2", "c1"]);
    expect(v().company).toMatchObject({ companyId: "c2", role: "owner" });
  });
  it("a silent server: the kept company opens after KNOWN_AFTER_MS, and the late answer confirms it", { timeout: 10_000 }, async () => {
    srv.answer = null;
    known(["c1", "tech"]);
    await open();
    expect(v().ready).toBe(false);
    await wait(KNOWN_AFTER_MS);
    await settle();
    expect(v()).toMatchObject({ ready: true, company: { companyId: "c1" }, membershipsFor: null });
    srv.answer = yes(["c1", "office"]);
    srv.waiting.forEach((r) => r(srv.answer!));
    await wait(20);
    await settle();
    expect(v()).toMatchObject({ company: { companyId: "c1", role: "office" }, membershipsFor: me });
  });
  it("a phone of an older version: the copy of the last company opens", async () => {
    storage.set(lastCompanyKey(me), "c1");
    storage.set(`octo.cloud.v1.c1.${me}`, copy(me, "office"));
    await open();
    expect(v()).toMatchObject({ noAnswer: false, company: { companyId: "c1", companyName: "Kept Co", role: "office" } });
  });
  it("nothing known here: «no answer», never «no company»; «Повторить» — the answer comes and is kept for the next start", async () => {
    await open();
    expect(v()).toMatchObject({ ready: true, noAnswer: true, company: null });
    expect(v().session?.user.id).toBe(me);
    expect(await v().askAgain()).toBe("silent");
    srv.answer = yes(["c1", "tech"]);
    expect(await v().askAgain()).toBe("answered");
    await settle();
    expect(v()).toMatchObject({ noAnswer: false, membershipsFor: me, company: { companyId: "c1" } });
    expect(JSON.parse(storage.get(savedCompaniesKey(me))!)).toEqual([{ companyId: "c1", companyName: "c1", role: "tech" }]);
  });
  it("the server says «none»: no company (as before), and the next start without it does not bring one back from a copy", async () => {
    storage.set(lastCompanyKey(me), "c1");
    storage.set(`octo.cloud.v1.c1.${me}`, copy(me));
    srv.answer = yes();
    await open();
    expect(v()).toMatchObject({ noAnswer: false, company: null, membershipsFor: me });
    root!.unmount();
    forgetAuthMemory();
    srv.answer = FAILED;
    await open();
    expect(v()).toMatchObject({ noAnswer: true, company: null });
  });
  it("another person's list is never read", async () => {
    storage.set(savedCompaniesKey("someone"), saved(["c1", "owner"]));
    await open();
    expect(v()).toMatchObject({ noAnswer: true, company: null });
  });
  it("another person signs in with no sign-out between: the company of the one before is gone at once", async () => {
    known(["c1", "owner"]);
    await open();
    expect(v().company?.companyId).toBe("c1");
    srv.answer = null;
    signedAs("other");
    srv.on("SIGNED_IN", stored());
    await settle();
    expect(v()).toMatchObject({ company: null, companyState: "waiting", session: { user: { id: "other" } } });
  });
  it.each([["after a sign-out", true], ["straight after another person", false]])("signed in in the open app, the server is silent (%s): waiting, then «no answer» — never the demo", { timeout: 20_000 }, async (_, out) => {
    known(["c1", "owner"]);
    await open();
    if (out) {
      storage.delete(KEY);
      srv.on("SIGNED_OUT", null);
      await settle();
      expect(v().companyState).toBe("out");
    }
    srv.answer = null;
    signedAs(`new${me}`);
    srv.on("SIGNED_IN", stored());
    await settle();
    expect(v()).toMatchObject({ ready: true, companyState: "waiting", company: null });
    await wait(motion.actionTimeoutMs + 200);
    await settle();
    expect(v()).toMatchObject({ companyState: "noAnswer", noAnswer: true, company: null });
    // the minute's own read hangs too: it stays so
    void v().askAgain();
    await wait(50);
    await settle();
    expect(v().companyState).toBe("noAnswer");
    srv.answer = yes(["c5", "tech"]);
    srv.waiting.forEach((r) => r(srv.answer!));
    await wait(50);
    await settle();
    expect(v()).toMatchObject({ companyState: "company", company: { companyId: "c5" } });
  });
  it("signed in in the open app, the server is silent, the copy is here: the company after KNOWN_AFTER_MS", { timeout: 10_000 }, async () => {
    storage.delete(KEY);
    await open();
    srv.answer = null;
    signedAs(me);
    known(["c1", "tech"]);
    srv.on("SIGNED_IN", stored());
    await wait(KNOWN_AFTER_MS + 100);
    await settle();
    expect(v()).toMatchObject({ companyState: "company", company: { companyId: "c1" }, membershipsFor: null });
  });
  it("«Повторить» with a silent server ends by itself", { timeout: 15_000 }, async () => {
    await open();
    srv.answer = null;
    expect(await v().askAgain()).toBe("silent");
  });
  it("…and with the renewal of the token hanging it says so: the screen restarts the app", { timeout: 15_000 }, async () => {
    await open();
    srv.stuck = true;
    expect(await v().askAgain()).toBe("expired");
  });
  it("the start's read overtaken by a newer one still on its way: waiting, not «no answer»", async () => {
    srv.answer = null;
    await open();
    srv.on("TOKEN_REFRESHED", stored());
    await wait(20);
    srv.waiting.shift()!(FAILED); // the first one fails late: it is not the newest
    await wait(50);
    await settle();
    expect(v().noAnswer).toBe(false);
    expect(v().companyState).toBe("waiting");
    srv.waiting.forEach((r) => r(yes(["c1", "tech"])));
    await wait(50);
    await settle();
    expect(v().companyState).toBe("company");
  });
  it("a company in the list with no copy here does not open empty; one with a copy opens instead", async () => {
    known(["c2", "owner"]);
    storage.set(savedCompaniesKey(me), saved(["c1", "owner"], ["c2", "owner"]));
    storage.set(lastCompanyKey(me), "c1");
    await open();
    expect(v().company?.companyId).toBe("c2");
    root!.unmount();
    forgetAuthMemory();
    storage.delete(`octo.cloud.v1.c2.${me}`);
    await open();
    expect(v()).toMatchObject({ companyState: "noAnswer", company: null });
  });
  it("…and their copy, list and seen photos leave the phone; their queue and a photo only this phone has stay", async () => {
    const outbox = JSON.stringify([{ id: "op1", owner: { userId: me, companyId: "c1" } }]);
    const photo = JSON.stringify({ day: "cloud", db: { me, visits: [{ photos: [{ upload: { failed: true } }] }], expenses: [] } });
    storage.set("octo.outbox.v1", outbox);
    known(["c1", "owner"], ["c2", "owner"]);
    storage.set(`octo.cloud.v1.c1.${me}`, copy(me));
    storage.set(`octo.cloud.v1.c2.${me}`, photo);
    await open();
    photos.seen = photos.signed = 0;
    srv.answer = yes(["c9", "tech"]);
    signedAs("other");
    storage.set("octo.cloud.v1.c9.other", copy("other", "tech"));
    srv.on("SIGNED_IN", stored());
    await wait(50);
    await settle();
    expect(storage.has(`octo.cloud.v1.c1.${me}`)).toBe(false);
    expect(storage.has(savedCompaniesKey(me))).toBe(false);
    expect(photos).toEqual({ seen: 1, signed: 1 });
    expect(storage.get("octo.outbox.v1")).toBe(outbox);
    expect(storage.get(`octo.cloud.v1.c2.${me}`)).toBe(photo);
    // the person signed in now keeps everything
    expect(storage.has("octo.cloud.v1.c9.other")).toBe(true);
    expect(v().company?.companyId).toBe("c9");
  });
});

describe("unit:membershipOffline — the token is over (#5370)", () => {
  it("no network to renew it: not a sign-out — the kept company opens; an INITIAL_SESSION without a session changes nothing", async () => {
    srv.over = true;
    signedAs(me);
    known(["c1", "tech"]);
    await open();
    srv.on("INITIAL_SESSION", null);
    await settle();
    expect(v()).toMatchObject({ ready: true, noAnswer: false, company: { companyId: "c1" }, session: { user: { id: me } } });
    expect(storage.has(savedCompaniesKey(me))).toBe(true);
  });
  it("in the middle of the work: a read without a token does not close the company", async () => {
    srv.answer = yes(["c1", "tech"]);
    await open();
    const was = v().memberships;
    srv.over = true;
    await v().askAgain();
    await settle();
    expect(v().memberships).toBe(was);
    expect(v().noAnswer).toBe(false);
  });
  it("nothing known here: «no answer»; «Повторить» says the sign-in waits", async () => {
    srv.over = true;
    signedAs(me);
    await open();
    expect(v().noAnswer).toBe(true);
    expect(await v().askAgain()).toBe("expired");
  });
  it("«Выйти» without the network: the sign-in, the list and the copy leave the phone; the queue stays byte for byte", { timeout: 15_000 }, async () => {
    srv.over = true;
    signedAs(me);
    const outbox = JSON.stringify([{ id: "op1", owner: { userId: me, companyId: "c1" } }]);
    storage.set("octo.outbox.v1", outbox);
    known(["c1", "tech"]);
    storage.set(`octo.cloud.v1.c1.${me}`, copy(me, "tech"));
    await open();
    await v().signOut();
    await wait(50);
    await settle();
    expect(v()).toMatchObject({ session: null, company: null, noAnswer: false });
    expect(storage.has(KEY)).toBe(false);
    expect(storage.has(savedCompaniesKey(me))).toBe(false);
    expect(storage.has(`octo.cloud.v1.c1.${me}`)).toBe(false);
    expect(storage.get("octo.outbox.v1")).toBe(outbox);
  });
  it("the server refuses to renew it (supabase-js ends the sign-in): as any sign-out — the list goes, the queue stays", async () => {
    const outbox = JSON.stringify([{ id: "op1", owner: { userId: me, companyId: "c1" } }]);
    storage.set("octo.outbox.v1", outbox);
    known(["c1", "tech"]);
    await open();
    expect(v().company?.companyId).toBe("c1");
    storage.delete(KEY);
    srv.on("SIGNED_OUT", null);
    await wait(50);
    await settle();
    expect(v()).toMatchObject({ session: null, company: null, noAnswer: false });
    expect(storage.has(savedCompaniesKey(me))).toBe(false);
    expect(storage.get("octo.outbox.v1")).toBe(outbox);
  });
  it("«Выйти» without the network is said to the other tabs, in the words of supabase-js", async () => {
    srv.over = true;
    signedAs(me);
    known(["c1", "tech"]);
    const tab = new BroadcastChannel(KEY);
    const heard: unknown[] = [];
    tab.onmessage = (e: MessageEvent) => void heard.push(e.data);
    await open();
    await v().signOut();
    await wait(50);
    tab.close();
    expect(heard).toEqual([{ event: "SIGNED_OUT", session: null }]);
  });
  it("the other tab, even if it did not hear: the sign-in is gone from the store — the next read closes the company", async () => {
    srv.answer = yes(["c1", "tech"]);
    storage.set(`octo.cloud.v1.c1.${me}`, copy(me, "tech"));
    await open();
    expect(v().company?.companyId).toBe("c1");
    storage.delete(KEY); // signed out in another tab, no event here
    await v().askAgain();
    await wait(50);
    await settle();
    expect(v()).toMatchObject({ session: null, company: null, noAnswer: false });
    expect(storage.has(`octo.cloud.v1.c1.${me}`)).toBe(false);
    expect(storage.has(savedCompaniesKey(me))).toBe(false);
  });
  it("a store that cannot be read is not a sign-out: the company stays", async () => {
    srv.answer = yes(["c1", "tech"]);
    await open();
    srv.over = true;
    store.locked = true;
    await v().askAgain();
    await settle();
    expect(v()).toMatchObject({ session: { user: { id: me } }, company: { companyId: "c1" } });
    expect(storage.has(savedCompaniesKey(me))).toBe(true);
  });
  it("refused at the start (400 / 403), before the app knows who it was: the copy and the list go, the queue stays", async () => {
    const outbox = JSON.stringify([{ id: "op1", owner: { userId: me, companyId: "c1" } }]);
    storage.set("octo.outbox.v1", outbox);
    known(["c1", "tech"]);
    storage.set(`octo.cloud.v1.c1.${me}`, copy(me, "tech"));
    srv.refused = true;
    await open();
    await wait(50);
    await settle();
    expect(v()).toMatchObject({ ready: true, session: null, company: null, noAnswer: false });
    expect(storage.has(`octo.cloud.v1.c1.${me}`)).toBe(false);
    expect(storage.has(savedCompaniesKey(me))).toBe(false);
    expect(storage.get("octo.outbox.v1")).toBe(outbox);
  });
  it("refused before the app looked at all: the list says whose copies to take", async () => {
    storage.delete(KEY);
    known(["c1", "tech"]);
    storage.set(`octo.cloud.v1.c1.${me}`, copy(me, "tech"));
    await open();
    await wait(50);
    expect(storage.has(`octo.cloud.v1.c1.${me}`)).toBe(false);
    expect(storage.has(savedCompaniesKey(me))).toBe(false);
  });
});
