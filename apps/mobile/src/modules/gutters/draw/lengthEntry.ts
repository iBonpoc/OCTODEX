/**
 * The length window's rule for the feet (#1316, founder 13.11; #2434). Pure. The rest of the window's arithmetic — `lenFields.ts`.
 */

/**
 * The feet typed in the length window (#2434, founder 23.11.2026): the FIRST time the window opens after a gutter is drawn, the
 * drawn inches and fraction are only a guess — new feet start a fresh length, the inches and the fraction go to 0. The window opened
 * again (a length label tapped: the length is a measured one) keeps them. Once the inches or the fraction were touched in this window,
 * the feet never wipe them.
 */
export const feetResetsRest = (o: { firstOpen: boolean; restTouched: boolean }): boolean => o.firstOpen && !o.restTouched;
