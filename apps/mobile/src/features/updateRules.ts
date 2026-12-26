/**
 * «Обновить» in the app (#1912, founder 16.11.2026: «чтобы мне в приложении приходила кнопка „Обновить“, я обновлял, и у меня
 * появлялась новая сборка»). The pure part: when the phone looks for an update, what the strip says, and the order of the one
 * press — ask about unsaved work, put the waiting writes on disk, only then reload. The phone never reloads by itself.
 */

/** how often the phone looks while the app stays open (N minutes of the task) */
export const CHECK_EVERY_MS = 30 * 60 * 1000;
/** coming back to the app looks at once, but not more often than this (a person flipping between apps) */
export const MIN_GAP_MS = 5 * 60 * 1000;

/**
 * The web looks more often (#3227: «в течение нескольких минут или сразу при возвращении»): one small file, no download — every 5 minutes
 * while the tab is seen, and at once when it comes back, but not more often than once a minute.
 */
export const WEB_CHECK_EVERY_MS = 5 * 60 * 1000;
export const WEB_MIN_GAP_MS = 60 * 1000;

/**
 * The timer's tick comes a moment early against `lastAt`: `lastAt` is set when the previous look ENDED (after the network), the interval counts
 * from when it started — without this slack every second tick was skipped (5 minutes became 10; review of #3227).
 */
export const TIMER_SLACK_MS = 30 * 1000;

/** `restored` — the browser brought the tab back from its back / forward cache (`pageshow` persisted): a page as old as when it was left */
export type CheckReason = "foreground" | "timer" | "manual" | "restored";

/** how long a strip closed with «×» stays away while the site serves nothing newer (#5358) */
export const HIDDEN_FOR_MS = 4 * 60 * 60 * 1000;

/** the web's «✕» (#5358): silent for `HIDDEN_FOR_MS`, whatever the site publishes meanwhile; «О приложении» still updates */
export function stripReturns(o: { hiddenAt: number; now: number }): boolean {
  return o.now - o.hiddenAt >= HIDDEN_FOR_MS;
}

/** the strip does not come under a finger (§15.3а): no touch is down and nothing was touched or scrolled for this long */
export const QUIET_MS = 800;

export function quiet(o: { down: boolean; lastAt: number; now: number }): boolean {
  return !o.down && o.now - o.lastAt >= QUIET_MS;
}

/** is it time to look? `manual` (the person pressed «Проверить обновление») always is */
export function shouldCheck(p: { reason: CheckReason; now: number; lastAt: number | null; web?: boolean }): boolean {
  if (p.reason === "manual" || p.reason === "restored") return true;
  if (p.lastAt === null) return true;
  const gap = p.now - p.lastAt;
  if (p.reason === "timer") return gap >= (p.web ? WEB_CHECK_EVERY_MS : CHECK_EVERY_MS) - TIMER_SLACK_MS;
  return gap >= (p.web ? WEB_MIN_GAP_MS : MIN_GAP_MS);
}

/** what the strip shows: nothing, «a new version is ready» (downloaded, one press), «this build is too old for the new code» */
export type UpdateView = "none" | "ready" | "needsBuild";

export function updateView(p: { supported: boolean; downloaded: boolean; needsBuild: boolean | null }): UpdateView {
  if (!p.supported) return "none";
  // a build too old for the published code is the stronger word: a button would never work (#1675)
  if (p.needsBuild === true) return "needsBuild";
  return p.downloaded ? "ready" : "none";
}

/** the file the release puts on the site next to the web app: the runtime of the newest publication per platform (iOS and Android fingerprints differ, #1675) */
export type Compat = { runtime: { ios?: string; android?: string }; build: number };

export function parseCompat(raw: unknown): Compat | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as { runtime?: unknown; build?: unknown };
  if (!o.runtime || typeof o.runtime !== "object") return null;
  const r = o.runtime as { ios?: unknown; android?: unknown };
  const pick = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  const runtime = { ios: pick(r.ios), android: pick(r.android) };
  if (!runtime.ios && !runtime.android) return null;
  const build = typeof o.build === "number" && Number.isFinite(o.build) ? o.build : 0;
  return { runtime, build };
}

/**
 * Does the running build need a newer one from TestFlight / the App Store? Unknown (no file, no network, no runtime) — null: the strip stays quiet.
 * The SDK cannot say it: a build whose runtime is not the published one is simply served nothing (reason «noUpdateAvailableOnServer»).
 */
export function needsNewBuild(runningRuntime: string | null | undefined, compat: Compat | null, platform: "ios" | "android" | string): boolean | null {
  const want = platform === "ios" || platform === "android" ? compat?.runtime[platform] : undefined;
  if (!want || !runningRuntime) return null; // no key for this platform: silence
  return runningRuntime.trim() !== want;
}

/** the row in Settings: what it says about the update */
export type UpdateRowState = "checking" | "latest" | "ready" | "needsBuild" | "unknown";

export function rowState(p: { checking: boolean; view: UpdateView; checkedOnce: boolean }): UpdateRowState {
  if (p.view === "needsBuild") return "needsBuild";
  if (p.view === "ready") return "ready";
  if (p.checking) return "checking";
  return p.checkedOnce ? "latest" : "unknown";
}

export type ApplyResult = "reloaded" | "cancelled" | "offline";

/** the order of the one press: «Обновить» → unsaved sheets ask first → writes go to disk → reload. A cancelled question stops it. */
export async function applyUpdate(p: {
  /** true — no sheet with unsaved work is open, or each one was saved/discarded; false — the person cancelled the question */
  settleUnsaved: () => Promise<boolean>;
  /** puts every waiting write (the offline queue among them) on the disk */
  flush: () => void | Promise<void>;
  /** lets the pending writes land (a macrotask), so `reload` never races them */
  settle: () => Promise<void>;
  reload: () => Promise<void>;
  /** the web (#5358): does the site answer now? A reload without it would leave the browser's own error page */
  reachable?: () => Promise<boolean>;
}): Promise<ApplyResult> {
  // no network — no question either: «Не сохранять» would throw the input away for a reload that cannot happen
  if (p.reachable && !(await p.reachable())) return "offline";
  if (!(await p.settleUnsaved())) return "cancelled";
  await p.flush();
  await p.settle();
  if (p.reachable && !(await p.reachable())) return "offline";
  await p.reload();
  return "reloaded";
}

/**
 * The web (#3227, founder 01.12.2026: «каждый раз после того, как у меня обновляется веб-приложение… обязательно должно приходить уведомление…
 * с кнопкой „Обновить“»). Every site build puts `/version.json` next to the app (scripts/setBuild.cjs writes it with version.ts); an open tab
 * reads it and, when the site now serves another build, shows the same strip. A reload gives whatever the site serves, so «another» — not
 * «a bigger number» (build numbers are PR numbers and do not grow in merge order).
 */
export type WebVersion = { build: number; builtAt: string };

export function parseWebVersion(raw: unknown): WebVersion | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as { build?: unknown; builtAt?: unknown };
  if (typeof o.build !== "number" || !Number.isInteger(o.build) || o.build < 0) return null;
  return { build: o.build, builtAt: typeof o.builtAt === "string" ? o.builtAt.trim() : "" };
}

/**
 * The version this tab runs: the build's own number and moment; a local build (BUILD 0) does not know it — then the first answer of the site
 * is taken as the running one (null here).
 */
export function runningWebVersion(build: number, builtAt: string): WebVersion | null {
  return build > 0 ? { build, builtAt: builtAt.trim() } : null;
}

/** does the site now serve another build than the tab runs? Unknown on either side — no (silence) */
export function webVersionChanged(running: WebVersion | null, served: WebVersion | null): boolean {
  if (!running || !served) return false;
  return running.build !== served.build || (running.builtAt !== "" && served.builtAt !== "" && running.builtAt !== served.builtAt);
}

/** pages a company's client reads and signs: nothing of the app's own state is shown to them */
const CLIENT_PAGES = /^\/(p|f)\//;

/**
 * What the app's top strip shows (§15.3а, #5358): nothing on a client's page, nor over a signature or the drawing (`hide`). Under an open
 * sheet (`wait`) a new strip does not appear; one that was there (`was`) stays — the sheet covers it, the screen does not jump.
 */
export function stripView(o: {
  view: ReturnType<typeof updateView>;
  hidden: boolean;
  hide: boolean;
  wait: boolean;
  /** no finger on the screen, no scroll just now — else a new strip waits (the page would move under the finger) */
  calm: boolean;
  was: ReturnType<typeof updateView>;
  path: string;
}): ReturnType<typeof updateView> {
  if (o.hide || CLIENT_PAGES.test(o.path) || (o.view === "ready" && o.hidden)) return "none";
  if (o.was === "none" && (o.wait || !o.calm)) return "none";
  return o.view;
}

/** what on the web's window counts as activity besides a touch: scrolling and typing */
export const CALM_MOVES = ["scroll", "wheel", "keydown", "keyup", "input"] as const;

/** The screen's stillness as it goes (#5358): every touch, key of a pointer or scroll ends it at once; `look` says it again after QUIET_MS */
export function calmWatch(set: (calm: boolean) => void, now: () => number = Date.now, typing: () => boolean = () => false) {
  let at = { down: false, lastAt: 0 };
  const touched = (down: boolean) => {
    at = { down, lastAt: now() };
    set(false);
  };
  return {
    mark: touched,
    move: () => touched(at.down),
    // a field with the focus is a person typing, or about to: the keyboard is up and the page must not move
    look: () => set(!typing() && quiet({ ...at, now: now() })),
  };
}
