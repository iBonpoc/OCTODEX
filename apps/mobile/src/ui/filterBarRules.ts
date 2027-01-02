/**
 * Which status chips the filter bar shows (founder 07.11 «очень много кнопок сверху», spec: заявка №6).
 * A chip with nothing behind it (count 0) is hidden — except the chosen one:
 * a chosen filter that became empty stays visible, so the person sees why the list is empty and can leave it.
 */
export interface FilterItem<K extends string> {
  key: K;
  label: string;
  /** how many objects the filter shows; undefined — always visible */
  count?: number;
}

export function visibleFilters<K extends string>(items: FilterItem<K>[], value: K): FilterItem<K>[] {
  // the chosen one always stays (also «Все · 0» of an empty company); no «first stays» rule: a lane may start with a
  // status that is empty today (spec 31 §13: «Ждут даты · 0» on «Работы»)
  return items.filter((it) => it.key === value || it.count === undefined || it.count > 0);
}

/** the lane as drawn (#5562): a row of one button chooses nothing — no row */
export function laneFilters<K extends string>(items: FilterItem<K>[], value: K): FilterItem<K>[] {
  const shown = visibleFilters(items, value);
  return shown.length > 1 ? shown : [];
}

/** what a chip is called aloud: «Должны 2», no «·» (#5562); the eye sees the word and the count in its circle (#5644) */
export const filterLabel = (it: FilterItem<string>): string => (it.count ? `${it.label} ${it.count}` : it.label);

/* ---------- the «Фильтр» sheet (spec 31 §6 п.5–п.7) ---------- */

/** one option of a group in the sheet: a source, a person, a tag; several can be on */
export interface FilterOption {
  key: string;
  label: string;
  /** how many objects it shows; 0 is shown in mut and can still be picked (the list does not jump when the status changes) */
  count?: number;
  on: boolean;
}
export interface FilterGroup {
  key: string;
  title: string;
  options: FilterOption[];
  onToggle: (key: string) => void;
  /** a search over the rows of the sheet when the group is long (spec 31 §7: «Мастер» of the Plan at 10+ people) */
  searchable?: boolean;
  /** one option at a time («Мастер» of the Plan): round rows; on, it is said with its group — «Мастер: Ivan ✕» */
  single?: boolean;
}

/** the rows of a group as the sheet shows them: with a search only when the group is searchable and longer than 10 */
export const SEARCH_FROM = 10;
export function sheetOptions(g: Pick<FilterGroup, "options" | "searchable">, q: string): FilterOption[] {
  const needle = q.trim().toLowerCase();
  if (!g.searchable || g.options.length <= SEARCH_FROM || !needle) return g.options;
  // what is on stays on screen, so it can be taken off
  return g.options.filter((o) => o.on || o.label.toLowerCase().includes(needle));
}

/** the words of a chosen chip: an option of a one-at-a-time group says its group («Мастер: Ivan»), the others just the option */
export const chosenLabel = (group: Pick<FilterGroup, "title" | "single">, option: Pick<FilterOption, "label">): string =>
  group.single ? `${group.title}: ${option.label}` : option.label;

/** what is on in the sheet, in the order of the groups — the line «Google ✕ · Мои ✕ · Сбросить» under the lane */
export function chosenFilters(groups: readonly FilterGroup[]): { group: FilterGroup; option: FilterOption }[] {
  return groups.flatMap((group) => group.options.filter((o) => o.on).map((option) => ({ group, option })));
}

/** the number on the «Фильтр» button */
export const activeFilterCount = (groups: readonly FilterGroup[]): number => chosenFilters(groups).length;

/** where a list keeps its filters on this device, until «Сбросить» (spec 31 §6 п.7); the search is not kept */
export const filterStoreKey = (list: string): string => `octo.filter.${list}.v1`;

/* ---------- the search as an icon (founder 07.11, spec 31 §6 п.2а) ---------- */

/** closed — the magnifier; open — the field with focus; closedActive — the magnifier framed: a search is on */
export type SearchState = "closed" | "open" | "closedActive";

export function searchState(open: boolean, q: string): SearchState {
  if (open) return "open";
  return q.trim() ? "closedActive" : "closed";
}

/** what a tap / a blur / ✕ does: the field opens on a tap, closes on a blur (empty or not), ✕ empties and closes */
export function searchAfter(ev: "tap" | "blur" | "clear", q: string): { open: boolean; q: string } {
  if (ev === "tap") return { open: true, q };
  if (ev === "clear") return { open: false, q: "" };
  return { open: false, q };
}
