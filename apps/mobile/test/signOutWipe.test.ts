/**
 * unit:signOutWipe (#1633) — a sign-out leaves no copy of the person's company on the phone; nothing only the phone
 * has goes (the outbox, refused changes, drafts, a refused photo or receipt).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: {} }));

import { countRejected, countUnsentDrafts, holdsLocalOnly, SIGNOUT_CARDS_KEY, SIGNOUT_DRAFTS_KEY, SIGNOUT_WIPE_KEY, signOutAndMark, signOutKeys, wipeAfterSignOut, wipeLeftCompanies, wipeSignOutIfPending, forgetSignOutMark, type WipeStore } from "../src/cloud/signOutWipe";
import { onForgetRejected, type OwnedItem } from "../src/data/outboxOwner";
import { moduleRejected, rejectedAfterErase, tariffRejected, type RejectedOp } from "../src/data/outboxRejected";
import { saidLeft } from "../src/cloud/membershipSync";
import { cardsWaiting, heldBack, refusedItem, withWaiting } from "../src/data/refusedHandover";
import { createWriter, liveWriters, type Writer } from "../src/data/persist";

const me = "u1";
const cache = (who: string, extra: object = {}) => JSON.stringify({ day: "cloud", db: { me: who, visits: [], expenses: [], ...extra } });
const nobody = { signedIn: () => null, pauseMs: 0 };

function mem(init: Record<string, string>) {
  const m = new Map(Object.entries(init));
  const s: WipeStore = {
    getAllKeys: async () => [...m.keys()],
    getItem: async (k) => m.get(k) ?? null,
    setItem: async (k, v) => void m.set(k, v),
    removeItem: async (k) => void m.delete(k),
    multiRemove: async (ks) => ks.forEach((k) => m.delete(k)),
  };
  return { m, s };
}

describe("unit:signOutWipe — which keys (#1633)", () => {
  it("my caches (every company), their copies and the person-less ones to check; my drafts only when asked to; the outbox, refused changes, the demo's drafts, others' stay", () => {
    const keys = [
      "octo.cloud.v1.c1.u1",
      "octo.cloud.v1.c2.u1",
      "octo.cloud.v1.c1.u2",
      "octo.cloud.v1.c1",
      "octo.cloud.v1.rejected",
      "octo.outbox.v1",
      "octo.drafts.v1.c1.u1",
      "octo.drafts.v1.c1.u2",
      "octo.trips.v1.c1.u1",
      "octo.trips.v1.c1.u2",
      "octo.trips.v1.demo",
      // #5582: the Thumbtack link kept on the phone — mine leaves, another person's stays
      "octo.tt.v1.c1.u1",
      "octo.tt.v1.c1.u2",
      "octo.drafts.v1.demo",
      "octo.broken.octo.drafts.v1.c2.u1.1700000000000",
      "octo.broken.octo.cloud.v1.c1.u1.1700000000000",
      "octo.broken.octo.cloud.v1.c1.u2.1700000000000",
      "octo.broken.octo.cloud.v1.c1.1700000000000",
      "octo.broken.octo.outbox.v1.1700000000000",
      "octo.db.v5",
    ];
    const { mine, legacy } = signOutKeys(keys, me);
    expect(mine.sort()).toEqual(["octo.broken.octo.cloud.v1.c1.u1.1700000000000", "octo.cloud.v1.c1.u1", "octo.cloud.v1.c2.u1", "octo.trips.v1.c1.u1", "octo.tt.v1.c1.u1"]);
    // #1662: «Выйти и стереть» — my drafts and their copies too, never the demo's or another person's
    expect(signOutKeys(keys, me, undefined, true).mine.sort()).toEqual([
      "octo.broken.octo.cloud.v1.c1.u1.1700000000000",
      "octo.broken.octo.drafts.v1.c2.u1.1700000000000",
      "octo.cloud.v1.c1.u1",
      "octo.cloud.v1.c2.u1",
      "octo.drafts.v1.c1.u1",
      "octo.trips.v1.c1.u1",
      "octo.tt.v1.c1.u1",
    ]);
    expect(legacy.sort()).toEqual(["octo.broken.octo.cloud.v1.c1.1700000000000", "octo.cloud.v1.c1"]);
  });
  it("a refused photo or receipt is what only the phone has", () => {
    expect(holdsLocalOnly({ db: { visits: [{ photos: [{}] }], expenses: [{}] } })).toBe(false);
    expect(holdsLocalOnly({ db: { visits: [{ photos: [{ upload: { failed: "big" } }] }] } })).toBe(true);
    expect(holdsLocalOnly({ db: { expenses: [{ receiptFailed: "type" }] } })).toBe(true);
  });
  it("a refused photo of a module measurement (db.files[].upload, #1441) is what only the phone has too (review of #1691)", () => {
    expect(holdsLocalOnly({ db: { files: [{}] } })).toBe(false);
    expect(holdsLocalOnly({ db: { files: [{ upload: { failed: "refused", at: "2026-11-14T00:00:00Z" } }] } })).toBe(true);
  });
});

describe("unit:signOutWipe — the wipe (#1633)", () => {
  it("removes my caches, my person-less one and its copy; the outbox and the refused changes stay byte for byte", async () => {
    const outbox = JSON.stringify([{ id: "op1", owner: { userId: me, companyId: "c1" } }]);
    const rejected = JSON.stringify([{ id: "op2", owner: { userId: me, companyId: "c1" } }]);
    const { m, s } = mem({
      "octo.cloud.v1.c1.u1": cache(me),
      "octo.cloud.v1.c9": cache(me),
      "octo.broken.octo.cloud.v1.c9.1700000000000": cache(me),
      "octo.cloud.v1.c8": cache("u2"),
      "octo.cloud.v1.c1.u2": cache("u2"),
      "octo.outbox.v1": outbox,
      "octo.cloud.v1.rejected": rejected,
      "octo.drafts.v1.c1.u1": "{}",
    });
    await wipeAfterSignOut(me, { ...nobody, s });
    // #1662: nobody asked (another device, an expired session): my drafts stay
    expect([...m.keys()].sort()).toEqual(["octo.cloud.v1.c1.u2", "octo.cloud.v1.c8", "octo.cloud.v1.rejected", "octo.drafts.v1.c1.u1", "octo.outbox.v1"]);
    expect(m.get("octo.outbox.v1")).toBe(outbox);
    expect(m.get("octo.cloud.v1.rejected")).toBe(rejected);
    expect(m.has(SIGNOUT_WIPE_KEY)).toBe(false);
  });

  it("a cache holding a refused photo or receipt stays («Повторить» needs its file and reason)", async () => {
    const photo = cache(me, { visits: [{ photos: [{ id: "p1", uri: "file:///p1.jpg", upload: { failed: "big", at: "x" } }] }] });
    const receipt = cache(me, { expenses: [{ id: "x1", receiptUri: "file:///r.jpg", receiptFailed: "type" }] });
    const { m, s } = mem({ "octo.cloud.v1.c1.u1": photo, "octo.cloud.v1.c2.u1": receipt, "octo.cloud.v1.c3.u1": cache(me) });
    await wipeAfterSignOut(me, { ...nobody, s });
    expect([...m.keys()].sort()).toEqual(["octo.cloud.v1.c1.u1", "octo.cloud.v1.c2.u1"]);
  });

  it("sign-out with a module file's refused photo (db.files[].upload): the cache stays, as for a visit's photo (review of #1691)", async () => {
    const meas = cache(me, { files: [{ id: "m1", uri: "file:///m1.jpg", upload: { failed: "refused", at: "x" } }] });
    const { m, s } = mem({ "octo.cloud.v1.c1.u1": meas, "octo.cloud.v1.c3.u1": cache(me) });
    await wipeAfterSignOut(me, { ...nobody, s });
    expect([...m.keys()]).toEqual(["octo.cloud.v1.c1.u1"]);
  });

  it("a write of the cache under way when the session went is removed by a later pass", async () => {
    const { m, s } = mem({ "octo.cloud.v1.c1.u1": cache(me) });
    const p = wipeAfterSignOut(me, { signedIn: () => null, s, pauseMs: 20 });
    await new Promise((r) => setTimeout(r, 5));
    m.set("octo.cloud.v1.c1.u1", cache(me)); // the store's late write of the old key (persist keyChanged)
    await p;
    expect(m.has("octo.cloud.v1.c1.u1")).toBe(false);
  });

  it("the wipe drops a pending (not yet written) write of my cache; another key's is written", async () => {
    const put = vi.fn(async () => {});
    const w1: Writer = createWriter(put, 50, () => 0);
    const w2: Writer = createWriter(put, 50, () => 0);
    const live = liveWriters() as Set<Writer>;
    live.add(w1);
    live.add(w2);
    try {
      const { s } = mem({ "octo.cloud.v1.c1.u1": cache(me) });
      w1.schedule("octo.cloud.v1.c1.u1", "x");
      w2.schedule("octo.outbox.v1", "y");
      await wipeAfterSignOut(me, { ...nobody, s });
      w1.flush();
      w2.flush();
      expect(put).toHaveBeenCalledTimes(1);
      expect(put).toHaveBeenCalledWith("octo.outbox.v1", "y");
    } finally {
      live.delete(w1);
      live.delete(w2);
    }
  });

  it("the same person signed in again during the wipe: it stops, their cache stays, the mark goes", async () => {
    let who: string | null = null;
    const { m, s } = mem({ "octo.cloud.v1.c1.u1": cache(me) });
    const p = wipeAfterSignOut(me, { signedIn: () => who, s, pauseMs: 20 });
    await new Promise((r) => setTimeout(r, 5));
    who = me;
    m.set("octo.cloud.v1.c1.u1", cache(me)); // read again after the sign-in
    await p;
    expect(m.has("octo.cloud.v1.c1.u1")).toBe(true);
    expect(m.has(SIGNOUT_WIPE_KEY)).toBe(false);
  });

  it("a device that refuses never throws: the mark stays for the next start", async () => {
    const { m, s } = mem({ "octo.cloud.v1.c1.u1": cache(me) });
    s.multiRemove = async () => {
      throw new Error("SQLITE_BUSY");
    };
    await expect(wipeAfterSignOut(me, { ...nobody, s })).resolves.toBeUndefined();
    expect(m.get(SIGNOUT_WIPE_KEY)).toBe(me);
  });
});

describe("unit:signOutWipe — the mark on the next start (#1633)", () => {
  it("that person signed in: nothing wiped, the mark goes", async () => {
    const { m, s } = mem({ "octo.cloud.v1.c1.u1": cache(me), [SIGNOUT_WIPE_KEY]: me });
    await wipeSignOutIfPending(me, s);
    expect(m.has("octo.cloud.v1.c1.u1")).toBe(true);
    expect(m.has(SIGNOUT_WIPE_KEY)).toBe(false);
  });
  it("nobody signed in: wiped", async () => {
    const { m, s } = mem({ "octo.cloud.v1.c1.u1": cache(me), [SIGNOUT_WIPE_KEY]: me });
    await wipeSignOutIfPending(null, s);
    expect(m.has("octo.cloud.v1.c1.u1")).toBe(false);
    expect(m.has(SIGNOUT_WIPE_KEY)).toBe(false);
  });
  it("another person signed in: the marked person's caches go, the signed-in person's stay", async () => {
    const { m, s } = mem({ "octo.cloud.v1.c1.u1": cache(me), "octo.cloud.v1.c1.u2": cache("u2"), [SIGNOUT_WIPE_KEY]: me });
    await wipeSignOutIfPending("u2", s);
    expect([...m.keys()]).toEqual(["octo.cloud.v1.c1.u2"]);
  });
  it("the same person signs in again in the same run: their mark goes, another person's stays", async () => {
    const { m, s } = mem({ [SIGNOUT_WIPE_KEY]: me });
    await forgetSignOutMark("u2", s);
    expect(m.get(SIGNOUT_WIPE_KEY)).toBe(me);
    await forgetSignOutMark(me, s);
    expect(m.has(SIGNOUT_WIPE_KEY)).toBe(false);
  });
});

describe("unit:signOutWipe — the sign-out itself (#1633)", () => {
  const authOf = (opts: { globalFails?: boolean; rejects?: boolean }) => {
    const calls: string[] = [];
    return {
      calls,
      auth: {
        getSession: async () => ({ data: { session: null } }),
        signOut: async (o?: { scope: "global" | "local" | "others" }) => {
          calls.push(o?.scope ?? "global");
          if (!o && opts.rejects) throw new Error("boom");
          if (!o && opts.globalFails) return { error: new Error("Failed to fetch") };
          return { error: null };
        },
      },
    };
  };
  it("the mark is set before the sign-out; then the memberships are forgotten", async () => {
    const { m, s } = mem({});
    const order: string[] = [];
    const { auth } = authOf({});
    const signOut = auth.signOut;
    auth.signOut = async (o) => {
      order.push(m.get(SIGNOUT_WIPE_KEY) === me ? "marked" : "not marked");
      return signOut(o);
    };
    await signOutAndMark(auth, me, () => order.push("between"), s);
    expect(order).toEqual(["marked", "between"]);
  });
  it("offline the global sign-out fails, or throws: the phone forgets the session locally", async () => {
    for (const o of [{ globalFails: true }, { rejects: true }]) {
      const { auth, calls } = authOf(o);
      const between = vi.fn();
      await signOutAndMark(auth, me, between, mem({}).s);
      expect(calls).toEqual(["global", "local"]);
      expect(between).toHaveBeenCalledTimes(1);
    }
  });
  it("nobody signed in by the app: no mark", async () => {
    const { m, s } = mem({});
    await signOutAndMark(authOf({}).auth, null, () => {}, s);
    expect(m.has(SIGNOUT_WIPE_KEY)).toBe(false);
  });
});

describe("unit:signOutWipe — the companies the person is no longer in (#1633 A2)", () => {
  const signedMe = { signedIn: () => me, pauseMs: 0 };
  const active = (...ids: string[]) => () => new Set(ids);
  it("read from the device: a company left while the app was closed goes (cache, copy, my person-less one); the active ones stay", async () => {
    const { m, s } = mem({
      "octo.cloud.v1.c1.u1": cache(me), // still in
      "octo.cloud.v1.c2.u1": cache(me), // removed
      "octo.broken.octo.cloud.v1.c2.u1.1700000000000": cache(me),
      "octo.cloud.v1.c3": cache(me), // an older person-less one of a company left
      "octo.cloud.v1.c4": cache("u2"), // someone else's person-less one: whose is not mine
      "octo.cloud.v1.c2.u2": cache("u2"), // another person in that company
      "octo.cloud.v1.c1": cache(me), // my person-less one of a company I am still in: the store adopts it
      "octo.outbox.v1": "[]",
      "octo.cloud.v1.rejected": "[]",
    });
    await wipeLeftCompanies(me, { ...signedMe, active: active("c1"), s });
    expect([...m.keys()].sort()).toEqual(["octo.cloud.v1.c1", "octo.cloud.v1.c1.u1", "octo.cloud.v1.c2.u2", "octo.cloud.v1.c4", "octo.cloud.v1.rejected", "octo.outbox.v1"]);
  });
  it("a cache holding a refused photo or receipt stays", async () => {
    const { m, s } = mem({ "octo.cloud.v1.c2.u1": cache(me, { expenses: [{ receiptFailed: "x" }] }) });
    await wipeLeftCompanies(me, { ...signedMe, active: active(), s });
    expect(m.has("octo.cloud.v1.c2.u1")).toBe(true);
  });
  it("the store's last write of the company just left (after the first pass) goes too", async () => {
    const { m, s } = mem({});
    const getAllKeys = s.getAllKeys;
    let n = 0;
    s.getAllKeys = async () => {
      if (n++ === 1) m.set("octo.cloud.v1.c2.u1", cache(me)); // landed between the passes
      return getAllKeys();
    };
    await wipeLeftCompanies(me, { ...signedMe, active: active("c1"), s });
    expect(m.has("octo.cloud.v1.c2.u1")).toBe(false);
  });
  it("back in the company meanwhile, or another person signed in: nothing of it goes", async () => {
    const { m, s } = mem({ "octo.cloud.v1.c2.u1": cache(me) });
    const now = new Set<string>();
    const getAllKeys = s.getAllKeys;
    s.getAllKeys = async () => (now.add("c2"), getAllKeys()); // the newest answer has it again
    await wipeLeftCompanies(me, { ...signedMe, active: () => now, s });
    expect(m.has("octo.cloud.v1.c2.u1")).toBe(true);
    await wipeLeftCompanies(me, { signedIn: () => "u2", pauseMs: 0, active: active(), s });
    expect(m.has("octo.cloud.v1.c2.u1")).toBe(true);
  });
  it("a device that refuses never throws", async () => {
    const { s } = mem({});
    s.getAllKeys = async () => Promise.reject(new Error("SQLITE_BUSY"));
    await expect(wipeLeftCompanies(me, { ...signedMe, active: active(), s })).resolves.toBeUndefined();
  });
});

describe("unit:signOutWipe — drafts not saved, asked about before the sign-out (#1662)", () => {
  const now = Date.parse("2026-11-15T12:00:00Z");
  const draft = (at: string, title = "Roof", lines = 0) => ({ ctx: `new|${at}`, at, estimateId: "e", title, doc: { options: [{ id: "o", name: "A", lines: Array.from({ length: lines }, (_, i) => ({ id: `l${i}`, name: "x", qty: 1, unitPriceCents: 100 })) }] }, checkPrice: [] });
  it("counts my fresh drafts with a title or a line, in every company; not old ones, empty ones, the demo's or another person's", async () => {
    const { s } = mem({
      "octo.drafts.v1.c1.u1": JSON.stringify([draft("2026-11-15T10:00:00Z"), draft("2026-11-14T10:00:00Z", "", 2), draft("2026-11-15T09:00:00Z", "  "), draft("2026-09-01T10:00:00Z")]),
      "octo.drafts.v1.c2.u1": JSON.stringify([draft("2026-11-15T11:00:00Z")]),
      "octo.drafts.v1.c1.u2": JSON.stringify([draft("2026-11-15T11:00:00Z")]),
      "octo.drafts.v1.demo": JSON.stringify([draft("2026-11-15T11:00:00Z")]),
    });
    expect(await countUnsentDrafts(me, s, now)).toBe(3);
  });
  it("a list that cannot be read counts as one (asked, never wiped silently); a device that refuses never throws", async () => {
    const { s } = mem({ "octo.drafts.v1.c1.u1": "not json", "octo.drafts.v1.c2.u1": JSON.stringify({ not: "a list" }) });
    expect(await countUnsentDrafts(me, s, now)).toBe(2);
    s.getAllKeys = async () => Promise.reject(new Error("SQLITE_BUSY"));
    await expect(countUnsentDrafts(me, s, now)).resolves.toBe(0);
  });
  it("an estimate already saved is not «unsent» (findDraft leaves its draft out the same way)", async () => {
    const { s } = mem({ "octo.drafts.v1.c1.u1": JSON.stringify([{ ...draft("2026-11-15T10:00:00Z"), estimateId: "e-saved" }, { ...draft("2026-11-15T10:00:00Z"), estimateId: "e-new" }]) });
    expect(await countUnsentDrafts(me, s, now)).toBe(2);
    expect(await countUnsentDrafts(me, s, now, (id) => id === "e-saved")).toBe(1);
  });
  it("#2381 Б2/Р9: the edits of a SAVED estimate (edit|<id>) are unsent — counted always: the estimate saved, the draft old, the estimate gone", async () => {
    const edit = (id: string, at: string) => ({ ...draft(at), ctx: `edit|${id}`, estimateId: id, baseSavedAt: "2026-11-01T10:00:00Z" });
    const { s } = mem({ "octo.drafts.v1.c1.u1": JSON.stringify([edit("e-saved", "2026-09-01T10:00:00Z"), edit("e-gone", "2026-11-15T10:00:00Z")]) });
    expect(await countUnsentDrafts(me, s, now, (id) => id === "e-saved")).toBe(2);
  });
  it("#2381 Ж1 (review 3): the edits of an estimate deleted on another phone (this company, the store loaded) are not asked about", async () => {
    const edit = (id: string) => ({ ...draft("2026-11-15T10:00:00Z"), ctx: `edit|${id}`, estimateId: id, baseSavedAt: "" });
    const { s } = mem({ "octo.drafts.v1.c1.u1": JSON.stringify([edit("gone"), edit("e-live")]), "octo.drafts.v1.c2.u1": JSON.stringify([edit("other")]) });
    // c1 is this company and its estimates are loaded: «gone» is an orphan; c2's edit is not known here — counted
    const orphan = (key: string, id: string) => key === "octo.drafts.v1.c1.u1" && id === "gone";
    expect(await countUnsentDrafts(me, s, now, (id) => id === "e-live", orphan)).toBe(2);
  });
  const authOk = { getSession: async () => ({ data: { session: null } }), signOut: async () => ({ error: null }) };
  const three = () => mem({ "octo.drafts.v1.c1.u1": JSON.stringify([draft("2026-11-15T10:00:00Z")]), "octo.drafts.v1.c2.u1": "[]", "octo.drafts.v1.demo": "[]" });
  it("«Выйти и стереть»: the wipe takes my drafts of every company (the demo's stay); both marks go", async () => {
    const { m, s } = three();
    await signOutAndMark(authOk, me, () => {}, s, { wipeDrafts: true });
    expect(m.get(SIGNOUT_DRAFTS_KEY)).toBe(me);
    await wipeAfterSignOut(me, { ...nobody, s });
    expect([...m.keys()]).toEqual(["octo.drafts.v1.demo"]);
  });
  it("a plain sign-out, another device or an expired session (no choice made): my drafts stay; an old «wipe» choice is taken away", async () => {
    const { m, s } = three();
    m.set(SIGNOUT_DRAFTS_KEY, me); // left over from a sign-out that never happened
    await signOutAndMark(authOk, me, () => {}, s);
    expect(m.has(SIGNOUT_DRAFTS_KEY)).toBe(false);
    await wipeAfterSignOut(me, { ...nobody, s });
    expect([...m.keys()].sort()).toEqual(["octo.drafts.v1.c1.u1", "octo.drafts.v1.c2.u1", "octo.drafts.v1.demo"]);
    // the «signed out» event with no sign-out of ours at all (another device): no mark — the same
    const other = three();
    await wipeAfterSignOut(me, { ...nobody, s: other.s });
    expect(other.m.has("octo.drafts.v1.c1.u1")).toBe(true);
  });
  it("killed after «Выйти и стереть»: the next start wipes the drafts too; the same person back in — nothing, both marks go", async () => {
    const a = three();
    a.m.set(SIGNOUT_WIPE_KEY, me);
    a.m.set(SIGNOUT_DRAFTS_KEY, me);
    await wipeSignOutIfPending(null, a.s);
    expect([...a.m.keys()]).toEqual(["octo.drafts.v1.demo"]);
    const b = three();
    b.m.set(SIGNOUT_WIPE_KEY, me);
    b.m.set(SIGNOUT_DRAFTS_KEY, me);
    await forgetSignOutMark(me, b.s);
    expect(b.m.has(SIGNOUT_DRAFTS_KEY)).toBe(false);
    expect(b.m.has("octo.drafts.v1.c1.u1")).toBe(true);
  });
  it("removed from a company (A2), the server has not said so of it — its drafts stay", async () => {
    const { m, s } = three();
    await wipeLeftCompanies(me, { signedIn: () => me, pauseMs: 0, active: () => new Set(["c1"]), s });
    expect([...m.keys()].sort()).toEqual(["octo.drafts.v1.c1.u1", "octo.drafts.v1.c2.u1", "octo.drafts.v1.demo"]);
  });
});

describe("unit:signOutWipe — #5387: a company the person is no longer in leaves nothing here", () => {
  const REJ = "octo.cloud.v1.rejected";
  const OUT = "octo.outbox.v1";
  const card = (id: string, userId: string | null, companyId: string) => ({ id, ...(userId ? { owner: { userId, companyId } } : {}), kind: "lead.add", what: "change", href: "/leads", error: "no", at: "2026-12-24T10:00:00Z" }) as RejectedOp;
  const op = { id: "op", op: { k: "lead.add", id: "l" }, at: "", tries: 0, owner: { userId: me, companyId: "c2" } };
  const phone = () =>
    mem({
      "octo.drafts.v1.c1.u1": "[1]", "octo.drafts.v1.c2.u1": "[1]", "octo.drafts.v1.c2.u2": "[1]", "octo.drafts.v1.demo": "[1]",
      "octo.broken.octo.drafts.v1.c2.u1.1700000000000": "x",
      [REJ]: JSON.stringify([card("mine-1", me, "c1"), card("mine-2", me, "c2"), card("theirs", "u2", "c2"), card("nobody", null, "")]),
      [OUT]: JSON.stringify([refusedItem("w", [card("wait-2", me, "c2")]), refusedItem("t", [card("wait-t", "u2", "c2")]), op]),
    });
  const run = (s: WipeStore, over: object = {}) =>
    wipeLeftCompanies(me, { signedIn: () => me, pauseMs: 0, active: () => new Set(["c1"]), left: async () => new Set(["c2"]), s, ...over });
  const cards = (m: Map<string, string>) => (JSON.parse(m.get(REJ)!) as { id: string }[]).map((x) => x.id);
  const queue = (m: Map<string, string>) => (JSON.parse(m.get(OUT)!) as { id: string }[]).map((x) => x.id);

  it("the server says «not in it»: the drafts (their copies too) and the refused changes of that company go; the other company's and another person's stay, the queue's changes too", async () => {
    const { m, s } = phone();
    const asked: string[][] = [];
    await run(s, { left: async (ids: string[]) => (asked.push(ids), new Set(["c2"])) });
    expect(asked).toEqual([["c2"]]);
    expect([...m.keys()].filter((k) => k.includes("drafts")).sort()).toEqual(["octo.drafts.v1.c1.u1", "octo.drafts.v1.c2.u2", "octo.drafts.v1.demo"]);
    expect(cards(m)).toEqual(["mine-1", "theirs", "nobody"]);
    expect(queue(m)).toEqual(["refused-t", "op"]);
  });
  it("the kept copy of an unreadable list goes too when it names only that company and me", async () => {
    const copy = (n: number) => `octo.broken.octo.cloud.v1.rejected.${n}`;
    const of = (...cs: string[]) => cs.map((c) => JSON.stringify({ id: "a", owner: { userId: me, companyId: c } })).join(",") + ",{";
    const { m, s } = mem({ [copy(1)]: of("c1"), [copy(2)]: of("c1", "c2"), [copy(3)]: "{", "octo.drafts.v1.c1.u1": "[]" });
    await wipeLeftCompanies(me, { signedIn: () => me, active: () => new Set(["c2"]), left: async (x) => new Set(x), s, pauseMs: 0 });
    expect([...m.keys()].sort()).toEqual([copy(2), copy(3)]);
    // nothing else of that company is here: the server is asked for the copy's sake too
    const gone = "00000000-0000-4000-8000-0000000000c1";
    const only = mem({ [copy(1)]: of(gone) });
    await wipeLeftCompanies(me, { signedIn: () => me, active: () => new Set(["c2"]), left: async (x) => new Set(x), s: only.s, pauseMs: 0 });
    expect([...only.m.keys()]).toEqual([]);
  });
  it("a copy with a broken company in it, or one that cannot be read, stops nothing: the server is asked of real ids only, the rest goes", async () => {
    const copy = (n: number) => `octo.broken.octo.cloud.v1.rejected.${n}`;
    const asked: string[][] = [];
    const { m, s } = mem({ [copy(1)]: `[{"owner":{"userId":"${me}","companyId":"c\uFFFD"}},{`, [copy(2)]: "too long to read", "octo.cloud.v1.c1.u1": cache(me), "octo.drafts.v1.c1.u1": "[]" });
    const getItem = async (k: string) => {
      if (k === copy(2)) throw new Error("row too big");
      return s.getItem(k);
    };
    await wipeLeftCompanies(me, { signedIn: () => me, active: () => new Set(["c2"]), left: async (x) => (asked.push(x), new Set(x)), s: { ...s, getItem }, pauseMs: 0 });
    expect(asked).toEqual([["c1"]]);
    expect([...m.keys()].sort()).toEqual([copy(1), copy(2)]);
  });
  it("no network, an error, or an answer that says nothing of it (an empty list of companies too): nothing of it goes", async () => {
    for (const over of [
      { left: async () => Promise.reject(new Error("offline")) },
      { left: async () => new Set() },
      { left: async () => new Set(), active: () => new Set<string>() },
      { left: undefined },
    ]) {
      const { m, s } = phone();
      const before = [...m];
      await run(s, over);
      expect([...m]).toEqual(before);
    }
  });
  it("back in the company by the time the answer came, or another person signed in: nothing goes", async () => {
    const { m, s } = phone();
    const now = new Set(["c1"]);
    await run(s, { active: () => now, left: async () => (now.add("c2"), new Set(["c2"])) });
    expect(cards(m)).toHaveLength(4);
    let who = me;
    await run(s, { signedIn: () => who, left: async () => ((who = "u2"), new Set(["c2"])) });
    expect(cards(m)).toHaveLength(4);
    expect(m.has("octo.drafts.v1.c2.u1")).toBe(true);
  });
  it("nothing of a left company here: the server is not asked", async () => {
    const { s } = mem({ "octo.drafts.v1.c1.u1": "[1]" });
    let asked = 0;
    await run(s, { left: async () => (asked++, new Set()) });
    expect(asked).toBe(0);
  });
  it("saidLeft: his row switched off or deleted — left; active, invited, no row or a broken row — not", () => {
    const row = (company_id: unknown, status: unknown, deleted_at: string | null = null) => ({ company_id, status, deleted_at });
    expect([...saidLeft([row("a", "disabled"), row("b", "deleted"), row("c", "active", "2026-01-01"), row("d", "active"), row("e", "invited")])]).toEqual(["a", "b", "c"]);
    expect([...saidLeft([row("a", "deleted", "2026-01-01"), row("a", "active")])]).toEqual([]);
    for (const x of [[], null, {}, [row("a", "disabled"), row(null, "disabled")], [row("a", "disabled"), null]]) expect([...saidLeft(x)]).toEqual([]);
  });
});

describe("unit:signOutWipe — #5152: the refused changes go with «Выйти и стереть»", () => {
  const REJ = "octo.cloud.v1.rejected";
  const ASKED = Date.parse("2026-12-22T10:00:00Z");
  const card = (id: string, userId: string | null, companyId = "c1", extra: object = {}) => ({ id, ...(userId ? { owner: { userId, companyId } } : {}), kind: "estimate.save", what: "estimate", href: "/", error: "", at: "2026-12-20T10:00:00Z", ...extra });
  const ids = (m: Map<string, string>) => (JSON.parse(m.get(REJ) ?? "[]") as { id: string }[]).map((x) => x.id);
  const list = () => JSON.stringify([card("a", me), card("b", me, "c2"), card("old", null), card("z", "u2")]);
  const chosen = { [SIGNOUT_DRAFTS_KEY]: me, [SIGNOUT_CARDS_KEY]: String(ASKED) };
  it("mine go (every company, and one without an owner), another person's stay; the outbox stays; no mark is left", async () => {
    const { m, s } = mem({ [REJ]: list(), "octo.outbox.v1": "[1]", ...chosen });
    await wipeAfterSignOut(me, { ...nobody, s });
    expect(ids(m)).toEqual(["z"]);
    expect(m.get("octo.outbox.v1")).toBe("[1]");
    expect([...m.keys()].sort()).toEqual([REJ, "octo.outbox.v1"]);
  });
  it("only mine — nothing is left of the record; the open app is told before and after the device", async () => {
    const { m, s } = mem({ [REJ]: JSON.stringify([card("a", me)]), ...chosen });
    const told: [string, number, boolean][] = [];
    const off = onForgetRejected((u, until) => told.push([u, until, m.has(REJ)]));
    await wipeAfterSignOut(me, { ...nobody, s });
    off();
    expect(m.has(REJ)).toBe(false);
    expect(told.slice(0, 2)).toEqual([[me, ASKED, true], [me, ASKED, false]]);
  });
  it("refused after the question (the queue answered while the window was open or the sign-out went): stays — nobody was told of it", async () => {
    const { m, s } = mem({ [REJ]: JSON.stringify([card("a", me), card("late", me, "c1", { at: "2026-12-22T10:00:05Z" })]), ...chosen });
    await wipeAfterSignOut(me, { ...nobody, s });
    expect(ids(m)).toEqual(["late"]);
  });
  it("nobody chose to erase (another device, an expired session), or a company left: they stay", async () => {
    const a = mem({ [REJ]: list() });
    await wipeAfterSignOut(me, { ...nobody, s: a.s });
    expect(a.m.get(REJ)).toBe(list());
    const b = mem({ [REJ]: list() });
    await wipeLeftCompanies(me, { signedIn: () => me, active: () => new Set(["c2"]), s: b.s, pauseMs: 0 });
    expect(b.m.get(REJ)).toBe(list());
  });
  it("killed after the choice: the next start does it; the same person back in — nothing; a record that cannot be read stays", async () => {
    const a = mem({ [REJ]: list(), [SIGNOUT_WIPE_KEY]: me, ...chosen });
    await wipeSignOutIfPending("u2", a.s);
    expect([...a.m.keys()]).toEqual([REJ]);
    expect(ids(a.m)).toEqual(["z"]);
    const back = mem({ [REJ]: list(), [SIGNOUT_WIPE_KEY]: me, ...chosen });
    await forgetSignOutMark(me, back.s);
    expect([...back.m.keys()]).toEqual([REJ]);
    const b = mem({ [REJ]: "{broken", ...chosen });
    await wipeAfterSignOut(me, { ...nobody, s: b.s });
    expect([...b.m.entries()]).toEqual([[REJ, "{broken"]]);
  });
  it("the sign-out writes when they were asked, and only with the choice", async () => {
    const auth = { getSession: async () => ({ data: { session: null } }), signOut: async () => ({ error: null }) };
    const { m, s } = mem({});
    await signOutAndMark(auth, me, () => {}, s, { wipeDrafts: true, askedAt: ASKED });
    expect(m.get(SIGNOUT_CARDS_KEY)).toBe(String(ASKED));
    await signOutAndMark(auth, me, () => {}, s);
    expect(m.has(SIGNOUT_CARDS_KEY)).toBe(false);
  });
  it("the window counts every fresh one of mine — money and a price too; not an old one (hidden) or another person's", async () => {
    const now = Date.parse("2026-12-23T10:00:00Z");
    const { s } = mem({ [REJ]: JSON.stringify([card("a", me, "c1", { estimateEdit: {} }), card("cash", me, "c2", { amountCents: 5000 }), card("n", null), card("c", "u2"), card("e", me, "c1", { at: "2026-10-01T10:00:00Z" })]) });
    expect(await countRejected(me, s, now)).toBe(3);
    expect(await countUnsentDrafts(me, s, now)).toBe(0);
  });
  it("a card of changes that still wait in the queue (a module, the plan) is neither counted nor erased: they are not lost", async () => {
    const who = { userId: me, companyId: "c1" };
    const cards = [...moduleRejected([], "gutters", 2, "", ASKED - 1000, who), ...tariffRejected([], 3, "", ASKED - 1000, who), card("a", me)];
    const { m, s } = mem({ [REJ]: JSON.stringify(cards), ...chosen });
    expect(await countRejected(me, s, ASKED)).toBe(1);
    await wipeAfterSignOut(me, { ...nobody, s });
    expect(ids(m)).toEqual([cards[0]!.id, cards[1]!.id]);
  });
  it("the list cannot be read: not known (null) — the window then erases no card it did not name", async () => {
    const { s } = mem({});
    expect(await countRejected(me, { ...s, getItem: async () => { throw new Error("read"); } })).toBeNull();
    expect(await countRejected(me, mem({ [REJ]: "{broken" }).s)).toBe(0);
  });
  it("#5387: a kept copy of an unreadable list goes with the choice; one that names another person stays, and a plain sign-out leaves both", async () => {
    const mine = `octo.broken.${REJ}.${ASKED + 5000}`;
    const shared = `octo.broken.${REJ}.${ASKED - 5000}`;
    const init = { [mine]: `[${JSON.stringify(card("a", me))},{`, [shared]: `[${JSON.stringify(card("a", me))},${JSON.stringify(card("z", "u2"))},{` };
    const plain = mem(init);
    await wipeAfterSignOut(me, { ...nobody, s: plain.s });
    expect([...plain.m.keys()].sort()).toEqual([mine, shared].sort());
    const { m, s } = mem({ ...init, ...chosen });
    await wipeAfterSignOut(me, { ...nobody, s });
    expect([...m.keys()]).toEqual([shared]);
  });
  it("#5387: a copy cut in the middle of an owner, not readable, or one that names nobody (whose it is, is not known) stays; the wipe still ends", async () => {
    const now = Date.now();
    const copy = (n: number) => `octo.broken.${REJ}.${now - n}`;
    const { m, s } = mem({ [copy(1)]: `[${JSON.stringify(card("a", me))},{"owner":{"userId":"u2`, [copy(2)]: "x", [copy(3)]: "{", [copy(4)]: `[${JSON.stringify(card("a", me))},{"id":"z","owner":{"us`, [SIGNOUT_WIPE_KEY]: me, ...chosen });
    const getItem = async (k: string) => {
      if (k === copy(2)) throw new Error("row too big");
      return s.getItem(k);
    };
    await wipeSignOutIfPending(null, { ...s, getItem });
    expect([...m.keys()].sort()).toEqual([copy(1), copy(2), copy(3), copy(4)].sort());
  });
  it("#5387: a change held back and made a card again after a restart is judged by when it was refused, in the queue and on the list", async () => {
    const held = (id: string, at: string, lead: string) => ({ id, op: { k: "Lead.add", id: lead, name: "Ann", phone: "5", city: "", sourceId: "", message: "" }, at, tries: 4, owner: { userId: me, companyId: "c1" } });
    const before = held("h1", "2026-12-20T10:00:00Z", "l1");
    const after = held("h2", "2026-12-22T10:00:05Z", "l2");
    const { m, s } = mem({ "octo.outbox.v1": JSON.stringify([before, after]), ...chosen });
    await wipeAfterSignOut(me, { ...nobody, s });
    expect((JSON.parse(m.get("octo.outbox.v1")!) as { id: string }[]).map((x) => x.id)).toEqual(["h2"]);
    // the app started first and put it on the list
    const onList = mem({ [REJ]: JSON.stringify(cardsWaiting([{ ...before, id: "h3" }, { ...after, id: "h4" }] as never)), ...chosen });
    await wipeAfterSignOut(me, { ...nobody, s: onList.s });
    expect(JSON.parse(onList.m.get(REJ)!)).toHaveLength(1);
    expect(onList.m.get(REJ)).toContain("l2");
  });
  it("#5387: waiting when the person was asked, refused after it on a full device, a restart: stays; also one let out of its «Отменить» window (dated 1970)", async () => {
    const at = new Date(ASKED + 5000).toISOString();
    const late = { ...card("c", me), at } as never;
    for (const made of ["2026-12-20T10:00:00.000Z", new Date(0).toISOString()]) {
      const op = { id: `w-${made}`, op: { k: "lead.add", id: "l1", name: "Ann", phone: "5", city: "", sourceId: "", message: "" }, at: made, tries: 4, owner: { userId: me, companyId: "c1" } } as never as OwnedItem;
      const onDisk = JSON.stringify([heldBack(op, [late])]);
      expect(onDisk).toHaveLength(JSON.stringify([op]).length);
      // another id: as after a restart, nothing is remembered of it
      const { m, s } = mem({ "octo.outbox.v1": onDisk.replace(`w-${made}`, `r-${made}`), ...chosen });
      await wipeAfterSignOut(me, { ...nobody, s });
      expect(JSON.parse(m.get("octo.outbox.v1")!)).toHaveLength(1);
    }
  });
  it("#5387: a kept copy is counted in the window; one with a refusal later than the question stays", async () => {
    const k = `octo.broken.${REJ}.${ASKED}`;
    const { s } = mem({ [k]: `[${JSON.stringify(card("a", me))},{` });
    expect(await countRejected(me, s, ASKED)).toBe(1);
    const { m, s: s2 } = mem({ [k]: `[${JSON.stringify(card("a", me))},${JSON.stringify(card("b", me, "c1", { at: "2026-12-22T10:00:05Z" }))},{`, ...chosen });
    await wipeAfterSignOut(me, { ...nobody, s: s2 });
    expect([...m.keys()]).toEqual([k]);
  });
  it("#5387: …and with a card of the same record refused after the question behind it: that one stays", async () => {
    const at = "2026-12-20T10:00:00Z";
    const held = { id: "h5", op: { k: "Lead.update", id: "l1", cols: { message: "old" } }, at, tries: 4, owner: { userId: me, companyId: "c1" } };
    const late = (when: string) => refusedItem("x", [card("chg-u1-c1-lead-l1", me, "c1", { at: when }) as never]);
    const judged = (when: string) => rejectedAfterErase(cardsWaiting([held, late(when)] as never), me, ASKED).length;
    expect(judged("2026-12-22T10:00:05Z")).toBe(1);
    expect(judged("2026-12-21T10:00:00Z")).toBe(0);
    // the late one is on the list already
    const list = withWaiting([card("chg-u1-c1-lead-l1", me, "c1", { at: "2026-12-22T10:00:05Z" }) as never], cardsWaiting([{ ...held, id: "h6" }] as never));
    expect(rejectedAfterErase(list, me, ASKED)).toHaveLength(1);
  });
  it("a kept copy of an unreadable list goes after 30 days, on any start; a fresh one and the outbox's copy stay", async () => {
    const at = (days: number) => Date.now() - days * 86_400_000;
    const fresh = `octo.broken.${REJ}.${at(2)}`;
    const box = `octo.broken.octo.outbox.v1.${at(90)}`;
    const { m, s } = mem({ [`octo.broken.${REJ}.${at(31)}`]: "{", [fresh]: "{", [box]: "{" });
    await wipeSignOutIfPending("u2", s);
    expect([...m.keys()].sort()).toEqual([fresh, box].sort());
  });
});
