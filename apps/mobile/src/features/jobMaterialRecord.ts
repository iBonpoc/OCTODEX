/**
 * What a person decided about a material of a job (docs/specs/90 §4.1, #5318): «we have N of our own», «do not order». One record per
 * job + item + variant; what the job needs is not in it (it is counted). Its id on the phone IS that key, not the server's: the record made here and the
 * one another phone made are the same record at once, before and after a read. Pure: the key, the server's row, the decisions of a job.
 */
import { sumQty } from "@octo/estimating-engine";
import type { DB, ID, JobMaterial } from "@/data/types";
import { resolveMerged, variantOk } from "./catalogMatch";

export type Variant = { attr: string; value: string };

/** the key of a need: the item, and its variant when it has one */
export const needKey = (itemId: ID, v?: Variant) => (v ? `${itemId}|${v.attr}=${v.value}` : itemId);
/** the variant a need's key is of (ids and properties hold no «|», a property no «=») */
export const keyVariant = (key: string): Variant | undefined => {
  const v = key.includes("|") ? key.slice(key.indexOf("|") + 1) : "";
  return v ? { attr: v.slice(0, v.indexOf("=")), value: v.slice(v.indexOf("=") + 1) } : undefined;
};
export const normVariant = (v: Variant | undefined): Variant | undefined =>
  v && v.attr && v.value?.trim() ? { attr: v.attr, value: v.value.trim().toLowerCase() } : undefined;
/** a variant the server's columns take (job_materials, purchase_order_lines) */
export const variantFits = (v: Variant) => v.attr.length <= 60 && variantOk(v.attr.toLowerCase(), null, 0) && variantOk(v.value, null, 0);

export const jobMaterialId = (jobId: ID, itemId: ID, v?: Variant) => `${jobId}|${needKey(itemId, v)}`;
/** the largest quantity the server's columns take */
export const QTY_MAX = 1_000_000_000;
/** a quantity as the server keeps it: numeric(14, 4), up to 1 000 000 000 */
export const qtyFits = (q: string) => /^\d{1,9}(\.\d{1,4})?$/.test(q);

/** what stands for a need of the job now: `from` — the records it was read from (more than one after items were merged) */
export interface Decision {
  ownQty: string;
  skipped: boolean;
  /** only so much is not to be ordered (JobMaterial.skipQty) */
  skipQty?: string;
  needSeen: string;
  /** the answer about the earlier orders (types.ts JobMaterial.ordered) */
  ordered?: { qty: string; basis: string };
  /** which of the two numbers of the need counts (JobMaterial.pick); records of merged items that say different things — none */
  pick?: JobMaterial["pick"];
  from: JobMaterial[];
}

/**
 * The decisions of a job by the key of its need. A record of a merged item (attributes.mergedInto) counts for the item it went
 * into, as the need does: several for one — our own is summed, «do not order» only when all of them say so (better one line too many in
 * the order than a material nobody bought).
 */
export function decisionsOf(db: Pick<DB, "jobMaterials" | "catalog">, jobId: ID): Map<string, Decision> {
  const by = new Map<string, JobMaterial[]>();
  for (const m of db.jobMaterials ?? []) {
    if (m.jobId !== jobId) continue;
    const found = db.catalog.find((c) => c.id === m.catalogItemId);
    const r = found ? resolveMerged(db.catalog, found) : undefined;
    const k = needKey(r?.item.id ?? m.catalogItemId, normVariant(m.variant) ?? r?.variant);
    by.set(k, [...(by.get(k) ?? []), m]);
  }
  return new Map([...by].map(([k, from]) => {
    const open = from.filter((m) => !m.skipped);
    const part = open.flatMap((m) => (m.skipQty ? [m.skipQty] : []));
    const said = from.flatMap((m) => (m.ordered ? [m.ordered] : []));
    const picks = from.flatMap((m) => (m.pick ? [m.pick] : []));
    const pick = picks.every((x) => JSON.stringify(pickNums(x)) === JSON.stringify(pickNums(picks[0]!))) ? picks[0] : undefined;
    return [k, {
      ownQty: sumQty(open.map((m) => m.ownQty)), skipped: !open.length, needSeen: sumQty(from.map((m) => m.needSeen)), ...(part.length ? { skipQty: sumQty(part) } : {}),
      ...(said.length ? { ordered: { qty: sumQty(said.map((x) => x.qty)), basis: [...new Set(said.flatMap((x) => x.basis.split(",")))].sort().join() } } : {}), ...(pick ? { pick } : {}), from,
    }];
  }));
}

const pickNums = (p: NonNullable<JobMaterial["pick"]>) => [Number(p.order), Number(p.measured), p.by];
/** what of the record a person changed: his own / «do not order»; the answer about the earlier orders; which of the two numbers */
export type MaterialPart = "own" | "ordered" | "pick";
/** the server's row; `gone` — the record is taken out (deleted_at; the app has no DELETE). `part` — only this was changed: the other columns are
 *  not named, so what another phone said of them stays (#5318). None — the whole record (one of several merged; an older build's queue) */
export const jobMaterialToRow = (m: JobMaterial, companyId: string, gone: string | null = null, part?: MaterialPart): Record<string, unknown> => ({
  company_id: companyId, job_id: m.jobId, item_id: m.catalogItemId, variant_attr: m.variant?.attr ?? "", variant_value: m.variant?.value ?? "", deleted_at: gone,
  ...(!part || part === "own" ? { own_qty: m.ownQty, skipped: m.skipped, skip_qty: m.skipQty ?? null } : {}),
  ...(part !== "ordered" ? { need_seen: m.needSeen } : {}),
  // only an answer this phone knows: a copy without one never clears another phone's
  ...(m.ordered && (!part || part === "ordered") ? { ordered_qty: m.ordered.qty, ordered_basis: m.ordered.basis } : {}),
  ...(m.pick && (!part || part === "pick") ? { need_order: m.pick.order, need_measured: m.pick.measured, need_by: m.pick.by } : {}),
});
/** the columns of 20261226440000 — a server before it has none */
export const JOB_MATERIAL_ANSWER = ["skip_qty", "ordered_qty", "ordered_basis", "need_order", "need_measured", "need_by"] as const;
/** what an answer is about: the unclear lines and how much is in each, «id:quantity», sorted — any change of either asks again */
export const answerBasis = (lines: readonly { id: ID; qty: string }[]): string => lines.map((l) => `${l.id}:${Number(l.qty)}`).sort().join();
/** the longest one the server takes (about 170 lines); longer — the answer is not kept */
export const BASIS_MAX = 8000;
/** the columns of the upsert's key */
export const JOB_MATERIAL_KEY = "company_id,job_id,item_id,variant_attr,variant_value";
export const JOB_MATERIAL_COLS = "id, job_id, item_id, variant_attr, variant_value, own_qty, skipped, need_seen";

export function jobMaterialFromRow(r: Record<string, unknown>): JobMaterial {
  const variant = r.variant_attr && r.variant_value ? { attr: String(r.variant_attr), value: String(r.variant_value) } : undefined;
  const jobId = String(r.job_id);
  const catalogItemId = String(r.item_id);
  return {
    id: jobMaterialId(jobId, catalogItemId, variant), jobId, catalogItemId, ...(variant ? { variant } : {}),
    ownQty: String(Number(r.own_qty ?? 0)), skipped: r.skipped === true, needSeen: String(Number(r.need_seen ?? 0)),
    ...(Number(r.skip_qty ?? 0) > 0 ? { skipQty: String(Number(r.skip_qty)) } : {}),
    ...(r.ordered_qty !== null && r.ordered_qty !== undefined && typeof r.ordered_basis === "string"
      ? { ordered: { qty: String(Number(r.ordered_qty)), basis: r.ordered_basis } } : {}),
    ...((r.need_by === "order" || r.need_by === "measured") && r.need_order !== null && r.need_measured !== null
      ? { pick: { order: String(Number(r.need_order)), measured: String(Number(r.need_measured)), by: r.need_by } } : {}),
  };
}
