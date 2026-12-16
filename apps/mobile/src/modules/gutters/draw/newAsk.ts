/**
 * When a drawing asks its questions first (#4153, founder 10.12: «когда я открываю новый чертеж… должны открыться обязательные вопросы»;
 * crm-review 11.12): only a NEW drawing — opened with no measurement in the address (a drawing opened again comes with `?m=`, even an
 * empty draft), by someone who may draw, with the company's rule on. Asked once, when the screen opens: never later (a drawing emptied
 * by «Назад» or by deleting is not asked again). Pure — unit-tested (test/gutterNewAsk.test.ts).
 */
export function asksNew(o: { m: unknown; canSave: boolean; askNew: boolean }): boolean {
  return o.askNew && o.canSave && !(typeof o.m === "string" && o.m.length > 0);
}

/**
 * #4402 (founder 14.12: «Да, давай дадим 4, 5, 6, 7, 8»): the first question of a new drawing — «Какой размер, дюймов?», with NO answer
 * picked: the sizes the company installs for the profile (its settings narrow the module's list; none left — the module's whole list),
 * in the module's order.
 */
export function askSizes(offered: readonly string[] | undefined, known: readonly string[]): string[] {
  const o = known.filter((x) => (offered ?? []).includes(x));
  return o.length ? o : [...known];
}
/** the answer is kept only while the draft's gutter still has that size (another profile the company offers fewer sizes of — asked again) */
export function keptAnswer(answer: string | null, runSize: string): string | null {
  return answer !== null && answer === runSize ? answer : null;
}
