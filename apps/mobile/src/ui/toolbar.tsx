/**
 * #4750 (founder 19.12, DS §19а): the canvas toolbar — a floating plate of tool cells. `Toolbar` is the plate (`ov`, hairline `bd`,
 * radius `card`); `ToolButton` is a cell: the picture only (its word is read aloud, shown by `title` on the web and written over it on a
 * long press), visible `dockBtn` 40 in a zone of 44, a square of radius `iconButton` (one shape, #4694). The tool in use is the ONE
 * cell with the frame «Выбранное» (`fillStyle`); the storey is its word over a `bar` of its colour, no frame; off — `dimOpacity`.
 * A mode is told in a word (#5521 review: an eye alone reads as «show / hide»): `say` — over the cell for a moment when the press turns it on; `word` —
 * beside the icon, where the plate has room.
 *
 * #5559 (founder 30.12): `fold` — the row of a cell's options stands IN PLACE of the cells, inside the same plate: the plate, its place and the
 * grip never move. The head of the row is under the finger that opened it (`toolbarFold.ts`). A cell whose press opens a row has the corner mark (`opens`).
 */
import { type ComponentRef, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BackHandler, Platform, Pressable, Text, View, type ViewProps } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { component, drawing, font, motion, radius, size as sizes, space, z } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { fillStyle } from "@/ui/fill";
import { Icon, Press, T, type IconKey } from "@/ui/primitives";
import { spendRelease } from "@/ui/dragTouch";
import { foldLayout, foldLines, type FoldSpan } from "@/ui/toolbarFold";
import { useTooltip } from "@/ui/tooltip";

const K = component.toolbar;

/** one option of a folded-out row: a picture with its word under it, or a word over the bar of its colour (a storey) */
export interface FoldOption {
  key: string;
  icon?: IconKey;
  /** a colour — the word stands over its bar, no picture */
  bar?: string;
  word: string;
  /** read aloud instead of `word` */
  label?: string;
  selected: boolean;
  onPress: () => void;
}
export interface ToolbarFold {
  /** the cell it opened from */
  at: string;
  /** what stands under the finger that opened the row: with a word — a way on («Размер, цвет»), a quick second tap is taken; without — ✕ */
  head: { icon: IconKey; word?: string; label: string; onPress: () => void };
  options: readonly FoldOption[];
  /** nothing chosen: a touch past the row (`FoldScrim`), Esc, Android's «back» */
  onClose: () => void;
}
export type ToolCell = Omit<ToolButtonProps, "grow" | "testID"> & { id: string; testID?: string; /** off, but still heard by the long press */ off?: boolean };

export function Toolbar({ cells, end, fold, row = true, stretch, held, covered, onCell, style, ...rest }: ViewProps & {
  cells: readonly ToolCell[];
  /** after the cells, always there (the grip) */
  end?: ReactNode;
  /** the options of a cell in place of the cells */
  fold?: ToolbarFold | null;
  row?: boolean;
  /** the row takes the whole width, the cells share it */
  stretch?: boolean;
  /** the grip is held (the toolbar is being carried): the edge is `ink`, `drawing.ringW` thick */
  held?: boolean;
  /** a window lies over the screen: no tip of a cell stays under its dimming */
  covered?: boolean;
  /** a cell's length along the plate, as laid out */
  onCell?: (id: string, len: number) => void;
}) {
  const { c } = useTheme();
  const reduce = useReducedMotion();
  const box = useRef<ComponentRef<typeof View>>(null);
  const [lens, setLens] = useState<Record<string, FoldSpan>>({});
  const gap = stretch ? 0 : space[1];
  // the second of two quick taps never lands on what has just come under the finger — but for the head of a tool (`motion.doubleTapMs`)
  const quietTill = useRef(0);
  const hush = () => { quietTill.current = Date.now() + motion.doubleTapMs; };
  const open = !!fold;
  const was = useRef<string | null>(null);
  const openAt = fold?.at ?? null;
  // the keyboard's focus goes with the finger's place: into the head as the row opens, back to the cell as it closes
  useLayoutEffect(() => {
    const from = was.current;
    was.current = openAt;
    if (openAt === from) return;
    if (openAt) hush();
    if (Platform.OS !== "web") return;
    const el = box.current as unknown as HTMLElement | null;
    const active = document.activeElement;
    if (!el || !active || (active !== document.body && !el.contains(active))) return;
    el.querySelector<HTMLElement>(openAt ? '[data-testid="fold-head"]' : `[data-cell="${from}"] [role="button"]`)?.focus({ preventScroll: true });
  }, [openAt]);
  const close = useRef(fold?.onClose);
  close.current = fold?.onClose;
  useEffect(() => {
    if (!open) return undefined;
    if (Platform.OS !== "web") {
      const back = BackHandler.addEventListener("hardwareBackPress", () => (close.current?.(), true));
      return () => back.remove();
    }
    // first of all the listeners: this Esc puts the row away, nothing behind it
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Tab") {
        // the row is all there is while it is open: Tab goes round its places, never under the screen's `FoldScrim`
        const el = box.current as unknown as HTMLElement | null;
        const stops = el ? [...el.querySelectorAll<HTMLElement>('[role="radio"], [data-testid="fold-head"]')] : [];
        if (!stops.length) return;
        const i = stops.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        stops[i < 0 ? (e.shiftKey ? stops.length - 1 : 0) : (i + (e.shiftKey ? stops.length - 1 : 1)) % stops.length]!.focus();
        return;
      }
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      close.current?.();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open]);
  const cellsIn = useSharedValue(1);
  useEffect(() => {
    cellsIn.value = open ? 0 : withTiming(1, { duration: reduce ? 0 : motion.durFast });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps -- by the row, not by the setting
  const cellsStyle = useAnimatedStyle(() => ({ opacity: cellsIn.value }));
  // from one cell's edge to the next one's: a browser gives whole pixels, and seven rounded lengths would run under the grip
  const slots = cells.map((x, i) => {
    const own = lens[x.id], next = cells[i + 1] && lens[cells[i + 1]!.id];
    return !own ? 0 : next ? next.start - own.start - gap : own.len;
  });
  const at = fold ? cells.findIndex((x) => x.id === fold.at) : -1;
  return (
    <View
      {...rest}
      ref={box}
      accessibilityRole="toolbar"
      style={[
        { flexDirection: row ? "row" : "column", alignItems: "center", padding: space[2], gap, borderRadius: radius.card, backgroundColor: c.ov, borderWidth: held ? drawing.ringW : component.hairline, borderColor: held ? c.ink : c.bd },
        { userSelect: "none" } as object, // a double press of the mouse opens the window — it marks no words
        style,
      ]}
    >
      {cells.map(({ id, testID, off, onPress, ...b }) => (
        <Animated.View
          key={id}
          testID={testID}
          {...({ dataSet: { cell: id }, "aria-disabled": off || undefined, ...(open ? { "aria-hidden": true, inert: true } : {}) } as object)}
          pointerEvents={open ? "none" : "auto"}
          accessibilityElementsHidden={open}
          importantForAccessibility={open ? "no-hide-descendants" : "auto"}
          onLayout={(e) => {
            const { x, y, width, height } = e.nativeEvent.layout;
            const n: FoldSpan = row ? { start: x, len: width } : { start: y, len: height };
            onCell?.(id, n.len);
            setLens((l) => (l[id]?.start === n.start && l[id]?.len === n.len ? l : { ...l, [id]: n }));
          }}
          style={[stretch ? { flex: 1 } : { flexShrink: 0 }, cellsStyle]}
        >
          <ToolButton {...b} covered={covered} grow={stretch} onPress={() => { if (Date.now() >= quietTill.current) onPress(); }} />
        </Animated.View>
      ))}
      {fold && at >= 0 && slots.every((n) => n > 0) ? <FoldRow key={fold.at} fold={fold} at={at} slots={slots} gap={gap} row={row} quiet={() => Date.now() < quietTill.current} hush={hush} /> : null}
      {end}
    </View>
  );
}

/** the touch past an open row: over the whole screen but the toolbar (which stands at `z.dragged` meanwhile) — it only puts the row away, as the finger
 *  goes: a stroke that begins there draws nothing. The browser makes a click of a tap after `touchend`, at the finger's point — the scrim is gone by then
 *  and the button there took it (CRM review of #5559, e2e 55591): the release is spent here. Not a stop of Tab: the keyboard has Esc */
export function FoldScrim({ onClose, label }: { onClose: () => void; label: string }) {
  return (
    <View
      testID="toolbar-scrim"
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      onAccessibilityTap={onClose}
      {...(Platform.OS === "web" ? ({ tabIndex: -1 } as object) : null)}
      onStartShouldSetResponder={() => true}
      onResponderGrant={() => spendRelease()}
      onResponderRelease={onClose}
      onResponderTerminate={onClose}
      style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: z.over }}
    />
  );
}

function FoldRow({ fold, at, slots, gap, row, quiet, hush }: { fold: ToolbarFold; at: number; slots: number[]; gap: number; row: boolean; quiet: () => boolean; hush: () => void }) {
  const { c } = useTheme();
  const reduce = useReducedMotion();
  const p = useSharedValue(reduce ? 1 : 0);
  // a quick second tap is the head's all over the cell that was pressed, not only over the head's column
  const [fresh, setFresh] = useState(true);
  const freshTill = useRef<ReturnType<typeof setTimeout>>(undefined);
  const mouseUp = useRef<(() => void) | undefined>(undefined);
  /** over in a moment: the press that ends now is heard first */
  const unfresh = () => { clearTimeout(freshTill.current); freshTill.current = setTimeout(() => setFresh(false), motion.doubleTapMs); };
  /** the second press may be a slow one: while it is down its place does not leave from under it — a press begun on what is gone is no press */
  const holdFresh = () => {
    clearTimeout(freshTill.current);
    if (Platform.OS !== "web" || mouseUp.current) return;
    const up = () => { off(); unfresh(); };
    const off = () => { window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", up, true); mouseUp.current = undefined; };
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    mouseUp.current = off;
  };
  useEffect(() => {
    if (!reduce) p.value = withTiming(1, { duration: motion.durBase, easing: Easing.bezier(...motion.easeOut) });
    unfresh();
    return () => { clearTimeout(freshTill.current); mouseUp.current?.(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once: the row comes
  const { head, options } = fold;
  const key = `${slots.join()}|${at}|${gap}|${options.length}`;
  const lay = useMemo(() => foldLayout({ slots, gap, at, count: options.length }), [key]); // eslint-disable-line react-hooks/exhaustive-deps -- the key says it all
  const mid = lay.head.start + lay.head.len / 2;
  const place = (s: FoldSpan) => ({ position: "absolute", ...(row ? { left: s.start, width: s.len, top: 0, bottom: 0 } : { top: s.start, height: s.len, left: 0, right: 0 }) }) as const;
  const goOn = () => { if (!head.word && quiet()) return; hush(); head.onPress(); };
  const option = (o: FoldOption, s: FoldSpan) => (
    <FoldCell key={o.key} p={p} span={s} from={mid} row={row}>
      <Press
        testID={`fold-${o.key}`}
        onPress={() => { if (quiet()) return; hush(); o.onPress(); }}
        accessibilityRole="radio"
        accessibilityLabel={o.label ?? o.word}
        accessibilityState={{ selected: o.selected }}
        {...(Platform.OS === "web" ? ({ "aria-checked": o.selected } as object) : null)}
        containerStyle={{ flex: 1 }}
        style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
      >
        {o.bar ? (
          <View style={[{ minWidth: component.dockBtn, height: component.dockBtn, borderRadius: radius.iconButton, alignItems: "center", justifyContent: "center" }, o.selected ? fillStyle(c) : null]}><BarWord word={o.word} color={o.bar} /></View>
        ) : (
          <PicWord icon={o.icon!} word={o.word} row={row} selected={o.selected} />
        )}
      </Press>
    </FoldCell>
  );
  const line = { position: "absolute", backgroundColor: c.bd } as const;
  return (
    <View testID="toolbar-fold" accessibilityRole="radiogroup" pointerEvents="box-none" style={{ position: "absolute", ...(row ? { left: space[2], right: space[2], top: 0, bottom: 0 } : { top: space[2], bottom: space[2], left: 0, right: 0 }) }}>
      {options.slice(0, lay.before).map((o, i) => option(o, lay.options[i]!))}
      {/* it stands from the first frame, over the options that come out of it; a hairline at each side: not one more of them */}
      <View style={[place(lay.head), { zIndex: z.over }]}>
        <Press
          testID="fold-head"
          onPress={goOn}
          accessibilityRole="button"
          accessibilityLabel={head.label}
          {...({ "aria-expanded": true } as object)}
          containerStyle={{ flex: 1 }}
          style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
        >
          {head.word ? <PicWord icon={head.icon} word={head.word} row={row} /> : <Icon name={head.icon} s={sizes.iconMd} color={c.ink} />}
        </Press>
        {[0, 1].map((n) => (
          <View key={n} testID="fold-line" pointerEvents="none" style={row ? { ...line, top: space[2], bottom: space[2], width: component.hairline, [n ? "right" : "left"]: 0 } : { ...line, left: space[2], right: space[2], height: component.hairline, [n ? "bottom" : "top"]: 0 }} />
        ))}
      </View>
      {options.slice(lay.before).map((o, i) => option(o, lay.options[lay.before + i]!))}
      {head.word && fresh ? (
        <View onStartShouldSetResponderCapture={() => { holdFresh(); return false; }} onTouchEnd={unfresh} onTouchCancel={unfresh} style={[place(lay.again), { zIndex: z.over }]}>
          <Pressable testID="fold-again" onPress={goOn} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" {...(Platform.OS === "web" ? ({ tabIndex: -1, "aria-hidden": true } as object) : null)} style={{ flex: 1 }} />
        </View>
      ) : null}
    </View>
  );
}

/** a place in the row: it comes out of the pressed one (`from` — its middle) */
function FoldCell({ p, span, from, row, children }: { p: SharedValue<number>; span: FoldSpan; from: number; row: boolean; children: ReactNode }) {
  const off = from - (span.start + span.len / 2);
  const a = useAnimatedStyle(() => {
    const d = off * (1 - p.value);
    return { opacity: p.value, transform: row ? [{ translateX: d }] : [{ translateY: d }] };
  });
  return <Animated.View style={[{ position: "absolute", ...(row ? { left: span.start, width: span.len, top: 0, bottom: 0 } : { top: span.start, height: span.len, left: 0, right: 0 }) }, a]}>{children}</Animated.View>;
}

/** the picture and its word in at most two lines under it, in one square — the frame of the chosen one goes round both; a longer word makes it wider. The word does not grow
 *  with the system text — the whole name is in the plate above, which does */
function PicWord({ icon, word, row, selected }: { icon: IconKey; word: string; row: boolean; selected?: boolean }) {
  const { c } = useTheme();
  const fs = row ? K.word : K.wordCol;
  return (
    <View testID={selected ? "fold-frame" : undefined} style={[{ minWidth: K.cell, height: K.cell, paddingTop: component.hairline, paddingHorizontal: component.hairline, borderRadius: radius.iconButton, borderWidth: component.selectedBorder, borderColor: "transparent", alignItems: "center" }, selected ? fillStyle(c) : null]}>
      <View style={{ height: K.pic, justifyContent: "center" }}><Icon name={icon} s={component.button.glyph} color={c.ink} /></View>
      {foldLines(word).map((l) => (
        <Text key={l} allowFontScaling={false} numberOfLines={1} style={{ fontFamily: font.families.semibold, fontSize: fs, lineHeight: K.wordLine, letterSpacing: fs * K.wordTrack, color: c.ink, textAlign: "center" }}>{l}</Text>
      ))}
    </View>
  );
}

function BarWord({ word, color }: { word: string; color: string }) {
  return (
    <View style={{ alignItems: "center", gap: K.bar.h }}>
      <T v="caption" center w="semibold" numberOfLines={1} style={{ lineHeight: Math.round(font.size.caption * font.lineHeight.tight) }}>{word}</T>
      <View style={{ width: K.bar.w, height: K.bar.h, borderRadius: K.bar.r, backgroundColor: color }} />
    </View>
  );
}

/** the corner: a press on this cell folds its row out; clear of the frame, quiet beside the picture */
function OpensMark() {
  const { c } = useTheme();
  const m = K.mark, r = m / 2;
  return (
    <View testID="tool-opens" pointerEvents="none" style={{ position: "absolute", right: space[1], bottom: space[1] }}>
      <Svg width={m} height={m}><Path d={`M${m} 0V${m - r}Q${m} ${m} ${m - r} ${m}H0Z`} fill={c.mut} /></Svg>
    </View>
  );
}

export interface ToolButtonProps {
  icon?: IconKey;
  /** words in place of the icon (the storey: «Эт N») */
  body?: string;
  /** … over a bar of this colour (the storey's) */
  bar?: string;
  label: string;
  /** read aloud instead of `label` */
  a11y?: string;
  /** the tool in use (the frame); `false` — a tool that is not (`mut`); none — an action (ink) */
  selected?: boolean;
  onPress: () => void;
  /** a press folds the row of its options out: the corner mark */
  opens?: boolean;
  grow?: boolean;
  disabled?: boolean;
  dim?: boolean;
  /** a window lies over the screen: the tip is put away */
  covered?: boolean;
  /** the long-press tip under the cell instead of over it */
  below?: boolean;
  /** a mode: what the press that turns it on says over the cell */
  say?: string;
  /** … from the cell's right edge: the plate stands at the right side of the screen */
  sayEnd?: boolean;
  /** `label` beside the icon */
  word?: boolean;
  testID?: string;
}

export function ToolButton({ icon, body, bar, label, a11y, selected, onPress, opens, grow, disabled, dim, covered, below, say, sayEnd, word, testID }: ToolButtonProps) {
  const { c } = useTheme();
  const s = component.dockBtn;
  // the one tip of the app (#4864): the mouse after `tipDelayMs`, the keyboard focus, the long press on a touch screen
  const tip = useTooltip(label, { below, size: s, align: sayEnd ? "end" : "start" });
  // another tool is on: this one's word does not stay over what the plate says of the new one
  useEffect(() => { if (selected === false || covered) tip.hush(); }, [selected, covered]); // eslint-disable-line react-hooks/exhaustive-deps -- by the choice alone
  return (
    <Press
      testID={testID}
      onPress={disabled ? () => {} : () => { if (say && !selected) tip.say(say); onPress(); }}
      onLongPress={tip.longPress}
      delayLongPress={motion.longPressMs}
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      accessibilityState={{ selected: !!selected, disabled: !!disabled, ...(opens ? { expanded: false } : {}) }}
      {...({ ...tip.events, ...(selected !== undefined ? { "aria-pressed": !!selected } : {}), ...(opens ? { "aria-expanded": false } : {}) } as object)}
      visibleHeight={s}
      containerStyle={grow ? { flex: 1 } : undefined}
      style={{ alignItems: "center", minWidth: sizes.hitMin }}
    >
      <View
        style={[
          { minWidth: s, height: s, paddingHorizontal: body ? space[1] : word ? space[2] : 0, flexDirection: "row", gap: space[1], borderRadius: radius.iconButton, alignItems: "center", justifyContent: "center" },
          // (a cell with its word is as wide as what is in it: the frame's room is kept, or the chosen one would push its neighbours from under the second tap)
          selected ? fillStyle(c) : word ? { borderWidth: component.selectedBorder, borderColor: "transparent" } : null,
          disabled ? { opacity: component.dimOpacity } : null,
        ]}
      >
        {body && bar ? (
          <BarWord word={body} color={bar} />
        ) : body ? (
          <T v="caption" center w="semibold" numberOfLines={1}>{body}</T>
        ) : icon ? (
          <Icon name={icon} s={sizes.iconMd} color={selected ? c.ink : selected === false || dim ? c.mut : c.ink} />
        ) : null}
        {word && !body ? <T v="caption" w="semibold" tone={selected ? undefined : "mut"} numberOfLines={1}>{label}</T> : null}
        {opens ? <OpensMark /> : null}
      </View>
      {covered ? null : tip.bubble}
    </Press>
  );
}
