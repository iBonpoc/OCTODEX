import { describe, expect, it } from "vitest";
import { capAfterFlip, endCapAction } from "../src/modules/gutters/draw/endCapAction";
import { flipFace, setCapOff } from "../src/modules/gutters/canvas/edit";
import { capSide, houseSides } from "../src/modules/gutters/geometry";

// #3443 (founder 02.12, #3429: «включить-выключить End Cap я бы сделал типа как удалить»): the end cap's window has one action under
// the face's row — «Удалить End Cap» on an end with a cap, «Поставить End Cap» on an end without one; never both, never tiles
describe("С8, С8а: End Cap window — which action (spec 72 §4.4)", () => {
  it("С8: a cap on the end — «Удалить End Cap»", () => expect(endCapAction(false)).toBe("remove"));
  it("С8а: no cap — «Поставить End Cap»", () => expect(endCapAction(true)).toBe("put"));
});

// the action and its «Вернуть»: off then on gives the same ends back (the toast's undo is setCapOff(…, !off))
describe("С8: End Cap — remove and «Вернуть»", () => {
  const d = { runs: [{ id: "r1", a: [0, 0], b: [100, 0], attrs: {} }], downspouts: [] } as unknown as Parameters<typeof setCapOff>[0];
  it("removes the cap of that end only", () => {
    const off = setCapOff(d, "r1", 1, true);
    expect(off.runs[0]!.noCap).toEqual([false, true]);
  });
  it("«Вернуть» puts it back; the same drawing when nothing changes", () => {
    const off = setCapOff(d, "r1", 1, true);
    expect(setCapOff(off, "r1", 1, false).runs[0]!.noCap).toEqual([false, false]);
    expect(setCapOff(off, "r1", 1, true)).toBe(off);
  });
});

// design- and crm-review #3443 (blocking): the face's row said «End Cap станет L» under the title «End Cap · L» on one of the two ends —
// it was given the line's side, not this end's. Both ends: the row's letter is where THIS cap stands after the flip, never the title's
describe("End Cap: the face's row names the side after the flip, on both ends", () => {
  const d = { runs: [{ id: "r1", a: [0, 0], b: [100, 0], attrs: {} }], downspouts: [] } as unknown as Parameters<typeof flipFace>[0];
  for (const end of [0, 1] as const) {
    it(`end ${end}`, () => {
      const title = capSide(end, houseSides(d)(d.runs[0]!));
      const flipped = flipFace(d, "r1");
      const after = capSide(end, houseSides(flipped)(flipped.runs[0]!));
      expect(capAfterFlip(title)).toBe(after);
      expect(capAfterFlip(title)).not.toBe(title);
    });
  }
});
