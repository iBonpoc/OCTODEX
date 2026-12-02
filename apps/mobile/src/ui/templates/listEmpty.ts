/**
 * What an empty list says (DS §13, 12.3; #3388 «Встраивание компонентов»): a search that found nothing is not «nothing yet» —
 * the template shows «Ничего не нашлось по „…“» (`EmptySearch`) on its own; with no search the screen's own `empty` stands.
 */
export function listEmptyKind(search: string): "search" | "own" {
  return search.trim() ? "search" : "own";
}
