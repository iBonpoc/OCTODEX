/**
 * #4680: the demo is seeded once and stays as the person left it (#1182), so its dates grew old — a lead «waiting 27 days»,
 * last month's visits «did not happen». Opened on a later day, a record that is still exactly as it was seeded takes the
 * dates of a seed made now; what the person changed, added or deleted is left alone. «As seeded» is told by comparing with
 * the seed of that moment, not by a flag.
 */
import { demoToday } from "@/features/zone";
import { normalizeDB } from "./normalize";
import { makeSeed } from "./seed";
import type { DB } from "./types";

const MINUTE = 60_000;
const DAY = 86_400_000;
/** two calls of the clock inside one seeding, and the same seed made again, differ by no more than this */
const SAME_MOMENT_MS = 5_000;

/** when the dates now in the store were made: from moments nobody can edit (a lead's arrival, a note, a payment) */
function seededAt(db: DB, now: number): number | null {
  const marks: [string | undefined, number][] = [
    [db.leads?.find((x) => x.id === "l1")?.receivedAt, 4 * MINUTE],
    [db.leads?.find((x) => x.id === "l2")?.receivedAt, 22 * MINUTE],
    [db.leads?.find((x) => x.id === "l3")?.receivedAt, 95 * MINUTE],
    [db.notes?.find((x) => x.id === "n1")?.at, 10 * DAY],
    [db.notes?.find((x) => x.id === "n2")?.at, 5 * DAY],
    [db.payments?.find((x) => x.id === "pay5")?.at, 8 * DAY],
  ];
  const found = marks.map(([at, ago]) => (at ? Date.parse(at) + ago : NaN)).filter((t) => t <= now + SAME_MOMENT_MS);
  return found.length ? Math.max(...found) : null;
}

/** the languages a demo may have been seeded in: its checklist texts come in it (#1223), and the person may rename them */
const LANGS = ["en", "ru", "es"] as const;

const MOMENT = /^\d{4}-\d{2}-\d{2}T/;
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a === "string" && typeof b === "string") return MOMENT.test(a) && MOMENT.test(b) && Math.abs(Date.parse(a) - Date.parse(b)) <= SAME_MOMENT_MS;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => same(x[k], y[k]));
}

type Row = { id: string };
const byId = (list: unknown) => new Map((Array.isArray(list) ? (list as Row[]) : []).map((r) => [r.id, r]));

/** the same object when there is nothing to move (the demo is of today, or nothing of the seed is left to tell by) */
export function refreshDemoDates(db: DB, now: number = Date.now()): DB {
  const from = seededAt(db, now);
  if (from === null || demoToday(from) === demoToday(now)) return db;
  const made = (at: number) => LANGS.map((l) => normalizeDB(makeSeed(l, at), "demo") as unknown as Record<string, unknown>);
  const current = normalizeDB(db, "demo") as unknown as Record<string, unknown>;
  const was = made(from);
  const fresh = made(now);
  const out = { ...current };
  /** invoices the person changed: the money taken on them keeps its date too (the invoice says when it was paid) */
  const keptInvoices = new Set<string>();
  // invoices before payments
  const keys = Object.keys(current).sort((a, b) => Number(b === "invoices") - Number(a === "invoices"));
  for (const key of keys) {
    const list = current[key];
    if (!Array.isArray(list)) continue;
    const seeded = was.map((d) => byId(d[key]));
    const next = fresh.map((d) => byId(d[key]));
    out[key] = (list as (Row & { invoiceId?: string })[]).map((r) => {
      const l = key === "payments" && r.invoiceId && keptInvoices.has(r.invoiceId) ? -1 : seeded.findIndex((m) => same(r, m.get(r.id)));
      const made = l < 0 ? undefined : next[l]!.get(r.id);
      if (!made && key === "invoices") keptInvoices.add(r.id);
      return made ?? r;
    });
  }
  return out as unknown as DB;
}
