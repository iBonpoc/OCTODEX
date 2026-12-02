/**
 * #1523 (G-photo-path Ф-4): a web photo survives a reload. Red before: a `blob:` of an earlier page was dead for the screen
 * (liveUri → undefined) and for the upload (fetch → «gone»). A fake IndexedDB: the file is kept when made, revived at the
 * start while a record names it, swept when no record does and it is old; unreadable records keep everything.
 */
import { afterEach, describe, expect, it } from "vitest";
import { clearRevived, photoFileUri } from "@/data/photoPath";
import { keepOnWeb, reviveKept, type KeptPhoto, type WebPhotoDb } from "@/data/webPhotos";
import { namesIn, SWEEP_MIN_AGE_MS } from "@/data/localFiles";
import { liveUri } from "@/features/photoUri";
import { liveUri as gutterLive } from "@/modules/gutters/photoUri";

function fakeDb(start: KeptPhoto[] = []): WebPhotoDb & { rows: Map<string, KeptPhoto> } {
  const rows = new Map(start.map((p) => [p.key, p]));
  return { rows, all: async () => [...rows.values()], put: async (p) => void rows.set(p.key, p), del: async (k) => void rows.delete(k) };
}
const blob = (s: string) => new Blob([s], { type: "image/jpeg" });
const OLD = "blob:http://localhost:8081/1f0e-old";
const NOW = Date.parse("2026-12-02T12:00:00Z");

afterEach(() => clearRevived());

describe("#1523: web photos in IndexedDB", () => {
  it("a photo made on this page is kept under its blob: address; anything else is not", async () => {
    const db = fakeDb();
    expect(await keepOnWeb(OLD, db, NOW, async () => blob("jpg"))).toBe(true);
    expect(db.rows.get(OLD)?.at).toBe(NOW);
    expect(await keepOnWeb("file:///x.jpg", db, NOW, async () => blob("x"))).toBe(false);
    expect(await keepOnWeb(OLD, null, NOW, async () => blob("x"))).toBe(false);
    expect(await keepOnWeb(OLD, db, NOW, async () => Promise.reject(new Error("dead")))).toBe(false);
  });

  it("before the start a dead blob: is nothing (the picture sign); after it the screen and the upload read the revived address", async () => {
    expect(liveUri(OLD)).toBeUndefined();
    const db = fakeDb([{ key: OLD, blob: blob("jpg"), at: NOW - 3 * SWEEP_MIN_AGE_MS }]);
    const named = namesIn(JSON.stringify({ photos: [{ id: "p1", uri: OLD }] }))!;
    const r = await reviveKept(db, named, NOW, () => "blob:http://localhost:8081/new-1");
    expect(r).toEqual({ revived: 1, gone: 0 });
    expect(liveUri(OLD)).toBe("blob:http://localhost:8081/new-1");
    expect(gutterLive(OLD)).toBe("blob:http://localhost:8081/new-1");
    expect(photoFileUri(OLD)).toBe("blob:http://localhost:8081/new-1");
    expect(db.rows.has(OLD)).toBe(true);
  });

  it("a kept file no record names: old — goes; young (another tab just made it) — stays", async () => {
    const young = "blob:http://localhost:8081/young";
    const db = fakeDb([
      { key: OLD, blob: blob("a"), at: NOW - SWEEP_MIN_AGE_MS },
      { key: young, blob: blob("b"), at: NOW - 1000 },
    ]);
    const r = await reviveKept(db, new Set(), NOW, (b) => `blob:new/${b.size}`);
    expect(r).toEqual({ revived: 1, gone: 1 });
    expect(db.rows.has(OLD)).toBe(false);
    expect(db.rows.has(young)).toBe(true);
  });

  it("records that cannot be read (named null): nothing goes, all are revived", async () => {
    const db = fakeDb([{ key: OLD, blob: blob("a"), at: 0 }]);
    expect(await reviveKept(db, null, NOW, () => "blob:new")).toEqual({ revived: 1, gone: 0 });
    expect(db.rows.has(OLD)).toBe(true);
  });

  it("a record names a blob: by its last part (the queue's op and the photo); a broken row is skipped", async () => {
    expect([...namesIn(JSON.stringify([{ op: { k: "photo.add", uri: OLD } }]))!]).toEqual(["1f0e-old"]);
    const db = fakeDb();
    db.rows.set("x", undefined as unknown as KeptPhoto);
    expect(await reviveKept(db, new Set(), NOW, () => "blob:new")).toEqual({ revived: 0, gone: 0 });
  });

  it("revived once: a second start does not make another address", async () => {
    const db = fakeDb([{ key: OLD, blob: blob("a"), at: NOW }]);
    let n = 0;
    await reviveKept(db, null, NOW, () => `blob:new/${++n}`);
    await reviveKept(db, null, NOW, () => `blob:new/${++n}`);
    expect(liveUri(OLD)).toBe("blob:new/1");
  });
});
