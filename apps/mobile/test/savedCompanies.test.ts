/**
 * unit:savedCompanies (#5370) — the person's companies kept on the phone for a start without the server: whose, which role, what a broken
 * record or a full phone does; and a request with the token over never goes out as a stranger's.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const storage = new Map<string, string>();
const dev = { full: false, locked: false };
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => {
      if (dev.locked) throw new Error("locked");
      return storage.get(k) ?? null;
    },
    setItem: async (k: string, v: string) => {
      if (dev.full) throw new Error("QuotaExceededError");
      storage.set(k, v);
    },
    getAllKeys: async () => [...storage.keys()],
    multiRemove: async (ks: string[]) => ks.forEach((k) => storage.delete(k)),
    removeItem: async (k: string) => void storage.delete(k),
  },
}));

import { parseSaved, readSavedCompanies, roleOffline, saveCompanies, savedCompaniesKey } from "../src/cloud/savedCompanies";
import { DB_ROLES, lastCompanyKey, type DbRole, type Membership } from "../src/cloud/membershipSync";
import { guardedFetch, NOT_RENEWED, parseSession } from "../src/cloud/storedSession";
import { classify, needsSignIn } from "../src/data/outboxRetry";
import { unsentKept } from "../src/data/outboxOwner";
import { gate } from "../src/nav/companyGateRule";
import { companyState, type CompanyState } from "../src/cloud/companyState";
import { isDeviceKey } from "../src/features/deleteAccount";

const m = (companyId: string, role: DbRole = "tech"): Membership => ({ companyId, companyName: companyId.toUpperCase(), role, createdAt: "2026-11-01T00:00:00Z" });
const copy = (me: string, role?: string, name = "Copy Co") => JSON.stringify({ day: "cloud", db: { me, company: { name } }, ...(role ? { role } : {}) });
beforeEach(() => {
  storage.clear();
  dev.full = false;
  dev.locked = false;
});

describe("unit:savedCompanies — what is kept (#5370)", () => {
  it("a confirmed answer comes back whole; another person's list goes, their other keys stay", async () => {
    storage.set(savedCompaniesKey("u2"), "[]");
    storage.set(lastCompanyKey("u2"), "c9");
    await saveCompanies("u1", [m("c1", "owner"), m("c2")]);
    storage.set("octo.cloud.v1.c1.u1", copy("u1", "owner"));
    storage.set("octo.cloud.v1.c2.u1", copy("u1", "tech"));
    expect(await readSavedCompanies("u1")).toEqual([m("c1", "owner"), m("c2")]);
    expect(await readSavedCompanies("u2")).toEqual([]);
    expect(storage.has(savedCompaniesKey("u2"))).toBe(false);
    expect(storage.has(lastCompanyKey("u2"))).toBe(true);
  });
  it("the account deletion takes it (a device key)", () => expect(isDeviceKey(savedCompaniesKey("u1"))).toBe(true));
  it("a broken record is no record: not JSON, not a list, one broken row, an unknown role", () => {
    for (const raw of [null, "{", "{}", "null", JSON.stringify([m("c1"), { companyId: "c2" }]), JSON.stringify([{ ...m("c1"), role: "king" }])]) expect(parseSaved(raw)).toBeNull();
    expect(parseSaved("[]")).toEqual([]);
  });
  it("the phone refuses the read — nothing is known, nothing thrown", async () => {
    await saveCompanies("u1", [m("c1")]);
    dev.locked = true;
    expect(await readSavedCompanies("u1")).toEqual([]);
  });
  it("a full phone: the old list stays while it opens nothing that is gone; a company left or another role — it goes", async () => {
    const old = [m("c1", "owner"), m("c2")];
    for (const [now, stays] of [
      [[m("c1", "owner"), m("c2"), m("c3")], true],
      [[{ ...m("c1", "owner"), companyName: "Renamed" }, m("c2")], true],
      [[m("c1", "owner")], false],
      [[m("c1", "tech"), m("c2")], false],
      [[], false],
    ] as [Membership[], boolean][]) {
      dev.full = false;
      await saveCompanies("u1", old);
      dev.full = true;
      await saveCompanies("u1", now);
      expect(storage.has(savedCompaniesKey("u1"))).toBe(stays);
    }
  });
});

describe("unit:savedCompanies — a full phone and a lowered role (#5370)", () => {
  const before = async () => {
    storage.set(lastCompanyKey("u1"), "c1");
    storage.set("octo.cloud.v1.c1.u1", copy("u1", "owner"));
    await saveCompanies("u1", [m("c1", "owner")]);
  };
  it("the old list goes and the new one takes its place: the start without the network opens the new role, not the copy's", async () => {
    await before();
    // no room beside the old list (some phones write the new value before they drop the old one)
    const set = storage.set.bind(storage);
    const key = savedCompaniesKey("u1");
    let first = true;
    storage.set = (k: string, v: string) => {
      if (k === key && first) {
        first = false;
        throw new Error("QuotaExceededError");
      }
      return set(k, v);
    };
    await saveCompanies("u1", [m("c1", "tech")]);
    storage.set = set;
    expect((await readSavedCompanies("u1")).map((x) => x.role)).toEqual(["tech"]);
  });
  it("no room at all: the old copy's role is not believed — nothing opens", async () => {
    await before();
    dev.full = true;
    await saveCompanies("u1", [m("c1", "tech")]);
    dev.full = false;
    expect(await readSavedCompanies("u1")).toEqual([]);
  });
});

describe("unit:savedCompanies — only what has its data here (#5370)", () => {
  it("a company with no copy, another person's copy or one never loaded does not open empty", async () => {
    await saveCompanies("u1", [m("c1"), m("c2"), m("c3"), m("c4")]);
    storage.set("octo.cloud.v1.c2.u1", copy("u1", "tech"));
    storage.set("octo.cloud.v1.c3.u1", copy("u2", "tech"));
    storage.set("octo.cloud.v1.c4.u1", JSON.stringify({ day: "cloud", role: "tech", db: { me: "u1", company: null } }));
    expect((await readSavedCompanies("u1")).map((x) => x.companyId)).toEqual(["c2"]);
  });
});

describe("unit:savedCompanies — a phone of a version without the list (#5370)", () => {
  it("the company worked in last opens from its copy: only this person's, only with a role in it", async () => {
    storage.set(lastCompanyKey("u1"), "c1");
    storage.set("octo.cloud.v1.c1.u1", copy("u1", "office", "Sunset"));
    storage.set("octo.cloud.v1.c2.u1", copy("u1", "owner"));
    expect(await readSavedCompanies("u1")).toEqual([{ companyId: "c1", companyName: "Sunset", role: "office" }]);
    for (const bad of [copy("u2", "office"), copy("u1"), copy("u1", "king"), "{", JSON.stringify({ day: "2026-12-01", db: { me: "u1" }, role: "owner" })]) {
      storage.set("octo.cloud.v1.c1.u1", bad);
      expect(await readSavedCompanies("u1")).toEqual([]);
    }
  });
  it("a confirmed «none» is known: no copy left on the phone brings a company back", async () => {
    storage.set(lastCompanyKey("u1"), "c1");
    storage.set("octo.cloud.v1.c1.u1", copy("u1", "office"));
    await saveCompanies("u1", []);
    expect(await readSavedCompanies("u1")).toEqual([]);
  });
});

describe("unit:savedCompanies — the role while the server is silent (#5370)", () => {
  it("every pair: the narrower one; office–sales and sales–tech cannot be compared — the copy's; no copy — the list's", () => {
    const narrower: Partial<Record<string, DbRole>> = {};
    const chain = (...rs: DbRole[]) => rs.forEach((a, i) => rs.slice(i + 1).forEach((b) => ((narrower[`${a}|${b}`] = b), (narrower[`${b}|${a}`] = b))));
    chain("owner", "admin", "office", "tech", "subcontractor");
    chain("owner", "admin", "sales");
    for (const saved of DB_ROLES) {
      expect(roleOffline(saved, null)).toBe(saved);
      for (const c of DB_ROLES) expect(`${saved}/${c}: ${roleOffline(saved, c)}`).toBe(`${saved}/${c}: ${saved === c ? saved : (narrower[`${saved}|${c}`] ?? c)}`);
    }
  });
  it("read with the copy: the list says owner, the copy was made for a technician — a technician", async () => {
    await saveCompanies("u1", [m("c1", "owner"), m("c2", "tech")]);
    storage.set("octo.cloud.v1.c1.u1", copy("u1", "tech"));
    storage.set("octo.cloud.v1.c2.u1", copy("u1", "owner"));
    expect((await readSavedCompanies("u1")).map((x) => x.role)).toEqual(["tech", "tech"]);
  });
});

describe("unit:storedSession — the token is over and not renewed (#5370)", () => {
  const session = parseSession(JSON.stringify({ access_token: "a", refresh_token: "r", expires_at: 1, user: { id: "u1" } }));
  const KEY = "sb_publishable_x";
  const call = async (url: string, bearer: string | null, stored: typeof session | "locked") => {
    const send = vi.fn(async () => new Response("[]"));
    const f = guardedFetch(KEY, async () => (stored === "locked" ? Promise.reject(new Error("locked")) : stored), send as unknown as typeof fetch);
    const err = await f(url, { method: "POST", headers: bearer ? { Authorization: `Bearer ${bearer}` } : {} }).then(() => null, (e: unknown) => e);
    return { sent: send.mock.calls.length, err };
  };
  it("broken or empty records are no sign-in", () => {
    for (const raw of [null, "", "{", "null", "{}", JSON.stringify({ access_token: "a", refresh_token: "", user: { id: "u" } }), JSON.stringify({ access_token: "a", refresh_token: "r" })]) expect(parseSession(raw)).toBeNull();
    expect(session?.user.id).toBe("u1");
  });
  it("a signed-in person's request with the public key does not go out: «no network» — never a try, never a refusal", async () => {
    for (const bearer of [KEY, null])
      for (const url of ["https://x/rest/v1/customers", "https://x/rest/v1/rpc/create_job", "https://x/storage/v1/object/photos/a.jpg", "https://x/functions/v1/apple-token"]) {
        const r = await call(url, bearer, session);
        expect(r.sent).toBe(0);
        expect(classify(r.err)).toBe("network");
        // …and as the text supabase-js makes of it (ops.ts wraps it)
        expect(classify(new Error(`TypeError: ${NOT_RENEWED}`))).toBe("network");
        expect(needsSignIn(r.err)).toBe(false);
      }
    expect((await call("https://x/rest/v1/customers", KEY, "locked")).sent).toBe(0);
  });
  it("goes: with a token; signed out; the sign-in itself; the client's page", async () => {
    expect((await call("https://x/rest/v1/customers", "jwt", session)).sent).toBe(1);
    expect((await call("https://x/rest/v1/customers", KEY, null)).sent).toBe(1);
    expect((await call("https://x/auth/v1/token?grant_type=refresh_token", KEY, session)).sent).toBe(1);
    expect((await call("https://x/rest/v1/rpc/portal_estimate", KEY, session)).sent).toBe(1);
  });
});

describe("unit:companyGate (#5370)", () => {
  it("the state, every case: a signed-in person without the server's answer is never «none» or «out» (the demo)", () => {
    for (const uid of [null, "u1"])
      for (const companies of [0, 1])
        for (const confirmedFor of [null, "u1", "u2"])
          for (const waitOver of [false, true]) {
            const want: CompanyState = !uid ? "out" : companies ? "company" : confirmedFor === "u1" ? "none" : waitOver ? "noAnswer" : "waiting";
            expect(`${uid}/${companies}/${confirmedFor}/${waitOver}: ${companyState({ uid, companies, confirmedFor, waitOver })}`).toBe(`${uid}/${companies}/${confirmedFor}/${waitOver}: ${want}`);
          }
  });
  it("the screen by the state: public pages are never covered; the way in — not while waiting; the return from Google says «Нет связи»", () => {
    const pages = { public: ["/p/abc", "/f/abc", "/legal/terms"], wayIn: ["/auth/sign-in", "/auth/terms", "/auth/invite"], back: ["/auth/callback"], app: ["/", "/today", "/plan", "/payments", "/figures/x", "/auth/company", "/auth/trade", "/client/p"] };
    const want: Record<CompanyState, Record<keyof typeof pages, string>> = {
      out: { public: "app", wayIn: "app", back: "app", app: "app" },
      company: { public: "app", wayIn: "app", back: "app", app: "app" },
      none: { public: "app", wayIn: "app", back: "app", app: "app" },
      waiting: { public: "app", wayIn: "app", back: "app", app: "wait" },
      noAnswer: { public: "app", wayIn: "app", back: "noConnection", app: "noConnection" },
    };
    for (const [st, row] of Object.entries(want)) for (const [kind, w] of Object.entries(row)) for (const path of pages[kind as keyof typeof pages]) expect(`${st} ${path}: ${gate(st as CompanyState, path)}`).toBe(`${st} ${path}: ${w}`);
  });
  it("what waits to be sent: mine in every company and the ownerless; a broken record says nothing", () => {
    const o = (userId?: string) => ({ id: "x", ...(userId ? { owner: { userId, companyId: "c" } } : {}) });
    expect(unsentKept(JSON.stringify([o("u1"), o("u2"), o()]), "u1")).toBe(2);
    for (const raw of [null, "{", "{}"]) expect(unsentKept(raw, "u1")).toBe(0);
  });
});
