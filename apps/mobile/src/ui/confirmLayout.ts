/** DS Б3 (#2381): what a confirmation dialog asks and how its buttons stand — pure, unit-tested (test/confirmDialog.test.ts) */
import { buttonPairLayout } from "./pairLayout";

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
  /** #5522 (founder: «кнопки не в столбик — никогда»): the way back is not a button but the «✕» and a tap beside the window, said by this word; then the
   *  two steps stand in one row whatever their words are (two lines at most) */
  close?: string;
  testID?: string;
}

/** the buttons' order and layout (pure, unit-tested): a row for two short ones (back left, step right), else a column (steps first) */
export function confirmLayout(actions: readonly ConfirmAction[], closes = false): { how: "row" | "column"; order: ConfirmAction[] } {
  const back = actions.filter((a) => a.tone === "cancel");
  const steps = actions.filter((a) => a.tone !== "cancel");
  // left to right as they are given: the dangerous one, then the main one (the thumb's side)
  if (closes && !back.length && steps.length <= 2) return { how: "row", order: steps };
  if (actions.length === 2 && back.length === 1 && buttonPairLayout(actions.map((a) => ({ label: a.label }))) === "row") return { how: "row", order: [...back, ...steps] };
  return { how: "column", order: [...steps, ...back] };
}

