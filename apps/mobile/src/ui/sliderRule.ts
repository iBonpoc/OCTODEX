/** The slider (DS А6.4, #3557): where the finger is on the track → the value on its steps. Pure — the part is ui/slider.tsx. */
export interface Range { min: number; max: number; step: number }

export function onStep(v: number, { min, max, step }: Range): number {
  const n = min + Math.round((v - min) / step) * step;
  return Math.min(max, Math.max(min, Math.round(n * 1e6) / 1e6));
}
/** `x` px from the track's start, the track `w` px long; the knob's middle runs from its half to the end less its half */
export function valueAt(x: number, w: number, knob: number, r: Range): number {
  const run = w - knob;
  return run > 0 ? onStep(r.min + ((x - knob / 2) / run) * (r.max - r.min), r) : r.min;
}
/** the knob's left edge, px */
export const knobAt = (v: number, w: number, knob: number, { min, max }: Range): number => (max > min ? Math.max(0, ((v - min) / (max - min)) * (w - knob)) : 0);
/** the keys of the web: an arrow — a step, Page — ten, Home / End — the ends; null — not ours */
export function keyValue(key: string, v: number, r: Range): number | null {
  const by: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 };
  if (key === "Home") return r.min;
  if (key === "End") return r.max;
  return key in by ? onStep(v + by[key]! * r.step, r) : null;
}
