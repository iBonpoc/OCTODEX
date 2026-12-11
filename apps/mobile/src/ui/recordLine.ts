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

/**
 * #4102 п.2 (crm-review 11.12): a record whose number is said nowhere else on its screen (the job: «Номер» left its «⋯») — as
 * `recordOver`, but a name that starts with the kind word and does not carry the number («Работа по крыше») keeps the number alone
 * («JOB-0012»): the kind word is not said twice, the number is never lost.
 */
export function recordOverKeepNumber(title: string, kind: string, number?: string | null): string | undefined {
  const over = recordOver(title, kind, number);
  if (over) return over;
  const n = (number ?? "").trim();
  return n && !title.toLocaleLowerCase().includes(n.toLocaleLowerCase()) ? n : undefined;
}
