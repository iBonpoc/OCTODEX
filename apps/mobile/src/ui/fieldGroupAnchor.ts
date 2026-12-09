/**
 * #3772 п.2: the group a required field sits in. A wrong field that is the FIRST of a titled group is scrolled to with its group's
 * title in sight («Кто» was cut by the header: the scroll stopped at the field). `FieldGroup` provides it; the field registers it.
 * Pure rule `scrollToGroup` — unit-tested in test/fieldGroupAnchor.test.ts.
 */
import { createContext } from "react";
import { space } from "@octo/design-tokens";

export type GroupAnchor = {
  /** the group's own view (title and fields) */
  node: { current: { measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => void } | null };
  /** the room the title takes above the first field (its height + the group's gap); 0 — the group has no title */
  head: { current: number };
};

export const FieldGroupAnchorCtx = createContext<GroupAnchor | null>(null);

/**
 * scroll to the group (its title in sight), not to the field: the group has a title and the field is its first, right under it.
 * `space[3]` of slack: a field with a floating label keeps room above its frame for the raised label (`labelOverhang`, ~9).
 */
export function scrollToGroup(fieldY: number, groupY: number, head: number): boolean {
  return head > 0 && fieldY - groupY <= head + space[3];
}
