/**
 * Choice controls (DS §21.2 п.27, spec 56 §9.3; wave 1а): one question — one element. The old places are lists by file with a
 * count; a list only goes down (each wave of spec 56 crosses its files out). A new place is a list change with the founder's or
 * the reviewer's word (DS §21.2 п.27.12).
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { rovingMove } from "../src/ui/rovingKeys";

const ROOT = join(__dirname, "..", "src");
const files: string[] = [];
const walk = (d: string) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.tsx?$/.test(f) && !p.includes(join("src", "i18n"))) files.push(p);
  }
};
walk(ROOT);
const rel = (f: string) => relative(ROOT, f).split("\\").join("/");
const src = (f: string) => readFileSync(f, "utf8");
const count = (s: string, re: RegExp) => (s.match(re) || []).length;

/** now vs the list: a place over its count (or a new file) is red, and so is a list that is higher than the code (lower it) */
function againstList(now: Record<string, number>, list: Record<string, number>) {
  const over = Object.entries(now).filter(([k, n]) => n > (list[k] ?? 0)).map(([k, n]) => `${k}: ${n} > ${list[k] ?? 0}`);
  const less = Object.entries(list).filter(([k, n]) => (now[k] ?? 0) < n).map(([k, n]) => `${k}: ${now[k] ?? 0} < ${n} — lower the list`);
  return { over, less };
}

/** the body of `export function <name>(` up to the next top-level `\n}\n` */
function cutFunction(s: string, name: string): string {
  const at = s.indexOf(`export function ${name}(`);
  if (at < 0) return s;
  const end = s.indexOf("\n}\n", at);
  return s.slice(0, at) + s.slice(end < 0 ? s.length : end + 3);
}

describe("choice controls (DS §21.2 п.27, spec 56 §9.3)", () => {
  // п.27.3: a checkbox — role `checkbox` or `accessibilityState.checked` — only in DoneCircle (a mark of a deed) and the switch
  // (Toggle, and ToggleRow, the row that is the switch). Old places by file: they go with waves 2–6 and G of spec 56.
  // #4416 (DS §8.7а): the totals' tax toggle (two positions) is a switch — `checked` by name
  const CHECKED_ALLOWED = ["ui/doneCircle.tsx", "ui/toggleRow.tsx", "ui/modeToggle.tsx"];
  const CHECKED_LEGACY: Record<string, number> = {
    "features/LegalAgree.tsx": 2,
    "features/showcase/Rows.tsx": 1,
    "ui/controls.tsx": 4,
    "ui/filterBar.tsx": 2,
    "ui/listCard.tsx": 2,
  };
  it("п.27.3: role «checkbox» and accessibilityState.checked only in DoneCircle and the switch; the old places only go down", () => {
    const now: Record<string, number> = {};
    for (const f of files) {
      const r = rel(f);
      if (CHECKED_ALLOWED.includes(r)) continue;
      let s = src(f);
      if (r === "ui/controls.tsx") s = cutFunction(s, "Toggle");
      const n = count(s, /accessibilityRole=\{?\s*["']checkbox["']/g) + count(s, /accessibilityState=\{[^\n]*\bchecked\s*:/g);
      if (n) now[r] = n;
    }
    const { over, less } = againstList(now, CHECKED_LEGACY);
    expect(over, `a checkbox outside DoneCircle / Toggle (DS §9 «ЗАПРЕЩЕНО», spec 56 §6): OptionRow multiple for a choice, DoneCircle for a deed:\n${over.join("\n")}`).toEqual([]);
    expect(less, less.join("\n")).toEqual([]);
  });
  it("DoneCircle is a checkbox with checked; ToggleRow is a switch", () => {
    const d = src(join(ROOT, "ui", "doneCircle.tsx"));
    expect(d).toMatch(/accessibilityRole="checkbox"/);
    expect(d).toMatch(/accessibilityState=\{\{ checked: done/);
    expect(src(join(ROOT, "ui", "toggleRow.tsx"))).toMatch(/accessibilityRole="switch"/);
  });

  // п.27.6: the switch stands only in its row (ToggleRow: the whole row presses, the label is the switch's). Old places by file.
  const TOGGLE_LEGACY: Record<string, number> = {
    "app/company/[section].tsx": 5,
    "app/company/checklist/[id].tsx": 5,
    "app/company/checklists.tsx": 2,
    "app/company/intake.tsx": 2, // 3 → 2: #3691 the SMS consent switch left (the box is always on the form)
    "app/company/schedule.tsx": 1,
    "app/settings/delete-account.tsx": 1,
    "app/settings/index.tsx": 2,
    "app/team.tsx": 1,
    "features/EstimateView.tsx": 1,
    "features/PushSettings.tsx": 2,
    "features/showcase/Haptics.tsx": 1,
  };
  it("п.27.6: <Toggle only inside ToggleRow; the old places only go down", () => {
    const now: Record<string, number> = {};
    for (const f of files) {
      const r = rel(f);
      if (r === "ui/toggleRow.tsx") continue;
      const n = count(src(f), /<Toggle\b/g);
      if (n) now[r] = n;
    }
    const { over, less } = againstList(now, TOGGLE_LEGACY);
    expect(over, `a bare Toggle (DS §9 А5): use ToggleRow — label left, the switch right, the whole row presses:\n${over.join("\n")}`).toEqual([]);
    expect(less, less.join("\n")).toEqual([]);
  });

  // п.27.12: named exceptions — only in the places of the list. Wave 1а: the showcase only; the screens join with their waves
  // (PctUsdField — the places of §20 row 13а / spec 56 §3 row 5б; OptionTiles — the Gutters corner, wave G). Never in the
  // company's markup (percent only, CHECK of spec 55).
  const PLACES: Record<string, string[]> = {
    PctUsdField: ["features/showcase/Choice.tsx"],
    // + the Gutters windows: the downspout's kind and the gutter's profile by their icons (founder 27.11, #2980 / #2986)
    // (EndSheet left the list, #3443: founder 02.12 «включить-выключить End Cap… как удалить» — an action row, not tiles)
    OptionTiles: ["features/showcase/Choice.tsx", "modules/gutters/draw/AttrPanel.tsx", "modules/gutters/draw/CornerSheet.tsx", "modules/gutters/draw/MaterialQuestions.tsx" /* #5314: the pictures approved by the founder 24.12 */],
  };
  for (const [name, allowed] of Object.entries(PLACES)) {
    it(`п.27.12: <${name} only in the places of the list`, () => {
      const hits = files.filter((f) => !rel(f).startsWith("ui/") && new RegExp(`<${name}\\b`).test(src(f))).map(rel);
      expect(hits.filter((h) => !allowed.includes(h)), `${name} outside its list (DS §21.2 п.27.12): a new place needs the founder's or the reviewer's word`).toEqual([]);
    });
  }
  it("п.27.12: no PctUsdField in the company's markup settings", () => {
    const hits = files.filter((f) => /company/.test(rel(f)) && /markup/i.test(src(f)) && /<PctUsdField\b/.test(src(f))).map(rel);
    expect(hits).toEqual([]);
  });
});

describe("choice rows: web keys (DS §9 А2а)", () => {
  it("↑ / ↓ move within the rows, Home / End go to the ends, others do nothing", () => {
    expect(rovingMove(3, 0, "ArrowDown")).toBe(1);
    expect(rovingMove(3, 2, "ArrowDown")).toBe(2);
    expect(rovingMove(3, 0, "ArrowUp")).toBe(0);
    expect(rovingMove(3, -1, "ArrowDown")).toBe(0);
    expect(rovingMove(3, 1, "Home")).toBe(0);
    expect(rovingMove(3, 1, "End")).toBe(2);
    expect(rovingMove(3, 1, "a")).toBeNull();
    expect(rovingMove(0, 0, "ArrowDown")).toBeNull();
  });
});

// #495 а PR-2 (DS §А2б, design-review 17.12): «Rain Chain» — a second row of the same choice, not a fifth tile in the row («Corrugated»
// would not fit in 360). The rendered rows are checked by e2e (`tilesEven`: one width and height, the second row on the left — spec 253,
// 4607-gutters-ds-chain); here — how the component builds them
describe("OptionTiles `more`: a second row of the same group (#495 а)", () => {
  const ui = src(join(ROOT, "ui/optionTile.tsx"));
  const group = ui.slice(ui.indexOf('accessibilityRole="radiogroup"'), ui.indexOf("{action ? ("));
  it("the second row is inside the one radiogroup (a choice of one among both rows), each of its tiles a radio of the group", () => {
    expect(group).toContain("{more?.length ? (");
    expect(group).toContain("testID={testID ? `${testID}-more` : undefined}");
    expect(group.match(/<Tile /g)?.length).toBe(3); // #5314: and the low row under them
  });
  it("its cells are the first row's n (empty ones after the tiles): each tile as wide as the first row's", () => {
    expect(group).toContain("Array.from({ length: Math.max(n, more.length) }, (_, i) => more[i])");
    expect(group).toContain("dense={n >= 4}");
  });
  it("the arrows go through both rows: the roving index reads items then more", () => {
    expect(ui).toContain("const all = [...items, ...(more ?? []), ...(low ? [low] : [])];");
    expect(group).toContain("all[i] && onChange(all[i]!.key)");
  });
  it("долги #4607: the words over the second row — a caption in the group, above that row, only when given", () => {
    expect(group).toContain("{moreLabel ? <View testID={testID ? `${testID}-more-label` : undefined}><T v=\"caption\" tone=\"mut\">{moreLabel}</T></View> : null}");
    expect(group.indexOf("-more-label")).toBeLessThan(group.indexOf("`${testID}-more` :"));
  });
  it("only the downspout's kind (and its sample on the showcase) has a second row", () => {
    const hits = files.filter((f) => /<OptionTiles\b[^>]*\bmore=|<Tiles\b[\s\S]{0,200}?\bmore=/.test(src(f))).map(rel).sort();
    expect(hits).toEqual(["features/showcase/Choice.tsx", "modules/gutters/draw/AttrPanel.tsx"]);
  });
});
