/**
 * The spring pen (S15, #2215; founder 19.11: «наш работает криво… нужен этот, он сглаживает углы резкие»; 02.12: «давай начнем
 * с подписи»). Sample: KokonutUI Signature Pad https://kokonutui.com/docs/components/signature-pad (MIT; only the idea is taken,
 * not the component): the finger sets a TARGET and the pen follows it on a spring, so sharp corners and the tremor of a finger
 * are rounded off. The pen's points ARE the stored path — the same `M…L…` format in field pixels (signaturePath.ts boxes it on
 * save) — so what the signer saw on the field is what is saved: the field draws the stored string (`SignatureInk`).
 * Pure and deterministic: the same finger events give the same points (test/signaturePen.test.ts, rule 27 а).
 */
import { undoStroke } from "./signatureInk";

export type Pt = { x: number; y: number };

/**
 * acceleration = (target − position) · K − velocity · C, integrated in fixed steps of STEP s (ζ ≈ 0.76: no wobble, settles in
 * ≈ 0.1 s). A point is written every SAMPLE steps (1/60 s, as often as a finger reports — the ink's speed scale stays the same,
 * the string stays short) when the pen has moved ≥ MIN_STEP px. MAX_DT: a stalled frame does not make a jump.
 */
export const PEN = { K: 2600, C: 78, STEP: 1 / 240, SAMPLE: 4, MIN_STEP: 0.6, MAX_DT: 0.05, SETTLE_MAX: 1, SETTLE_EPS: 0.3 } as const;

export type Pen = { x: number; y: number; vx: number; vy: number; acc: number; n: number; last: Pt; points: Pt[] };

/** touch down: the pen is under the finger, the first point is written (a tap alone is a dot) */
export function penStart(p: Pt): Pen {
  return { x: p.x, y: p.y, vx: 0, vy: 0, acc: 0, n: 0, last: { x: p.x, y: p.y }, points: [{ x: p.x, y: p.y }] };
}

function step(pen: Pen, target: Pt): void {
  const ax = (target.x - pen.x) * PEN.K - pen.vx * PEN.C;
  const ay = (target.y - pen.y) * PEN.K - pen.vy * PEN.C;
  pen.vx += ax * PEN.STEP;
  pen.vy += ay * PEN.STEP;
  pen.x += pen.vx * PEN.STEP;
  pen.y += pen.vy * PEN.STEP;
  pen.n += 1;
  if (pen.n % PEN.SAMPLE === 0 && Math.hypot(pen.x - pen.last.x, pen.y - pen.last.y) >= PEN.MIN_STEP) {
    pen.last = { x: pen.x, y: pen.y };
    pen.points.push(pen.last);
  }
}

/** the finger moved to `target`, `dt` seconds after the previous event */
export function penMove(pen: Pen, target: Pt, dt: number): void {
  pen.acc += Math.min(Math.max(dt, 0), PEN.MAX_DT);
  while (pen.acc >= PEN.STEP) {
    pen.acc -= PEN.STEP;
    step(pen, target);
  }
}

/** finger up: the pen catches up with the finger (≤ 1 s of steps), and the stroke ends exactly where the finger left */
export function penEnd(pen: Pen, target: Pt): void {
  for (let t = 0; t < PEN.SETTLE_MAX; t += PEN.STEP) {
    if (Math.hypot(target.x - pen.x, target.y - pen.y) < PEN.SETTLE_EPS && Math.hypot(pen.vx, pen.vy) < 5) break;
    step(pen, target);
  }
  const end = pen.points[pen.points.length - 1]!;
  if (Math.hypot(target.x - end.x, target.y - end.y) > 0.05) pen.points.push({ x: target.x, y: target.y });
}

const f = (n: number) => n.toFixed(1);

/** the points of one stroke → the stored format; a single touch is a dot (a zero-length line, drawn by the round cap) */
export function strokePath(points: readonly Pt[]): string {
  if (!points.length) return "";
  const [a, ...rest] = points as [Pt, ...Pt[]];
  if (!rest.length) return `M${f(a.x)} ${f(a.y)} L${f(a.x)} ${f(a.y)} `;
  return `M${f(a.x)} ${f(a.y)} ` + rest.map((p) => `L${f(p.x)} ${f(p.y)} `).join("");
}

export { undoStroke };

/**
 * One finger's strokes on a path string: `down` / `move` / `up` with the finger's point and the event time (ms). The path is
 * the existing one plus the current stroke; the field and the full-screen canvas both use it.
 */
export function strokeController(getD: () => string, setD: (d: string) => void) {
  let pen: Pen | null = null;
  let base = "";
  let target: Pt = { x: 0, y: 0 };
  let t0 = 0;
  const show = () => setD(base + strokePath(pen!.points));
  return {
    down(p: Pt, ts: number) {
      base = getD();
      pen = penStart(p);
      target = p;
      t0 = ts;
      show();
    },
    move(p: Pt, ts: number) {
      if (!pen) return;
      target = p;
      penMove(pen, p, (ts - t0) / 1000);
      t0 = ts;
      show();
    },
    up() {
      if (!pen) return;
      penEnd(pen, target);
      show();
      pen = null;
    },
  };
}
