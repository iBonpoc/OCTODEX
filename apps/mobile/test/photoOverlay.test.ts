import { describe, expect, it } from "vitest";
import type { DB } from "../src/data/types";
import type { OwnedItem } from "../src/data/outboxOwner";
import { keepQueuedPhotos } from "../src/data/photoOverlay";

/** #4982 (К1): a photo whose add / removal still waits keeps the phone's copy over a read from the server. */
const me = { userId: "u1", companyId: "c1" };
const other = { userId: "u2", companyId: "c1" };
const q = (id: string, op: object, owner: typeof me | null = me): OwnedItem => ({ id, op, at: "2026-12-20T00:00:00Z", tries: 3, stuck: true, ...(owner ? { owner } : {}) }) as unknown as OwnedItem;
const file = (id: string, extra: object = {}) => ({ id, kind: "photo", at: "2026-12-20T00:00:00Z", ...extra });
const photo = (id: string) => ({ id, kind: "before", at: "2026-12-20T00:00:00Z", uri: `file:///${id}.jpg` });
const phone = (): DB => ({ visits: [{ id: "v1", photos: [photo("p1"), photo("p2")] }], files: [file("f1", { customerId: "c1" }), file("g1", { measurementId: "m1" }), file("f0")] }) as unknown as DB;
const read = (): DB => ({ visits: [{ id: "v1", photos: [photo("p1")] }], files: [file("f0")] }) as unknown as DB;
const fileIds = (d: DB) => (d.files ?? []).map((f) => f.id).sort();
const visitPhotos = (d: DB) => d.visits[0]!.photos.map((p) => p.id);

describe("a read from the server under my queued photos", () => {
  it("a stuck photo of a visit, of a client and of a module — back from the phone", () => {
    const out = keepQueuedPhotos(read(), phone(), [
      q("a", { k: "photo.add", id: "p2", visitId: "v1", stage: "before" }),
      q("b", { k: "file.add", id: "f1", customerId: "c1" }),
      q("c", { k: "module.op", module: "gutters", kind: "photo.add", payload: { f: { id: "g1", measurementId: "m1" } } }),
    ], me);
    expect(visitPhotos(out)).toEqual(["p1", "p2"]);
    expect(fileIds(out)).toEqual(["f0", "f1", "g1"]);
  });
  it("a stuck removal: the photo does not come back with the read", () => {
    const out = keepQueuedPhotos(read(), phone(), [q("a", { k: "photo.remove", id: "f0" }), q("b", { k: "photo.remove", id: "p1" })], me);
    expect(fileIds(out)).toEqual([]);
    expect(visitPhotos(out)).toEqual([]);
  });
  it("added, then removed (the queue's order): gone; a module's removal too", () => {
    const out = keepQueuedPhotos(read(), phone(), [q("a", { k: "file.add", id: "f1", customerId: "c1" }), q("b", { k: "photo.remove", id: "f1" }), q("c", { k: "module.op", module: "gutters", kind: "photo.remove", payload: { id: "f0" } })], me);
    expect(fileIds(out)).toEqual([]);
  });
  it("only mine (an older op with no owner is mine); none waiting — the read as it is", () => {
    const r = read();
    expect(keepQueuedPhotos(r, phone(), [q("a", { k: "file.add", id: "f1", customerId: "c1" }, other)], me)).toBe(r);
    expect(fileIds(keepQueuedPhotos(read(), phone(), [q("a", { k: "file.add", id: "f1", customerId: "c1" }, null)], me))).toEqual(["f0", "f1"]);
    expect(keepQueuedPhotos(r, phone(), [], me)).toBe(r);
  });
  it("a visit's photo whose visit the read has not: not invented; one already on the server: not twice", () => {
    const r = { ...read(), visits: [] } as unknown as DB;
    expect(keepQueuedPhotos(r, phone(), [q("a", { k: "photo.add", id: "p2", visitId: "v1", stage: "before" })], me).visits).toEqual([]);
    const out = keepQueuedPhotos(read(), phone(), [q("a", { k: "photo.add", id: "p1", visitId: "v1", stage: "before" })], me);
    expect(visitPhotos(out)).toEqual(["p1"]);
  });
});
