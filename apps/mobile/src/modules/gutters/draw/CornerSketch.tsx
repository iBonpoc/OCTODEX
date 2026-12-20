/**
 * The corner's own small drawing and its triangle (founder 08.11, docs/specs/33-gutters-canvas.md П20.15): the two
 * gutters from the corner — the back (the wall) solid, the face dashed, meeting on the miter — with both lengths on
 * each; and three tape lengths (along each gutter from the corner, and straight between the marks) that give the
 * angle between the walls.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, View } from "react-native";
import Svg, { G, Path, Rect, Text as SvgText } from "react-native-svg";
import { drawing as dt, font, radius, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { Button, StatusChip, TextField } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { RowView } from "@/ui/surfaces";
import { asFields, tapeIn } from "../canvas/attrs";
import { DENOM, fmtLen, fracLabel, type LenFormat } from "../canvas/format";
import { labelWidth } from "../canvas/labels";
import { degIn, lenFields, MARK_IN, measuredAngle, WAYS, type Len as TriLen, type Way } from "./triangleCount";
import { SelectField } from "@/ui/selectField";
import { angleArc, cutPoint } from "../canvas/cornerPlan";
import { houseSides, type CornerCutRun, type Drawing, type FoundCorner, type P } from "../geometry";

/**
 * The sketch (founder 09.11: «too small, the numbers overlap»): a scheme, not to scale — both gutters drawn the same
 * length from the corner at the real angle, as wide as the sheet; the wall solid, the face dashed, the cut line from
 * the corner to where the faces meet; on each gutter two labels in their own chips — «стена …» on the house side,
 * «лицевая …» beyond the face — and the gutter's letter (A, B) at its end, as in the triangle below.
 */
export function CornerSketch({ d, f, cut, w, angleDeg, fmt = "ftin" }: { d: Drawing; f: FoundCorner; cut: CornerCutRun[]; w: number; /** the angle between the walls, whole degrees: written at the arc */ angleDeg: number; /** the company's format of lengths (#1092) */ fmt?: LenFormat }) {
  const { c } = useTheme();
  const { t } = useI18n();
  const FS = font.size.caption;
  const H = Math.round(Math.min(w * 0.6, space[8] * 7)); // no chips on it now (#3078): less height, no empty band under it
  const geo = useMemo(() => {
    const sideOf = houseSides(d);
    // unit directions from the corner along each gutter, on the screen (y down)
    const legs = f.runs.map(({ id, end }) => {
      const r = d.runs.find((x) => x.id === id)!;
      const far: P = end ? r.a : r.b;
      const vx = far[0] - f.at[0], vy = -(far[1] - f.at[1]);
      const L = Math.hypot(vx, vy) || 1;
      return { id, u: [vx / L, vy / L] as [number, number], side: sideOf(r), lead: end ? 1 : 0 };
    });
    // the face side of each leg: away from the house (the run's right of a→b when the house is on its left)
    const off = space[6];
    const withN = legs.map((l) => {
      // the run's own a→b: from the corner when the corner is its start (end 0), towards it when it is its end
      const dir = l.lead ? ([-l.u[0], -l.u[1]] as [number, number]) : l.u;
      const right: [number, number] = [-dir[1], dir[0]];
      const s = l.side === "L" ? 1 : -1;
      return { ...l, n: [right[0] * s, right[1] * s] as [number, number] };
    });
    // a unit scheme first (corner at 0,0, legs of length 1), then fitted into the box with room for the labels
    const pts: [number, number][] = [[0, 0], ...withN.map((l) => l.u)];
    // room for the chips: a «лицевая 99′ 9 7/8″» chip wide at the sides, two chips high above and below
    // room for the chips (they run along their line): two chips' height and the letters
    // room for the gutters' numbers at the ends (#3078: the lengths are listed under the drawing, not on it)
    const padX = FS + space[2] + space[6];
    const padY = FS + space[2] + space[6];
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const k = Math.min((w - 2 * padX) / Math.max(0.3, Math.max(...xs) - Math.min(...xs)), (H - 2 * padY) / Math.max(0.3, Math.max(...ys) - Math.min(...ys)));
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    const S = (p: [number, number]): [number, number] => [w / 2 + (p[0] - cx) * k, H / 2 + (p[1] - cy) * k];
    const corner = S([0, 0]);
    const lines = withN.map((l) => ({ id: l.id, far: S(l.u), u: l.u, n: [l.n[0] * off, l.n[1] * off] as [number, number], nu: l.n }));
    const [a, b] = lines as [(typeof lines)[0], (typeof lines)[0]];
    const m = cutPoint(corner, { u: a.u, n: a.nu }, { u: b.u, n: b.nu }, off);
    const arc = angleArc(corner, a.u, b.u, space[6], FS * 1.5);
    return { corner, lines, m, arc };
  }, [d, f, w, H, t, FS]);
  const byId = new Map(cut.map((x) => [x.id, x]));
  const th = FS + space[2];
  const chip = (x: number, y: number, text: string, strong: boolean, key: string, deg = 0) => {
    const tw = labelWidth(text, FS, space[2]);
    return (
      <G key={key} transform={`rotate(${deg} ${x} ${y})`}>
        <Rect x={x - tw / 2} y={y - th / 2} width={tw} height={th} rx={Math.min(radius.badge, th / 2)} ry={Math.min(radius.badge, th / 2)} fill={c.ov} stroke={c.bd} strokeWidth={1} />
        <SvgText x={x} y={y + FS * 0.35} fontSize={FS} fontFamily={strong ? font.families.semibold : font.families.medium} fill={strong ? c.ink : c.mut} textAnchor="middle">{text}</SvgText>
      </G>
    );
  };
  return (
    <View testID="corner-sketch">
      <Svg width={w} height={H}>
        {/* the gutters as strips seen from above: the wall's line to the face's, from the corner to the cut */}
        {geo.lines.map((l) => (
          <Path key={`s${l.id}`} d={`M${geo.corner[0]} ${geo.corner[1]}L${l.far[0]} ${l.far[1]}L${l.far[0] + l.n[0]} ${l.far[1] + l.n[1]}L${geo.m[0]} ${geo.m[1]}Z`} fill={c.surf2} stroke="none" />
        ))}
        {geo.lines.map((l, i) => {
          const x = byId.get(l.id)!;
          // the labels stand clear of the lines: the wall's on the house side, the face's beyond the dashed face line
          return (
            <G key={l.id}>
              <Path d={`M${geo.corner[0]} ${geo.corner[1]}L${l.far[0]} ${l.far[1]}`} stroke={c.ink} strokeWidth={dt.runW} strokeLinecap="round" fill="none" />
              <Path d={`M${geo.m[0]} ${geo.m[1]}L${l.far[0] + l.n[0]} ${l.far[1] + l.n[1]}`} stroke={c.ink} strokeWidth={dt.runW / 2} strokeDasharray={`${dt.runW} ${dt.runW}`} fill="none" />
              {/* the gutter's number past its end, level (#3078, design review №15): its lengths are in «Раскрой» under the drawing, «Gutter N» */}
              {chip(l.far[0] + l.u[0] * (th / 2 + space[2]), l.far[1] + l.u[1] * (th / 2 + space[2]), String(d.runs.findIndex((r) => r.id === l.id) + 1), true, `n${i}`)}
            </G>
          );
        })}
        {/* the cut line (the miter): from the corner of the walls to where the faces meet — plain, in the ink */}
        <Path d={`M${geo.corner[0]} ${geo.corner[1]}L${geo.m[0]} ${geo.m[1]}`} stroke={c.ink} strokeWidth={dt.runW} strokeLinecap="round" fill="none" />
        {/* the angle between the walls: a dash-dot arc and its degrees (the same mark as on the canvas, #1275) */}
        {geo.arc ? (
          <>
            <Path d={`M${geo.arc.from[0]} ${geo.arc.from[1]}A${space[6]} ${space[6]} 0 0 ${geo.arc.sweep} ${geo.arc.to[0]} ${geo.arc.to[1]}`} stroke={c.mut} strokeWidth={dt.runW / 2} strokeDasharray={`${dt.runW * 2} ${dt.runW} ${dt.runW / 2} ${dt.runW}`} fill="none" />
            <SvgText x={geo.arc.label[0]} y={geo.arc.label[1] + FS * 0.35} fontSize={FS} fontFamily={font.families.semibold} fill={c.ink} textAnchor="middle">{`${angleDeg}°`}</SvgText>
          </>
        ) : null}
      </Svg>
    </View>
  );
}

/** a length typed in feet and inches, the fraction picked from a short menu (#3071, design review №14: fractions, as everywhere — not «0.125») */
const EIGHTHS16 = [0, 2, 4, 6, 8, 10, 12, 14] as const;
function Len({ label, value, onChange, testID }: { label: string; value: TriLen; onChange: (v: TriLen) => void; testID: string }) {
  const { t } = useI18n();
  const e16 = value.e16 ?? 0;
  const fr = (k: number) => (k === 0 ? "0" : fracLabel(k));
  const keys = (EIGHTHS16 as readonly number[]).includes(e16) ? [...EIGHTHS16] : [...EIGHTHS16, e16].sort((x, y) => x - y);
  return (
    <View testID={testID} style={{ gap: space[1] }}>
      <T v="caption" tone="mut">{label}</T>
      <RowView style={{ gap: space[2], alignItems: "center" }}>
        <View style={{ flex: 1 }}><TextField type="integer" value={value.ft} onChangeText={(ft) => onChange({ ...value, ft })} label={t("mod.gutters.attr.ft")} /></View>
        <T v="body" tone="mut">{t("mod.gutters.attr.ft")}</T>
        <View style={{ flex: 1 }}><TextField type="integer" value={value.inch} onChangeText={(inch) => onChange({ ...value, inch })} label={t("mod.gutters.attr.in")} /></View>
        <View style={{ flex: 1 }}><SelectField bare label={t("mod.gutters.attr.fracMoreA11y")} testID={`${testID}-frac`} items={keys.map((k) => ({ key: String(k), label: fr(k) }))} value={String(e16)} onChange={(k) => onChange({ ...value, e16: Number(k) })} /></View>
        <T v="body" tone="mut">{t("mod.gutters.attr.in")}</T>
      </RowView>
    </View>
  );
}

/**
 * «Угол по замеру» (spec 77 §4.1, #3442; founder 02.12: «как я его могу на объекте высчитать»): «Как мерили» — marks on the walls (by default:
 * L = 3 ft from the corner along each wall and the distance between the marks), three sides (3 ft along the walls by default — never the
 * whole gutters: between their far ends a tape does not reach, and an outside corner's diagonal runs through the house), or an angle finder.
 * An outside corner is measured from the extension of wall A — the window turns that into the angle between the walls (`measuredAngle`).
 */
export function CornerTriangle({ f, onAngle, bare }: { d?: Drawing; f: FoundCorner; onAngle: (deg: number) => void; /** spec 72 §4.5: inside its section — the section's title says it */ bare?: boolean }) {
  const { t } = useI18n();
  const outside = f.kind === "out";
  const [way, setWay] = useState<Way>("marks");
  const [L, setL] = useState<TriLen>(lenFields(MARK_IN));
  const [a, setA] = useState<TriLen>(lenFields(MARK_IN));
  const [b, setB] = useState<TriLen>(lenFields(MARK_IN));
  const [c3, setC] = useState<TriLen>({ ft: "", inch: "", e16: 0 });
  const [deg, setDeg] = useState("");
  const [res, setRes] = useState<number | null | "bad">(null);
  const inches = (x: TriLen) => tapeIn(x.ft, x.inch, x.e16);
  const key = () => JSON.stringify([way, outside, way === "marks" ? [L, c3] : way === "tri" ? [a, b, c3] : deg]);
  const counted = useRef<string | null>(null);
  const count = () => {
    counted.current = key();
    const th = measuredAngle(way === "finder" ? { way, outside, deg: degIn(deg) } : { way, outside, a: inches(way === "marks" ? L : a), b: inches(b), c: inches(c3) });
    if (th === null) return setRes("bad");
    setRes(th);
    onAngle(th);
  };
  // the keyboard put away after typing counts too (#696: the first tap on iPhone only hid the keyboard) — a fallback: only what was not
  // counted yet, so an angle set by hand («90°») after it is not overwritten
  const live = useRef(count);
  live.current = () => {
    const typed = way === "finder" ? /\d/.test(deg) : /\d/.test(c3.ft + c3.inch);
    if (typed && key() !== counted.current) count();
  };
  useEffect(() => {
    const sub = Keyboard.addListener("keyboardDidHide", () => live.current());
    return () => sub.remove();
  }, []);
  const pick = (w: Way) => { setWay(w); setRes(null); };
  const hint = way === "marks" ? (outside ? "mod.gutters.draw.triHintMarksOut" : "mod.gutters.draw.triHintMarks") : way === "tri" ? (outside ? "mod.gutters.draw.triHintTriOut" : "mod.gutters.draw.triHint") : "mod.gutters.draw.triHintFinder";
  return (
    <View testID="corner-triangle" style={{ gap: space[2] }}>
      {bare ? null : <T v="body" w="semibold">{t("mod.gutters.draw.triTitle")}</T>}
      <SelectField testID="tri-way" label={t("mod.gutters.draw.triWay")} items={WAYS.map((w) => ({ key: w, label: t(`mod.gutters.draw.triWay.${w}`) }))} value={way} onChange={pick} />
      <View testID="tri-hint"><T v="caption" tone="mut">{t(hint)}</T></View>
      {way === "marks" ? (
        <>
          <Len label={t("mod.gutters.draw.triL")} value={L} onChange={setL} testID="tri-l" />
          <Len label={t("mod.gutters.draw.triLc")} value={c3} onChange={setC} testID="tri-c" />
        </>
      ) : way === "tri" ? (
        <>
          <Len label={t("mod.gutters.draw.triA")} value={a} onChange={setA} testID="tri-a" />
          <Len label={t("mod.gutters.draw.triB")} value={b} onChange={setB} testID="tri-b" />
          <Len label={t("mod.gutters.draw.triC")} value={c3} onChange={setC} testID="tri-c" />
        </>
      ) : (
        <View testID="tri-deg"><TextField type="number" float value={deg} onChangeText={setDeg} label={t("mod.gutters.draw.triDeg")} suffix="°" /></View>
      )}
      <RowView style={{ gap: space[2], flexWrap: "wrap" }}>
        {/* secondary, not the accent (design-review #3066 №18, rule 2 «one accent»): the window's yellow is «Сохранить»; the on Splash guard is the switch's own `acc` (DS А5) */}
        <View testID="tri-count"><Button label={t("mod.gutters.draw.triCount")} size="sm" variant="secondary" onPress={count} /></View>
        <View testID="tri-90"><Button label={t("mod.gutters.draw.tri90")} size="sm" variant="secondary" onPress={() => { counted.current = key(); setRes(90); onAngle(90); }} /></View>
        {res === "bad" ? <View testID="tri-bad"><StatusChip status="warn" label={t("mod.gutters.draw.triBad")} soft /></View> : null}
        {typeof res === "number" ? <View testID="tri-result"><StatusChip status="ok" label={t("mod.gutters.draw.cutAngle", { deg: res })} soft /></View> : null}
      </RowView>
    </View>
  );
}
