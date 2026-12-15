/**
 * #4406 (Gutters, rule 33 / DS §13.2): a seamless coil of a profile × size with no blank width. The engine says it (advice
 * `coil_blank_missing`, never a guessed number — the widths are the founder's, #4411); the measurement says it with a banner and
 * «Вписать ширину» opens the widths right there; the module's settings keep them (`rules.coilBlankIn`, inches as text).
 * Pure rules — `test/gutterCoilBlank.test.ts`.
 */
import { DEFAULT_GUTTER_RULES, type GutterAdvice } from "@octo/estimating-engine";
import { sizeText } from "./sizeText";

export type BlankPair = { profile: string; size: string };
/** the engine's key of a pair: «k.4» */
export const pairKey = (p: BlankPair) => `${p.profile}.${p.size}`;

/** the pairs the engine found without a width, in its order, once each */
export function blankMissing(advice: readonly GutterAdvice[]): BlankPair[] {
  const seen = new Set<string>();
  const out: BlankPair[] = [];
  for (const a of advice) {
    if (a.code !== "coil_blank_missing") continue;
    const p = { profile: a.profile, size: a.size };
    if (seen.has(pairKey(p))) continue;
    seen.add(pairKey(p));
    out.push(p);
  }
  return out;
}

/** a typed width → the stored text (inches, a positive decimal; «11,875» as «11.875»); anything else — null (not a width) */
export function readBlank(text: string): string | null {
  const s = text.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s) || !(Number(s) > 0) || Number(s) > 60) return null;
  return String(Number(s));
}

/** the company's widths from the stored settings: only valid ones (a broken value is no width) */
export function readBlanks(v: unknown): Record<string, string> {
  if (!v || typeof v !== "object") return {};
  const out: Record<string, string> = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    const w = typeof x === "string" ? readBlank(x) : null;
    if (w && /^[a-z_]+\.\d+(\.\d+)?$/.test(k)) out[k] = w;
  }
  return out;
}

/** the width the engine takes for a pair: the company's, else the engine's own (K 5″, 6″), else none */
export const blankOf = (own: Record<string, string>, p: BlankPair): string | undefined => own[pairKey(p)] ?? DEFAULT_GUTTER_RULES.coilBlankIn[pairKey(p)];

/** «K-Style 4″, Half Round 6″» — the parts' names stay English (rule 7); the profile's label comes from the caller */
export const pairsText = (pairs: readonly BlankPair[], profileLabel: (p: string) => string) => pairs.map((p) => `${profileLabel(p.profile)} ${sizeText(p.size)}`).join(", ");
