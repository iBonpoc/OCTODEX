/**
 * The rules of one row of a choice window (DS §9в, #3388, founder «да» 02.12.2026 — #3429). Pure: no react-native, so vitest reads them.
 * - A row is of a CHOICE (`ChoiceList`: a value in a sheet) or of an ACTION (`ActionList`: do it now, or open the next step).
 * - A CHOICE is marked by the circle on the LEFT (founder 02.12.2026, #2527: «Галочка справа или кружок слева. Кружок слева»;
 *   replaces «the thin check on the right», #3429): one of many — an empty ring, the chosen one — the ring with a dot `ink`; several —
 *   an empty ring, a chosen one — the circle filled `ink` with a check. The mark stands first, the avatar or icon after it.
 * - On the right of an ACTION one accessory: «›» (the row opens the next step — a page of the same sheet) or nothing. An action row
 *   may show its value `mut` before «›» («Кто · Sarah Mitchell ›»). A choice has nothing on the right.
 * - «›» never stands on a choice, nor on an action that is done at once (it closes, then a toast «Вернуть» 5 s): «›» promises one
 *   more step, and there is none. A mark never stands on an action.
 */
import { component, size, space } from "@octo/design-tokens";

export type ChoiceRowKind = "choice" | "action";
export type ChoiceAccessory = "next" | "none";
/** `large` — an icon drawn at the avatar's size, among avatars («Не назначать» `minusCircle`, mockup G of #3388) */
export type ChoiceLead = { icon: string; large?: boolean } | { avatar: string } | undefined;

export interface ChoiceRowShape {
  kind: ChoiceRowKind;
  /** a choice row: this value is the chosen one */
  selected?: boolean;
  /** an action row: it opens the next step (a page of the same sheet), not done at once */
  next?: boolean;
  /** an action row: the current value, `mut`, before the accessory */
  value?: string;
}

/** what stands on the right edge of the row: «›» only on an action that opens the next step; a choice is marked on the left */
export function choiceAccessory(r: ChoiceRowShape): ChoiceAccessory {
  if (r.kind === "choice") return "none";
  return r.next ? "next" : "none";
}

/** the mark on the left: a choice of one — `one` (the radio circle), of several — `several` (the circle with a check); an action — none */
export type ChoiceMarkKind = "one" | "several";
export function choiceMarkKind(kind: ChoiceRowKind, multiple?: boolean): ChoiceMarkKind | null {
  if (kind === "action") return null;
  return multiple ? "several" : "one";
}

/**
 * How the mark looks (`component.choiceRow.mark` 22, ring `ring` 1.5): not chosen — the ring `mut`, empty; chosen of one — the ring
 * `ink` with the dot `dot` 10 `ink`; chosen of several — the circle filled `ink` with the check `glyph` 14 `surf`. Never `acc`, never green
 * (rule 2: the colour is for a status; a choice is not a status).
 */
export interface ChoiceMarkLook {
  ring: "mut" | "ink";
  fill: "none" | "ink";
  inner: "none" | "dot" | "check";
}
export function choiceMarkLook(kind: ChoiceMarkKind, on: boolean): ChoiceMarkLook {
  if (!on) return { ring: "mut", fill: "none", inner: "none" };
  return kind === "one" ? { ring: "ink", fill: "none", inner: "dot" } : { ring: "ink", fill: "ink", inner: "check" };
}

/** the value `mut` is shown only on an action row (a choice row says its state with the check) */
export function choiceShowsValue(r: ChoiceRowShape): boolean {
  return r.kind === "action" && !!r.value;
}

/** the row's least height: 48 (`rowOption`) on a phone, 44 (`hitMin`) on 820 / 1280; with a subtitle 56 (`choiceRow.sub`) everywhere */
export function choiceRowHeight({ subtitle, wide }: { subtitle?: boolean; wide?: boolean }): number {
  if (subtitle) return component.choiceRow.sub;
  return wide ? size.hitMin : component.rowOption;
}

/** the width of what stands on the left: an icon 24 (`iconMd`), an avatar 32 (`choiceRow.avatar`), nothing — 0 */
export function choiceLeadWidth(lead: ChoiceLead): number {
  if (!lead) return 0;
  return "avatar" in lead || lead.large ? component.choiceRow.avatar : size.iconMd;
}

/** one place for the leads of a group: the widest of them, so all the titles stand on one line */
export function choiceLeadSlot(leads: ChoiceLead[]): number {
  return leads.reduce((w, l) => Math.max(w, choiceLeadWidth(l)), 0);
}

/** where a hairline between rows starts: from the text, not from the card's edge (the side field 16 + the mark + its gap 12 + the lead + its gap 12) */
export function choiceHairlineInset(leadSlot: number, mark?: boolean): number {
  return space[4] + (mark ? component.choiceRow.mark + space[3] : 0) + (leadSlot ? leadSlot + space[3] : 0);
}

export type ChoiceHint = "next" | "screen" | "danger";

/**
 * What the screen reader adds after the label (DS §9в.1): a row with «›» — that it opens the next step (a page of the sheet or a
 * screen); a dangerous row — that it is dangerous (with its own risk words when the row gives them). A choice row has no hint.
 */
export function choiceHints(r: { kind: ChoiceRowKind; next?: boolean; screen?: boolean; danger?: boolean }): ChoiceHint[] {
  if (r.kind !== "action") return [];
  const out: ChoiceHint[] = [];
  if (r.next) out.push(r.screen ? "screen" : "next");
  if (r.danger) out.push("danger");
  return out;
}

/** the circle of a round icon (`minusCircle`: r 9 in the 24 box of `icons.json`) takes this part of the icon's box */
export const ICON_CIRCLE_PART = 18 / 24;

/** the size to draw a round icon at so its circle is as wide as the avatar beside it («Не назначать» among people, #3539 review) */
export function iconAsAvatar(avatar: number): number {
  return avatar / ICON_CIRCLE_PART;
}

/** the row's role: one of many — `radio`; several — `option` (`aria-selected`); an action — `button` */
export function choiceRole(kind: ChoiceRowKind, multiple?: boolean): "radio" | "option" | "button" {
  if (kind === "action") return "button";
  return multiple ? "option" : "radio";
}

/** what the screen reader hears: the title, then the subtitle, then the value («Кто, Sarah Mitchell») */
export function choiceSaid(title: string, subtitle?: string, value?: string): string {
  return [title, subtitle, value].filter(Boolean).join(", ");
}
