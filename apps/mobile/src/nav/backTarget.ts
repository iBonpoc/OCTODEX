/**
 * «‹» goes where you came from (DS §12.13 п.1, #4015 PR 3; founder's «да» #4017): as on iPhone and as the swipe from the edge —
 * the screen under this one in the app's stack. Without one (a link, a notification, a reload) the header goes one level up
 * (`hierarchy.ts`), as before. The label is the previous screen's title; a document is said by its kind («‹ Счёт», never a
 * number); a title longer than `BACK_MAX` — its kind word, or «Назад» when it has none. Never empty.
 * Pure (no React): unit-tested in test/backTarget.test.ts.
 */
import { BACK_MAX, type BackKind } from "@/ui/templates/templateRules";

/** what react-navigation keeps of a navigator (only what is read here) */
export type StackLike = { type?: string; index?: number; routes?: readonly { key: string; name: string; state?: StackLike }[] } | undefined;

/** what a screen said about itself when it was shown: its title and its path (for the kind of a document) */
export type ShownScreen = { title: string; path: string };

/**
 * The key of the screen right under THIS one (`own` — its route key) in its stack, or null (the bottom, not a stack, not found).
 * Counted from the screen itself, not from the top: a screen under another one (its header is seen during a swipe back) names the
 * screen under IT, never itself (code review of #4015 PR 3). The tabs under the cards are the tab that was open there; tabs not
 * yet shown — the tabs' own key (nothing said there: «Назад»).
 */
export function prevKey(state: StackLike, own: string): string | null {
  if (!state || state.type !== "stack") return null;
  const routes = state.routes ?? [];
  const at = routes.findIndex((r) => r.key === own);
  if (at < 1) return null;
  const prev = routes[at - 1]!;
  if (prev.name === "(tabs)") {
    const tabs = prev.state;
    const tab = tabs?.routes?.[tabs.index ?? 0];
    return tab ? tab.key : prev.key;
  }
  return prev.key;
}

/** the client's pages (/p/ estimate and extra work, /f/ intake form): an «откуда» word there would be the app's screen, in the
 *  app's language — the client gets none (rule 7), also when the office opened the page from the app */
export const clientPage = (path: string): boolean => /^\/[pf]\//.test(path);

const DOC: [RegExp, BackKind][] = [[/^\/estimate\/(?!new|templates|signature)/, "estimate"], [/^\/invoice\/(?!index)[^/?]+/, "invoice"], [/^\/receipt\//, "receipt"], [/^\/purchase-order\//, "order"]];
const KIND: [RegExp, BackKind][] = [
  [/^\/job\//, "job"], [/^\/client\//, "client"], [/^\/lead\//, "lead"], [/^\/property\//, "property"], [/^\/visit\//, "visit"],
];

/**
 * What the «‹» says for the screen it goes back to: `{ label }` — its own title; `{ kind }` — the kind word (the caller words it);
 * `{ back: true }` — «Назад» (unknown, empty, or too long without a kind). A document is always its kind (a title there is a number).
 */
export function historyLabel(shown: ShownScreen | undefined): { label: string } | { kind: BackKind } | { back: true } {
  if (!shown) return { back: true };
  const path = shown.path.split("?")[0]!;
  const doc = DOC.find(([re]) => re.test(path))?.[1];
  if (doc) return { kind: doc };
  const title = shown.title.trim();
  if (title && title.length <= BACK_MAX) return { label: title };
  const kind = KIND.find(([re]) => re.test(path))?.[1];
  return kind ? { kind } : { back: true };
}

/** the titles of the screens in the stack, by route key: a screen says its own when shown; the key goes with the screen */
const shownScreens = new Map<string, ShownScreen>();
export function rememberScreen(key: string, shown: ShownScreen): () => void {
  shownScreens.set(key, shown);
  return () => {
    if (shownScreens.get(key) === shown) shownScreens.delete(key);
  };
}
export const shownScreen = (key: string | null): ShownScreen | undefined => (key ? shownScreens.get(key) : undefined);
