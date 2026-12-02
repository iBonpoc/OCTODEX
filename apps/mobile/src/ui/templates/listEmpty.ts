/**
 * What an empty list says (DS §13, 12.3; #3388 «Встраивание компонентов»):
 * - no search — the screen's own `empty` («nothing yet», with its one button);
 * - a search that found nothing — «Ничего не нашлось по „…“» (`EmptySearch`), the template says it itself;
 * - the same under a filter chip other than the first («Все») — «В этом отборе ничего не нашлось по „…“» with «Искать во всех»:
 *   the record may be in «Все», and «nothing found» would make a duplicate (design-reviewer + crm-reviewer, 02.12);
 * - a screen with no «＋» in its header (the Search screen) keeps its own empty: its button is the only next step there.
 */
export type ListEmptyKind = "own" | "search" | "searchInFilter";

export function listEmptyKind(search: string, o: { create: boolean; filterChip?: { value: string; first: string } } = { create: true }): ListEmptyKind {
  if (!search.trim() || !o.create) return "own";
  if (o.filterChip && o.filterChip.value !== o.filterChip.first) return "searchInFilter";
  return "search";
}
