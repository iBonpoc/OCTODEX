import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { component, motion, size, space } from "@octo/design-tokens";
import { ru } from "../src/i18n/ru";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";
import { foldLayout, foldLines, foldWordW, linesOf, type FoldSpan } from "../src/ui/toolbarFold";
import { plateBox } from "../src/modules/gutters/draw/dropFrame";
import { DS_KINDS, dsKindPatch, dsKindsFor, OFFERED_PROFILES } from "../src/modules/gutters/canvas/attrs";
import { patchDs, patchRun } from "../src/modules/gutters/canvas/toolDefaults";
import { MODULE_CHOICES } from "../src/modules/gutters/settings";

// #5559 (founder 30.12): the toolbar folds its row out inside the same plate — at every width, at every edge, in the three languages
const K = component.toolbar;
const frame = 2 * (space[2] + component.hairline);
const wordW = (w: string) => Math.max(...foldLines(w).map((l) => foldWordW(l, K.word, K.wordTrack)));
// the same rule as `foldMin` (ui/toolbar.tsx draws it; React Native does not load here)
const least = (w: string | undefined, row: boolean) => (!w ? size.hitMin : Math.max(size.hitMin, row ? Math.ceil(wordW(w)) + space[1] : K.pic + foldLines(w).length * K.wordLine));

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
  for (const [lang, d] of Object.entries(LANGS)) for (const p of PLACES) it(`${lang}, ${p.name}: four words and «Настройки» stand whole, 44 to the finger, the head under the finger that opened it`, () => {
    const total = p.slots.reduce((n, x) => n + x, 0) + p.gap * 6;
    for (const [at, words, head, before] of [[1, kinds(d).line, d["mod.gutters.draw.foldSet"], 1], [2, kinds(d).ds, d["mod.gutters.draw.foldSet"], 1], [3, undefined, undefined, 2]] as const) {
      const mins = words ? words.map((w) => least(w, p.row)) : Array<number>(4).fill(size.hitMin);
      const l = foldLayout({ slots: p.slots, gap: p.gap, at, head: least(head, p.row), before: mins.slice(0, before), after: mins.slice(before) });
      expect(l.fits, `${lang} ${p.name} ${at}`).toBe(true);
      const all: FoldSpan[] = [...l.before, l.head, ...l.after];
      // one after another, from the first cell's edge to the last one's: the plate has nothing to grow by
      expect(all[0]!.start).toBeCloseTo(0);
      all.forEach((s, i) => i && expect(s.start).toBeCloseTo(all[i - 1]!.start + all[i - 1]!.len));
      expect(all.at(-1)!.start + all.at(-1)!.len).toBeCloseTo(total);
      for (const s of all) expect(s.len).toBeGreaterThanOrEqual(p.row ? size.hitMin - 0.01 : component.dockBtn);
      if (words) {
        const order = [words[0]!, head!, ...words.slice(1)];
        // across a column the plate gives its width less the hairlines
        order.forEach((w, i) => expect(wordW(w), `«${w}»`).toBeLessThanOrEqual(p.row ? all[i]!.len : plateBox().col.w - 2 * component.hairline));
      }
      // the pressed cell's middle is the head's: a second tap there is the head's
      const mid = p.slots.slice(0, at).reduce((n, x) => n + x + p.gap, 0) + p.slots[at]! / 2;
      expect(mid - l.head.start).toBeGreaterThan(10);
      expect(l.head.start + l.head.len - mid).toBeGreaterThan(10);
    }
  });
  it("12 — the smallest text of the app — does not stand in a column: «Corrugated» is wider than the plate; so the word has its own role (11)", () => {
    expect(foldWordW("Corrugated", 12, K.wordTrack)).toBeGreaterThan(plateBox().col.w - 2 * component.hairline);
    expect(foldWordW("Corrugated", K.word, K.wordTrack)).toBeLessThanOrEqual(plateBox().col.w - 2 * component.hairline);
  });
  it("the plate's words: two lines or the short ones, never cut", () => {
    expect(linesOf("Новые gutter: K-Style", 170, 13)).toBe(1);
    expect(linesOf("Новые downspout: Smooth Square", 98, 13)).toBeGreaterThan(2);
    expect(linesOf("Corrugated Square", 98, 13)).toBe(2);
    expect(linesOf("Corrugated", 40, 13)).toBe(Infinity);
  });
  it("no room — it says so, the options never run over each other", () => {
    expect(foldLayout({ slots: [44, 44], gap: 0, at: 0, head: 60, before: [44], after: [44] }).fits).toBe(false);
  });
  it("the picture and two lines stand in the plate's height", () => {
    expect(space[1] + K.pic + 2 * K.wordLine).toBeLessThanOrEqual(plateBox().row.h - 2 * component.hairline);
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
  const src = readFileSync(join(__dirname, "../src/modules/gutters/draw/DrawScreen.tsx"), "utf8");
  const bar = readFileSync(join(__dirname, "../src/ui/toolbar.tsx"), "utf8");
  it("only the tool in use folds out; another one is only put on", () => {
    expect(src).toContain("if (cur.current.tool === tl) return unfold(tl);");
    expect(src).toContain('opens: tool === k && !closed');
  });
  it("it goes with the tool, the pick, the volume, a window, the ruler and the toolbar's place; the grip folds it first", () => {
    expect(src).toMatch(/useEffect\(\(\) => setFold\(null\), \[tool, selected, on3, newSheet, at, wide, flat, planRuler\.waits, waitRead\]\)/);
    expect(src).toMatch(/onActivate: \(\) => \{\s*setFold\(null\);/);
  });
  it("Esc and Android's «back» put the row away; a quick second tap is only the tool head's", () => {
    expect(bar).toContain('BackHandler.addEventListener("hardwareBackPress", () => (close.current?.(), true))');
    expect(bar).toContain("if (!head.word && quiet()) return;");
    expect(motion.doubleTapMs).toBe(300);
  });
});
