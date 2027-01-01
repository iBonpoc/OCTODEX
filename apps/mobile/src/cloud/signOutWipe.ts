/**
 * #1633: a sign-out leaves no copy of the person's company on the phone. What goes: the person's cloud caches
 * (`octo.cloud.v1.<company>.<me>`, the older person-less `octo.cloud.v1.<company>` whose «me» is theirs) and their kept
 * copies (`octo.broken.<key>.<time>`, #1189) — the server has the company, the next sign-in loads it again.
 * The person's estimate drafts (`octo.drafts.v1.<company>.<me>`, #1662: the client's data is in them) go only when the
 * person said so: «Выйти и стереть» in the sign-out window (countUnsentDrafts — its «Не отправлено: N») sets the mark
 * SIGNOUT_DRAFTS_KEY. Any other sign-out (another device, an expired session, a removal from the company) asks nothing,
 * so the drafts stay (the director's review of #1689).
 * Of a company the server says the person is no longer in, the drafts and the refused changes go too (#5387, wipeLeftCompanies): they are
 * the company's.
 * The person's refused changes (#5152, outboxRejected.ts) go by the same choice and only by it — the ones the window counted: a change
 * refused after the question stays. Other people's stay.
 * The items the person went to from an estimate (`octo.trips.v1.<company>.<me>`, #5569: the company's costs are in them) go as the caches do.
 * The list of the person's companies kept for a start without the network (#5370, savedCompanies.ts) goes too.
 * What stays (rule 6, nothing only the phone has is lost): the outbox (only its owner sends it, outboxOwner.ts), the demo (and its drafts) — and a cache that still holds what only the phone knows: a
 * photo or a receipt the cloud refused (its file here and why, photoUpload.ts keepPhotoLocal / keepReceiptLocal: «Повторить»
 * needs them; #1659). Account deletion wipes more (deleteAccount.ts).
 * The mark goes first (before the sign-out): an app killed anywhere after it wipes on the next start — never the
 * caches of the person signed in then. A person signed in again meanwhile stops the wipe (their cache is live).
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { CLOUD_CACHE_PREFIX } from "@/data/cacheKey";
import { forgetRejected, OUTBOX_KEY, parseOutbox, REJECTED_KEY } from "@/data/outboxOwner";
import { cardsWaiting, withoutCards, withWaiting } from "@/data/refusedHandover";
import { parseRejected, REJECTED_KEEP_MS, freshRejected, rejectedAfterErase, waitsInQueue, type RejectedOp } from "@/data/outboxRejected";
import { BROKEN_PREFIX, forgetPendingWrites } from "@/data/persist";
import { savedCompaniesKey } from "./savedCompanies";
import { sweepSoon } from "@/data/localFiles";
import { TRIPS_PREFIX } from "@/features/estimate/catalogTrips";
import { THUMBTACK_PREFIX } from "@/features/thumbtackKey";
import { DRAFT_DAYS, DRAFTS_PREFIX, draftWorthKeeping, isEditCtx, type EstimateDraft } from "@/features/estimateDraft";

/** the mark of a sign-out wipe not finished: the person's id */
export const SIGNOUT_WIPE_KEY = "octo.signoutWipe.v1";
/** #1662: the person chose «Выйти и стереть» — their drafts go with the wipe (the person's id) */
export const SIGNOUT_DRAFTS_KEY = "octo.signoutDrafts.v1";
/** #5152: when they were asked (ms): their refused changes up to then go with the drafts */
export const SIGNOUT_CARDS_KEY = "octo.signoutCards.v1";

/** a cache key of `me` (this version's) — or an older person-less one (`legacy`: whose is read from the record) */
function cacheOf(k: string, me: string, gone: (companyId: string) => boolean, drafts: boolean): "mine" | "legacy" | null {
  // #1662: my drafts of the company (`<company>.<me>`) — only when the person chose to wipe them; never the demo's
  if (k.startsWith(DRAFTS_PREFIX)) return drafts && draftsCompany(k, me) !== null && gone(draftsCompany(k, me)!) ? "mine" : null;
  if (k.startsWith(TRIPS_PREFIX) || k.startsWith(THUMBTACK_PREFIX)) {
    const company = companyOf(k, k.startsWith(TRIPS_PREFIX) ? TRIPS_PREFIX : THUMBTACK_PREFIX, me);
    return company !== null && gone(company) ? "mine" : null;
  }
  if (!k.startsWith(CLOUD_CACHE_PREFIX) || k === REJECTED_KEY) return null;
  const rest = k.slice(CLOUD_CACHE_PREFIX.length);
  const dot = rest.indexOf(".");
  if (dot < 0) return rest && gone(rest) ? "legacy" : null;
  return rest.slice(dot + 1) === me && gone(rest.slice(0, dot)) ? "mine" : null;
}

/** the company of `me`'s drafts key (`octo.drafts.v1.<company>.<me>`); null — not mine, or the demo's */
const draftsCompany = (k: string, me: string) => companyOf(k, DRAFTS_PREFIX, me);
function companyOf(k: string, prefix: string, me: string): string | null {
  const rest = k.slice(prefix.length);
  const dot = rest.indexOf(".");
  return dot > 0 && rest.slice(dot + 1) === me ? rest.slice(0, dot) : null;
}

/**
 * #1662: how many of `me`'s estimate drafts are not saved (in every company — the sign-out takes them all): a fresh one
 * with a line or a title (estimateDraft.ts findDraft: a saved estimate takes its draft out). Never throws: a draft list
 * that cannot be read counts as one (asked rather than wiped silently).
 */
export async function countUnsentDrafts(
  me: string,
  s: WipeStore = deviceStore,
  now = Date.now(),
  /** an estimate already saved (its draft is not «unsent»: findDraft leaves it out the same way) */
  saved: (estimateId: string) => boolean = () => false,
  /** #2381 Ж1: an edit of an estimate deleted on another phone (only what the caller KNOWS: this company, its store loaded) — not asked */
  orphan: (draftsKey: string, estimateId: string) => boolean = () => false,
): Promise<number> {
  let n = 0;
  try {
    for (const k of await s.getAllKeys()) {
      if (!k.startsWith(DRAFTS_PREFIX) || draftsCompany(k, me) === null) continue;
      try {
        const list = JSON.parse((await s.getItem(k)) ?? "[]") as EstimateDraft[];
        // #2381 Б2: the edits of a saved estimate (edit|<id>) are unsent whatever their age and though the estimate is saved —
        // asked about, never wiped silently; a new estimate's draft — fresh, worth keeping and not saved yet, as before
        n += Array.isArray(list) ? list.filter((d) => (isEditCtx(d.ctx) ? draftWorthKeeping(d) && !orphan(k, d.estimateId) : now - Date.parse(d.at) < DRAFT_DAYS * 86_400_000 && draftWorthKeeping(d) && !saved(d.estimateId))).length : 1;
      } catch {
        n += 1;
      }
    }
  } catch {
    return n;
  }
  return n;
}

/** #5152: how many of `me`'s refused changes the sign-out would erase (in every company; an older one is hidden already). Each is something
 *  the person did and the server does not have; a card of changes still waiting in the queue is not one. null — not read. Never throws */
export async function countRejected(me: string, s: WipeStore = deviceStore, now = Date.now()): Promise<number | null> {
  try {
    // #5387: and the ones still in the queue: the list on the device has not taken them yet
    const list: readonly RejectedOp[] = withWaiting(parseRejected(await s.getItem(REJECTED_KEY)), cardsWaiting(parseOutbox(await s.getItem(OUTBOX_KEY))));
    return freshRejected(list, now).filter((r) => (!r.owner || r.owner.userId === me) && !waitsInQueue(r)).length + (await myRejectedCopies(s, me)).length; // an unreadable list — one, as drafts are
  } catch {
    return null;
  }
}

/**
 * the keys of `me`'s caches and their copies; `legacy` — older person-less ones (and their copies): whose is read (pure).
 * `gone` — which companies (A2: only those the person is no longer in; the sign-out: every one); `drafts` — the person's
 * estimate drafts too (only after «Выйти и стереть»)
 */
export function signOutKeys(
  keys: readonly string[],
  me: string,
  gone: (companyId: string) => boolean = () => true,
  drafts = false,
): { mine: string[]; legacy: string[] } {
  const mine: string[] = [];
  const legacy: string[] = [];
  for (const k of keys) {
    const src = k.startsWith(BROKEN_PREFIX) ? k.slice(BROKEN_PREFIX.length, k.lastIndexOf(".")) : k;
    const c = cacheOf(src, me, gone, drafts);
    if (c === "mine") mine.push(k);
    else if (c === "legacy") legacy.push(k);
  }
  return { mine, legacy };
}

interface CacheRecord {
  db?: {
    me?: string;
    visits?: { photos?: { upload?: unknown }[] }[];
    expenses?: { receiptFailed?: unknown }[];
    /** a measurement's photo (a module file) the cloud refused (#1441) */
    files?: { upload?: unknown }[];
  };
}
/** what only this phone has in a cache: a refused photo, a module file's refused photo or a receipt (pure) */
export function holdsLocalOnly(r: CacheRecord): boolean {
  const d = r.db;
  return !!(d?.visits?.some((v) => v.photos?.some((p) => p.upload)) || d?.expenses?.some((x) => x.receiptFailed) || d?.files?.some((f) => f.upload));
}

export interface WipeStore {
  getAllKeys: () => Promise<readonly string[]>;
  getItem: (k: string) => Promise<string | null>;
  setItem: (k: string, v: string) => Promise<void>;
  removeItem: (k: string) => Promise<void>;
  multiRemove: (ks: string[]) => Promise<void>;
}
const deviceStore = AsyncStorage as unknown as WipeStore;

/** one pass: what waits to be written is dropped, then the keys go. Returns how many of `me`'s keys were found */
async function pass(s: WipeStore, me: string, companies?: (companyId: string) => boolean, drafts = false): Promise<number> {
  const keys = await s.getAllKeys();
  const { mine, legacy } = signOutKeys(keys, me, companies, drafts);
  const gone: string[] = [];
  for (const k of [...mine, ...legacy]) {
    let rec: CacheRecord | null = null;
    try {
      const raw = await s.getItem(k);
      rec = raw == null ? null : (JSON.parse(raw) as CacheRecord);
    } catch {
      rec = null; // not read (or not JSON): mine goes (the server has it), a person-less one stays — whose is not known
    }
    if (legacy.includes(k) && rec?.db?.me !== me) continue;
    if (rec && holdsLocalOnly(rec)) continue;
    gone.push(k);
  }
  // #5370: the whole sign-out (not «left one company») takes the person's list of companies too
  if (!companies && keys.includes(savedCompaniesKey(me))) gone.push(savedCompaniesKey(me));
  const set = new Set(gone);
  forgetPendingWrites((k) => set.has(k));
  if (gone.length) await s.multiRemove(gone);
  return gone.length + (drafts ? await dropRejected(s, me) : 0);
}

/** #5152: `me`'s refused changes up to `until` leave the open app, then the device; a record that cannot be read stays as it is. Returns how
 *  many were found on the device */
async function dropRejected(s: WipeStore, me: string): Promise<number> {
  const until = Number(await s.getItem(SIGNOUT_CARDS_KEY));
  return until > 0 ? eraseRejected(s, me, until) : 0;
}
async function eraseRejected(s: WipeStore, me: string, until: number, companies?: ReadonlySet<string>): Promise<number> {
  const open = forgetRejected(me, until, companies);
  // #5387: the ones still in the queue first; the changes that wait there stay, and an untouched queue is not written
  // (an open app writes its queue itself: from here a change it queues meanwhile could be written over)
  const queue = parseOutbox(await s.getItem(OUTBOX_KEY));
  const left = withoutCards(queue, (c) => !rejectedAfterErase([c], me, until, companies).length);
  const waited = cardsWaiting(queue).length - cardsWaiting(left).length;
  // written empty, never removed: an open window takes a removed queue for a wipe and drops the changes it holds
  if (waited && !open) await s.setItem(OUTBOX_KEY, JSON.stringify(left));
  const list = parseRejected(await s.getItem(REJECTED_KEY));
  const kept = rejectedAfterErase(list, me, until, companies);
  if (kept.length !== list.length) await (kept.length ? s.setItem(REJECTED_KEY, JSON.stringify(kept)) : s.removeItem(REJECTED_KEY));
  if (waited || kept.length !== list.length) forgetRejected(me, until, companies); // a store that mounted meanwhile read the list from before
  return waited + list.length - kept.length + (await dropRejectedCopies(s, me, until, companies));
}

/** #5387: the kept copies of an unreadable list that name `me` and nobody else, the companies in each and its latest refusal (seen only by
 *  what is written in it). One that cannot be read, names nobody, or is cut in the middle of an owner may be another person's: left out */
async function myRejectedCopies(s: WipeStore, me: string): Promise<{ key: string; companies: string[]; last: number }[]> {
  const out: { key: string; companies: string[]; last: number }[] = [];
  for (const key of (await s.getAllKeys()).filter((x) => x.startsWith(`${BROKEN_PREFIX}${REJECTED_KEY}.`))) {
    const raw = await s.getItem(key).catch(() => null);
    if (raw === null) continue;
    const users = [...raw.matchAll(/"userId"(?:\s*:\s*"([^"]*)")?/g)].map((m) => m[1]);
    if (!users.length || !users.every((u) => u === me) || [...raw.matchAll(/"owner"/g)].length > users.length) continue;
    const times = [...raw.matchAll(/"at"\s*:\s*"([^"]*)"/g)].map((m) => Date.parse(m[1]!)).filter((n) => !Number.isNaN(n));
    out.push({ key, companies: [...raw.matchAll(/"companyId"\s*:\s*"([^"]*)"/g)].map((m) => m[1]!), last: Math.max(0, ...times) });
  }
  return out;
}
/** as the list itself: one with a refusal after the question stays; with `companies` — one that names another company, or none, too */
async function dropRejectedCopies(s: WipeStore, me: string, until: number, companies?: ReadonlySet<string>): Promise<number> {
  const gone = (await myRejectedCopies(s, me))
    .filter((x) => x.last <= until && (!companies || (x.companies.length > 0 && x.companies.every((c) => companies.has(c)))))
    .map((x) => x.key);
  if (gone.length) await s.multiRemove(gone);
  return gone.length;
}

/** #5152: the kept copies of an unreadable list of refused changes (persist.ts brokenKeyOf) go after the list's own 30 days */
async function dropOldRejectedCopies(s: WipeStore, now: number): Promise<void> {
  const from = `${BROKEN_PREFIX}${REJECTED_KEY}.`;
  const old = (await s.getAllKeys()).filter((k) => k.startsWith(from) && now - Number(k.slice(from.length)) >= REJECTED_KEEP_MS);
  if (old.length) await s.multiRemove(old);
}

export interface WipeOpts {
  /** who is signed in now (the app's own state): the wipe stops if it is `me` again */
  signedIn: () => string | null;
  s?: WipeStore;
  pauseMs?: number;
}
/**
 * The wipe of `me`'s caches after the sign-out. Repeated until a pass finds nothing (≤ 4): a write of the cache under
 * way when the session went (the store writes the old key once it switches to the demo, persist.ts keyChanged) lands
 * between them. Never throws; anything left keeps the mark for the next start.
 */
export async function wipeAfterSignOut(me: string, o: WipeOpts): Promise<void> {
  const s = o.s ?? deviceStore;
  const pause = o.pauseMs ?? 1000;
  try {
    await s.setItem(SIGNOUT_WIPE_KEY, me);
    const drafts = (await s.getItem(SIGNOUT_DRAFTS_KEY).catch(() => null)) === me;
    for (let i = 0; i < 4; i++) {
      if (o.signedIn() === me) return void (await dropMarks(s));
      const found = await pass(s, me, undefined, drafts);
      // #1659: the caches are gone — the photo and receipt files they named go with the next sweep
      if (i > 0 && found === 0) return void (await dropMarks(s), sweepSoon());
      await new Promise((r) => setTimeout(r, pause));
    }
  } catch {
    // the mark stays: wipeSignOutIfPending repeats it
  }
}

/** the wipe is over: its mark and the drafts mark go (the drafts mark last: a crash between keeps the question answered) */
async function dropMarks(s: WipeStore): Promise<void> {
  await s.removeItem(SIGNOUT_WIPE_KEY);
  await s.removeItem(SIGNOUT_CARDS_KEY);
  await s.removeItem(SIGNOUT_DRAFTS_KEY);
}

/** on start: a sign-out wipe that did not finish is repeated — never while that person is signed in (their cache is live) */
export async function wipeSignOutIfPending(signedIn: string | null, s: WipeStore = deviceStore): Promise<void> {
  await dropOldRejectedCopies(s, Date.now()).catch(() => {});
  try {
    const me = await s.getItem(SIGNOUT_WIPE_KEY);
    if (!me) return;
    const drafts = (await s.getItem(SIGNOUT_DRAFTS_KEY)) === me;
    if (me !== signedIn) await pass(s, me, undefined, drafts);
    await dropMarks(s);
    sweepSoon();
  } catch {
    // tried again on the next start
  }
}

/** the same person signed in again: their mark goes (a later start must not wipe a cache they never left) */
export async function forgetSignOutMark(uid: string, s: WipeStore = deviceStore): Promise<void> {
  try {
    if ((await s.getItem(SIGNOUT_WIPE_KEY)) === uid) await s.removeItem(SIGNOUT_WIPE_KEY);
    if ((await s.getItem(SIGNOUT_DRAFTS_KEY)) === uid) {
      await s.removeItem(SIGNOUT_CARDS_KEY);
      await s.removeItem(SIGNOUT_DRAFTS_KEY);
    }
  } catch {
    // kept: the next start sees this person signed in and only takes the mark away
  }
}

export interface LeftOpts {
  /** who is signed in now (the app's own state): the wipe stops if it is not `me` any more */
  signedIn: () => string | null;
  /** the companies `me` is in now (the newest confirmed answer): never wiped — read on every pass (back in meanwhile) */
  active: () => ReadonlySet<string>;
  /** #5387: of these companies, the ones the server SAYS the person is not in (his own row there, switched off or deleted). An empty list
   *  of memberships is not that: it may be a request sent without the sign-in. Throws or says nothing — nothing more is erased */
  left?: (companyIds: string[]) => Promise<ReadonlySet<string>>;
  s?: WipeStore;
  pauseMs?: number;
}

/** #5387: `me`'s drafts (and their kept copies) by company */
async function draftKeys(s: WipeStore, me: string): Promise<{ key: string; company: string }[]> {
  return (await s.getAllKeys()).flatMap((key) => {
    const src = key.startsWith(BROKEN_PREFIX) ? key.slice(BROKEN_PREFIX.length, key.lastIndexOf(".")) : key;
    const company = src.startsWith(DRAFTS_PREFIX) ? draftsCompany(src, me) : null;
    return company === null ? [] : [{ key, company }];
  });
}
/** #5387: the companies `me` is not in by the last answer that still have his drafts or refused changes here. Only the phone has these, so the
 *  server is asked about each before they go */
async function onlyHere(s: WipeStore, me: string, gone: (companyId: string) => boolean): Promise<string[]> {
  const cards = [...parseRejected(await s.getItem(REJECTED_KEY)), ...cardsWaiting(parseOutbox(await s.getItem(OUTBOX_KEY)))];
  const ids = [...(await draftKeys(s, me)).map((x) => x.company), ...cards.flatMap((r) => (r.owner?.userId === me ? [r.owner.companyId] : []))];
  // real ids only: one broken in the copy would fail the question about all of them
  const copies = (await myRejectedCopies(s, me)).flatMap((x) => x.companies.filter((c) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(c)));
  return [...new Set([...ids, ...copies])].filter(gone);
}
async function dropLeft(s: WipeStore, me: string, companies: ReadonlySet<string>): Promise<number> {
  if (!companies.size) return 0;
  const keys = (await draftKeys(s, me)).filter((x) => companies.has(x.company)).map((x) => x.key);
  forgetPendingWrites((k) => keys.includes(k));
  if (keys.length) await s.multiRemove(keys);
  return keys.length + (await eraseRejected(s, me, Date.now(), companies));
}
/**
 * #1633 A2: a confirmed answer of the memberships — `me`'s caches (and their copies, the person-less one whose «me» is
 * theirs) of every company they are no longer in leave the phone; what only the phone has stays (holdsLocalOnly). Read
 * from the device, not from what the app knew before: a removal while the app was closed is wiped on the next start too.
 * The company the person just left may still be written once by the store switching away (persist.ts keyChanged): passes
 * repeat until one finds nothing (≤ 4). The open company is always active, so its cache is never touched. Never throws:
 * anything left goes with the next confirmed answer.
 * #5387: the drafts and the refused changes of such a company go too, but only the phone has them: only after `left` says so.
 */
export async function wipeLeftCompanies(me: string, o: LeftOpts): Promise<void> {
  const s = o.s ?? deviceStore;
  const pause = o.pauseMs ?? 1000;
  const gone = (c: string) => !o.active().has(c);
  let total = 0;
  try {
    const ask = o.left && o.signedIn() === me ? await onlyHere(s, me, gone) : [];
    const said = ask.length ? await o.left!(ask).catch(() => new Set<string>()) : new Set<string>();
    for (let i = 0; i < 4; i++) {
      if (o.signedIn() !== me) return;
      // back in the company meanwhile: read on every pass, as `gone`
      const found = (await pass(s, me, gone)) + (await dropLeft(s, me, new Set(ask.filter((c) => said.has(c) && gone(c)))));
      // the second pass at least: the store's last write of a company just left lands after the first
      total += found;
      // #1659: caches went — the photo files only they named go with the next sweep
      if (i > 0 && found === 0) return void (total > 0 && sweepSoon());
      await new Promise((r) => setTimeout(r, pause));
    }
  } catch {
    // the next confirmed answer tries again
  }
}

/** what the sign-out needs of the auth client (supabase.auth) */
export interface SignOutAuth {
  getSession: () => Promise<{ data: { session: { user: { id: string } } | null } }>;
  signOut: (o?: { scope: "global" | "local" | "others" }) => Promise<{ error: unknown }>;
}
/**
 * The sign-out (#1633). `me` — the person signed in by the app's own state. The mark goes first; offline the global
 * sign-out may fail — the phone forgets the session all the same (scope local). `between` runs once the sign-out is
 * asked (the app forgets the memberships). The wipe itself follows the «signed out» event (auth.tsx), the same for a
 * sign-out on another tab or from another device; a session still on the phone gets no event, and the next start
 * takes the mark away (the person is signed in).
 */
export async function signOutAndMark(
  auth: SignOutAuth,
  me: string | null,
  between: () => void,
  s: WipeStore = deviceStore,
  /** #1662: «Выйти и стереть» — the person's drafts go too, and their refused changes up to `askedAt` (#5152); otherwise they stay */
  o: { wipeDrafts?: boolean; askedAt?: number } = {},
): Promise<void> {
  await s.removeItem(SIGNOUT_CARDS_KEY).catch(() => {});
  if (me && o.wipeDrafts) {
    if (o.askedAt) await s.setItem(SIGNOUT_CARDS_KEY, String(o.askedAt)).catch(() => {});
    await s.setItem(SIGNOUT_DRAFTS_KEY, me).catch(() => {});
  } else await s.removeItem(SIGNOUT_DRAFTS_KEY).catch(() => {});
  if (me) await s.setItem(SIGNOUT_WIPE_KEY, me).catch(() => {});
  const { error } = await auth.signOut().catch((e: unknown) => ({ error: e }));
  if (error) await auth.signOut({ scope: "local" }).catch(() => ({ error: null }));
  between();
}
