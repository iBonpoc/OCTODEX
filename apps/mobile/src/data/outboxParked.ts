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
import { isRefused, mineOf, type Owner, type OwnedItem } from "./outboxOwner";
import { createdOf, refsOf, uuidsOf } from "./outboxDeps";
import type { CompanyModule } from "@/modules/registry";

/**
 * The module's row as a read shows it, in one string (enabled, terms, version). The changes are parked against the row the
 * phone knew when the server refused them, and let go only on a read with ANOTHER row that is usable — never by the phone's
 * clock alone: a phone whose clock is behind would think the trial still runs, send, be refused and read again every tick
 * (code-reviewer of #808 №1).
 */
export const moduleRowSig = (cm: CompanyModule | undefined): string =>
  cm ? [cm.enabled ? 1 : 0, cm.trialEndsAt ?? "", cm.paidUntil ?? "", cm.unlimited ? 1 : 0, cm.rowVersion].join("|") : "";

const isMine = (o: OwnedItem, who: Owner) => !o.owner || (o.owner.userId === who.userId && o.owner.companyId === who.companyId);

/** #3371 PR-D1: a change parked for the company plan (below), not for a module — the module's rules never touch it */
const TARIFF_MARK = "tariff|";
const isTariffParked = (o: OwnedItem) => !!o.parked && (o.parkedFor ?? "").startsWith(TARIFF_MARK);
/** parked for its module (the module's own card and unpark) */
const isModuleParked = (o: OwnedItem) => !!o.parked && !isTariffParked(o);

/** the modules that have a parked change of the person */
export function parkedModules(items: readonly OwnedItem[], who: Owner | null): Set<string> {
  const out = new Set<string>();
  for (const o of mineOf(items, who)) if (isModuleParked(o) && o.op.k === "module.op") out.add(o.op.module);
  return out;
}

/** a change of a module that waits for its parked ones: parked itself, or a later change of the same module */
const waitsParked = (o: OwnedItem, parked: ReadonlySet<string>) => !!o.parked || (o.op.k === "module.op" && parked.has(o.op.module));

/**
 * The outbox without what waits for a module to be usable again: the queue sends from this, and «is there anything to
 * send before the read» counts this. Another person's ops are not touched (they are not sent by this person anyway).
 * The same array when nothing is parked.
 */
export function sendableOf(all: readonly OwnedItem[], who: Owner | null): readonly OwnedItem[] {
  // #5387: the cards of refused changes are not changes
  const items = all.some(isRefused) ? all.filter((o) => !isRefused(o)) : all;
  if (!who) return items;
  // the company plan is not paid: every change of the person waits — the parked ones and any later one (#3371 PR-D1)
  // — but what the server takes in an unpaid company (S93а) goes on unless it was refused itself
  // — but what the server takes in an unpaid company (S93а) goes on unless it was refused itself or is about something a
  // waiting change makes (a payment on an invoice issued without the network: review of #4722 Б1)
  if (tariffParked(items, who)) {
    const made = madeByParked(items, who);
    return items.filter((o) => !isMine(o, who) || (!o.parked && tariffExemptOp(o.op) && !about(o, made)));
  }
  const parked = parkedModules(items, who);
  if (!parked.size) return items;
  return items.filter((o) => !(isMine(o, who) && waitsParked(o, parked)));
}

/** the person's changes of a module parked now: how many (the card says it) */
export const parkedCount = (items: readonly OwnedItem[], who: Owner | null, module: string): number =>
  mineOf(items, who).filter((o) => o.op.k === "module.op" && o.op.module === module
    && (o.parked ? isModuleParked(o) : parkedModules(items, who).has(module))).length;

/**
 * The module is not active on the server: every waiting change of this module of the person is parked (none erased),
 * its tries and its «не отправлено» marks cleared — the refusal is not the change's fault. Everything else stays as it is.
 */
export function parkModuleOps(items: readonly OwnedItem[], module: string, who: Owner | null, rowSig = ""): { items: OwnedItem[]; parked: OwnedItem[] } {
  const parked: OwnedItem[] = [];
  const out = items.map((o) => {
    if (!who || !isMine(o, who) || o.op.k !== "module.op" || o.op.module !== module) return o;
    const { fails: _f, failSince: _s, stuck: _st, error: _e, ...rest } = o;
    const p: OwnedItem = { ...rest, tries: 0, parked: true, parkedFor: rowSig };
    parked.push(p);
    return p;
  });
  return { items: out, parked };
}

/**
 * A read showed the module usable again: the person's parked changes of every such module go back to the queue in their
 * order (the mark only goes; they were never moved). `usable` — the module as the read shows it (registry.moduleActive);
 * `rowSig` — its row on that read (moduleRowSig): the same row they were parked against lets nothing go (№1 above).
 * Returns the modules let go (their cards go) and the same array when none.
 */
export function unparkUsable(
  items: readonly OwnedItem[], who: Owner | null, usable: (module: string) => boolean, rowSig: (module: string) => string,
): { items: readonly OwnedItem[]; modules: string[] } {
  if (!who) return { items, modules: [] };
  const mine = mineOf(items, who).filter((o) => isModuleParked(o) && o.op.k === "module.op");
  const moduleOf = (o: OwnedItem) => (o.op.k === "module.op" ? o.op.module : "");
  const back = [...parkedModules(items, who)].filter((m) => usable(m) && mine.some((o) => moduleOf(o) === m && o.parkedFor !== rowSig(m)));
  if (!back.length) return { items, modules: [] };
  const go = new Set(back);
  return {
    items: items.map((o) => {
      if (!isModuleParked(o) || !isMine(o, who) || !go.has(moduleOf(o))) return o;
      const { parked: _p, parkedFor: _f, ...rest } = o;
      return rest;
    }),
    modules: back,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// #3371 PR-D1 (spec 44 §7.0 п.5, spec 62 §5.5; the server's refusal — #4675): the company plan is not paid. The server
// answers every write of the company with «tariff»; the person's changes are parked (not erased, not a refusal) and go
// after the payment in their order. Let go on a read that shows the company writing with ANOTHER plan row; the same row read
// as writing — only as a probe (#4725: one on open, then one per TARIFF_PROBE_MS); the server decides either way.

/** the company's plan as a read shows it (Company.plan), in one string */
export const planRowSig = (plan: {
  status: string; readOnlySince?: string | null; rowVersion?: number; trialEndsAt?: string | null; paidUntil?: string | null; graceUntil?: string | null;
} | undefined | null): string =>
  // the terms too (review of #4722 Б2): a renewal may move only paid_until / trial_ends_at / grace_until, the row's version stays
  plan ? [plan.status, plan.readOnlySince ?? "", plan.rowVersion ?? 0, plan.trialEndsAt ?? "", plan.paidUntil ?? "", plan.graceUntil ?? ""].join("|") : "";

/** what the person's parked changes make (lowercase ids) */
function madeByParked(items: readonly OwnedItem[], who: Owner | null): Set<string> {
  const made = new Set<string>();
  for (const o of mineOf(items, who)) if (o.parked) createdOf(o).forEach((x) => made.add(x));
  return made;
}
/** the op is about (or refers to) something in `made` and is not what makes it */
const about = (o: OwnedItem, made: ReadonlySet<string>): boolean => {
  if (!made.size) return false;
  const own = createdOf(o);
  return [...uuidsOf(o.op), ...refsOf(o.op)].some((x) => made.has(x) && !own.has(x));
};

/**
 * What the server takes in an unpaid company (spec 44 §7.1, S93а; app.tg_tariff_guard of #4675 / #4700): a payment on an
 * existing invoice (cash, check), the tech's payment on his visit, revoking a client's link. Never parked by the plan
 * (a tech without network who took cash: it goes as soon as there is network) — unless the server refused it itself.
 */
const TARIFF_EXEMPT_OPS: ReadonlySet<string> = new Set(["payment.record", "invoice.pay", "visit.pay", "estimate.revoke", "co.revoke"]);
export const tariffExemptOp = (op: { k: string }): boolean => TARIFF_EXEMPT_OPS.has(op.k);

/** #4725: how often the phone tries again the changes parked against a plan row it reads as writing (the row the same) */
export const TARIFF_PROBE_MS = 10 * 60_000;

/** the person has changes waiting for the company plan */
export const tariffParked = (items: readonly OwnedItem[], who: Owner | null): boolean =>
  mineOf(items, who).some(isTariffParked);

/** how many of the person's changes wait for the plan (the card and the banner say it): all of them while it is parked */
export const tariffParkedCount = (items: readonly OwnedItem[], who: Owner | null): number =>
  tariffParked(items, who)
    ? ((made) => mineOf(items, who).filter((o) => isTariffParked(o) || (!o.parked && (!tariffExemptOp(o.op) || about(o, made)))).length)(madeByParked(items, who))
    : 0;

/**
 * The server said «tariff» to `refusedId`: every waiting change of the person in this company is parked against the plan
 * row the phone knew; tries and «не отправлено» marks cleared. Not parked: a change parked for its module (its own card and
 * rule) and what the server takes in an unpaid company (tariffExemptOp) — unless it is the refused one itself.
 */
export function parkTariffOps(items: readonly OwnedItem[], who: Owner | null, rowSig: string, refusedId?: string): { items: OwnedItem[]; parked: OwnedItem[] } {
  const parked: OwnedItem[] = [];
  // what the parked changes make, in the queue's order: an exempt op about it waits with them (review of #4722 Б1)
  const made = madeByParked(items, who);
  const out = items.map((o) => {
    if (!who || !isMine(o, who) || isModuleParked(o) || (tariffExemptOp(o.op) && o.id !== refusedId && !about(o, made))) return o;
    createdOf(o).forEach((x) => made.add(x));
    const { fails: _f, failSince: _s, stuck: _st, error: _e, ...rest } = o;
    const p: OwnedItem = { ...rest, tries: 0, parked: true, parkedFor: TARIFF_MARK + rowSig };
    parked.push(p);
    return p;
  });
  return { items: out, parked };
}

/**
 * A read: `writes` — the company writes again (the plan as the read shows it); `rowSig` — its plan row then. The parked
 * changes go back to the queue in their order when both hold and the row is not the one they were parked against — or,
 * with `probe` (#4725), when the company writes by the same row. The same array when nothing goes.
 */
export function unparkTariff(
  items: readonly OwnedItem[], who: Owner | null, writes: boolean, rowSig: string, probe = false,
): { items: readonly OwnedItem[]; released: number } {
  if (!who || !writes) return { items, released: 0 };
  const mine = mineOf(items, who).filter(isTariffParked);
  // #4725: the same row — the server refused while the phone's clock says the company writes (a skew, a race with the
  // server's own move of the status): let go only as a probe (the store allows one per TARIFF_PROBE_MS and one on open);
  // refused again — parked again against the same row, nothing lost
  if (!mine.length || (!probe && mine.every((o) => o.parkedFor === TARIFF_MARK + rowSig))) return { items, released: 0 };
  let released = 0;
  const out = items.map((o) => {
    if (!isTariffParked(o) || !isMine(o, who)) return o;
    released++;
    const { parked: _p, parkedFor: _f, ...rest } = o;
    return rest;
  });
  return { items: out, released };
}
