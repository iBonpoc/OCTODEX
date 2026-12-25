/**
 * The one header (design/gorix-ds/GORIX-DS.md §12.12 «Единая шапка» + «Сворачивающаяся шапка»; audit 12 §1 — 16 headers → one system):
 * four kinds, the same parts in the same places on every screen.
 *
 * - **root** of a tab (Главная, План, Клиенты, Деньги, Лиды): the row 48 — the avatar 40 with its ring on the left (→ «Ещё»), ≤ 3
 *   circles 40 on the right; the big block 64 under it — a 13/600 line (the date, the «Демо» plate) and the 30/600 title (tracked
 *   −0,02 em, one line: it shrinks to `fitMinScale`, then «…»). Folded (from 64): one line 52 «avatar 36 · small title 17 · icons».
 * - **object** (Клиент, Работа, Выезд, Смета, Счёт, Лид): the row — «←» 40 and the parent's word 15/600 (where it goes back; the
 *   «Демо» plate next to it), «＋» · «⋯» on the right; the big block — the name 30/600 (a client's «⌄» 24 after it) · the rule
 *   1 × 40 · two lines 15/600 and 13/500. Folded (from 112): «← Имя ⌄ · ⋯», «＋» goes into «⋯».
 * - **editor** (смета, форма, событие): one line 52 — «×» 40, the title 17/700 and the state 12/600 («Черновик · сохранено · Демо»)
 *   in the middle, «⋯» 40 on the right. Never folds.
 * - **sheet**: the title 22/700 and «×» 32 (`SheetHead`, overlays.tsx Sheet draws it).
 *
 * The scroll leads (`headerMath.ts`): the Screen keeps the page's scroll in a shared value and hands it down (`HeaderScroll`);
 * every part here reads it on the UI thread — only transform and opacity, no height. The row stands pinned over the page (its
 * plate `ov` + the line fade in as it folds); the big block is the page's first part and goes up with it.
 */
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode, type Ref } from "react";
import { Platform, View, type ViewStyle } from "react-native";
import Animated, { ReduceMotion, runOnJS, useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { BlurView } from "expo-blur";
import { component, font, motion, pastels, radius, size, space, spaceHalf, statusGlyph, type StatusName } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { Avatar } from "../controls";
import { HeaderButton } from "../headerIcon";
import { Icon, Press, T, type IconKey } from "../primitives";
import { HitBound } from "../hitBound";
import { DemoDot, DemoPlate, useDemo } from "./demoMark";
import { bigClip, fitBoxWidth, fitKey, fitLines, fitScale, foldStage, natFor, roomFor, frameNow, widestShare, fitReady, type FitMeasure, type FitRoom, type HeaderFrame, type HeaderKind } from "./headerMath";
import { useFontScale } from "../fontScale";

const H = component.header;
/** the phone's bigger text, one step up (DS §4.3) */
const BIG_TEXT = 1.25;
/** … then the state may take this many lines */
const STATE_LINES_BIG = 2;
/** a part of the state cut with «…» is worth drawing from this many ems of room (« · » + four letters + «…») */
const STATE_STUB_EM = 4;

/** what a screen tells its header (Screen `head`); without it the Screen works it out from where the screen stands */
export type HeadSpec =
  | {
      kind: "root";
      /** the 13 line over the title: the date («Пт, 20 ноября») */
      kicker?: string;
      /** the small title of the folded row (Главная: «Сегодня, 20 нояб.»); the title by default */
      mini?: string;
      /** the avatar on the left (→ «Ещё»); `null` — none (820/1280: the profile is in the side menu) */
      avatar?: { initials: string; onPress?: () => void; label: string; testID?: string } | null;
      /** the 30 title is a button with «⌄» 24 after it (План: «Ноябрь ⌄» opens the month in place) */
      titlePress?: TitlePress;
      /** on the right of the big block (План: ‹ › 32) */
      trailing?: ReactNode;
    }
  | {
      kind: "object";
      /** #3850 (founder 03.12: «нигде не вижу что у меня открыто»): the record's kind and number over the name, 13/600 `mut` —
       *  the same line as a root's kicker («Работа · JOB-0006»; no number yet — the kind word alone). DS §12.13 «Строка вида» */
      kicker?: string;
      /** #4822 (founder 19.12: the status «в одну строку… там, где написано смета Estimate 001»): the record's status in the kicker
       *  line after the kind and number — «Смета · EST-0001 · ◷ Отправлена»; DS §12.13.0 п.2 */
      kickerStatus?: ReactNode;
      /** #5105 (the job): whose the record is — added after the kicker only when the row's «‹» does not say it already */
      kickerOwner?: string;
      kickerPress?: KickerPress;
      /** right of the rule: 15/600 and 13/500 (or a StatusPill) */
      sub?: { line1?: string; line2?: ReactNode };
      /** a client's «⌄»: the contacts panel (ObjectHeader `details` in place; `panel` over the page from the folded row) */
      expand?: { open: boolean; onToggle: (open: boolean) => void; expandLabel: string; collapseLabel: string; testID?: string; panel?: ReactNode; /** #5105: `onToggle(true)` opens the screen's own sheet — from the folded row too */ sheet?: boolean; /** #4822 п.Б: the screen opens the panel from its row of actions («Связано») — no «⌄» beside the big title (the folded row keeps it) */ inRow?: boolean };
    }
  | { kind: "editor"; /** «Черновик · сохранено 8:19» */ state?: string; /** #4589: the state line starts with this status — its icon before it (DS §3.1 п.10) */ stateStatus?: StateStatus; /** how many of the state's first parts («Отправлена · изменена после отправки») are never cut; 1 — the status word alone */ stateKeep?: number };

/** #4589 (audit v5 «статус без значка»): the editor's state line starts with a status word — its icon of the tone before the line */
export type StateStatus = { status: StatusName; draft?: boolean };

export type KickerPress = { onPress: () => void; label: string; testID?: string };
export type TitlePress = { open: boolean; label: string; onPress: () => void; testID?: string };

/* ---------- the page's scroll, handed down ---------- */
type Scroll = {
  y: SharedValue<number>;
  fade: SharedValue<number>;
  kind: HeaderKind;
  reduce: boolean;
  /** ≥ 0 — the header is held at this scroll (the contacts panel is open over it: «пока открыта — шапка не меняется») */
  held: SharedValue<number>;
  /** the room under an object's name (what fades out under it, + the gap): the name's hold is never longer */
  room: SharedValue<number>;
  /** the big block is cut at the pinned row's bottom (the row stands over the page) */
  clip: boolean;
  addRoom: (key: string, h: number) => void;
};
const ScrollCtx = createContext<Scroll | null>(null);
const StageCtx = createContext<0 | 1 | 2>(0);

/**
 * The Screen's header scroll: `y` — the page's scroll (a shared value the scroll handler writes on the UI thread). Reduce Motion —
 * `fade` runs 0 ↔ 1 in `durFast` once the page crosses the half. `stage` (0 open · 1 past the half · 2 folded) is the only thing
 * that comes back to JS: the row's touches and «＋» into «⋯» follow it.
 */
export function HeaderScroll({
  y,
  kind,
  reduce,
  held: heldIn,
  clip = false,
  children,
}: {
  y: SharedValue<number>;
  kind: HeaderKind;
  reduce: boolean;
  held?: SharedValue<number>;
  clip?: boolean;
  children: ReactNode;
}) {
  const fade = useSharedValue(0);
  const own = useSharedValue(-1);
  const held = heldIn ?? own;
  const room = useSharedValue<number>(space[3]);
  const rooms = useRef(new Map<string, number>());
  const addRoom = useCallback(
    (key: string, h: number) => {
      if (h > 0) rooms.current.set(key, h);
      else rooms.current.delete(key);
      let sum = space[3];
      rooms.current.forEach((v) => (sum += v));
      room.value = sum;
    },
    [room],
  );
  const [stage, setStage] = useState<0 | 1 | 2>(0);
  useAnimatedReaction(
    () => foldStage(kind, held.value >= 0 ? held.value : y.value),
    (now, before) => {
      if (now === before) return;
      runOnJS(setStage)(now);
      // only opacity follows `fade` (reducedFrame): the system setting must not skip the dissolve (DS §14.5)
      if (reduce) fade.value = withTiming(now > 0 ? 1 : 0, { duration: motion.durFast, reduceMotion: ReduceMotion.Never });
    },
    [kind, reduce],
  );
  return (
    <ScrollCtx.Provider value={useMemo(() => ({ y, fade, kind, reduce, held, room, clip, addRoom }), [y, fade, kind, reduce, held, room, clip, addRoom])}>
      <StageCtx.Provider value={stage}>{children}</StageCtx.Provider>
    </ScrollCtx.Provider>
  );
}

/** the word of the row's parent («Клиенты», «Sarah Mitchell»): an object's own parent link that says the same is not drawn twice (П7) */
const ParentCtx = createContext<string | undefined>(undefined);
export const HeaderParent = ParentCtx.Provider;
export const useHeaderParent = () => useContext(ParentCtx);

/** 0 open · 1 past the half · 2 folded — an object's «＋» leaves for «⋯» at 2 */
export const useHeaderStage = () => useContext(StageCtx);

/** the look of the header at the page's scroll now (UI thread); outside a Screen — the open header. `clip` — the scroll the big
 *  block's cut follows (0 when the row does not stand over the page) */
function useLook<S extends object>(pick: (f: HeaderFrame, clip: number) => S, deps: unknown[] = []) {
  const ctx = useContext(ScrollCtx);
  const zero = useSharedValue(0);
  const none = useSharedValue(-1);
  const y = ctx?.y ?? zero;
  const fade = ctx?.fade ?? zero;
  const held = ctx?.held ?? none;
  const room = ctx?.room ?? none;
  const kind = ctx?.kind ?? "root";
  const reduce = !!ctx?.reduce;
  const cut = !!ctx?.clip;
  return useAnimatedStyle(() => {
    const at = held.value >= 0 ? held.value : y.value;
    const f = frameNow(kind, at, reduce, fade.value, kind === "object" ? room.value : undefined);
    return pick(f, cut ? bigClip(at) : 0);
  }, [kind, reduce, cut, ...deps]);
}

/** quick actions, the address line of an object: fade 0–48 and go up 12 (none of it with Reduce Motion but the fade) */
export function HeaderFade({ children, testID }: { children: ReactNode; testID?: string }) {
  const ctx = useContext(ScrollCtx);
  const key = useRef(`f${Math.random()}`).current;
  useEffect(() => () => ctx?.addRoom(key, 0), [ctx, key]);
  const look = useLook((f) => {
    "worklet";
    return { opacity: f.actions, transform: [{ translateY: f.actionsY }] };
  });
  return (
    // what fades here leaves room for the object's name to wait over (its hold, `holdOf`)
    <Animated.View testID={testID} style={look} onLayout={(e) => ctx?.addRoom(key, e.nativeEvent.layout.height)}>
      {children}
    </Animated.View>
  );
}

/* ---------- the row's left: the avatar, «←», «×» ---------- */
export function HeaderAvatar({ initials, onPress, label, testID = "hdr-avatar" }: { initials: string; onPress?: () => void; label: string; testID?: string }) {
  const { c, name } = useTheme();
  const s = H.circle;
  const out = H.avatarRing + H.ringGap;
  // v2 «Корень вкладки»: the avatar 40 on the pastel lavender (palette A), its initials in the pastel's text (≥ 7:1)
  const lav = pastels[name].lav;
  const look = useLook((f) => {
    "worklet";
    return { transform: [{ scale: f.avatarScale }] };
  });
  const dot = useLook((f) => {
    "worklet";
    return { opacity: f.demoDot };
  });
  const body = (
    <Animated.View style={[{ width: s, height: s }, look]}>
      <View pointerEvents="none" style={{ position: "absolute", top: -out, left: -out, right: -out, bottom: -out, borderRadius: radius.round.avatar, borderWidth: H.avatarRing, borderColor: c.acc }} />
      <View style={{ width: s, height: s, borderRadius: radius.round.avatar, backgroundColor: lav.fill, alignItems: "center", justifyContent: "center" }}>
        <T v="caption" w="bold" style={{ color: lav.text }}>
          {initials}
        </T>
      </View>
      <DemoDotAt look={dot} />
    </Animated.View>
  );
  return onPress ? (
    <Press testID={testID} onPress={onPress} visibleHeight={s} accessibilityRole="button" accessibilityLabel={label}>
      {body}
    </Press>
  ) : (
    <View testID={testID}>{body}</View>
  );
}

/** the folded «Демо» dot on a corner of the left control (its look is the header's `demoDot`) */
function DemoDotAt({ look }: { look: ReturnType<typeof useAnimatedStyle> }) {
  const d = useDemo();
  if (!d.shown) return null;
  return (
    <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 0, right: 0 }, look]}>
      <DemoDot />
    </Animated.View>
  );
}

/** «←» 40 (VoiceOver «Назад: Клиенты»); with the folded «Демо» dot */
export function HeaderBack({ label, onPress, testID = "hdr-back" }: { label: string; onPress: () => void; testID?: string }) {
  const dot = useLook((f) => {
    "worklet";
    return { opacity: f.demoDot };
  });
  return <HeaderButton testID={testID} icon="arrowLeft" label={label} onPress={onPress} dot={<DemoDotAt look={dot} />} />;
}

/** the editor's «×» 40 (it asks first when something is not saved — the screen's `back` does) */
export function HeaderClose({ label, onPress, testID = "hdr-close" }: { label: string; onPress: () => void; testID?: string }) {
  return <HeaderButton testID={testID} icon="close" label={label} onPress={onPress} />;
}

/** a client's «⌄» 24 after the name (and in the folded row) */
function Chevron({ open, label, onPress, testID }: { open: boolean; label: string; onPress: () => void; testID?: string }) {
  const { c } = useTheme();
  const bound = useContext(HitBound);
  return (
    <Press testID={testID} onPress={onPress} hitBound={bound} visibleHeight={H.chevron} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }}>
      {/* the square 24 (`radius.filter`) on the cell tone (DS `.chev`); open — «⌃» */}
      <View style={{ width: H.chevron, height: H.chevron, borderRadius: radius.filter, backgroundColor: c.surf2, alignItems: "center", justifyContent: "center" }}>
        <Icon name={open ? "chevronUp" : "chevronDown"} s={size.iconSm} color={c.ink} />
      </View>
    </Press>
  );
}

/** the «⌄» 24 drawn inside a pressable title (План «Ноябрь ⌄»): the same square as `Chevron`, not a button of its own */
function ChevronMark({ open }: { open: boolean }) {
  const { c } = useTheme();
  return (
    <View style={{ width: H.chevron, height: H.chevron, borderRadius: radius.filter, backgroundColor: c.surf2, alignItems: "center", justifyContent: "center" }}>
      <Icon name={open ? "chevronUp" : "chevronDown"} s={size.iconSm} color={c.ink} />
    </View>
  );
}

/* ---------- the row ---------- */
/**
 * The pinned row: `bar` 52 (the open row's 48 + the 4 the big block starts under it). Left — `lead`; the middle — an object's
 * parent word with the «Демо» plate (fades 56–80) under the small title (comes in as it folds); an editor's title + state, always;
 * the right — the circles. Its plate (`ov` + the line) fades in as the header folds.
 */
export function HeaderBar({
  kind,
  lead,
  parent,
  mini,
  state,
  stateStatus,
  stateKeep = 1,
  chevron,
  right,
  titleRef,
  help,
  testID = "screen-head",
  onHeight,
}: {
  kind: HeaderKind;
  lead?: ReactNode;
  /** an object's «Клиенты» next to «←»: what «←» goes back to (a tap goes there too) */
  parent?: { label: string; onPress: () => void };
  /** the small title (17/700) */
  mini: string;
  /** an editor's row grows with a state of two lines (#5381): what it stands, for the page under it */
  onHeight?: (h: number) => void;
  /** the editor's state line 12/600 («Демо» joins it as a word): one line, its last parts give way first; with the phone's bigger
   *  text — up to two lines, the room for both held from the start (#5381) */
  state?: string;
  stateKeep?: number;
  /** #4589: the status the state line starts with — its icon in the tone before the line */
  stateStatus?: StateStatus;
  chevron?: { open: boolean; label: string; onPress: () => void };
  right?: ReactNode;
  /** the editor's «?» — right after its title (DS Б7) */
  help?: ReactNode;
  /** the editor's title is the screen's heading (a screen reader starts there) */
  titleRef?: Ref<ComponentRef<typeof View>>;
  testID?: string;
}) {
  const stage = useHeaderStage();
  const demo = useDemo();
  const kick = useLook((f) => {
    "worklet";
    return { opacity: f.kick };
  });
  const miniLook = useLook((f) => {
    "worklet";
    return { opacity: f.mini, transform: [{ translateY: f.miniY }] };
  });
  const editor = kind === "editor";
  const stateLine = [state, demo.shown ? demo.word : null].filter(Boolean).join(" · ");
  const { c } = useTheme();
  // #5381: at the first line of a state that takes two, not between them
  const stateIcon = stateStatus && state ? (
    <View style={{ alignSelf: "flex-start", paddingTop: spaceHalf.tight }}>
      <Icon name={statusGlyph(stateStatus.status, stateStatus.draft)} s={size.iconXs} color={c.status[stateStatus.status].text} />
    </View>
  ) : null;
  // #5381: the row is as high whatever the state says — the fields under it do not jump when «сохранено 8:19» becomes «на телефоне» —
  // and the line never leaves its column between «×» and «⋯». One line of whole parts: the ones that must be read (the status word,
  // «изменена после отправки») stand first with the icon; each next one («на телефоне», the hour, «Демо») is shown whole or not at
  // all — a part that has no room goes to a second line that is not drawn (never a stub «Де…»). The phone's bigger text (DS §4.3):
  // two lines of running text, and the room for both is there from the start.
  const fontScale = useFontScale();
  const two = fontScale >= BIG_TEXT;
  const [stateRoom, setStateRoom] = useState(0);
  const [keptW, setKeptW] = useState(0);
  const lineH = Math.round(font.size.micro * font.lineHeight.body) * fontScale;
  const parts = stateLine ? stateLine.split(" · ") : [];
  const keep = Math.max(1, stateKeep);
  const kept = parts.slice(0, keep).join(" · ");
  // the status word (the line's first part, «Отправлена») in its tone, the rest («сохранено … · Демо») stays `mut` (design review #4589)
  const word = stateIcon ? parts[0]! : "";
  const toned = word ? <T v="micro" w="semibold" style={{ color: c.status[stateStatus!.status].text }}>{word}</T> : null;
  const stateWords = two ? (
    <>
      {stateIcon}
      <T v="micro" w="semibold" tone="mut" numberOfLines={STATE_LINES_BIG} style={{ flexShrink: 1, textAlign: "center" }}>
        {toned}
        {stateLine.slice(word.length)}
      </T>
    </>
  ) : (
    <>
      <View onLayout={(e) => setKeptW(e.nativeEvent.layout.width)} style={{ flexDirection: "row", alignItems: "center", gap: spaceHalf.tight, maxWidth: "100%", height: lineH }}>
        {stateStatus && state ? <Icon name={statusGlyph(stateStatus.status, stateStatus.draft)} s={size.iconXs} color={c.status[stateStatus.status].text} /> : null}
        <T v="micro" w="semibold" tone="mut" numberOfLines={1} style={{ flexShrink: 1 }}>
          {toned}
          {kept.slice(word.length)}
        </T>
      </View>
      <StateTail key={`${kept}|${fontScale}`} parts={parts.slice(keep)} room={stateRoom - Math.ceil(keptW)} />
    </>
  );
  const stateBox = two
    ? { flexDirection: "row" as const, alignItems: "flex-start" as const, justifyContent: "center" as const, alignSelf: "stretch" as const, gap: spaceHalf.tight, minHeight: STATE_LINES_BIG * lineH }
    : { flexDirection: "row" as const, flexWrap: "wrap" as const, alignContent: "flex-start" as const, justifyContent: "center" as const, alignSelf: "stretch" as const, height: lineH, overflow: "hidden" as const };
  return (
    <View testID={testID} onLayout={onHeight ? (e) => onHeight(e.nativeEvent.layout.height) : undefined} style={{ ...(editor ? { minHeight: H.bar } : { height: H.bar }), flexDirection: "row", alignItems: "center", gap: space[2] }}>
      {lead}
      <View style={{ flex: 1, minWidth: 0, ...(editor ? { minHeight: H.bar } : { height: H.bar }), justifyContent: "center" }}>
        {editor ? (
          <View style={{ alignItems: "center" }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: space[1], maxWidth: "100%" }}>
              <View ref={titleRef} role="heading" aria-level={1} tabIndex={-1} style={[{ flexShrink: 1 }, noRing]} testID="screen-title">
                <T v="heading" w="bold" numberOfLines={1}>
                  {mini}
                </T>
              </View>
              {help}
            </View>
            {stateLine ? (
              demo.shown ? (
                // #4639: the state line is inside the «Демо» button — VoiceOver hears it too, before the button's own words
                <Press testID="demo-badge" onPress={demo.go} accessibilityRole="button" accessibilityLabel={`${state ? `${state}. ` : ""}${demo.label}`} onLayout={(e) => setStateRoom(e.nativeEvent.layout.width)} style={stateBox}>
                  {stateWords}
                </Press>
              ) : (
                // the whole line for a screen reader, whatever of it has no room
                <View testID="head-state" accessible accessibilityLabel={stateLine} onLayout={(e) => setStateRoom(e.nativeEvent.layout.width)} style={stateBox}>
                  {stateWords}
                </View>
              )
            ) : null}
          </View>
        ) : (
          <>
            {parent ? (
              <Animated.View pointerEvents={stage > 0 ? "none" : "box-none"} style={[{ position: "absolute", left: 0, right: 0, flexDirection: "row", alignItems: "center", gap: space[2] }, kick]}>
                <Press testID="hdr-parent" onPress={parent.onPress} accessibilityRole="link" accessibilityLabel={parent.label} containerStyle={{ flexShrink: 1 }} style={{ minHeight: size.hitMin, justifyContent: "center" }}>
                  <T v="body" w="semibold" tone="mut" numberOfLines={1}>
                    {parent.label}
                  </T>
                </Press>
                {/* #5230: a root with a way back (the calendar from «Ещё») has its plate in the big block's small line — one, not two */}
                {kind === "root" ? null : <DemoPlate />}
              </Animated.View>
            ) : null}
            <Animated.View
              pointerEvents={stage > 0 ? "box-none" : "none"}
              accessibilityElementsHidden={stage === 0}
              importantForAccessibility={stage === 0 ? "no-hide-descendants" : "auto"}
              style={[{ flexDirection: "row", alignItems: "center", gap: space[2] }, miniLook]}
            >
              <T v="heading" w="bold" numberOfLines={1} style={{ flexShrink: 1 }}>
                {miniParts(kind, mini)}
              </T>
              {chevron ? <Chevron testID="hdr-bar-expand" open={chevron.open} label={chevron.label} onPress={chevron.onPress} /> : null}
            </Animated.View>
          </>
        )}
      </View>
      {right ? <View style={{ flexDirection: "row", alignItems: "center", gap: space[2], flexShrink: 0 }}>{right}</View> : null}
    </View>
  );
}

/** a root's small title «Сегодня, 20 нояб.»: what it is in `ink`, the date after the comma `mut` 600 (DS frame 3) */
function miniParts(kind: HeaderKind, mini: string): ReactNode {
  const at = kind === "root" ? mini.indexOf(", ") : -1;
  if (at <= 0) return mini;
  return (
    <>
      {mini.slice(0, at + 2)}
      <T v="heading" w="semibold" tone="mut">
        {mini.slice(at + 2)}
      </T>
    </>
  );
}

/**
 * The parts of an editor's state after the ones that must be read («· на телефоне», «· Демо»), in the room left on the line: each whole
 * while it fits; the first that does not is cut with «…» when a readable piece of it fits (`STATE_STUB_EM`), else it is not drawn; the
 * ones after it are not drawn. Their own widths are measured as they lie (a part with no room lies on a line below, cut away by the
 * box), so nothing is drawn twice.
 */
function StateTail({ parts, room }: { parts: readonly string[]; room: number }) {
  const [nat, setNat] = useState<Readonly<Record<string, number>>>({});
  // whole points, the widths up and the room down: a layout hands out parts of a point, and the sum must not go over the line
  let left = Math.floor(room) - 1;
  let cutAt = -1;
  for (const [n, x] of parts.entries()) {
    const w = nat[x];
    if (w === undefined || cutAt >= 0) break;
    if (Math.ceil(w) <= left) left -= Math.ceil(w);
    else cutAt = n;
  }
  const stub = font.size.micro * STATE_STUB_EM;
  return (
    <>
      {parts.map((x, n) => {
        const cut = n === cutAt && left >= stub;
        return (
          // (the web drops a plain space at the start of a text: this one does not break)
          <View key={x} style={cut ? { width: left } : undefined} onLayout={cut || nat[x] !== undefined ? undefined : (e) => { const w = e.nativeEvent.layout.width; setNat((m) => (m[x] === w ? m : { ...m, [x]: w })); }}>
            <T v="micro" w="semibold" tone="mut" numberOfLines={1}>
              {`\u00a0· ${x}`}
            </T>
          </View>
        );
      })}
    </>
  );
}

/**
 * The folded row's ground: `ov` with the hairline under it, fading in as the header folds (root 48–64, object 96–112; an editor —
 * as soon as the page goes under it). The Screen lays it behind the pinned row, the whole width.
 */
export function HeaderPlate({ top, testID = "screen-head-plate" }: { top: number; testID?: string }) {
  const { c } = useTheme();
  const look = useLook((f) => {
    "worklet";
    return { opacity: f.plate };
  });
  // v2 «свёрнутая строка»: the screen's ground at 92 % (`header.plateAlpha`) + the hairline; under it a blur, so the 8 % that shows
  // through is a haze, never words of the page that went under the row
  return (
    <Animated.View testID={testID} pointerEvents="none" style={[{ position: "absolute", top, bottom: 0, left: 0, right: 0, overflow: "hidden", borderBottomWidth: component.hairline, borderBottomColor: c.bd }, look]}>
      <BlurView intensity={c.blur * 3} tint={c.blurTint} style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0 }} />
      <View style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, backgroundColor: c.bg, opacity: H.plateAlpha }} />
    </Animated.View>
  );
}

/** #4593: marks beside a title that may wrap — the height of the title's first line (an invisible space), the marks centred on it */
function FirstLine({ children }: { children: ReactNode }) {
  const [lineH, setLineH] = useState(0);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space[2], minHeight: lineH || undefined }}>
      {/* the line's height, measured from an invisible space of the title's size (no copy of the words) */}
      <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={{ position: "absolute", opacity: 0 }} onLayout={(e) => setLineH(e.nativeEvent.layout.height)}>
        <T v="display" w="semibold">
          {" "}
        </T>
      </View>
      {children}
    </View>
  );
}

/* ---------- the big block ---------- */
/**
 * #5280: on the web, the widest drawn line of a wrapped name as a share of its block (the text node's range gives one rect per
 * line, in screen px — the scale cancels out in the share). iOS / Android give the lines to `onTextLayout`.
 */
function measureWeb(block: unknown, set: (share: number) => void) {
  if (Platform.OS !== "web" || !block) return;
  const node = block as HTMLElement;
  const words = document.createTreeWalker(node, NodeFilter.SHOW_TEXT).nextNode();
  if (!words) return;
  const range = document.createRange();
  range.selectNodeContents(words);
  const box = node.getBoundingClientRect();
  set(widestShare(Array.from(range.getClientRects(), (r) => r.right - box.left), box.width));
}

/** what the big title tells its header: may it be shown (#5377), and the empty tail of a wrapped name (#5280) */
type TitleFit = { ready: boolean; slack: number };

/**
 * Tells the header when the title may be shown (`measured`) and the tail to pull the marks over, before the paint — the title
 * never shows with the marks still in their old place. A layout that never comes (the box keeps its width) must not hide a name
 * for good: shown after `durSlow` anyway.
 */
function useTitleFit(key: string, measured: boolean, slack: number, onFit?: (fit: TitleFit) => void) {
  const [late, setLate] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setLate(key), motion.durSlow);
    return () => clearTimeout(timer);
  }, [key]);
  const ready = measured || late === key;
  useLayoutEffect(() => onFit?.({ ready, slack }), [ready, slack, onFit]);
}

/**
 * The title on one line, the same on every platform (DS: «сжимается до 22,5 по fitMinScale, потом «…»»; no `adjustsFontSizeToFit`):
 * its natural width is measured once in a wide box, then it is drawn (#4593: in up to 2 lines, 3 with a large system text — `fitLines`) scaled from its left (transform, as the fold's
 * scale) in the room it has; past `font.fitMinScale` it is cut with «…» at that scale. The room the title takes in the line is its
 * scaled width, so the «⌄» and the «?» stand right after it.
 */
export function FitTitle({ text, track, oneLine, onFit }: { text: string; track?: number; oneLine?: boolean; onFit?: (fit: TitleFit) => void }) {
  const [measured, setMeasured] = useState<FitMeasure>({ key: "", w: 0 });
  const [fit, setRoom] = useState<FitRoom>({ box: undefined, w: 0 });
  // measured again when the system text size changes while the screen is open (#2761: the old width put the name over the status)
  // and when the words change — in the same drawing (#3697: the measuring layer is keyed, so its layout comes again); the box keeps
  // its last width meanwhile, and its room counts only for the width it was laid out at
  const fontScale = useFontScale();
  const key = fitKey(text, fontScale);
  const nat = natFor(measured, key);
  const boxW = fitBoxWidth(measured, nat);
  const room = roomFor(fit, boxW);
  // #4593 (DS §12.12): an object's name — up to 2 lines at full size (3 with a large system text), then smaller down to
  // fitMinScale, then «…»; a root tab's title (`oneLine`, #5212) — one line: smaller, then «…», never a word broken in two
  const { lines, scale: s } = oneLine ? { lines: 1, scale: fitScale(nat, room) } : fitLines(nat, room, fontScale);
  const measuring = nat <= 0;
  const wrap = !measuring && lines > 1;
  // the wrapped block's own height (its lines at full size) — the box takes it times the scale, so what is under the title moves down
  const [wrapH, setWrapH] = useState(0);
  // #5280: the widest line's share of a wrapped block — what is left of the line «⌄» and «?» move over
  // measured for these words (`key`): until then the screen's title and its marks are not shown (#5377)
  const [widest, setWidest] = useState({ key: "", share: 1 });
  const share = widest.key === key ? widest.share : 1;
  const setShare = (v: number) => setWidest({ key, share: v });
  const block = useRef<ComponentRef<typeof View>>(null);
  const slack = wrap ? Math.max(0, Math.floor(room * (1 - share))) : 0;
  useTitleFit(key, fitReady(nat, room, wrap, widest.key === key), slack, onFit);
  return (
    <View
      onLayout={(e) => setRoom({ box: boxW, w: e.nativeEvent.layout.width })}
      style={{ flexShrink: 1, minWidth: 0, width: boxW, maxWidth: "100%", ...(wrap && wrapH > 0 ? { height: wrapH * s } : null) }}
    >
      {/* the line's height (a space: no second copy of the name for the tests and the screen reader) */}
      <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ opacity: 0 }}>
        <T v="display" w="semibold">
          {" "}
        </T>
      </View>
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          alignItems: "flex-start",
          width: measuring ? 10000 : wrap || s < 1 ? room / s : 10000,
          transform: [{ scale: s }],
          transformOrigin: "left center",
        }}
      >
        <View ref={block} key={key} onLayout={measuring ? (e) => setMeasured({ key, w: Math.ceil(e.nativeEvent.layout.width) + 1 }) : wrap ? (e) => { setWrapH(e.nativeEvent.layout.height); measureWeb(block.current, setShare); } : undefined} style={{ maxWidth: "100%" }}>
          <T v="display" w="semibold" numberOfLines={wrap ? lines : 1} style={{ letterSpacing: track }} onTextLayout={wrap && Platform.OS !== "web" ? (e) => setShare(widestShare(e.nativeEvent.lines.map((l) => l.width), room / s)) : undefined}>
            {text}
          </T>
        </View>
      </View>
    </View>
  );
}

/**
 * The big block 64 under the row (root, object): it goes up with the page — a root's after its first 16, an object's name after 56
 * (`titleY`, the hold); the title shrinks from its left and fades, the 13 line / the two lines fade first. It is cut at the pinned
 * row's bottom (`bigClip`): the clip window stays at the row's bottom while the block inside goes up, so nothing of it is drawn
 * over «←», the avatar or the small title — it goes UNDER the row (DS «уезжает под строку»). The title is the screen's heading
 * (`titleRef`, `screen-title`) — `FitTitle`: a root's on one line, an object's name up to two.
 */
export function HeaderBig({
  kind,
  title,
  titleRef,
  kicker: number,
  kickerOwner,
  kickerStatus,
  kickerPress,
  sub,
  expand,
  help,
  titlePress,
  trailing,
}: {
  kind: "root" | "object";
  title: string;
  titleRef?: Ref<ComponentRef<typeof View>>;
  kicker?: string;
  kickerOwner?: string;
  /** #4822: the object's status after the kind and number, in the same line (DS §12.13.0 п.2) */
  kickerStatus?: ReactNode;
  /** #5105 (the visit): the kind line's words lead to the parent record — «Выезд 1 из 2 ›» in the accent */
  kickerPress?: KickerPress;
  titlePress?: TitlePress;
  trailing?: ReactNode;
  sub?: { line1?: string; line2?: ReactNode };
  expand?: { open: boolean; onToggle: (open: boolean) => void; expandLabel: string; collapseLabel: string; testID?: string };
  /** the screen's «?» — right after the title it explains (DS Б7) */
  help?: ReactNode;
}) {
  const { c } = useTheme();
  const demo = useDemo();
  const parent = useHeaderParent();
  const kicker = kickerOwner && kickerOwner.trim() !== parent?.trim() ? [number, kickerOwner].filter(Boolean).join(" · ") : number;
  const kickLook = useLook((f) => {
    "worklet";
    return { opacity: f.kick };
  });
  // #5377: the title, its «⌄» and «?» show together once the title is measured (opacity only: nothing around them moves)
  // #5280: the empty tail of a wrapped name — «⌄» and «?» move left over it (a transform: the measured layout does not change)
  const [{ ready, slack }, setFit] = useState<TitleFit>({ ready: false, slack: 0 });
  const titleLook = useLook(
    (f) => {
      "worklet";
      return { opacity: ready ? f.title : 0, transform: [{ translateX: f.titleX }, { scale: f.titleScale }] };
    },
    [ready],
  );
  const subLook = useLook((f) => {
    "worklet";
    return { opacity: f.sub };
  });
  const trailLook = useLook((f) => {
    "worklet";
    return { opacity: f.title };
  });
  // the clip window goes down as the page goes up (it stays at the row's bottom); the block inside goes up by the same, less its hold
  const windowLook = useLook((_f, clip) => {
    "worklet";
    return { transform: [{ translateY: clip }] };
  });
  const blockLook = useLook((f, clip) => {
    "worklet";
    return { transform: [{ translateY: clip > 0 ? -clip + f.titleY : 0 }] };
  });
  const hold = kind === "root" ? H.root.hold : H.object.hold;
  // #5029: beside another control the «?»'s zone goes outward (44 − 18 − the 4 towards the neighbour = 22); this much of the line
  // is kept free right of it, so it covers no button of the next block (`next` — the gap to that block, or the page's margin)
  const helpRoom = (next: number) => Math.max(0, component.button.hit - component.help.visible - space[2] / 2 - next);
  const pull = slack > 0 ? { transform: [{ translateX: -slack }] } : null;
  const titleText = (
    <View ref={titleRef} role="heading" aria-level={1} aria-label={title} tabIndex={-1} style={[{ flexShrink: 1, minWidth: 0 }, noRing]} testID="screen-title">
      <FitTitle text={title} track={H.titleTrack} oneLine={kind === "root"} onFit={setFit} />
    </View>
  );
  const chevron = expand ? (
    <Chevron
      testID={expand.testID}
      open={expand.open}
      label={expand.open ? expand.collapseLabel : expand.expandLabel}
      onPress={() => expand.onToggle(!expand.open)}
    />
  ) : null;
  const body =
    kind === "root" ? (
      <View style={{ minHeight: H.big, justifyContent: "flex-end", paddingTop: spaceHalf.hair, paddingBottom: space[1] }}>
        {kicker || demo.shown ? (
          <Animated.View style={[{ flexDirection: "row", alignItems: "center", gap: space[2] }, kickLook]}>
            {kicker ? (
              <T v="caption" w="semibold" tone="mut" numberOfLines={1} style={{ flexShrink: 1 }}>
                {kicker}
              </T>
            ) : null}
            <DemoPlate />
          </Animated.View>
        ) : null}
        <View style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
          <Animated.View style={[{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: space[2], transformOrigin: "left top" }, titleLook]}>
            {titlePress ? (
              <Press
                testID={titlePress.testID}
                onPress={titlePress.onPress}
                accessibilityRole="button"
                accessibilityLabel={titlePress.label}
                accessibilityState={{ expanded: titlePress.open }}
                containerStyle={{ flexShrink: 1, minWidth: 0 }}
                style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}
              >
                {titleText}
                <ChevronMark open={titlePress.open} />
              </Press>
            ) : (
              titleText
            )}
            {/* #5029: after a pressable title with «⌄» the zone of «?» stops half-way to it */}
            {titlePress && help ? (
              <View style={{ marginRight: helpRoom(trailing ? space[2] : space[4]) }}>
                <HitBound.Provider value={{ left: space[2] / 2 }}>{help}</HitBound.Provider>
              </View>
            ) : (
              help
            )}
          </Animated.View>
          {trailing ? <Animated.View style={[{ flexDirection: "row", alignItems: "center", gap: space[2] }, trailLook]}>{trailing}</Animated.View> : null}
        </View>
      </View>
    ) : (
      <View style={{ minHeight: H.big, justifyContent: "flex-end", paddingTop: spaceHalf.hair, paddingBottom: space[1] }}>
        {/* #3850: «Работа · JOB-0006» over the name — a root's kicker line, fading as it does */}
        {kicker || kickerStatus ? (
          <Animated.View style={kickLook}>
            {/* #4822: «Смета · EST-0001 · ◷ Отправлена» — the kind, the number and the status in one line (no status line under the name) */}
            {/* #5305 №5: as high as the status's menu badge on every card — a pressable status (client, lead) does not move the name down */}
            <View testID="screen-head-kicker-line" style={{ flexDirection: "row", alignItems: "center", columnGap: space[1], flexWrap: "wrap", minHeight: kickerStatus ? component.statusPill.hMenu : undefined }}>
              {kicker ? (
                <View testID="screen-head-kicker" style={{ flexShrink: 1 }}>
                  {kickerPress ? (
                    <Press testID={kickerPress.testID} onPress={kickerPress.onPress} accessibilityRole="link" accessibilityLabel={kickerPress.label} visibleHeight={component.help.visible} style={{ flexDirection: "row", alignItems: "center", gap: spaceHalf.hair }}>
                      <T v="caption" w="semibold" style={{ color: c.accText }} numberOfLines={1}>
                        {kicker}
                      </T>
                      <Icon name="chevronRight" s={size.iconXs} color={c.accText} />
                    </Press>
                  ) : (
                    <T v="caption" w="semibold" tone="mut" numberOfLines={1}>
                      {kicker}
                    </T>
                  )}
                </View>
              ) : null}
              {/* «· статус» wraps as one piece — a second line never starts with «·» (design review п.8) */}
              {kickerStatus ? (
                <View style={{ flexDirection: "row", alignItems: "center", columnGap: space[1], maxWidth: "100%" }}>
                  {kicker ? (
                    <T v="caption" w="semibold" tone="mut">
                      ·
                    </T>
                  ) : null}
                  {kickerStatus}
                </View>
              ) : null}
            </View>
          </Animated.View>
        ) : null}
        <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
        {/* the name keeps its room first (up to two thirds of the line); the two lines take what is left and cut with «…»;
            with no two lines the name has the whole line (e2e 457: «Настройки приложения» was cut at 66 % on 390) */}
        {/* #4593: a wrapped name keeps «⌄» and «?» on its FIRST line (centred on it), the same place as with one line (design review) */}
        <Animated.View style={[{ flexDirection: "row", alignItems: "flex-start", gap: space[2], flexShrink: 0, maxWidth: sub && (sub.line1 || sub.line2) ? "66%" : "100%", transformOrigin: "left center" }, titleLook]}>
          {titleText}
          {/* #5029: both — each zone stops in the middle of the gap between them */}
          {chevron || help ? (
          <View style={[{ flexDirection: "row" }, pull]}>
          {chevron && help ? (
            <FirstLine>
              <HitBound.Provider value={{ right: space[2] / 2 }}>{chevron}</HitBound.Provider>
              <View style={{ marginRight: helpRoom(sub && (sub.line1 || sub.line2) ? space[3] : space[4]) }}>
                <HitBound.Provider value={{ left: space[2] / 2 }}>{help}</HitBound.Provider>
              </View>
            </FirstLine>
          ) : <FirstLine>{chevron}{help}</FirstLine>}
          </View>
          ) : null}
        </Animated.View>
        {sub && (sub.line1 || sub.line2) ? (
          <Animated.View style={[{ flex: 1, flexDirection: "row", alignItems: "center", gap: space[3], minWidth: 0 }, subLook]}>
            {/* v2 `.vb`: the rule 1 × 40 in `off` — it is seen (the hairline `bd` was not: «нет разделения») */}
            <View testID="screen-head-rule" style={{ width: component.hairline, height: H.rule, backgroundColor: c.off }} />
            <View style={{ minWidth: 0, flexShrink: 1, overflow: "hidden", gap: spaceHalf.hair }}>
              {sub.line1 ? (
                <T v="body" w="semibold" numberOfLines={1}>
                  {sub.line1}
                </T>
              ) : null}
              {typeof sub.line2 === "string" ? (
                <T v="caption" w="medium" tone="mut" numberOfLines={1}>
                  {sub.line2}
                </T>
              ) : sub.line2 ? (
                <View style={{ flexDirection: "row", overflow: "hidden" }}>{sub.line2}</View>
              ) : null}
            </View>
          </Animated.View>
        ) : null}
        </View>
      </View>
    );
  // the window is taller than the block by the hold (and as much less below it): the held block is never cut at its own bottom
  return (
    // #5029: the clip cuts at the row's bottom only — sideways it reaches the page's edges, or a zone at the edge would be cut too
    <Animated.View testID="screen-head-big" pointerEvents="box-none" style={[{ overflow: "hidden", paddingBottom: hold, marginBottom: -hold, marginHorizontal: -space[4], paddingHorizontal: space[4] }, windowLook]}>
      <Animated.View pointerEvents="box-none" style={blockLook}>
        {body}
      </Animated.View>
    </Animated.View>
  );
}

/**
 * The status as the second line right of the rule (DS «Клиент · VIP / ◷ Активный»): the status's icon and its word, 13/500 in the
 * status's tone `status[x].text` — the same colour as the record's badge in a list (#3770, the founder 03.12: «статусы покрасить
 * надо везде»); no plate (rule 2: an icon and a word, never a colour alone). A tap — the office's status menu.
 */
export function HeadStatus({ status, icon, label, draft, onPress, testID }: { status: StatusName; icon?: IconKey; label: string; draft?: boolean; onPress?: () => void; testID?: string }) {
  const { c } = useTheme();
  // #3770: the status's own tone (as StatusPill in a list), not `mut` — the sum beside it stays quiet
  const tone = c.status[status].text;
  // #4822 (design review): in the kind line a grey `neutral` word beside the grey «Работа · JOB-0002» read as one grey line (#3770
  // «не увидел статус») — the neutral word is `ink` semibold, its icon keeps the status's tone
  const word = status === "neutral" ? { color: c.ink } : { color: tone };
  // #4589 (founder 17.12, #4586; DS §3.1 п.10): the pressable status wears the badge — 32, `radius.badge`, the field's thin frame, no fill;
  // the read-only one stays the icon and the word
  const line = (
    <View style={[{ flexDirection: "row", alignItems: "center", gap: space[1], minWidth: 0 }, onPress ? { minHeight: component.statusPill.hMenu, paddingLeft: component.statusPill.padL, paddingRight: component.statusPill.padR, borderRadius: radius.badge, borderWidth: component.hairline, borderColor: c.bdField } : null]}>
      <Icon name={icon ?? statusGlyph(status, draft)} s={size.iconXs} color={tone} />
      <T v="caption" w={status === "neutral" ? "semibold" : "medium"} numberOfLines={1} style={{ ...word, flexShrink: 1 }}>
        {label}
      </T>
      {/* #3023: a status that changes from here says so — «⌄» after its word (the founder did not see it could be changed) */}
      {onPress ? <Icon name="chevronDown" s={size.iconXs} color={tone} /> : null}
    </View>
  );
  return onPress ? (
    <Press testID={testID} onPress={onPress} visibleHeight={component.statusPill.hMenu} accessibilityRole="button" accessibilityLabel={label} containerStyle={{ alignSelf: "flex-start", maxWidth: "100%" }}>
      {line}
    </Press>
  ) : (
    <View testID={testID} accessibilityRole="text" accessibilityLabel={label} style={{ alignSelf: "flex-start", maxWidth: "100%" }}>
      {line}
    </View>
  );
}

/** the title takes focus only so a screen reader starts there — no ring (react-native-web passes outlineStyle through) */
const noRing = (Platform.OS === "web" ? { outlineStyle: "none" } : {}) as ViewStyle;

/* ---------- the sheet ---------- */
/**
 * A sheet's head (DS «Шторка»): the row 52 — the title 22/700 on the left (a 12 line under it), «×» 32 on the right; no «←», no
 * avatar (a sheet with a step back keeps its «‹» before the title). testIDs `sheet-title`, `sheet-close`.
 */
export function SheetHead({ title, sub, onClose, closeLabel, back, after }: { title?: string; sub?: string; /** none — no «×»: the sheet asks «Сохранить изменения?», the question has its own answers (DS Б1, #4034) */ onClose?: () => void; closeLabel: string; back?: { label: string; onPress: () => void }; /** right after the title («?» of the sheet, DS Б7) */ after?: ReactNode }) {
  const { c } = useTheme();
  const s = H.sheetClose;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space[2], minHeight: H.sheetRow }}>
      {back ? (
        <Press testID="sheet-back" onPress={back.onPress} visibleHeight={s} accessibilityRole="button" accessibilityLabel={back.label}>
          <View style={{ width: s, height: s, borderRadius: radius.iconButton, backgroundColor: c.surf2, alignItems: "center", justifyContent: "center" }}>
            <Icon name="chevronLeft" s={size.iconSm} color={c.ink} />
          </View>
        </Press>
      ) : null}
      {/* «?» right after the title, «×» stays on the right; a long title gives way, «?» stays by it */}
      <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: space[2] }}>
        <View testID="sheet-title" style={{ flexShrink: 1, minWidth: 0 }}>
          <T v="title" w="bold" numberOfLines={2}>
            {title ?? ""}
          </T>
          {sub ? (
            <T v="micro" tone="mut" numberOfLines={1}>
              {sub}
            </T>
          ) : null}
        </View>
        {after}
      </View>
      {onClose ? (
        <Press testID="sheet-close" onPress={onClose} visibleHeight={s} accessibilityRole="button" accessibilityLabel={closeLabel}>
          <View style={{ width: s, height: s, borderRadius: radius.iconButton, backgroundColor: c.surf2, alignItems: "center", justifyContent: "center" }}>
            <Icon name="close" s={size.iconSm} color={c.ink} />
          </View>
        </Press>
      ) : null}
    </View>
  );
}

/** the header held open (the showcase's template frames: the showcase's own scroll must not fold the samples) */
export function HeaderStill({ kind, children }: { kind: HeaderKind; children: ReactNode }) {
  const y = useSharedValue(0);
  return (
    <HeaderScroll y={y} kind={kind} reduce={false}>
      {children}
    </HeaderScroll>
  );
}
