/**
 * #4230 Б: the parts' numbers are the same on every phone and after a reload (canvas/seq.ts). С1–С8 — the scenarios of the leader's
 * «да» (11.12): an old drawing keeps the numbers the contractor saw; opening and leaving the canvas writes nothing; two phones offline.
 */
import { describe, expect, it } from "vitest";
import { fromElements, toElements, type ElementRow, type MeasurementRow, type MeasurementStore } from "@/modules/gutters/canvas/model";
import { makeSaver } from "@/modules/gutters/canvas/draftStore";
import { partNos } from "@/modules/gutters/canvas/partNo";
import { inOrder, numberMissing, withSeq } from "@/modules/gutters/canvas/seq";
import { findCorners, toMeasurement, type Drawing } from "@/modules/gutters/geometry";
import { MIXED } from "./gutterSeqGoldenInputs";

const json = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
/** the server reads the rows by id (cloud/repo.ts `live(…, byId)`) */
const fromServer = (rows: readonly ElementRow[]) => fromElements(json([...rows].sort((a, b) => (a.id < b.id ? -1 : 1))));
const nums = (d: Drawing) => {
  const n = partNos(d);
  return { run: Object.fromEntries(n.run), ds: Object.fromEntries(n.ds), outlet: Object.fromEntries(n.outlet) };
};
const M: MeasurementRow = { id: "m", label: null, status: "ready", propertyId: "p", leadId: null };

function recorder() {
  const calls: { save: string[]; remove: string[] }[] = [];
  const store: MeasurementStore = {
    load: async () => null,
    save: async (_m, ch) => {
      calls.push({ save: ch.save.map((e) => e.id), remove: ch.remove });
    },
  };
  return { calls, store };
}

describe("unit:gutterSeq — the parts' order is the same on every phone (#4230 Б)", () => {
  it("С1: a drawing numbered on one phone reads back in the same order from the server — the numbers and the corner's stock", () => {
    const d = numberMissing(structuredClone(MIXED));
    const rows = toElements(d, "m");
    expect(rows.map((r) => r.attrs.seq)).toEqual([1, 2, 3, 1, 2, 3]);
    const other = fromServer(rows);
    expect(other.runs.map((r) => r.id)).toEqual(d.runs.map((r) => r.id));
    expect(nums(other)).toEqual(nums(d));
    // the corner is of its first gutter's kind: the same gutter on both phones (#4177 corner_mixed)
    expect(toMeasurement(other).corners).toEqual(toMeasurement(d).corners);
  });

  it("С1 (red before): without the ordinal the server's order changes the numbers and the corner's stock", () => {
    const d = structuredClone(MIXED);
    const other = fromServer(toElements(d, "m"));
    expect(nums(other).run).not.toEqual(nums(d).run);
    expect(toMeasurement(other).corners.map((c) => c.profile)).not.toEqual(toMeasurement(d).corners.map((c) => c.profile));
  });

  it("С2: an old drawing (no seq) keeps the order it came in — nothing is sorted, nothing written", () => {
    const rows = json(toElements(structuredClone(MIXED), "m"));
    expect(rows.every((r) => !("seq" in r.attrs))).toBe(true);
    const d = fromElements(rows);
    expect(d.runs.map((r) => r.id)).toEqual(["z-run", "a-run", "m-run"]);
    expect(numberMissing(d).runs.map((r) => [r.id, r.seq])).toEqual([["z-run", 1], ["a-run", 2], ["m-run", 3]]);
    expect(nums(numberMissing(d))).toEqual(nums(d));
  });

  it("С3: opening and leaving the canvas without an edit writes nothing — though the old drawing is numbered on the screen", async () => {
    const { calls, store } = recorder();
    const saver = makeSaver(store);
    const d = fromElements(json(toElements(structuredClone(MIXED), "m")));
    saver.seed(toElements(d, "m"), M);
    const shown = numberMissing(d);
    // unmount, the app sent away, «Готово»: each flushes
    expect(await saver.flush(M, toElements(shown, "m"))).toBe("nothing");
    expect(await saver.flush(M, toElements(shown, "m"))).toBe("nothing");
    expect(calls).toEqual([]);
  });

  it("С4: the first real edit writes every old part with its number (this phone's order is fixed), then only the changed", async () => {
    const { calls, store } = recorder();
    const saver = makeSaver(store);
    const d = fromElements(json(toElements(structuredClone(MIXED), "m")));
    saver.seed(toElements(d, "m"), M);
    const shown = numberMissing(d);
    const edited = { ...shown, runs: shown.runs.map((r) => (r.id === "a-run" ? { ...r, lengthIn: 181 } : r)) };
    expect(await saver.flush(M, toElements(edited, "m"))).toBe("saved");
    expect(calls[0]!.save.sort()).toEqual(["a-ds", "a-run", "m-ds", "m-run", "z-ds", "z-run"]);
    const again = { ...edited, runs: edited.runs.map((r) => (r.id === "z-run" ? { ...r, lengthIn: 241 } : r)) };
    await saver.flush(M, toElements(again, "m"));
    expect(calls[1]!.save).toEqual(["z-run"]);
  });

  it("С5: the measurement's own field alone (accuracy) writes no element — a ready measurement is not made a draft by the numbers", async () => {
    const { calls, store } = recorder();
    const saver = makeSaver(store);
    const d = fromElements(json(toElements(structuredClone(MIXED), "m")));
    saver.seed(toElements(d, "m"), M);
    expect(await saver.flush({ ...M, accuracy: "tape" }, toElements(numberMissing(d), "m"))).toBe("saved");
    expect(calls).toEqual([{ save: [], remove: [] }]);
  });

  it("С6: a new part gets the next number; a copy holding another's number gets its own; a part brought back keeps its own", () => {
    const d = numberMissing(structuredClone(MIXED));
    const r0 = d.runs[0]!;
    const added = withSeq({ ...d, runs: [...d.runs, { ...r0, id: "new", seq: undefined }] }, d);
    expect(added.runs.map((r) => [r.id, r.seq])).toEqual([["z-run", 1], ["a-run", 2], ["m-run", 3], ["new", 4]]);
    const split = withSeq({ ...d, runs: [...d.runs, { ...r0, id: "piece" }] }, d); // a copy of z-run: its seq 1 is held
    expect(split.runs.find((r) => r.id === "piece")!.seq).toBe(4);
    expect(split.runs.find((r) => r.id === "z-run")!.seq).toBe(1);
    const gone = { ...d, runs: d.runs.filter((r) => r.id !== "z-run") };
    const back = withSeq({ ...gone, runs: [...gone.runs, d.runs[0]!] }, gone); // «Отменить»: appended, keeps 1 → back in its place
    expect(back.runs.map((r) => r.id)).toEqual(["z-run", "a-run", "m-run"]);
    expect(nums(back)).toEqual(nums(d));
    expect(withSeq(d, d)).toBe(d);
  });

  it("С7: two phones offline gave the same number — the id decides, the same on every phone; nobody is renumbered", () => {
    const d = numberMissing(structuredClone(MIXED));
    const a = { ...d.runs[0]!, id: "b-new", seq: 4 }, b = { ...d.runs[0]!, id: "a-new", seq: 4 };
    const rows = toElements({ ...d, runs: [...d.runs, a, b] }, "m");
    const one = fromServer(rows), two = fromElements(json([...rows].reverse()));
    expect(one.runs.map((r) => r.id)).toEqual(["z-run", "a-run", "m-run", "a-new", "b-new"]);
    expect(two.runs.map((r) => r.id)).toEqual(one.runs.map((r) => r.id));
    // an edit on that phone leaves both 4s (a part already there is never renumbered)
    expect(withSeq(one, one).runs.map((r) => r.seq)).toEqual([1, 2, 3, 4, 4]);
  });

  it("С8: a part an old build added (no seq) comes after the numbered; the old build's round trip keeps the number", () => {
    const d = numberMissing(structuredClone(MIXED));
    const rows = toElements(d, "m");
    const old = json({ ...rows[0]!, id: "0-old", attrs: { ...rows[0]!.attrs, seq: undefined } });
    const got = fromServer([...rows, old]);
    expect(got.runs.map((r) => r.id)).toEqual(["z-run", "a-run", "m-run", "0-old"]);
    expect(numberMissing(got).runs.at(-1)!.seq).toBe(4);
    // the old build (before #4230) spreads attrs into the run and writes them back whole: the seq rides along
    const oldBuild = { ...rows[1]!, attrs: { ...rows[1]!.attrs } };
    expect(oldBuild.attrs.seq).toBe(2);
  });

  it("the ordinal is never the engine's, nor a run's attrs", () => {
    const d = fromServer(toElements(numberMissing(structuredClone(MIXED)), "m"));
    expect(d.runs.every((r) => !("seq" in r.attrs))).toBe(true);
    const m = toMeasurement(d);
    expect(JSON.stringify(m)).not.toContain("seq");
    expect(findCorners(d).map((c) => c.id)).toEqual(findCorners(numberMissing(structuredClone(MIXED))).map((c) => c.id));
  });

  it("a stored seq that is not a whole number from 1 is none", () => {
    const rows = json(toElements(structuredClone(MIXED), "m"));
    rows[0]!.attrs.seq = "1";
    rows[1]!.attrs.seq = 0;
    rows[2]!.attrs.seq = 2.5;
    expect(fromElements(rows).runs.every((r) => r.seq === undefined)).toBe(true);
    expect(inOrder([])).toEqual([]);
  });
});
