/**
 * #1080 (docs/specs/86 С1–С6): a photo of another device — the signed addresses of cloud/signedPhotos.ts (batching, the
 * hour with a renewal 5 minutes before its end, a miss asked again in a minute) and the object's name kept one with uploadPhoto.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { MISS_RETRY_MS, needsCloud, photoKey, RENEW_BEFORE_MS, SIGN_BATCH, SIGN_SECONDS, SignedPhotos, type SignFn } from "../src/cloud/signedPhotos";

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

  it("С2: renewed 5 minutes before the hour ends — the old address keeps showing; after the hour — none", async () => {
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
