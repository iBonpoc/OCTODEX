/**
 * #5571 (spec 93 §4): a draft of an estimate is edited on its own address, `/estimate/<id>` — the address of a card that is no form. The screen itself tells
 * the navigation what only it knows: that the editor of this estimate is open (the same one comes back to the top, never a second over it) and that
 * something typed there is not saved yet (then it is a form for the tab bar, `tabBarRule.appStackRoutes`). No React here: test/openDrafts.test.ts.
 */
const open = new Map<string, number>();
const unsaved = new Set<string>();

/** the editor of this estimate is on a screen; the answer takes it back */
export function draftOpen(id: string): () => void {
  open.set(id, (open.get(id) ?? 0) + 1);
  return () => {
    const n = (open.get(id) ?? 1) - 1;
    if (n > 0) open.set(id, n);
    else open.delete(id);
  };
}
/** what makes two addresses one screen: the estimate whose editor is open; any other card opens as before */
export const sameDraft = (_name: string, params: Record<string, string | number | (string | number)[] | undefined | null>): string | undefined => {
  const id = params.id;
  return typeof id === "string" && open.has(id) ? id : undefined;
};

/** the screen (its route key) holds edits that are not saved */
export const holdsEdits = (key: string, on: boolean): void => void (on ? unsaved.add(key) : unsaved.delete(key));
export const unsavedScreens = (): ReadonlySet<string> => unsaved;
