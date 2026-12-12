/**
 * #4225: the drawings of the «gutter under an outlet» golden test (test/gutterBelowGolden.test.ts). Plan inches; y grows away from the
 * front. The founder's reference job, the hard one and the demo (no outlet: nothing may change), and an outlet on the 2nd storey over:
 * a porch roof 8 ft out, a lower gutter 14 ft out (just inside the limit), and the back porch on the far side of the house, 30 ft away.
 */
import type { Drawing, DrawnDownspout, DrawnRun, P } from "@/modules/gutters/geometry";
import { DEFAULT_DS_ATTRS } from "@/modules/gutters/canvas/model";
import { demoDrawing } from "@/modules/gutters/demo";
import { HARD, REF } from "./gutterShopFixture";

const at = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const run = (id: string, a: P, b: P, over: Partial<DrawnRun["attrs"]> = {}): DrawnRun => ({ id, a, b, attrs: { ...at, ...over } });
const ds = (id: string, runId: string, atIn: number, extra: Partial<DrawnDownspout> = {}): DrawnDownspout => ({ ...DEFAULT_DS_ATTRS, id, runId, atIn, ...extra }) as DrawnDownspout;
/** the upper gutter along the front wall (2nd storey, y = 0) with an outlet at 20 ft and the splash guard on; the lower gutter `yIn` out */
export const over = (yIn: number): Drawing => ({
  runs: [run("up", [0, 0], [480, 0], { story: 2 }), run("low", [0, yIn], [480, yIn], { size: "6" })],
  downspouts: [ds("p1", "up", 0), ds("o1", "up", 240, { outletOnly: true, splashGuard: true }), ds("p2", "low", 0)],
});

export const BELOW_GOLDEN: Record<string, () => Drawing> = {
  ref: () => structuredClone(REF),
  hard: () => structuredClone(HARD),
  demo: demoDrawing,
  porch8: () => over(96),
  near14: () => over(168),
  far30: () => over(-360),
};
