import { describe, expect, it } from "vitest";
import { saveStep } from "../src/modules/gutters/draw/saveStep";

type Wrote = "saved" | "nothing" | "failed";
const run = async (writes: Wrote[], here: boolean[] = [], back: boolean[] = []) => {
  const log: string[] = [];
  const end = await saveStep({
    write: async () => { const w = writes.shift() ?? "nothing"; log.push(w); return w; },
    mark: async () => { log.push("mark"); },
    here: () => here.shift() ?? true,
    back: () => back.shift() ?? false,
  });
  return { end, log };
};

describe("#5523: «Готово» / «Смета» — write, «✓ Сохранено», the next screen", () => {
  it("written: the mark, then on", async () => expect(await run(["saved"])).toEqual({ end: "go", log: ["saved", "mark", "nothing"] }));
  it("С3 not written: no mark and no way on", async () => expect(await run(["failed"])).toEqual({ end: "failed", log: ["failed"] }));
  it("С4 the person left while the mark stood: nothing opens over where they are", async () => expect((await run(["saved"], [true, false])).end).toBe("left"));
  it("left during the write: not even the mark", async () => expect(await run(["saved"], [false])).toEqual({ end: "left", log: ["saved"] }));
  it("«‹» pressed during the write: no mark, the way back once it has ended — refused or not (review of PR 1)", async () => {
    expect(await run(["saved"], [], [true])).toEqual({ end: "back", log: ["saved"] });
    expect(await run(["failed"], [], [true])).toEqual({ end: "back", log: ["failed"] });
    expect((await run(["saved", "saved"], [], [false, true])).end).toBe("back");
  });
  it("«Назад» while the mark stood is written before the next screen; refused — no way on", async () => {
    expect((await run(["saved", "saved"])).end).toBe("go");
    expect((await run(["saved", "failed"])).end).toBe("failed");
  });
});
