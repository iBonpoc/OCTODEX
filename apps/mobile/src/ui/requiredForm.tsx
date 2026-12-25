import { createContext, useCallback, useContext, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { AccessibilityInfo, Platform, TextInput, View, type StyleProp, type ViewStyle } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { component, motion, radius, size, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { haptics } from "./haptics";
import { Icon, T } from "./primitives";
import { RequiredCtx } from "./requiredCtx";
import { RequiredMark } from "./requiredMark";
import { FieldGroupAnchorCtx, scrollToGroup, type GroupAnchor } from "./fieldGroupAnchor";
import { afterBlur, afterEdit, errorsOf, firstProblem, mayFocusFirst, type Check, type Problem } from "./requiredLogic";

export { scrollTargetY, firstProblem, oneOfHint, type Problem } from "./requiredLogic";

/**
 * Required fields of a form (DS §11 п.3–4, спека редактора сметы Р10): the main button is always on; pressed with an empty
 * or wrong required field it shows the error under EVERY wrong field, scrolls smoothly to the FIRST (reduced motion — at
 * once), puts the focus into it (a text field), and vibrates `warning` once. Nothing is saved while an error stays.
 */

export type ViewNode = ComponentRef<typeof View>;
export type InputNode = ComponentRef<typeof TextInput>;

/** the screen's scroll, offered to the forms under it: `scrollToNode` brings a view `margin` below the top */
export interface ScreenScroll {
  /** `done` is called when the scroll has been made (the view is where the person can see it) */
  scrollToNode: (node: ViewNode, margin: number, animated: boolean, done?: () => void) => void;
  /** the page scrolls by `dy` at once (a row held at the edge of the screen pulls the page along, DS §14.6) */
  scrollBy: (dy: number) => void;
  /** where the page is scrolled to now (the last place asked of the scroll, not only the last scroll event) */
  offset: () => number;
  /**
   * where the page REALLY is now (the browser: read from the page — it may have stopped the scroll itself, e.g. when the page got
   * shorter, and its scroll event is still on the way); a phone: as `offset`
   */
  offsetNow?: () => number;
  /** the part of the window where the page can be seen, below the header and above the bottom bar (window coordinates) */
  measureVisible: (cb: (v: { top: number; bottom: number } | null) => void) => void;
  /** back to the top of the page (the object's compact bar «⌄» opens the full header there) */
  toTop?: (animated: boolean) => void;
}
export const ScreenScrollCtx = createContext<ScreenScroll | null>(null);
export const useScreenScroll = () => useContext(ScreenScrollCtx);

/** what a field takes from the form: its error, where it anchors for the scroll, and how it is focused and cleared */
export interface FieldBinding {
  id: string;
  testID: string;
  /** «что вписать» — under the field (alert + text), the frame `status.bad` */
  error?: string;
  /** #5229: empty is not taken — the label gets the red «*» (`RequiredMark`), the screen reader «обязательно» */
  required?: boolean;
  /** #5229: a group «one of» (phone or email) has no «*»: these words stand under its first field until there is an error */
  hint?: string;
  anchorRef: (n: ViewNode | null) => void;
  /** #3772 п.2: the titled group the field sits in (FieldGroup) — a wrong first field is scrolled to with the title in sight */
  inGroup?: (g: GroupAnchor | null) => void;
  inputRef: (n: InputNode | null) => void;
  /** the person edits the field: its error goes — or stays with the new text, while the value is still wrong (`check`) */
  clear: () => void;
  /** a text field was edited to `v` */
  edit: (v: string) => void;
  /** the person leaves a text field: a filled but wrong value shows its error at once (DS §11 п.1) */
  blur: (v: string) => void;
  /**
   * the field hands the form the scroll of the screen it stands in. The form's hook is called by the screen component ABOVE its
   * `<Screen>` — the context is not there; the field, rendered inside `<Screen>`, sees it (`useFieldScroll`, `FieldAnchor`)
   */
  attach: (s: ScreenScroll | null) => void;
}

export interface RequiredForm {
  /** `check` — a filled field that can be wrong (an email): its error text, or nothing when it is right */
  field: (id: string, check?: Check) => FieldBinding;
  errors: Record<string, string>;
  /**
   * The main button: no problems — `ok()`; else the errors, the scroll to the first (in the order given), the focus, the
   * vibration. `reveal(id)` runs first for a field in a collapsed block (a row, a section, «Ещё»): the block opens.
   */
  submit: (problems: Problem[], ok: () => void, reveal?: (id: string) => void) => boolean;
  clearAll: () => void;
  /** the cursor into a field WITHOUT scrolling the page: the caller moves it itself (#5146, the banner's jump to a line) */
  focus: (id: string) => void;
}

/** the web would scroll the page by itself to the focused field — our own smooth scroll has already done it */
/** the text field that has the focus now (null: none) — the web: the page's focused input; a phone: TextInput's own */
function focusedInput(): unknown {
  if (Platform.OS === "web") {
    const a = typeof document !== "undefined" ? document.activeElement : null;
    return a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA") ? a : null;
  }
  return TextInput.State.currentlyFocusedInput?.() ?? null;
}

function focusNoScroll(n: InputNode | null | undefined) {
  if (!n) return;
  if (Platform.OS === "web") (n as unknown as { focus: (o?: { preventScroll: boolean }) => void }).focus({ preventScroll: true });
  else n.focus?.();
}

/** no page to scroll (a field in a sheet): the focus itself brings it into sight */
const focusInView = (n: InputNode | null | undefined) => n?.focus?.();

/** `required` — the ids of the fields empty is not taken in; `hints` — the words of a «one of» group, by its field's id */
export function useRequiredForm(required?: readonly string[], hints?: Record<string, string | undefined>): RequiredForm {
  // a form inside a sheet or a part of a screen sees the context itself; a screen's own form gets it from its fields (`attach`)
  const ctxScroll = useScreenScroll();
  const fieldScroll = useRef<ScreenScroll | null>(null);
  // #5065: where each field stands: a form called by the screen may have its field in a sheet (none there — the sheet's own body), and the
  // page under the sheet must not scroll for it
  const scrolls = useRef<Record<string, ScreenScroll | null>>({});
  const reduce = useReducedMotion();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const nodes = useRef<Record<string, ViewNode | null>>({});
  const groups = useRef<Record<string, GroupAnchor | null>>({});
  const inputs = useRef<Record<string, InputNode | null>>({});
  const bindings = useRef<Record<string, FieldBinding>>({});
  const errorsRef = useRef(errors);
  errorsRef.current = errors;
  const clearOne = useCallback((id: string) => {
    setErrors((e) => {
      if (!(id in e)) return e;
      const { [id]: _gone, ...rest } = e;
      return rest;
    });
  }, []);
  const checks = useRef<Record<string, Check | undefined>>({});
  // read at each call of `field`, as the errors are
  const marks = useRef({ required, hints });
  marks.current = { required, hints };
  const field = useCallback(
    (id: string, check?: Check): FieldBinding => {
      checks.current[id] = check;
      const have = bindings.current[id];
      // the binding is stable per id; its `error` is read at each render
      const b: FieldBinding = {
        id,
        testID: have?.testID ?? `field-${id}`,
        error: errorsRef.current[id],
        required: marks.current.required?.includes(id),
        hint: marks.current.hints?.[id],
        anchorRef: have?.anchorRef ?? ((n: ViewNode | null) => void (nodes.current[id] = n)),
        inGroup: have?.inGroup ?? ((g: GroupAnchor | null) => void (groups.current[id] = g)),
        inputRef: have?.inputRef ?? ((n: InputNode | null) => void (inputs.current[id] = n)),
        clear: have?.clear ?? (() => clearOne(id)),
        // an error on the field stays while the value is still wrong, with the right text; else it goes
        edit: have?.edit ?? ((v: string) => setErrors((e) => afterEdit(e, id, v, checks.current[id]))),
        blur: have?.blur ?? ((v: string) => setErrors((e) => afterBlur(e, id, v, checks.current[id]))),
        attach: have?.attach ?? ((s: ScreenScroll | null) => {
          scrolls.current[id] = s;
          if (s) fieldScroll.current = s;
        }),
      };
      bindings.current[id] = b;
      return b;
    },
    [clearOne],
  );
  const submit = useCallback(
    (problems: Problem[], ok: () => void, reveal?: (id: string) => void) => {
      const first = firstProblem(problems);
      if (!first) {
        setErrors({});
        ok();
        return true;
      }
      setErrors(errorsOf(problems));
      haptics.warning();
      // VoiceOver / TalkBack: the first thing to fix is read aloud (the web reads the live region under the field)
      if (Platform.OS !== "web") AccessibilityInfo.announceForAccessibility(first.text);
      reveal?.(first.id);
      // after the block has opened and the errors are on the screen: scroll, then the focus (the keyboard comes last) — unless the
      // person has gone into another field meanwhile (#3779: what they type there must stay there)
      const atSubmit = focusedInput();
      setTimeout(() => {
        const node = nodes.current[first.id];
        const scroll = first.id in scrolls.current ? scrolls.current[first.id] : (ctxScroll ?? fieldScroll.current);
        const g = groups.current[first.id];
        const go = (target: ViewNode) => scroll?.scrollToNode(target, space[6], !reduce);
        // #3772 п.2: the first field of a titled group — its title stays in sight (the scroll goes to the group)
        if (node && scroll && g?.node.current && g.head.current > 0) {
          const groupNode = g.node.current;
          groupNode.measureInWindow((_gx, gy) => node.measureInWindow((_x, fy) => go(scrollToGroup(fy, gy, g.head.current) ? (groupNode as unknown as ViewNode) : node)));
        } else if (node && scroll) go(node);
        setTimeout(() => {
          if (mayFocusFirst(atSubmit, focusedInput())) (scroll ? focusNoScroll : focusInView)(inputs.current[first.id]);
        }, reduce ? 0 : motion.durBase);
      }, 0);
      return false;
    },
    [ctxScroll, reduce],
  );
  const clearAll = useCallback(() => setErrors({}), []);
  const focus = useCallback((id: string) => focusNoScroll(inputs.current[id]), []);
  return useMemo(() => ({ field, errors, submit, clearAll, focus }), [field, errors, submit, clearAll, focus]);
}

/** «что вписать» under a field that is not a TextField / SelectField (a source picker, a chip group): alert + text */
export function FieldError({ text, testID, quiet }: { text?: string; testID?: string; /** #5051: seen and passed — the same line without the red (its height stays, nothing moves) */ quiet?: boolean }) {
  const { c } = useTheme();
  if (!text) return null;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space[1] }} accessibilityLiveRegion="polite" testID={testID} {...((quiet ? { dataSet: { quiet: "true" } } : {}) as object)}>
      {/* a long text wraps; the icon keeps its size */}
      <View>
        <Icon name={quiet ? "info" : "alert"} s={size.iconSm} color={quiet ? c.mut : c.status.bad.text} />
      </View>
      <T v="caption" tone={quiet ? "mut" : "bad"} style={{ flexShrink: 1, minWidth: 0 }}>
        {text}
      </T>
    </View>
  );
}

/** #5229: what a «one of» group asks for, before anything is wrong: a quiet line under its first field */
export function FieldHint({ text, testID }: { text?: string; testID?: string }) {
  if (!text) return null;
  return (
    <View testID={testID}>
      <T v="caption" tone="mut">
        {text}
      </T>
    </View>
  );
}

/** a field (inside `<Screen>`) hands its form the screen's scroll — see `FieldBinding.attach` */
export function useFieldScroll(field?: FieldBinding) {
  const scroll = useScreenScroll();
  field?.attach(scroll);
}

/** the place of a required field for the scroll, when the screen draws the field itself (its frame, its words) */
export function FieldAnchor({ field, children, style, testID }: { field: FieldBinding; children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  useFieldScroll(field);
  return (
    <View ref={field.anchorRef} collapsable={false} testID={testID ?? field.testID} style={style}>
      <RequiredCtx.Provider value={!!field.required}>{children}</RequiredCtx.Provider>
    </View>
  );
}

/** a required field that brings its own control: the place for the scroll, the error under it */
/** #3772 п.2: a required field tells its form which titled group (`FieldGroup`) it sits in */
export function useFieldGroup(field?: FieldBinding) {
  const g = useContext(FieldGroupAnchorCtx);
  const inGroup = field?.inGroup;
  // a ref-like registration: the binding is stable per id; the group's anchor object is stable per group
  if (inGroup) inGroup(g);
}

export function Anchored({ field, children, label, frame = true }: { field: FieldBinding; children: ReactNode; /** #5229: the caption over a control that shows none (a list of reasons) */ label?: string; /** #3760: false — the control paints the
 *  wrong frame on its own field (`TextField invalid`), not around the whole group (a row of phones: picker + field + «＋») */ frame?: boolean }) {
  const { c } = useTheme();
  useFieldScroll(field);
  useFieldGroup(field);
  return (
    <View ref={field.anchorRef} collapsable={false} testID={field.testID} style={{ gap: space[1] }}>
      {label ? (
        <T v="caption" tone="mut">
          {label}
          <RequiredMark on={field.required} />
        </T>
      ) : null}
      {/* the frame of a wrong field is `status.bad.text` (Р10 п.2; ≥ 3:1, #3760), as on a text field */}
      {/* #5314: it never touches what it frames (tiles have borders of their own): a gap inside, taken out of the sides — nothing in it moves or narrows */}
      <View style={{ borderRadius: radius.field, borderColor: c.status.bad.text, ...(field.error && frame ? { borderWidth: component.hairline, padding: space[2], marginHorizontal: -(space[2] + component.hairline) } : null) }}>
        <RequiredCtx.Provider value={!!field.required}>{children}</RequiredCtx.Provider>
      </View>
      <FieldError text={field.error} testID={`${field.testID}-error`} />
      <FieldHint text={field.error ? undefined : field.hint} testID={`${field.testID}-hint`} />
    </View>
  );
}
