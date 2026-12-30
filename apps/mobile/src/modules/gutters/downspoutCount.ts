/**
 * #5517 (the founder 30.12: «по поводу изменить число elbow, outlet и крепеж… нужно спрашивать»): a person changed the number of downspouts in the
 * estimate — what else of its measurement goes with it, by the ENGINE: the drawing is counted again without (or with more of) the downspouts the line is
 * of, by the company's rules and the version its lines were written with. Never a proportion. Pure; the drawing itself is not changed.
 *
 * The estimate has the downspouts in two lines: their pipe in feet (10 ft a storey, each) and their installation by the piece, by the gutter's storey.
 * How many of them a new quantity is — by what each of the drawing's downspouts gives the line; feet no number of them makes are a length, not a number.
 * WHICH of them went is not known. Every way it could be is counted: what is the same whichever it was is offered; what depends on it is only said, with
 * the numbers it may be. What a person typed or deleted is never changed.
 */
import { computeGutterParts, dec, type CustomLine, type PartQty } from "@octo/estimating-engine";
import type { DB } from "@/data/types";
import type { LinkedQty } from "@/modules/registry";
import { drawnNow } from "./canvas/readDrawing";
import { gutterData } from "./data";
import { tFor } from "@/i18n/translate";
import { linesOfAll, type LineDescribe, type LineSource } from "./estimate";
import { lineDescribe } from "./lineDescribe";
import { toMeasurement, type Drawing, type DrawnDownspout } from "./geometry";
import { matchKey } from "./prices";
import { readLenFormat, readRules, rulesOfVersion } from "./settings";

type Ours = CustomLine & { source: LineSource };
const isOurs = (l: CustomLine): l is Ours => (l.source as Partial<LineSource> | undefined)?.module === "gutters" && typeof (l.source as Partial<LineSource>).key === "string";
/** the works of the old system: how many new downspouts go up says nothing of them */
const isOldWork = (key: string) => /\|work=(system_removal|haul|tearoff|tearoff_ds|guard_remove)(\||$)/.test(key);
/** the lines the downspouts themselves are in */
const isDownspout = (p: PartQty) => p.use !== "purchase" && (p.key.startsWith("ds.") || p.key.startsWith("labor.downspout."));
/** the number in the line is the one «Изменить» wrote (#5517), not a person's */
const ofAnswer = (l: Ours) => {
  const q = num(l.source.linked?.qty);
  return q !== undefined && q === num(l.quantity);
};
/** the most ways of «which ones» counted; more — nothing is offered */
const WAYS_MAX = 80;

const num = (q: unknown): number | undefined => {
  try {
    const n = dec(String(q)).toNumber();
    return Number.isFinite(n) && n >= 0 ? n : undefined;
  } catch {
    return undefined;
  }
};
/** the downspout but its place: two of one kind take the same parts */
const kindOf = (x: DrawnDownspout, d: Drawing) => {
  const { id: _i, runId, atIn: _a, along: _l, seq: _s, no: _n, auto: _u, checkOk: _c, ...own } = x, r = d.runs.find((y) => y.id === runId);
  return JSON.stringify([Object.entries(own).sort(([a], [b]) => (a < b ? -1 : 1)), Object.entries(r?.attrs ?? {}).sort(([a], [b]) => (a < b ? -1 : 1))]);
};
/** every way to take `sum` of these, each at most `max` times */
function ways(gives: readonly number[], max: readonly number[], sum: number): number[][] | undefined {
  const out: number[][] = [];
  const go = (i: number, left: number, took: number[]): boolean => {
    if (i === gives.length) return left === 0 ? out.push(took) <= WAYS_MAX : true;
    for (let n = 0; n <= max[i]! && n * gives[i]! <= left; n++) if (!go(i + 1, left - n * gives[i]!, [...took, n])) return false;
    return true;
  };
  return go(0, sum, []) ? out : undefined;
}

export function downspoutLinked(db: Pick<DB, "moduleData" | "company">, lines: readonly CustomLine[], lineId: string, was: string): LinkedQty | null {
  const line = lines.find((l) => l.id === lineId), s = line && isOurs(line) ? line.source : undefined;
  if (!line || !s || s.gone || !s.measurementId || line.unit !== s.unit || (line.optional && !line.selected)) return null;
  const from = num(was), to = num(line.quantity), base = num(s.qty);
  // (the editor takes no line of quantity 0: it is deleted, or typed anew)
  if (from === undefined || !to || base === undefined || from === to) return null;
  const mine = lines.filter((l): l is Ours => isOurs(l) && l.source.measurementId === s.measurementId && !l.source.gone);
  // a copy the person made: how many of the job's downspouts are in which — not known
  if (mine.filter((l) => l.source.key === s.key).length > 1) return null;

  const g = gutterData(db as DB), m = g.measurements.find((x) => x.id === s.measurementId);
  const d = m && drawnNow(m, g.elements.filter((x) => x.measurementId === m.id));
  if (!d?.runs.length) return null;
  const settings = db.company?.modules?.gutters?.settings, rules = rulesOfVersion(settings, s.engineVersion ?? 0), method = readRules(settings).corner;
  const partsOf = (downspouts: DrawnDownspout[]) => computeGutterParts(toMeasurement({ ...d, downspouts }, { method }), rules).parts;
  const counts = (parts: readonly PartQty[], describe?: LineDescribe) => linesOfAll(parts, [], () => "", () => "", undefined, undefined, undefined, s.engineVersion, describe);
  const qtys = (parts: readonly PartQty[]) => new Map(counts(parts).map((l) => [l.source!.key, Number(l.quantity)]));
  const all = partsOf(d.downspouts), now = qtys(all);
  if (!all.some((p) => isDownspout(p) && matchKey(p) === s.key)) return null;
  // the drawing or the rules are not the ones the line was written by: «Обновить смету» comes first
  if (now.get(s.key) !== base) return null;

  // the downspouts of the line, by kind: what each gives it, and what else goes with it
  const kinds = new Map<string, { gives: number; of: DrawnDownspout[] }>();
  const seen = new Map<string, string | null>();
  for (const x of d.downspouts) {
    if (x.chain || x.outletOnly || x.install === false) continue;
    const kind = kindOf(x, d);
    if (!seen.has(kind)) {
      const rest = partsOf(d.downspouts.filter((y) => y !== x)), left = new Map(rest.map((p) => [p.key, p.qty]));
      const gives = base - (qtys(rest).get(s.key) ?? 0);
      const parts = new Map(all.map((p) => [p.key, p.qty]));
      const takes = [...new Set([...parts.keys(), ...left.keys()])].sort().map((k) => [k, dec(parts.get(k) ?? "0").sub(left.get(k) ?? "0").toString()]).filter(([, q]) => Number(q) !== 0);
      // (a pipe's own end of the gutter is one place: another downspout there is another way)
      seen.set(kind, gives > 0 ? JSON.stringify([takes, x.endOutlet ?? ""]) : null);
      if (gives > 0 && !kinds.has(seen.get(kind)!)) kinds.set(seen.get(kind)!, { gives, of: [] });
    }
    const k = seen.get(kind);
    if (k) kinds.get(k)!.of.push(x);
  }
  const groups = [...kinds.values()];
  if (!groups.length) return null;
  const drawn = groups.reduce((n, k) => n + k.of.length, 0);

  /** the estimate with this quantity in the line: the count of each way it could be; none — it is no number of downspouts */
  const counted = (q: number): { n: Set<number>; of: ReadonlyMap<string, number>[]; parts: PartQty[][] } | undefined => {
    if (q === base) return { n: new Set([drawn]), of: [now], parts: [all] };
    const less = q < base, sum = Math.abs(base - q);
    const ws = ways(groups.map((k) => k.gives), groups.map((k) => (less ? k.of.length : Math.floor(sum / k.gives))), sum);
    if (!ws?.length) return undefined;
    const parts = ws.map((w) => {
      const off = new Set(less ? w.flatMap((n, i) => groups[i]!.of.slice(0, n).map((x) => x.id)) : []);
      const more = less ? [] : w.flatMap((n, i) => Array.from({ length: n }, (_, j): DrawnDownspout => { const { endOutlet: _e, ...x } = groups[i]!.of[0]!; return { ...x, id: `${x.id}+${j}` }; }));
      return partsOf([...d.downspouts.filter((x) => !off.has(x.id)), ...more]);
    });
    return {
      parts,
      n: new Set(ws.map((w) => drawn + (less ? -1 : 1) * w.reduce((a, b) => a + b, 0))),
      of: parts.map(qtys),
    };
  };
  const then = counted(to);
  if (!then) return null;
  const before = counted(from);

  const values = (c: typeof then, key: string) => [...new Set(c.of.map((x) => x.get(key) ?? 0))].sort((a, b) => a - b);
  const out: LinkedQty = { titleKey: "mod.gutters.dsCount.title", noteKey: "mod.gutters.dsCount.note", params: {}, words: [], change: [], byHand: [], depends: [] };
  for (const l of mine) {
    const key = l.source.key;
    if (l.id === line.id || l.unit !== l.source.unit || isOldWork(key)) continue;
    const want = values(then, key), had = before ? values(before, key) : [], drawnQty = now.get(key) ?? 0, have = num(l.quantity);
    if (!ofAnswer(l) && want.every((q) => q === drawnQty) && had.every((q) => q === drawnQty)) continue; // not of the downspouts
    if (have === undefined || (want.length === 1 && want[0] === have)) continue;
    const row = { id: l.id, name: l.name, from: String(l.quantity), unit: l.unit };
    // the module's own number, or the one an answer to this very question wrote — else a person's
    const ours = have === num(l.source.qty) || ofAnswer(l);
    if (!ours || drawnQty !== num(l.source.qty) || mine.filter((x) => x.source.key === key).length > 1) out.byHand.push({ ...row, to: want.map(String) });
    else if (want.length > 1) out.depends.push({ ...row, to: want.map(String) });
    else out.change.push({ ...row, to: String(want[0]) });
  }
  // as the question names them: the elbows, the outlets, then the rest in the estimate's order
  const rank = (id: string) => { const key = mine.find((l) => l.id === id)!.source.key; return /part=elbow(\||$)/.test(key) ? 0 : /part=(end_)?outlet(\||$)/.test(key) ? 1 : 2; };
  for (const list of [out.change, out.byHand, out.depends]) list.sort((a, b) => rank(a.id) - rank(b.id));
  // nothing sure to offer — no question
  if (!out.change.length) return null;
  // the words under those lines say the number too («9 × 10′ lengths»): in the language the module wrote them in; a person's own stay
  const said = (parts: readonly PartQty[], how: LineDescribe) => new Map(counts(parts, how).map((l) => [l.source!.key, l.description]));
  const fmt = readLenFormat((settings as { lenFormat?: unknown } | undefined)?.lenFormat);
  const how = (["en", "es", "ru"] as const).map((lang) => lineDescribe(tFor(lang), fmt)).find((f) => {
    const w = said(all, f);
    return mine.some((l) => l.source.description && w.get(l.source.key) === l.source.description);
  });
  if (how) {
    const base1 = said(all, how), next = then.parts.map((x) => said(x, how));
    for (const l of mine.filter((x) => x.id === line.id || out.change.some((c) => c.id === x.id))) {
      const key = l.source.key, to = new Set(next.map((x) => x.get(key)));
      const ours = l.description === l.source.description || l.source.linked?.text === (l.description ?? "");
      if (!l.source.description || !ours || base1.get(key) !== l.source.description) continue;
      // it depends on which one went — better no words than wrong ones
      const text = to.size === 1 ? [...to][0] : undefined;
      if (text !== l.description) out.words.push({ id: l.id, ...(l.description ? { from: l.description } : {}), ...(text ? { to: text } : {}) });
    }
  }
  const one = (x: Set<number> | undefined) => (x?.size === 1 ? [...x][0] : undefined);
  const n = one(then.n);
  if (n === undefined) out.noteKey = "mod.gutters.dsCount.noteAny";
  else if (line.unit === "ft") out.noteKey = "mod.gutters.dsCount.noteFt";
  out.params = { drawn, now: n ?? "", ft: String(line.quantity) };
  return out;
}
