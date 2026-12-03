/**
 * unit:gutterAutoStep — WHEN the estimate step of a measurement's card runs by itself (#3027; #3674 «один раз за заход», #3673 the 1280
 * panel, #3678 п.4) and the words without an estimate number (#3675). Scenarios — spec 33 П23.13 С7, С10.
 */
import { describe, expect, it } from "vitest";
import { tFor } from "@/i18n/translate";
import { addToLabel, autoStepDecide, autoStepStart, joinedSaid, type AutoStepState } from "@/modules/gutters/view/autoStep";

const on = { money: true, panel: false, ownLink: false };
/** run the card's effect over a list of renders; the acts it took */
function run(start: AutoStepState, renders: Partial<typeof on & { who: string | null }>[]) {
  let s = start;
  return renders.map((r) => {
    const { next, act } = autoStepDecide(s, { ...on, who: s.who, ...r });
    s = next;
    return act;
  });
}

describe("after «Готово» on the canvas (from=draw): once per arrival", () => {
  it("С7: the first render steps; the next renders (the store saved, the card re-rendered) — never again", () => {
    expect(run(autoStepStart("lead-1", true), [{}, {}, {}])).toEqual(["step", "none", "none"]);
  });
  it("an arrival that is not from the canvas — no step (opening a card never writes)", () => {
    expect(run(autoStepStart("lead-1", false), [{}, {}])).toEqual(["none", "none"]);
  });
});

describe("a link while the card is open: once per link", () => {
  it("С10: a draft gets its lead — one step; then nothing more", () => {
    expect(run(autoStepStart(null, false), [{}, { who: "lead-1", ownLink: true }, {}, {}])).toEqual(["none", "step", "none", "none"]);
  });
  it("lead A → lead B without a draft in between is a move, not a link — no step (#3674)", () => {
    expect(run(autoStepStart("lead-A", false), [{ who: "lead-B" }])).toEqual(["none"]);
  });
  it("A → draft → B: the second link is a new link — a step", () => {
    expect(run(autoStepStart("lead-A", false), [{ who: null }, { who: "lead-B", ownLink: true }])).toEqual(["none", "step"]);
  });
  it("a link that does not step (moved between leads) still says the link it made", () => {
    expect(run(autoStepStart("lead-A", false), [{ who: "lead-B", ownLink: true }])).toEqual(["say"]);
  });
});

describe("who may not: a tech — never by itself (С9)", () => {
  it("after «Готово» and after a link — no step; the link made is still said", () => {
    expect(run(autoStepStart("lead-1", true), [{ money: false }])).toEqual(["none"]);
    expect(run(autoStepStart(null, false), [{ money: false, who: "lead-1", ownLink: true }])).toEqual(["say"]);
  });
});

describe("#3673: the 1280 panel beside «Замеры»", () => {
  it("a link made IN the panel — the step runs there", () => {
    expect(run(autoStepStart(null, false), [{ panel: true }, { panel: true, who: "lead-1", ownLink: true }])).toEqual(["none", "step"]);
  });
  it("a link made elsewhere (the card's screen over the panel) — the panel stays quiet: the step never runs twice", () => {
    expect(run(autoStepStart(null, false), [{ panel: true, who: "lead-1" }, { panel: true, who: "lead-1" }])).toEqual(["none", "none"]);
  });
  it("the panel shows a card just drawn (no from=draw there) — no step, it was the canvas's", () => {
    expect(run(autoStepStart("lead-1", false), [{ panel: true }])).toEqual(["none"]);
  });
});

describe("#3675: an estimate made offline has no number yet — the words say «в смету»", () => {
  const ru = tFor("ru");
  const en = tFor("en");
  const es = tFor("es");
  it("with a number — the number; without — words, no gap at the end", () => {
    expect(joinedSaid(ru, "EST-0012")).toBe("Замер добавлен в смету EST-0012");
    expect(joinedSaid(ru, undefined)).toBe("Замер добавлен в смету");
    expect(joinedSaid(ru, "")).toBe("Замер добавлен в смету");
    expect(addToLabel(ru, "EST-0012")).toBe("Добавить в EST-0012");
    expect(addToLabel(ru, null)).toBe("Добавить в смету");
  });
  it("EN and ES — the same rule", () => {
    for (const t of [en, es]) {
      expect(joinedSaid(t, null).trim()).toBe(joinedSaid(t, null));
      expect(joinedSaid(t, null)).not.toMatch(/\{n\}|\s$/);
      expect(addToLabel(t, null)).not.toMatch(/\{n\}|\s$/);
    }
    expect(addToLabel(en, null)).toBe("Add to the estimate");
    expect(addToLabel(es, null)).toBe("Añadir al estimado");
  });
});
