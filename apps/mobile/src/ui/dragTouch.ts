/**
 * #5358: a finger may scroll the page from a row that can be dragged (`touchAction` pan — else the browser gave the row no scroll
 * at all), but once the hold has LIFTED the row, its movement is the drag's: without this the browser starts panning and takes the
 * finger away («pointercancel»). `touch-action` is read by the browser when the touch starts and cannot be changed under it, so the
 * only thing left is `preventDefault()` on `touchmove` — the way of SortableJS and of dnd-kit's TouchSensor:
 * - a non-passive `touchmove` listener stands on the window BEFORE any touch (iOS Safari does not let a listener added during a
 *   touch cancel the scroll otherwise — dnd-kit `TouchSensor.setup`; Chrome: window listeners are passive unless said);
 * - each touch also gets its own listener on the element it started on: the list folds under a lifted row and may take that element
 *   off the page — its events then never reach the window.
 * The web only; a phone's app has no browser to give the finger to.
 */
import { Platform } from "react-native";

let held = false;
/** «is this movement mine?», said by a gesture as its finger went down; `dx`, `dy` — from where the finger started */
let claim: ((dx: number, dy: number) => boolean) | null = null;
let from: [number, number] | null = null;

/** a long press has taken the finger that is down: its release is not a tap */
let spent = false;

/**
 * #5381: a hold has done its work (a menu opened) — the release must not reach the page as a tap. The browser makes a tap of it
 * after `touchend`: `mousedown`, `mouseup`, `click` at the finger's point, where the menu now stands, so the line under the finger
 * was «Удалить» or the menu shut at once. `preventDefault()` on `touchend` is the standard's way to have none of them (Touch Events,
 * MDN «Using touch events»). A handler of the `touchend` itself gives its event; a hold that acts with the finger still down
 * (`Press onLongPress`) says it without one. The web only.
 */
export function spendRelease(end?: { preventDefault: () => void }): void {
  if (Platform.OS !== "web") return;
  if (end) end.preventDefault();
  else spent = true;
}

/** `true` — a row is lifted: the finger's movement does not scroll the page; `false` — let go */
export function holdTouchScroll(on: boolean): void {
  held = on;
}

/**
 * For a gesture that takes ONE direction and leaves the other to the page (the object header: pulled down it opens, a finger up is
 * the page's scroll): its view says `touchAction: webTouch("pan-y")`, and on `onTouchesDown` it says which movement is its own.
 * Forgotten when the fingers are up.
 */
export function claimTouch(mine: (dx: number, dy: number) => boolean): void {
  claim = mine;
}

/**
 * The web's `touch-action` of a gesture's view, said IN the gesture's config (`touchAction: webTouch("pan-y")`): RNGH's default is
 * `none` — the browser then never scrolls from that view. Not the `GestureDetector` prop: RNGH (3.3) resets the handler's config on
 * every render of its owner and keeps only what the config itself says, so the prop was lost after the first one. Not a spread into
 * the config either: the worklets plugin does not take one. A phone's app: `undefined`, as before.
 */
export const webTouch = (touchAction: "pan-y" | "manipulation") => (Platform.OS === "web" ? touchAction : undefined);

if (Platform.OS === "web" && typeof window !== "undefined" && typeof window.addEventListener === "function") {
  const stop = (e: Event) => {
    if (!e.cancelable) return;
    const at = (e as TouchEvent).touches[0];
    if (held || (claim && from && at && claim(at.clientX - from[0], at.clientY - from[1]))) e.preventDefault();
  };
  window.addEventListener("touchmove", stop, { passive: false });
  window.addEventListener(
    "touchstart",
    (e) => {
      const on = e.target;
      if (!on) return;
      const first = (e as TouchEvent).touches;
      if (first.length === 1) {
        from = [first[0]!.clientX, first[0]!.clientY];
        spent = false;
      }
      const done = (end: Event) => {
        on.removeEventListener("touchmove", stop);
        on.removeEventListener("touchend", done);
        on.removeEventListener("touchcancel", done);
        // the element has left the page under the finger (Esc put it away, #5559): its `touchend` comes here only, the window does not hear it
        if (spent && end.type === "touchend" && end.cancelable) end.preventDefault();
        // every finger is up: nothing is held, whatever the drag said (a page that never scrolls again is worse than any drag)
        if (!(end as TouchEvent).touches.length) {
          held = false;
          claim = null;
          spent = false;
        }
      };
      on.addEventListener("touchmove", stop, { passive: false });
      on.addEventListener("touchend", done);
      on.addEventListener("touchcancel", done);
    },
    { capture: true, passive: true },
  );
  // on the window: a touch that began on any element still on the page (one that has left it — `done` above)
  window.addEventListener(
    "touchend",
    (e) => {
      if (spent && e.cancelable) e.preventDefault();
      if (!e.touches.length) spent = false;
    },
    { capture: true, passive: false },
  );
}
