/**
 * #4460 (founder 16.12, #4411: «Зачем тебе ширина заготовки койл? Пусть поставщик с этим разбирается. Поставщик знает, для какого
 * гаттерса какой нужен койл»): the app no longer asks for the coil's blank width, says nothing of it missing and prints none in the
 * order — the supplier picks it. What is left: reading the widths a company may have saved before (`rules.coilBlankIn`) for the engine,
 * until the engine drops `blankIn` / `coil_blank_missing` (the second step, rule 16 in spirit). Pure — `test/gutterCoilBlank.test.ts`.
 */

/** a stored width → the text (inches, a positive decimal; «11,875» as «11.875»); anything else — null (not a width) */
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
