/**
 * The state and the actions of «Обновить» (#1912): one place for the whole app — the strip under every header and the row in Settings read it.
 * The phone looks for an update when the app comes back and every `CHECK_EVERY_MS`, downloads it in the background and only says so; it
 * reloads when the person presses «Обновить» (updateRules.ts). No network, an error — silence. The web (#3227) has no over-the-air update: it
 * reads `/version.json` of the site and, when the site serves another build than the open tab, shows the same strip; «Обновить» reloads the page.
 */
import { useSyncExternalStore } from "react";
import { Platform } from "react-native";
import * as Updates from "expo-updates";
import { WEB_APP_URL } from "@/config/backend";
import { BUILD, BUILT_AT } from "@/config/version";
import { flushAllWriters } from "@/data/persist";
import { settleDirtySheets } from "@/ui/dirtySheets";
import {
  applyUpdate,
  type ApplyResult,
  needsNewBuild,
  parseCompat,
  parseWebVersion,
  runningWebVersion,
  shouldCheck,
  stripReturns,
  webVersionChanged,
  type CheckReason,
  type Compat,
  type WebVersion,
} from "./updateRules";

export type UpdateState = {
  /** a look is under way (the row says «Проверяем…») */
  checking: boolean;
  /** at least one look has ended well in this launch */
  checkedOnce: boolean;
  lastAt: number | null;
  /** the update is on the phone and waits for the press */
  downloaded: boolean;
  /** the running build is older than the published code (null: not known) */
  needsBuild: boolean | null;
  /** the person hid the strip: it comes back at the next launch (the web also — on a newer build or in 4 hours, #5358) */
  hidden: boolean;
  /** «Обновить» was pressed, the reload is on its way */
  applying: boolean;
};

let state: UpdateState = { checking: false, checkedOnce: false, lastAt: null, downloaded: false, needsBuild: null, hidden: false, applying: false };
/** not an animation: the wait for the compatibility file, and the pause that lets pending writes settle before a reload, ms */
const COMPAT_TIMEOUT_MS = 8000;
const SETTLE_MS = 150;
/** the look right before a web reload: short, the person is waiting */
const REACH_TIMEOUT_MS = 3000;
/** the page is still here this long after `reload()` — it did not go: the button is given back */
const RELOAD_WAIT_MS = 10_000;
const subs = new Set<() => void>();
const set = (p: Partial<UpdateState>) => {
  state = { ...state, ...p };
  subs.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

export const useUpdateState = (): UpdateState => useSyncExternalStore(subscribe, () => state, () => state);

const isWeb = Platform.OS === "web";

/** the phone: over-the-air updates in a build with expo-updates on (not a local `expo start`); the web: always — it reads `/version.json` */
export const updatesSupported = (): boolean => isWeb || Updates.isEnabled;

/** the version the open tab runs (#3227): the build's own; a local build (BUILD 0) takes the site's first answer */
let webRunning: WebVersion | null = runningWebVersion(BUILD, BUILT_AT);

async function readWebVersion(timeoutMs = COMPAT_TIMEOUT_MS): Promise<WebVersion | null> {
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    const r = await fetch(`/version.json?t=${Date.now()}`, { cache: "no-store", signal: ctl.signal });
    clearTimeout(timer);
    return r.ok ? parseWebVersion(await r.json()) : null;
  } catch {
    return null; // no network, no file (a local `expo start`): silence
  }
}

/** the web: when the person pressed «✕» */
let webHiddenAt = 0;

/** the web look: the site serves another build → the strip. It goes on looking: a closed strip comes back (`stripReturns`, #5358) */
async function checkWeb(): Promise<void> {
  const served = await readWebVersion();
  if (served && !webRunning) webRunning = served;
  if (!state.downloaded && webVersionChanged(webRunning, served)) set({ downloaded: true, hidden: false });
  else if (state.hidden && stripReturns({ hiddenAt: webHiddenAt, now: Date.now() })) set({ hidden: false });
  set({ needsBuild: false, checkedOnce: served !== null || state.checkedOnce });
}

async function readCompat(): Promise<Compat | null> {
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), COMPAT_TIMEOUT_MS);
    const r = await fetch(`${WEB_APP_URL}/app-compat.json?t=${Date.now()}`, { cache: "no-store", signal: ctl.signal });
    clearTimeout(timer);
    return r.ok ? parseCompat(await r.json()) : null;
  } catch {
    return null; // no network, no file: not known — the strip stays quiet
  }
}

/** looks for an update (and for «this build is too old»); never throws */
export async function checkForUpdate(reason: CheckReason): Promise<void> {
  if (!updatesSupported() || state.checking || state.applying) return;
  if (!shouldCheck({ reason, now: Date.now(), lastAt: state.lastAt, web: isWeb })) return;
  set({ checking: true });
  try {
    if (isWeb) {
      await checkWeb();
      set({ lastAt: Date.now() });
      return;
    }
    const [compat, found] = await Promise.all([readCompat(), Updates.checkForUpdateAsync()]);
    const needs = needsNewBuild(Updates.runtimeVersion, compat, Platform.OS);
    if (found.isAvailable) {
      await Updates.fetchUpdateAsync();
      set({ downloaded: true, hidden: false });
    }
    set({ needsBuild: needs, checkedOnce: true, lastAt: Date.now() });
  } catch {
    set({ lastAt: Date.now() }); // silence; the next try waits its turn
  } finally {
    set({ checking: false });
  }
}

/** the update that the launch itself took over (useUpdates) is ready too */
export const noteDownloaded = (downloaded: boolean) => {
  if (downloaded && !state.downloaded) set({ downloaded: true });
};

export const hideStrip = () => {
  webHiddenAt = Date.now();
  set({ hidden: true });
};

/**
 * The page's reload once every question is answered (#5358): the browser's own «Leave site?» (expo-router raises it while a form holds
 * its screen) is not asked again — ours has been. Ours runs first (capture) and stops the rest.
 */
async function reloadPage(): Promise<void> {
  const ours = (e: Event) => e.stopImmediatePropagation();
  window.addEventListener("beforeunload", ours, { capture: true });
  window.location.reload();
  setTimeout(() => {
    window.removeEventListener("beforeunload", ours, { capture: true });
    set({ applying: false });
  }, RELOAD_WAIT_MS);
}

/** «Обновить»: unsaved work is asked first, the waiting writes go to the disk, the web looks that the site answers, then the app reloads */
export async function applyDownloadedUpdate(): Promise<ApplyResult> {
  if (state.applying) return "cancelled";
  set({ applying: true });
  try {
    const r = await applyUpdate({
      settleUnsaved: () => settleDirtySheets(),
      flush: () => flushAllWriters(),
      settle: () => new Promise((done) => setTimeout(done, SETTLE_MS)),
      reachable: isWeb ? async () => (await readWebVersion(REACH_TIMEOUT_MS)) !== null : undefined,
      reload: isWeb ? reloadPage : () => Updates.reloadAsync(),
    });
    if (r !== "reloaded") set({ applying: false });
    return r;
  } catch {
    set({ applying: false });
    return "cancelled";
  }
}
