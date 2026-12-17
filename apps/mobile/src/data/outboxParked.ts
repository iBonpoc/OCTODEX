/**
 * #808, #4298 (spec 85): a module's changes the server refused because the module is not active (the trial or the payment
 * ran out — app.module_active) are not erased. They stay in the outbox, parked: not sent, not holding anything else, not
 * holding the read of the server — until a read shows the module usable again, then they go in their order. The
 * founder's word 18.11 (#2169, spec 44 §7.0 п.5): after the term nothing is saved, the work is never lost, it goes after
 * the payment.
 *
 * A later change of a parked module waits with them (it would be refused too), without a mark of its own. Only the
 * person's own ops (mineOf): another person's on this phone go as theirs. The mark is an optional field of the item: an
 * older version keeps it when it copies the item and simply sends it (refused — as before this change).
 * Pure: test/outboxParked.test.ts.
 */
import { mineOf, type Owner, type OwnedItem } from "./outboxOwner";

const isMine = (o: OwnedItem, who: Owner) => !o.owner || (o.owner.userId === who.userId && o.owner.companyId === who.companyId);

/** the modules that have a parked change of the person */
export function parkedModules(items: readonly OwnedItem[], who: Owner | null): Set<string> {
  const out = new Set<string>();
  for (const o of mineOf(items, who)) if (o.parked && o.op.k === "module.op") out.add(o.op.module);
  return out;
}

/** a change of a module that waits for its parked ones: parked itself, or a later change of the same module */
const waitsParked = (o: OwnedItem, parked: ReadonlySet<string>) => !!o.parked || (o.op.k === "module.op" && parked.has(o.op.module));

/**
 * The outbox without what waits for a module to be usable again: the queue sends from this, and «is there anything to
 * send before the read» counts this. Another person's ops are not touched (they are not sent by this person anyway).
 * The same array when nothing is parked.
 */
export function sendableOf(items: readonly OwnedItem[], who: Owner | null): readonly OwnedItem[] {
  if (!who) return items;
  const parked = parkedModules(items, who);
  if (!parked.size) return items;
  return items.filter((o) => !(isMine(o, who) && waitsParked(o, parked)));
}

/** the person's changes of a module parked now: how many (the card says it) */
export const parkedCount = (items: readonly OwnedItem[], who: Owner | null, module: string): number =>
  mineOf(items, who).filter((o) => o.op.k === "module.op" && o.op.module === module && (o.parked || parkedModules(items, who).has(module))).length;

/**
 * The module is not active on the server: every waiting change of this module of the person is parked (none erased),
 * its tries and its «не отправлено» marks cleared — the refusal is not the change's fault. Everything else stays as it is.
 */
export function parkModuleOps(items: readonly OwnedItem[], module: string, who: Owner | null): { items: OwnedItem[]; parked: OwnedItem[] } {
  const parked: OwnedItem[] = [];
  const out = items.map((o) => {
    if (!who || !isMine(o, who) || o.op.k !== "module.op" || o.op.module !== module) return o;
    const { fails: _f, failSince: _s, stuck: _st, error: _e, ...rest } = o;
    const p: OwnedItem = { ...rest, tries: 0, parked: true };
    parked.push(p);
    return p;
  });
  return { items: out, parked };
}

/**
 * A read showed the module usable again: the person's parked changes of every such module go back to the queue in their
 * order (the mark only goes; they were never moved). `usable` — the module as the read shows it (registry.moduleActive).
 * Returns the modules let go (their cards go) and the same array when none.
 */
export function unparkUsable(items: readonly OwnedItem[], who: Owner | null, usable: (module: string) => boolean): { items: readonly OwnedItem[]; modules: string[] } {
  const parked = parkedModules(items, who);
  const back = [...parked].filter((m) => usable(m));
  if (!who || !back.length) return { items, modules: [] };
  const go = new Set(back);
  return {
    items: items.map((o) => {
      if (!o.parked || !isMine(o, who) || o.op.k !== "module.op" || !go.has(o.op.module)) return o;
      const { parked: _p, ...rest } = o;
      return rest;
    }),
    modules: back,
  };
}
