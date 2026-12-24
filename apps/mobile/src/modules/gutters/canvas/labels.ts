/**
 * Length labels that never overlap (docs/specs/33-gutters-canvas.md П20.2 №10). Pure, screen pixels.
 * Each label wants to sit beside its anchor (a line's middle, a downspout); candidates are tried in order —
 * either side of the line, then slid along it — and the first one that hits no placed label and stays inside the
 * viewport wins. Labels go by priority (longer lines first): what does not fit is hidden, not drawn on top. A place off
 * every drawn line (and off every mark) is preferred to one over a line (#1185, the founder's «David Kim» sample: words
 * lay on gutters and ticks when the drawing was zoomed out).
 */
export interface LabelWant {
  id: string;
  /** anchor segment in screen px (a point: a === b) */
  a: [number, number];
  b: [number, number];
  w: number;
  h: number;
  /** higher goes first */
  priority: number;
  /** a point drawn as a marker: keep the label this far off it (the downspout's mark, П20.8) */
  pad?: number;
  /** the side of the anchor line the label prefers (a unit vector, screen px): a gutter's length stands on the side AWAY from the house (#1275) */
  side?: [number, number];
  /** how far the face line stands on that side: the label clears it too (it would lie on the dashed line otherwise) */
  sidePad?: number;
  /** places tried before every other, best first (a point label: a corner's degrees on the bisector of its angle, then turned a little off it, #1275) */
  first?: readonly [number, number][];
  /** the label may lie over a line when there is no clear place (a long gutter's length, the picked one's): the others are
   *  hidden instead — a word on a line it does not belong to reads as someone else's (#1185) */
  must?: boolean;
  /** #4248: what the label says (a length, a downspout's word, a corner's degrees): labels of different kinds keep `apart` px between them,
   *  so «AAA» beside «№2 · 20′ 9″» never reads as one label (design-review #4248); none — no extra room */
  kind?: string;
  /** #5149: fuller ways to say the same («20′» → «D5 · 20′» with its fittings), best first: taken once EVERY label has its place, each label by
   *  itself — so a fuller word never hides another, and one with no room costs the others nothing; and it never leaves its anchor for a place
   *  nearer another such label's. The picked one (`must`) says a `whole` form over a line rather than less, still off every label */
  forms?: readonly LabelForm[];
}
/** a fuller way to say a label: its size and its best places */
export interface LabelForm { w: number; h: number; /** everything there is to say */ whole?: boolean; first?: readonly [number, number][] }
export interface PlacedLabel {
  id: string;
  /** centre, screen px */
  x: number;
  y: number;
  w: number;
  h: number;
  /** which of the `forms` it is said by; none — its own size */
  form?: number;
}
export interface Box { x0: number; y0: number; x1: number; y1: number }

const boxOf = (x: number, y: number, w: number, h: number): Box => ({ x0: x - w / 2, y0: y - h / 2, x1: x + w / 2, y1: y + h / 2 });
/** the work of the last layouts, for the speed tests (a count does not depend on the machine): how many segment-vs-box
 *  checks were made; how many cells the drawn lines were put into (#1681) */
export const work = { segTests: 0, lineCells: 0 };
export const overlaps = (p: Box, q: Box) => p.x0 < q.x1 && q.x0 < p.x1 && p.y0 < q.y1 && q.y0 < p.y1;

/** the part of the segment a–b inside the box (Liang–Barsky, as `segmentHitsBox`); none — null (a broken point too) */
export function clipSegment(a: [number, number], b: [number, number], q: Box): [[number, number], [number, number]] | null {
  if (![a[0], a[1], b[0], b[1]].every(Number.isFinite)) return null;
  let t0 = 0, t1 = 1;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  for (const [p, d] of [[a[0] - q.x0, -dx], [q.x1 - a[0], dx], [a[1] - q.y0, -dy], [q.y1 - a[1], dy]] as const) {
    if (d === 0) {
      if (p < 0) return null;
    } else {
      const r = p / d;
      if (d < 0) {
        if (r > t1) return null;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return null;
        if (r < t1) t1 = r;
      }
    }
  }
  if (t0 > t1) return null;
  return [[a[0] + dx * t0, a[1] + dy * t0], [a[0] + dx * t1, a[1] + dy * t1]];
}

/** does the segment a–b cross the box (Liang–Barsky)? */
export function segmentHitsBox(a: [number, number], b: [number, number], q: Box): boolean {
  let t0 = 0, t1 = 1;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  for (const [p, d] of [[a[0] - q.x0, -dx], [q.x1 - a[0], dx], [a[1] - q.y0, -dy], [q.y1 - a[1], dy]] as const) {
    if (d === 0) {
      if (p < 0) return false;
    } else {
      const r = p / d;
      if (d < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return true;
}

/** where a label may sit for its anchor, best first */
export function candidates(l: LabelWant, gap: number): [number, number][] {
  const [ax, ay] = l.a;
  const [bx, by] = l.b;
  const dx = bx - ax;
  const dy = by - ay;
  const L = Math.hypot(dx, dy);
  // the normal of the line (a point: straight up); the label's half-extent along the normal keeps it off the line
  const [nx, ny] = L > 0 ? [-dy / L, dx / L] : [0, -1];
  const pad = l.pad ?? 0;
  const reach = Math.abs(nx) * (l.w / 2) + Math.abs(ny) * (l.h / 2) + gap + pad;
  const out: [number, number][] = l.first ? [...l.first] : [];
  // the preferred side (away from the house) is tried before the other one
  const sg = l.side && nx * l.side[0] + ny * l.side[1] < 0 ? -1 : 1;
  const along = L > 0 ? [0.5, 0.3, 0.7, 0.15, 0.85, 0.05, 0.95] : [0.5];
  // beside the line first; then a little further off it (the room next to a short run is taken by its neighbours)
  // every place on the preferred side (outside from the house) first, near then far; only then the other side (#1352 review)
  const pre = l.side ? (l.sidePad ?? 0) : 0;
  const other: [number, number][] = [];
  for (const far of [1, 1.8]) {
    for (const t of along) {
      const cx = ax + dx * t;
      const cy = ay + dy * t;
      out.push([cx + sg * nx * (reach + pre) * far, cy + sg * ny * (reach + pre) * far]);
      other.push([cx - sg * nx * reach * far, cy - sg * ny * reach * far]);
    }
  }
  out.push(...other);
  if (L === 0) out.push([ax + l.w / 2 + gap * 2 + pad, ay], [ax - l.w / 2 - gap * 2 - pad, ay], [ax, ay + l.h + gap + pad]);
  return out;
}

/** Greedy placement; a uniform grid (labels, and the drawn lines by the cells they pass) keeps a candidate's check to the few
 *  neighbours in its cells, not to every line of the drawing (#1198 review: 150 gutters stay within a frame). */
/** `keepAll` (the speed bench only): a label with no free place still goes to its first place — the worst load;
 *  `marks` — drawn points no label may cover (a downspout's mark, spec 33 П20.8) */
export function layoutLabels(want: readonly LabelWant[], viewport: { w: number; h: number }, gap: number, keepAll = false, marks: readonly { at: [number, number]; r: number }[] = [], lines: readonly { a: [number, number]; b: [number, number] }[] = [], apart = 0): PlacedLabel[] {
  const cell = 64;
  const grid = new Map<number, (Box & { kind?: string })[]>();
  const keys = (b: Box) => {
    const ks: number[] = [];
    for (let i = Math.floor(b.x0 / cell); i <= Math.floor(b.x1 / cell); i++)
      for (let j = Math.floor(b.y0 / cell); j <= Math.floor(b.y1 / cell); j++) ks.push(i * 100_003 + j);
    return ks;
  };
  // a label of another kind is kept `apart` px off (the box looked up grown by it: a neighbour in the next cell is seen too)
  const grow = (b: Box, d: number): Box => ({ x0: b.x0 - d, y0: b.y0 - d, x1: b.x1 + d, y1: b.y1 + d });
  const free = (b: Box, kind: string | undefined, d: number, self?: Box) => keys(d > 0 ? grow(b, d) : b).every((k) => !(grid.get(k) ?? []).some((q) => q !== self && overlaps(d > 0 && q.kind !== kind ? grow(b, d) : b, q)));
  const inside = (b: Box) => b.x0 >= 0 && b.y0 >= 0 && b.x1 <= viewport.w && b.y1 <= viewport.h;
  // a mark is avoided where there is room; a label with no room but over a mark still shows (a length is never lost)
  const markBoxes = marks.map((m) => boxOf(m.at[0], m.at[1], m.r * 2, m.r * 2));
  const offMarks = (b: Box) => !markBoxes.some((q) => overlaps(b, q));
  // the drawn lines, put into the same cells they pass through: a candidate looks only at the lines of its own cells
  const lineGrid = new Map<number, { a: [number, number]; b: [number, number] }[]>();
  // only the part on the screen (and a cell round it) is put into cells (#1681): a label is placed only wholly inside the
  // screen, so a line crosses its box on the screen; far in, a line thousands of px long took ~100× the cells
  const screen: Box = { x0: -cell, y0: -cell, x1: viewport.w + cell, y1: viewport.h + cell };
  for (const l of lines) {
    const c = clipSegment(l.a, l.b, screen);
    if (!c) continue;
    const [a, b] = c;
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (cell / 2)));
    const seen = new Set<number>();
    // a step of half a cell can not skip one; the neighbours of a point are added for a box that only touches the edge
    for (let i = 0; i <= n; i++) {
      const x = a[0] + ((b[0] - a[0]) * i) / n, y = a[1] + ((b[1] - a[1]) * i) / n;
      for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) {
        const k = (Math.floor(x / cell) + dx) * 100_003 + (Math.floor(y / cell) + dy);
        if (!seen.has(k)) { seen.add(k); work.lineCells++; (lineGrid.get(k) ?? lineGrid.set(k, []).get(k)!).push(l); }
      }
    }
  }
  const offLines = (b: Box) => {
    if (lines.length === 0) return true;
    for (const k of keys(b)) for (const q of lineGrid.get(k) ?? []) {
      work.segTests++;
      if (segmentHitsBox(q.a, q.b, b)) return false;
    }
    return true;
  };
  const order = [...want].sort((p, q) => q.priority - p.priority || (p.id < q.id ? -1 : 1));
  const out: PlacedLabel[] = [];
  /** the best clear place of a size among `cs`, `d` px off the labels of other kinds; `lie` — over a line rather than none; `strict` — off the
   *  marks only; `self` — its own box now (it is about to leave it) */
  const pick = (cs: readonly [number, number][], w: number, h: number, kind: string | undefined, d: number, lie: boolean, strict = false, self?: Box) => {
    const ok = (x: number, y: number) => {
      const b = boxOf(x, y, w, h);
      return inside(b) && free(b, kind, d, self);
    };
    const clear = (x: number, y: number, marks: boolean, lines: boolean) => {
      const b = boxOf(x, y, w, h);
      return (!marks || offMarks(b)) && (!lines || offLines(b));
    };
    // best: off the marks and off every line; then off the lines only (a mark is covered rather than a length lost); a
    // label that `must` show may then lie over a line, any other is hidden (#1185); the speed bench draws all
    return cs.find(([x, y]) => ok(x, y) && clear(x, y, true, true)) ??
      (strict ? undefined : cs.find(([x, y]) => ok(x, y) && clear(x, y, false, true))) ??
      (lie ? (cs.find(([x, y]) => ok(x, y) && clear(x, y, true, false)) ?? cs.find(([x, y]) => ok(x, y))) : undefined);
  };
  // #4248: first with `apart` off the labels of other kinds; a label with no such place takes one as before (the room is a preference:
  // a word is never lost for it — e2e 210, «AAA» between «№1» and «90°» by a corner)
  const rooms = apart > 0 ? [apart, 0] : [0];
  const boxes = new Map<string, Box & { kind?: string }>();
  const put = (l: LabelWant, at: [number, number], w: number, h: number) => {
    const kb = { ...boxOf(at[0], at[1], w, h), kind: l.kind };
    boxes.set(l.id, kb);
    for (const k of keys(kb)) (grid.get(k) ?? grid.set(k, []).get(k)!).push(kb);
  };
  /** how far a box stands from a point */
  const away = (m: readonly [number, number], x: number, y: number, w: number, h: number) => Math.hypot(Math.max(0, Math.abs(x - m[0]) - w / 2), Math.max(0, Math.abs(y - m[1]) - h / 2));
  const others = want.filter((l) => l.forms);
  /** the fullest form with a clear place: beside its anchor (`first`) for every form before any farther place */
  const fuller = (l: LabelWant, p: PlacedLabel, self: Box): { at: [number, number]; i: number } | undefined => {
    const far0 = away(l.a, p.x, p.y, p.w, p.h) + 1;
    // no farther than the short word stands — or farther, but still nearer its own mark than any other's
    const his = (x: number, y: number, w: number, h: number) => {
      const d = away(l.a, x, y, w, h);
      return d <= far0 || others.every((q) => q === l || away(q.a, x, y, w, h) > d);
    };
    const all = l.forms!.map((f) => {
      const near = (q: [number, number]) => his(q[0], q[1], f.w, f.h);
      return { f, near: (f.first ?? []).filter(near), far: candidates({ ...l, w: f.w, h: f.h, first: undefined }, gap).filter(near) };
    });
    const clear = (only: (f: LabelForm) => boolean) => {
      for (const near of [true, false]) for (const [i, x] of all.entries()) if (only(x.f)) for (const d of rooms) {
        const at = pick(near ? x.near : x.far, x.f.w, x.f.h, l.kind, d, false, true, self);
        if (at) return { at, i };
      }
      return undefined;
    };
    if (!l.must) return clear(() => true);
    const whole = clear((f) => !!f.whole);
    if (whole) return whole;
    for (const [i, f] of l.forms!.entries()) if (f.whole) {
      const at = pick(candidates({ ...l, w: f.w, h: f.h, first: f.first }, gap), f.w, f.h, l.kind, 0, true, false, self);
      if (at) return { at, i };
    }
    return clear((f) => !f.whole);
  };
  for (const l of order) {
    const cs = candidates(l, gap);
    let at: [number, number] | undefined;
    for (const d of rooms) if ((at = pick(cs, l.w, l.h, l.kind, d, !!l.must || lines.length === 0))) break;
    at ??= keepAll ? cs[0] : undefined;
    if (!at) continue;
    put(l, at, l.w, l.h);
    out.push({ id: l.id, x: at[0], y: at[1], w: l.w, h: l.h });
  }
  // everything that has a place stands: each fuller word, where there is room for it
  const byId = new Map(want.map((l) => [l.id, l]));
  return out.map((p) => {
    const l = byId.get(p.id)!;
    if (!l.forms) return p;
    const old = boxes.get(l.id)!, got = fuller(l, p, old);
    if (!got) return p;
    for (const k of keys(old)) grid.set(k, grid.get(k)!.filter((q) => q !== old));
    const f = l.forms[got.i]!;
    put(l, got.at, f.w, f.h);
    return { id: p.id, x: got.at[0], y: got.at[1], w: f.w, h: f.h, form: got.i };
  });
}

/** an estimate of a label's width without measuring text: tabular digits of the app font ≈ 0.6 em */
export const labelWidth = (text: string, fontSize: number, padX: number) => Math.ceil(text.length * fontSize * 0.6) + padX * 2;
