/**
 * #1080 PR-2 (docs/specs/86 С8–С14): a photo of another device, once seen, is kept on the phone (cloud/seenPhotos.ts) —
 * per person and company, downloaded to a part and moved in place whole, «here» checked again, at most SEEN_MAX_BYTES (the
 * oldest go), the folders of other people and companies left removed, wiped at the sign-out; pickUrl — the order a tile reads.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  forgetSeenPhotos, pickUrl, SEEN_MAX_BYTES, SEEN_RECHECK_MS, SEEN_RETRY_MS, SeenPhotos, seenPhotosOf, setSeenFs, type SeenFs,
} from "../src/cloud/seenPhotos";

const tick = () => new Promise((r) => setTimeout(r, 0));
const ROOT = "file:///c/Caches/seen/";
const R = ROOT.slice(0, -1);
const U = "u1";
const C = "c1";
const at = (f: string, u = U, c = C) => `${R}/${u}/${c}/${f}.jpg`;

/** an in-memory file system: uri → { size, modified }; folders are implied by the paths (their uri ends with «/») */
function memFs(o: { fail?: boolean; size?: number } = {}) {
  const files = new Map<string, { size: number; modified: number }>();
  let clock = 0;
  const downloads: string[] = [];
  const fs: SeenFs = {
    root: () => ROOT,
    exists: (uri) => files.has(uri) || [...files.keys()].some((k) => k.startsWith(`${uri.replace(/\/$/, "")}/`)),
    download: async (url, uri) => {
      downloads.push(url);
      files.set(uri, { size: o.size ?? 1000, modified: ++clock }); // written as it comes: a cut one stays half
      await Promise.resolve();
      if (o.fail) throw new Error("network");
    },
    move: (from, to) => {
      const f = files.get(from)!;
      files.delete(from);
      files.set(to, f);
    },
    list: (dir) => {
      const d = dir.replace(/\/$/, "");
      const out = new Map<string, { uri: string; size: number; modified: number; dir?: boolean }>();
      for (const [k, v] of files) {
        if (!k.startsWith(`${d}/`)) continue;
        const rest = k.slice(d.length + 1);
        const i = rest.indexOf("/");
        if (i < 0) out.set(k, { uri: k, ...v });
        else out.set(`${d}/${rest.slice(0, i)}/`, { uri: `${d}/${rest.slice(0, i)}/`, size: 0, modified: 0, dir: true });
      }
      return [...out.values()];
    },
    remove: (uri, dir) => {
      if (dir) for (const k of [...files.keys()]) if (k.startsWith(uri.endsWith("/") ? uri : `${uri}/`)) files.delete(k);
      files.delete(uri);
    },
  };
  return { fs, files, downloads };
}

afterEach(() => setSeenFs(undefined));

describe("#1080 PR-2 SeenPhotos", () => {
  it("С8: a photo shown by its address is kept once, whole; then it is shown from the phone's file", async () => {
    const { fs, files, downloads } = memFs();
    const seen = new SeenPhotos(fs, U, C);
    const told = vi.fn();
    seen.subscribe(told);
    expect(seen.uri("f1")).toBeUndefined();
    seen.keep("f1", "https://s/f1");
    seen.keep("f1", "https://s/f1"); // the same showing again while it loads: one download
    await tick();
    expect(downloads).toEqual(["https://s/f1"]);
    expect(told).toHaveBeenCalledTimes(1);
    expect(seen.uri("f1")).toBe(at("f1"));
    expect([...files.keys()]).toEqual([at("f1")]); // no part left
    seen.keep("f1", "https://s/f1-new");
    await tick();
    expect(downloads).toHaveLength(1);
  });

  it("С8: after a restart the kept file is found on the phone", () => {
    const { fs, files } = memFs();
    files.set(at("f1"), { size: 1, modified: 1 });
    expect(new SeenPhotos(fs, U, C).uri("f1")).toBe(at("f1"));
  });

  it("С9: another person, or the same person in another company, does not get it", () => {
    const { fs, files } = memFs();
    files.set(at("f1"), { size: 1, modified: 1 });
    expect(new SeenPhotos(fs, "u2", C).uri("f1")).toBeUndefined();
    expect(new SeenPhotos(fs, U, "c2").uri("f1")).toBeUndefined();
  });

  it("С10: a download that failed leaves no part and is not tried again for a minute", async () => {
    let now = 0;
    const { fs, files, downloads } = memFs({ fail: true });
    const seen = new SeenPhotos(fs, U, C, () => now);
    seen.keep("f1", "https://s/f1");
    await tick();
    await tick();
    expect(files.size).toBe(0);
    seen.keep("f1", "https://s/f1");
    await tick();
    expect(downloads).toHaveLength(1);
    now = SEEN_RETRY_MS;
    seen.keep("f1", "https://s/f1");
    await tick();
    expect(downloads).toHaveLength(2);
  });

  it("С10: a part a cut download left (the phone switched off) is never shown and goes", async () => {
    const { fs, files } = memFs();
    files.set(`${at("f1")}.x1.part`, { size: 10, modified: 1 });
    const seen = new SeenPhotos(fs, U, C);
    expect(seen.uri("f1")).toBeUndefined();
    seen.keep("f2", "https://s/f2");
    await tick();
    expect(files.has(`${at("f1")}.x1.part`)).toBe(false);
  });

  it("С10: while a download is on its way (or cut by a switched-off phone) the photo's file is not there — only its part", async () => {
    const { fs } = memFs();
    const seen = new SeenPhotos(fs, U, C);
    seen.keep("f1", "https://s/f1");
    expect(new SeenPhotos(fs, U, C).uri("f1")).toBeUndefined(); // the app opened anew mid-download
    await tick();
    expect(seen.uri("f1")).toBe(at("f1"));
  });

  it("С12: a download that ends after the sign-out leaves nothing", async () => {
    const { fs, files } = memFs();
    setSeenFs(fs);
    seenPhotosOf(U, C, [C])!.keep("f1", "https://s/f1");
    forgetSeenPhotos();
    await tick();
    await tick();
    expect(files.size).toBe(0);
  });

  it("С11: above the limit the oldest files go, never the one just kept", async () => {
    const half = Math.ceil(SEEN_MAX_BYTES / 2);
    const { fs, files } = memFs({ size: half });
    const seen = new SeenPhotos(fs, U, C);
    for (const id of ["a", "b", "c"]) {
      seen.keep(id, `https://s/${id}`);
      await tick();
    }
    expect(files.has(at("a"))).toBe(false);
    expect(files.has(at("b"))).toBe(true);
    expect(files.has(at("c"))).toBe(true);
    expect(seen.uri("a")).toBeUndefined();
  });

  it("С12: the sign-out wipes every kept photo; a download that ends after it leaves nothing, not even over a new sign-in's file", async () => {
    const { fs, files } = memFs();
    setSeenFs(fs);
    files.set(at("old", "u2"), { size: 1, modified: 1 });
    const seen = seenPhotosOf(U, C, [C])!;
    seen.keep("f1", "https://s/f1"); // on its way
    forgetSeenPhotos();
    const again = seenPhotosOf(U, C, [C])!;
    expect(again).not.toBe(seen);
    again.keep("f1", "https://s/f1"); // the same person signed in again: their own download
    await tick();
    await tick();
    expect([...files.keys()]).toEqual([at("f1")]);
    expect(again.uri("f1")).toBe(at("f1"));
  });

  it("С13: opening the app removes other people's folders and those of companies the person left", () => {
    const { fs, files } = memFs();
    setSeenFs(fs);
    files.set(at("a", "u2", C), { size: 1, modified: 1 });
    files.set(at("b", U, "gone"), { size: 1, modified: 1 });
    files.set(at("c", U, C), { size: 1, modified: 1 });
    files.set(at("d", U, "c2"), { size: 1, modified: 1 });
    seenPhotosOf(U, C, [C, "c2"]);
    expect([...files.keys()].sort()).toEqual([at("c"), at("d", U, "c2")].sort());
  });

  it("С14: «the file is here» is checked again after 30 s (iOS may empty Caches)", () => {
    let now = 0;
    const { fs, files } = memFs();
    files.set(at("f1"), { size: 1, modified: 1 });
    const seen = new SeenPhotos(fs, U, C, () => now);
    expect(seen.uri("f1")).toBe(at("f1"));
    files.clear();
    expect(seen.uri("f1")).toBe(at("f1")); // believed for a while
    now = SEEN_RECHECK_MS;
    expect(seen.uri("f1")).toBeUndefined();
  });

  it("an id that is not a plain id is never a path", () => {
    const { fs } = memFs();
    const seen = new SeenPhotos(fs, U, C);
    expect(seen.uri("../x")).toBeUndefined();
    expect(seen.uri("")).toBeUndefined();
    expect(new SeenPhotos(fs, "", C).uri("f1")).toBeUndefined();
  });

  it("the web: no folder — nothing kept, nothing asked", () => {
    setSeenFs(null);
    expect(seenPhotosOf(U, C, [C])).toBeNull();
    expect(() => forgetSeenPhotos()).not.toThrow();
  });
});

describe("#1080 pickUrl — the order a tile reads", () => {
  const photos = (url?: string) => ({ url: vi.fn(() => url) });
  const kept = (file?: string) => ({ uri: vi.fn(() => file), keep: vi.fn() });

  it("the copy on this phone first; nothing asked", () => {
    const ph = photos("https://s");
    expect(pickUrl({ id: "f", uri: "file:///mine.jpg" }, { companyId: C, photos: ph, kept: kept() })).toBe("file:///mine.jpg");
    expect(ph.url).not.toHaveBeenCalled();
  });

  it("then the kept file — no signed address asked", () => {
    const ph = photos("https://s");
    expect(pickUrl({ id: "f" }, { companyId: C, photos: ph, kept: kept("file:///seen/f.jpg") })).toBe("file:///seen/f.jpg");
    expect(ph.url).not.toHaveBeenCalled();
  });

  it("then the signed address, and the phone keeps the picture", () => {
    const k = kept();
    expect(pickUrl({ id: "f" }, { companyId: C, photos: photos("https://s/f"), kept: k })).toBe("https://s/f");
    expect(k.keep).toHaveBeenCalledWith("f", "https://s/f");
  });

  it("a refused photo, the demo, the web without a folder", () => {
    expect(pickUrl({ id: "f", upload: { failed: "refused" } }, { companyId: C, photos: photos("x"), kept: kept() })).toBeUndefined();
    expect(pickUrl({ id: "f" }, {})).toBeUndefined();
    expect(pickUrl({ id: "f" }, { companyId: C, photos: photos("https://s/f"), kept: null })).toBe("https://s/f");
  });
});
