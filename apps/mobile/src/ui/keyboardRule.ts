// Pure (no react-native): the rule is unit-tested in vitest (test/keyboardBox.test.ts).

/** The part of the window a phone browser's keyboard leaves, in the window's (layout) coordinates — `null` without a keyboard and
 *  off the web (#3847). The keyboard shrinks the VISUAL viewport only, and Safari may pan it down the layout one (`offsetTop`): a
 *  fixed layer (a sheet) standing on the window's bottom goes under the keys. The layer takes this box instead. */
export type KeyboardBox = { top: number; height: number };
export function keyboardBox(innerHeight: number, vv: { height: number; offsetTop: number; scale: number }): KeyboardBox | null {
  const covered = Math.round(innerHeight - vv.height - vv.offsetTop);
  // not while the page is pinch-zoomed (the viewport shrinks then too); a small difference is the browser's own bars
  if (vv.scale > 1.01 || covered + vv.offsetTop <= 120) return null;
  return { top: Math.max(0, Math.round(vv.offsetTop)), height: Math.round(vv.height) };
}

type Viewport = { height: number; offsetTop: number; scale: number };

/** How tall the keyboard of a phone's browser is, 0 without one — «is it up». Not what it covers at the window's bottom: Safari pans
 *  the visual viewport down to the field (`offsetTop`), then nothing there is «covered» while the keys are up, and the pinned bar and
 *  the tab bar came back over them (#5484). */
export function keyboardHeight(innerHeight: number, vv: Viewport): number {
  return keyboardBox(innerHeight, vv) ? Math.round(innerHeight - vv.height) : 0;
}

/** What the keyboard covers at the bottom of the window, in the window's (layout) coordinates — less than its height once Safari has
 *  panned the view down; for what is placed by those coordinates (the plan ruler's free band). */
export function keyboardCover(innerHeight: number, vv: Viewport): number {
  return keyboardBox(innerHeight, vv) ? Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) : 0;
}
