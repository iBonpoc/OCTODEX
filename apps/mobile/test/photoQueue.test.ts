import { describe, expect, it } from "vitest";
import type { Op } from "@/cloud/ops";
import { demoQueuePhotoIds, photoIdOf, queuedPhotoIds, waitingPhotos } from "@/data/photoQueue";

const visitAdd = (id: string): Op => ({ k: "photo.add", id, visitId: "v1", stage: "before", uri: `file:///photos/${id}.jpg` });
const visitRetry = (id: string): Op => ({ k: "photo.retry", id, visitId: "v1", uri: `file:///photos/${id}.jpg` });
const gutterAdd = (id: string): Op => ({ k: "module.op", module: "gutters", kind: "photo.add", payload: { f: { id, measurementId: "m1", elementId: null, uri: "file:///x.jpg", at: "2026-12-02T12:00:00Z" } } });
const gutterRetry = (id: string): Op => ({ k: "module.op", module: "gutters", kind: "photo.retry", payload: { id, uri: "file:///x.jpg" } });

describe("#786 Ф-1б: photos in the queue", () => {
  it("a visit's photo.add and photo.retry carry their photo", () => {
    expect(photoIdOf(visitAdd("p1"))).toBe("p1");
    expect(photoIdOf(visitRetry("p2"))).toBe("p2");
  });
  it("a module's photo.add (payload.f.id) and photo.retry (payload.id) carry their photo", () => {
    expect(photoIdOf(gutterAdd("g1"))).toBe("g1");
    expect(photoIdOf(gutterRetry("g2"))).toBe("g2");
  });
  it("other ops carry no photo: photo.remove, a module's other op, a file, an expense", () => {
    expect(photoIdOf({ k: "photo.remove", id: "p1", visitId: "v1" } as Op)).toBeUndefined();
    expect(photoIdOf({ k: "module.op", module: "gutters", kind: "photo.remove", payload: { id: "g1" } })).toBeUndefined();
    expect(photoIdOf({ k: "module.op", module: "gutters", kind: "measurement.save", payload: { m: { id: "m1" } } })).toBeUndefined();
    expect(photoIdOf({ k: "file.add", id: "f1", customerId: "c1" })).toBeUndefined();
    expect(photoIdOf(undefined)).toBeUndefined();
  });
  it("a broken op of an older build (no id, no payload) is not a photo and does not throw", () => {
    expect(photoIdOf({ k: "photo.add", visitId: "v1", stage: "before" } as unknown as Op)).toBeUndefined();
    expect(photoIdOf({ k: "module.op", module: "gutters", kind: "photo.add" } as unknown as Op)).toBeUndefined();
    expect(photoIdOf({ k: "module.op", module: "gutters", kind: "photo.add", payload: { f: "x" } } as unknown as Op)).toBeUndefined();
  });
  it("each photo once, in queue order: an add and its retry are one photo", () => {
    const items = [visitAdd("p1"), gutterAdd("g1"), { k: "visit.step" } as unknown as Op, visitRetry("p1"), gutterRetry("g2")].map((op) => ({ op }));
    expect(queuedPhotoIds(items)).toEqual(["p1", "g1", "g2"]);
    expect(queuedPhotoIds([])).toEqual([]);
  });
  it("waiting = queued and not refused: a photo with an upload mark has its own note", () => {
    const photos = [
      { id: "p1" },
      { id: "p2", upload: { failed: "refused", at: "x" } },
      { id: "p3", upload: { failed: "preparing", at: "x" } },
      { id: "p4" }, // sent: not in the queue
    ];
    expect(waitingPhotos(photos, ["p1", "p2", "p3"]).map((p) => p.id)).toEqual(["p1"]);
    expect(waitingPhotos(photos, new Set(["p1", "p4"])).map((p) => p.id)).toEqual(["p1", "p4"]);
    expect(waitingPhotos(photos, [])).toEqual([]);
  });
});

describe("#786 Ф-1б: «из них фото: K» counts only my unsent ops here", async () => {
  const { unsentOf, unsentPhotosOf } = await import("@/data/outboxOwner");
  const me = { userId: "u1", companyId: "c1" };
  const item = (op: Op, owner?: { userId: string; companyId: string }) => ({ id: Math.random().toString(36), op, at: "2026-12-02T12:00:00Z", tries: 0, ...(owner ? { owner } : {}) });
  it("photos of the same ops unsentOf counts, each once", () => {
    const items = [item(visitAdd("p1"), me), item(visitRetry("p1"), me), item(gutterAdd("g1"), me), item({ k: "visit.step" } as unknown as Op, me), item(visitAdd("x"), { userId: "u2", companyId: "c1" }), item(visitAdd("y"), { userId: "u1", companyId: "c9" })];
    expect(unsentOf(items, "u1", (c) => c === "c1")).toBe(4);
    expect(unsentPhotosOf(items, "u1", (c) => c === "c1")).toBe(2);
    expect(unsentPhotosOf(items, null)).toBe(0);
  });
});

describe("#786 Ф-1б: the demo's queue (rule 16)", () => {
  it("an older save without photoId reads as before: no photos, nothing thrown; new entries name theirs once", () => {
    const old = JSON.parse('[{"id":"q1","label":"photo.add","at":"2026-11-30T10:00:00Z"},{"id":"q2","label":"visit.step","at":"2026-11-30T10:01:00Z"}]');
    expect(demoQueuePhotoIds(old)).toEqual([]);
    expect(demoQueuePhotoIds([...old, { id: "q3", label: "photo.add", at: "x", photoId: "p1" }, { id: "q4", label: "photo.retry", at: "x", photoId: "p1" }, { photoId: 5 }, null as unknown as { photoId?: unknown }])).toEqual(["p1"]);
  });
});
