/** #5555, PR 1: the drawing over the photo of the house — every length and every D has its place, none lies on another, all of it inside the page, on a phone and on paper */
import { describe, expect, it } from "vitest";
import { textWidth } from "../src/modules/gutters/canvas/labels";
import { partNos } from "../src/modules/gutters/canvas/partNo";
import type { Drawing } from "../src/modules/gutters/geometry";
import { clientLength, onPage, PHOTO_SHEETS, photoLayout, type PhotoFrame, type PhotoItem, type PhotoLayout, type PhotoSheet } from "../src/modules/gutters/view/photoLayout";
import { A, B, house, pt } from "./gutterPhotoHouses";

type Of<T extends PhotoItem["t"]> = Extract<PhotoItem, { t: T }>;
const all = <T extends PhotoItem["t"]>(l: PhotoLayout, t: T) => l.items.filter((i): i is Of<T> => i.t === t);
/** the house with 14 % of air, as the cut of the photo gives it */
const frameOf = (d: Drawing, air = 0.14): PhotoFrame => {
  const ps = d.runs.flatMap((r) => [r.a, r.b]), xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], k = Math.max(Math.max(x1 - x0, y1 - y0) * air, 72);
  return { x: x0 - k, y: y1 + k, w: x1 - x0 + 2 * k, h: Math.max(y1 - y0 + 2 * k, (x1 - x0 + 2 * k) / 1.6) };
};
const sheets = Object.entries(PHOTO_SHEETS) as [string, PhotoSheet][];

/** its own look at the page, not the layout's: points along each line, step under a unit */
type R = { x0: number; y0: number; x1: number; y1: number };
const hit = (a: R, b: R) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const along = (l: { x1: number; y1: number; x2: number; y2: number }) => { const n = Math.ceil(Math.hypot(l.x2 - l.x1, l.y2 - l.y1) * 2) + 1; return Array.from({ length: n + 1 }, (_, i) => [l.x1 + ((l.x2 - l.x1) * i) / n, l.y1 + ((l.y2 - l.y1) * i) / n] as const); };
const inBox = (p: readonly [number, number], b: R, k = 0) => p[0] > b.x0 - k && p[0] < b.x1 + k && p[1] > b.y0 - k && p[1] < b.y1 + k;
function faults(l: PhotoLayout): string[] {
  const out: string[] = [], labels = all(l, "label").map((i) => ({ ...i, x0: i.x, y0: i.y, x1: i.x + i.w, y1: i.y + i.h }));
  const marks = [...all(l, "corner"), ...all(l, "downspout")].map((m) => ({ id: m.id, x0: m.x - m.r, y0: m.y - m.r, x1: m.x + m.r, y1: m.y + m.r }));
  labels.forEach((a, i) => {
    if (a.x0 < 0 || a.y0 < 0 || a.x1 > l.w || a.y1 > l.h) out.push(`${a.s} off the page`);
    if (textWidth(a.s, a.fs, 0) > a.w) out.push(`${a.s} wider than its box`);
    labels.slice(i + 1).forEach((b) => hit(a, b) && out.push(`${a.s} on ${b.s}`));
    marks.forEach((m) => hit(a, m) && out.push(`${a.s} on mark ${m.id}`));
    for (const g of all(l, "gutter")) if (along(g).some((p) => inBox(p, a, g.sw / 2 - 0.5))) out.push(`${a.s} on line ${g.id}`);
    for (const q of all(l, "lead")) if (q.of !== a.of && along(q).some((p) => inBox(p, a))) out.push(`${a.s} on the leader of ${q.of}`);
  });
  const leads = all(l, "lead").map((q) => ({ of: q.of, at: [q.x1, q.y1] as const, p: along(q) }));
  // (from one place — a wall of two storeys — two leaders start together and part)
  leads.forEach((a, i) => leads.slice(i + 1).forEach((b) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) > 2.2 && a.p.some((p) => b.p.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.4)) && out.push(`leaders of ${a.of} and ${b.of} meet`)));
  return out;
}
/** nothing is lost: each gutter says its length on the drawing or its number there and the length in the table; each downspout — its D */
function lost(d: Drawing, l: PhotoLayout): string[] {
  const p = onPage(d), words = all(l, "label");
  return [
    ...p.runs.filter((r) => {
      const w = words.find((x) => x.of === r.id), u = l.unplaced.find((x) => x.id === r.id);
      return !(w?.what === "length" && w.s === clientLength(r) && !u) && !(u?.marked && u.text === clientLength(r) && w?.what === "no" && w.s === u.no && w.s === String(p.no.run.get(r.id)));
    }).map((r) => r.id),
    ...p.downspouts.filter((x) => words.find((w) => w.of === x.id)?.s !== `D${p.no.ds.get(x.id)}`).map((x) => x.id),
  ];
}
const check = (d: Drawing, sheet: PhotoSheet, frame = frameOf(d)) => { const l = photoLayout(d, frame, sheet); expect(faults(l)).toEqual([]); expect(lost(d, l)).toEqual([]); return l; };

/** 50 gutters, as such a drawing is: two big houses and what stands by them */
const FIFTY: Drawing = (() => {
  const down = (p: readonly [number, number]): [number, number] => [p[0], p[1] - 80 * 12], two = house([[1, false, [[96, 100], [96, 130], [120, 130]]], [2, false, [[96, 10], [120, 10], [120, 40]]]], [[120, 130, 1]]);
  return {
    runs: [...B.runs, ...B.runs.map((r) => ({ ...r, id: `x${r.id}`, a: down(r.a), b: down(r.b) })), ...two.runs.map((r) => ({ ...r, id: `y${r.id}` }))],
    downspouts: [...B.downspouts, ...B.downspouts.map((x) => ({ ...x, id: `x${x.id}`, runId: `x${x.runId}` })), ...two.downspouts.map((x) => ({ ...x, id: `y${x.id}`, runId: `y${x.runId}` }))],
  };
})();
/** … and as none is: 47 of them in one row of teeth, 13 px each on a phone */
const TEETH = (() => {
  const comb: [number, number][] = [[0, 0]];
  for (let i = 0; i < 12; i++) comb.push([i * 9 + 5, 0], [i * 9 + 5, i % 2 ? 4 : -4], [i * 9 + 9, i % 2 ? 4 : -4], [i * 9 + 9, 0]);
  return house([[2, false, comb], [1, false, [[108, 2], [108, 40]]], [1, false, [[108, 40], [0, 40]]]], [[2, 0, 2], [50, 0, 2], [108, 20, 1], [54, 40, 1]]);
})();

describe("unit:gutterPhotoLayout5555", () => {
  it.each(sheets)("дома A и B из одобренного макета, %s: всё на странице, без наложений, таблица не нужна", (_, sheet) => {
    for (const d of [A, B]) {
      const l = check(d, sheet);
      expect(l.unplaced).toEqual([]);
      expect(all(l, "label").every((x) => x.fs >= sheet.fs)).toBe(true);
      expect(all(l, "label").filter((x) => x.what === "ds").map((x) => x.s).sort()).toEqual(d.downspouts.map((_x, i) => `D${i + 1}`));
    }
    expect([sheet.fs >= 10, PHOTO_SHEETS.phone.fs >= 12]).toEqual([true, true]);
  });

  it("этаж — цветом по имени и рисунком линии; угол — один знак; ни End Cap, ни elbow, ни чисел цвета", () => {
    const l = check(B, PHOTO_SHEETS.phone);
    expect(new Set(all(l, "gutter").map((g) => `${g.ink} ${g.look}`))).toEqual(new Set(["story1 plain", "story2 core", "story3 dots"]));
    expect([all(l, "corner").length, all(l, "downspout").length, all(l, "gutter").length]).toEqual([22, 9, 23]);
    expect(new Set(l.items.map((i) => i.t))).toEqual(new Set(["gutter", "lead", "corner", "downspout", "label"]));
    expect(JSON.stringify(l)).not.toMatch(/"#[0-9a-f]{3,8}"/i);
    // the upper storeys over the lower
    const at = all(l, "gutter").map((g) => g.ink);
    expect(at).toEqual([...at].sort());
    expect(all(photoLayout(house([[4, true, [[0, 0], [30, 0], [30, 20], [0, 20]]]]), { x: -120, y: 120, w: 600, h: 480 }, PHOTO_SHEETS.phone), "gutter")[0]).toMatchObject({ ink: "story4", look: "dashes" });
    expect(all(photoLayout(B, frameOf(B), PHOTO_SHEETS.phone, { show: { runs: new Set(B.runs.map((r) => r.id)), ds: new Set(), optional: new Set(), corners: new Set() } }), "corner")).toEqual([]);
  });

  it.each(sheets)("эркер под углом и линия 1 ft, %s", (_, sheet) => {
    const bay = house([[1, true, [[0, 0], [14, 0], [17, -3], [23, -3], [26, 0], [40, 0], [40, 24], [0, 24]]]], [[20, -3, 1], [0, 12, 1]]);
    expect(check(bay, sheet).unplaced).toEqual([]);
    const step = house([[1, true, [[0, 0], [20, 0], [20, 1], [44, 1], [44, 28], [0, 28]]]], [[20, 0, 1]]);
    const l = check(step, sheet);
    expect(all(l, "label").map((x) => x.s)).toContain("1′");
    expect(all(l, "lead").map((x) => x.of)).toContain("r0-1");
  });

  it.each(sheets)("девять downspout на одном углу и по этажам, %s: каждый D на месте", (_, sheet) => {
    const d = house([[1, true, [[0, 0], [40, 0], [40, 30], [0, 30]]], [2, true, [[4, 4], [36, 4], [36, 26], [4, 26]]], [3, true, [[9, 9], [31, 9], [31, 21], [9, 21]]]], [[1, 0, 1], [2, 0, 1], [3, 0, 1], [5, 4, 2], [6, 4, 2], [7, 4, 2], [10, 9, 3], [11, 9, 3], [12, 9, 3]]);
    expect(all(check(d, sheet), "label").filter((x) => x.what === "ds")).toHaveLength(9);
  });

  it.each(sheets)("50 линий и 19 downspout, %s: ничего не потеряно", (_, sheet) => {
    expect([FIFTY.runs.length, FIFTY.downspouts.length]).toEqual([50, 19]);
    const t = performance.now();
    const l = check(FIFTY, sheet);
    // a tight place takes the lengths of its own lines only, not of the whole page
    expect(l.unplaced.length).toBeLessThanOrEqual(sheet === PHOTO_SHEETS.phone ? 6 : 0);
    // a wide bound: a search that grew out of hand fails here, not a slow machine
    expect(performance.now() - t).toBeLessThan(15_000);
  });

  it.each(sheets)("50 линий зубцами, %s: длины без места — номером и строкой таблицы", (name, sheet) => {
    expect(TEETH.runs).toHaveLength(50);
    const t = performance.now(), l = photoLayout(TEETH, frameOf(TEETH), sheet);
    expect(performance.now() - t).toBeLessThan(15_000);
    expect(faults(l)).toEqual([]);
    if (name === "phone") expect(l.unplaced.length).toBeGreaterThan(0);
    expect(l.unplaced.every((u) => u.what === "length" && /^\d+$/.test(u.no) && u.text.endsWith("′"))).toBe(true);
    const said = [...all(l, "label").filter((x) => x.what === "length").map((x) => x.of), ...l.unplaced.map((u) => u.id)];
    expect(said.sort()).toEqual(TEETH.runs.map((r) => r.id).sort());
    expect(all(l, "label").filter((x) => x.what === "ds")).toHaveLength(4);
  });

  it("дом повёрнут и стоит у самого края снимка: подписи внутри рамки", () => {
    for (const [, sheet] of sheets) for (const deg of [17, 33, 45, 71]) {
      const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180), turn = ([x, y]: readonly [number, number]): [number, number] => [Math.round(x * c - y * s), Math.round(x * s + y * c)];
      const d: Drawing = { ...A, runs: A.runs.map((r) => ({ ...r, lengthIn: Math.round(Math.hypot(r.a[0] - r.b[0], r.a[1] - r.b[1])), a: turn(r.a), b: turn(r.b) })) };
      check(d, sheet);
      check(d, sheet, frameOf(d, 0.05));
    }
  });

  it.each(sheets)("стена в два этажа: gutter над gutter, downspout над downspout, %s — оба видны и подписаны", (_, sheet) => {
    const box = [[0, 0], [40, 0], [40, 24], [0, 24]] as const, d = house([[1, true, box], [2, true, box]], [[0, 12, 1], [0, 12, 2], [40, 5, 1], [40, 6, 2]]), l = check(d, sheet);
    expect(l.unplaced).toEqual([]);
    const sw = (story: string) => new Set(all(l, "gutter").filter((g) => g.ink === story).map((g) => g.sw));
    expect([sw("story1"), sw("story2")]).toEqual([new Set([sheet.line * 2]), new Set([sheet.line])]);
  });

  it.each(sheets)("стена в 3 и 4 этажа, %s: линия шире на каждый этаж над ней, цвет каждой виден с обеих сторон", (_, sheet) => {
    const box = [[0, 0], [40, 0], [40, 24], [0, 24]] as const;
    for (const n of [3, 4]) {
      const l = check(house(Array.from({ length: n }, (_x, i) => [i + 1, true, box] as const), [[0, 12, 1], [40, 12, n]]), sheet);
      for (let s = 1; s <= n; s++) expect(new Set(all(l, "gutter").filter((g) => g.ink === `story${s}`).map((g) => g.sw)), `${s} of ${n}`).toEqual(new Set([sheet.line * (n - s + 1)]));
      // the colour itself, without the outlines: over a unit of it on each side of the line above
      const of = (s: number) => all(l, "gutter").find((g) => g.ink === `story${s}`)!;
      for (let s = 1; s < n; s++) expect(of(s).sw / 2 - of(s).edge - of(s + 1).sw / 2, `${s} of ${n}`).toBeGreaterThan(1.5);
    }
    // two gutters of one storey over it are one storey
    const half = photoLayout(house([[1, false, [[0, 0], [40, 0]]], [2, false, [[0, 0], [20, 0], [40, 0]]]]), { x: -120, y: 240, w: 720, h: 480 }, sheet);
    expect(all(half, "gutter").find((g) => g.ink === "story1")!.sw).toBe(sheet.line * 2);
  });

  it("битая точка, место или длина в записи — без NaN на странице", () => {
    const bad: Drawing = { runs: [...A.runs.map((r, i) => (i === 0 ? { ...r, lengthIn: NaN } : r)), { ...A.runs[1]!, id: "nan", b: [NaN, 0] }], downspouts: [...A.downspouts, { ...A.downspouts[0]!, id: "dn", atIn: NaN }] };
    const l = photoLayout(bad, frameOf(A), PHOTO_SHEETS.phone);
    expect(JSON.stringify(l)).not.toMatch(/null|NaN/);
    expect(all(l, "gutter")).toHaveLength(A.runs.length);
    expect(all(l, "downspout")).toHaveLength(A.downspouts.length);
  });

  it("30 случайных домов: углы, наклон, 1–4 этажа — ни наложения, ни потери", () => {
    let s = 7; // fixed: the same houses every time
    const R = (n: number) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor((s / 2147483648) * n); };
    for (let i = 0; i < 30; i++) {
      const rings: Parameters<typeof house>[0][number][] = [], pipes: [number, number, number][] = [];
      for (let j = 1 + R(4); j > 0; j--) {
        const x = R(70), y = R(60), w = 6 + R(45), h = 6 + R(35), story = 1 + R(4), nx = 1 + R(w - 2), ny = 1 + R(h - 2), up = R(3) ? 0 : R(9);
        rings.push([story, R(3) > 0, [[x, y], [x + w, y + up], [x + w, y + h], [x + nx, y + h], [x + nx, y + ny], [x, y + ny]]]);
        for (let q = R(5); q > 0; q--) pipes.push([x + w, y + up + R(Math.max(1, h - up)), story]);
      }
      const d = house(rings, pipes);
      for (const [, sheet] of sheets) check(d, sheet);
    }
  });

  it("тот же чертёж — та же страница; порядок записей и второй вызов ничего не меняют, чертёж не тронут", () => {
    const was = JSON.stringify(B), one = JSON.stringify(photoLayout(B, frameOf(B), PHOTO_SHEETS.phone));
    expect(JSON.stringify(photoLayout(JSON.parse(was), frameOf(B), PHOTO_SHEETS.phone))).toBe(one);
    expect(JSON.stringify(B)).toBe(was);
  });

  it("на странице только то, что ставится: снимаемое, outlet без трубы и дубль линии — нет; номера D — чертежа", () => {
    const d: Drawing = {
      runs: [...A.runs.map((r, i) => (i === 9 ? { ...r, attrs: { ...r.attrs, install: false as const } } : r)), { ...A.runs[0]!, id: "zz" }],
      downspouts: A.downspouts.map((x, i) => (i === 0 ? { ...x, outletOnly: true as const } : i === 3 ? { ...x, install: false as const } : i === 4 ? { ...x, chain: true as const } : x)),
    };
    const l = check(d, PHOTO_SHEETS.paper), no = partNos(d).ds;
    expect(all(l, "gutter").map((g) => g.id).sort()).toEqual(A.runs.filter((_, i) => i !== 9).map((r) => r.id).sort());
    const gone = d.runs[9]!.id, want = d.downspouts.filter((x) => !x.outletOnly && x.install !== false && x.runId !== gone).map((x) => `D${no.get(x.id)}`);
    expect(all(l, "label").filter((x) => x.what === "ds").map((x) => x.s).sort()).toEqual(want.sort());
    // the corner of a gutter that only comes off is none
    const off = photoLayout({ ...A, runs: A.runs.map((r, i) => (i === 0 ? { ...r, attrs: { ...r.attrs, install: false as const } } : r)) }, frameOf(A), PHOTO_SHEETS.paper);
    expect(all(off, "corner")).toHaveLength(6);
  });

  it("длина: по фото — целыми футами вверх, как в смете, вписанная руками — как вписана, в формате компании; нет места и у номера — длина всё равно в таблице", () => {
    const r = A.runs[0]!, { byPhoto: _b, ...hand } = r;
    expect(clientLength({ ...r, b: [r.a[0] + 313, r.a[1]] })).toBe("27′");
    expect(clientLength({ ...r, b: [r.a[0] + 312, r.a[1]] })).toBe("26′");
    expect(clientLength({ ...r, b: [r.a[0] + 7, r.a[1]] })).toBe("1′");
    // the page gives the feet that add up to its total; more walls under a foot than there are feet — no «0′»
    expect(clientLength({ ...r, b: [r.a[0] + 313, r.a[1]] }, "ftin", 26)).toBe("26′");
    expect(clientLength({ ...r, b: [r.a[0] + 7, r.a[1]] }, "ftin", 0)).toBe("<1′");
    expect(clientLength({ ...hand, lengthIn: 317.5 }, "ftin", 26)).toBe("26′ 5 1/2″");
    expect(clientLength({ ...hand, lengthIn: 317.5 })).toBe("26′ 5 1/2″");
    expect(clientLength({ ...hand, lengthIn: 120 }, "m")).toBe("3.048 m");
    // a page with no room at all
    const crowd = house(Array.from({ length: 9 }, (_, i) => [1, false, [[0, i], [30, i]]] as const));
    const l = photoLayout(crowd, { x: 0, y: 6, w: 360, h: 110 }, { ...PHOTO_SHEETS.phone, w: 200 });
    const said = [...all(l, "label").filter((x) => x.what === "length").map((x) => x.of), ...l.unplaced.map((u) => u.id)];
    expect(said.sort()).toEqual(crowd.runs.map((x) => x.id).sort());
    expect(l.unplaced.some((u) => !u.marked)).toBe(true);
    expect(pt(1, 1)).toEqual([12, -12]);
  });

  it("пустой чертёж — пустая страница, без ошибки", () => {
    expect(photoLayout({ runs: [], downspouts: [] }, { x: 0, y: 0, w: 100, h: 80 }, PHOTO_SHEETS.phone)).toMatchObject({ items: [], unplaced: [], w: 358 });
  });
});
