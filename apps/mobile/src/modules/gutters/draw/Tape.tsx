/**
 * A tape measure to pull (founder 09.11: «как рулетка, бегунком проматывать длину»; then his sample «tape pager»: drag
 * with inertia, it settles on the nearest mark under the line, arrows step one mark, the value big above). A strip of
 * marks under a fixed mark in the middle; the finger drags the tape, a flick keeps it running and slowing, then it
 * settles on a mark. The scale is given: 1/16″ marks (inches numbered, feet bold) or millimetres (centimetres numbered,
 * every 10 cm bold). Only the marks in sight are drawn (a 500′ tape is 48 000 marks). PanResponder: the same on the
 * phone, the tablet and the web; VoiceOver and the arrows step one mark. Our own code (the sample's has no licence).
 */
import { useEffect, useRef, useState } from "react";
import { PanResponder, View, type LayoutChangeEvent } from "react-native";
import Svg, { Defs, Line, LinearGradient, Rect, Stop, Text as SvgText } from "react-native-svg";
import { component, drawing as dt, font, radius, size, space, spaceHalf } from "@octo/design-tokens";
import { haptics } from "@/ui/haptics";
import { pullAt, settleAt, sideClear, textWidth, tickDue } from "./tapeMath";
import { useTheme } from "@/theme/ThemeProvider";
import { IconButton } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { RowView } from "@/ui/surfaces";
import { useSheetHold } from "@/ui/overlays";

/** px per mark (1/16″ or 1 mm): room for a fraction under each eighth, and wide enough for a finger to hit a mark — the tape is stretched over a real one
 *  (founder 13.11, #1315: «шаг больше… чуть растянутая, ничего страшного»; the token `tapeTick`) */
const TICK = component.tapeTick;
/** tall enough for the marks, the fractions under them and the length under the inch, readable (founder 09.11) */
const H_FULL = size.hitMin * 3;
/** a short window (a phone of 667 pt with the number keyboard up): the strip is a little lower so the window's buttons stay above the keyboard (#1345) */
const H_SHORT = size.hitMin * 2.5;
/** a flick: the share of speed kept per millisecond, and the speed (marks per ms) at which it settles */
const KEEP_PER_MS = 0.996;
const STOP = 0.002;
/** #4033: the window gets the tape's value at most this often while the finger moves (ms); the red length under the centre moves at once */
const SEND_MS = 120;
/** a move shorter than this is a tap, not a drag (px) */
const MOVE_PX = space[1];
/** labels this close to the centre go pale: a mark and a half each side — the red number under the centre reads at once */
const NEAR_PX = TICK * 1.5 + spaceHalf.hair;
/** a tap finds a number this many marks away at most */
const NEAR = 4;
/** the share of the tape's width shaded at each side */
const FADE = 0.2;
/** an arrow with nowhere to go */
const OFF = 0.35;

/** where a flick ends (marks): from `at` with `speed` marks/ms, slowing by KEEP_PER_MS each ms — the whole path */
export const coastEnd = (at: number, speed: number) => (Math.abs(speed) < STOP ? at : at + speed / -Math.log(KEEP_PER_MS));

/** one mark of a scale: its height (share of the tape), a number under it, bold */
export interface Mark {
  h: number;
  text?: string;
  bold?: boolean;
  /** a fraction under a short mark (⅛ … ⅞), ½ bigger */
  frac?: string;
  big?: boolean;
  /** a mark too narrow for a label of its own (1/16″, 1 mm): its label only when it stands under the centre (#3319) */
  sub?: string;
}
export type Scale = (k: number) => Mark;

/** the fractions of an inch at the eighths, in digits as the length window writes them («3/8», never «⅜» — one record in one window:
 *  #3918, founder 09.12 #3319 «Дробь вводится цифрами»); the sixteenths between carry none (too narrow) */
const EIGHTH = ["", "1/8", "1/4", "3/8", "1/2", "5/8", "3/4", "7/8"];
/** the short marks between two inches, 1/16″ apart: the half longest, then the quarters, the eighths, the sixteenths shortest */
const short = (k: number): Mark => ({ h: k % 8 === 0 ? 0.36 : k % 4 === 0 ? 0.3 : k % 2 === 0 ? 0.24 : 0.16, ...(k % 2 === 0 ? { frac: EIGHTH[(k % 16) / 2], big: k % 16 === 8 } : { sub: `${k % 16}/16` }) });
/**
 * 1/16″ (founder 11.11): every inch with the whole length «25′ 6″» (founder 09.11: «на рулетке видно 25 фит 6 инчей,
 * потом тонкая настройка»), the feet bold «26′», the fractions between them shorter; a mark is 1/16″
 */
export const SIXTEENTHS_SCALE: Scale = (k) =>
  k % 192 === 0
    ? { h: 0.45, text: k ? `${k / 192}′` : undefined, bold: true }
    : k % 16 === 0
      ? { h: 0.45, text: `${Math.floor(k / 192)}′ ${(k / 16) % 12}″` }
      : short(k);
/** inches alone: every inch numbered as it is (no feet) */
export const SIXTEENTHS_SCALE_IN: Scale = (k) => (k % 16 === 0 ? { h: 0.45, text: k ? `${k / 16}″` : undefined, bold: k % 192 === 0 } : short(k));
/** millimetres: every centimetre with the whole length «102 cm», every 10 cm bold «1.1 m», the millimetres between */
export const MM_SCALE: Scale = (k) =>
  k % 100 === 0 ? { h: 0.45, text: k ? `${k / 1000} m` : undefined, bold: true } : k % 10 === 0 ? { h: 0.45, text: `${k / 10} cm` } : { h: k % 5 === 0 ? 0.3 : 0.18, sub: `${k} mm` };

/**
 * What stands under the tape's centre (founder 01.12.2026, #3319: «не красная полосочка… значения просто краснели и становились
 * жирными»): the label of the mark there — the length at an inch, the fraction at an eighth, its own «3/16» or «1234 mm» at a mark
 * too narrow for one — drawn red and bold (`tape.value`); where it is written: `frac` under the mark, `text` at the tape's foot.
 * Null: a mark with nothing to say (0).
 */
export const centreLabel = (m: Mark): { label: string; at: "frac" | "text" } | null =>
  m.text ? { label: m.text, at: "text" } : m.frac ? { label: m.frac, at: "frac" } : m.sub ? { label: m.sub, at: "frac" } : null;

export function Tape({ marks, onMarks, max, scale, readout, testID, label, stepLabels, short, pill = true, centreText, centreTextOf, sides = false }: {
  /** #4033: the red length under the centre for a value in marks — the tape writes it itself while the finger moves (the window gets the
   *  value at most every `SEND_MS` and at the end, not at every mark); over `centreText` */
  centreTextOf?: (marks: number) => string;
  /** #3916: with `centreText`, the whole lengths at their marks stay beside it (ft+in: «25′ 6″» at every inch, founder 09.11) — only one
   *  that would touch the red length is left out; without — none (metric, design-review #3319 №3) */
  sides?: boolean;
  /** the yellow pill of the value under the tape; the length window has none (#3319 v3: the value is in the fields and red under the centre) */
  pill?: boolean;
  /** the red label under the centre says this instead of the mark's own (the metric length window: the whole «10 m 8 cm 5 mm», #3319 v3) */
  centreText?: string;
  /** a short window: the lower strip (`H_SHORT`) */
  short?: boolean;
  /** the value in marks (1/16″ or mm) */
  marks: number;
  onMarks: (k: number) => void;
  max: number;
  scale: Scale;
  /** the value as the contractor reads it, big above the tape */
  readout: string;
  testID: string;
  label: string;
  stepLabels: { less: string; more: string };
}) {
  const { c } = useTheme();
  const H = short ? H_SHORT : H_FULL;
  const [w, setW] = useState(0);
  const v = Math.round(marks);
  const now = useRef({ v, onMarks });
  now.current = { v, onMarks };
  // #4030: the tape is not made anew when the unit changes (its first frame drew no numbers) — the handlers read the scale's end here
  const maxRef = useRef(max);
  maxRef.current = max;
  const start = useRef(0);
  /** where the tape is while the finger holds it or it runs on (between marks, past the ends with give); null — at v */
  const [pos, setPos] = useState<number | null>(null);
  /** where the finger touched (to tell a tap on a number from a drag) */
  const touch = useRef(0);
  const fling = useRef<number | null>(null);
  const stop = () => {
    if (fling.current !== null) cancelAnimationFrame(fling.current);
    fling.current = null;
  };
  useEffect(() => stop, []);
  // #4030: another unit — another scale: a running flick and a half-sent value are dropped, the tape stands on the new value at once
  useEffect(() => {
    stop();
    pending.current = null;
    setPos(null);
  }, [scale]); // eslint-disable-line react-hooks/exhaustive-deps -- the scale is a module constant per unit
  /** when the last tick was given (ms): a mark crossed gives one, a flick over many does not buzz (#1315) */
  const lastTick = useRef(0);
  /** #4033: the mark the tape stands on now (ahead of the window's value while the finger moves), what is still to send, when it was sent */
  const shown = useRef(v);
  if (pos === null) shown.current = v;
  const pending = useRef<number | null>(null);
  const lastSent = useRef(0);
  const send = (n: number) => {
    pending.current = null;
    lastSent.current = Date.now();
    if (n !== now.current.v) now.current.onMarks(n);
  };
  /** the value the tape stands on goes to the window now (the end of a drag or a flick, a step) */
  const flush = () => {
    if (pending.current !== null) send(pending.current);
  };
  const set = (k: number, at_once = false) => {
    const n = settleAt(k, maxRef.current);
    if (n !== shown.current) {
      const t = Date.now();
      // every mark crossed is felt in the hand (DS §15.6: the value changes by steps → `selection`)
      if (tickDue(shown.current, n, lastTick.current, t)) {
        haptics.selection();
        lastTick.current = t;
      }
      shown.current = n;
      // #4033 (founder 09.12: «тормозит… телефон греется»): the whole window drew itself again at every mark crossed — now at most every
      // SEND_MS while the finger moves, and at once at the end
      if (at_once || t - lastSent.current >= SEND_MS) send(n);
      else pending.current = n;
    } else if (at_once) flush();
    return n;
  };
  // in a sheet: the tape keeps its finger — the sheet's swipe to close never takes it over (#714)
  const hold = useSheetHold();
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        hold.current = true;
        stop();
        start.current = now.current.v;
        touch.current = e.nativeEvent.locationX;
      },
      // the tape moves with the finger: dragged left, more of it comes out
      onPanResponderMove: (_, g) => {
        const f = pullAt(start.current, g.dx, TICK, maxRef.current);
        setPos(f);
        set(f);
      },
      // let go while moving: it runs on, slowing, and settles on the nearest mark (the sample's inertia)
      // taken away (iOS: a scroll view around takes the touch): the tape settles on the mark it shows, it never stays between two (#2414)
      onPanResponderTerminate: () => {
        hold.current = false;
        flush();
        setPos(null);
      },
      onPanResponderRelease: (_, g) => {
        hold.current = false;
        // a tap, not a drag: on a number — the tape comes to it (the sample's click on a page)
        if (Math.abs(g.dx) < MOVE_PX) {
          setPos(null);
          const k = start.current + (touch.current - widthRef.current / 2) / TICK;
          for (let d = 0; d <= NEAR; d++) for (const s of [Math.round(k) + d, Math.round(k) - d]) if (scaleRef.current(s).text) return set(s, true);
          return;
        }
        let at = Math.min(maxRef.current, Math.max(1, start.current - g.dx / TICK));
        let speed = -g.vx / TICK;
        let last: number | null = null;
        const step = (t: number) => {
          const ms = last === null ? 0 : t - last;
          last = t;
          at += speed * ms;
          speed *= Math.pow(KEEP_PER_MS, ms);
          const n = set(at);
          setPos(at);
          if (Math.abs(speed) < STOP || n <= 1 || n >= maxRef.current) {
            flush();
            setPos(null);
            return stop();
          }
          fling.current = requestAnimationFrame(step);
        };
        if (Math.abs(speed) >= STOP) {
          set(at);
          fling.current = requestAnimationFrame(step);
        } else {
          set(at, true);
          setPos(null);
        }
      },
    }),
  ).current;

  const widthRef = useRef(0);
  widthRef.current = w;
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const at = pos ?? v;
  const cx = w / 2;
  // the red length's size, the larger one (it is `title` on a whole inch): a side label is measured against the widest it can be
  const centreFs = font.size.title;
  const centreStr = centreTextOf ? centreTextOf(Math.round(at)) : centreText;
  const half = Math.ceil(cx / TICK) + 1;
  const drawn = [];
  // a sixteenth's own label under the centre («3/16») is wider than a mark: the eighths beside it step aside, never touch it (design-review #3319)
  const wide = !!scale(Math.round(at)).sub;
  for (let k = Math.max(0, Math.floor(at) - half); k <= Math.ceil(at) + half; k++) {
    const x = cx + (k - at) * TICK;
    const m = scale(k);
    // the label under the centre is red and bold (`tape.value`, below), its neighbours go pale (`mut`): it reads at once,
    // nothing is drawn over the tape (founder 01.12.2026, #3319; was a red line, #2412)
    const on = Math.abs(k - at) < 0.5;
    const near = Math.abs(k - at) * TICK < NEAR_PX;
    drawn.push(<Line key={`m${k}`} x1={x} y1={0} x2={x} y2={H * m.h} stroke={c.ink} strokeWidth={m.bold ? dt.runW / 2 : 1} />);
    // the fraction under its mark (a real tape: 1/8 1/4 3/8 1/2 … in digits, #3918; 1/2 bigger)
    if (m.frac && !on && !(wide && Math.abs(k - Math.round(at)) === 1)) {
      const fy = H * m.h + font.size.caption + spaceHalf.hair;
      drawn.push(
        <SvgText key={`f${k}`} x={x} y={fy} fontSize={m.big ? font.size.heading : font.size.caption} fontFamily={m.big ? font.families.bold : font.families.medium} fill={m.big && !near ? c.ink : c.mut} textAnchor="middle">
          {m.frac}
        </SvgText>,
      );
    }
    // the whole length under the centre (centreText): in metric no side labels — cut at the edges and bigger than the value (design-review
    // #3319 №3); in ft+in (`sides`) they stay where they do not touch the red length (#3916)
    const fs = m.bold ? font.size.title : font.size.heading;
    const clear = !centreStr || (sides && m.text ? sideClear(x - cx, textWidth(centreStr, centreFs), textWidth(m.text, fs), space[2]) : false);
    if (m.text && !on && clear) {
      drawn.push(
        <SvgText key={`t${k}`} x={x} y={H - space[2]} fontSize={fs} fontFamily={m.bold ? font.families.bold : font.families.medium} fill={near ? c.mut : c.ink} textAnchor="middle">
          {m.text}
        </SvgText>,
      );
    }
  }
  // the red bold number right under the centre (rule 2, the 5th exception — the tape only)
  const centre = Math.round(at);
  const own = centreLabel(scale(centre));
  const mid = centreStr ? { label: centreStr, at: "text" as const } : own;
  if (mid) {
    const m = scale(centre);
    const x = cx + (centre - at) * TICK;
    const y = mid.at === "text" ? H - space[2] : H * m.h + font.size.caption + spaceHalf.hair;
    const fs = mid.at === "text" ? (m.bold ? font.size.title : font.size.heading) : m.big ? font.size.heading : font.size.caption;
    drawn.push(
      <SvgText key="centre" x={x} y={y} fontSize={fs} fontFamily={font.families.bold} fill={c.tape.value} textAnchor="middle">
        {mid.label}
      </SvgText>,
    );
  }
  const nudge = (d: number) => {
    stop();
    set(shown.current + d, true);
  };
  return (
    <View style={{ gap: space[1] }}>
      <View
        testID={testID}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ min: 1, max, now: v, text: readout }}
        // the web: the value as `data-value` too (RN Web drops aria-valuetext; the length window has no pill to read it from, #3319)
        {...({ dataSet: { value: readout } } as object)}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => nudge(e.nativeEvent.actionName === "increment" ? 1 : -1)}
        onLayout={(e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width))}
        // the keyboard on a computer (the sample's): ← → one mark, Page ↑ ↓ ten, Home / End the ends
        focusable
        {...({
          tabIndex: 0,
          onKeyDown: (e: { key: string; preventDefault: () => void }) => {
            const by: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 };
            if (by[e.key] !== undefined) nudge(by[e.key]!);
            else if (e.key === "Home") nudge(1 - v);
            else if (e.key === "End") nudge(max - v);
            else return;
            e.preventDefault();
          },
        } as object)}
        // a drag with a mouse must not select the numbers (the web)
        style={{ height: H, borderRadius: radius.field, overflow: "hidden", backgroundColor: c.ov, borderWidth: component.hairline, borderColor: c.bd, ...({ userSelect: "none" } as object) }}
        {...pan.panHandlers}
      >
        {w > 0 ? (
          <Svg width={w} height={H} pointerEvents="none">
            <Defs>
              <LinearGradient id={`${testID}-fade`} x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor={c.ov} stopOpacity={1} />
                <Stop offset={FADE} stopColor={c.ov} stopOpacity={0} />
                <Stop offset={1 - FADE} stopColor={c.ov} stopOpacity={0} />
                <Stop offset="1" stopColor={c.ov} stopOpacity={1} />
              </LinearGradient>
            </Defs>
            {drawn}
            {/* the tape runs into the dark at both sides (the sample's shade) */}
            <Rect x={0} y={0} width={w} height={H} fill={`url(#${testID}-fade)`} />
          </Svg>
        ) : null}
      </View>
      {/* the value on the yellow pill right under the centre (the one place of `tape.mark*`); the steps ‹ › at the tape's two ends, away from it
          (design-review #3066 №17: «‹ 12′ 7″ ›» side by side read as three buttons next to «Применить»). The pill is a label, not a control:
          lower than a button (`controlSm`), no press, read as text (DS §3.4 п.2) */}
      <RowView style={{ alignItems: "center", justifyContent: "space-between", gap: space[2] }}>
        <View testID={`${testID}-less`} style={{ opacity: v <= 1 ? OFF : 1 }}><IconButton icon="chevronLeft" label={stepLabels.less} onPress={v <= 1 ? undefined : () => nudge(-1)} /></View>
        {pill ? (
          <View testID={`${testID}-value`} accessibilityRole="text" style={{ paddingHorizontal: space[3], minHeight: size.controlSm, borderRadius: radius.pill, backgroundColor: c.tape.markFill, alignItems: "center", justifyContent: "center" }}>
            <T v="button" tabular style={{ color: c.tape.markText }}>{readout}</T>
          </View>
        ) : null}
        <View testID={`${testID}-more`} style={{ opacity: v >= max ? OFF : 1 }}><IconButton icon="chevronRight" label={stepLabels.more} onPress={v >= max ? undefined : () => nudge(1)} /></View>
      </RowView>
    </View>
  );
}
