/**
 * #1080 (docs/specs/86 С1–С6): a photo of another device — the signed addresses of cloud/signedPhotos.ts (batching, the
 * 15 minutes with a renewal 2 minutes before the end, a miss asked again in 1, 2, 4 minutes) and the object's name kept one with uploadPhoto.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { forgetSignedPhotos, MISS_RETRY_MAX_MS, MISS_RETRY_MS, needsCloud, photoKey, RENEW_BEFORE_MS, SIGN_BATCH, SIGN_SECONDS, SignedPhotos, signedPhotosOf, type SignFn } from "../src/cloud/signedPhotos";

const tick = () => new Promise((r) => setTimeout(r, 0));

function setup(answer: (paths: string[]) => { path: string; signedUrl: string | null; error: string | null }[] | Error = (ps) => ps.map((p) => ({ path: p, signedUrl: `https://s/${p}?n`, error: null }))) {
  let now = 1_000_000;
  const calls: string[][] = [];
  const timers: { f: () => void; ms: number }[] = [];
  const sign: SignFn = async (paths, seconds) => {
    expect(seconds).toBe(SIGN_SECONDS);
    calls.push(paths);
    const a = answer(paths);
    if (a instanceof Error) throw a;
    return a;
  };
  const sp = new SignedPhotos(sign, () => now, ((f: () => void, ms: number) => (timers.push({ f, ms }), 0)) as never);
  return { sp, calls, timers, at: (ms: number) => (now = 1_000_000 + ms) };
}

describe("#1080 the object's name", () => {
  it("is the one uploadPhoto writes (companyId/fileId.jpg)", () => {
    expect(photoKey("c1", "f1")).toBe("c1/f1.jpg");
    const ops = readFileSync(path.join(__dirname, "../src/cloud/ops.ts"), "utf8");
    expect(ops).toContain("const key = `${companyId}/${fileId}.jpg`;");
  });

  it("С15: a photo whose row says the file has not come is never asked; one not known (an old cache) is asked as before", () => {
    expect(needsCloud({ id: "a", inCloud: false })).toBe(false);
    expect(needsCloud({ id: "a", inCloud: true })).toBe(true);
    expect(needsCloud({ id: "a" })).toBe(true);
  });

  it("only a photo without a copy here and not refused / preparing is asked of the cloud", () => {
    expect(needsCloud({ id: "a" })).toBe(true);
    expect(needsCloud({ id: "a", uri: "file:///a.jpg" })).toBe(false);
    expect(needsCloud({ id: "a", upload: { failed: "refused" } })).toBe(false);
    expect(needsCloud({ id: "a", upload: { failed: "preparing" } })).toBe(false);
  });
});

describe("#1080 SignedPhotos", () => {
  it("С1: the photos asked in one tick go in one request; the address comes and the screen is told", async () => {
    const { sp, calls } = setup();
    const told = vi.fn();
    sp.subscribe(told);
    expect(sp.url("c/1.jpg")).toBeUndefined();
    expect(sp.url("c/2.jpg")).toBeUndefined();
    expect(sp.url("c/1.jpg")).toBeUndefined();
    await tick();
    expect(calls).toEqual([["c/1.jpg", "c/2.jpg"]]);
    expect(told).toHaveBeenCalledTimes(1);
    expect(sp.url("c/1.jpg")).toBe("https://s/c/1.jpg?n");
    await tick();
    expect(calls).toHaveLength(1); // kept: not asked again
  });

  it("С2: renewed 2 minutes before the address ends — the old address keeps showing; after the hour — none", async () => {
    const { sp, calls, at } = setup();
    sp.url("c/1.jpg");
    await tick();
    at(SIGN_SECONDS * 1000 - RENEW_BEFORE_MS - 1);
    expect(sp.url("c/1.jpg")).toBe("https://s/c/1.jpg?n");
    await tick();
    expect(calls).toHaveLength(1);
    at(SIGN_SECONDS * 1000 - RENEW_BEFORE_MS);
    expect(sp.url("c/1.jpg")).toBe("https://s/c/1.jpg?n");
    await tick();
    expect(calls).toHaveLength(2);
  });

  it("С2: an address past its hour is never given", async () => {
    const { sp, at } = setup();
    sp.url("c/1.jpg");
    await tick();
    at(SIGN_SECONDS * 1000);
    expect(sp.url("c/1.jpg")).toBeUndefined();
  });

  it("С3: no object yet — the picture sign, asked again only after a minute, and the screen is told then", async () => {
    const { sp, calls, timers, at } = setup((ps) => ps.map((p) => ({ path: p, signedUrl: null, error: "Object not found" })));
    const told = vi.fn();
    sp.subscribe(told);
    sp.url("c/1.jpg");
    await tick();
    expect(sp.url("c/1.jpg")).toBeUndefined();
    await tick();
    expect(calls).toHaveLength(1);
    expect(timers.map((t) => t.ms)).toEqual([MISS_RETRY_MS]);
    at(MISS_RETRY_MS);
    timers[0]!.f();
    expect(told).toHaveBeenCalledTimes(2);
    expect(sp.url("c/1.jpg")).toBeUndefined();
    await tick();
    expect(calls).toHaveLength(2);
  });

  it("С15: the row now says «the file is in the cloud» — a miss from before (the file on its way) is asked again at once", async () => {
    let has = false;
    const { sp, calls } = setup((ps) => ps.map((p) => ({ path: p, signedUrl: has ? `https://s/${p}` : null, error: has ? null : "Object not found" })));
    sp.url("c/1.jpg");
    await tick();
    sp.url("c/1.jpg");
    await tick();
    expect(calls).toHaveLength(1); // a minute to wait
    has = true;
    sp.url("c/1.jpg", true);
    await tick();
    expect(calls).toHaveLength(2);
    expect(sp.url("c/1.jpg", true)).toBe("https://s/c/1.jpg");
  });

  it("С15: «in the cloud» said while the request was on its way — that request's miss is asked again at once", async () => {
    let free: () => void = () => {};
    const calls: string[][] = [];
    const sp = new SignedPhotos(async (ps) => {
      calls.push(ps);
      if (calls.length === 1) await new Promise<void>((r) => (free = r));
      return ps.map((p) => ({ path: p, signedUrl: calls.length > 1 ? `https://s/${p}` : null, error: calls.length > 1 ? null : "Object not found" }));
    }, () => 0, (() => 0) as never);
    sp.url("c/1.jpg"); // the row: not yet
    await tick();
    sp.url("c/1.jpg", true); // the store read again meanwhile: uploaded
    free();
    await tick();
    await tick();
    sp.url("c/1.jpg", true);
    await tick();
    expect(calls).toHaveLength(2);
    expect(sp.url("c/1.jpg", true)).toBe("https://s/c/1.jpg");
  });

  it("С15: a miss while the row already said «in the cloud» waits as any miss (no asking on every showing)", async () => {
    const { sp, calls } = setup((ps) => ps.map((p) => ({ path: p, signedUrl: null, error: "Object not found" })));
    sp.url("c/1.jpg", true);
    await tick();
    sp.url("c/1.jpg", true);
    await tick();
    expect(calls).toHaveLength(1);
  });

  it("С4: no network — every photo a miss (no crash), asked again in a minute", async () => {
    const { sp, calls, at } = setup(() => new Error("Failed to fetch"));
    sp.url("c/1.jpg");
    sp.url("c/2.jpg");
    await tick();
    expect(sp.url("c/1.jpg")).toBeUndefined();
    await tick();
    expect(calls).toHaveLength(1);
    at(MISS_RETRY_MS);
    sp.url("c/1.jpg");
    await tick();
    expect(calls).toHaveLength(2);
  });

  it("С4: a renewal without the network keeps the living address", async () => {
    let fail = false;
    const { sp, at } = setup((ps) => (fail ? new Error("offline") : ps.map((p) => ({ path: p, signedUrl: `https://s/${p}`, error: null }))));
    sp.url("c/1.jpg");
    await tick();
    fail = true;
    at(SIGN_SECONDS * 1000 - RENEW_BEFORE_MS);
    sp.url("c/1.jpg");
    await tick();
    expect(sp.url("c/1.jpg")).toBe("https://s/c/1.jpg");
  });

  it("С5: a long grid goes in parts of at most SIGN_BATCH; one asked while on its way is not asked twice", async () => {
    const { sp, calls } = setup();
    const keys = Array.from({ length: SIGN_BATCH + 5 }, (_, i) => `c/${i}.jpg`);
    for (const k of keys) sp.url(k);
    await tick();
    expect(calls.map((c) => c.length)).toEqual([SIGN_BATCH, 5]);
  });

  it("С2: an open screen that does not move is woken at the renewal (a timer), the old address shown until the new one comes", async () => {
    const { sp, calls, timers, at } = setup();
    const told = vi.fn();
    sp.subscribe(told);
    sp.url("c/1.jpg");
    await tick();
    expect(timers.map((t) => t.ms)).toEqual([SIGN_SECONDS * 1000 - RENEW_BEFORE_MS]);
    at(SIGN_SECONDS * 1000 - RENEW_BEFORE_MS - 1); // the timer fires a millisecond early
    timers[0]!.f();
    expect(told).toHaveBeenCalledTimes(2);
    expect(sp.url("c/1.jpg")).toBe("https://s/c/1.jpg?n");
    await tick();
    expect(calls).toHaveLength(2);
  });

  it("С3: a timer that fires a millisecond early still asks again (the tile is not left empty)", async () => {
    const { sp, calls, timers, at } = setup((ps) => ps.map((p) => ({ path: p, signedUrl: null, error: "Object not found" })));
    sp.url("c/1.jpg");
    await tick();
    at(MISS_RETRY_MS - 1);
    timers[0]!.f();
    sp.url("c/1.jpg");
    await tick();
    expect(calls).toHaveLength(2);
  });

  it("С3: misses wait longer and longer — 1, 2, 4, 4 minutes", async () => {
    const { sp, timers, at } = setup((ps) => ps.map((p) => ({ path: p, signedUrl: null, error: "Object not found" })));
    let t = 0;
    for (let i = 0; i < 4; i++) {
      sp.url("c/1.jpg");
      await tick();
      t += timers[i]!.ms;
      at(t);
    }
    expect(timers.map((x) => x.ms)).toEqual([MISS_RETRY_MS, 2 * MISS_RETRY_MS, MISS_RETRY_MAX_MS, MISS_RETRY_MAX_MS]);
  });

  it("С6: an answer that comes after clear() is dropped", async () => {
    let free: () => void = () => {};
    const sp = new SignedPhotos(async (ps) => {
      await new Promise<void>((r) => (free = r));
      return ps.map((p) => ({ path: p, signedUrl: `https://s/${p}`, error: null }));
    }, () => 0, (() => 0) as never);
    sp.url("c/1.jpg");
    await tick();
    sp.clear();
    free();
    await tick();
    await tick();
    sp.url("c/2.jpg"); // nothing of the old answer kept
    expect(sp.url("c/1.jpg")).toBeUndefined();
  });

  it("С6: another person or company — a new set; sign-out forgets it", () => {
    const sign: SignFn = async () => [];
    const a = signedPhotosOf("u1", "c1", sign);
    expect(signedPhotosOf("u1", "c1", sign)).toBe(a);
    const b = signedPhotosOf("u1", "c2", sign);
    expect(b).not.toBe(a);
    expect(signedPhotosOf("u2", "c2", sign)).not.toBe(b);
    const c = signedPhotosOf("u2", "c2", sign);
    forgetSignedPhotos();
    expect(signedPhotosOf("u2", "c2", sign)).not.toBe(c);
  });

  it("С6: clear() forgets the addresses (another person signed in on this phone)", async () => {
    const { sp, calls } = setup();
    sp.url("c/1.jpg");
    await tick();
    sp.clear();
    expect(sp.url("c/1.jpg")).toBeUndefined();
    await tick();
    expect(calls).toHaveLength(2);
  });
});
