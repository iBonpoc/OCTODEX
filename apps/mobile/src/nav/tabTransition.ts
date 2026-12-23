/**
 * The bottom tabs (and the side menu) change at once — no fade, no slide, on every device and with any motion setting
 * (founder's decision #3215, #3383; DS §14.1; #5132). A press on a tab whose screen lives in the root Stack
 * («Деньги», a module's tab) goes the same way through nav/tabJump.ts.
 */
export const tabTransition = { animation: "none" } as const;
