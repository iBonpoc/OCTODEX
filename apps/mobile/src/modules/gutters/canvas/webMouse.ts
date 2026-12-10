/**
 * The canvas's host on the web hears the mouse and the trackpad (#4058): the wheel (wheel.ts) and a drag by the middle button or by
 * Space + the left one. The host is the canvas's parent, and its listeners are in the CAPTURE phase: a drag of the canvas never reaches
 * the gestures inside (RNGH listens on its own views), so with Space held the left button moves the drawing and does not draw a gutter.
 * A phone and a tablet app have no DOM: nothing here runs there (a trackpad on an iPad — #4065).
 */
import { useEffect, useRef, type RefObject } from "react";
import { Platform } from "react-native";
import { dragsCanvas, typingTarget, wheelStep, type WheelStep } from "./wheel";

/** what the canvas does with the mouse (made by useCanvasGestures): the same live transform as the fingers */
export interface CanvasMouse {
  /** a wheel step at the cursor (canvas px); the gesture closes by itself after a quiet moment */
  wheel: (step: WheelStep, x: number, y: number) => void;
  /** the drawing dragged by the mouse, screen px */
  drag: (dx: number, dy: number) => void;
  /** the drag is over: the view is committed */
  dragEnd: () => void;
}

type Listener = (e: Event) => void;

export function useWebCanvasMouse(host: RefObject<unknown>, mouse: CanvasMouse, size: { w: number; h: number }) {
  const page = useRef(size);
  page.current = size;
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const el = host.current as HTMLElement | null;
    if (!el || typeof el.addEventListener !== "function") return;
    const win = globalThis as unknown as Window;
    let over = false;
    let space = false;
    let drag: { id: number; x: number; y: number } | null = null;
    const cursor = () => {
      el.style.cursor = drag ? "grabbing" : space ? "grab" : "";
    };
    const onWheel = (e: WheelEvent) => {
      const step = wheelStep(e, page.current);
      if (!step) return;
      e.preventDefault(); // neither the page scrolls nor the browser zooms (Ctrl + the wheel, a trackpad pinch)
      const r = el.getBoundingClientRect();
      mouse.wheel(step, e.clientX - r.left, e.clientY - r.top);
    };
    const onDown = (e: PointerEvent) => {
      if (drag || !dragsCanvas(e, space)) return;
      e.preventDefault(); // the middle button's autoscroll
      e.stopPropagation(); // the gestures inside never see it: no gutter is drawn, nothing is picked
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // a pointer already gone: the move and the release still come to the window
      }
      cursor();
    };
    const onMove = (e: PointerEvent) => {
      over = true; // the mouse was over the canvas already when it came (no «enter»)
      if (!drag || e.pointerId !== drag.id) return;
      e.stopImmediatePropagation();
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      drag.x = e.clientX;
      drag.y = e.clientY;
      if (dx !== 0 || dy !== 0) mouse.drag(dx, dy);
    };
    const onUp = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      e.stopImmediatePropagation();
      drag = null;
      mouse.dragEnd();
      cursor();
    };
    const onKey = (down: boolean) => (e: KeyboardEvent) => {
      if (e.code !== "Space" || typingTarget(e.target as HTMLElement | null)) return;
      if (down && !over && !drag) return; // Space elsewhere is the page's own
      e.preventDefault(); // no page scroll, no press of the focused button
      if (space === down) return;
      space = down;
      cursor();
    };
    const onEnter = () => {
      over = true;
    };
    const onLeave = () => {
      over = false;
    };
    const onBlur = () => {
      space = false;
      cursor();
    };
    // the keys in the CAPTURE phase of the window: a focused button's own key handling stops Space before it bubbles up (e2e 4058)
    const keyDown = onKey(true);
    const keyUp = onKey(false);
    el.addEventListener("wheel", onWheel as Listener, { passive: false });
    el.addEventListener("pointerdown", onDown as Listener, true);
    el.addEventListener("pointermove", onMove as Listener, true);
    el.addEventListener("pointerup", onUp as Listener, true);
    el.addEventListener("pointercancel", onUp as Listener, true);
    el.addEventListener("pointerenter", onEnter);
    el.addEventListener("pointerleave", onLeave);
    win.addEventListener("keydown", keyDown as Listener, true);
    win.addEventListener("keyup", keyUp as Listener, true);
    win.addEventListener("blur", onBlur);
    return () => {
      el.removeEventListener("wheel", onWheel as Listener);
      el.removeEventListener("pointerdown", onDown as Listener, true);
      el.removeEventListener("pointermove", onMove as Listener, true);
      el.removeEventListener("pointerup", onUp as Listener, true);
      el.removeEventListener("pointercancel", onUp as Listener, true);
      el.removeEventListener("pointerenter", onEnter);
      el.removeEventListener("pointerleave", onLeave);
      win.removeEventListener("keydown", keyDown as Listener, true);
      win.removeEventListener("keyup", keyUp as Listener, true);
      win.removeEventListener("blur", onBlur);
      el.style.cursor = "";
    };
  }, [host, mouse]);
}
