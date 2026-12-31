/** DS Б14: the marks of a list, pure (useListSelection; test/listSelection.test.ts). Only what is shown and can take the action is marked */
export const toggleMark = (ids: readonly string[], id: string): string[] => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
/** what left the filter or the search loses its mark for good; the same list — the same array (no render) */
export function keepShown(ids: readonly string[], can: readonly string[]): readonly string[] {
  const here = new Set(can);
  return ids.every((x) => here.has(x)) ? ids : ids.filter((x) => here.has(x));
}
/** «Выбрать все» / «Снять все» */
export const allMarked = (ids: readonly string[], can: readonly string[]): boolean => can.length > 0 && keepShown(ids, can).length === can.length;
