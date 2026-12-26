import { afterEach, describe, expect, it } from "vitest";
import { addPicked, pickLimit, PHOTO_PICK_MAX } from "../src/features/photoPickBatch";
import { photoSource } from "../src/features/photoPickRoute";

describe("photoSource — what a press on «Фото» opens (#5473)", () => {
  afterEach(() => void delete (globalThis as { __e2ePhotoSource?: string }).__e2ePhotoSource);
  it("the phone — the sheet «Снять фото» / «Выбрать из галереи», never the camera at once", () => {
    for (const os of ["ios", "android"]) expect(photoSource(os)).toBe("sheet");
  });
  it("the web — the browser's own picker", () => expect(photoSource("web")).toBe("library"));
  it("e2e: the web shows the phone's sheet", () => {
    (globalThis as { __e2ePhotoSource?: string }).__e2ePhotoSource = "phone";
    expect(photoSource("web")).toBe("sheet");
  });
});

describe("addPicked — several photos from the gallery (#5473)", () => {
  const assets = ["a", "b", "c"].map((uri) => ({ uri }));
  it("each goes the one-photo way, in order; one that cannot be read does not stop the rest, and is counted", async () => {
    const added: string[] = [];
    const lost = await addPicked(assets, 20, async (a) => {
      if (a.uri === "b") throw new Error("cannot decode");
      return { uri: `${a.uri}.jpg` };
    }, (got) => ("uri" in got ? (added.push(got.uri), true) : false));
    expect(added).toEqual(["a.jpg", "c.jpg"]);
    expect(lost).toBe(1);
  });
  it("one not made anew and not kept by the place is counted; over the limit too", async () => {
    const lost = await addPicked(assets, 2, async (a) => ({ preparing: { uri: a.uri, way: "c2", why: "x" } }), () => false);
    expect(lost).toBe(3);
  });
  it("the limit: 20, less where the place takes less, never under one", () => {
    expect(pickLimit()).toBe(PHOTO_PICK_MAX);
    expect(pickLimit(3)).toBe(3);
    expect(pickLimit(0)).toBe(1);
    expect(pickLimit(100)).toBe(PHOTO_PICK_MAX);
  });
});
