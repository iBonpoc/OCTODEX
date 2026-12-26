import { describe, expect, it } from "vitest";
import { addPicked, batchText, pickLimit, PHOTO_PICK_MAX } from "../src/features/photoPickBatch";
import { photoSource } from "../src/features/photoPickRoute";
import { markUndo, NO_UNDO } from "../src/data/undo";

const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";
const DESKTOP = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130 Safari/537.36";

describe("photoSource — what a press on «Фото» opens (#5473)", () => {
  it("the phone — the sheet «Снять фото» / «Выбрать из галереи», never the camera at once", () => {
    for (const os of ["ios", "android"]) expect(photoSource(os, "")).toBe("sheet");
  });
  it("a browser on an Android phone — the same sheet (Chrome may offer no camera without `capture`)", () => expect(photoSource("web", ANDROID)).toBe("sheet"));
  it("a browser on an iPhone or a computer — the browser's own picker", () => {
    for (const ua of [IPHONE, DESKTOP, ""]) expect(photoSource("web", ua)).toBe("library");
  });
});

describe("addPicked — several photos from the gallery (#5473)", () => {
  const assets = ["a", "b", "c"].map((uri) => ({ uri }));
  const undo = markUndo(() => true);
  const say = (k: string, v: Record<string, number>) => `${k.slice(6)} ${Object.values(v).join("/")}`;
  it("each goes the one-photo way, in order; one that cannot be read does not stop the rest; every «Вернуть» is kept", async () => {
    const added: string[] = [];
    const steps: string[] = [];
    const r = await addPicked(assets, 20, async (a) => {
      if (a.uri === "b") throw new Error("cannot decode");
      return { uri: `${a.uri}.jpg` };
    }, (got) => ("uri" in got ? (added.push(got.uri), undo) : false), (i, n) => steps.push(`${i}/${n}`));
    expect(added).toEqual(["a.jpg", "c.jpg"]);
    expect(steps).toEqual(["1/3", "2/3", "3/3"]);
    expect(r).toEqual({ added: 2, unread: 1, over: 0, undos: [undo, undo] });
    expect(batchText(say, r)).toBe("addedOf 2/3 · unread 1");
  });
  it("all are made first, then added at once; a place that refuses (null, «nothing to take back») did not add", async () => {
    const log: string[] = [];
    const answers = [null, NO_UNDO, undo];
    const r = await addPicked(assets, 20, async (a) => (log.push(`make ${a.uri}`), { uri: a.uri }), (got) => (log.push(`add ${"uri" in got ? got.uri : ""}`), answers.shift()));
    expect(log).toEqual(["make a", "make b", "make c", "add a", "add b", "add c"]);
    expect({ added: r.added, unread: r.unread, undos: r.undos.length }).toEqual({ added: 1, unread: 2, undos: 1 });
  });
  it("over the limit is counted apart; all added or none — said as such", async () => {
    const prep = async (a: { uri: string }) => ({ uri: a.uri });
    expect(batchText(say, await addPicked(assets, 2, prep, () => undefined))).toBe("addedOf 2/3 · over 1");
    expect(batchText(say, await addPicked(assets, 20, prep, () => undefined))).toBe("added 3");
    expect(batchText(say, await addPicked(assets, 20, prep, () => false))).toBe("notAdded 3");
  });
  it("the limit: 20, less where the place takes less, never under one", () => {
    expect(pickLimit()).toBe(PHOTO_PICK_MAX);
    expect(pickLimit(3)).toBe(3);
    expect(pickLimit(0)).toBe(1);
    expect(pickLimit(100)).toBe(PHOTO_PICK_MAX);
  });
});
