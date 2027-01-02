import { motion } from "@octo/design-tokens";

/**
 * How a field that opens in a sheet takes the focus (founder 09.11, #691: «чтобы сразу было выделено это число»).
 * The web: the input's own autoFocus + select on focus work. A phone: the focus asked while the sheet still slides in
 * is lost, and iOS does not select a number on focus — the field focuses itself once the sheet is up and selects all.
 */
export interface FocusPlan {
  /** the TextInput's own autoFocus */
  autoFocus: boolean;
  /** focus by hand after this many ms (null — not) */
  focusAfterMs: number | null;
  /** select the whole text by hand when focused (setSelection) */
  selectByHand: boolean;
  /** #3928 web: look again after this many ms — a field in a window that fades in is hidden at its autoFocus, the focus is lost and the
   *  Modal's focus trap puts it on the backdrop («Закрыть»); then the field takes it (null — not) */
  retryAfterMs: number | null;
}
export function focusPlan(os: string, o: { autoFocus?: boolean; selectOnFocus?: boolean; readOnly?: boolean }): FocusPlan {
  const native = os !== "web";
  const want = !!o.autoFocus && !o.readOnly;
  // the slide starts at the sheet's first layout (#5132), a few frames after the field mounts: `durPress` over its time covers them
  return { autoFocus: want && !native, focusAfterMs: want && native ? motion.durSlow + motion.durPress : null, selectByHand: native && !!o.selectOnFocus, retryAfterMs: want && !native ? motion.durSlow : null };
}

/** what has the focus on the web when the field looks again (#3928) */
export interface ActiveSeen {
  tag: string;
  role: string | null;
  /** its own text, trimmed */
  text: string;
  /** it covers the whole window — a backdrop */
  coversWindow: boolean;
}

/**
 * #3928: the autoFocus was lost — the focus is nowhere (the page) or on the window's backdrop (a button with no words over the whole
 * window). Anything else is the person's own choice (another field, a button) — never taken from them.
 * `typed` — something was typed here meanwhile: the field had its focus and the person has left it (the browser would bring it into view again,
 * the page jumps up under the scroll, #5571).
 */
export function autoFocusLost(a: ActiveSeen | null, typed = false): boolean {
  if (typed) return false;
  if (!a || a.tag === "BODY" || a.tag === "HTML") return true;
  return a.role === "button" && a.text === "" && a.coversWindow;
}

/**
 * #2469 (CI twice: «150» over a price gave «50.00»): the select that follows the focus a moment later — the web's own (Safari puts the
 * caret back after a click), the phone's by hand — comes LATE on a slow device: after the first digit, it selects that digit and the
 * second one replaces it. The field selects all AT the focus; a late select is only allowed while nothing has been typed since — known
 * by a keystroke, not by the text (code review: «1» typed over «1» leaves the same text, and «12» would become «2»).
 */
export function lateSelectOk(typedSinceFocus: boolean, focused: boolean): boolean {
  return focused && !typedSinceFocus;
}
