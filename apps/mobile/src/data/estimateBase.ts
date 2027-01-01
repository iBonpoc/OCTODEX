/**
 * #795 PR-1 (#2390): the version of an estimate a save is made from. A save carries the server's version this phone knew
 * (Estimate.serverVersion); the server refuses one made from an older version (row_version_conflict) instead of writing
 * over another phone's edit. This phone's own ops move that version too (a save, a send that locks it): after each, the
 * new one goes to this person's saves of the same estimate still in the queue — else «save → send → save» without the
 * network would refuse the person's own edits. Pure: test/estimateBase.test.ts.
 */
import type { Op } from "@/cloud/ops";
import type { DB, Estimate, EstimateBase } from "./types";
import { isStaleVersion } from "./estimateClient";
import { sameRun, type OwnedItem, type Owner } from "./outboxOwner";

const isMine = (o: OwnedItem, who: Owner | null) => !!who && (!o.owner || (o.owner.userId === who.userId && o.owner.companyId === who.companyId));

export const sameBase = (a: EstimateBase | undefined, b: EstimateBase | undefined) =>
  a === b || (!!a && !!b && a.versionId === b.versionId && a.rowVersion === b.rowVersion);

/**
 * this person's saves of the estimate still waiting take the new version — only those made from the version the op began
 * from (`from`), or with none (a new estimate never read back). One made from another version keeps it: someone else wrote
 * in between, a conflict (code-reviewer №2). `after` — the op that moved it: one sent again from a card was not on the screen, what was typed here
 * goes against it as against another phone's (#5618). The same array when none changes.
 */
export function rebaseEstimateSaves(items: readonly OwnedItem[], who: Owner | null, estimateId: string, base: EstimateBase, from?: EstimateBase, after: Pick<OwnedItem, "resent"> = {}): OwnedItem[] {
  let changed = false;
  const next = items.map((o) => {
    if (o.op.k !== "estimate.save" || o.op.id !== estimateId || !isMine(o, who) || !sameRun(o, after)) return o;
    if (o.op.base && !sameBase(o.op.base, from)) return o;
    if (o.op.base && o.op.base.versionId === base.versionId && o.op.base.rowVersion === base.rowVersion) return o;
    changed = true;
    return { ...o, op: { ...o.op, base } };
  });
  return changed ? next : (items as OwnedItem[]);
}

/** #5381: the server's version the client signs on this phone; made here and never read back, or its lines were refused — not known */
export const versionSeen = (e: Pick<Estimate, "serverVersion"> | undefined): { versionId?: string } =>
  e?.serverVersion && !isStaleVersion(e) ? { versionId: e.serverVersion.versionId } : {};

/** the estimate on the phone knows the server's version now; the same db when nothing changes */
export function withEstimateBase(d: DB, estimateId: string, base: EstimateBase): DB {
  const e = d.estimates.find((x) => x.id === estimateId);
  // #5245: the lines on the phone were refused with their client — no version is theirs until the estimate is read again
  if (!e || isStaleVersion(e) || (e.serverVersion?.versionId === base.versionId && e.serverVersion.rowVersion === base.rowVersion)) return d;
  return { ...d, estimates: d.estimates.map((x) => (x.id === estimateId ? { ...x, serverVersion: base } : x)) };
}

/** an op of this person on an estimate that may move its version (not the save — its own answer says it; not a reminder — no
 *  write to the estimate): the estimate's id, to read the version after it */
export function movesEstimateVersion(op: Op): string | null {
  switch (op.k) {
    case "estimate.add": case "estimate.send": case "estimate.sign": case "estimate.countersign": case "estimate.revoke":
    case "estimate.decline": case "estimate.reopen": case "estimate.approve": case "estimate.deposit":
      return op.id;
    default:
      return null;
  }
}

/** a save of this person for the estimate still waits — only then is the version read after another op (no request otherwise) */
export const savesWaiting = (items: readonly OwnedItem[], who: Owner | null, estimateId: string): boolean =>
  items.some((o) => o.op.k === "estimate.save" && o.op.id === estimateId && isMine(o, who));
