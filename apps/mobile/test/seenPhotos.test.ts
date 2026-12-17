/**
 * #1080 PR-2 (docs/specs/86 С8–С12): a photo of another device, once seen, is kept on the phone (cloud/seenPhotos.ts) —
 * per person, at most SEEN_MAX_BYTES (the oldest go), no half file after a failed download, wiped at the sign-out.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { forgetSeenPhotos, SEEN_MAX_BYTES, SeenPhotos, seenPhotosOf, setSeenFs, type SeenFs } from "../src/cloud/seenPhotos";

const tick = () => new Promise((r) => setTimeout(r, 0));
const ROOT = "file:///c/Caches/seen";

/** an in-memory file system: uri → { size, modified } */
function memFs(o: { fail?: boolean; size?: number } = {}) {
  const files = new Map<string, { size: number; modified: number }>();
  let clock = 0;
  const downloads: string[] = [];
  const fs: SeenFs = {
    root: () => ROOT,
    exists: (uri) => files.has(uri) || [...files.keys()].some((k) => k.startsWith(`${uri}/`)),
    download: async (url, uri) => {
      downloads.push(url);
      await Promise.resolve(); // the file is written when the download ends
      files.set(uri, { size: o.size ?? 1000, modified: ++clock }); // the file appears, half written on a failure
      if (o.fail) throw new Error("network");
    },
    list: (dir) => {
      const out = new Map<string, { uri: string; size: number; modified: number; dir?: boolean }>();
      for (const [k, v] of files) {
        if (!k.startsWith(`${dir}/`)) continue;
        const rest = k.slice(dir.length + 1);
        const i = rest.indexOf("/");
        if (i < 0) out.set(k, { uri: k, ...v });
        else out.set(`${dir}/${rest.slice(0, i)}`, { uri: `${dir}/${rest.slice(0, i)}`, size: 0, modified: 0, dir: true });
      }
      return [...out.values()];
    },
    remove: (uri, dir) => {
      if (dir) for (const k of [...files.keys()]) if (k.startsWith(`${uri}/`)) files.delete(k);
      files.delete(uri);
    },
  };
  return { fs, files, downloads };
}

afterEach(() => setSeenFs(undefined));

describe("#1080 PR-2 SeenPhotos", () => {
  it("С8: a photo shown by its address is kept once; then it is shown from the phone's file (no address, no network)", async () => {
    const { fs, files, downloads } = memFs();
    const seen = new SeenPhotos(fs, "u1");
    const told = vi.fn();
    seen.subscribe(told);
    expect(seen.uri("f1")).toBeUndefined();
    seen.keep("f1", "https://s/f1");
    seen.keep("f1", "https://s/f1"); // the same showing again while it loads: one download
    await tick();
    expect(downloads).toEqual(["https://s/f1"]);
    expect(told).toHaveBeenCalledTimes(1);
    expect(seen.uri("f1")).toBe(`${ROOT}/u1/f1.jpg`);
    expect(files.has(`${ROOT}/u1/f1.jpg`)).toBe(true);
    seen.keep("f1", "https://s/f1-new");
    await tick();
    expect(downloads).toHaveLength(1); // kept: never again
  });

  it("С8: after a restart the kept file is found on the phone", () => {
    const { fs, files } = memFs();
    files.set(`${ROOT}/u1/f1.jpg`, { size: 1, modified: 1 });
    expect(new SeenPhotos(fs, "u1").uri("f1")).toBe(`${ROOT}/u1/f1.jpg`);
  });

  it("С9: another person on this phone does not get what the first one saw", () => {
    const { fs, files } = memFs();
    files.set(`${ROOT}/u1/f1.jpg`, { size: 1, modified: 1 });
    expect(new SeenPhotos(fs, "u2").uri("f1")).toBeUndefined();
  });

  it("С10: a download that failed leaves no half file and is tried again at the next showing", async () => {
    const { fs, files, downloads } = memFs({ fail: true });
    const seen = new SeenPhotos(fs, "u1");
    seen.keep("f1", "https://s/f1");
    await tick();
    await tick();
    expect(files.size).toBe(0);
    expect(seen.uri("f1")).toBeUndefined();
    seen.keep("f1", "https://s/f1");
    await tick();
    expect(downloads).toHaveLength(2);
  });

  it("С11: above the limit the oldest files go, never the one just kept", async () => {
    const half = Math.ceil(SEEN_MAX_BYTES / 2);
    const { fs, files } = memFs({ size: half });
    const seen = new SeenPhotos(fs, "u1");
    for (const id of ["a", "b", "c"]) {
      seen.keep(id, `https://s/${id}`);
      await tick();
    }
    expect(files.has(`${ROOT}/u1/b.jpg`)).toBe(true);
    expect(files.has(`${ROOT}/u1/a.jpg`)).toBe(false);
    expect(files.has(`${ROOT}/u1/c.jpg`)).toBe(true);
    expect(seen.uri("a")).toBeUndefined();
  });

  it("С12: the sign-out wipes every person's kept photos; a download that ends after it leaves nothing", async () => {
    const { fs, files } = memFs();
    setSeenFs(fs);
    files.set(`${ROOT}/u2/old.jpg`, { size: 1, modified: 1 });
    const seen = seenPhotosOf("u1")!;
    seen.keep("f1", "https://s/f1"); // on its way
    forgetSeenPhotos();
    await tick();
    await tick();
    expect(files.size).toBe(0);
    expect(seenPhotosOf("u1")).not.toBe(seen);
  });

  it("the web: no folder — nothing kept, nothing asked", () => {
    setSeenFs(null);
    expect(seenPhotosOf("u1")).toBeNull();
    expect(() => forgetSeenPhotos()).not.toThrow();
  });
});
