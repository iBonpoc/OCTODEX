/**
 * «Режим разработчика» — the wiring (the rule and the tests: devModeCore.ts, test/devMode.test.ts). A setting of this device,
 * read once at start; on the web it is read at once (localStorage), so a direct address does not blink «Страницы нет».
 */
import { useCallback, useSyncExternalStore } from "react";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { DEV_MODE_KEY, devModeAvailable, devModeDefault, resolveDevMode } from "./devModeCore";

function executionEnvironment(): string | undefined {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require("expo-constants").default as { executionEnvironment?: string } | undefined)?.executionEnvironment;
  } catch {
    return undefined;
  }
}

/** the App Store build has no developer mode (#2546 (a)); read once, here only */
export const DEV_MODE_AVAILABLE = devModeAvailable(process.env.EXPO_PUBLIC_APP_ENV);

const fallback = devModeDefault({
  dev: typeof __DEV__ !== "undefined" && __DEV__ === true,
  executionEnvironment: executionEnvironment(),
  flag: process.env.EXPO_PUBLIC_DEV_MODE,
});

function readWebNow(): string | null {
  if (Platform.OS !== "web") return null;
  try {
    return globalThis.localStorage?.getItem(DEV_MODE_KEY) ?? null;
  } catch {
    return null;
  }
}

let on = resolveDevMode(DEV_MODE_AVAILABLE, readWebNow(), fallback);
/** the stored value is known (the web: at once; the phone: after AsyncStorage answered) */
let ready = Platform.OS === "web";
let changed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

if (!ready)
  AsyncStorage.getItem(DEV_MODE_KEY)
    .then((raw) => {
      if (!changed) on = resolveDevMode(DEV_MODE_AVAILABLE, raw, fallback);
    })
    .catch(() => {})
    .finally(() => {
      ready = true;
      emit();
    });

export function setDevMode(v: boolean) {
  if (!DEV_MODE_AVAILABLE) return;
  changed = true;
  ready = true;
  on = v;
  emit();
  AsyncStorage.setItem(DEV_MODE_KEY, JSON.stringify(v)).catch(() => {});
}

/** 0 — not read yet, 1 — off, 2 — on */
const snap = () => (ready ? (on ? 2 : 1) : 0);

/** { on, ready, set } — the Settings row, the showcase's routes and the build number in «О приложении» */
export function useDevMode(): { on: boolean; ready: boolean; available: boolean; set: (v: boolean) => void } {
  const s = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    snap,
    snap,
  );
  return { on: s === 2, ready: s !== 0, available: DEV_MODE_AVAILABLE, set: useCallback((v: boolean) => setDevMode(v), []) };
}
