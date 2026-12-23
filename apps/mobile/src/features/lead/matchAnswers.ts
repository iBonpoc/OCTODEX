/**
 * #4841 (DS §7.3): where the answers of «Это тот же человек?» stand. One client found — «Новый клиент · Тот же клиент» as one pair under
 * his card; several — «Тот же клиент» at each of them, «Новый клиент» under the list.
 */
export function matchAnswers(found: number): "pair" | "rows" {
  return found === 1 ? "pair" : "rows";
}
