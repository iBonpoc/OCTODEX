import { useCallback, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { demoToday } from "@/features/zone";

/* ---------- «the device was wiped»: a generation number (19 §6.12, store debt) ---------- */
let generation = 0;
/** grows on every wipe: async code (a send, a reload) takes it before `await` and drops its result when it changed */
export const deviceGeneration = () => generation;

/** whose account is deleted (when known): the store drops their ops from the shared outbox, review #240 №2 */
export interface ForgetInfo {
  userId?: string | null;
}
type Forget = (isWiped: (key: string) => boolean, info: ForgetInfo) => void;
const listeners = new Set<Forget>();
/** subscribe to the wipe; returns the unsubscribe */
export function onDeviceForgotten(cb: Forget): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
/**
 * Called BEFORE the device keys are removed (account deletion): the generation grows (a pending write, a read or a send
 * that is still running drops its result), every persistent state whose key is wiped goes back to its initial value
 * without writing it, and the store drops what it keeps only in memory.
 */
export function forgetDeviceState(isWiped: (key: string) => boolean, info: ForgetInfo = {}): void {
  generation += 1;
  for (const cb of [...listeners]) cb(isWiped, info);
}

/* ---------- the debounced writer (pure, unit-tested: test/persist.test.ts) ---------- */
export type SetItem = (key: string, raw: string) => Promise<void>;
export interface Writer {
  /** write `raw` to `key` after `ms` (a newer schedule replaces the pending one) */
  schedule: (key: string, raw: string) => void;
  /** the hook's key changed: a pending write of the OLD key is written now (the last change is never lost, e.g. the
   *  memberships went empty without the network and the store fell back to the demo) */
  keyChanged: (key: string) => void;
  /** the device is being wiped: the pending write is dropped */
  forget: () => void;
  /** #1633: a pending write of a key `drop` names is dropped (a sign-out wipes that person's cache only — nothing else of
   *  the device is touched: no generation, no outbox) */
  forgetKeys: (drop: (key: string) => boolean) => void;
  /** the app is leaving (background, the tab hidden or closed): the pending write is written now (rule 6); nothing waits and the last one was refused — that one
   *  is tried again (#5523: the person made room and pressed «Готово» once more) */
  flush: () => void;
  /** #4363: a write of `key` still waits its turn (its value was made before what this window heard since) */
  waiting: (key: string) => boolean;
  /** #1189 (code-reviewer №2): the device's writes of this key wait for `p` (the copy of what is about to be written over);
   *  scheduling, a key change and a flush stay as they are — a write is never dropped while it waits, only one made
   *  before a wipe is (its generation) */
  hold: (run: () => Promise<unknown>) => void;
  /** #4367: settles once every write started so far has landed or failed — true: the last one landed (a window that sends
   *  holds the lock until its outbox is on the device; refused — it says so, review of #4422 №1) */
  idle: () => Promise<boolean>;
}
/**
 * `ms` — how long a change waits for the next one before it is written (one write for a burst of changes). 0 — written
 * at once, in the same turn (the outbox: a change the phone has only there must survive a crash, review #263).
 */
export function createWriter(
  setItem: SetItem,
  ms = 250,
  gen: () => number = deviceGeneration,
  /** each write's outcome (A-02): false — the device refused it (full storage), true — it landed */
  onResult?: (ok: boolean) => void,
): Writer {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: { key: string; raw: string; gen: number } | null = null;
  /** the latest write: an older write's answer that comes after it says nothing about what is on the device now */
  let seq = 0;
  /** #5523: the latest write, when the device refused it */
  let refused: { key: string; raw: string; gen: number } | null = null;
  /** the writes wait for this (hold) */
  let gate: Promise<unknown> | null = null;
  /** #4367: the last write started (in order: it settles after every earlier one) */
  let last: Promise<boolean> = Promise.resolve(true);
  const write = () => {
    const p = pending;
    if (timer) clearTimeout(timer);
    timer = null;
    pending = null;
    // scheduled before a wipe: the old person's data never lands after it
    if (!p || p.gen !== gen()) return;
    // a refused write is not swallowed (A-02): the hook shows «не сохранено на устройстве» until a write lands
    const my = ++seq;
    const put = () => {
      // waited for a copy and a wipe came meanwhile: nothing lands
      if (p.gen !== gen()) return Promise.resolve();
      try {
        return setItem(p.key, p.raw);
      } catch (e) {
        return Promise.reject(e);
      }
    };
    // in order: a later write waits for the gate too, so it never lands before an earlier one
    const done: Promise<void> = gate ? gate.then(put, put) : put();
    if (gate) {
      // the next write waits for this one; once it is written, the writes are free again (code-reviewer 2nd round №5)
      const g = done.catch(() => {});
      gate = g;
      void g.then(() => {
        if (gate === g) gate = null;
      });
    }
    last = done.then(
      () => true,
      () => false,
    );
    const told = (ok: boolean) => {
      if (my !== seq || p.gen !== gen()) return;
      refused = ok ? null : p;
      onResult?.(ok);
    };
    done.then(
      () => told(true),
      () => told(false),
    );
  };
  return {
    schedule: (key, raw) => {
      if (timer) clearTimeout(timer);
      pending = { key, raw, gen: gen() };
      if (ms <= 0) write();
      else timer = setTimeout(write, ms);
    },
    keyChanged: (key) => {
      if (pending && pending.key !== key) write();
    },
    forget: () => {
      if (timer) clearTimeout(timer);
      timer = null;
      pending = null;
      refused = null;
      seq += 1; // a write still running before the wipe tells nothing after it
    },
    forgetKeys: (drop) => {
      if (refused && drop(refused.key)) refused = null;
      if (!pending || !drop(pending.key)) return;
      if (timer) clearTimeout(timer);
      timer = null;
      pending = null;
    },
    flush: () => {
      if (!pending && refused) { pending = refused; refused = null; }
      if (pending) write();
    },
    waiting: (key) => pending?.key === key,
    idle: () => last,
    hold: (run) => {
      // started after what waits already (a write of this key still under way: it is the record copied — 2nd round №6)
      const g = (gate ?? Promise.resolve()).then(run).catch(() => {});
      gate = g;
      void g.then(() => {
        if (gate === g) gate = null;
      });
    },
  };
}

/* ---------- «the app is leaving»: every pending write now (review #263, the lost 250 ms) ---------- */
const live = new Set<Writer>();
/** the writers of the persistent states that are mounted */
export const liveWriters = (): ReadonlySet<Writer> => live;
/** the app goes to the background / the tab is hidden or closed: write what waits (the store calls it, appActive.ts) */
export function flushAllWriters(): void {
  for (const w of [...live]) w.flush();
}

/** #5523: every pending write now, settled once each has landed or was refused: true — the device holds all of them; false — it refused one
 *  (whether that one is the store's own record says `notSavedOnDevice`, a render later) */
export async function settleAllWriters(): Promise<boolean> {
  flushAllWriters();
  return (await Promise.all([...live].map((w) => w.idle()))).every(Boolean);
}

/** #1633: the pending writes of the keys `drop` names are dropped in every mounted writer (the sign-out wipe) */
export function forgetPendingWrites(drop: (key: string) => boolean): void {
  for (const w of [...live]) w.forgetKeys(drop);
}

/** #4367: `pull` — merge in what another window wrote (now, not when its event comes); `commit` — write this value now,
 *  settled once it is on the device */
export interface SharedTabs<T> {
  pull: () => void;
  /** true — on the device (or nothing of it owed now); false — the device refused the write (full) */
  commit: (v: T) => Promise<boolean>;
  /** #5318: what waits is written now; settled once the last write is over. false — the device refused it */
  landed: () => Promise<boolean>;
}

/** the hook's state; `forgotten` — reset by a wipe, or a cache started empty after a failed read (#926): not written until the next real change; `readError` — the device
 *  did not give the stored value (A-01): not loaded, never written, until a retry reads it */
export interface Slot<T> {
  key: string;
  value: T;
  loaded: boolean;
  forgotten?: boolean;
  readError?: ReadError;
}
/** «read» — getItem failed every try; «corrupt» — a strict key (the outbox) holds what is not JSON: kept as it is */
export type ReadError = "read" | "corrupt";
/** what the hook says about the device storage (A-01, A-02) */
export interface StorageHealth {
  readError: ReadError | null;
  /** the last write of this state was refused by the device; the next write that lands clears it */
  writeFailed: boolean;
  /** read the stored value again (after a read error) */
  retry: () => void;
  /** «corrupt» only: the broken record is copied to its own key (`brokenKeyOf`), then the state starts empty and is
   *  written as usual (review of #910 №1: «Повторить» alone reads the same broken bytes forever) */
  salvage: (() => void) | null;
}
/** where a broken record is kept (never sent, wiped with the account — DEVICE_PREFIXES) */
export const BROKEN_PREFIX = "octo.broken.";
export const brokenKeyOf = (key: string, at: number) => `${BROKEN_PREFIX}${key}.${at}`;
/** #1189 (the director): the copies of one key do not pile up — the newest this many stay */
export const BROKEN_KEEP = 3;
/** #1189 (the director, code-reviewer №3): all copies of caches together stay within this many characters — Android's
 *  AsyncStorage is 6 MB in all, the web's localStorage about 5 MB; the live record and the outbox must still fit */
export const BROKEN_MAX_CHARS = 2_000_000;
/** the web (the security check of #1260 З2): localStorage is about 5 MB and holds the sign-in token too — a full one
 *  would refuse its refresh and sign the person out */
export const BROKEN_MAX_CHARS_WEB = 1_000_000;
const onWeb = () => typeof window !== "undefined" && typeof (window as { localStorage?: unknown }).localStorage !== "undefined";
/** the limit of all kept copies on this device */
export const brokenMaxChars = () => (onWeb() ? BROKEN_MAX_CHARS_WEB : BROKEN_MAX_CHARS);
/** the keys whose copies are the only trace of what the phone has (the outbox, the queue — `strict`): their copies are
 *  never removed to make room and never cut to BROKEN_KEEP (code-reviewer №4) */
const keptWhole = new Set<string>();
const sourceOf = (copy: string) => copy.slice(BROKEN_PREFIX.length, copy.lastIndexOf("."));
const timeOf = (copy: string) => Number(copy.slice(copy.lastIndexOf(".") + 1));

/**
 * #1189: a record the phone is about to start over (unreadable, not of the expected shape, or read again before the first
 * write after a failed read) is first copied to its own key (`brokenKeyOf`). Of a cache: the newest BROKEN_KEEP copies of
 * a key stay, and all caches' copies together within BROKEN_MAX_CHARS — the oldest go first, each noted in the log; a
 * copy larger than that alone is not kept. A wipe (account deletion) during the copy: nothing stays. `whole` — a strict
 * key's copy (the outbox): only written, nothing removed for it. true — the copy is on the device.
 */
export async function keepBrokenCopy(key: string, raw: string, now = Date.now(), opts: { whole?: boolean; gen?: number } = {}): Promise<boolean> {
  const g = opts.gen ?? deviceGeneration();
  const k = brokenKeyOf(key, now);
  const put = async () => {
    if (g !== deviceGeneration()) return false;
    await AsyncStorage.setItem(k, raw);
    // the wipe came while it was written (its list of keys may be from before): it goes too
    if (g !== deviceGeneration()) {
      await AsyncStorage.removeItem(k).catch(() => {});
      return false;
    }
    return true;
  };
  if (opts.whole) {
    keptWhole.add(key);
    try {
      return await put();
    } catch {
      return false;
    }
  }
  const max = brokenMaxChars();
  if (raw.length > max) {
    void noteStorageLoss(key, "a copy too large to keep", undefined, g);
    return false;
  }
  /** the caches' copies there are, the oldest first, with their sizes (one that cannot be read counts as the whole limit:
   *  a large copy is the one Android may not read — 2nd round №2) */
  /** the strict keys' copies: never removed, but they take room too (З2) */
  let whole = 0;
  const caches = async () => {
    try {
      const all = ((await AsyncStorage.getAllKeys()) as string[]).filter((x) => x.startsWith(BROKEN_PREFIX) && x !== k);
      for (const x of all.filter((y) => keptWhole.has(sourceOf(y)))) {
        const v = await AsyncStorage.getItem(x).then(
          (r) => r,
          () => undefined,
        );
        if (v !== null) whole += v === undefined ? max : v.length;
      }
      const ks = all.filter((x) => !keptWhole.has(sourceOf(x)));
      const out: { key: string; size: number }[] = [];
      for (const x of ks) {
        const v = await AsyncStorage.getItem(x).then(
          (r) => r,
          () => undefined,
        );
        if (v !== null) out.push({ key: x, size: v === undefined ? max : v.length });
      }
      return out.sort((a, b) => timeOf(a.key) - timeOf(b.key));
    } catch {
      return [];
    }
  };
  /** the log is not waited for (the live record's write waits for this copy — 2nd round №3) */
  const drop = async (xs: { key: string }[], why: string) => {
    if (!xs.length) return true;
    try {
      await AsyncStorage.multiRemove(xs.map((x) => x.key));
    } catch {
      return false;
    }
    for (const x of xs) void noteStorageLoss(sourceOf(x.key), `${why}: ${x.key}`, undefined, g);
    return true;
  };
  let have = await caches();
  // within the limit: the oldest of all go until the new one fits, and this key keeps BROKEN_KEEP with the new one
  const mine = have.filter((x) => sourceOf(x.key) === key);
  const over = mine.slice(0, Math.max(0, mine.length - (BROKEN_KEEP - 1)));
  have = have.filter((x) => !over.includes(x));
  const room: typeof have = [];
  let total = whole + have.reduce((n, x) => n + x.size, 0) + raw.length;
  for (const x of have) {
    if (total <= max) break;
    room.push(x);
    total -= x.size;
  }
  // the strict copies alone leave no room for it: not written (the live record and the sign-in come first)
  if (total > max) {
    void noteStorageLoss(key, "no room for a copy (the outbox's copies take it)", undefined, g);
    return false;
  }
  have = have.filter((x) => !room.includes(x));
  await drop(room, "an older copy removed for room");
  // the new copy first; the older ones of this key go only once it is on the device (2nd round №4)
  for (;;) {
    try {
      const ok = await put();
      if (ok) await drop(over, "an older copy removed (BROKEN_KEEP)");
      return ok;
    } catch {
      // the device is full all the same: the oldest copy of a cache makes room, one at a time, then once more
      const next = over.shift() ?? have.shift();
      if (!next || !(await drop([next], "an older copy removed: the device was full"))) return false;
    }
  }
}

/** #1189 (the director): where the phone notes a record it had to start over without a copy — the key, when, why; the
 *  newest STORAGE_LOG_KEEP entries (no data in them, only the key's name) */
export const STORAGE_LOG_KEY = "octo.storageLog.v1";
export const STORAGE_LOG_KEEP = 50;
/** one note at a time: two at once would each read the log and one would lose the other's line (code-reviewer №9) */
let logTail: Promise<void> = Promise.resolve();
/** `gen` — the generation of the work that noted it (the copy, the read): a wipe since then (account deletion) and the line
 *  is not written — it names the deleted person's company and id (the security check of #1260 З1) */
export function noteStorageLoss(key: string, what: string, at = new Date().toISOString(), gen = deviceGeneration()): Promise<void> {
  const g = gen;
  if (g !== deviceGeneration()) return logTail;
  // eslint-disable-next-line no-console
  console.warn(`[storage] ${key}: ${what}`);
  const run = logTail.then(() => (g === deviceGeneration() ? appendLog(key, what, at, g) : undefined));
  logTail = run.catch(() => {});
  return logTail;
}
async function appendLog(key: string, what: string, at: string, g: number): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_LOG_KEY);
    const list = (() => {
      try {
        const v = raw ? (JSON.parse(raw) as unknown) : [];
        return Array.isArray(v) ? v : [];
      } catch {
        return [];
      }
    })();
    // a wipe meanwhile (the log names the deleted person's keys): not written back
    if (g !== deviceGeneration()) return;
    await AsyncStorage.setItem(STORAGE_LOG_KEY, JSON.stringify([...list, { key, at, what }].slice(-STORAGE_LOG_KEEP)));
  } catch {
    /* the device refuses even this: the console line is all there is */
  }
}
/** a failed read is tried again this many times in all, with a growing pause (A-01) */
export const READ_TRIES = 3;
export const READ_PAUSE_MS = 300;
/**
 * A cache with `patient` (the company's data, store.tsx) is tried longer, ~8 s, before it starts empty (#926, review of #1037): a passing SQLITE_BUSY ends
 * meanwhile, and the store is not shown yet — nothing is changed on an empty base (the store writes whole values, so a
 * change made on the empty start could never be put onto the copy afterwards)
 */
export const CACHE_READ_TRIES = 7;
const pauseOf = (patient: boolean, i: number) => (patient ? Math.min(READ_PAUSE_MS * 2 ** (i - 1), 2000) : READ_PAUSE_MS * i);
/* ---------- #4363 (К1): another window of the same site wrote the key (web: two tabs, a tab and the home-screen app) ---------- */
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const isPlain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const idOf = (v: unknown): string | null => (isPlain(v) && typeof v.id === "string" && v.id ? v.id : null);
/** #4397: strings, none twice */
const isSet = (a: unknown[]) => a.every((x) => typeof x === "string") && new Set(a).size === a.length;
/** #4397: the fields that hold a set of ids or names (types.ts: tagIds, photoIds, assigneeIds, contactIds, addonIds, roles,
 *  licenses' classes, visitKinds, trades, skipped…) — an order there means nothing to the person */
export const SET_FIELD = /^(\w*Ids|roles|classes|visitKinds|trades|skipped)$/;
/** #4397: stored lists that are sets — the dismissed hints, a filter's people and trades (jobs) */
export const SET_KEY = /^octo\.hints\.|\.(people|trades)$/;
const byIds = (a: unknown[]) => a.every((x) => idOf(x) !== null) && new Set(a.map(idOf)).size === a.length;

/**
 * Three-way merge of what this window holds (`mine`) with what another window wrote (`theirs`), from what was on the
 * device when this window last read or wrote it (`base`). What I changed since `base` wins; everything else is theirs —
 * so neither window's change is lost (13.12: a measurement drawn in one tab was wiped by the other's next save). Lists of
 * records with an `id` merge record by record (my new ones kept, my removals kept, a record removed by them but changed
 * by me stays — nothing of the person's is dropped); plain objects merge field by field; anything else — mine when I
 * changed it, else theirs. Pure.
 */
export function mergeThree(
  base0: unknown,
  mine: unknown,
  theirs: unknown,
  /** #4367: a record of the top list they removed stays when I changed it — `changed` says what counts (the outbox: the
   *  op itself, never its tries or error — an op sent or taken back there never comes back by a refusal here) */
  changed: (base: unknown, mine: unknown) => boolean = (b, m) => !same(b, m),
  /** #4397: this value is a set (SET_FIELD — a field by its name; SET_KEY — a stored list by its key) */
  asSet = false,
): unknown {
  // no base (nothing known of the device): an empty record of the same kind — every field and record of mine is mine
  const base = base0 !== undefined ? base0 : isPlain(mine) && isPlain(theirs) ? {} : Array.isArray(mine) && Array.isArray(theirs) ? [] : undefined;
  if (base0 !== undefined && same(mine, base)) return theirs;
  if (same(theirs, base) || same(mine, theirs)) return mine;
  if (isPlain(base) && isPlain(mine) && isPlain(theirs)) {
    const out: Record<string, unknown> = {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      const v = k in mine ? (k in theirs ? mergeThree(base[k], mine[k], theirs[k], undefined, SET_FIELD.test(k)) : k in base && same(mine[k], base[k]) ? undefined : mine[k]) : k in base ? undefined : theirs[k];
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if (Array.isArray(base) && Array.isArray(mine) && Array.isArray(theirs) && byIds(mine) && byIds(theirs) && byIds(base)) {
    const b = new Map(base.map((x) => [idOf(x)!, x]));
    const m = new Map(mine.map((x) => [idOf(x)!, x]));
    const out: unknown[] = [];
    for (const t of theirs) {
      const id = idOf(t)!;
      if (!m.has(id)) {
        // I removed it: gone, unless they changed it meanwhile; never had it — theirs (new there)
        if (!b.has(id) || changed(b.get(id), t)) out.push(t);
        continue;
      }
      out.push(b.has(id) ? mergeThree(b.get(id), m.get(id), t) : m.get(id));
    }
    const there = new Set(theirs.map(idOf));
    // mine new since base (in my order); one they removed that I changed stays
    for (const x of mine) {
      const id = idOf(x)!;
      if (!there.has(id) && (!b.has(id) || changed(b.get(id), x))) out.push(x);
    }
    return out;
  }
  // #4397: a set of strings (tags, roles, dismissed hints, a filter's people — known by name: SET_FIELD, SET_KEY), none
  // twice: my list (or theirs, when only they reordered), without what either removed, the other's additions at the end —
  // neither window's change is lost
  // (before: mine whole, their additions gone). Any other list without ids — mine as before: a point [x, y], a range, an
  // ordered text has its place in the order (review of #4397 №1); objects without ids — #4424.
  if (asSet && Array.isArray(base) && Array.isArray(mine) && Array.isArray(theirs) && isSet(base) && isSet(mine) && isSet(theirs)) {
    const b = new Set<unknown>(base);
    const m = new Set<unknown>(mine);
    const t = new Set<unknown>(theirs);
    // the order: whose list leads — mine, unless only they moved what both still have (then theirs: a reorder there is a
    // change too — review of #4397 №2); the other's additions go at the end
    const common = (l: unknown[]) => l.filter((x) => b.has(x) && m.has(x) && t.has(x));
    const theyLead = same(common(mine), common(base)) && !same(common(theirs), common(base));
    const [lead, other] = theyLead ? [theirs, mine] : [mine, theirs];
    const led = new Set<unknown>(lead);
    // removed in either window: gone (made → removed never comes back)
    const out: unknown[] = lead.filter((x) => !(b.has(x) && (!m.has(x) || !t.has(x))));
    for (const x of other) if (!b.has(x) && !led.has(x)) out.push(x);
    return out;
  }
  return mine;
}

/** the same records, whatever their order in a list of records with ids (a merge that only reorders is not a change) */
const canon = (v: unknown): unknown =>
  Array.isArray(v)
    ? (byIds(v) ? [...v].sort((a, b) => (idOf(a)! < idOf(b)! ? -1 : 1)) : v).map(canon)
    : isPlain(v)
      ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])]))
      : v;
export const sameContent = (a: unknown, b: unknown) => a === b || JSON.stringify(canon(a)) === JSON.stringify(canon(b));

/** the web's localStorage — shared by every window of the site (two tabs, a tab and the home-screen app); none on the
 *  phone (one app, one window: AsyncStorage is not localStorage there) */
type WebStore = { getItem: (k: string) => string | null };
function webStore(): WebStore | null {
  const ls = (globalThis as { localStorage?: { getItem?: unknown } }).localStorage;
  return ls && typeof ls.getItem === "function" ? (ls as WebStore) : null;
}
const BAD = Symbol("unreadable");
/** what lies under `k` on the web right now (synchronous); `undefined` — not known (the phone, the browser refused) */
function readNow(k: string): string | null | undefined {
  const ls = webStore();
  if (!ls) return undefined;
  try {
    return ls.getItem(k);
  } catch {
    return undefined;
  }
}

/** the web: «another window wrote or removed this key» (`key` null — it cleared the storage). None on the phone. */
function onOtherWindowWrite(cb: (key: string | null) => void): () => void {
  const w = globalThis as { addEventListener?: (t: string, f: (e: { key: string | null; storageArea?: unknown }) => void) => void; removeEventListener?: (t: string, f: never) => void; localStorage?: unknown };
  if (typeof w.addEventListener !== "function" || !webStore()) return () => {};
  const f = (e: { key: string | null; storageArea?: unknown }) => {
    if (e.storageArea !== undefined && e.storageArea !== w.localStorage) return;
    cb(e.key);
  };
  w.addEventListener("storage", f);
  return () => w.removeEventListener?.("storage", f as never);
}

/** a setter's update, bound to the key it was meant for: an update for another key (a late answer for the company's
 *  cache once the hook holds «octo.db.v5») is dropped (19 §6.12) */
export function applyUpdate<T>(s: Slot<T>, next: T | ((prev: T) => T), forKey?: string): Slot<T> {
  if (forKey !== undefined && s.key !== forKey) return s;
  const value = typeof next === "function" ? (next as (p: T) => T)(s.value) : next;
  return s.readError ? { key: s.key, loaded: s.loaded, readError: s.readError, value } : { key: s.key, loaded: s.loaded, value };
}

/**
 * State that survives an app restart (offline-first: the phone keeps its copy).
 * Writes are debounced; the stored value is read whenever `key` changes (e.g. demo → a company's cache).
 * `ready` is false until the value for the current key is loaded, and nothing is written before that.
 * The setter takes an optional key: the update is applied only while the state still holds that key.
 * Unit-tested with its effects: test/persistHook.test.ts.
 */
export function usePersistentState<T>(
  key: string,
  initial: T | (() => T),
  /** `strict`: a stored value that is not JSON is an error, not «start fresh» — for what the phone has only there (the outbox) */
  opts?: {
    validate?: (v: T) => boolean;
    immediate?: boolean;
    strict?: boolean;
    /** a cache whose empty start would show an empty company: tried ~8 s before it starts empty (#926). Not for the
     *  theme, the language, filters: the providers wait for them one after the other (review of #1037, round 2) */
    patient?: boolean;
    /** nothing under `key` yet: an older key's value is taken if `ok` says it is this state's (#864: the person-less
     *  cloud cache of an older version — the same person's only), written under `key` at once (the old one stays) */
    adopt?: { from: string; ok: (v: T) => boolean };
    /** #4367: a `strict` key merged with another window's writes too (the outbox, the queue, the refused list — records
     *  with ids): only for a key whose sending is under the lock across windows (sendLock.ts), or both would send */
    shared?: boolean;
    /** #4367: another window's record merged in — `merge` applied right away to what the caller keeps outside the state
     *  (the store's outboxRef), so a whole value it sets afterwards never drops the other window's records */
    sync?: (merge: (v: T) => T) => void;
    /** #4367: passed to mergeThree — what counts as «changed here» for a record the other window removed */
    changed?: (base: unknown, mine: unknown) => boolean;
  },
) {
  const init = () => (typeof initial === "function" ? (initial as () => T)() : initial);
  const [state, setState] = useState<Slot<T>>(() => ({ key, value: init(), loaded: false }));
  const [writeFailed, setWriteFailed] = useState(false);
  const [readTry, setReadTry] = useState(0);
  const writer = useRef<Writer | null>(null);
  const strict = !!opts?.strict;
  /** #4367: merged with another window's writes (every non-strict key; a strict one only when `shared`) */
  const merges = !strict || !!opts?.shared;
  // read when it is used (the writer and the listeners are made once): `shared` may go off (the lock refused, sendLock.ts)
  const mergesRef = useRef(merges);
  mergesRef.current = merges;
  const syncRef = useRef(opts?.sync);
  syncRef.current = opts?.sync;
  const changedRef = useRef(opts?.changed);
  changedRef.current = opts?.changed;
  const merge3 = (b: unknown, m: unknown, t: unknown) => mergeThree(b, m, t, changedRef.current, SET_KEY.test(keyRef.current));
  /** #4363: what this window last KNEW to be on the device under the key — its read, its own write that landed, another
   *  window's write it heard. The base of every merge with another window (raw null: nothing there). */
  const known = useRef<{ key: string; value: unknown; raw: string | null } | null>(null);
  /** #4363: the base of the write still waiting when another window's write was heard (it was made before it) */
  const pendingBase = useRef<{ key: string; value: unknown; raw: string | null } | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  // `immediate`: written in the same turn — for small state the phone must not lose (the outbox); else after 250 ms
  if (!writer.current)
    writer.current = createWriter(
      (k, raw) => {
        // #4363: the web, right before the write — another window wrote the key since this window last knew it (its event
        // not here yet): merged first, so what it wrote is carried, not written over (crossed writes)
        const out = mergesRef.current ? rebase(k, raw) : raw;
        // removed by the other window (a sign-out) before its event came: nothing of it is written back
        if (out === null) return Promise.resolve();
        return AsyncStorage.setItem(k, out).then(() => {
          // a late write of the old key (the key changed meanwhile) says nothing of the new one; the phone keeps no base
          if (keyRef.current === k && webStore()) known.current = { key: k, value: JSON.parse(out), raw: out };
        });
      },
      opts?.immediate ? 0 : 250,
      deviceGeneration,
      (ok) => setWriteFailed(!ok),
    );
  // its copies are never removed for a cache's copy — known from the first render, before any copy runs, in every start
  // of the app (code-reviewer 2nd round №1: a set filled only by «Сохранить копию» was empty after a restart)
  if (strict) keptWhole.add(key);
  const patient = !strict && !!opts?.patient;
  /** the raw record a strict key could not parse: copied by «Сохранить копию и продолжить» */
  const broken = useRef<{ key: string; raw: string } | null>(null);
  useEffect(() => {
    const w = writer.current!;
    live.add(w);
    return () => {
      // unmounted: what waits is written now (a screen left within 250 ms of a change)
      w.flush();
      live.delete(w);
    };
  }, []);
  const validate = useRef(opts?.validate);
  validate.current = opts?.validate;
  const adopt = useRef(opts?.adopt);
  adopt.current = opts?.adopt;
  const initRef = useRef(init);
  initRef.current = init;
  const keyRef = useRef(key);
  keyRef.current = key;
  /** grows when this state is wiped: a read still running for it is dropped */
  const wiped = useRef(0);
  /** #1189: the key whose read failed — its record is copied before the first write over it */
  const copyBeforeWrite = useRef<string | null>(null);

  useEffect(() => {
    let alive = true;
    const w = wiped.current;
    writer.current!.keyChanged(key);
    // «Повторить»: the error stays on screen while the read is tried again (no blank screen)
    setState((s) => (s.key === key && s.readError ? { key, value: init(), loaded: false, readError: s.readError } : { key, value: init(), loaded: false }));
    // a failed read is tried again; when every try fails the state stays NOT loaded, so nothing is written over
    // what the device holds (A-01: the outbox was overwritten with [] after one failed read)
    const read = async (): Promise<string | null> => {
      for (let i = 1; ; i++) {
        try {
          const raw = await AsyncStorage.getItem(key);
          const a = adopt.current;
          if (raw != null || !a) return raw;
          // an older key's copy (#864): taken only when it is this state's, and stored under the new key first
          const old = await AsyncStorage.getItem(a.from);
          if (old == null) return null;
          try {
            const v = JSON.parse(old) as T;
            if ((validate.current && !validate.current(v)) || !a.ok(v)) return null;
          } catch {
            return null;
          }
          await AsyncStorage.setItem(key, old).catch(() => {});
          return old;
        } catch (e) {
          if (i >= (patient ? CACHE_READ_TRIES : READ_TRIES)) throw e;
          await new Promise((r) => setTimeout(r, pauseOf(patient, i)));
          if (!alive || w !== wiped.current) throw e;
        }
      }
    };
    const g = deviceGeneration();
    read()
      .then(async (raw) => {
        if (!alive || w !== wiped.current) return;
        // read now: no copy is owed before the first write (code-reviewer №7)
        if (copyBeforeWrite.current === key) copyBeforeWrite.current = null;
        let value = init();
        let fresh = false;
        if (raw != null) {
          try {
            const parsed = JSON.parse(raw) as T;
            if (!validate.current || validate.current(parsed)) value = parsed;
            else fresh = true;
          } catch {
            // the outbox (strict) is never started fresh: what it holds stays on the device, the store shows the error
            if (strict) {
              broken.current = { key, raw };
              return setState({ key, value: init(), loaded: false, readError: "corrupt" });
            }
            fresh = true;
          }
        }
        if (fresh) {
          // #1189: a cache that cannot be read as it is (not JSON, not of the expected shape) is copied before it is started
          // over; the copy refused (the device is full) — the empty start is not written over it until a real change
          const copied = await keepBrokenCopy(key, raw!, Date.now(), { gen: g });
          if (!alive || w !== wiped.current) return;
          if (!copied) {
            void noteStorageLoss(key, "unreadable record: no copy could be kept, started over", undefined, g);
            return setState({ key, value, loaded: true, forgotten: true });
          }
        }
        // #4363: the base of a merge with another window's write
        // nothing there (or unreadable): the base is the start this window holds — its untouched fields never go over
        // another window's (review 14.12 №3)
        if (webStore()) known.current = { key, value, raw: raw ?? null };
        setState({ key, value, loaded: true });
      })
      .catch(() => {
        if (!alive || w !== wiped.current) return;
        // what the phone has only here (strict) waits for «Повторить»; a cache (the server's copy, the demo, a role)
        // starts fresh as before — a cache the device can never read (Android: a row over 2 MB) must not lock the app
        // for good (review of #910, second round №2)
        // — but its empty start is never written over the copy the device may still hold (#926: one SQLITE_BUSY without
        // the network wiped the company's data until the network came back): only the next real change is
        // #1189: before the first write over it, the record is read once more and copied (a passing SQLITE_BUSY)
        if (!strict) copyBeforeWrite.current = key;
        setState(strict ? { key, value: init(), loaded: false, readError: "read" } : { key, value: init(), loaded: true, forgotten: true });
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, readTry]);

  useEffect(
    () =>
      onDeviceForgotten((isWiped) => {
        const k = keyRef.current;
        if (!isWiped(k)) return;
        wiped.current += 1;
        writer.current!.forget();
        if (known.current?.key === k) known.current = { key: k, value: initRef.current(), raw: null };
        pendingBase.current = null;
        setWriteFailed(false);
        // what could not be read is not «forgotten» into an empty value the store could write over the device (the
        // outbox keeps other people's ops): it stays not loaded until «Повторить» reads what is left
        setState((s) => (s.readError ? { key: k, value: initRef.current(), loaded: false, readError: s.readError } : { key: k, value: initRef.current(), loaded: true, forgotten: true }));
      }),
    [],
  );

  // #4363 (К1): another window of this site wrote the key (web: a second tab, a tab and the home-screen app). Each window
  // held its whole record and wrote it whole: the last write won (13.12: a measurement drawn in one tab was gone after
  // the other tab's save). Now its record is merged with this window's (mergeThree), from what this window last KNEW to
  // be on the device (`known`: its read, its own write that landed, a write it heard) — so a change made after hearing
  // the other window's is a change, not a conflict (review 14.12: a base without this window's own writes undid the
  // other window's later edit and the two wrote at each other forever). Two writes that crossed (the other wrote before
  // this window's event came) are merged right before the write (`rebase`). The event says only «it changed»: what lies
  // there NOW is taken (an old event never undoes a newer write). Every change is still written (no «the device already
  // holds it» shortcut — 13.12: it lost a write waiting its 250 ms, the leads chip, and hid a refused write, A-02); the
  // same value written again wakes no window (HTML), so the windows go quiet. Not for `strict` keys (the outbox, the
  // queue): both windows would send the same ops — their merge comes with a lock on sending (#4367).
  function rebase(k: string, raw: string): string | null {
    const pb = pendingBase.current;
    pendingBase.current = null;
    const kn = pb?.key === k ? pb : known.current;
    const cur = readNow(k);
    if (!kn || kn.key !== k || cur === undefined || cur === kn.raw || cur === raw) return raw;
    if (cur === null) {
      if (kn.raw === null) return raw; // nothing was there: the first write
      droppedElsewhere(k);
      return null;
    }
    const theirs = parseOk(cur);
    if (theirs === BAD) return raw;
    const base = kn.value;
    const merged = merge3(base, JSON.parse(raw), theirs);
    // what is on screen gets the other window's records too (its next write is the same: no event)
    const st = stateRef.current;
    if (st.key === k && st.loaded && !st.readError && !st.forgotten) syncRef.current?.((v) => mergedWith(base, v, theirs));
    setState((s) => {
      if (s.key !== k || !s.loaded || s.readError || s.forgotten) return s;
      return { key: k, value: mergedWith(base, s.value, theirs), loaded: true };
    });
    return JSON.stringify(sameContent(merged, theirs) ? theirs : merged);
  }
  /** removed by the other window (a sign-out, a deleted account, a wipe): this window keeps none of it — nothing of the
   *  old person is written back from here; its next real change starts from the empty start */
  function droppedElsewhere(k: string) {
    known.current = { key: k, value: initRef.current(), raw: null };
    pendingBase.current = null;
    writer.current!.forgetKeys((x) => x === k);
    const st = stateRef.current;
    if (st.key === k && !st.readError) syncRef.current?.(() => initRef.current());
    setState((s) => (s.key !== k || s.readError ? s : { key: k, value: initRef.current(), loaded: true, forgotten: true }));
  }
  /** mine with theirs merged from `base`; theirs itself when they are the same records (no write back, no ping-pong) */
  function mergedWith(base: unknown, mine: T, theirs: unknown): T {
    const m = merge3(base, mine, theirs) as T;
    return sameContent(m, theirs) ? (theirs as T) : m;
  }
  function parseOk(raw: string): unknown {
    try {
      const v = JSON.parse(raw) as T;
      return validate.current && !validate.current(v) ? BAD : v;
    } catch {
      return BAD;
    }
  }
  /** what lies under `k` now, written by another window since this window last knew it, is merged in (its event, or
   *  `pull` — the event may not be here yet) */
  function takeTheirs(k: string) {
    const kn = known.current;
    if (!kn || kn.key !== k) return; // not read yet: its read gets what is on the device
    const cur = readNow(k);
    if (cur === undefined || cur === kn.raw) return;
    if (cur === null) return droppedElsewhere(k);
    // a wiped, not-loaded or unread state takes nothing in (a wiped person's records never come back into it); its
    // base stays, so its next real change is merged with what lies there then (rebase), never written over it
    const st = stateRef.current;
    if (st.key !== k || !st.loaded || st.readError || st.forgotten) return;
    const theirs = parseOk(cur);
    if (theirs === BAD) return; // not readable: this window keeps its own (its next write is as before)
    const base = kn.value;
    // a write of this window still waiting was made on the old base: it keeps that base (pendingBase), so right before
    // it is written it is merged with what lies there from it (rebase) — never written over theirs (review 14.12: the
    // tab closed before the merge rendered lost the other's measurement). The next events merge from what was heard.
    if (writer.current!.waiting(k) && pendingBase.current?.key !== k) pendingBase.current = kn;
    known.current = { key: k, value: theirs, raw: cur };
    syncRef.current?.((v) => mergedWith(base, v, theirs));
    setState((s) => {
      // a wiped or not-loaded state stays as it is (a wiped person's records never come back into it)
      if (s.key !== k || !s.loaded || s.readError || s.forgotten) return s;
      return { key: k, value: mergedWith(base, s.value, theirs), loaded: true };
    });
  }
  useEffect(
    () =>
      onOtherWindowWrite((changed) => {
        const k = keyRef.current;
        if (!mergesRef.current || (changed !== null && changed !== k)) return;
        takeTheirs(k);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const ready = state.loaded && state.key === key;
  useEffect(() => {
    if (!ready || state.forgotten) return;
    const k = state.key;
    const raw = JSON.stringify(state.value);
    // #1189: the first write after a failed read — what the device holds is read once more and copied first; the writes
    // after it wait for the copy (in order). Read again failed: written all the same (the app must not lock, #910/#926)
    // and the loss is noted (the key, when) so it can be found later
    // The writes go to the writer at once (a key change, a flush and the app leaving see them — code-reviewer №2); only
    // the device's write waits for the copy. A wipe during it: neither the copy nor the write lands (№1)
    if (copyBeforeWrite.current === k) {
      copyBeforeWrite.current = null;
      const g = deviceGeneration();
      const at = Date.now();
      writer.current!.hold(() =>
        AsyncStorage.getItem(k).then(
          async (old) => {
            if (old == null || old === raw || g !== deviceGeneration()) return;
            // the person's records, as the device held them: found later by the log (code-reviewer №5)
            // the log is not waited for: the write waits for the copy only
            if (await keepBrokenCopy(k, old, at, { gen: g })) void noteStorageLoss(k, `written over after a failed read: the record before is kept at ${brokenKeyOf(k, at)}`, undefined, g);
            else void noteStorageLoss(k, "written over after a failed read: no copy could be kept", undefined, g);
          },
          () => void noteStorageLoss(k, "written over after a failed read: read again failed, no copy", undefined, g),
        ),
      );
    }
    // #4363: this value is made on what this window knows now — the base kept for the write it replaces is done with
    if (pendingBase.current?.key === k) pendingBase.current = null;
    writer.current!.schedule(k, raw);
  }, [state, ready]);

  const setValue = useCallback(
    (next: T | ((prev: T) => T), forKey?: string) => setState((s) => applyUpdate(s, next, forKey)),
    [],
  );
  const retry = useCallback(() => setReadTry((n) => n + 1), []);
  const salvage = useCallback(() => {
    const b = broken.current;
    const k = keyRef.current;
    if (!b || b.key !== k) return;
    const w = wiped.current;
    // the copy first: the broken record is overwritten only once its copy is on the device
    keepBrokenCopy(k, b.raw, Date.now(), { whole: true }).then(
      (ok) => {
        if (!ok) return setWriteFailed(true);
        if (w !== wiped.current || keyRef.current !== k || broken.current !== b) return;
        broken.current = null;
        setState((s) => (s.key === k && s.readError === "corrupt" ? { key: k, value: initRef.current(), loaded: true } : s));
      },
      () => setWriteFailed(true),
    );
  }, []);
  const readError = state.key === key ? (state.readError ?? null) : null;
  const health: StorageHealth = { readError, writeFailed, retry, salvage: readError === "corrupt" ? salvage : null };
  /** #4367 (`shared`): the window that sends — under the lock across windows — reads the device first and writes its
   *  record before it lets the lock go (the next window must find the ops sent here gone) */
  const tabs = useRef<SharedTabs<T>>({
    landed: () => {
      writer.current!.flush();
      return writer.current!.idle();
    },
    pull: () => {
      if (mergesRef.current) takeTheirs(keyRef.current);
    },
    commit: (v) => {
      const k = keyRef.current;
      const s = stateRef.current;
      // not loaded, unread, or a read still owed a copy (#1189): the state's own write comes in turn — nothing now
      // forgotten (wiped here or removed by another window): nothing of it is written back until a real change
      if (s.key !== k || !s.loaded || s.readError || s.forgotten || copyBeforeWrite.current === k) return Promise.resolve(true);
      // the same as the state holds: its own write is done or under way — nothing more (no write each round, review №Ж2)
      if (same(v, s.value) && !writer.current!.waiting(k)) return writer.current!.idle();
      if (pendingBase.current?.key === k) pendingBase.current = null;
      setState((x) => applyUpdate(x, v, k));
      writer.current!.schedule(k, JSON.stringify(v));
      writer.current!.flush();
      return writer.current!.idle();
    },
  }).current;
  return [state.value, setValue, ready, health, tabs] as const;
}

/** the day the demo was seeded: the demo company's calendar day (its «today» is built from its midnight, seed.ts —
 *  docs/specs/03 П4b). Only a mark of when it was made: the demo is never reseeded by itself at midnight (#1182 — the
 *  founder's demo records were lost so); it starts over only by «Сбросить тестовые данные» */
export const todayKey = demoToday;
