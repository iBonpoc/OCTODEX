/**
 * #5522: the drawing of a sent or signed estimate is only looked at until «Изменить» — who may press it and what comes of it; the edit itself is a draft on
 * this phone alone (the crew, the supplier's order and the estimate do not see it) until the client agrees. Pure but `loadEdits` / `saveEdits`.
 * test/gutterSignedEdit5522.test.ts
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { DB, Estimate, ID, Role } from "@/data/types";
import { canWriteChangeOrder, seesJobMoney } from "@/features/changeOrder/changeOrderSheetRule";
import { foreignEstimate } from "@/features/foreignDeal";
import type { DictKey } from "@/i18n";
import { toElements, type ElementRow } from "./canvas/model";
import { keepNos, partNos } from "./canvas/partNo";
import { drawingOf, drawingSigned } from "./canvas/readDrawing";
import { gutterData } from "./data";
import { estimatesOf, measurementsOfJob } from "./estimateLink";
import type { Drawing } from "./geometry";
import { alike } from "./signedChange";

/** `free` — nobody has it in hand: drawn as always. `resend` — sent: the usual «Обновить» and send again. `reopen` — the client signed, the company has
 *  not: no job yet, the estimate is opened again. `change` — signed, the job is here: a change order. `none` — no «Изменить», and why */
export type SignedEditWay =
  | { how: "free" }
  | { how: "resend" | "reopen"; estimateId: ID }
  | { how: "change"; estimateId: ID; jobId: ID }
  | { how: "none"; why: "office" | "closed" | "unknown" };

export function signedEditWay(db: DB, role: Role, measurementId: ID, now = Date.now()): SignedEditWay {
  const on = estimatesOf(db, measurementId), of = (s: Estimate["status"]) => on.filter((e) => e.status === s);
  const own = (e: Estimate) => role === "director" || role === "dispatcher" || (role === "sales" ? !foreignEstimate(db, e.id) : e.createdBy === db.me);
  const jobs = of("approved").map((e) => ({ e, job: db.jobs.find((j) => j.estimateId === e.id) }));
  const at = jobs.find((x) => x.job && !x.job.closed && !x.job.cancelledAt) ?? jobs[0];
  if (at) {
    const { e, job } = at;
    // the job did not come to this phone: nothing to write the change to
    if (!job) return { how: "none", why: own(e) ? "unknown" : "office" };
    if (job.closed || job.cancelledAt) return { how: "none", why: "closed" };
    // a technician — his own estimate only: he sees its prices (С11); the server's own right on the job's change order comes on top
    const money = role === "tech" ? own(e) && !e.moneyHidden : seesJobMoney(db, role, job.id);
    return money && canWriteChangeOrder(db, role, job.id, now) ? { how: "change", estimateId: e.id, jobId: job.id } : { how: "none", why: "office" };
  }
  const waits = of("awaiting_countersign")[0];
  // to open a signed one again is the office's or the salesman's
  if (waits) return role !== "tech" && own(waits) ? { how: "reopen", estimateId: waits.id } : { how: "none", why: "office" };
  const sent = of("sent")[0];
  if (!sent) return { how: "free" };
  return own(sent) ? { how: "resend", estimateId: sent.id } : { how: "none", why: "office" };
}

/** what the step and the sheet call the change: «Убрать D3», «Добавить D6», «Изменить Gutter 2»; of several kinds, or of many — «Изменить заказ» */
export function signedEditTitle(t: (key: DictKey, p?: Record<string, string | number>) => string, before: Drawing, now: Drawing): string {
  const was = partNos(before), is = partNos(keepNos(before, now));
  const names = (d: Drawing, n: typeof was, ids: (id: ID) => boolean) => [
    ...d.runs.filter((r) => ids(r.id)).map((r) => `Gutter ${n.run.get(r.id)}`),
    ...d.downspouts.filter((x) => ids(x.id)).flatMap((x) => (n.outlet.has(x.id) ? [t("mod.gutters.outlet.no", { n: n.outlet.get(x.id)! })] : n.ds.has(x.id) ? [t("mod.gutters.ds", { n: n.ds.get(x.id)! })] : [])),
  ];
  const old = new Map([...before.runs, ...before.downspouts].map((x) => [x.id, x] as const)), cur = new Map([...now.runs, ...now.downspouts].map((x) => [x.id, x] as const));
  // a gutter goes with its downspouts: the gutter is named
  const withRun = (d: Drawing, of: ReadonlyMap<ID, unknown>) => new Set(d.downspouts.filter((x) => !of.has(x.runId)).map((x) => x.id));
  const goneWith = withRun(before, cur), cameWith = withRun(now, old);
  const off = names(before, was, (id) => !cur.has(id) && !goneWith.has(id)), on = names(now, is, (id) => !old.has(id) && !cameWith.has(id));
  const other = names(now, is, (id) => old.has(id) && !alike(old.get(id), cur.get(id)));
  const kinds = ([["off", off], ["on", on], ["other", other]] as const).filter(([, l]) => l.length);
  return kinds.length === 1 && kinds[0]![1].length <= 3 ? t(`mod.gutters.sig.${kinds[0]![0]}` as DictKey, { list: kinds[0]![1].join(", ") }) : t("chg.fab");
}

/* ---------- the draft on this phone ---------- */
/** the drawing as «Изменить» found it, and as it is left */
export interface SignedDraft { measurementId: ID; at: string; before: ElementRow[]; now: ElementRow[] }
export const EDITS_PREFIX = "octo.mod.gutters.signedEdits.v1.";
/** a list per person and company: another one signed in on this phone never sees it. null — not known yet. It stays over a sign-out (nothing of the client
 *  is in it) and goes with the account (deleteAccount.ts: «octo.mod.») */
export const editsKey = (cloud: boolean, companyId?: string | null, userId?: string | null): string | null =>
  !cloud ? `${EDITS_PREFIX}demo` : companyId && userId ? `${EDITS_PREFIX}${companyId}.${userId}` : null;

const isRow = (x: unknown): x is ElementRow => { const e = x as Partial<ElementRow> | null; return !!e && typeof e.id === "string" && typeof e.kind === "string" && !!e.geom && typeof e.geom === "object" && !!e.attrs && typeof e.attrs === "object"; };
/** what was stored, a broken one dropped alone */
export function cleanEdits(raw: string | null): SignedDraft[] {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(list) ? list.filter((x): x is SignedDraft => !!x && typeof x.measurementId === "string" && typeof x.at === "string" && Array.isArray(x.before) && x.before.every(isRow) && Array.isArray(x.now) && x.now.every(isRow)) : [];
  } catch {
    return [];
  }
}
/** the measurement's draft put in place of the one before; the drawing as it was — no draft */
export function withEdit(list: readonly SignedDraft[], measurementId: ID, before: Drawing, now: Drawing, at: string): SignedDraft[] {
  const rest = withoutEdit(list, measurementId);
  return sameDrawing(before, now) ? rest : [...rest, { measurementId, at, before: toElements(before, measurementId), now: toElements(now, measurementId) }];
}
export const withoutEdit = (list: readonly SignedDraft[], measurementId: ID): SignedDraft[] => list.filter((x) => x.measurementId !== measurementId);

const byId = (d: Drawing) => new Map([...d.runs, ...d.downspouts].map((x) => [x.id, x] as const));
export const sameDrawing = (a: Drawing, b: Drawing): boolean => { const x = byId(a), y = byId(b); return x.size === y.size && [...x].every(([id, v]) => y.has(id) && alike(v, y.get(id))); };

/**
 * The draft over the drawing of NOW: a change agreed meanwhile (another phone, the client's link) stays, and only what the person did himself is laid over
 * it — what he took off, put on or changed. What he changed and somebody took off is off. Null — nothing of the draft is left to do.
 */
export function editOver(draft: SignedDraft, current: Drawing): { before: Drawing; now: Drawing } | null {
  const was = drawingSigned({ elements: draft.before }), is = drawingSigned({ elements: draft.now }), a = byId(was), b = byId(is);
  const lay = <T extends { id: ID }>(cur: readonly T[], his: readonly T[]): T[] => [
    ...cur.filter((x) => !a.has(x.id) || b.has(x.id)).map((x) => { const y = his.find((v) => v.id === x.id); return y && a.has(x.id) && !alike(a.get(x.id), y) ? y : x; }),
    ...his.filter((y) => !a.has(y.id) && !cur.some((x) => x.id === y.id)),
  ];
  const runs = lay(current.runs, is.runs), on = new Set(runs.map((r) => r.id));
  const now: Drawing = { ...current, runs, downspouts: lay(current.downspouts, is.downspouts).filter((x) => on.has(x.runId) || current.downspouts.some((y) => y.id === x.id && !current.runs.some((r) => r.id === y.runId))) };
  return sameDrawing(current, now) ? null : { before: current, now };
}

/** the drafts of a job's own drawings that still have something to do, over the drawings of now, by what they do («Убрать D3») */
export function draftsOfJob(db: DB, jobId: ID, edits: readonly SignedDraft[], t: Parameters<typeof signedEditTitle>[0]): { measurementId: ID; what: string }[] {
  const job = db.jobs.find((j) => j.id === jobId), e = job && db.estimates.find((x) => x.id === job.estimateId), g = gutterData(db);
  const own = new Set((measurementsOfJob(g, e) ?? []).map((m) => m.id));
  return edits.filter((d) => own.has(d.measurementId)).flatMap((d) => { const x = editOver(d, drawingOf(g, d.measurementId)); return x ? [{ measurementId: d.measurementId, what: signedEditTitle(t, x.before, x.now) }] : []; });
}

export const loadEdits = async (key: string): Promise<SignedDraft[]> => cleanEdits(await AsyncStorage.getItem(key).catch(() => null));
/** one after another: two quick saves never overtake each other */
let last: Promise<unknown> = Promise.resolve();
export function saveEdits(key: string, change: (list: SignedDraft[]) => SignedDraft[]): Promise<boolean> {
  const run = last.then(async () => {
    const list = change(await AsyncStorage.getItem(key).then(cleanEdits));
    await (list.length ? AsyncStorage.setItem(key, JSON.stringify(list)) : AsyncStorage.removeItem(key));
    return true;
  }).catch(() => false);
  last = run;
  return run;
}
