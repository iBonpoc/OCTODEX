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
import { tabRouteKey } from "./tabBarRule";

/** a route of the root Stack: its name («module/[key]/[screen]») and the params that fill it */
export type StackRoute = { name: string; params?: object };

const segments = (path: string) => path.split(/[?#]/)[0]!.split("/").filter(Boolean);
const isParam = (s: string) => s.startsWith("[");

/** `route` on top of the root Stack is the place `href` asks for (the query is the screen's own matter, not the Stack's) */
export function landsOn(route: StackRoute | undefined, href: string): boolean {
  if (!route) return false;
  if (route.name === "(tabs)") return isTabScreen(routeKey(href));
  const params = (route.params ?? {}) as Record<string, unknown>;
  const at = tabRouteKey(route.name).split("/").map((s) => (isParam(s) ? String(params[s.slice(1, -1)]) : s));
  return at.join("/") === segments(href).join("/");
}

/**
 * Does going to `href` move the root Stack (a push, a pop, a replace)? No — when its top is that place already, or when dismissTo
 * finds the same route on top with other params: expo-router then changes the params in place.
 * `top` unknown — yes (the safe answer).
 */
export function movesStack(top: StackRoute | undefined, href: string, how: "dismissTo" | "navigate"): boolean {
  if (landsOn(top, href)) return false;
  if (how === "navigate" || !top || top.name === "(tabs)") return true;
  const name = tabRouteKey(top.name).split("/");
  const to = segments(href);
  return !(name.length === to.length && name.every((s, i) => isParam(s) || s === to[i]));
}

/** the Stack's `transitionEnd` of the screen `key`: the top route when it is that very screen that has appeared, else none */
export function appearedTop<R extends StackRoute & { key: string }>(e: { data?: { closing?: boolean } }, key: string, state: { index: number; routes: readonly R[] } | undefined): R | undefined {
  const top = state?.routes[state.index];
  return !e.data?.closing && top?.key === key ? top : undefined;
}

export interface Jump {
  href: string;
  /** how it will go from the stack as it is now */
  how: () => "dismissTo" | "navigate";
  /** navigates; reads the stack when it is called, not when the tab was pressed */
  run: () => void;
}

export interface TabJumpDeps {
  /** the root Stack's top route now */
  top: () => StackRoute | undefined;
  /** calls back once the flag set just now has reached the native screens */
  afterApplied: (cb: () => void) => void;
  /** a timer; returns its cancel */
  later: (cb: () => void, ms: number) => () => void;
  /** no step may hold the flag or the press longer than this, ms */
  guardMs: number;
}

export function createTabJump(deps: TabJumpDeps) {
  /** idle — the flag is off; applying — it is on, not yet native, `waiting` waits; settling — `sent` navigated, the change runs */
  let phase: "idle" | "applying" | "settling" = "idle";
  let waiting: Jump | null = null;
  let sent: Jump | null = null;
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
    sent = null;
    waiting = null;
    set("idle");
  };
  const go = (j: Jump) => {
    waiting = null;
    sent = j;
    set("settling");
    // armed first: a change that never comes or a throw must not leave the flag on
    guard(ended);
    j.run();
  };
  /** the change is over: a press that came before the stack knew of it goes now */
  const ended = () => {
    const next = waiting;
    off();
    if (next) jump(next);
  };
  const applied = (of: number) => {
    if (phase === "applying" && of === turn) go(waiting!);
  };
  const moves = (j: Jump) => movesStack(deps.top(), j.href, j.how());
  /** navigated, but the stack we read is still the old one */
  const inFlight = () => phase === "settling" && !landsOn(deps.top(), sent!.href);

  function jump(j: Jump) {
    if (inFlight()) {
      waiting = j;
      return;
    }
    if (!moves(j)) {
      // nothing to wait for: the press still waiting is dropped with its flag (a change already running keeps the flag to its end)
      if (phase === "applying") off();
      return j.run();
    }
    // the flag is already native
    if (phase === "settling") return go(j);
    // fast presses: the last tab wins; the wait already under way serves it too
    waiting = j;
    if (phase === "applying") return;
    const mine = ++turn;
    set("applying");
    guard(() => applied(mine));
    deps.afterApplied(() => applied(mine));
  }

  return {
    /** the Stack's screens have no animation now */
    instant: () => phase !== "idle",
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    jump,
    /** a pressed tab has not opened yet: the lit tab is not where the person is going */
    busy: () => phase === "applying" || inFlight(),
    /** `top` has finished appearing on top of the Stack; the end of an earlier change is not the end of ours */
    settled(top: StackRoute) {
      if (phase === "settling" && landsOn(top, sent!.href)) ended();
    },
  };
}
