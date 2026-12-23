/**
 * #5132: every bottom tab changes at once (DS §14.1), also the ones that are screens of the root Stack — «Деньги» (/invoice)
 * and a module's tab (/module/…). The same screens opened from a tile or a card keep the system slide, so the Stack has no
 * animation only while a tab press is under way:
 *
 *   the flag on → the Stack's screens get `animation: "none"` → applied natively → navigate → the transition ended → the flag off.
 *
 * Why it waits before navigating: a closing screen animates by ITS OWN option (react-native-screens 4.31: iOS
 * `RNSScreenStack animationControllerForOperation` takes `fromVC` on a pop, Android `ScreenStack.onUpdate` — the previous top),
 * and a screen removed in the same native transaction never gets its new option.
 *
 * No React and no react-native here (test/tabJump.test.ts); the wiring is ./sectionJump.ts.
 */
import { isTabScreen, routeKey } from "./roles";

/**
 * Does going to `href` move the root Stack (a push, a pop, a replace)? No — only when the tabs are on top and the target is
 * one of them: that is the Tabs navigator's own change, already instant (tabTransition).
 * `routes` — the root Stack's route names, bottom first; unknown — yes (the safe answer).
 */
export function movesStack(routes: readonly string[], href: string): boolean {
  return routes[routes.length - 1] !== "(tabs)" || !isTabScreen(routeKey(href));
}

export interface TabJumpDeps {
  /** calls back once the flag set just now has reached the native screens */
  afterApplied: (cb: () => void) => void;
  /** a timer; returns its cancel */
  later: (cb: () => void, ms: number) => () => void;
  /** no step may hold the flag or the press longer than this, ms */
  guardMs: number;
}

export function createTabJump(deps: TabJumpDeps) {
  /** idle — the flag is off; applying — it is on, not yet native, `pending` waits; settling — navigated, the change runs */
  let phase: "idle" | "applying" | "settling" = "idle";
  let pending: (() => void) | null = null;
  let cancelGuard: (() => void) | null = null;
  /** an answer of an earlier wait is not the answer of this one */
  let turn = 0;
  const listeners = new Set<() => void>();

  const guard = (cb: () => void) => {
    cancelGuard?.();
    cancelGuard = deps.later(cb, deps.guardMs);
  };
  const set = (next: typeof phase) => {
    const was = phase !== "idle";
    phase = next;
    if (was !== (next !== "idle")) listeners.forEach((l) => l());
  };
  const off = () => {
    cancelGuard?.();
    cancelGuard = null;
    set("idle");
  };
  const go = (run: () => void) => {
    set("settling");
    // armed first: a change that never comes (the same screen) or a throw must not leave the flag on
    guard(off);
    run();
  };
  const applied = (of: number) => {
    if (phase !== "applying" || of !== turn) return;
    const run = pending!;
    pending = null;
    go(run);
  };

  return {
    /** the Stack's screens have no animation now */
    instant: () => phase !== "idle",
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    /** a tab was pressed; `run` navigates and reads the stack when it is called, not when the tab was pressed */
    jump(run: () => void, stackMoves: boolean) {
      if (phase === "applying") {
        // fast presses: the last tab wins; the wait already under way serves it too
        pending = run;
        return;
      }
      // the flag is already native: go now, whatever moves
      if (phase === "settling") return go(run);
      if (!stackMoves) return run();
      pending = run;
      const mine = ++turn;
      set("applying");
      guard(() => applied(mine));
      deps.afterApplied(() => applied(mine));
    },
    /** the screen now on top of the Stack has finished appearing */
    settled() {
      if (phase === "settling") off();
    },
  };
}
