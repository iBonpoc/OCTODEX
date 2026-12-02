/**
 * The progress of a checklist (DS §9 А4; sample S41 Task Progress Card, founder 02.12 #3480: «Сделано 3 из 7. Полоса прогресса.»).
 * Pure — the header (`ChecklistProgress`) only draws it: the share for the bar, which words to say.
 * `idle` — nothing done yet (the caller may say «4 пункта», #2363 F38), `some` — «Сделано N из M», `all` — «Всё сделано».
 */
export type ChecklistState = "empty" | "idle" | "some" | "all";

export function checklistProgress(done: number, total: number): { state: ChecklistState; ratio: number; done: number; total: number } {
  const m = Math.max(0, Math.floor(total));
  const n = Math.min(m, Math.max(0, Math.floor(done)));
  if (m === 0) return { state: "empty", ratio: 0, done: 0, total: 0 };
  return { state: n === 0 ? "idle" : n === m ? "all" : "some", ratio: n / m, done: n, total: m };
}
