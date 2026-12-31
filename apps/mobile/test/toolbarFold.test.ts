import { describe, expect, it } from "vitest";
import { component, size, space } from "@octo/design-tokens";
import { ru } from "../src/i18n/ru";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";
import { foldLayout, foldLines, foldWordW, linesOf, type FoldSpan } from "../src/ui/toolbarFold";
import { plateBox } from "../src/modules/gutters/draw/dropFrame";
import { DS_KINDS, dsKindPatch, dsKindsFor, OFFERED_PROFILES } from "../src/modules/gutters/canvas/attrs";
import { newDirty, patchDs, patchRun, type NewDefaults } from "../src/modules/gutters/canvas/toolDefaults";
import { draftFor, foldStands, kindChosen, toolPressed } from "../src/modules/gutters/draw/toolRow";
import { MODULE_CHOICES } from "../src/modules/gutters/settings";

// #5559 (founder 30.12): the toolbar folds its row out inside the same plate — at every width, at every edge, in the three languages
const K = component.toolbar;
const frame = 2 * (space[2] + component.hairline);
/** the longest line of an option's word as it is drawn: a row's size, a column's own */
const wordW = (w: string, row: boolean) => Math.max(...foldLines(w).map((l) => foldWordW(l, row ? K.word : K.wordCol, K.wordTrack)));
/** the word with its frame round it (`PicWord`) */
const framed = (w: string, row: boolean) => Math.max(K.cell, wordW(w, row) + 2 * (component.selectedBorder + component.hairline));
/** the closed cells: a phone's row shares the width, the others stand as they are */
const PLACES = [
  ...[375, 390, 430].map((w) => ({ name: `${w} at the bottom / top`, row: true, gap: 0, slots: Array<number>(7).fill((w - 2 * space[3] - frame - size.iconMd) / 7), end: 0 })),
  { name: "844 lying, 820, 1280", row: true, gap: space[1], slots: Array<number>(7).fill(size.hitMin), end: space[1] },
  { name: "a column at a side", row: false, gap: space[1], slots: Array<number>(7).fill(component.dockBtn), end: space[1] },
];
const LANGS = { ru, en, es } as const;
const kinds = (d: Record<string, string>) => ({
  line: OFFERED_PROFILES.map((p) => d[`mod.gutters.attr.p.${p}`]!),
  ds: DS_KINDS.map((x) => d[`mod.gutters.attr.kind.${x.key}`]!),
});

describe("the toolbar's row folded out (#5559)", () => {
  for (const [lang, d] of Object.entries(LANGS)) for (const p of PLACES) it(`${lang}, ${p.name}: equal columns, the words whole and apart, the head under the finger that opened the row`, () => {
    const total = p.slots.reduce((n, x) => n + x, 0) + p.gap * 6;
    for (const [at, words] of [[1, kinds(d).line], [2, kinds(d).ds], [3, undefined]] as const) {
      const l = foldLayout({ slots: p.slots, gap: p.gap, at, count: 4 });
      const all: FoldSpan[] = [...l.options.slice(0, l.before), l.head, ...l.options.slice(l.before)];
      // one after another, from the first cell's edge to the last one's: the plate has nothing to grow by
      expect(all).toHaveLength(5);
      expect(all[0]!.start).toBeCloseTo(0);
      all.forEach((s, i) => i && expect(s.start).toBeCloseTo(all[i - 1]!.start + all[i - 1]!.len));
      expect(all.at(-1)!.start + all.at(-1)!.len).toBeCloseTo(total);
      for (const s of all) { expect(s.len).toBeCloseTo(total / 5); expect(s.len).toBeGreaterThanOrEqual(size.hitMin); }
      if (words) {
        const order = [...words.slice(0, l.before), d["mod.gutters.draw.foldSet"], ...words.slice(l.before)];
        if (p.row) order.forEach((w, i) => i && expect((all[i]!.len - wordW(w, true)) / 2 + (all[i - 1]!.len - wordW(order[i - 1]!, true)) / 2, `«${order[i - 1]}» | «${w}»`).toBeGreaterThanOrEqual(space[1]));
        // across a column the plate gives its width less the hairlines: the frame stands in it
        else for (const w of order) expect(framed(w, false), `«${w}»`).toBeLessThanOrEqual(plateBox().col.w - 2 * component.hairline);
        if (!p.row) expect(total / 5).toBeGreaterThanOrEqual(K.cell);
      }
      // the pressed cell's middle is the head's, and at once after the opening the whole pressed cell is
      const cell = p.slots.slice(0, at).reduce((n, x) => n + x + p.gap, 0), mid = cell + p.slots[at]! / 2;
      expect(mid).toBeGreaterThan(l.head.start);
      expect(mid).toBeLessThan(l.head.start + l.head.len);
      expect(l.again.start).toBeLessThanOrEqual(cell);
      expect(l.again.start + l.again.len).toBeGreaterThanOrEqual(cell + p.slots[at]!);
    }
  });
  it("fewer kinds (the company hangs two): the head is still under the finger, the options still equal", () => {
    const slots = Array<number>(7).fill(44);
    for (const count of [1, 2, 3]) for (const at of [1, 2]) {
      const l = foldLayout({ slots, gap: 0, at, count }), mid = 44 * at + 22;
      expect(l.options).toHaveLength(count);
      expect(mid >= l.head.start && mid <= l.head.start + l.head.len).toBe(true);
    }
  });
  it("why the sizes: 12, the smallest text of the app, does not stand in a column even bare; with the frame round it — the column's own only", () => {
    const col = plateBox().col.w - 2 * component.hairline;
    expect(foldWordW("Corrugated", 12, K.wordTrack)).toBeGreaterThan(col);
    expect(framed("Corrugated", true)).toBeGreaterThan(col);
    expect(framed("Corrugated", false)).toBeLessThanOrEqual(col);
  });
  it("the plate's words: two lines or the short ones, never cut", () => {
    expect(linesOf("Новые gutter: K-Style", 170, 13)).toBe(1);
    expect(linesOf("Новые downspout: Smooth Square", 98, 13)).toBeGreaterThan(2);
    expect(linesOf("Corrugated Square", 98, 13)).toBe(2);
    expect(linesOf("Corrugated", 40, 13)).toBe(Infinity);
  });
  it("the picture and two lines stand in the plate's height", () => {
    expect(component.hairline + K.pic + 2 * K.wordLine + 2 * component.selectedBorder).toBeLessThanOrEqual(K.cell);
    expect(K.cell).toBeLessThanOrEqual(plateBox().row.h - 2 * component.hairline);
  });
});

describe("what a press on an option writes (#5559)", () => {
  it("a gutter's kind — as the window «Для новых»: its size and hanger come by the same rule; «Euro» is not offered", () => {
    expect(OFFERED_PROFILES).toEqual(["k", "fascia", "half_round", "box"]);
    const nd = patchRun(MODULE_CHOICES, {}, { profile: "half_round" });
    expect(nd.run!.profile).toBe("half_round");
    expect(nd.run!.hanger).not.toBe(patchRun(MODULE_CHOICES, {}, { profile: "k" }).run!.hanger);
  });
  it("a downspout's kind — its shape and style at once, a size of that shape; a style the company does not hang is offered only when it is in hand", () => {
    const round = DS_KINDS.find((x) => x.key === "roundRibbed")!;
    expect(patchDs(MODULE_CHOICES, {}, dsKindPatch(round)).ds).toMatchObject({ shape: "round", dsStyle: "corrugated" });
    expect(patchDs(MODULE_CHOICES, {}, dsKindPatch(round)).ds!.size).not.toMatch(/x/);
    expect(dsKindsFor(["plain"]).map((x) => x.key)).toEqual(["rectPlain", "roundPlain"]);
    expect(dsKindsFor(["plain"], round).map((x) => x.key)).toEqual(["rectPlain", "roundPlain", "roundRibbed"]);
  });
});

describe("the row's state (#5559)", () => {
  it("only the tool in use folds out; another one is only put on", () => {
    expect(toolPressed("line", "line")).toBe("unfold");
    expect(toolPressed("line", "ds")).toBe("pick");
    expect(toolPressed("view", "line")).toBe("pick");
  });
  it("the kinds' row stands when the pick on the drawing is let go, and goes when something is picked; the storeys' row goes with any change of the pick", () => {
    expect(foldStands("line", false)).toBe(true);
    expect(foldStands("ds", false)).toBe(true);
    expect(foldStands("line", true)).toBe(false);
    expect(foldStands("story", false)).toBe(false);
    expect(foldStands("story", true)).toBe(false);
    expect(foldStands(null, false)).toBe(false);
  });
  const def = patchRun(MODULE_CHOICES, {}, { profile: "k" });
  const fascia = (nd: NewDefaults) => patchRun(MODULE_CHOICES, nd, { profile: "fascia" });
  const isFascia = (nd: NewDefaults) => nd.run?.profile === "fascia";
  it("the kind already chosen writes nothing at all", () => {
    let wrote = 0;
    const write = (x: NewDefaults) => { wrote++; return x; };
    expect(kindChosen({ def: fascia(def), draft: null }, isFascia, write)).toBeNull();
    expect(kindChosen({ def: fascia(def), draft: fascia(def) }, isFascia, write)).toBeNull();
    expect(wrote).toBe(0);
  });
  it("the drawing's at once, the window «Для новых …» open or not; what was changed in the window stays its only unsaved edit", () => {
    expect(kindChosen({ def, draft: null }, isFascia, fascia)).toMatchObject({ def: { run: { profile: "fascia" } }, draft: null });
    const same = kindChosen({ def, draft: def }, isFascia, fascia)!;
    expect(newDirty(same.draft, same.def)).toBe(false);
    const own = kindChosen({ def, draft: patchRun(MODULE_CHOICES, def, { color: "brown" }) }, isFascia, fascia)!;
    expect(own.draft?.run).toMatchObject({ profile: "fascia", color: "brown" });
    expect(own.def.run?.profile).toBe("fascia");
    expect(own.def.run?.color).toBe(def.run?.color);
    expect(newDirty(own.draft, own.def)).toBe(true);
  });
  it("the window has the kind as its own unsaved edit: chosen in the row it is the drawing's too, and the kind of the drawing chosen again goes back into the window", () => {
    const inWindow = kindChosen({ def, draft: fascia(def) }, isFascia, fascia)!;
    expect(newDirty(inWindow.draft, inWindow.def)).toBe(false);
    const back = kindChosen({ def, draft: fascia(def) }, (x) => x.run?.profile === "k", (x) => patchRun(MODULE_CHOICES, x, { profile: "k" }))!;
    expect(back.def).toBe(def);
    expect(back.draft?.run?.profile).toBe("k");
  });
  it("the gutters' window open, a kind of the downspout: the drawing's and the draft's, so «Сохранить» keeps it", () => {
    const x = DS_KINDS[3], r = kindChosen({ def, draft: patchRun(MODULE_CHOICES, def, { color: "brown" }) }, () => false, (nd) => patchDs(MODULE_CHOICES, nd, dsKindPatch(x)))!;
    expect(r.def.ds).toMatchObject({ shape: "round", dsStyle: "corrugated" });
    expect(r.draft?.ds).toMatchObject({ shape: "round", dsStyle: "corrugated" });
    expect(r.draft?.run?.color).toBe("brown");
  });
  it("«Размер, цвет» over the open window goes on with its draft; none — from what the drawing uses now", () => {
    const draft = patchRun(MODULE_CHOICES, def, { color: "brown" });
    expect(draftFor(draft, def)).toBe(draft);
    expect(draftFor(null, def)).toBe(def);
  });
});
