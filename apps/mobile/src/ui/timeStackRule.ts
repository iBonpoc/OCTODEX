/**
 * The time of a visit as the app draws it (DS §12 «Время и интервал», #3653/#3655): the digits and «AM»/«PM» as two small letters in
 * a COLUMN beside them. Pure (no react-native) so vitest reads it.
 * - `meridiemParts("8:30 AM")` → `{ digits: "8:30", letters: ["A", "M"], said: "8:30 AM" }`; the space before AM / PM may be a
 *   no-break or a narrow no-break one (U+00A0, U+202F — what Intl gives), «a.m.» is read too.
 * - no AM / PM («14:00», «Весь день», «Program») — `letters: null`, the text as it is: only a time ending in a digit takes the column.
 */
export interface MeridiemParts {
  digits: string;
  letters: [string, string] | null;
  /** what a screen reader hears and a search finds: «8:30 AM» whole */
  said: string;
}

const RE = /^(.*\d)[\s  ]*([AaPp])\.?\s?([Mm])\.?$/;

export function meridiemParts(text: string): MeridiemParts {
  const s = text.trim();
  const m = RE.exec(s);
  if (!m) return { digits: s, letters: null, said: s };
  const a = m[2]!.toUpperCase();
  const b = m[3]!.toUpperCase();
  return { digits: m[1]!, letters: [a, b], said: `${m[1]} ${a}${b}` };
}

/** «8:30–12:30 PM» / «10:00 AM–1:00 PM» → its two ends; one time or a word («Весь день») — one end */
export function rangeEnds(text: string): string[] {
  const parts = text.split(/\s*[–‑-]\s*/);
  return parts.length === 2 && /\d/.test(parts[0]!) && /\d/.test(parts[1]!) ? parts : [text];
}
