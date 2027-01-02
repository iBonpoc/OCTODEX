/**
 * #5582: pieces of Thumbtack's «Create a webhook» page, cut from the founder's own screenshots (no names, no logo), in the
 * order of the page; `pick`, `test` (#5663) and `sent` (#5633) — the list of webhooks — are drawn in the same look: no real link, no company. `rings` — what to press there, per cent of the picture; `marks` — our word in the picture's empty right side.
 */
import type { GuideMark, GuideRing } from "@/ui/guideStep";

export interface PagePicture {
  source: number;
  /** width / height of the file */
  ratio: number;
  rings?: GuideRing[];
}

export const PICTURES = {
  link: { source: require("../../assets/thumbtack/link.png"), ratio: 780 / 268, rings: [{ x: 0.11, y: 23.92, w: 99.77, h: 45.85, shape: "round" }] },
  auth: { source: require("../../assets/thumbtack/auth.png"), ratio: 780 / 382 },
  business: { source: require("../../assets/thumbtack/business.png"), ratio: 780 / 241, rings: [{ x: 0.11, y: 46.3, w: 99.77, h: 52.22, shape: "round" }] },
  checks: { source: require("../../assets/thumbtack/checks.png"), ratio: 780 / 656, rings: [{ x: 0, y: 18.21, w: 6.41, h: 7.47, shape: "tick" }, { x: 0, y: 54.89, w: 6.41, h: 7.47, shape: "tick" }] },
  status: { source: require("../../assets/thumbtack/status.png"), ratio: 780 / 346 },
  create: { source: require("../../assets/thumbtack/create.png"), ratio: 780 / 132, rings: [{ x: 47.25, y: 1.35, w: 52.52, h: 97.3, shape: "round" }] },
  pick: { source: require("../../assets/thumbtack/pick.png"), ratio: 780 / 330, rings: [{ x: 2.56, y: 6.06, w: 94.87, h: 31.52, shape: "round" }] },
  test: { source: require("../../assets/thumbtack/test.png"), ratio: 780 / 386, rings: [{ x: 46.42, y: 60.88, w: 47.17, h: 26.04, shape: "round" }] },
  sent: { source: require("../../assets/thumbtack/sent.png"), ratio: 780 / 216 },
} satisfies Record<string, PagePicture>;

/** where the words stand beside the three checkboxes (the middle of each title line) */
export const CHECK_MARKS: readonly Omit<GuideMark, "label">[] = [
  { y: 22.0, yes: true },
  { y: 58.7, yes: true },
  { y: 87.9, yes: false },
];
