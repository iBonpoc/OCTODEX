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
import { BackHandler, Platform, Text, View, type ViewProps } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { component, drawing, font, motion, radius, size as sizes, space, z } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { fillStyle } from "@/ui/fill";
import { Icon, Press, T, type IconKey } from "@/ui/primitives";
import { foldLayout, foldLines, foldWordW, type FoldSpan } from "@/ui/toolbarFold";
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
  /** how many options stand before the pressed place */
  before: number;
  /** what stands under the finger that opened the row: with a word — a way on («Настройки»), a quick second tap is taken; without — ✕ */
  head: { icon: IconKey; word?: string; label: string; onPress: () => void };
  options: readonly FoldOption[];
  /** nothing chosen: a touch past the row (`FoldScrim`), Esc, Android's «back» */
  onClose: () => void;
}
export type ToolCell = Omit<ToolButtonProps, "grow" | "testID"> & { id: string; testID?: string; /** off, but still heard by the long press */ off?: boolean };

/** what an option takes along the plate at least: its word (a row) or its picture and lines (a column), never less than the finger's zone */
export function foldMin(o: { word?: string; bar?: string }, row: boolean): number {
  if (o.bar || !o.word) return sizes.hitMin;
  const lines = foldLines(o.word);
  return Math.max(sizes.hitMin, row ? Math.ceil(Math.max(...lines.map((l) => foldWordW(l, K.word, K.wordTrack)))) + space[1] : K.pic + lines.length * K.wordLine);
}

export function Toolbar({ cells, end, fold, row = true, stretch, held, onCell, style, ...rest }: ViewProps & {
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
          <ToolButton {...b} grow={stretch} onPress={() => { if (Date.now() >= quietTill.current) onPress(); }} />
        </Animated.View>
      ))}
      {fold && at >= 0 && slots.every((n) => n > 0) ? <FoldRow key={fold.at} fold={fold} at={at} slots={slots} gap={gap} row={row} quiet={() => Date.now() < quietTill.current} hush={hush} /> : null}
      {end}
    </View>
  );
}

/** the touch past an open row: over the whole screen but the toolbar (which stands at `z.dragged` meanwhile) — it only puts the row away, at the touch
 *  itself: a stroke that begins there draws nothing */
export function FoldScrim({ onClose, label }: { onClose: () => void; label: string }) {
  return (
    <View
      testID="toolbar-scrim"
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      onAccessibilityTap={onClose}
      onStartShouldSetResponder={() => true}
      onResponderGrant={onClose}
      style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: z.over }}
    />
  );
}

function FoldRow({ fold, at, slots, gap, row, quiet, hush }: { fold: ToolbarFold; at: number; slots: number[]; gap: number; row: boolean; quiet: () => boolean; hush: () => void }) {
  const { c } = useTheme();
  const reduce = useReducedMotion();
  const p = useSharedValue(reduce ? 1 : 0);
  useEffect(() => {
    if (!reduce) p.value = withTiming(1, { duration: motion.durBase, easing: Easing.bezier(...motion.easeOut) });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once: the row comes
  const opts = fold.options;
  const { head } = fold;
  const key = `${slots.join()}|${at}|${gap}|${row}|${head.word ?? ""}|${opts.map((o) => o.word).join()}`;
  const lay = useMemo(() => {
    const min = opts.map((o) => foldMin(o, row));
    return foldLayout({ slots, gap, at, head: foldMin({ word: head.word }, row), before: min.slice(0, fold.before), after: min.slice(fold.before) });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps -- the key says it all
  const mid = lay.head.start + lay.head.len / 2;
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
        style={{ flex: 1, alignItems: "center", justifyContent: o.bar || !row ? "center" : "flex-start", paddingTop: o.bar || !row ? 0 : space[1] }}
      >
        {o.bar ? (
          <View style={[{ minWidth: component.dockBtn, height: component.dockBtn, borderRadius: radius.iconButton, alignItems: "center", justifyContent: "center" }, o.selected ? fillStyle(c) : null]}><BarWord word={o.word} color={o.bar} /></View>
        ) : (
          <PicWord icon={o.icon!} word={o.word} selected={o.selected} />
        )}
      </Press>
    </FoldCell>
  );
  return (
    <View testID="toolbar-fold" accessibilityRole="radiogroup" pointerEvents="box-none" style={{ position: "absolute", ...(row ? { left: space[2], right: space[2], top: 0, bottom: 0 } : { top: space[2], bottom: space[2], left: 0, right: 0 }) }}>
      {opts.slice(0, fold.before).map((o, i) => option(o, lay.before[i]!))}
      <FoldCell p={p} span={lay.head} from={mid} row={row}>
        <Press
          testID="fold-head"
          onPress={() => { if (!head.word && quiet()) return; hush(); head.onPress(); }}
          accessibilityRole="button"
          accessibilityLabel={head.label}
          {...({ "aria-expanded": true } as object)}
          containerStyle={{ flex: 1 }}
          style={{ flex: 1, alignItems: "center", justifyContent: head.word && row ? "flex-start" : "center", paddingTop: head.word && row ? space[1] : 0 }}
        >
          {head.word ? <PicWord icon={head.icon} word={head.word} mut /> : <Icon name={head.icon} s={sizes.iconMd} color={c.mut} />}
        </Press>
      </FoldCell>
      {opts.slice(fold.before).map((o, i) => option(o, lay.after[i]!))}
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

/** the picture in the place of the frame and its word in at most two lines under it; the word does not grow with the system text — the whole name is in the plate above, which does */
function PicWord({ icon, word, selected, mut }: { icon: IconKey; word: string; selected?: boolean; mut?: boolean }) {
  const { c } = useTheme();
  const col = mut ? c.mut : c.ink;
  return (
    <>
      <View style={[{ width: component.dockBtn, height: K.pic, borderRadius: radius.iconButton, alignItems: "center", justifyContent: "center" }, selected ? fillStyle(c) : null]}>
        <Icon name={icon} s={component.button.glyph} color={col} />
      </View>
      {foldLines(word).map((l) => (
        <Text key={l} allowFontScaling={false} numberOfLines={1} style={{ fontFamily: font.families.semibold, fontSize: K.word, lineHeight: K.wordLine, letterSpacing: K.word * K.wordTrack, color: col, textAlign: "center" }}>{l}</Text>
      ))}
    </>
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

/** the corner: a press on this cell folds its row out; inside the frame, round as the cell */
function OpensMark() {
  const { c } = useTheme();
  const m = K.mark, r = radius.iconButton - component.selectedBorder * 2;
  return (
    <View testID="tool-opens" pointerEvents="none" style={{ position: "absolute", right: component.selectedBorder, bottom: component.selectedBorder }}>
      <Svg width={m} height={m}><Path d={`M${m} 0V${m - Math.min(r, m)}Q${m} ${m} ${m - Math.min(r, m)} ${m}H0Z`} fill={c.ink} /></Svg>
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

export function ToolButton({ icon, body, bar, label, a11y, selected, onPress, opens, grow, disabled, dim, below, say, sayEnd, word, testID }: ToolButtonProps) {
  const { c } = useTheme();
  const s = component.dockBtn;
  // the one tip of the app (#4864): the mouse after `tipDelayMs`, the keyboard focus, the long press on a touch screen
  const tip = useTooltip(label, { below, size: s, align: sayEnd ? "end" : "start" });
  // another tool is on: this one's word does not stay over what the plate says of the new one
  useEffect(() => { if (selected === false) tip.hush(); }, [selected]); // eslint-disable-line react-hooks/exhaustive-deps -- by the choice alone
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
      {tip.bubble}
    </Press>
  );
}
