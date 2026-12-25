/**
 * A downspout's cross-section, written one way everywhere — the canvas, the windows, the settings, the parts, the PDFs,
 * the supplier's order (founder 16.11, #1916: «не надо писать 2 инча на 3. Просто 2 на 3 оставляем»; DS §4.5):
 * a rectangular one «2×3», «3×4», «4×5» — no inch marks; a round one «3″»; a fraction of an inch (#535: the round outlets «2-3/8» → «2⅜″»).
 * Anything else stays as it is.
 * The only place that knows the format: a guard (`gutterSizeText.test.ts`) fails on any other «x → ×» in the module.
 */
const FRAC: Record<string, string> = { "1/8": "⅛", "1/4": "¼", "3/8": "⅜", "1/2": "½", "5/8": "⅝", "3/4": "¾", "7/8": "⅞" };

export function sizeText(v0: string): string {
  const v = v0.split("~")[0]!; // #5314: the mark of what is not chosen (canvas/undecided.ts) is never read out
  if (/^\d+(\.\d+)?$/.test(v)) return `${v}″`;
  const f = /^(\d+)-(\d\/\d)$/.exec(v);
  if (f && FRAC[f[2]!]) return `${f[1]}${FRAC[f[2]!]}″`;
  const m = /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/i.exec(v);
  return m ? `${m[1]}×${m[2]}` : v;
}
