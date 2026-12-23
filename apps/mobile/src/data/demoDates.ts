/**
 * #4680: the demo is seeded once and stays as the person left it (#1182), so its dates grew old — a lead «waiting 27 days»,
 * last month's visits «did not happen». Opened on a later day, a record that is still exactly as it was seeded takes the
 * dates of a seed made now; what the person changed, added or deleted is left alone. «As seeded» is told by comparing with
 * the seed of that moment, not by a flag.
 */
import { demoToday } from "@/features/zone";
import type { Lang } from "@/i18n/translate";
import { normalizeDB } from "./normalize";
import { demoTemplate, makeSeed } from "./seed";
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

/** the language the demo was seeded in: its checklist template carries it (#1223) */
const seedLang = (db: DB): Lang => (["ru", "es"] as const).find((l) => db.checklistTemplates?.some((x) => x.name === demoTemplate(l).name)) ?? "en";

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
  const lang = seedLang(db);
  const current = normalizeDB(db, "demo") as unknown as Record<string, unknown>;
  const was = normalizeDB(makeSeed(lang, from), "demo") as unknown as Record<string, unknown>;
  const fresh = normalizeDB(makeSeed(lang, now), "demo") as unknown as Record<string, unknown>;
  const out = { ...current };
  for (const [key, list] of Object.entries(current)) {
    if (!Array.isArray(list)) continue;
    const seeded = byId(was[key]);
    const made = byId(fresh[key]);
    out[key] = (list as Row[]).map((r) => (made.has(r.id) && same(r, seeded.get(r.id)) ? made.get(r.id) : r));
  }
  return out as unknown as DB;
}
