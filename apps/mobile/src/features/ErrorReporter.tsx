/**
 * #1555, spec 78 §4: the app collects its own errors (founder 01.12.2026, #3312 — no third party). Nothing on screen.
 * - JS errors: the global handler of React Native (ErrorUtils, the previous handler is kept and called) and, on the web,
 *   `error` / `unhandledrejection` of the window → kind «js»; the crash screen records «render» (CrashScreen.tsx).
 * - Refusals of the outbox (rejectedOps) and ops that keep failing (stuckOps) → «outbox»: only the op's kind and the reason
 *   code, never its fields; a sync that failed with an answer of the server → «sync» (no answer — no record: not a bug).
 * - Sends the buffer (errorBuffer.ts) while signed in to a cloud company and online, at most once a minute: at the start,
 *   on the minute's tick and when the network comes back or the app is opened again (#3520).
 */
import { useEffect } from "react";
import { Platform } from "react-native";
import Constants from "expo-constants";
import { useSegments } from "expo-router";
import { BUILD } from "@/config/version";
import { useAuth } from "@/cloud/auth";
import { supabase } from "@/cloud/client";
import { useStore } from "@/data/store";
import { onAppActive } from "@/data/appActive";
import { errorBuffer, errorContext as ctx, globalHandlerOf, mayFlush, outboxRecordsOf, recordError, SEND_EVERY_MS } from "@/data/errorBuffer";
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
    eu.setGlobalHandler(globalHandlerOf(eu.getGlobalHandler(), (error) => recordError(error, "js")));
  }
  const w = (globalThis as { window?: Window }).window;
  if (Platform.OS === "web" && w?.addEventListener) {
    w.addEventListener("error", (ev: ErrorEvent) => void recordError(ev.error ?? { name: "Error" }, "js"));
    w.addEventListener("unhandledrejection", (ev: PromiseRejectionEvent) => void recordError(ev.reason ?? { name: "Error" }, "js", { name: "UnhandledRejection" }));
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

  // the server's refusals and the ops that keep failing: each once per op, ever (the buffer remembers the op's id —
  // a refusal kept on the phone is seen again on every start); only in a cloud company, where they are real
  useEffect(() => {
    if (mode !== "cloud") return;
    for (const r of outboxRecordsOf(rejectedOps, stuckOps)) void recordError(null, "outbox", r);
  }, [mode, rejectedOps, stuckOps]);

  // a sync the server answered with an error (no answer at all is the network, not a bug)
  useEffect(() => {
    if (syncError && syncErrorKey(syncError) !== "account.syncErr.network") void recordError(null, "sync", { name: "SyncError" });
  }, [syncError]);

  // send: signed in to a cloud company, online; now and every minute (the buffer keeps its own minute)
  useEffect(() => {
    if (!mayFlush(mode, online, userId)) return;
    const send = async (items: Parameters<typeof supabase.rpc>[1]) => await supabase.rpc("report_client_errors", { p_items: items });
    const go = () => {
      errorBuffer.flush({ uid: userId, device: device(), send }).catch(() => {});
    };
    go();
    const timer = setInterval(go, SEND_EVERY_MS);
    // #3520: in a cloud company `online` follows the server's answers, not the browser — a short loss of the network
    // changes nothing here, and a record made meanwhile waited for the minute's tick; the network back (the browser
    // says so) or the phone back in the app — try now (the buffer still keeps its own minute)
    const g = globalThis as { addEventListener?: (t: string, f: () => void) => void; removeEventListener?: (t: string, f: () => void) => void };
    g.addEventListener?.("online", go);
    const offActive = onAppActive(go);
    return () => {
      clearInterval(timer);
      g.removeEventListener?.("online", go);
      offActive();
    };
  }, [mode, online, userId]);

  return null;
}
