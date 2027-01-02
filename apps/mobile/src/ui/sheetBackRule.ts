/**
 * #5674: which «уход» a sheet with typed input holds, and how it lets the others through. No React, no react-native here
 * (test/sheetBackRule.test.ts); the hook that uses it is ./sheetBackHold.web.tsx.
 */

/** the browser's «назад» / «вперёд» comes to the router as a reset of the whole state; the app's own ways out are GO_BACK,
 *  REPLACE, POP_TO — those are a button's, not a «назад» */
export const isBrowserBack = (action: { type: string }): boolean => action.type === "RESET";

/** one open hold: `disarm` — stop holding now (the same tick), `rearm` — hold again once the action has gone by */
export interface BackHold {
  disarm: () => void;
  rearm: () => void;
  /** close the sheet — asks first */
  ask: () => void;
}

/** the actions already sent on: one that is held again (by the form under the sheet) is not sent a second time */
const sent = new WeakSet<object>();

/**
 * A held removal, as each hold hears it. Only the last opened answers: the browser's «назад» — its sheet asks; the app's own
 * way out — every hold steps aside and the action goes on once (`repeat`), then all hold again. Whoever else holds the screen
 * (the form under the sheet) then asks its own question.
 */
export function onHeld(holds: BackHold[], me: BackHold, action: { type: string }, repeat: () => void): void {
  if (holds[holds.length - 1] !== me) return;
  if (isBrowserBack(action)) return me.ask();
  if (sent.has(action)) return;
  sent.add(action);
  const all = [...holds];
  all.forEach((h) => h.disarm());
  repeat();
  all.forEach((h) => h.rearm());
}
