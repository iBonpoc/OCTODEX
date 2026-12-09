/**
 * The record's line over its name (#3850, DS §12.13 «Строка вида»): «Работа · JOB-0006», «Доп. работы · CO-0001», «Выезд · JOB-0006 · 2 из 3».
 * The parts in order, the empty ones dropped — a record with no number yet (made offline) reads its kind word alone, never «Работа · ».
 * Pure: test/recordLine.test.ts.
 */
export function recordLine(kind: string, ...rest: (string | undefined | null | false)[]): string {
  return [kind, ...rest].map((x) => (typeof x === "string" ? x.trim() : "")).filter(Boolean).join(" · ");
}

/**
 * The line for a record whose name may already say what it is (DS §12.13 «Строка вида», design review #3850 «D»): a document named by
 * its kind and number (#2843 (а): «Смета EST-0005», «Счёт INV-0004», «Выезд · Fri, Nov 6», «Доп. работы №1») gets no line — the
 * kind word is never said twice in one block; every other record («Bathroom remodel», «Sarah Mitchell») gets «Вид · номер».
 */
export function recordOver(title: string, kind: string, ...rest: (string | undefined | null | false)[]): string | undefined {
  const k = kind.trim();
  if (!k || title.trim().toLocaleLowerCase().startsWith(k.toLocaleLowerCase())) return undefined;
  return recordLine(k, ...rest);
}
