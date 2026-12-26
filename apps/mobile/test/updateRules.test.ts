/**
 * #1912 «Обновить»: the rules (when to look, what the strip says) and the order of the press — the queue reaches the disk BEFORE the reload,
 * and a cold start after the reload reads it back. Native behaviour itself (reloadAsync) is not proven here: see the PR line «Натив».
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => {} } }));
import { createWriter, flushAllWriters, liveWriters } from "../src/data/persist";
import { dirtySheetCount, noteQuestionCancelled, noteQuestionShown, registerDirtySheet, settleDirtySheets } from "../src/ui/dirtySheets";
import {
  applyUpdate,
  CALM_MOVES,
  calmWatch,
  CHECK_EVERY_MS,
  MIN_GAP_MS,
  needsNewBuild,
  parseCompat,
  parseWebVersion,
  rowState,
  runningWebVersion,
  shouldCheck,
  TIMER_SLACK_MS,
  quiet,
  QUIET_MS,
  stripView,
  updateView,
  WEB_CHECK_EVERY_MS,
  WEB_MIN_GAP_MS,
  webVersionChanged,
} from "../src/features/updateRules";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("unit:update — when to look", () => {
  it("the first look is always allowed; a manual one ignores the pause", () => {
    expect(shouldCheck({ reason: "foreground", now: 1, lastAt: null })).toBe(true);
    expect(shouldCheck({ reason: "manual", now: 2, lastAt: 1 })).toBe(true);
  });
  it("coming back waits MIN_GAP_MS, the timer waits CHECK_EVERY_MS", () => {
    expect(shouldCheck({ reason: "foreground", now: MIN_GAP_MS - 1, lastAt: 0 })).toBe(false);
    expect(shouldCheck({ reason: "foreground", now: MIN_GAP_MS, lastAt: 0 })).toBe(true);
    expect(shouldCheck({ reason: "timer", now: CHECK_EVERY_MS - TIMER_SLACK_MS - 1, lastAt: 0 })).toBe(false);
    expect(shouldCheck({ reason: "timer", now: CHECK_EVERY_MS - TIMER_SLACK_MS, lastAt: 0 })).toBe(true);
  });
});

describe("unit:update — the web (#3227)", () => {
  it("the web looks every few minutes, and at once on coming back — not more often than a minute", () => {
    expect(WEB_CHECK_EVERY_MS).toBeLessThanOrEqual(5 * 60 * 1000);
    expect(shouldCheck({ reason: "timer", now: WEB_CHECK_EVERY_MS - TIMER_SLACK_MS - 1, lastAt: 0, web: true })).toBe(false);
    expect(shouldCheck({ reason: "timer", now: WEB_CHECK_EVERY_MS, lastAt: 0, web: true })).toBe(true);
  });
  it("every tick looks: lastAt is set after the network answered, the next tick still passes (review: 5 minutes became 10)", () => {
    const answeredAfter = 2000; // the look at mount ended 2 s later
    expect(shouldCheck({ reason: "timer", now: WEB_CHECK_EVERY_MS, lastAt: answeredAfter, web: true })).toBe(true);
    expect(shouldCheck({ reason: "timer", now: CHECK_EVERY_MS, lastAt: answeredAfter })).toBe(true);
    expect(shouldCheck({ reason: "foreground", now: WEB_MIN_GAP_MS - 1, lastAt: 0, web: true })).toBe(false);
    expect(shouldCheck({ reason: "foreground", now: WEB_MIN_GAP_MS, lastAt: 0, web: true })).toBe(true);
    // the phone keeps its own pause
    expect(shouldCheck({ reason: "foreground", now: WEB_MIN_GAP_MS, lastAt: 0 })).toBe(false);
  });
  it("version.json: bad shapes are not known (null); builtAt is optional", () => {
    expect(parseWebVersion(null)).toBeNull();
    expect(parseWebVersion("x")).toBeNull();
    expect(parseWebVersion({ build: "12" })).toBeNull();
    expect(parseWebVersion({ build: -1 })).toBeNull();
    expect(parseWebVersion({ build: 1.5 })).toBeNull();
    expect(parseWebVersion({ build: 12 })).toEqual({ build: 12, builtAt: "" });
    expect(parseWebVersion({ build: 12, builtAt: " 2026-12-01T10:00:00.000Z " })).toEqual({ build: 12, builtAt: "2026-12-01T10:00:00.000Z" });
  });
  it("the tab knows its version from the build; a local build (0) does not", () => {
    expect(runningWebVersion(3227, "2026-12-01T10:00:00.000Z")).toEqual({ build: 3227, builtAt: "2026-12-01T10:00:00.000Z" });
    expect(runningWebVersion(0, "")).toBeNull();
  });
  it("another build on the site → changed, whether its number is bigger or smaller (PR numbers do not grow in merge order)", () => {
    const run = { build: 3227, builtAt: "2026-12-01T10:00:00.000Z" };
    expect(webVersionChanged(run, { build: 3230, builtAt: "2026-12-01T11:00:00.000Z" })).toBe(true);
    expect(webVersionChanged(run, { build: 3201, builtAt: "2026-12-01T11:00:00.000Z" })).toBe(true);
    // the same PR published again (a re-run of the release): the moment tells
    expect(webVersionChanged(run, { build: 3227, builtAt: "2026-12-01T12:00:00.000Z" })).toBe(true);
  });
  it("the same build, or anything unknown — silence", () => {
    const run = { build: 3227, builtAt: "2026-12-01T10:00:00.000Z" };
    expect(webVersionChanged(run, { ...run })).toBe(false);
    expect(webVersionChanged(run, { build: 3227, builtAt: "" })).toBe(false);
    expect(webVersionChanged(run, null)).toBe(false);
    expect(webVersionChanged(null, run)).toBe(false);
  });
});

describe("unit:update — what the strip and the row say", () => {
  it("the web and a build without updates: nothing", () => {
    expect(updateView({ supported: false, downloaded: true, needsBuild: true })).toBe("none");
  });
  it("downloaded → ready; a too-old build is the stronger word; nothing downloaded → none", () => {
    expect(updateView({ supported: true, downloaded: true, needsBuild: false })).toBe("ready");
    expect(updateView({ supported: true, downloaded: true, needsBuild: true })).toBe("needsBuild");
    expect(updateView({ supported: true, downloaded: false, needsBuild: null })).toBe("none");
  });
  it("compat file: bad shapes are not known (null); per platform; no key of the platform — silence", () => {
    expect(parseCompat(null)).toBeNull();
    expect(parseCompat({ runtime: "x" })).toBeNull();
    expect(parseCompat({ runtime: {} })).toBeNull();
    const c = parseCompat({ runtime: { ios: " exposdk:58.0.0 ", android: "fp:abc" }, build: 7 });
    expect(c).toEqual({ runtime: { ios: "exposdk:58.0.0", android: "fp:abc" }, build: 7 });
    expect(needsNewBuild("exposdk:58.0.0", c, "ios")).toBe(false);
    expect(needsNewBuild("exposdk:58.0.0", c, "android")).toBe(true);
    expect(needsNewBuild("exposdk:58.0.0", parseCompat({ runtime: { ios: "exposdk:58.0.0" } }), "android")).toBeNull();
    expect(needsNewBuild("exposdk:58.0.0", null, "ios")).toBeNull(); // no file, no network: silence
    expect(needsNewBuild(undefined, c, "ios")).toBeNull();
    expect(needsNewBuild("x", c, "web")).toBeNull();
  });
  it("the row: ready and needsBuild win; then checking; then latest only after a good look", () => {
    expect(rowState({ checking: true, view: "ready", checkedOnce: true })).toBe("ready");
    expect(rowState({ checking: true, view: "needsBuild", checkedOnce: false })).toBe("needsBuild");
    expect(rowState({ checking: true, view: "none", checkedOnce: false })).toBe("checking");
    expect(rowState({ checking: false, view: "none", checkedOnce: true })).toBe("latest");
    expect(rowState({ checking: false, view: "none", checkedOnce: false })).toBe("unknown");
  });
});

describe("unit:update — the sheets with unsaved work", () => {
  it("none open: settled at once", async () => {
    expect(await settleDirtySheets()).toBe(true);
  });
  it("asks the last opened first; goes on when it is closed; true when none is left", async () => {
    const asked: string[] = [];
    const offs: (() => void)[] = [];
    const mk = (n: string) => ({ ask: () => { asked.push(n); setTimeout(() => offs[n === "a" ? 0 : 1](), 10); } });
    offs.push(registerDirtySheet(mk("a")), registerDirtySheet(mk("b")));
    expect(dirtySheetCount()).toBe(2);
    const p = settleDirtySheets();
    await vi.advanceTimersByTimeAsync(50);
    expect(await p).toBe(true);
    expect(asked).toEqual(["b", "a"]);
    expect(dirtySheetCount()).toBe(0);
  });
  it("«Отмена» in the question stops the update (false), the sheet stays", async () => {
    const off = registerDirtySheet({ ask: () => setTimeout(noteQuestionCancelled, 5) });
    const p = settleDirtySheets();
    await vi.advanceTimersByTimeAsync(10);
    expect(await p).toBe(false);
    expect(dirtySheetCount()).toBe(1);
    off();
  });
  it("a question nobody answers is not waited for forever", async () => {
    const off = registerDirtySheet({ ask: () => {} });
    const p = settleDirtySheets(1000);
    await vi.advanceTimersByTimeAsync(1001);
    expect(await p).toBe(false);
    off();
  });
});

describe("unit:update — the press: the queue is on the disk BEFORE the reload, and a cold start keeps it", () => {
  it("order: unsaved sheets → flush → settle → reload; a cancelled question never reloads", async () => {
    const log: string[] = [];
    const base = { flush: () => void log.push("flush"), settle: async () => void log.push("settle"), reload: async () => void log.push("reload") };
    expect(await applyUpdate({ ...base, settleUnsaved: async () => (log.push("sheets"), true) })).toBe("reloaded");
    expect(log).toEqual(["sheets", "flush", "settle", "reload"]);
    log.length = 0;
    expect(await applyUpdate({ ...base, settleUnsaved: async () => (log.push("sheets"), false) })).toBe("cancelled");
    expect(log).toEqual(["sheets"]);
  });
  it("a write waiting in the debounce is on the disk when reload starts; the cold start reads the queue back", async () => {
    const disk = new Map<string, string>();
    const w = createWriter(async (k, v) => void disk.set(k, v), 250);
    (liveWriters() as Set<typeof w>).add(w); // what usePersistentState does for every mounted state
    const queue = JSON.stringify([{ id: "op1", kind: "customer.add" }, { id: "op2", kind: "estimate.send" }]);
    w.schedule("octo.queue.v1", queue); // the person's change, the debounce has not fired yet
    expect(disk.get("octo.queue.v1")).toBeUndefined();
    let diskAtReload: string | undefined;
    const r = await applyUpdate({
      settleUnsaved: async () => true,
      flush: () => flushAllWriters(),
      settle: async () => { await vi.advanceTimersByTimeAsync(0); },
      reload: async () => { diskAtReload = disk.get("octo.queue.v1"); },
    });
    expect(r).toBe("reloaded");
    expect(diskAtReload).toBe(queue); // before the reload — not after
    // the cold start after the reload: a fresh process reads the key from the disk
    expect(JSON.parse(disk.get("octo.queue.v1")!)).toHaveLength(2);
    (liveWriters() as Set<typeof w>).delete(w);
  });
});

describe("unit:update — the Gutters canvas holds the update until its drawing is on the phone", () => {
  it("what counts as unsaved: a finger down, a write on its way, a failed write", async () => {
    const { canvasUnsaved, unsentAfter } = await import("../src/modules/gutters/draw/unsent");
    expect(canvasUnsaved({ touching: false, unsent: false })).toBe(false);
    expect(canvasUnsaved({ touching: true, unsent: false })).toBe(true);
    expect(canvasUnsaved({ touching: false, unsent: true })).toBe(true);
    expect(unsentAfter("saved")).toBe(false);
    expect(unsentAfter("nothing")).toBe(false);
    expect(unsentAfter("failed")).toBe(true);
  });
  it("«Обновить» asks the canvas to write now and waits; it never reloads while the write fails", async () => {
    const { canvasUnsaved, unsentAfter } = await import("../src/modules/gutters/draw/unsent");
    let unsent = true;
    let off: () => void = () => {};
    let results: ("failed" | "saved")[] = ["failed", "saved"];
    const flush = () => { // what DrawScreen.flush does: the write ends, the sheet leaves the registry when nothing is unsent
      setTimeout(() => {
        unsent = unsentAfter(results.shift()!);
        if (!canvasUnsaved({ touching: false, unsent })) off();
      }, 5);
    };
    off = registerDirtySheet({ ask: flush });
    const reload = vi.fn(async () => {});
    const p = applyUpdate({ settleUnsaved: () => settleDirtySheets(60_000), flush: () => {}, settle: async () => {}, reload });
    await vi.advanceTimersByTimeAsync(20);
    expect(reload).not.toHaveBeenCalled(); // the first write failed: the canvas is still registered — the update waits
    expect(dirtySheetCount()).toBe(1);
    flush(); // the canvas tries again later (its own retry)
    await vi.advanceTimersByTimeAsync(20);
    expect(await p).toBe("reloaded");
    expect(reload).toHaveBeenCalledTimes(1);
    expect(dirtySheetCount()).toBe(0);
  });
  it("a write that never lands: the update gives up (no reload), the drawing stays", async () => {
    const off = registerDirtySheet({ ask: () => {} });
    const reload = vi.fn(async () => {});
    const p = applyUpdate({ settleUnsaved: () => settleDirtySheets(1000), flush: () => {}, settle: async () => {}, reload });
    await vi.advanceTimersByTimeAsync(1001);
    expect(await p).toBe("cancelled");
    expect(reload).not.toHaveBeenCalled();
    off();
  });
});

describe("the app's top strip (§15.3а, #5358)", () => {
  const ready = { view: "ready" as const, hidden: false, hide: false, wait: false, calm: true, was: "none" as const, path: "/today" };
  it("shows over a screen, not over a client's page", () => {
    expect(stripView(ready)).toBe("ready");
    expect(stripView({ ...ready, path: "/p/abc" })).toBe("none");
    expect(stripView({ ...ready, path: "/f/abc" })).toBe("none");
    expect(stripView({ ...ready, path: "/property/1" })).toBe("ready");
    expect(stripView({ ...ready, path: "/payments/new" })).toBe("ready");
  });
  it("a signature and the drawing hide it", () => {
    expect(stripView({ ...ready, hide: true, was: "ready" })).toBe("none");
    expect(stripView({ ...ready, view: "needsBuild", hide: true })).toBe("none");
  });
  it("does not appear under a sheet or a finger; one already there stays", () => {
    expect(stripView({ ...ready, wait: true })).toBe("none");
    expect(stripView({ ...ready, wait: true, was: "ready" })).toBe("ready");
    expect(stripView({ ...ready, calm: false })).toBe("none");
    expect(stripView({ ...ready, calm: false, was: "ready" })).toBe("ready");
  });
  it("«✕» hides the ready strip, never «a new build is needed»", () => {
    expect(stripView({ ...ready, hidden: true })).toBe("none");
    expect(stripView({ ...ready, view: "needsBuild", hidden: true })).toBe("needsBuild");
  });
  it("still: no finger down and nothing just touched", () => {
    expect(quiet({ down: true, lastAt: 0, now: 10_000 })).toBe(false);
    expect(quiet({ down: false, lastAt: 10_000, now: 10_000 + QUIET_MS - 1 })).toBe(false);
    expect(quiet({ down: false, lastAt: 10_000, now: 10_000 + QUIET_MS })).toBe(true);
  });
});

describe("what «Обновить» asks and when it reloads (#5358)", () => {
  const offs: (() => void)[] = [];
  afterEach(() => offs.splice(0).forEach((f) => f()));
  it("a form answered «Не сохранять» stays on screen and the update goes on; the next one is asked only after", async () => {
    const asked: string[] = [];
    const discard: (() => void)[] = [];
    const form = (n: string) => ({ ask: (d: () => void) => (asked.push(n), discard.push(d)) });
    offs.push(registerDirtySheet(form("a")), registerDirtySheet(form("b")));
    const p = settleDirtySheets();
    expect(asked).toEqual(["b"]);
    offs.push(registerDirtySheet(form("c")));
    expect(asked).toEqual(["b"]);
    discard[0]!();
    discard[1]!();
    discard[2]!();
    expect(await p).toBe(true);
    expect(asked).toEqual(["b", "c", "a"]);
  });
  it("no network — no reload", async () => {
    const reload = vi.fn(async () => {});
    const r = await applyUpdate({ settleUnsaved: async () => true, flush: () => {}, settle: async () => {}, reachable: async () => false, reload });
    expect(r).toBe("offline");
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("#5358, review: the losses of input", () => {
  it("no network — no question at all: «Не сохранять» cannot throw the input away", async () => {
    const settleUnsaved = vi.fn(async () => true);
    const r = await applyUpdate({ settleUnsaved, flush: () => {}, settle: async () => {}, reload: async () => {}, reachable: async () => false });
    expect(r).toBe("offline");
    expect(settleUnsaved).not.toHaveBeenCalled();
  });
  it("a question window that never comes up gives the button back at once, not in ten minutes", async () => {
    vi.useFakeTimers();
    const off = registerDirtySheet({ ask: () => {}, shows: true });
    let got: boolean | undefined;
    void settleDirtySheets().then((x) => (got = x));
    await vi.advanceTimersByTimeAsync(2000);
    expect(got).toBe(false);
    off();
    vi.useRealTimers();
  });
  it("a question on the screen is waited for", async () => {
    vi.useFakeTimers();
    const off = registerDirtySheet({ ask: () => noteQuestionShown(), shows: true });
    let got: boolean | undefined;
    void settleDirtySheets().then((x) => (got = x));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(got).toBeUndefined();
    noteQuestionCancelled();
    off();
    vi.useRealTimers();
  });
  it("the stillness ends with the next touch or scroll and comes back after it", () => {
    let t = 10_000;
    let calm = false;
    const w = calmWatch((x) => (calm = x), () => t);
    w.look();
    expect(calm).toBe(true);
    w.mark(true);
    expect(calm).toBe(false);
    w.mark(false);
    t += QUIET_MS;
    w.look();
    expect(calm).toBe(true);
    w.move();
    expect(calm).toBe(false);
  });
});

describe("#5358, review: typing is activity", () => {
  it("while a field has the focus the screen is not still — however long ago the last key", () => {
    let t = 10_000;
    let calm = false;
    let focused = true;
    const w = calmWatch((x) => (calm = x), () => t, () => focused);
    t += QUIET_MS * 10;
    w.look();
    expect(calm).toBe(false);
    focused = false;
    w.look();
    expect(calm).toBe(true);
  });
  it("a key and an input count as a touch", () => {
    expect(CALM_MOVES).toEqual(expect.arrayContaining(["keydown", "keyup", "input", "scroll", "wheel"]));
  });
});

describe("#5358, review: a refused save keeps the guard", () => {
  it("the expense's screen steps aside only when it really leaves", () => {
    const code = readFileSync(join(__dirname, "../src/app/expense/[id].tsx"), "utf8");
    expect(code).toContain("leave={leave}");
    expect(code).toMatch(/leave\.current\?\.\(\);\s*back\(\);/);
  });
});
