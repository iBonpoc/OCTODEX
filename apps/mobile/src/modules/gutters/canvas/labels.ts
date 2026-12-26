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
  /** #3557: only a place free of every line and mark, tried far off its own line too; none — hidden (the ruler's word never lies on a wall or a corner) */
  clear?: boolean;
  /** #4248: what the label says (a length, a downspout's word, a corner's degrees): labels of different kinds keep `apart` px between them,
   *  so «AAA» beside «№2 · 20′ 9″» never reads as one label (design-review #4248); none — no extra room */
  kind?: string;
  /** #5149: the other points of its kind (screen px): a place nearer to one of them than to its own anchor is never taken — «20′» of D12 beside D7
   *  reads as D7's; no such place — hidden */
  others?: readonly (readonly [number, number])[];
  /** #5149 (the founder 24.12: «всё читалось нормально»): the label stands CLOSE to its own thing or is not shown — beside its line or its mark, on the
   *  same side of every other gutter as they are (never inside another's outline, nor out of its own across another's wall), nearer to it than to
   *  any other gutter. The gutters it belongs to (`LabelLine.id`); none — the places as before (tests, the bench) */
  close?: readonly string[];
  /** `close`: narrower words to try when the first has no place of its own, widest first (the number, then the storey give way — the length does not) */
  narrower?: readonly { w: number; h: number }[];
  /** no clear place beside its line, near or a row farther: its shortest words where its own line is only just the nearest, then (a wall's length) ON its own line, as a road's name — never on another's,
   *  and with some of the line seen on both sides; no room there — it waits */
  least?: /** how many of its last words are tried so */ number;
  /** #5149 (the founder 24.12): a downspout's length INSIDE its mark («D9 · 20′»): `a` is the mark's centre, `r` half its side; the box is the mark made
   *  wider — both ways, or one. Only what it adds is checked (the mark itself stands as ever): it lies on no word, no other mark, no line but
   *  its own gutter's (`close`), and is on the free part of the screen. Else — not shown; `must` — shown at all events */
  inMark?: { r: number; /** the walls' lengths leave it no room (one of them had no place for that) */ late?: boolean };
  /** shown only beside this label: a downspout's length never stays by a wall whose own length is hidden — it would read as the wall's */
  needs?: string;
}
/** the screen; `clear` — how much of each side lies under the header, the plate and the tools (`close`: a word there is not seen) */
export interface LabelScreen { w: number; h: number; clear?: { t: number; r: number; b: number; l: number } }
/** a drawn line no word lies on; `id` — the gutter it belongs to */
export interface LabelLine { /** #5149: the knee of a downspout — a sign: a word stands off it while it has another place, never lost for it */ soft?: true; a: [number, number]; b: [number, number]; id?: string }
/** a drawn point no label may cover */
export interface LabelMark { at: [number, number]; r: number; /** as it is drawn (`inMark`: a length inside a downspout's mark may come as near as this); none — `r` */ drawn?: number; /** half of a sign a downspout's wide mark starts beside, never over: a corner's diamond, an end cap's bar */ sign?: number; /** a downspout's: two of them one on another (at a corner) keep their numbers alone — a length would lie on the neighbour's number */ ds?: boolean }
export interface PlacedLabel {
  id: string;
  /** centre, screen px */
  x: number;
  y: number;
  w: number;
  h: number;
  /** which of `narrower` it took, from 1; none — its first words */
  short?: number;
}
export interface Box { x0: number; y0: number; x1: number; y1: number }

const boxOf = (x: number, y: number, w: number, h: number): Box => ({ x0: x - w / 2, y0: y - h / 2, x1: x + w / 2, y1: y + h / 2 });
/** the work of the last layouts, for the speed tests (a count does not depend on the machine): how many segment-vs-box
 *  checks were made; how many cells the drawn lines were put into (#1681) */
export const work = { segTests: 0, lineCells: 0, /** how many times the words were laid out: a frame of a drag is one (#5149) */ layouts: 0 };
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

/** do two segments cross? */
export function crosses(p: readonly [number, number], q: readonly [number, number], a: readonly [number, number], b: readonly [number, number]): boolean {
  const o = (u: readonly [number, number], v: readonly [number, number], w: readonly [number, number]) => Math.sign((v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]));
  return o(p, q, a) * o(p, q, b) <= 0 && o(a, b, p) * o(a, b, q) <= 0 && (o(p, q, a) !== 0 || o(p, q, b) !== 0);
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
  for (const far of l.clear ? [1, 1.8, 2.6, 3.4, 4.2] : [1, 1.8]) {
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

/** is a box at (x, y) nearer to the label's own anchor point than to any of the `others`? */
export function itsOwn(l: Pick<LabelWant, "a" | "w" | "h" | "others">, x: number, y: number): boolean {
  if (!l.others?.length) return true;
  const away = (q: readonly [number, number]) => Math.hypot(Math.max(0, Math.abs(x - q[0]) - l.w / 2), Math.max(0, Math.abs(y - q[1]) - l.h / 2));
  const own = away(l.a);
  return l.others.every((q) => away(q) > own);
}

/** the shortest way from a box to a segment, px (0 — they touch) */
export function boxToSegment(q: Box, a: readonly [number, number], b: readonly [number, number]): number {
  if (segmentHitsBox([a[0], a[1]], [b[0], b[1]], q)) return 0;
  const toBox = (p: readonly [number, number]) => Math.hypot(Math.max(q.x0 - p[0], 0, p[0] - q.x1), Math.max(q.y0 - p[1], 0, p[1] - q.y1));
  let d = Math.min(toBox(a), toBox(b));
  for (const x of [q.x0, q.x1]) for (const y of [q.y0, q.y1]) { const n = onSegment([x, y], a, b); d = Math.min(d, Math.hypot(x - n[0], y - n[1])); }
  return d;
}
/** the point of the segment a–b nearest to p */
export function onSegment(p: readonly [number, number], a: readonly [number, number], b: readonly [number, number]): [number, number] {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
  const t = L > 0 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
  return [a[0] + dx * t, a[1] + dy * t];
}

/** `close` (#5149): the places right beside the anchor, best first — along the line on its outer side, then on the house side; round a mark.
 *  `marks` — right beside each mark on the line too: a short wall with a downspout in its middle has room only there (24′ and 12′ of the #5234 review).
 *  `seen` — the part of the line on the screen: zoomed in, the word stands at the part the person looks at */
export function closePlaces(l: LabelWant, gap: number, seen?: readonly [readonly [number, number], readonly [number, number]] | null, marks: readonly { at: [number, number]; r: number }[] = [], /** so many px farther off the line */ farther = 0): [number, number][] {
  const [ax, ay] = l.a, dx = l.b[0] - ax, dy = l.b[1] - ay, L = Math.hypot(dx, dy), pad = l.pad ?? 0;
  const out: [number, number][] = l.first ? [...l.first] : [];
  if (!(L > 0)) {
    const X = l.w / 2 + gap + pad, Y = l.h / 2 + gap + pad;
    for (const [i, j] of [[0, -1], [0, 1], [1, 0], [-1, 0], [0.5, -1], [-0.5, -1], [0.5, 1], [-0.5, 1], [1, -0.5], [1, 0.5], [-1, -0.5], [-1, 0.5]] as const) out.push([ax + i * X, ay + j * Y]);
    return out;
  }
  const [nx, ny] = [-dy / L, dx / L], sg = l.side && nx * l.side[0] + ny * l.side[1] < 0 ? -1 : 1;
  const reach = Math.abs(nx) * (l.w / 2) + Math.abs(ny) * (l.h / 2) + gap + pad + farther;
  const parts: (readonly [readonly [number, number], readonly [number, number]])[] = [[l.a, l.b]];
  if (seen && Math.hypot(seen[1][0] - seen[0][0], seen[1][1] - seen[0][1]) < L - 1) parts.push(seen);
  // by the middle on either side before an end: there it stands by a mark and reads as its word
  const half = Math.abs(dx / L) * (l.w / 2) + Math.abs(dy / L) * (l.h / 2);
  const by = marks.flatMap((m) => {
    const t = ((m.at[0] - ax) * dx + (m.at[1] - ay) * dy) / (L * L), q = onSegment(m.at, l.a, l.b);
    if (Math.hypot(q[0] - m.at[0], q[1] - m.at[1]) > m.r) return [];
    const step = (m.r + half + 0.5) / L;
    return [t - step, t + step].filter((x) => x > 0 && x < 1);
  }).sort((p, q) => Math.abs(p - 0.5) - Math.abs(q - 0.5));
  for (const ts of [[0.5, 0.45, 0.55, 0.4, 0.6, 0.35, 0.65, 0.3, 0.7, 0.25, 0.75], by, [0.2, 0.8, 0.15, 0.85, 0.1, 0.9]]) for (const [s, more] of [[sg, l.side ? (l.sidePad ?? 0) : 0], [-sg, 0]] as const)
    for (const [p, q] of ts === by ? parts.slice(0, 1) : parts) for (const t of ts)
      out.push([p[0] + (q[0] - p[0]) * t + s * nx * (reach + more), p[1] + (q[1] - p[1]) * t + s * ny * (reach + more)]);
  return out;
}

/** Greedy placement; a uniform grid (labels, and the drawn lines by the cells they pass) keeps a candidate's check to the few
 *  neighbours in its cells, not to every line of the drawing (#1198 review: 150 gutters stay within a frame). */
/** `keepAll` (the speed bench only): a label with no free place still goes to its first place — the worst load;
 *  `marks` — drawn points no label may cover (a downspout's mark, spec 33 П20.8) */
export function layoutLabels(want: readonly LabelWant[], viewport: LabelScreen, gap: number, keepAll = false, marks: readonly LabelMark[] = [], all: readonly LabelLine[] = [], apart = 0): PlacedLabel[] {
  work.layouts++;
  const lines = all.filter((l) => !l.soft), knees = all.filter((l) => l.soft);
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
  const free = (b: Box, kind: string | undefined, d: number) => keys(d > 0 ? grow(b, d) : b).every((k) => !(grid.get(k) ?? []).some((q) => overlaps(d > 0 && q.kind !== kind ? grow(b, d) : b, q)));
  const inside = (b: Box) => b.x0 >= 0 && b.y0 >= 0 && b.x1 <= viewport.w && b.y1 <= viewport.h;
  // a mark is avoided where there is room; a label with no room but over a mark still shows (a length is never lost)
  const markBoxes = marks.map((m) => boxOf(m.at[0], m.at[1], m.r * 2, m.r * 2));
  const offMarks = (b: Box) => !markBoxes.some((q) => overlaps(b, q));
  // the drawn lines, put into the same cells they pass through: a candidate looks only at the lines of its own cells
  const lineGrid = new Map<number, LabelLine[]>();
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
  /** `close`: is the box its own — nearer to its line (its mark) than to any other gutter, and no other gutter between them; `plain` — it is so at a glance */
  const beside = (l: LabelWant, x: number, y: number, b: Box, plain = true, /** a gutter that says its own length already is no rival: the word cannot be read as its */ said?: ReadonlySet<string>): boolean => {
    const mine = (id: string | undefined) => id === undefined || l.close!.includes(id);
    const at = onSegment([x, y], l.a, l.b);
    // (a mark is as wide as `pad`)
    const own = Math.max(0, boxToSegment(b, l.a, l.b) - (l.pad ?? 0));
    // «own» is plain at a glance: another gutter is at least three label gaps farther than its own line
    const clearOf = own + (plain ? gap * 3 : 0);
    const near = grow(b, clearOf);
    // a line that comes between or nearer passes these cells: the box with its way to the anchor
    const look: Box = { x0: Math.min(near.x0, at[0]), y0: Math.min(near.y0, at[1]), x1: Math.max(near.x1, at[0]), y1: Math.max(near.y1, at[1]) };
    const around = new Set(keys(look).flatMap((k) => lineGrid.get(k) ?? []));
    const wall = [...around].filter((q) => q.id !== undefined && l.close!.includes(q.id));
    for (const q of around) {
      if (mine(q.id)) continue;
      work.segTests++;
      if (crosses([x, y], at, q.a, q.b)) return false;
      if (said?.has(`len:${q.id}`)) continue;
      const d = boxToSegment(b, q.a, q.b);
      if (d <= own) return false;
      // the one behind its own gutter is no rival: the word and that one stand on its two sides
      if (d < clearOf && !wall.some((w) => crosses([x, y], onSegment([x, y], q.a, q.b), w.a, w.b))) return false;
    }
    return true;
  };
  const order = [...want].sort((p, q) => q.priority - p.priority || (p.id < q.id ? -1 : 1));
  const out: PlacedLabel[] = [];
  const put = (l: LabelWant, x: number, y: number, short?: number) => {
    const kb = { ...boxOf(x, y, l.w, l.h), kind: l.kind };
    for (const k of keys(kb)) (grid.get(k) ?? grid.set(k, []).get(k)!).push(kb);
    out.push({ id: l.id, x, y, w: l.w, h: l.h, ...(short ? { short } : {}) });
  };
  const cl = viewport.clear ?? { t: 0, r: 0, b: 0, l: 0 };
  const open: Box = { x0: cl.l, y0: cl.t, x1: viewport.w - cl.r, y1: viewport.h - cl.b };
  const inOpen = (b: Box) => b.x0 >= open.x0 && b.y0 >= open.y0 && b.x1 <= open.x1 && b.y1 <= open.y1;
  // on a corner's diamond, an end cap — the mark starts beside it: the diamond and the number are both read (#5149, h02)
  const besideSign = (l: LabelWant): number[] => {
    const [ax, ay] = l.a, r = l.inMark!.r, more = l.w / 2 - r, base = boxOf(ax, ay, r * 2, r * 2);
    const k = marks.find((m) => m.sign !== undefined && overlaps(base, boxOf(m.at[0], m.at[1], 2 * m.sign, 2 * m.sign)));
    return k ? [k.at[0] + k.sign! + 1 + l.w / 2, k.at[0] - k.sign! - 1 - l.w / 2].filter((q) => Math.abs(q - ax) <= more + 2 * r).sort((p, q) => Math.abs(p - ax) - Math.abs(q - ax)) : [];
  };
  // where the wide marks are going to stand: a wall's length, placed before them, leaves them that room when it has another place as good
  const toCome = order.flatMap((l) => (l.inMark && !l.inMark.late ? [boxOf(besideSign(l)[0] ?? l.a[0], l.a[1], l.w, l.h)] : []));
  for (const l0 of order) {
    if (l0.needs && !l0.must && !out.some((p) => p.id === l0.needs)) continue;
    if (l0.inMark) {
      const [ax, ay] = l0.a, r = l0.inMark.r, more = l0.w / 2 - r;
      const base = boxOf(ax, ay, r * 2, r * 2);
      if (!overlaps(base, { x0: 0, y0: 0, x1: viewport.w, y1: viewport.h })) continue; // off the screen
      if (!l0.must && marks.some((m) => m.ds && (Math.abs(m.at[0] - ax) > 0.5 || Math.abs(m.at[1] - ay) > 0.5) && overlaps(base, boxOf(m.at[0], m.at[1], r * 2, r * 2)))) continue;
      const others = marks.filter((m) => Math.abs(m.at[0] - ax) > 0.5 || Math.abs(m.at[1] - ay) > 0.5).map((m) => boxOf(m.at[0], m.at[1], 2 * (m.drawn ?? m.r), 2 * (m.drawn ?? m.r)));
      const fits = (x: number): boolean => {
        const b = boxOf(x, ay, l0.w, l0.h);
        if (!inOpen(b)) return false;
        for (const q of [{ ...b, x1: base.x0 }, { ...b, x0: base.x1 }]) {
          if (q.x1 - q.x0 < 0.5) continue;
          // (a word over or under it may touch — it has its own plate; one in the same row keeps a gap: «D9 · 20′ 36′»)
          if (!free({ ...q, x0: q.x0 - (q.x0 < base.x0 ? gap : 0), x1: q.x1 + (q.x1 > base.x1 ? gap : 0) }, undefined, 0)) return false;
          const near = grow(q, gap / 2);
          if (others.some((m) => overlaps(near, m))) return false;
          for (const k of keys(near)) for (const s of lineGrid.get(k) ?? []) {
            work.segTests++;
            if (!(s.id !== undefined && l0.close?.includes(s.id)) && segmentHitsBox(s.a, s.b, near)) return false;
          }
        }
        return true;
      };
      const xs = [...besideSign(l0), ax, ax + more, ax - more];
      const x = xs.find(fits) ?? (l0.must ? xs.find((q) => inOpen(boxOf(q, ay, l0.w, l0.h))) ?? ax : undefined);
      if (x !== undefined) put(l0, x, ay);
      continue;
    }
    if (l0.close) {
      const seen = l0.a === l0.b ? null : clipSegment(l0.a, l0.b, open);
      const sizes = [{ w: l0.w, h: l0.h }, ...(l0.narrower ?? [])];
      const offKnees = (b: Box) => !knees.some((q) => segmentHitsBox(q.a, q.b, grow(b, gap / 2)));
      // every place is looked at once: is it good, has it room round it, is it off the knees
      const seenAt = new Map<string, { x: number; y: number; roomy: boolean; off: boolean }[]>();
      const good = (i: number, farther: number) => {
        const key = `${i}:${farther}`, had = seenAt.get(key);
        if (had) return had;
        const l = { ...l0, ...sizes[i]! }, out: { x: number; y: number; roomy: boolean; off: boolean }[] = [];
        for (const [x, y] of closePlaces(l, gap, seen, marks, farther)) {
          const b = boxOf(x, y, l.w, l.h);
          if (inOpen(b) && free(b, l.kind, 0) && offMarks(b) && offLines(b) && itsOwn(l, x, y) && beside(l, x, y, b)) out.push({ x, y, roomy: apart > 0 && free(b, l.kind, apart), off: offKnees(b) });
        }
        seenAt.set(key, out);
        return out;
      };
      const find = (i: number, roomy: boolean, soft: boolean, farther: number): boolean => {
        const ok = good(i, farther).filter((q) => (!roomy || q.roomy) && (soft || q.off)), size = sizes[i]!;
        const at = ok.find(({ x, y }) => { const b = grow(boxOf(x, y, size.w, size.h), gap / 2); return !toCome.some((q) => overlaps(b, q)); }) ?? ok[0];
        if (at) put({ ...l0, ...size }, at.x, at.y, i);
        return !!at;
      };
      // the whole word with room round it, the whole word, the same a row farther off its line, then the shorter ones
      const row = Math.min(...sizes.map((x) => x.h)), rows = l0.a === l0.b ? [0] : [0, row];
      if ([false, true].some((soft) => (!soft || knees.length > 0) && sizes.some((_, i) => rows.some((far) => (apart > 0 && find(i, true, soft, far)) || find(i, false, soft, far))))) continue;
      if (l0.least) {
        const shortest = sizes.map((_, i) => i).slice(-l0.least);
        shortest.some((n) => {
          const short = { ...l0, ...sizes[n]! }, { w, h } = short;
          const spots = rows.flatMap((far) => (far ? [far / 2, far] : [far])).flatMap((far) => closePlaces(short, gap, seen, marks, far)).filter(([x, y]) => { const b = boxOf(x, y, w, h); return inOpen(b) && free(b, l0.kind, 0) && offMarks(b) && offLines(b); });
          const tight = spots.filter(([x, y]) => beside(short, x, y, boxOf(x, y, w, h), false));
          const near = tight.find(([x, y]) => offKnees(boxOf(x, y, w, h))) ?? tight[0];
          if (near) { put(short, near[0], near[1], n); return true; }
          const [p, q] = seen ?? [l0.a, l0.b], L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
          // (how much of the line the word covers each way from its middle, and a gap: the line is seen on both sides of it)
          const over = Math.min(w / 2 / (Math.abs(q[0] - p[0]) / L || 1e-6), h / 2 / (Math.abs(q[1] - p[1]) / L || 1e-6)) + 2 * gap;
          const at = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8].filter((t) => Math.min(t, 1 - t) * L >= over).map((t): [number, number] => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]).find(([x, y]) => {
            const b = boxOf(x, y, w, h);
            return inOpen(b) && free(b, l0.kind, 0) && offMarks(b) && keys(b).every((k) => (lineGrid.get(k) ?? []).every((s) => (s.id !== undefined && l0.close!.includes(s.id)) || !segmentHitsBox(s.a, s.b, b)));
          });
          // last — in a tight corner by a gutter that says its own length already (the length is not lost: the review of #5346)
          const says = at ? undefined : new Set(out.map((x) => x.id)), end = at ?? spots.find(([x, y]) => beside(short, x, y, boxOf(x, y, w, h), false, says));
          if (end) put(short, end[0], end[1], n);
          return !!end;
        });
        continue;
      }
      // the one in the hand always says it (`must`): over a line rather than not at all
      if (!l0.must) continue;
      const l1 = l0;
      const cs = [...closePlaces(l1, gap, seen), ...candidates(l1, gap)].filter(([x, y]) => { const b = boxOf(x, y, l1.w, l1.h); return inside(b) && free(b, l1.kind, 0); });
      const at = cs.find(([x, y]) => { const b = boxOf(x, y, l1.w, l1.h); return inOpen(b) && offMarks(b); }) ?? cs.find(([x, y]) => inOpen(boxOf(x, y, l1.w, l1.h))) ?? cs[0];
      if (at) put(l1, at[0], at[1]);
      continue;
    }
    const l = l0;
    const cs = candidates(l, gap).filter(([x, y]) => itsOwn(l, x, y));
    let d = apart;
    const ok = (x: number, y: number) => {
      const b = boxOf(x, y, l.w, l.h);
      return inside(b) && free(b, l.kind, d);
    };
    const clear = (x: number, y: number, marks: boolean, lines: boolean) => {
      const b = boxOf(x, y, l.w, l.h);
      return (!marks || offMarks(b)) && (!lines || offLines(b));
    };
    // best: off the marks and off every line; then off the lines only (a mark is covered rather than a length lost); a
    // label that `must` show may then lie over a line, any other is hidden (#1185); the speed bench draws all
    // #4248: first with `apart` off the labels of other kinds; a label with no such place takes one as before (the room is a preference:
    // a word is never lost for it — e2e 210, «AAA» between «№1» and «90°» by a corner)
    const pick = () =>
      cs.find(([x, y]) => ok(x, y) && clear(x, y, true, true)) ??
      (l.clear ? undefined : cs.find(([x, y]) => ok(x, y) && clear(x, y, false, true)) ??
      (l.must || lines.length === 0 ? (cs.find(([x, y]) => ok(x, y) && clear(x, y, true, false)) ?? cs.find(([x, y]) => ok(x, y))) : undefined));
    const at = (apart > 0 ? pick() ?? ((d = 0), pick()) : pick()) ?? (keepAll ? cs[0] : undefined);
    if (!at) continue;
    put(l, at[0], at[1]);
  }
  return out;
}

/** an estimate of a label's width without measuring text: tabular digits of the app font ≈ 0.6 em */
export const labelWidth = (text: string, fontSize: number, padX: number) => Math.ceil(text.length * fontSize * 0.6) + padX * 2;


/** the same by the letters (Inter): a figure, a capital, a small letter, a thin sign — a label is as wide as what it says, so it finds room beside its
 *  own line (#5149); a little over the drawn width, never under (e2e 5149 measures it) */
const EM: readonly [RegExp, number][] = [[/[\s·.,:′'’°]/, 0.34], [/[″"]/, 0.5], [/[№MWШЩЖЮ]/, 1.04], [/[A-ZА-Я#]/, 0.76], [/[шщжюmw]/, 0.92]];
export const textWidth = (text: string, fontSize: number, padX: number) => Math.ceil([...text].reduce((n, ch) => n + (EM.find(([r]) => r.test(ch))?.[1] ?? 0.65), 0) * fontSize) + padX * 2;
