/**
 * «Режим разработчика» (founder 02.12.2026, #3379, #2546: «Витрина дизайн-системы. Показывать владельцам компании. Нет, не
 * показывать, только разработчикам.»). The rule without react-native, so a unit test runs it (test/devMode.test.ts); the
 * wiring (the stored setting, the hook) is in devMode.ts.
 *
 * As iOS / Android do it: a developer's screens are hidden; 7 taps on the build number in «Настройки → О приложении» switch
 * the mode on (7 more — off). The mode is a setting of this device, like the theme and «Вибрация».
 * On by default only where a developer works: the own build (`__DEV__`, «dev»), Expo Go, the PR preview site
 * (`EXPO_PUBLIC_DEV_MODE=1`, preview.yml). TestFlight, the App Store and the main site (gorix.expo.app) — off until 7 taps.
 */

/** the device key (a JSON boolean); e2e/run.cjs puts `true` there for every spec unless the spec says `exports.init = { devMode: false }` */
export const DEV_MODE_KEY = "octo.devMode.v1";
/** taps on the build number that switch the mode (Android's «You are now a developer») */
export const DEV_TAPS = 7;
/** a longer pause between two taps starts the count again */
export const DEV_TAP_GAP_MS = 2000;

/** the developer mode exists in this build: everywhere but the App Store (`EXPO_PUBLIC_APP_ENV=production`) */
export function devModeAvailable(appEnv: string | undefined): boolean {
  return appEnv !== "production";
}

/** the mode of this device: off where it does not exist (whatever is stored), otherwise the stored value or the default */
export function resolveDevMode(available: boolean, raw: string | null | undefined, fallback: boolean): boolean {
  return available && parseDevMode(raw, fallback);
}

/** on by default only where a developer works (see above) */
export function devModeDefault(o: { dev: boolean; executionEnvironment?: string; flag?: string }): boolean {
  return o.dev || o.executionEnvironment === "storeClient" || o.flag === "1";
}

/** the stored value wins over the default; nothing stored (or junk) — the default */
export function parseDevMode(raw: string | null | undefined, fallback: boolean): boolean {
  if (raw === "true") return true;
  if (raw === "false") return false;
  return fallback;
}

export type TapCount = { n: number; at: number };
export const NO_TAPS: TapCount = { n: 0, at: 0 };

/** one tap on the build number: the new count and whether this tap is the 7th in a row (then the count starts again) */
export function tapBuild(
  prev: TapCount,
  now: number,
  available = true,
  taps = DEV_TAPS,
  gapMs = DEV_TAP_GAP_MS,
): { count: TapCount; fire: boolean } {
  // the App Store build: no counting, no switch — the build number is just text
  if (!available) return { count: NO_TAPS, fire: false };
  const n = prev.n > 0 && Math.abs(now - prev.at) <= gapMs ? prev.n + 1 : 1;
  if (n >= taps) return { count: NO_TAPS, fire: true };
  return { count: { n, at: now }, fire: false };
}
