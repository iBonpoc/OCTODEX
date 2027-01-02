/**
 * Whose op is it (review #231, 19 §6.12). The outbox key is one for the phone: each op carries its owner, the signed-in
 * person sends, counts and undoes only theirs; another person's wait for them and are never lost — also when someone
 * else deletes their account on this phone. Pure (no React): test/storeSync.test.ts, test/accountCloud.test.ts.
 */
import type { OutboxItem } from "@/cloud/ops";
import { queuedPhotoIds } from "./photoQueue";
import { isDeviceKey } from "@/features/deleteAccount";

export const OUTBOX_KEY = "octo.outbox.v1";
export interface Owner {
  userId: string;
  companyId: string;
}
/**
 * An outbox op with whose it is, and how the server has been answering it (docs/specs/23 §3; optional — older
 * versions neither write nor need them and keep them when they copy an item): `failSince` — the first «not now» of the
 * server for this op in a row, `fails` — how many, `stuck` — shown as «не отправлено: сервер отвечает ошибкой».
 */
export type OwnedItem = OutboxItem & {
  owner?: Owner;
  failSince?: string;
  fails?: number;
  stuck?: true;
  /**
   * the ids the op makes on the server, decided when it was queued for an upsert that cannot tell by itself (an id not on
   * the phone before it — outboxDeps.madeOnQueue); none: by its kind (outboxDeps.CREATES). Older versions keep it.
   */
  made?: string[];
  /**
   * #808 (spec 85, data/outboxParked.ts): a module's change the server refused because the module is not active — kept,
   * not sent, until a read shows the module usable again. Older versions keep it (and simply send the op).
   */
  parked?: true;
  /** the module's row (outboxParked.moduleRowSig) the server refused it against: only another row lets it go */
  parkedFor?: string;
  /**
   * #5001: the records the op's mutation changed on the phone (recordOverlay.touchedBy, written by store.tsx `mutate`) — ids only,
   * by list. While the op waits, a read shows these as the phone has them. Absent (an older build, an op queued outside
   * `mutate`): unknown — nothing is laid over while it waits. Older versions keep it (and need it not).
   */
  touched?: Touched;
  /**
   * #5509: goes at once, without the «Вернуть» window (cloud/outboxTiming.ts): no toast takes this change back, or the window was
   * given up (releaseOpsOf). Its place in the queue is the same. Absent — waits. Older versions keep it (and wait).
   */
  now?: true;
  /**
   * #5571: this save of an estimate has gone to the server at least once — the answer may be lost and the server may have it: a later save
   * goes after it, never in its place. Older versions keep it (and need it not).
   */
  tried?: true;
  /** #5571: put in the queue by a build that marks `tried`. Without it (an older build's save) no `tried` says nothing: it may have gone */
  marksTried?: true;
  /** #5618: an estimate's save — the cards of the saves before it that the server refused while this one waited: it was made over them, it holds
   *  what they hold (outboxRejected.madeOver) */
  over?: string[];
  /** #5618: sent again from a card (store.resendAfterTrash) — which one. What was typed in it is not on the screen: nothing saved here since was made
   *  over it, and it was not made over what waits here. Only the changes of the same card follow one another */
  resent?: string;
};
/** list of the store → record id (lower case) → changed («keep») or removed («gone») */
export type Touched = { [list: string]: { [id: string]: "keep" | "gone" } };

/**
 * #5387: a record of the queue that is no change any more: the cards of one the server refused, until the list of refused changes has them on
 * the device (refusedHandover.ts). It is never sent, counted or shown as waiting.
 * The second shape — the op itself with a capital in its kind («Payment.record»), when the device has no room for the card (`heldBack`)
 */
export const REFUSED_MODULE = "core.refused";
export const isHeldBack = (o: Pick<OwnedItem, "op">): boolean => /^[A-Z]/.test(o?.op?.k ?? "");
export const isRefused = (o: Pick<OwnedItem, "op">): boolean => isHeldBack(o) || (o?.op?.k === "module.op" && o.op.module === REFUSED_MODULE);

/**
 * The ops the signed-in person sends: theirs in this company, in order. Ops of older versions carry no owner: they go
 * as before — once, from whoever signs in after the update (nothing tells whose they were; the risk is only on a phone
 * where the outbox stayed and the person changed). The «не отправлено» counts and «Отменить» see only these.
 */
/** #5618: may the one have been made over the other: both typed here, or both of one card sent again */
export const sameRun = (a: Pick<OwnedItem, "resent">, b: Pick<OwnedItem, "resent">): boolean => a.resent === b.resent;
export const mineOf = (items: readonly OwnedItem[], who: Owner | null): OwnedItem[] =>
  who ? items.filter((o) => !isRefused(o) && (!o.owner || (o.owner.userId === who.userId && o.owner.companyId === who.companyId))) : [];

/** #5370: how many changes of `me` wait on this phone (every company; an old one without an owner too), from the stored text — for a screen
 *  without the store. Not a list — 0: nothing true can be said */
export function unsentKept(raw: string | null, me: string | null): number {
  try {
    const v = JSON.parse(raw ?? "[]") as OwnedItem[];
    return Array.isArray(v) ? v.filter((o) => !isRefused(o) && (!o?.owner || o.owner.userId === me)).length : 0;
  } catch {
    return 0;
  }
}

export const sameOwner = (a: Owner | null, b: Owner | null) => !!a && !!b && a.userId === b.userId && a.companyId === b.companyId;

/**
 * Ops of older versions carry no owner: the first person signed in when the outbox is loaded owns them — once (review
 * #240 №3), so they never follow the person into another company. Returns the same array when nothing changes.
 */
export function adoptLegacy(items: readonly OwnedItem[], who: Owner | null): readonly OwnedItem[] {
  if (!who || items.every((o) => o.owner)) return items;
  return items.map((o) => (o.owner ? o : { ...o, owner: { ...who } }));
}

/**
 * the person's unsent ops in every company (an account deletion removes them all, review #240 №4); `inCompany` — only
 * the companies the person is still in (#1633 A2: a removed one's ops do not hold the deletion; an op without owner counts)
 */
const unsentItems = (items: readonly OwnedItem[], userId: string | null, inCompany?: (companyId: string) => boolean): OwnedItem[] =>
  userId ? items.filter((o) => !isRefused(o) && (!o.owner || (o.owner.userId === userId && (!inCompany || inCompany(o.owner.companyId))))) : [];
export const unsentOf = (items: readonly OwnedItem[], userId: string | null, inCompany?: (companyId: string) => boolean): number =>
  unsentItems(items, userId, inCompany).length;
/** #786 Ф-1б: of the same unsent ops, the photos (each once) — «из них фото: K» in the sign-out window */
export const unsentPhotosOf = (items: readonly OwnedItem[], userId: string | null, inCompany?: (companyId: string) => boolean): number =>
  queuedPhotoIds(unsentItems(items, userId, inCompany)).length;

/** the account of `userId` is deleted: what stays in the outbox — other people's ops (an op without owner counts as theirs) */
export const othersOf = (items: readonly OwnedItem[], userId: string | null): OwnedItem[] =>
  items.filter((o) => !!o.owner && o.owner.userId !== userId);

/**
 * The repeat on start of a deletion whose shared outbox was not filtered (#911, «filter:<id>»): the store drops that
 * person's ops (and ownerless ones) from the outbox and the refused changes it holds in memory — nothing else. Never the
 * device wipe (forgetDeviceState): the person signed in now keeps sending, their state stays. Synchronous: told before
 * the disk is filtered, so a store that loads later filters on load, before ownerless ops are adopted.
 */
type SharedForget = (userId: string | null) => void;
const sharedListeners = new Set<SharedForget>();
export function onSharedForget(cb: SharedForget): () => void {
  sharedListeners.add(cb);
  return () => {
    sharedListeners.delete(cb);
  };
}
export function forgetSharedOps(userId: string | null): void {
  for (const cb of [...sharedListeners]) cb(userId);
}

/** #5152: a sign-out that erases («Выйти и стереть»): the open store drops that person's refused changes made up to `until` (the moment
 *  they were counted for the question) — only them, the queue stays. Told before the device is filtered: not written back. true — a store is
 *  open: the cards still in its queue (#5387) are its own to take out */
/* #5387: `companies` — only of these (the person is no longer in them) */
type RejectedForget = (userId: string, until: number, companies?: ReadonlySet<string>) => void;
const rejectedListeners = new Set<RejectedForget>();
export function onForgetRejected(cb: RejectedForget): () => void {
  rejectedListeners.add(cb);
  return () => {
    rejectedListeners.delete(cb);
  };
}
export function forgetRejected(userId: string, until: number, companies?: ReadonlySet<string>): boolean {
  for (const cb of [...rejectedListeners]) cb(userId, until, companies);
  return rejectedListeners.size > 0;
}

/** the keys the account deletion resets in memory: the device keys except the outbox, which is filtered (othersOf) */
export const wipedOnDelete = (k: string) => isDeviceKey(k) && k !== OUTBOX_KEY && k !== REJECTED_KEY;
/** the money changes the server refused (outboxRejected): by owner, like the outbox — an account deletion keeps others' */
export const REJECTED_KEY = "octo.cloud.v1.rejected";

/** the stored outbox text → its ops (a broken value → none) */
export function parseOutbox(raw: string | null): OwnedItem[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? (v as OwnedItem[]) : [];
  } catch {
    return [];
  }
}
