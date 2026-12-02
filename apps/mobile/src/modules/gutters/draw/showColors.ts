/**
 * «Показать цвета клиенту» (#3611; founder 02.12: «показ цветов клиенту… как предложил дизайнер»; «если выбрал цвет гатросов, то должна
 * быть кнопка… такой же у даунспотов… и наоборот»; #3555: the choice goes into the drawing's colour and a line in the estimate's notes).
 * Pure: what a client's choice writes, the «Same as …» button, and the notes line. The sheet draws it (ShowColors.tsx).
 */
import type { Drawing } from "../geometry";
import { MILL_ONLY } from "../canvas/attrs";

export type PartKind = "gutters" | "downspouts";
export interface ClientColors {
  gutters?: string;
  downspouts?: string;
}

/** the other part's tab */
export const otherPart = (p: PartKind): PartKind => (p === "gutters" ? "downspouts" : "gutters");

/**
 * The «Same as …» button on a part's tab: the OTHER part is chosen and this one is not yet chosen to it — one press gives this part
 * the same colour (founder: «где выбрал, там появляется» — both ways). Already the same, or nothing chosen there — no button.
 */
export function sameAs(chosen: ClientColors, on: PartKind): { from: PartKind; color: string } | null {
  const from = otherPart(on);
  const c = chosen[from];
  return c && chosen[on] !== c ? { from, color: c } : null;
}

/**
 * After the first part is chosen the sheet goes on to the other one — if it has no colour yet (designer: «экран сам переходит на
 * Downspouts»); both chosen — it stays.
 */
export const nextTab = (chosen: ClientColors, just: PartKind): PartKind => (chosen[otherPart(just)] ? just : otherPart(just));

/**
 * The client's colours into the drawing: every gutter (and every downspout) that can be painted takes it — painted, that colour. A part
 * of copper or zinc stays bare (MILL_ONLY). A part not chosen — untouched. The same object back when nothing changes.
 */
export function withClientColors(d: Drawing, c: ClientColors): Drawing {
  let changed = false;
  const paint = <A extends { material: string; finish?: "mill" | "painted"; color?: string }>(a: A, color: string | undefined): A => {
    if (!color || MILL_ONLY.has(a.material) || (a.finish === "painted" && a.color === color)) return a;
    changed = true;
    return { ...a, finish: "painted", color };
  };
  const runs = d.runs.map((r) => {
    const attrs = paint(r.attrs, c.gutters);
    return attrs === r.attrs ? r : { ...r, attrs };
  });
  const downspouts = d.downspouts.map((x) => paint(x, c.downspouts));
  return changed ? { ...d, runs, downspouts } : d;
}

/** the estimate's notes line, in the CLIENT's words (rule 7): «Color chosen by client: Gutters — …; Downspouts — … · Dec 2, 2026» */
export function notesLine(c: ClientColors, words: { head: string; date: string; name: (color: string) => string }): string | null {
  const parts = [c.gutters ? `Gutters — ${words.name(c.gutters)}` : null, c.downspouts ? `Downspouts — ${words.name(c.downspouts)}` : null].filter(Boolean);
  return parts.length ? `${words.head}: ${parts.join("; ")} · ${words.date}` : null;
}

/** the notes with the line: a line of an earlier showing is replaced (one choice — one line), anything else the person wrote stays */
export function withNotesLine(note: string | undefined, line: string, head: string): string {
  const kept = (note ?? "").split("\n").filter((l) => !l.startsWith(`${head}:`));
  while (kept.length && !kept[kept.length - 1]!.trim()) kept.pop();
  return [...kept, line].join("\n");
}
