/**
 * The gestures of a folded line of the estimate (DS §12.12 №5). Pure; unit-tested in test/rowGesture.test.ts (rule 27: the phone is
 * not the browser). The line is dragged ONLY by its «≡» (#5381): a finger on the body scrolls the page, however long it rested.
 * - a finger: held `motion.longPressMs` and let go where it was — the row's menu. On release, not while held: a finger that rested
 *   and then slowly moved is scrolling, and no menu may jump up under it;
 * - a mouse / pen (the web): a long press opens the menu (Pressable onLongPress).
 */
import { gesture, motion } from "@octo/design-tokens";

/** the finger was held and let go in place (not canceled by the page's scroll or a swipe): the menu */
export function holdStill(o: { canceled: boolean; ms: number; dx: number; dy: number }): boolean {
  return !o.canceled && o.ms >= motion.longPressMs && Math.hypot(o.dx, o.dy) < gesture.slop;
}

/**
 * A drag that ended just now (#2350): the mouse's release over the row it carried is a «click» on the web — the folded row must
 * not open from it (a drop is not a tap). SortableList marks the end of a carried row; the row's tap within `slow` ms is ignored.
 */
export function createDragEnd(now: () => number = Date.now) {
  let last = -Infinity;
  return {
    ended: () => {
      last = now();
    },
    justDragged: (slow: number) => now() - last < slow,
  };
}
export const dragEnd = createDragEnd();
