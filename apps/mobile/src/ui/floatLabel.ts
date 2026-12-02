import { component, font, motion } from "@octo/design-tokens";

/**
 * The label inside a field that moves up (DS §11 п.5; founder 02.12.2026, #3478: «подпись "Поля уезжает" вверх делаем»).
 * Pure: where the label stands, whether the example («(555) 555-0100») shows, whether «$» / «ft» show, the frame's geometry
 * and how long the move takes. `TextField` draws by it; the unit tests hold it (rule 27а).
 */
export type FloatIn = {
  /** the field has a label of its own (a field without one keeps its placeholder as before) */
  label: boolean;
  focused: boolean;
  /** the field holds text (typed, given by the screen, or put by the browser's / phone's autofill) */
  value: boolean;
  /** the browser filled the field before any event told the app (Chrome's `:-webkit-autofill`) */
  autofilled?: boolean;
  /** the field does not take text (`ReadOnly`) — it never gets the focus, so its label rests when it is empty */
  readOnly?: boolean;
  /** the placeholder only repeats the label («Улица, дом, офис» over «Улица, дом, офис»): no example to show — it would say the same twice */
  exampleIsLabel?: boolean;
};
export type FloatState = {
  /** the label is up (small, over the value) — else it rests on the value's place, in the value's size */
  up: boolean;
  /** the example (placeholder) is to be seen — pale, only in the focus of an empty field when there is a label */
  example: boolean;
  /** the unit signs «$» / «%» / «ft» are to be seen: not while the label rests where the value goes */
  affixes: boolean;
};

export function floatState(s: FloatIn): FloatState {
  const filled = s.value || !!s.autofilled;
  if (!s.label) return { up: false, example: !filled, affixes: true };
  const up = filled || (s.focused && !s.readOnly);
  return { up, example: up && !filled && !s.exampleIsLabel, affixes: up };
}

/** one line of text, px: the label up (`micro` 12, tight) and the value (`input` 16 or the sum's `title` 22, body) */
export const labelLine = Math.round(font.size.micro * font.lineHeight.tight);
export const valueLine = (big?: boolean) => Math.round((big ? font.size.title : font.size.input) * font.lineHeight.body);

/** the height of a field with a label: 52 on every width (`component.field.labelPhone` = `labelH`, review of #3589), the sum the same */
export function labelledHeight(wide: boolean): number {
  return wide ? component.field.labelH : component.field.labelPhone;
}

/**
 * The frame of a field with a label, px from the frame's inner top: the label up at `upTop`, at rest at `restTop`
 * (one line — the middle of the frame; several lines — the first line of the text), the text's padding above and below.
 * The label's line and the value's line together stand in the middle of the frame.
 */
export function floatGeometry(o: { h: number; big?: boolean; multi?: boolean }) {
  const v = valueLine(o.big);
  const pad = Math.max(0, Math.floor((o.h - labelLine - v) / 2));
  const upTop = pad;
  const restTop = o.multi ? pad + labelLine : Math.max(0, Math.round((o.h - v) / 2));
  return { pad, upTop, restTop, padTop: pad + labelLine, padBottom: pad, valueLine: v };
}

/** the label's move: `durFast`; reduce motion — at once (DS §14.5) */
export function floatDuration(reduceMotion: boolean): number {
  return reduceMotion ? 0 : motion.durFast;
}

/** the label's size at rest and up: the value's size → `micro` (the smallest readable, DS rule 6) */
export function labelSize(up: boolean, big?: boolean): number {
  return up ? font.size.micro : big ? font.size.title : font.size.input;
}
