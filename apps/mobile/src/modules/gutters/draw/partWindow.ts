/**
 * Spec 72 (#3300; founder 01.12: «окна… должны быть все одинаковые»): ONE window of properties per kind of part — gutter, downspout,
 * corner, end cap — whatever opened it. This is the pure rule of which window opens from which entry, and what it holds; the screen only
 * draws it (unit-tested: test/gutterPartWindow.test.ts).
 *
 * Entries (§4): `drawn` — right after drawing (the main value only, «Ещё свойства ›» unfolds the rest); `part` — a double tap on a drawn
 * part (all of it, the main value on top); `tool` — a double tap on the tool (the same window «Для новых …», no length, no floor).
 * Every window: the title in the sheet's head, «Закрыть | Сохранить» below, a draft (DS §7.3) — the first length after drawing keeps
 * «Отменить | Применить» (its «Отменить» takes the drawn gutter away; #3319 owns that window).
 */
export type PartKind = "run" | "ds" | "corner" | "end";
export type PartEntry = "drawn" | "part" | "tool";

export type PartTitle =
  | { key: "mod.gutters.win.run" | "mod.gutters.win.ds" | "mod.gutters.outlet.win" | "mod.gutters.chain.win"; n: number }
  /** #3805 (DS §7.3 таблица окон деталей): a corner has no number on the canvas — its window names it by its two gutters, as the canvas
   *  labels them («№ 1 · 14′ 4″»): «Corner · № 1 и № 2»; their numbers unknown — «Corner». Its kind and degrees are in the body (tiles,
   *  «Раскрой»), not the title: the title names the thing, and does not change with the window's draft (design-reviewer #3805) */
  | { key: "mod.gutters.win.cornerOf"; a: number; b: number }
  | { key: "mod.gutters.draw.cornerTitle" }
  | { key: "mod.gutters.win.end"; s: "L" | "R" }
  | { key: "mod.gutters.win.newRun" | "mod.gutters.win.newDs" };

export type PartWindow = {
  kind: PartKind;
  entry: PartEntry;
  title: PartTitle;
  /** the part's main value on top: the gutter's length, the downspout's height, the corner's kind, the cap or none */
  main: boolean;
  /** the properties under it (profile, size, colour…); `drawn` shows them only after «Ещё свойства ›» */
  props: boolean;
  /** «Ещё свойства ›» — the row that unfolds the whole window (only right after drawing) */
  more: boolean;
  /** the floor of the part (a new part takes the canvas's floor: none for `tool`) */
  floor: boolean;
  /** «Как в настройках компании» (only the window for new parts) */
  reset: boolean;
  /** the buttons below; `none` — the end cap's window: no fields, only actions done at once with «Вернуть» (an action sheet, #3830) */
  buttons: "closeSave" | "cancelApply" | "none";
};

/** the parts a tool can draw — the corner and the end cap come with a gutter, they have no tool and no «Для новых …» window */
export const TOOL_PARTS: readonly PartKind[] = ["run", "ds"];

/** `outlet` (#4160): a downspout turned into an outlet only — «Outlet № N» by the outlets' own count (canvas/partNo.ts);
 *  `chain` (долги #4607): a rain chain in a downspout's place — «Rain Chain № N», the downspouts' count (the canvas's D N) */
export function partWindowFor(kind: PartKind, entry: PartEntry, at: { n?: number; side?: "L" | "R"; outlet?: boolean; chain?: boolean; corner?: [number, number] } = {}): PartWindow | null {
  if (entry === "tool" && !TOOL_PARTS.includes(kind)) return null;
  // corners and end caps are not drawn by themselves: «drawn» for them is their own window
  const e: PartEntry = entry === "drawn" && !TOOL_PARTS.includes(kind) ? "part" : entry;
  const title: PartTitle =
    e === "tool"
      ? { key: kind === "run" ? "mod.gutters.win.newRun" : "mod.gutters.win.newDs" }
      : kind === "end"
        ? { key: "mod.gutters.win.end", s: at.side ?? "L" }
        : kind === "corner"
          ? at.corner
            ? { key: "mod.gutters.win.cornerOf", a: Math.min(...at.corner), b: Math.max(...at.corner) }
            : { key: "mod.gutters.draw.cornerTitle" }
          : { key: kind === "run" ? "mod.gutters.win.run" : at.outlet ? "mod.gutters.outlet.win" : at.chain ? "mod.gutters.chain.win" : "mod.gutters.win.ds", n: at.n ?? 1 };
  return {
    kind,
    entry: e,
    title,
    main: e !== "tool",
    props: e !== "drawn",
    more: e === "drawn",
    floor: e !== "tool" && TOOL_PARTS.includes(kind),
    reset: e === "tool",
    buttons: kind === "end" ? "none" : e === "drawn" && kind === "run" ? "cancelApply" : "closeSave",
  };
}

/** the window's title in words (`t` — the interface's; the part's name is English on every language, #2979) */
export function partTitleText(t: (key: PartTitle["key"], p?: Record<string, string | number>) => string, w: PartWindow): string {
  const x = w.title;
  if ("a" in x) return t(x.key, { a: x.a, b: x.b });
  if ("n" in x) return t(x.key, { n: x.n });
  if ("s" in x) return t(x.key, { s: x.s });
  return t(x.key);
}
