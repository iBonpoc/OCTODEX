/**
 * What ONE finger does when it goes over the canvas (#5521, the founder 30.12: «какая-нибудь защита от случайного нажатия… или случайного передвижения… даунспота» — «защиты от
 * случайных сдвигов, да, мне нравится»). One rule for every tool: only what is PICKED or was HELD (`motion.longPressMs`) moves; the finger over anything else moves the drawing.
 * A finger draws only once it has STOOD for `gesture.drawHoldMs` (#5707, the founder 02.01.2027: «защиту… от случайного рисования»): going at once it moves the drawing, wherever it
 * touched down; an end nobody picked is then drawn on from however long it stood — to move it, it is picked first. A mouse draws at once (it has the wheel for the sheet).
 * «Gutter» draws: over the empty place and on from an end — an end of the picked gutter too (a house is drawn wall after wall); the end picked itself changes the length (#5546).
 * A gutter's body and a downspout nobody picked are never moved and never drawn from (#5149, #5546): the drawing goes under the finger. Pure.
 */
import { projectOnRun, runLengthIn, type Drawing, type P } from "../geometry";
import type { Hit } from "./edit";

/** `view` — «Смотреть»: nothing is drawn or put; `line` — «Gutter», `ds` — «Downspout»: a touch may change the drawing (the yellow frame) */
export type Tool = "view" | "line" | "ds";

export type Grab = "take" | "draw" | "pan";

export function grabRule(o: {
  tool: Tool; hit: Hit["kind"] | null; /** held still for the long press first */ held: boolean;
  /** it is itself what is picked: the downspout, the gutter, its end, the corner */ picked: boolean;
  /** an end or a corner of the picked gutter: «Downspout» takes it too; «Gutter» goes on from it — a house is drawn wall after wall */ ofPicked?: boolean;
  /** an end the finger can move (not a straight joint) */ movable?: boolean; canSave: boolean;
  /** not a mouse */ finger?: boolean; /** the finger stood long enough to draw */ ready?: boolean;
}): Grab {
  if (o.tool === "view") return "pan"; // «Смотреть»: the finger only moves the drawing (#5546)
  const draws = o.tool === "line" && (!o.finger || !!o.ready), held = o.held && !(o.finger && o.tool === "line" && o.hit === "end");
  // the module is off (or read-only): a try — a gutter may be drawn, nothing that is there moves
  if (!o.canSave) return draws && o.hit !== "ds" ? "draw" : "pan";
  if (o.hit && o.movable !== false && (held || o.picked || (o.hit === "end" && !!o.ofPicked && o.tool === "ds"))) return "take";
  if (o.hit === "ds" || o.hit === "run") return "pan";
  return draws ? "draw" : "pan";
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
