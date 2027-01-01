/**
 * Shared types of the DS §12.11 templates and their parts (docs/design/BUILD-PLAN.md §1, wave 1, поток А).
 * ObjectHeader, IconRow, MainStep (поток Б), DayStrip (поток В) and the five screen templates (поток Г) take these.
 */
import type { Href } from "expo-router";
import type { MenuItem } from "../overlays";
import type { StatusName } from "@octo/design-tokens";
import type { IconKey } from "../primitives";

/** the screen's «?» (DS Б7, #890): its words, or its words and the way where to set / what is related — what `Screen` takes as `help` */
export type TemplateHelp = string | { body: string; to: { href: Href; label?: string }; /** a second way, beside the first (DS Б7) */ also?: { href: Href; label?: string } };

/**
 * The one main step of a screen: a button (40, or 44 pinned at the bottom) and, if it is held back, the reason under / over it.
 * `outline` — the main one outlined (`secondary`) when the step is not about selling («Вернуть в активные», «Изменить смету»; BUILD-SPEC §1
 * MainStepBar «контурная») — still the one main step of the screen, only quieter.
 */
/** `a11y` — what VoiceOver reads when it says more than the words (the estimate's «Отправить» reads «Сохранить и отправить»); default — `label` */
/** `note` (#3878, DS Б1 «Клавиатура»): the reason says what WILL happen («Клиент получит ссылку»), not why the step is early —
 *  such a hint over a pinned bar steps aside while the keyboard is up; a «why early» one (the default) always stays */
export type MainAction = { label: string; /** its own icon beside the words (the step's drawing, rule 32) */ icon?: IconKey; onPress: () => void; reason?: string; note?: boolean; disabled?: boolean; outline?: boolean; a11y?: string; testID: string };

/**
 * A round icon button (header icons, IconRow): `a11y` is required — the label names the object («Позвонить David Kim», П6).
 * `badge` — a count on the icon (the bell: unread; the sync: the offline queue): a status colour WITH the number (rule 2), «99+» past
 * 99, none at 0; the `a11y` says the number too («Уведомления, 3 новых»).
 */
export type IconAction = { icon: IconKey; a11y: string; onPress: () => void; testID: string; /** #4093 п.б: a short word in the circle instead of the icon («PDF») */ glyph?: string; badge?: { n: number; tone?: StatusName; /** a dot 8 instead of the number (the bell, v2 «колокольчик (точка 8)»): the count is in `a11y` */ dot?: boolean } };

/** «＋» in the header: opens a Menu at the button (no floating «＋», no sheet). */
export type CreateAction = { a11y: string; items: MenuItem<string>[] };

/** «⋯»: rare and dangerous steps; a `destructive` item is red and last; it asks by its own sheet or gives «Вернуть». */
export type MoreAction = MenuItem<string>[];
