/**
 * Merging in the queue (docs/specs/33-gutters-module.md §8, П14.2 №5, П15.6). Drawing on the measuring canvas changes one
 * element many times; without merging the offline queue would hold hundreds of writes.
 *
 * Contract (ModuleDef.ops, spec П15.6): an op with a coalesceKey is a FULL, idempotent write of one thing (an upsert of the
 * element with everything it has), so a newer one makes an older one of the same module, kind and key unneeded. A delete
 * or anything that is not a full write carries no coalesceKey and never merges.
 *
 * The newer op takes the waiting one's place only when nothing queued after that place is tied to either of them — no op
 * after it makes an id the older or the newer one names (Б3: the newer would go ahead of what it needs), and no op after
 * it names an id the older or the newer one makes (Б4: what needs the older would lose it) (review #354). An id that
 * both they and a later op only refer to — made before them, e.g. the measurement all its elements point at — is no tie
 * (review M5a №2: else moves of one element never merge). Otherwise it goes
 * to the end, as any op, and both are sent in order. Never an op on its way to the server (in flight), never another
 * person's or an owner-less one, never another module's or another kind. Other kinds of ops never merge.
 */
import type { Op } from "@/cloud/ops";
import { createdOf, refsOf, uuidsOf } from "./outboxDeps";
import { sameOwner, type Owner, type OwnedItem } from "./outboxOwner";
import { carriesCosts } from "./priceGroup";
import { mergeTouched } from "./recordOverlay";

const lower = (xs: Iterable<string>) => new Set([...xs].map((x) => x.toLowerCase()));
/** every id an op names (made, own, referred to) */
function idsIn(op: Op, made?: readonly string[]): Set<string> {
  const out = lower([...uuidsOf(op), ...refsOf(op), ...(made ?? []), ...(op.k === "module.op" ? op.made ?? [] : [])]);
  return out;
}

/** what an op in the queue makes: its own list (the queue's, a module.op's) or what its kind creates */
const madeIn = (o: OwnedItem) => lower([...createdOf(o), ...(o.op.k === "module.op" ? o.op.made ?? [] : [])]);

/** where the op merges into the queue, or -1 (append) */
export function coalesceAt(items: readonly OwnedItem[], op: Op, who: Owner | null, inFlight: string | null): number {
  // #1913: two price writes of one group offline are one write (it makes nothing, nothing is tied to it): the last
  // waiting one of the same group and person, never the one on its way
  if (op.k === "catalog.groupPrice") {
    if (!who) return -1;
    for (let i = items.length - 1; i >= 0; i--) {
      const x = items[i]!;
      if (x.op.k !== "catalog.groupPrice" || x.op.group !== op.group) continue;
      // the group's write on its way is the last one the server will see before this: never fold behind it (its expected
      // price would be stale — review of PR2 №5)
      if (x.id === inFlight) return -1;
      // the same shape only: with costs into with costs, without into without (a role changed meanwhile — №4)
      if (carriesCosts(x.op) !== carriesCosts(op)) return -1;
      // known and accepted (code review of PR2): once merged, «Отменить» of the FIRST write finds no op of its own and
      // says «too late» — the group's price is the last one typed; the second write's «Отменить» works as always
      return x.owner && sameOwner(x.owner, who) ? i : -1;
    }
    return -1;
  }
  if (op.k !== "module.op" || !op.coalesceKey || !who) return -1;
  for (let i = items.length - 1; i >= 0; i--) {
    const x = items[i]!;
    if (x.id === inFlight || x.op.k !== "module.op") continue;
    if (x.op.module !== op.module || x.op.kind !== op.kind || x.op.coalesceKey !== op.coalesceKey) continue;
    // an older version's op has no owner: it is nobody's to merge into
    if (!x.owner || !sameOwner(x.owner, who)) return -1;
    const named = new Set([...idsIn(x.op, x.made), ...idsIn(op)]);
    const made = lower([...madeIn(x), ...(op.made ?? [])]);
    const tied = items.slice(i + 1).some((y) => [...madeIn(y)].some((id) => named.has(id)) || [...idsIn(y.op, y.made)].some((id) => made.has(id)));
    return tied ? -1 : i;
  }
  return -1;
}

/** the newer op in the older one's place: tries start again (it is a new change), what both make stays made */
export function coalesced(older: OwnedItem, newer: OwnedItem): OwnedItem {
  // #1913: the values of the newer, what the phone saw of the older (the server compares with what was there before both)
  if (older.op.k === "catalog.groupPrice" && newer.op.k === "catalog.groupPrice") {
    const o = older.op;
    // the item of the older (the group's write is checked against that item's row: what the phone saw is about it)
    return withTouched({ ...newer, op: { ...newer.op, itemId: o.itemId, expectedPriceCents: o.expectedPriceCents, expectedCostCents: o.expectedCostCents, expectedTaxBps: o.expectedTaxBps, expectedMarkupBps: o.expectedMarkupBps } }, older, newer);
  }
  const ids = (o: OwnedItem) => [...(o.made ?? []), ...(o.op.k === "module.op" ? o.op.made ?? [] : [])];
  const made = [...lower([...ids(older), ...ids(newer)])];
  const op = newer.op.k === "module.op" && made.length ? { ...newer.op, made } : newer.op;
  // #808 (spec 85): folded into a change that waits for its module — it waits too (else sent, refused and parked again)
  const park = older.parked ? { parked: true as const, ...(older.parkedFor !== undefined ? { parkedFor: older.parkedFor } : {}) } : {};
  return withTouched({ ...withoutNow(newer), op, ...(made.length ? { made } : {}), ...park, ...windowOf(older, newer) }, older, newer);
}

const withoutNow = ({ now: _n, ...rest }: OwnedItem): OwnedItem => rest;
/**
 * #5509: when the folded item may go. The newer change has its «Вернуть» — its window, from its own time. The newer one goes at once
 * (the canvas) — it waits only for what is left of the older one's window: the older change's «Вернуть» (a link made a moment before)
 * still finds its op here; none — at once. The time stays the older one's: the change has been waiting since then
 */
const windowOf = (older: OwnedItem, newer: OwnedItem): Pick<OwnedItem, "at" | "now"> =>
  newer.now ? { at: older.at, ...(older.now ? { now: true as const } : {}) } : { at: newer.at };

/** #5001: the folded item holds the records of both (recordOverlay); one of them unknown — unknown */
function withTouched(item: OwnedItem, older: OwnedItem, newer: OwnedItem): OwnedItem {
  const { touched: _t, ...rest } = item;
  const touched = mergeTouched(older.touched, newer.touched);
  return touched ? { ...rest, touched } : rest;
}
