/**
 * When a drawing asks its questions first (#4153, founder 10.12: «когда я открываю новый чертеж… должны открыться обязательные вопросы»;
 * crm-review 11.12): only a NEW drawing — opened with no measurement in the address (a drawing opened again comes with `?m=`, even an
 * empty draft), by someone who may draw, with the company's rule on. Asked once, when the screen opens: never later (a drawing emptied
 * by «Назад» or by deleting is not asked again). Pure — unit-tested (test/gutterNewAsk.test.ts).
 */
export function asksNew(o: { m: unknown; canSave: boolean; askNew: boolean }): boolean {
  return o.askNew && o.canSave && !(typeof o.m === "string" && o.m.length > 0);
}
