/**
 * The number a person types (DS А6.2): «-100», «abc», «1e5», «12,50» are errors under the field, never a quiet zero.
 * Parsing is the engine's (rule 8); this file cleans the text before the engine sees it (spaces, signs, commas — an iPhone in
 * a region with a decimal comma has no «.» on its number keyboard), refuses what would be rounded or read in a surprising way,
 * and formats the way the US writes numbers.
 *
 * Commas (founder's director, 12.11.2026): with a «.» the commas are thousands («1,234.50»); without one, a single comma with
 * 1–2 digits after it is the decimal («12,5», «12,50» → 12.50), exactly 3 digits after it (and 1–3 before) are thousands
 * («1,500» → 1500); anything else («1,2,3», «12,5000») is an error. The first thousands group never starts with 0 (#3325): «0,500» is
 * an error, not $500 — nobody writes five hundred so, it is a half with a decimal comma.
 *
 * In a PERCENT the comma is always the decimal (#5051): there are no thousands of percent, and an iPhone in RU / ES has no «.» —
 * «8,875» is 8.875, «0,500» is 0.5. One reading for every percent field; the number of decimals is the field's (past it — an error).
 */
import { fmtUsd, parseMoneyToCents, parsePctToBps, parsePctToPpm, parseQty } from "@octo/estimating-engine";

export type NumberKind = "money" | "percent" | "qty" | "integer";

/** `ok` — a value; `empty` — nothing typed; `partial` — unfinished («2,», «.»), no error yet; `bad` — not a number;
 *  `over` — a number, but past the field's ceiling: the words say the ceiling, not how to write it (#5051) */
export type Parsed<V> = { state: "empty" } | { state: "partial" } | { state: "bad"; over?: true } | { state: "ok"; value: V };

/** the ceilings: a number past them is an error, never a number the phone cannot hold */
export const MAX_CENTS = 99_999_999_999; // $999,999,999.99
export const MAX_BPS = 1_000_000; // 10,000 %
export const MAX_WHOLE = 999_999_999;
const MAX_QTY_INT_DIGITS = 9;
const MAX_QTY_FRAC_DIGITS = 4;
const MAX_RATE_FRAC_DIGITS = 4;

/** the text for the engine: plain digits and at most one dot; null = not a number; "" = nothing typed; "partial" = unfinished */
export function cleanNumber(text: string, signs: string): string | null | "" | "partial" {
  const s = text.replace(new RegExp(`[\\s${signs}]`, "g"), "");
  if (s === "") return "";
  if (!/^[\d.,]+$/.test(s)) return null;
  const hasDot = s.includes(".");
  const commas = (s.match(/,/g) ?? []).length;
  if (commas === 0) {
    if (s === ".") return "partial";
    return (s.match(/\./g) ?? []).length > 1 ? null : s;
  }
  if (hasDot) {
    // «1,234.50»: the commas are thousands groups before the dot
    return /^[1-9]\d{0,2}(,\d{3})*\.\d*$/.test(s) ? s.replace(/,/g, "") : null;
  }
  // every group after the first is exactly 3 digits: thousands («1,500», «1,234,567»)
  if (/^[1-9]\d{0,2}(,\d{3})+$/.test(s)) return s.replace(/,/g, "");
  if (/^\d*,$/.test(s)) return /^\d+,$/.test(s) ? "partial" : null;
  // one comma, 1–2 digits after it: the decimal
  if (commas === 1 && /^\d*,\d{1,2}$/.test(s)) return (s.startsWith(",") ? "0" : "") + s.replace(",", ".");
  return null;
}

const fracDigits = (s: string) => (s.includes(".") ? s.split(".")[1]!.length : 0);

/** #5051: a percent for the engine: the comma is the decimal, zeros at the end say nothing («0,500» is 0.5). As `cleanNumber` */
export function cleanPercent(text: string): string | null | "" | "partial" {
  const s = text.replace(/[\s%]/g, "").replace(/,/g, ".");
  if (s === "") return "";
  if (!/^\d*\.?\d*$/.test(s)) return null;
  if (s.endsWith(".")) return "partial";
  if (!s.includes(".")) return s;
  return (s.startsWith(".") ? "0" : "") + s.replace(/\.?0+$/, "");
}

function parseWith<V>(c: string | null, finish: (clean: string) => Parsed<V>): Parsed<V> {
  if (c === null) return { state: "bad" };
  if (c === "") return { state: "empty" };
  if (c === "partial") return { state: "partial" };
  return finish(c);
}

export function parseCents(text: string): Parsed<number> {
  return parseWith<number>(cleanNumber(text, "$"), (c) => {
    if (fracDigits(c) > 2) return { state: "bad" };
    const v = parseMoneyToCents(c);
    return v === null || v > MAX_CENTS ? { state: "bad" } : { state: "ok", value: v };
  });
}
/** #5571: what is spent — a minus before it says the same («-800», «−800» → 800); a minus alone is unfinished. Only for a cost, never a client's price */
export function parseSpent(text: string): Parsed<number> {
  const s = text.replace(/^(\s*\$?\s*)[-−–]/, "$1");
  const p = parseCents(s);
  return s !== text && p.state === "empty" ? { state: "partial" } : p;
}
export function parseBps(text: string): Parsed<number> {
  return parseWith<number>(cleanPercent(text), (c) => {
    if (fracDigits(c) > 2) return { state: "bad" };
    const v = parsePctToBps(c);
    if (v === null) return { state: "bad" };
    return v > MAX_BPS ? { state: "bad", over: true } : { state: "ok", value: v };
  });
}
/** #869: a percent with a ceiling (a deposit or a progress bill is at most 100 %): above it is an error under the field, never a
 *  quiet cut to the ceiling */
export function parseBpsUpTo(text: string, maxBps: number): Parsed<number> {
  const p = parseBps(text);
  return p.state === "ok" && p.value > maxBps ? { state: "bad", over: true } : p;
}
/** #5051: a tax rate (up to four decimals, 0…100 %) in ppm — the comma is the decimal, as in every percent: «8,875» is 8.875 % */
export function parseRate(text: string): Parsed<number> {
  return parseWith<number>(cleanPercent(text), (c) => {
    if (fracDigits(c) > MAX_RATE_FRAC_DIGITS) return { state: "bad" };
    const v = parsePctToPpm(c);
    // plain digits the engine refuses: above 100 %
    return v === null ? { state: "bad", over: true } : { state: "ok", value: v };
  });
}
/** #869: what a typed text does to the value: a number → that number; empty → `emptyValue` (a sum's 0, «no deposit» — null; none — a
 *  quantity: empty is an error, #5065); unfinished («12,») or not a number → nothing (undefined), the value stays and the field says why */
export function typedValue<V>(p: Parsed<V>, emptyValue: V | undefined): V | undefined {
  return p.state === "ok" ? p.value : p.state === "empty" ? emptyValue : undefined;
}
export function parseQuantity(text: string): Parsed<string> {
  return parseWith<string>(cleanNumber(text, ""), (c) => {
    if (fracDigits(c) > MAX_QTY_FRAC_DIGITS || c.split(".")[0]!.length > MAX_QTY_INT_DIGITS) return { state: "bad" };
    const v = parseQty(c);
    return v === null ? { state: "bad" } : { state: "ok", value: v };
  });
}
/** #5065: a quantity of a line (an order to a supplier, a part of a kit): zero is no quantity */
export function parseQuantityAboveZero(text: string): Parsed<string> {
  const p = parseQuantity(text);
  return p.state === "ok" && Number(p.value) <= 0 ? { state: "bad" } : p;
}
export function parseWhole(text: string): Parsed<number> {
  return parseWith<number>(cleanNumber(text, ""), (c) => {
    if (c.includes(".")) return { state: "bad" };
    const n = Number(c);
    return Number.isSafeInteger(n) && n <= MAX_WHOLE ? { state: "ok", value: n } : { state: "bad" };
  });
}

/** #5065: a whole number with its ends («Действует, дней»: 1…180) — past them is an error, never a quiet cut to the end */
export function parseWholeIn(text: string, min: number, max: number): Parsed<number> {
  const p = parseWhole(text);
  return p.state === "ok" && (p.value < min || p.value > max) ? { state: "bad" } : p;
}

/** on leaving the field: the US format — money `1,234.50` (the engine's `fmtUsd`), a percent without trailing zeros */
export const formatCents = (c: number): string => fmtUsd(c).replace("$", "");
export const formatBps = (b: number) => String(b / 100);
export const formatWhole = (n: number) => n.toLocaleString("en-US");

/**
 * The field shows `text`; the screen's value is `value` (the engine's, or the screen's own). After an outer change the text is
 * rewritten only when it no longer says the value: a right text of the same value stays (the person is typing), a text that
 * is not a number or is empty — for a field that cannot be empty — is replaced. `emptyValue`: what an empty text means
 * (money 0), none — an empty quantity is an error, not a value.
 */
export function needsResync<V>(p: Parsed<V>, value: V, emptyValue: V | undefined): boolean {
  if (p.state === "ok") return p.value !== value;
  if (p.state === "empty") return emptyValue === undefined || emptyValue !== value;
  return true;
}

/** leaving the field with an unfinished text («2,», «5.»): the separator is dropped, the number is what stood before it */
export const finishText = (text: string): string => text.replace(/[\s]*[.,]$/, "");

/** #5051: what the text says if the person stops here: «12,» is 12; «.» with no digit, and a minus alone (#5571), are not a number. Never `partial` */
export function finished<V>(text: string, parse: (s: string) => Parsed<V>): Parsed<V> {
  const p = parse(text);
  if (p.state !== "partial") return p;
  const done = finishText(text);
  const last = parse(done);
  return done.trim() === "" || last.state === "partial" ? { state: "bad" } : last;
}

/** #5051: what happened in a field, for the screen that must not act on a value the person did not mean: a right text (or a value set
 *  from outside), an unfinished one («.»), a wrong one, a number past the ceiling, the field left (a wrong text gives place to the kept
 *  value), the field entered */
export type TypedEvent = "right" | "open" | "wrong" | "over" | "left" | "enter";

export function typedEvent<V>(text: string, parse: (s: string) => Parsed<V>): "right" | "open" | "wrong" | "over" {
  const p = finished(text, parse);
  if (p.state !== "bad") return "right";
  if (p.over) return "over";
  return parse(text).state === "partial" ? "open" : "wrong";
}

/**
 * #3325: typed key by key «150» is 1, 15 and then «150» — the right beginnings of a wrong text must not stay as the value (a 10 %
 * discount became 15 %, a 50 % bill went out as 15 %). A wrong text gives back the value from before this typing: the one the field was
 * entered with, set from outside, or complete before other text replaced it («8.875», then «abc» → 8.875).
 */
export function valueBefore<T>(first: T) {
  let before = first;
  // the value given back: its return must not rewrite the text the person is typing
  let own: { v: T } | null = null;
  return {
    enter: (value: T) => {
      before = value;
    },
    /** the text goes from `was` to `now`: another text in its place — the value before it is complete */
    typing: (was: string, now: string, value: T) => {
      if (!sameTyping(was, now)) before = value;
    },
    /** the value to put back; none — it stands already */
    giveBack: (value: T): { v: T } | null => {
      if (before === value) return null;
      own = { v: before };
      return own;
    },
    /** the value moved: true — by `giveBack` */
    returned: (v: T): boolean => {
      const mine = own !== null && own.v === v;
      own = null;
      return mine;
    },
    setOutside: (v: T) => {
      before = v;
    },
  };
}

/** #3325: `now` is `was` with something put in or taken out in one place (also at the start or the middle: «5» → «15») — the same typing
 *  goes on; false — another text stands in its place («8.875» → «a»), what stood before was complete */
export function sameTyping(was: string, now: string): boolean {
  const [short, long] = was.length <= now.length ? [was, now] : [now, was];
  let head = 0;
  while (head < short.length && short[head] === long[head]) head++;
  return long.endsWith(short.slice(head));
}
