/**
 * #1555, spec 78 §4: the phone's own buffer of error records `octo.errors.v1` — NOT the outbox (rule 6: the person's changes
 * come first; an error never counts in «Не отправлено: N», never holds the sign-out window or the queue). Up to 50 records,
 * the oldest leave; a broken read starts over. Sent in batches of up to 20 by report_client_errors, at most once a minute,
 * only while signed in to a cloud company and online. No answer from the server — the batch waits; any answer (taken, a
 * refusal, a limit) — the batch leaves the phone: an error is never sent forever (С7).
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { onDeviceForgotten } from "./persist";
import { classify } from "./outboxRetry";
import { BATCH_MAX, bodyOf, mergeInto, othersOf, parseBuffer, reportOf, sendableFor, type Device, type ErrorItem, type ErrorKind } from "./errorReport";

export const ERRORS_KEY = "octo.errors.v1";
export const SEND_EVERY_MS = 60_000;
/** the switch of spec 78 §4: the collection is a release condition, never off in a build */
export const ERROR_REPORTS = true;

/** the server call: resolves with `{ error }` like supabase-js `.rpc` */
export type SendBatch = (items: ReturnType<typeof bodyOf>) => Promise<{ error: unknown }>;

export interface Buffer {
  record: (item: ErrorItem) => void;
  items: () => readonly ErrorItem[];
  /** send what may go under `uid`; returns how many left the phone */
  flush: (o: { uid: string; device: Device; send: SendBatch; now?: number }) => Promise<number>;
  /** an account deleted on this phone: its records (and those from before any sign-in) leave memory; others' stay */
  forget: (uid: string | null) => void;
  /** waits for the last write (tests) */
  settled: () => Promise<void>;
}

const field = (e: unknown, k: string): unknown => (e && typeof e === "object" ? (e as Record<string, unknown>)[k] : undefined);
/** the request got no answer: supabase-js gives `{ message: "TypeError: Failed to fetch", code: "" }`, not an Error (CHECKS §9 №6) */
export function noAnswer(e: unknown): boolean {
  if (classify(e) === "network") return true;
  if (field(e, "code") || Number(field(e, "status"))) return false;
  return /failed to fetch|network request failed|networkerror|load failed|fetch failed|timed? ?out|aborted/i.test(String(field(e, "message") ?? ""));
}

/** the buffer over a storage (AsyncStorage in the app; a map in the tests) */
export function createBuffer(store: { getItem: (k: string) => Promise<string | null>; setItem: (k: string, v: string) => Promise<void> }): Buffer {
  let items: ErrorItem[] = [];
  let loaded: Promise<void> | null = null;
  let writing: Promise<void> = Promise.resolve();
  let pending: Promise<void> = Promise.resolve();
  let lastSend = -Infinity;
  let sending = false;
  const load = () =>
    (loaded ??= store
      .getItem(ERRORS_KEY)
      .then((raw) => {
        // records that came while reading go after the saved ones
        let merged = parseBuffer(raw);
        for (const it of items) merged = mergeInto(merged, it);
        items = merged;
      })
      .catch(() => {}));
  const save = () => {
    const raw = JSON.stringify(items);
    writing = writing.then(() => store.setItem(ERRORS_KEY, raw)).catch(() => {});
  };
  return {
    record(item) {
      if (!ERROR_REPORTS) return;
      items = mergeInto(items, item);
      pending = load().then(save);
    },
    items: () => items,
    async flush({ uid, device, send, now = Date.now() }) {
      if (!ERROR_REPORTS || sending || now - lastSend < SEND_EVERY_MS) return 0;
      await load();
      const mine = sendableFor(items, uid).slice(0, BATCH_MAX);
      if (!mine.length) return 0;
      sending = true;
      lastSend = now;
      try {
        let error: unknown;
        try {
          ({ error } = await send(bodyOf(mine, device)));
        } catch (e) {
          error = e;
        }
        // no answer at all: the batch waits for the network; any answer of the server: it leaves the phone
        if (error && noAnswer(error)) return 0;
        const sent = new Set(mine);
        items = items.filter((b) => !sent.has(b));
        save();
        return mine.length;
      } finally {
        sending = false;
      }
    },
    forget(uid) {
      items = uid ? othersOf(items, uid) : [];
    },
    settled: async () => {
      await pending;
      await writing;
    },
  };
}

/** the app's one buffer */
export const errorBuffer = createBuffer(AsyncStorage);

/** an account deleted on this phone: its records go with it (spec 78 §8); the key itself is in DEVICE_KEYS */
onDeviceForgotten((isWiped, info) => {
  if (!isWiped(ERRORS_KEY)) return;
  errorBuffer.forget(info.userId ?? null);
});

/** who and where now, for errors that come outside React (the global handlers, the crash screen); ErrorReporter keeps it */
export const errorContext: { uid: string | null; companyId: string | null; route: string | null } = { uid: null, companyId: null, route: null };

/** record an error; never throws (a failing report must not fail the app) */
export function recordError(e: unknown, kind: ErrorKind, opts: { name?: string; codes?: unknown[] } = {}): void {
  try {
    errorBuffer.record(reportOf(e, kind, { ...errorContext, ...opts }));
  } catch {
    /* nothing: the report itself is never a new error */
  }
}
