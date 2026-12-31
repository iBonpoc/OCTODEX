/** #5555, PR 1: which part of the photo goes on the client's page */
import { describe, expect, it } from "vitest";
import { shotSheet } from "../src/modules/gutters/canvas/planCorners";
import { photoPoint } from "../src/modules/gutters/canvas/planSide";
import { straighten, type Underlay } from "../src/modules/gutters/canvas/underlay";
import { boxCorners } from "../src/modules/gutters/canvas/underlayPlace";
import type { Drawing } from "../src/modules/gutters/geometry";
import { photoCrop, photoOnCanvas, PHOTO_RATIO } from "../src/modules/gutters/view/photoCrop";
import { PHOTO_SHEETS, photoLayout } from "../src/modules/gutters/view/photoLayout";
import { A, B, house } from "./gutterPhotoHouses";

/** a screenshot of `w` × `h` feet of ground, `k` px a foot, its top left corner at `x`, `y` ft (y down) */
function shot(w: number, h: number, x = 0, y = 0, k = 10): { u: Underlay; photo: { w: number; h: number } } {
  const s = shotSheet(w / h)!, st = straighten(boxCorners(s.corners), s.paper, s.landscape)!, wide = (s.corners[1][0] - s.corners[0][0]) * w * 12;
  return { photo: { w: w * k, h: h * k }, u: { photoId: "11111111-1111-4111-8111-111111111111", corners: s.corners, paper: s.paper, landscape: s.landscape, trace: true, scale: { a: [0, 0], b: [st.size[0], 0], lengthIn: wide }, at: [(x + s.corners[0][0] * w) * 12, -(y + s.corners[0][1] * h) * 12] } };
}
const inside = (d: Drawing, f: { x: number; y: number; w: number; h: number }) => d.runs.flatMap((r) => [r.a, r.b]).every((p) => p[0] >= f.x && p[0] <= f.x + f.w && p[1] <= f.y && p[1] >= f.y - f.h);

describe("unit:gutterPhotoCrop5555", () => {
  it("снимок на холсте — тот же, что рисует холст; вырезка — дом с запасом, далеко от краёв снимка", () => {
    const { u, photo } = shot(300, 200, -100, -60), all = photoOnCanvas(u, photo)!, c = photoCrop(A, u, photo)!;
    const at = photoPoint(u, [0.25, 0.75])!;
    expect([all.x + all.w * 0.25, all.y - all.h * 0.75].map((n) => Math.round(n * 100) / 100)).toEqual(at.map((n) => Math.round(n * 100) / 100));
    expect(inside(A, c.frame)).toBe(true);
    // the house is 72 × 62 ft: 14 % of the bigger side round it
    expect([c.frame.w / 12, c.frame.h / 12].map(Math.round)).toEqual([92, 82]);
    expect(c.px.x).toBeGreaterThan(0);
    expect(c.px.y).toBeGreaterThan(0);
    // the cut's pixels and its inches are the same place
    expect(c.frame.w / c.px.w).toBeCloseTo(c.frame.h / c.px.h, 6);
    expect(photoLayout(A, c.frame, PHOTO_SHEETS.phone).unplaced).toEqual([]);
  });

  it("пропорции листа: длинный дом — не полоса, высокий — не выше ширины", () => {
    const { u, photo } = shot(400, 400, -150, -150);
    for (const d of [house([[1, false, [[0, 0], [100, 0]]]]), house([[1, false, [[0, 0], [0, 100]]]]), A, B]) {
      const c = photoCrop(d, u, photo)!, r = c.px.w / c.px.h;
      expect(inside(d, c.frame)).toBe(true);
      expect(r).toBeGreaterThan(PHOTO_RATIO[0] - 0.01);
      expect(r).toBeLessThan(PHOTO_RATIO[1] + 0.01);
    }
  });

  it("дом у края снимка: вырезка не выходит за снимок и дом не режет; во весь снимок — весь снимок", () => {
    for (const [w, h, x, y] of [[200, 160, 10, 8], [74, 200, 11, -100], [73, 63, 11.5, 9.5]] as const) {
      const { u, photo } = shot(w, h, x, y), c = photoCrop(A, u, photo)!;
      expect(c.px.x >= 0 && c.px.y >= 0 && c.px.x + c.px.w <= photo.w && c.px.y + c.px.h <= photo.h, `${w}×${h}`).toBe(true);
      expect(inside(A, c.frame), `${w}×${h}`).toBe(true);
      expect([c.px.x, c.px.y, c.px.w, c.px.h].every(Number.isInteger)).toBe(true);
    }
  });

  it("null — страница будет белой схемой: нет масштаба, gutter за снимком, лист выправлен по углам, снимок сплющен, пустой чертёж", () => {
    const { u, photo } = shot(200, 160, -40, -40);
    expect(photoCrop(A, u, photo)).not.toBeNull();
    expect(photoCrop(A, null, photo)).toBeNull();
    expect(photoCrop(A, { ...u, scale: null }, photo)).toBeNull();
    expect(photoCrop(A, shot(80, 80, 0, 0).u, shot(80, 80).photo)).toBeNull(); // the garage is 84 ft away
    expect(photoCrop(A, { ...u, corners: [[0.1, 0.05], [0.9, 0], [1, 1], [0, 0.95]] }, photo)).toBeNull();
    expect(photoCrop(A, u, { w: photo.w, h: photo.h * 1.3 })).toBeNull();
    expect(photoCrop(A, u, { w: 0, h: 0 })).toBeNull();
    expect(photoCrop({ runs: [], downspouts: [] }, u, photo)).toBeNull();
  });

  it("только снимаемое за краем снимка не мешает: на странице его нет", () => {
    const { u, photo } = shot(80, 80, 0, 0), d: Drawing = { ...A, runs: A.runs.map((r) => (r.id === "r3-0" ? { ...r, attrs: { ...r.attrs, install: false as const } } : r)) };
    expect(photoCrop(d, u, photo)).not.toBeNull();
  });
});
