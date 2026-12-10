/**
 * The canvas with a mouse and a trackpad on the web (#4058; lead 10.12.2026, variant «б» — as Figma, Freeform, Excalidraw):
 * - the wheel and two fingers on a trackpad MOVE the drawing (the scroll goes the way the page would go);
 * - Ctrl / ⌘ + the wheel ZOOMS about the cursor; a pinch on a trackpad comes from the browser as the wheel with `ctrlKey` — the same zoom;
 * - the middle button, or Space with the left button, drags the drawing (webMouse.ts).
 * Pure math, no DOM: the steps go into the same live transform as the fingers (gestureState: pinchFrame / panFrame), so the soft stop
 * at a limit of the scale, the tick there and the commit are the fingers' own.
 */

/** one wheel event as the DOM gives it (WheelEvent) */
export interface WheelIn { deltaX: number; deltaY: number; deltaMode: number; ctrlKey: boolean; metaKey: boolean }
/** a step: a scale about the cursor, or a shift of the drawing in screen px */
export type WheelStep = { kind: "zoom"; s: number } | { kind: "pan"; dx: number; dy: number };

/** WheelEvent.deltaMode: 0 — px, 1 — lines (Firefox with a mouse), 2 — pages */
export const DOM_DELTA_LINE = 1;
export const DOM_DELTA_PAGE = 2;
/** a line of the wheel in px (what Chrome gives for one line) */
export const WHEEL_LINE_PX = 16;
/** how fast Ctrl + the wheel zooms: a scale of e^(−dy·rate); a notch of a mouse (100 px) ×1.65, a trackpad pinch frame (1–10 px) 0.5–5 % */
export const WHEEL_ZOOM_RATE = 0.005;
/** one event never zooms by more than this many px of the wheel: a fast wheel or a «page» of it would jump */
export const WHEEL_ZOOM_MAX_PX = 100;
/** the wheel has been still this long — the gesture is over and the view is committed (the painter redraws crisp), ms */
export const WHEEL_IDLE_MS = 150;

/** the delta in px whatever the unit; `page` — the canvas's size along that axis */
export function wheelPx(d: number, mode: number, page: number): number {
  if (mode === DOM_DELTA_LINE) return d * WHEEL_LINE_PX;
  if (mode === DOM_DELTA_PAGE) return d * page;
  return d;
}

/** what one wheel event does to the canvas; null — nothing (a broken or an empty event: one NaN would leave the view NaN, #1290 п.4) */
export function wheelStep(e: WheelIn, page: { w: number; h: number }): WheelStep | null {
  const dx = wheelPx(e.deltaX, e.deltaMode, page.w);
  const dy = wheelPx(e.deltaY, e.deltaMode, page.h);
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  if (e.ctrlKey || e.metaKey) {
    if (dy === 0) return null;
    const c = Math.max(-WHEEL_ZOOM_MAX_PX, Math.min(WHEEL_ZOOM_MAX_PX, dy));
    return { kind: "zoom", s: Math.exp(-c * WHEEL_ZOOM_RATE) };
  }
  if (dx === 0 && dy === 0) return null;
  // the wheel scrolls the «page» down: the drawing goes up (as a scroll would take it)
  return { kind: "pan", dx: -dx, dy: -dy };
}

/** the target of a key is a place to type: Space there is a space, never «drag the canvas» */
export function typingTarget(t: { tagName?: string; isContentEditable?: boolean } | null | undefined): boolean {
  if (!t) return false;
  const tag = (t.tagName ?? "").toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || !!t.isContentEditable;
}

/** a pointer down that drags the canvas, not draws: the middle button, or the left one with Space held */
export function dragsCanvas(e: { button: number; pointerType?: string }, spaceHeld: boolean): boolean {
  if (e.pointerType && e.pointerType !== "mouse" && e.pointerType !== "pen") return false; // a finger draws; two of them move the canvas
  return e.button === 1 || (e.button === 0 && spaceHeld);
}
