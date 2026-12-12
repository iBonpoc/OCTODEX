/**
 * «Gutter end · L/R» rows (#4100, founder 10.12: «в троеточии не всё нужно»): the free ends of the picked gutter that have a cap to
 * talk about — a cap, or one taken off («без заглушки» stays one); a corner and a butted end have none. Their rows stand in the
 * gutter's «Свойства» window (not in «⋯» of the canvas); the side is the letter the cap carries on the canvas.
 */
import { capSide, findCorners, houseSides, runEnds, type Drawing, type DrawnRun } from "../geometry";

export interface EndRow {
  end: 0 | 1;
  side: ReturnType<typeof capSide>;
}

export function endRows(drawing: Drawing, run: DrawnRun | undefined): EndRow[] {
  if (!run) return [];
  const kinds = runEnds(drawing, findCorners(drawing))[run.id];
  const hs = houseSides(drawing)(run);
  return ([0, 1] as const).filter((e) => !!run.noCap?.[e] || kinds?.[e]?.kind === "cap").map((e) => ({ end: e, side: capSide(e, hs) }));
}
