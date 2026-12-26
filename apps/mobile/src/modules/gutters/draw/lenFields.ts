/**
 * The fields of the length window (#3319, founder 09.12 «да» by the mock-up v3; #3883): which fields each unit has, how a length is
 * written into them and read back, the fraction typed by digits, and what is wrong. Pure — the window and its tests share it.
 *
 * ft+in — feet · inches · fraction; in — inches · fraction («= 13′ 3 1/2″» under them); cm — cm · mm; m — m · cm · mm; mm — one mm field.
 * The length is kept in inches to 1/16″ (`DENOM`); the metric fields hold whole millimetres (the tape steps by 1 mm).
 */
import { MAX_RUN_IN } from "../canvas/attrs";
import { DENOM, MM_PER_IN, type LenUnit } from "../canvas/format";

export type LenField = "ft" | "in" | "frac" | "m" | "cm" | "mm";
export type LenVals = Partial<Record<LenField, string>>;
/** what is wrong with the fields: the inches 12 or more, the fraction is no fraction, a part of a metric length too big, no length at all */
export type LenBad = "in12" | "frac" | "cm100" | "mm10" | "len" | null;

/** the fields of a unit, in the order they are typed (the last one's return key applies) */
export const FIELDS_OF: Record<LenUnit, readonly LenField[]> = {
  ftin: ["ft", "in", "frac"],
  in: ["in", "frac"],
  m: ["m", "cm", "mm"],
  cm: ["cm", "mm"],
  mm: ["mm"],
};
export const isMetric = (u: LenUnit): u is "m" | "cm" | "mm" => u === "m" || u === "cm" || u === "mm";

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
/** a fraction in sixteenths as it is typed and shown in the field: «1/2», «3/16», «» at 0 — one way of writing (no glyphs ½ here) */
export function fracText(k16: number): string {
  const k = Math.max(0, Math.min(DENOM - 1, Math.round(k16)));
  if (!k) return "";
  const g = gcd(k, DENOM);
  return `${k / g}/${DENOM / g}`;
}

/**
 * The fraction typed by digits (#3319 v2): «3/16», «3\16» (the backslash is next to the slash on some keyboards), «1/2», spaces around
 * are fine; empty or «0» — none. In sixteenths; anything else — null: «3/17» (no 17ths), «5/0», «16/16» (a whole inch is the inches'), «/».
 */
export function parseFrac(text: string): number | null {
  const s = text.trim();
  if (s === "" || s === "0") return 0;
  const m = /^(\d{1,2})\s*[/\\]\s*(\d{1,2})$/.exec(s);
  if (!m) return null;
  const num = Number(m[1]);
  const den = Number(m[2]);
  if (!den || DENOM % den !== 0 || num >= den) return null;
  return (num * DENOM) / den;
}
/** the fraction field once it loses the focus: «3\16» → «3/16», «8/16» → «1/2»; a wrong one stays as typed (the warning says why) */
export const normFrac = (text: string): string => {
  const k = parseFrac(text);
  return k === null ? text : fracText(k);
};

/** «13′ 3 1/2″» — feet and inches with the fraction written as in the field (the line under the inches, #3319 v2) */
export function ftInText(inches: number): string {
  const e = Math.max(0, Math.round(inches * DENOM));
  const ft = Math.floor(e / (12 * DENOM));
  const i = Math.floor((e % (12 * DENOM)) / DENOM);
  const f = fracText(e % DENOM);
  const ins = f ? (i ? `${i} ${f}` : f) : i ? String(i) : "";
  if (!ft) return `${ins || "0"}″`;
  return ins ? `${ft}′ ${ins}″` : `${ft}′`;
}

/** whole millimetres split into the unit's fields: m → m · cm · mm, cm → cm · mm, mm → mm */
export function mmParts(mm: number, unit: "m" | "cm" | "mm"): LenVals {
  const n = Math.max(0, Math.round(mm));
  if (unit === "mm") return { mm: String(n) };
  if (unit === "cm") return { cm: String(Math.floor(n / 10)), mm: String(n % 10) };
  return { m: String(Math.floor(n / 1000)), cm: String(Math.floor((n % 1000) / 10)), mm: String(n % 10) };
}

/** the words of the metric units: the app's language (design-review #3319 №1, rule 7 — «10 м 8 см 5 мм» beside the fields «м · см · мм»); Latin by default */
export type MetricWords = { m: string; cm: string; mm: string };
const LATIN: MetricWords = { m: "m", cm: "cm", mm: "mm" };

/** a metric length as the fields show it, en-US numbers (rule 7): «10 m 8 cm 5 mm», «10 cm 5 mm», «7,290 mm»; a part at 0 is left out */
export function fmtMetric(mm: number, unit: "m" | "cm" | "mm", w: MetricWords = LATIN): string {
  const p = mmParts(mm, unit);
  const n = (v?: string) => Number(v ?? 0);
  const us = (v: number) => v.toLocaleString("en-US");
  if (unit === "mm") return `${us(n(p.mm))} ${w.mm}`;
  const out: string[] = [];
  if (unit === "m" && n(p.m)) out.push(`${us(n(p.m))} ${w.m}`);
  if (n(p.cm)) out.push(`${us(n(p.cm))} ${w.cm}`);
  if (n(p.mm) || !out.length) out.push(`${n(p.mm)} ${w.mm}`);
  return out.join(" ");
}

/** a length in inches written into the unit's fields (opening the window, a unit picked, «По рисунку») */
export function lenVals(inches: number, unit: LenUnit): LenVals {
  if (isMetric(unit)) return mmParts(inches * MM_PER_IN, unit);
  const e = Math.max(0, Math.round(inches * DENOM));
  const frac = fracText(e % DENOM);
  const whole = Math.floor(e / DENOM);
  if (unit === "in") return { in: String(whole), frac };
  return { ft: String(Math.floor(whole / 12)), in: String(whole % 12), frac };
}

/** a part typed: «» is 0, digits only (en-US: «1,250» groups thousands — the comma goes); anything else — NaN */
const whole = (v: string | undefined): number => {
  const s = (v ?? "").trim().replace(/,(?=\d{3}(\D|$))/g, "");
  if (s === "") return 0;
  return /^\d+$/.test(s) ? Number(s) : NaN;
};

/** the millimetres the metric fields say, whole; NaN — a part is no number */
export function valsMm(v: LenVals, unit: "m" | "cm" | "mm"): number {
  return whole(v.m) * (unit === "m" ? 1000 : 0) + whole(v.cm) * (unit === "mm" ? 0 : 10) + whole(v.mm);
}

/** the number beside a map's scale bar in the unit the person said (#3557), inches to 1/16″: «9» metres — 29′ 6 5/16″; null — no number, 0 or over the limit */
export function barLength(text: string, unit: "ft" | "m"): number | null {
  const s = text.trim().replace(/,(?=\d{3}(\D|$))/g, "").replace(",", ".");
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(s)) return null;
  const n = Math.round((unit === "ft" ? Number(s) * 12 : (Number(s) * 1000) / MM_PER_IN) * DENOM) / DENOM;
  return n > 0 && n <= MAX_RUN_IN ? n : null;
}

/** #4163: every field of the unit left empty — in the gutter's window this is «no length by hand»: the line's own length again */
export const blankVals = (v: LenVals, unit: LenUnit): boolean => FIELDS_OF[unit].every((f) => !(v[f] ?? "").trim());

/**
 * The fields read back (every keystroke): the length in inches to 1/16″, or why not. The parts are checked first, so the warning
 * names the field (crm-review 09.12: «12″+, 3/17, 5/0 — подсказка, „Применить“ не даёт»); then the length itself (0 or over the limit).
 */
export function readVals(v: LenVals, unit: LenUnit): { len: number | null; bad: LenBad } {
  if (isMetric(unit)) {
    if (unit !== "mm" && whole(v.mm) >= 10) return { len: null, bad: "mm10" };
    if (unit === "m" && whole(v.cm) >= 100) return { len: null, bad: "cm100" };
    const mm = valsMm(v, unit);
    if (!Number.isFinite(mm)) return { len: null, bad: "len" };
    const n = Math.round((mm / MM_PER_IN) * DENOM) / DENOM;
    return n > 0 && n <= MAX_RUN_IN ? { len: n, bad: null } : { len: null, bad: "len" };
  }
  const k = parseFrac(v.frac ?? "");
  if (k === null) return { len: null, bad: "frac" };
  const i = whole(v.in);
  if (unit === "ftin" && i >= 12) return { len: null, bad: "in12" };
  const f = unit === "ftin" ? whole(v.ft) : 0;
  if (!Number.isFinite(i) || !Number.isFinite(f)) return { len: null, bad: "len" };
  const n = (f * 12 + i) + k / DENOM;
  return n > 0 && n <= MAX_RUN_IN ? { len: n, bad: null } : { len: null, bad: "len" };
}

/** the tape's marks of a unit: sixteenths of an inch, or millimetres in metric (the tape steps by 1 mm, #3319 v2) */
export const marksOf = (inches: number, unit: LenUnit): number => (isMetric(unit) ? Math.round(inches * MM_PER_IN) : Math.round(inches * DENOM));
/** the fields of the tape's marks */
export const valsOfMarks = (m: number, unit: LenUnit): LenVals => (isMetric(unit) ? mmParts(m, unit) : lenVals(m / DENOM, unit));
/** what the length in the fields says under the tape and in «По рисунку»: the unit picked — metric in m/cm/mm, never feet (#3883) */
export function lenText(inches: number, unit: LenUnit, w?: MetricWords): string {
  if (isMetric(unit)) return fmtMetric(inches * MM_PER_IN, unit, w);
  if (unit === "in") {
    const e = Math.max(0, Math.round(inches * DENOM));
    const f = fracText(e % DENOM);
    const w = Math.floor(e / DENOM);
    return `${f ? (w ? `${w} ${f}` : f) : w}″`;
  }
  return ftInText(inches);
}

/**
 * The inches are typed to the end in ft+in — the cursor goes to the fraction by itself (#3319 v2, crm-review: 10 taps for «23′ 11 3/16″»):
 * a first digit 2–9 can not be followed by another (inches are under 12), «0» is complete, «1» waits for 10/11; two digits are complete.
 */
export const inchesDone = (text: string): boolean => /^[02-9]$/.test(text) || /^1[01]$/.test(text);

/**
 * #3920: the fields a wrong input is in — they get the red frame (DS §11 п.2), the words stand under the row. A length out of range
 * («len») is the whole row's: every field of the unit.
 */
export function badFields(bad: LenBad, unit: LenUnit): readonly LenField[] {
  if (bad === null) return [];
  if (bad === "in12") return ["in"];
  if (bad === "frac") return ["frac"];
  if (bad === "cm100") return ["cm"];
  if (bad === "mm10") return ["mm"];
  return FIELDS_OF[unit];
}
