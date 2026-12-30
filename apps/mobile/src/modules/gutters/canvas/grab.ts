/**
 * What ONE finger does when it goes over the canvas (#5521, the founder 30.12: «какая-нибудь защита от случайного нажатия… или случайного передвижения… даунспота» — «защиты от
 * случайных сдвигов, да, мне нравится»). One rule for every tool: only what is PICKED or was HELD (`motion.longPressMs`) moves; the finger over anything else moves the drawing.
 * «Gutter» draws: over the empty place, over a gutter, and on from an end — the end of the picked one too (a house is drawn wall after wall), so there an end is taken by a hold.
 * A downspout nobody picked is never slid and never drawn from (#5149): the drawing goes under the finger. Pure.
 */
import { projectOnRun, runLengthIn, type Drawing, type P } from "../geometry";
import type { Hit } from "./edit";

/** `view` — «Смотреть»: nothing is drawn or put; `line` — «Gutter», `ds` — «Downspout»: a touch may change the drawing (the yellow frame) */
export type Tool = "view" | "line" | "ds";

export type Grab = "take" | "draw" | "pan";

export function grabRule(o: { tool: Tool; hit: Hit["kind"] | null; /** held still for the long press first */ held: boolean; /** it is what is picked: the downspout, an end of the picked gutter, the picked corner */ picked: boolean; canSave: boolean }): Grab {
  // the module is off (or read-only): a try — a gutter may be drawn, nothing that is there moves
  if (!o.canSave) return o.tool === "line" && o.hit !== "ds" ? "draw" : "pan";
  if (o.held && o.hit) return "take";
  if (o.hit === "ds") return o.picked ? "take" : "pan";
  if (o.tool === "line") return "draw";
  return o.hit === "end" && o.picked ? "take" : "pan"; // the middle of a gutter — by a hold only (#4099)
}

/** a drawing with nothing on it opens for drawing, a ready one — for looking (the founder: «готовый чертеж открывать для просмотра, рисования, включать кнопкой») */
export const openingTool = (d: Pick<Drawing, "runs">): Tool => (d.runs.length ? "view" : "line");

/** how much of a gutter its ends may take under a finger: a third each — the middle third is always the gutter itself, however short it is on the screen */
const END_PART = 1 / 3;

/** the finger at `p` is over the BODY of a gutter that ends at `end`, not over the end: the corner does not take the gutter (#5521) */
export function overBody(d: Drawing, end: P, p: P, tolIn: number): boolean {
  return d.runs.some((r) => {
    const from = Math.hypot(r.a[0] - end[0], r.a[1] - end[1]) < 1 ? 0 : Math.hypot(r.b[0] - end[0], r.b[1] - end[1]) < 1 ? 1 : null;
    if (from === null) return false;
    const L = runLengthIn(r), q = projectOnRun(r, p), along = from ? L - q.atIn : q.atIn;
    return along > Math.min(tolIn, L * END_PART) && along < L && q.offIn < along;
  });
}
