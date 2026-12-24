/** The rules of GroupRow (src/ui/groupedList.tsx, BUILD-SPEC §1 «GroupedList / ListRow 56»). */
import type { StatusName } from "@octo/design-tokens";
import type { SwipeAction } from "./swipeRow";

/** all the row's swiped actions in one list (a long press menu, the screen reader's actions): the left ones first, no repeats */
export function rowActions(swipe: { left?: SwipeAction[]; right?: SwipeAction[] } | undefined): SwipeAction[] {
  const seen = new Set<string>();
  return [...(swipe?.left ?? []), ...(swipe?.right ?? [])].filter((a) => !seen.has(a.key) && !!seen.add(a.key));
}

/** what a screen reader hears on a row: the title, the line, the sum, the status — the empty ones left out */
export function rowSaid(p: { title: string; subtitle?: string; value?: string; status?: { label: string }; when?: string }): string {
  return [p.when, p.title, p.subtitle, p.value, p.status?.label].filter(Boolean).join(", ");
}

/**
 * The role of a pressable thing that holds its own buttons (a ListCard with «Позвонить» / a status chip inside): a phone reads it as
 * a button (VoiceOver / TalkBack, the inner ones are its actions); the web has no button inside a button («<button> cannot contain a
 * nested <button>», react-native-web makes a `button` role a <button>) — there it is a `group` named by its title, opened by Enter.
 * A row whose actions can stand beside it (GroupRow) puts them beside it instead and stays a button everywhere.
 */
export function outerPressRole(os: string, hasInnerButtons: boolean): "button" | "group" {
  return os === "web" && hasInnerButtons ? "group" : "button";
}

/**
 * #4168 (DS §8 «Сколько строк у имени и подзаголовка»): a list row holds 3 lines of text at most —
 * the name 2 + the subtitle 1 (`wrap`, a status-word column, a fact beside the name), or the name 1 + the subtitle 2 (`subtitleLines={2}`:
 * a street, a link, a note's first words, a sum in the line). Never 2 + 2 at the usual text size: `subtitleLines={2}` wins and the name stays 1.
 * Pure: what the row asks for in, how many lines the name and the subtitle may take out.
 */
export function rowLines(a: { wrap?: boolean; subtitleLines?: 1 | 2; wordCol?: boolean; titleNote?: boolean; /** #4639: big system text — the name is never cut, whatever the subtitle takes */ nameWhole?: boolean; /** #5146: a row that is read whole (an estimate's line, a variant) — 0: as many lines as the words take */ whole?: boolean }): { name: 0 | 1 | 2; subtitle: 0 | 1 | 2 } {
  if (a.whole) return { name: 0, subtitle: 0 };
  if (a.nameWhole) return { name: 2, subtitle: a.subtitleLines ?? 1 };
  if (a.subtitleLines === 2) return { name: 1, subtitle: 2 };
  return { name: a.wrap || a.wordCol || a.titleNote ? 2 : 1, subtitle: 1 };
}

/**
 * #4253 (DS §8 «Тон ведущего значка»): the colour of a row's leading type icon — `ink`, or a status tone's text colour for a hint row
 * («Проверка чертежа»: the `warn` triangle). The circle stays `surf2` (design review: a `status.fill` circle merges with the card and
 * reads as a status); the row's words say the tone (rule 2). Only an icon lead has a tone; initials, the hour and a task's circle do not.
 */
export function leadIconTone(lead: unknown): StatusName | undefined {
  if (!lead || typeof lead !== "object" || !("icon" in lead)) return undefined;
  return (lead as { tone?: StatusName }).tone;
}
