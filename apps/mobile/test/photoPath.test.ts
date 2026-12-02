/**
 * #786 Ф-1а (spec G-photo-path §7.9 ТМ1, ТМ15): a photo made for the cloud is kept in the app's permanent folder, not in
 * the cache iOS may empty before the queue sends it; its address is re-rooted after an app update moves the container.
 * A stand-in file system in memory (setKeepFs), the picture maker (expo-image-manipulator) and Supabase.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

// ---- the phone's files: address → bytes; the document folder moves with an update
const disk = new Map<string, number>();
const box = { doc: "file:///var/mobile/Containers/Data/Application/AAA/Documents/", moveFails: false };
const CACHE = "file:///var/mobile/Containers/Data/Application/AAA/Library/Caches/";
let made = 0;
vi.mock("expo-image-manipulator", () => ({
  SaveFormat: { JPEG: "jpeg" },
  ImageManipulator: {
    manipulate: () => ({
      resize() {
        return this;
      },
      async renderAsync() {
        return {
          width: 800, height: 600, release() {},
          async saveAsync() {
            const uri = `${CACHE}ImageManipulator/made-${++made}.jpg`;
            disk.set(uri, 300_000);
            return { uri };
          },
        };
      },
      release() {},
    }),
  },
}));
vi.mock("../src/data/localFiles", () => ({ dropPickedCopy: () => false, keptHere: () => {} }));
const uploads: string[] = [];
const thenable = (v: unknown) => ({ then: (r: (x: unknown) => unknown, j?: (e: unknown) => unknown) => Promise.resolve(v).then(r, j) });
vi.mock("../src/cloud/client", () => ({
  supabase: {
    from: () => ({
      update: () => ({ eq: () => thenable({ error: null, status: 200 }) }),
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null, status: 200 }) }) }),
    }),
    storage: { from: () => ({ upload: async (key: string) => (uploads.push(key), { error: null }) }) },
  },
}));

const { keepForever, photoFileUri, rerooted, keepDirOf, setKeepFs, KEEP_DIR } = await import("../src/data/photoPath");
// the phone's file system in memory: the document folder moves with an update; a move may fail
setKeepFs({
  docDir: () => box.doc,
  ensureDir: () => {},
  move: (f, d) => {
    if (box.moveFails) throw new Error("disk full");
    const to = d + f.slice(f.lastIndexOf("/") + 1);
    disk.set(to, disk.get(f)!);
    disk.delete(f);
    return to;
  },
});
const { prepareForCloud } = await import("../src/data/photoShrink");
const { uploadPhoto } = await import("../src/cloud/ops");
const { liveUri } = await import("../src/features/photoUri");
const { liveUri: gutterLiveUri } = await import("../src/modules/gutters/photoUri");

/** iOS empties the app's cache (low storage, a long time offline) */
const emptyCache = () => [...disk.keys()].filter((k) => k.startsWith(CACHE)).forEach((k) => disk.delete(k));

beforeEach(() => {
  disk.clear();
  uploads.length = 0;
  box.doc = "file:///var/mobile/Containers/Data/Application/AAA/Documents/";
  box.moveFails = false;
  vi.stubGlobal("fetch", async (u: string) => {
    if (!disk.has(u)) throw new TypeError("Network request failed");
    return { blob: async () => ({ size: disk.get(u)!, type: "image/jpeg" }) };
  });
});

describe("rerooted — a kept photo's address in this run", () => {
  const OLD = "file:///var/mobile/Containers/Data/Application/AAA/Documents/octo-photos/p1.jpg";
  const NEW_DOC = "file:///var/mobile/Containers/Data/Application/BBB/Documents/";
  it("a kept photo moves with the document folder (an app update)", () => {
    expect(rerooted(OLD, NEW_DOC)).toBe(`${NEW_DOC}${KEEP_DIR}/p1.jpg`);
    expect(rerooted(OLD, NEW_DOC.slice(0, -1))).toBe(`${NEW_DOC}${KEEP_DIR}/p1.jpg`);
  });
  it("anything else as it is: an old queue's cache path, the web's blob:, no address, no document folder", () => {
    const cache = `${CACHE}ImageManipulator/x.jpg`;
    expect(rerooted(cache, NEW_DOC)).toBe(cache);
    expect(rerooted("blob:http://localhost/1", NEW_DOC)).toBe("blob:http://localhost/1");
    expect(rerooted(undefined, NEW_DOC)).toBeUndefined();
    expect(rerooted(OLD, null)).toBe(OLD);
    expect(keepDirOf("file:///d")).toBe(`file:///d/${KEEP_DIR}/`);
  });
});

describe("keepForever — into the permanent folder, never lost", () => {
  it("a file in the cache moves; one already kept stays; the web's blob: and no file system — as it is", () => {
    const u = `${CACHE}ImageManipulator/a.jpg`;
    disk.set(u, 1);
    const k = keepForever(u);
    expect(k).toBe(`${box.doc}${KEEP_DIR}/a.jpg`);
    expect(disk.has(k) && !disk.has(u)).toBe(true);
    expect(keepForever(k)).toBe(k);
    expect(keepForever("blob:http://localhost/1")).toBe("blob:http://localhost/1");
    expect(keepForever(u, null)).toBe(u);
  });
  it("a failed move keeps the address it had (the photo is not lost for it)", () => {
    const u = `${CACHE}ImageManipulator/b.jpg`;
    disk.set(u, 1);
    box.moveFails = true;
    expect(keepForever(u)).toBe(u);
    expect(disk.has(u)).toBe(true);
  });
});

describe("ТМ1: the cache emptied before the send — the photo still goes", () => {
  it("prepareForCloud keeps the file in the permanent folder; the cache emptied; uploadPhoto sends it", async () => {
    const r = await prepareForCloud({ uri: `${CACHE}ImagePicker/orig.heic`, width: 4000, height: 3000 }, false);
    expect(r.ok && r.uri.startsWith(`${box.doc}${KEEP_DIR}/`)).toBe(true);
    emptyCache();
    expect(await uploadPhoto("c1", "f1", (r as { uri: string }).uri)).toBeNull();
    expect(uploads).toEqual(["c1/f1.jpg"]);
  });
  it("an app update moves the container: the queued address is re-rooted, the photo goes and is shown", async () => {
    const r = await prepareForCloud({ uri: `${CACHE}ImagePicker/orig.heic`, width: 800, height: 600 }, false);
    const queued = (r as { uri: string }).uri;
    // the update: the same files under a new container
    const NEW = "file:///var/mobile/Containers/Data/Application/BBB/Documents/";
    for (const [k, v] of [...disk]) if (k.startsWith(box.doc)) (disk.delete(k), disk.set(NEW + k.slice(box.doc.length), v));
    box.doc = NEW;
    expect(photoFileUri(queued)).toBe(`${NEW}${KEEP_DIR}/${queued.slice(queued.lastIndexOf("/") + 1)}`);
    expect(liveUri(queued)).toBe(photoFileUri(queued));
    // a Gutters measurement's photo is shown by its own copy of the rule — the same address
    expect(gutterLiveUri(queued)).toBe(photoFileUri(queued));
    expect(await uploadPhoto("c1", "f2", queued)).toBeNull();
    expect(uploads).toEqual(["c1/f2.jpg"]);
  });
  it("ТМ15: an old queue's cache address is read as it is (sent while the file is there)", async () => {
    const old = `${CACHE}ImageManipulator/old.jpg`;
    disk.set(old, 200_000);
    expect(photoFileUri(old)).toBe(old);
    expect(await uploadPhoto("c1", "f3", old)).toBeNull();
    expect(uploads).toEqual(["c1/f3.jpg"]);
  });
});
