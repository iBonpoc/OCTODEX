/**
 * #1329, decision (б) (руководитель смены 40, 16.12.2026): «Вернуть» on the Gutters canvas is not the store's undo — it WRITES the
 * drawing as it was, by the same path as any edit (`commit` → the canvas's own «Назад» history → `saver.flush` of the measurement's
 * elements). One write, a failed one stays «не отправлено» and is sent again; the canvas's «Назад / Вперёд» stays whole. So what the
 * «Вернуть» writes must be exactly the elements of the drawing before the action — this test; `undoBrand.test.ts` holds the rule by name.
 */
import { describe, expect, it } from "vitest";
import { addDownspout, addRun, flipFace, removeElement, restoreRemoved, setCapOff } from "../src/modules/gutters/canvas/edit";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS, diffElements, toElements } from "../src/modules/gutters/canvas/model";
import { houseSides, type Drawing } from "../src/modules/gutters/geometry";

const M = "m1";
const empty: Drawing = { runs: [], downspouts: [] };
const line = (d: Drawing, id: string, a: [number, number], b: [number, number]) => addRun(d, id, a, b, DEFAULT_RUN_ATTRS);
const before = addDownspout(line(line(empty, "r1", [0, 0], [480, 0]), "r2", [480, 0], [480, 240]), "d1", [120, 0], 36, DEFAULT_DS_ATTRS);
const rows = (d: Drawing) => [...toElements(d, M)].sort((a, b) => a.id.localeCompare(b.id));
/** what the flush of «Вернуть» writes over the state after the action: the rows saved back and the ones removed */
const writeOf = (after: Drawing, back: Drawing) => diffElements(toElements(after, M), toElements(back, M));

describe("#1329 (б): «Вернуть» on the canvas writes the drawing before, by the same path as an edit", () => {
  it("С1: a deleted gutter — «Вернуть» writes back exactly the rows it took (its downspout too), nothing else", () => {
    const after = removeElement(before, "r1");
    const back = restoreRemoved(after, before, "r1");
    expect(rows(back)).toEqual(rows(before));
    const w = writeOf(after, back);
    expect(w.remove).toEqual([]);
    expect(w.save.map((e) => e.id).sort()).toEqual(["d1", "r1"]);
  });
  it("С2: the face turned, a cap taken off — «Вернуть» (the same edit again) writes the same meaning: the face and the caps as they were", () => {
    // written as explicit values, not a key taken away (edit.ts: «a key that is gone could stay in the stored copy») — so the meaning is compared
    const side = (d: Drawing) => d.runs.map((r) => houseSides(d)(r));
    expect(side(flipFace(flipFace(before, "r1"), "r1"))).toEqual(side(before));
    const capBack = setCapOff(setCapOff(before, "r2", 1, true), "r2", 1, false);
    expect(capBack.runs.map((r) => [!!r.noCap?.[0], !!r.noCap?.[1]])).toEqual(before.runs.map((r) => [!!r.noCap?.[0], !!r.noCap?.[1]]));
    expect(writeOf(setCapOff(before, "r2", 1, true), capBack).remove).toEqual([]);
  });
  it("С3: «Вернуть» to the drawing before (a split corner, a join, «Оставить так») — a write of `before` itself: nothing left half-undone", () => {
    const after = removeElement(removeElement(before, "d1"), "r2");
    const w = writeOf(after, before);
    expect(w.remove).toEqual([]);
    expect(rows({ ...after, runs: [...after.runs, ...before.runs.filter((r) => !after.runs.some((x) => x.id === r.id))], downspouts: before.downspouts })).toEqual(rows(before));
    expect(w.save.map((e) => e.id).sort()).toEqual(["d1", "r2"]);
  });
});
