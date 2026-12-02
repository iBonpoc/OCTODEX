/**
 * #1555, spec 78 §4: the app collects its own errors (founder 01.12.2026, #3312 — no third party). Nothing on screen.
 * - JS errors: the global handler of React Native (ErrorUtils, the previous handler is kept and called) and, on the web,
 *   `error` / `unhandledrejection` of the window → kind «js»; the crash screen records «render» (CrashScreen.tsx).
 * - Refusals of the outbox (rejectedOps) and ops that keep failing (stuckOps) → «outbox»: only the op's kind and the reason
 *   code, never its fields; a sync that failed with an answer of the server → «sync» (no answer — no record: not a bug).
 * - Sends the buffer (errorBuffer.ts) while signed in to a cloud company and online, at most once a minute.
 */
import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import Constants from "expo-constants";
import { useSegments } from "expo-router";
import { BUILD } from "@/config/version";
import { useAuth } from "@/cloud/auth";
import { supabase } from "@/cloud/client";
import { useStore } from "@/data/store";
import { errorBuffer, errorContext as ctx, recordError, SEND_EVERY_MS } from "@/data/errorBuffer";
import { routeOf, type Device } from "@/data/errorReport";
import { syncErrorKey } from "@/data/syncErrorText";

let installed = false;
type GlobalHandler = (error: unknown, isFatal?: boolean) => void;
interface RNErrorUtils {
  getGlobalHandler: () => GlobalHandler;
  setGlobalHandler: (h: GlobalHandler) => void;
}
/** once per app: the global handlers (the previous one keeps working — the red box in dev, the crash of a fatal error) */
export function installErrorHandlers(): void {
  if (installed) return;
  installed = true;
  const eu = (globalThis as { ErrorUtils?: RNErrorUtils }).ErrorUtils;
  if (eu?.getGlobalHandler && eu.setGlobalHandler) {
    const prev = eu.getGlobalHandler();
    eu.setGlobalHandler((error, isFatal) => {
      recordError(error, "js");
      prev?.(error, isFatal);
    });
  }
  const w = (globalThis as { window?: Window }).window;
  if (Platform.OS === "web" && w?.addEventListener) {
    w.addEventListener("error", (ev: ErrorEvent) => recordError(ev.error ?? { name: "Error" }, "js"));
    w.addEventListener("unhandledrejection", (ev: PromiseRejectionEvent) => recordError(ev.reason ?? { name: "Error" }, "js", { name: "UnhandledRejection" }));
  }
}

const device = (): Device => ({
  appVersion: Constants.expoConfig?.version ?? "0.0.0",
  build: BUILD,
  platform: Platform.OS,
  os: String(Platform.Version ?? ""),
});

export function ErrorReporter() {
  const segments = useSegments();
  const { userId } = useAuth();
  const { mode, online, db, rejectedOps, stuckOps, syncError } = useStore();
  const companyId = mode === "cloud" ? (db.company?.id ?? null) : null;

  useEffect(installErrorHandlers, []);
  ctx.uid = userId;
  ctx.companyId = companyId;
  ctx.route = routeOf(segments);

  // the server's refusals and the ops that keep failing: each once (the ones already on the phone at start are not new)
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    const now = [...rejectedOps.map((r) => `r:${r.id}`), ...stuckOps.map((s) => `s:${s.id}`)];
    if (!seen.current) {
      seen.current = new Set(now);
      return;
    }
    for (const r of rejectedOps) {
      if (seen.current.has(`r:${r.id}`)) continue;
      seen.current.add(`r:${r.id}`);
      recordError(null, "outbox", { name: "OutboxRejected", codes: [r.kind, r.reason] });
    }
    for (const s of stuckOps) {
      if (seen.current.has(`s:${s.id}`)) continue;
      seen.current.add(`s:${s.id}`);
      recordError(null, "outbox", { name: "OutboxStuck", codes: [s.kind] });
    }
  }, [rejectedOps, stuckOps]);

  // a sync the server answered with an error (no answer at all is the network, not a bug)
  useEffect(() => {
    if (syncError && syncErrorKey(syncError) !== "account.syncErr.network") recordError(null, "sync", { name: "SyncError" });
  }, [syncError]);

  // send: signed in to a cloud company, online; now and every minute (the buffer keeps its own minute)
  useEffect(() => {
    if (mode !== "cloud" || !online || !userId) return;
    const send = async (items: Parameters<typeof supabase.rpc>[1]) => await supabase.rpc("report_client_errors", { p_items: items });
    const go = () => {
      errorBuffer.flush({ uid: userId, device: device(), send }).catch(() => {});
    };
    go();
    const timer = setInterval(go, SEND_EVERY_MS);
    return () => clearInterval(timer);
  }, [mode, online, userId]);

  return null;
}
