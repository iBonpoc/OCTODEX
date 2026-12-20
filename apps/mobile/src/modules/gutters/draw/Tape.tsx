/**
 * A tape measure to pull (founder 09.11: «как рулетка, бегунком проматывать длину»). #1562 (founder 09.12, leader smena 28): the whole
 * inches are typed in the fields, the tape gives the fraction — a strip of ONE inch (one centimetre in metric) under a fixed centre: the
 * finger drags it between two stops, 0 and 1″ (no flick, no run past the inch); every division labelled in digits (1/16 … 15/16, in two
 * rows; millimetres 1 … 9); the division under the centre — a thin red line (the mark itself, nothing over the tape) and its label red
 * and bold, the whole length red at the foot. A tap on a division — the tape glides to it. PanResponder: the same on the phone, the
 * tablet and the web; VoiceOver and the keyboard step one mark. Our own code.
 */
import { useEffect, useRef, useState } from "react";
import { PanResponder, View, type LayoutChangeEvent } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import Svg, { Defs, Line, LinearGradient, Rect, Stop, Text as SvgText } from "react-native-svg";
import { component, drawing as dt, font, motion, radius, size, space, spaceHalf } from "@octo/design-tokens";
import { useNestedRadius } from "@/ui/nestedRadius";
import { haptics } from "@/ui/haptics";
import { clampIn, glideAt, pullIn, settleAt, fitsIn, sideClear, stopsOf, tapAt, textWidth, tickDue, tickFor, unitOf } from "./tapeMath";
import { useTheme } from "@/theme/ThemeProvider";
import { useSheetHold } from "@/ui/overlays";

/** the least px per mark (1/16″ or 1 mm; the token `tapeTick`, founder 13.11 #1315): a wider tape spreads one unit over its width (`tickFor`) */
const TICK = component.tapeTick;
/** tall enough for the marks, the two rows of fractions and the length at the foot, readable (founder 09.11) */
const H_FULL = size.hitMin * 3;
/** a short window (a phone of 667 pt with the number keyboard up): the strip is a little lower so the window's buttons stay above the keyboard (#1345) */
const H_SHORT = size.hitMin * 2.5;
/** #4033: the window gets the tape's value at most this often while the finger moves (ms); the red length under the centre moves at once */
const SEND_MS = 120;
/** a move shorter than this is a tap, not a drag (px) */
const MOVE_PX = space[1];
/** the share of the tape's width shaded at each side */
const FADE = 0.2;
/** the longest short mark (the half): the rows of labels start under it */
const HALF_H = 0.36;

/** one mark of a scale: its height (share of the tape), the whole length at it, bold */
export interface Mark {
  h: number;
  text?: string;
  bold?: boolean;
  /** the label of a division inside the unit, in digits (1/16 … 15/16, 1 … 9 mm), every one (#1562) */
  frac?: string;
  /** its row under the marks: 0 — the eighths (and the millimetres), 1 — the sixteenths between them, so neighbours never touch at 390 */
  row?: 0 | 1;
  /** ½ bigger */
  big?: boolean;
}
export type Scale = (k: number) => Mark;
/** the marks in one whole unit: 16 sixteenths of an inch, 10 millimetres of a centimetre */
export const SPAN = { sixteenths: 16, mm: 10 } as const;

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
/** a sixteenth in lowest terms, in digits as the length window writes them (#3918, founder 09.12 #3319 «Дробь вводится цифрами»): 2 → «1/8» */
export const sixteenthLabel = (k16: number): string => {
  const g = gcd(k16, 16);
  return `${k16 / g}/${16 / g}`;
};
/** the short marks inside an inch, 1/16″ apart: the half longest, then the quarters, the eighths, the sixteenths shortest; each labelled */
const short = (k: number): Mark => {
  const j = k % 16;
  return { h: j % 8 === 0 ? HALF_H : j % 4 === 0 ? 0.3 : j % 2 === 0 ? 0.24 : 0.16, frac: sixteenthLabel(j), row: j % 2 ? 1 : 0, big: j === 8 };
};
/**
 * 1/16″ (founder 11.11): every inch with the whole length «25′ 6″» (founder 09.11: «на рулетке видно 25 фит 6 инчей, потом тонкая
 * настройка»), the feet bold «26′», the fractions between them shorter; a mark is 1/16″
 */
export const SIXTEENTHS_SCALE: Scale = (k) =>
  k % 192 === 0 ? { h: 0.45, text: k ? `${k / 192}′` : undefined, bold: true } : k % 16 === 0 ? { h: 0.45, text: `${Math.floor(k / 192)}′ ${(k / 16) % 12}″` } : short(k);
/** inches alone: every inch numbered as it is (no feet) */
export const SIXTEENTHS_SCALE_IN: Scale = (k) => (k % 16 === 0 ? { h: 0.45, text: k ? `${k / 16}″` : undefined, bold: k % 192 === 0 } : short(k));
/** millimetres: every centimetre with the whole length «102 cm», every 10 cm bold «1.1 m»; the millimetres between numbered 1 … 9 (#1562) */
export const MM_SCALE: Scale = (k) =>
  k % 100 === 0
    ? { h: 0.45, text: k ? `${k / 1000} m` : undefined, bold: true }
    : k % 10 === 0
      ? { h: 0.45, text: `${k / 10} cm` }
      : { h: k % 5 === 0 ? 0.3 : 0.18, frac: String(k % 10), row: 0 };

/**
 * What stands under the tape's centre (founder 01.12.2026, #3319: «значения просто краснели и становились жирными»): the label of the
 * mark there — the length at a whole unit, the division's own («3/16», «7») between — drawn red and bold (`tape.value`); where it is
 * written: `frac` in its row under the mark, `text` at the tape's foot. Null: a mark with nothing to say (0).
 */
export const centreLabel = (m: Mark): { label: string; at: "frac" | "text" } | null => (m.text ? { label: m.text, at: "text" } : m.frac ? { label: m.frac, at: "frac" } : null);

export function Tape({ marks, onMarks, max, scale, span, readout, testID, label, short: low, centreTextOf, sides = false }: {
  /** #4033: the red length under the centre for a value in marks — the tape writes it itself while the finger moves (the window gets the
   *  value at most every `SEND_MS` and at the end, not at every mark) */
  centreTextOf?: (marks: number) => string;
  /** #3916: the whole lengths at the unit's two ends stay beside the red length (ft+in: «25′ 6″», founder 09.11) — only one that would
   *  touch it is left out; without — none (metric, design-review #3319 №3) */
  sides?: boolean;
  /** a short window: the lower strip (`H_SHORT`) */
  short?: boolean;
  /** the value in marks (1/16″ or mm) */
  marks: number;
  onMarks: (k: number) => void;
  max: number;
  scale: Scale;
  /** the marks in one whole unit (`SPAN`): the tape moves inside it */
  span: number;
  /** the value as the contractor reads it (VoiceOver, `data-value` on the web) */
  readout: string;
  testID: string;
  label: string;
}) {
  const { c } = useTheme();
  const nestField = useNestedRadius(radius.field); // DS §6.1а (#4045 п.49а): in the input window — by the window, 24 − 16 = 8
  const reduce = useReducedMotion();
  const H = low ? H_SHORT : H_FULL;
  const [w, setW] = useState(0);
  const tick = tickFor(w, span, TICK);
  const v = Math.round(marks);
  const now = useRef({ v, onMarks });
  now.current = { v, onMarks };
  // #4030: the tape is not made anew when the unit changes (its first frame drew no numbers) — the handlers read these here
  const live = useRef({ max, span, tick, w });
  live.current = { max, span, tick, w };
  /**
   * The unit the tape shows (its first mark): the one the value is in — kept while the tape itself moved the value (at the stop 1″ the
   * value is the next whole inch, the strip stays where it is); a value from the fields or another unit puts the strip at its own unit.
   */
  const base = useRef(unitOf(v, span));
  const mine = useRef<number | null>(null);
  const seen = useRef({ v, span });
  if (seen.current.v !== v || seen.current.span !== span) {
    if (v !== mine.current || seen.current.span !== span) base.current = unitOf(v, span);
    seen.current = { v, span };
  }
  const start = useRef(0);
  /** where the tape is while the finger holds it or it glides (between marks); null — at v */
  const [pos, setPos] = useState<number | null>(null);
  const posRef = useRef<number | null>(null);
  const place = (f: number | null) => {
    posRef.current = f;
    setPos(f);
  };
  /** where the finger touched (to tell a tap on a division from a drag) */
  const touch = useRef(0);
  const anim = useRef<number | null>(null);
  const stop = () => {
    if (anim.current !== null) cancelAnimationFrame(anim.current);
    anim.current = null;
  };
  useEffect(() => stop, []);
  // #4030: another unit — another scale: a running glide and a half-sent value are dropped, the tape stands on the new value at once
  useEffect(() => {
    stop();
    pending.current = null;
    place(null);
  }, [scale]); // eslint-disable-line react-hooks/exhaustive-deps -- the scale is a module constant per unit
  /** when the last tick was given (ms): a mark crossed gives one (#1315) */
  const lastTick = useRef(0);
  /** #4033: the mark the tape stands on now (ahead of the window's value while the finger moves), what is still to send, when it was sent */
  const shown = useRef(v);
  if (pos === null) shown.current = v;
  const pending = useRef<number | null>(null);
  const lastSent = useRef(0);
  const send = (n: number) => {
    pending.current = null;
    lastSent.current = Date.now();
    mine.current = n;
    if (n !== now.current.v) now.current.onMarks(n);
  };
  /** the value the tape stands on goes to the window now (the end of a drag or a glide, a step) */
  const flush = () => {
    if (pending.current !== null) send(pending.current);
  };
  const set = (k: number, at_once = false) => {
    const n = settleAt(k, live.current.max);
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
  const stops = () => stopsOf(base.current, live.current.span, live.current.max);
  /** a tap on a division: the tape glides to it (`motion.durBase`, eased out; reduce motion — at once) */
  const glide = (to: number) => {
    stop();
    const from = posRef.current ?? shown.current;
    if (reduce || from === to) {
      set(to, true);
      place(null);
      return;
    }
    let t0: number | null = null;
    const step = (t: number) => {
      if (t0 === null) t0 = t;
      const s = (t - t0) / motion.durBase;
      if (s >= 1) {
        anim.current = null;
        set(to, true);
        place(null);
        return;
      }
      const f = glideAt(from, to, s);
      place(f);
      set(f);
      anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  };
  const glideRef = useRef(glide);
  glideRef.current = glide;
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
        start.current = posRef.current ?? shown.current;
        touch.current = e.nativeEvent.locationX;
      },
      // the tape moves with the finger (dragged left, more of it comes out), held at the unit's two stops
      onPanResponderMove: (_, g) => {
        const { lo, hi } = stops();
        const f = pullIn(start.current, g.dx, live.current.tick, lo, hi);
        place(f);
        set(f);
      },
      // taken away (iOS: a scroll view around takes the touch): the tape settles on the mark it shows, it never stays between two (#2414)
      onPanResponderTerminate: () => {
        hold.current = false;
        set(posRef.current ?? shown.current, true);
        place(null);
      },
      onPanResponderRelease: (_, g) => {
        hold.current = false;
        const { lo, hi } = stops();
        // a tap, not a drag: on a division — the tape comes to it
        if (Math.abs(g.dx) < MOVE_PX) return glideRef.current(tapAt(start.current, touch.current - live.current.w / 2, live.current.tick, lo, hi));
        // let go: it stays on the nearest mark (no run on — the fraction is found by hand, #1562)
        set(pullIn(start.current, g.dx, live.current.tick, lo, hi), true);
        place(null);
      },
    }),
  ).current;

  const at = pos ?? v;
  const cx = w / 2;
  const centre = Math.round(at);
  // the red length's size, the larger one (it is `title` on a whole unit): a side label is measured against the widest it can be
  const centreFs = font.size.title;
  const centreStr = centreTextOf?.(centre);
  // the rows of the divisions' labels: under the longest short mark, the second a little lower (#1562: every division labelled, two rows at 390)
  const rowY = [H * HALF_H + font.size.heading + spaceHalf.hair, H * HALF_H + font.size.heading + font.size.caption + spaceHalf.tight + spaceHalf.hair];
  const footY = H - space[2];
  const near = tick * 1.5 + spaceHalf.hair;
  const drawn = [];
  for (let k = Math.max(0, base.current); k <= Math.min(max, base.current + span); k++) {
    const x = cx + (k - at) * tick;
    if (x < -tick || x > w + tick) continue;
    const m = scale(k);
    const on = k === centre;
    const close = Math.abs(k - at) * tick < near;
    // the division under the centre: its own mark red, thin as it is (founder 09.12: «тонкая красная линия по центру рулетки»; rule 2 — `tape.value`)
    drawn.push(<Line key={`m${k}`} x1={x} y1={0} x2={x} y2={H * m.h} stroke={on ? c.tape.value : c.ink} strokeWidth={m.bold ? dt.runW / 2 : component.hairline} />);
    // a label the edge would cut is not drawn at all (#4909 п.5: «9/16» → «9/»)
    const fsF = m.big ? font.size.heading : m.row ? font.size.micro : font.size.caption;
    if (m.frac && fitsIn(x, textWidth(m.frac, fsF), w)) {
      const fs = fsF;
      drawn.push(
        <SvgText
          key={`f${k}`}
          x={x}
          y={rowY[m.row ?? 0]}
          fontSize={fs}
          fontFamily={on || m.big ? font.families.bold : font.families.medium}
          fill={on ? c.tape.value : close ? c.mut : m.big ? c.ink : c.mut}
          textAnchor="middle"
        >
          {m.frac}
        </SvgText>,
      );
    }
    // the whole lengths at the unit's ends (ft+in, `sides`): where they do not touch the red length under the centre (#3916)
    const fs = m.bold ? font.size.title : font.size.heading;
    // at the edge the label moves inside to stand whole (#4909 п.10: «25′ 7″» was cut to «2»); `clear` is asked of where it stands
    const tx = m.text ? clampIn(x, textWidth(m.text, fs), w) : null;
    const clear = tx !== null && (!centreStr || (sides && m.text ? sideClear(tx - cx, textWidth(centreStr, centreFs), textWidth(m.text, fs), space[2]) : false));
    if (m.text && !on && clear && tx !== null) {
      drawn.push(
        <SvgText key={`t${k}`} x={tx} y={footY} fontSize={fs} fontFamily={m.bold ? font.families.bold : font.families.medium} fill={close ? c.mut : c.ink} textAnchor="middle">
          {m.text}
        </SvgText>,
      );
    }
  }
  // the whole length red and bold at the foot, right under the centre (rule 2 — `tape.value`, the tape only)
  const own = centreLabel(scale(centre));
  const foot = centreStr ?? (own?.at === "text" ? own.label : undefined);
  if (foot) {
    const m = scale(centre);
    drawn.push(
      <SvgText key="centre" x={cx} y={footY} fontSize={m.text && m.bold ? font.size.title : font.size.heading} fontFamily={font.families.bold} fill={c.tape.value} textAnchor="middle">
        {foot}
      </SvgText>,
    );
  }
  /** VoiceOver and the keyboard: one mark (ten with Page ↑ ↓), and they may leave the unit — the strip goes with the value */
  const nudge = (d: number) => {
    stop();
    const n = settleAt(shown.current + d, max);
    if (n < base.current || n > base.current + span) base.current = unitOf(n, span);
    set(n, true);
    place(null);
  };
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min: 1, max, now: v, text: readout }}
      // the web: the value as `data-value` too (RN Web drops aria-valuetext, #3319); `data-tick` — px per mark (it follows the width, #1562)
      {...({ dataSet: { value: readout, tick } } as object)}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => nudge(e.nativeEvent.actionName === "increment" ? 1 : -1)}
      onLayout={(e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width))}
      // the keyboard on a computer: ← → one mark, Page ↑ ↓ ten, Home / End the ends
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
      style={{ height: H, borderRadius: nestField, overflow: "hidden", backgroundColor: c.ov, borderWidth: component.hairline, borderColor: c.bd, ...({ userSelect: "none" } as object) }}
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
  );
}
