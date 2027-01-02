/**
 * #5172: a list that is a screen of the root Stack («Счета», «Сметы», «Замеры») is taken off by a tab press. Its search and its
 * place are kept here, in memory, and given back only when a tab (the bottom bar, the side menu) opens it again — opened from a
 * tile, a card or a link it starts clean. No React here (test/keptPlace.test.ts); the hook — ./useKeptPlace.ts.
 */
export type Place = { q: string; y: number };

const places = new Map<string, Place>();
/** the address a tab press is opening */
let armed: string | null = null;

/** a tab press that will move the Stack to `href` */
export function armPlace(href: string) {
  armed = href.split(/[?#]/)[0]!;
}

/** the screen of `path` is in front: a press for it has nothing left to open */
export function usedPress(path: string) {
  if (armed === path) armed = null;
}

/** what a screen opening now starts with; reads only — a screen may ask twice before it is shown */
export function placeFor(owner: string, path: string): Place {
  return (armed === path && places.get(`${owner}${path}`)) || { q: "", y: 0 };
}

/** the screen is shown: the press is used up; opened another way, what was kept is dropped */
export function shownPlace(owner: string, path: string) {
  if (armed !== path) places.delete(`${owner}${path}`);
  usedPress(path);
}

export function keepPlace(owner: string, path: string, patch: Partial<Place>) {
  const key = `${owner}${path}`;
  places.set(key, { q: "", y: 0, ...places.get(key), ...patch });
}

/** the page tells where it is scrolled to: a list a tab has just taken off is hidden, and the browser says «0» for it — that is not the person's place */
export const isPlace = (y: number, front: boolean): boolean => front || y > 0;
