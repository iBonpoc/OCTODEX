/**
 * #1555, spec 78 §4: the phone's own buffer of error records `octo.errors.v1` — NOT the outbox (rule 6: the person's changes
 * come first; an error never counts in «Не отправлено: N», never holds the sign-out window or the queue). Up to 50 records,
 * the oldest leave; a broken read starts over. Sent in batches of up to 20 by report_client_errors, at most once a minute,
 * only while signed in to a cloud company and online. No answer from the server — the batch waits; any answer (taken, a
 * refusal, a limit) — the batch leaves the phone: an error is never sent forever (С7).
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { deviceGeneration, onDeviceForgotten } from "./persist";
import { classify } from "./outboxRetry";
import { BATCH_MAX, bodyOf, mergeInto, othersOf, parseBuffer, reportOf, sendableFor, type Device, type ErrorItem, type ErrorKind } from "./errorReport";

export const ERRORS_KEY = "octo.errors.v1";
export const SEND_EVERY_MS = 60_000;
/** the switch of spec 78 §4: the collection is a release condition, never off in a build */
export const ERROR_REPORTS = true;

/** the server call: resolves with `{ error }` like supabase-js `.rpc` */
export type SendBatch = (items: ReturnType<typeof bodyOf>) => Promise<{ error: unknown }>;

export interface Buffer {
  /** add a record; `ref` — a once-only source (an op's id): a ref already recorded on this phone is never recorded again
   *  (a refusal kept on the phone is seen on every start, review of PR-2 №1). Resolves when it is written (or could not be). */
  record: (item: ErrorItem, ref?: string) => Promise<void>;
  items: () => readonly ErrorItem[];
  /** send what may go under `uid`; returns how many left the phone */
  flush: (o: { uid: string; device: Device; send: SendBatch; now?: number }) => Promise<number>;
  /** an account deleted on this phone: its records and those from before any sign-in leave memory; others' stay */
  forget: (uid: string | null) => void;
  /** waits for the last write */
  settled: () => Promise<void>;
}

const field = (e: unknown, k: string): unknown => (e && typeof e === "object" ? (e as Record<string, unknown>)[k] : undefined);
/** the request got no answer: supabase-js gives `{ message: "TypeError: Failed to fetch", code: "" }`, not an Error (CHECKS §9 №6) */
export function noAnswer(e: unknown): boolean {
  if (classify(e) === "network") return true;
  if (field(e, "code") || Number(field(e, "status"))) return false;
  return /failed to fetch|network request failed|networkerror|load failed|fetch failed|timed? ?out|aborted/i.test(String(field(e, "message") ?? ""));
}

/** how many once-only refs the phone remembers (the newest) */
export const REFS_MAX = 300;

/** the stored value: `{ items, refs }` (an array — the items only; anything else starts over) */
export function parseStored(raw: string | null): { items: ErrorItem[]; refs: string[] } {
  if (!raw) return { items: [], refs: [] };
  try {
    const v = JSON.parse(raw) as unknown;
    if (Array.isArray(v)) return { items: parseBuffer(raw), refs: [] };
    if (v && typeof v === "object") {
      const o = v as { items?: unknown; refs?: unknown };
      return {
        items: parseBuffer(JSON.stringify(Array.isArray(o.items) ? o.items : [])),
        refs: Array.isArray(o.refs) ? o.refs.filter((r): r is string => typeof r === "string").slice(-REFS_MAX) : [],
      };
    }
  } catch {
    /* broken: start over (a non-strict key) */
  }
  return { items: [], refs: [] };
}

/** the buffer over a storage (AsyncStorage in the app; a map in the tests) */
export function createBuffer(
  store: { getItem: (k: string) => Promise<string | null>; setItem: (k: string, v: string) => Promise<void> },
  generation: () => number = deviceGeneration,
): Buffer {
  let items: ErrorItem[] = [];
  let refs: string[] = [];
  let loaded: Promise<void> | null = null;
  let writing: Promise<void> = Promise.resolve();
  let lastSend = -Infinity;
  let sending = false;
  const load = () => {
    const gen = generation();
    return (loaded ??= store
      .getItem(ERRORS_KEY)
      .then((raw) => {
        // the device was wiped while reading (an account deleted): what was read is not taken back
        if (generation() !== gen) return;
        const saved = parseStored(raw);
        // records that came while reading go after the saved ones
        let merged = saved.items;
        for (const it of items) merged = mergeInto(merged, it);
        items = merged;
        refs = [...new Set([...saved.refs, ...refs])].slice(-REFS_MAX);
      })
      .catch(() => {}));
  };
  const save = (gen = generation()) => {
    const raw = JSON.stringify({ items, refs });
    writing = writing
      .then(() => (generation() === gen ? store.setItem(ERRORS_KEY, raw) : undefined))
      .catch(() => {});
    return writing;
  };
  return {
    async record(item, ref) {
      if (!ERROR_REPORTS) return;
      const gen = generation();
      await load();
      // the device was wiped meanwhile (an account deleted): a record of before the wipe is dropped
      if (generation() !== gen) return;
      if (ref) {
        if (refs.includes(ref)) return;
        refs = [...refs, ref].slice(-REFS_MAX);
      }
      items = mergeInto(items, item);
      await save(gen);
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
        void save();
        return mine.length;
      } finally {
        sending = false;
      }
    },
    forget(uid) {
      items = uid ? othersOf(items, uid) : [];
      // a read still running belongs to the wiped device: read again next time
      loaded = null;
    },
    settled: async () => {
      await (loaded ?? Promise.resolve());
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

/** record an error; never throws (a failing report must not fail the app); resolves when written (or not) */
export function recordError(e: unknown, kind: ErrorKind, opts: { name?: string; codes?: unknown[]; ref?: string } = {}): Promise<void> {
  try {
    return errorBuffer.record(reportOf(e, kind, { ...errorContext, ...opts }), opts.ref).catch(() => {});
  } catch {
    return Promise.resolve();
  }
}

/** a fatal error closes the app right after its handler: the record is written first, at most this long */
export const FATAL_WAIT_MS = 400;

/** the global handler: records the error, then calls the previous one (the dev red box, the crash of a fatal error) —
 *  a fatal one only after the record is on the disk (or FATAL_WAIT_MS passed; review of PR-2 №2) */
export function globalHandlerOf(
  prev: ((error: unknown, isFatal?: boolean) => void) | undefined,
  record: (error: unknown) => Promise<void>,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): (error: unknown, isFatal?: boolean) => void {
  return (error, isFatal) => {
    const written = record(error);
    if (!isFatal) {
      prev?.(error, isFatal);
      return;
    }
    void Promise.race([written, wait(FATAL_WAIT_MS)]).then(() => prev?.(error, isFatal));
  };
}

/** the refusals and the ops that keep failing → «outbox» records, each once per op (the buffer remembers the ref) */
export function outboxRecordsOf(
  rejected: readonly { id: string; kind: string; reason?: string }[],
  stuck: readonly { id: string; kind: string }[],
): { name: string; codes: unknown[]; ref: string }[] {
  return [
    ...rejected.map((r) => ({ name: "OutboxRejected", codes: [r.kind, r.reason], ref: `rejected:${r.id}` })),
    ...stuck.map((s) => ({ name: "OutboxStuck", codes: [s.kind], ref: `stuck:${s.id}` })),
  ];
}

/** send only while signed in to a cloud company and online (demo mode sends nothing, spec 78 §4) */
export const mayFlush = (mode: string, online: boolean, userId: string | null | undefined): userId is string =>
  mode === "cloud" && online && !!userId;
