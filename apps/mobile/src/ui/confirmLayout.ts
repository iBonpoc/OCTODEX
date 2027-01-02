/** DS Б3 (#2381): what a confirmation dialog asks and how its buttons stand — pure, unit-tested (test/confirmDialog.test.ts) */
import { component } from "@octo/design-tokens";

export type ConfirmTone = "danger" | "primary" | "cancel";
export interface ConfirmAction {
  key: string;
  label: string;
  /** `danger` — the irreversible step (red); `primary` — a step chosen on purpose; `cancel` — the way back (`ghost`) */
  tone?: ConfirmTone;
  testID?: string;
}
export interface ConfirmAsk {
  title: string;
  text?: string;
  actions: ConfirmAction[];
  testID?: string;
}

/**
 * The buttons' order and layout (pure, unit-tested): two answers — always side by side (back left, step right; long words take two
 * lines), founder 01.01.2027 (#5151). A column (steps first) only for three answers and more, or a large system text.
 */
export function confirmLayout(actions: readonly ConfirmAction[], fontScale = 1): { how: "row" | "column"; order: ConfirmAction[] } {
  const back = actions.filter((a) => a.tone === "cancel");
  const steps = actions.filter((a) => a.tone !== "cancel");
  if (actions.length === 2 && fontScale < component.buttonRow.twoRowsFromScale) return { how: "row", order: [...back, ...steps] };
  return { how: "column", order: [...steps, ...back] };
}
