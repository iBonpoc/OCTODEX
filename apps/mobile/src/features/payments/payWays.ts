/**
 * #4858 PR3б-1: the company's ways to be paid — the list the settings edit (Zelle, Venmo, Cash App, PayPal, a check, «Other» with
 * its own name). No react here: tested in test/payWays.test.ts.
 *
 * The list is `Company.payment.ways`, in the company's order. A company that never saved one has its ways in the old fields
 * (`zelle`, `checkPayableTo`) — those ARE its ways until the first save. On save the old fields are kept equal to the list's first
 * switched-on Zelle / check (the hand-over of #4968: else the mapping would take the «old field» back into the list).
 */
import type { Company, PayWay, PayWayKind } from "@/data/types";
import type { DictKey } from "@/i18n";
import { cleanPayText } from "@/cloud/companyMap";

export const PAY_WAY_KINDS: readonly PayWayKind[] = ["zelle", "venmo", "cash_app", "paypal", "check", "other"];
/** the server's limits (app.pay_ways_ok): 12 ways, a handle 120, a name 40 */
export const PAY_WAYS_MAX = 12;
export const PAY_HANDLE_MAX = 120;
export const PAY_LABEL_MAX = 40;

/** the brands keep their own names in every language (rule 7); a check and «Other» are words */
export const PAY_KIND_LABEL: Record<PayWayKind, DictKey> = {
  zelle: "pay.zelle",
  venmo: "pay.venmo",
  cash_app: "pay.cash_app",
  paypal: "pay.paypal",
  check: "pay.check",
  other: "pay.other",
};

type Payment = Company["payment"];

/** the ways as they are now: the saved list, else the old two fields as switched-on ways */
export function payWaysNow(p: Payment | undefined): PayWay[] {
  if (p?.ways) return p.ways;
  const zelle = cleanPayText(p?.zelle, PAY_HANDLE_MAX);
  const check = cleanPayText(p?.checkPayableTo, PAY_HANDLE_MAX);
  return [...(zelle ? [{ id: "zelle-1", kind: "zelle" as const, handle: zelle, on: true }] : []), ...(check ? [{ id: "check-1", kind: "check" as const, handle: check, on: true }] : [])];
}

/** the payment settings with this list: the old fields mirror its first switched-on Zelle / check (none — cleared) */
export function withPayWays(p: Payment, ways: PayWay[]): Payment {
  const first = (k: PayWayKind) => ways.find((w) => w.kind === k && w.on && cleanPayText(w.handle, PAY_HANDLE_MAX))?.handle;
  return { ...p, ways, zelle: first("zelle"), checkPayableTo: first("check") };
}

/** the way's name in a list: the brand, «Чек», or the company's own name of «Other» */
export function payWayName(w: Pick<PayWay, "kind" | "label">, t: (k: DictKey) => string): string {
  return w.kind === "other" ? w.label || t("pay.other") : t(PAY_KIND_LABEL[w.kind]);
}

/** what a way needs before it is saved: a handle (where to send the money / whom a check is payable to); «Other» — its name */
export function payWayReady(w: Pick<PayWay, "kind" | "handle" | "label">): boolean {
  if (w.kind === "other") return !!cleanPayText(w.label, PAY_LABEL_MAX);
  return !!cleanPayText(w.handle, PAY_HANDLE_MAX);
}

/** a way cleaned as the server takes it (the name only for «Other»; an empty handle is left out) */
export function cleanPayWay(w: PayWay): PayWay {
  const handle = cleanPayText(w.handle, PAY_HANDLE_MAX);
  const label = w.kind === "other" ? cleanPayText(w.label, PAY_LABEL_MAX) : "";
  return { id: w.id, kind: w.kind, on: w.on, ...(handle ? { handle } : {}), ...(label ? { label } : {}) };
}

/** a new id unique in the list (≤ 40, the server's limit) */
export function newPayWayId(ways: PayWay[], kind: PayWayKind): string {
  const used = new Set(ways.map((w) => w.id));
  let n = 1;
  while (used.has(`${kind}-${n}`)) n++;
  return `${kind}-${n}`;
}

/** add or replace (by id) — a new one goes last; never more than PAY_WAYS_MAX */
export function savePayWay(ways: PayWay[], w: PayWay): PayWay[] {
  const clean = cleanPayWay(w);
  if (ways.some((x) => x.id === w.id)) return ways.map((x) => (x.id === w.id ? clean : x));
  return ways.length >= PAY_WAYS_MAX ? ways : [...ways, clean];
}

/** «Выше» / «Ниже»: one place up or down; at the edge — as it was */
export function movePayWay(ways: PayWay[], id: string, by: -1 | 1): PayWay[] {
  const i = ways.findIndex((w) => w.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= ways.length) return ways;
  const next = [...ways];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** the company can be paid some way: a switched-on way that is ready (a handle; «Other» — its name) — the setup's «documents» step */
export const hasPayWay = (p: Payment | undefined): boolean => payWaysNow(p).some((w) => w.on && payWayReady(w));

/** «＋ Добавить способ» starts with a way the list does not have yet (Zelle, then Venmo…); all there — «Other» */
export const firstFreeKind = (ways: PayWay[]): PayWayKind => PAY_WAY_KINDS.find((k) => k !== "other" && !ways.some((w) => w.kind === k)) ?? "other";

export const togglePayWay = (ways: PayWay[], id: string): PayWay[] => ways.map((w) => (w.id === id ? { ...w, on: !w.on } : w));
export const removePayWay = (ways: PayWay[], id: string): PayWay[] => ways.filter((w) => w.id !== id);
