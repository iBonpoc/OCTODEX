/**
 * The painter (docs/specs/33-gutters-canvas.md П20.1): draws a Scene with react-native-svg, nothing else. Every element
 * is memoised on plain props, so moving one point redraws that line and its labels only. Colours: themes[t].drawing.part
 * (#5149, the founder 24.12: a gutter in its storey's colour, a downspout green, the storey is also the word «эт 2»), labels in ink on the overlay colour.
 * #5149: `transform` and `strokeDasharray` are never `undefined` here — react-native-svg on iOS does not take a removed one back
 * (the old turn or dashes stay on the node). No turn is «rotate(0 …)», no dashes are `NO_DASH`.
 */
import { memo } from "react";
import Svg, { G, Line, Path, Rect, Text as SvgText } from "react-native-svg";
import { drawing, font, radius, size as sizes } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { dsMarkPath, guardTicks, OUTLET } from "./dsMark";
import type { PartWork } from "./partKind";
import { capLabelAt, capZoneHalf, type Scene, type SceneCap, type SceneCorner, type SceneDs, type SceneLabel, type SceneRun } from "./scene";

const FS = font.size.caption;
const NO_DASH: number[] = [];

/** the dashes of what only comes off, on the plan and in the volume */
export const REMOVE_DASH = `${drawing.removeDash} ${drawing.removeGap}`;
const RunLine = memo(function RunLine({ r, color, halo, guard, old }: { r: SceneRun; color: string; halo: string; guard: string; /** the old gutter's colour («Замена») */ old: string }) {
  const w = r.selected ? drawing.runWSel : drawing.runW;
  const off = r.work === "remove";
  // the old gutter beside the new one, on the house's side (DS §19а «Замена»)
  const was = r.work === "replace" ? r.face.map((f, i) => { const p = i ? r.b : r.a; return `${2 * p[0] - f[0]} ${2 * p[1] - f[1]}`; }) : null;
  return (
    <G>
      {/* picked up whole (#4099): the picked halo grows by the lift's scale, as a lifted end or downspout grows (#1272) */}
      {r.selected || r.lifted ? <Line id={`halo-${r.id}`} x1={r.a[0]} y1={r.a[1]} x2={r.b[0]} y2={r.b[1]} stroke={halo} strokeWidth={(w + drawing.labelGap) * (r.lifted ? drawing.liftScale : 1)} strokeLinecap="round" /> : null}
      <Line x1={r.a[0]} y1={r.a[1]} x2={r.b[0]} y2={r.b[1]} stroke={color} strokeWidth={w} strokeLinecap={off ? "butt" : "round"} strokeDasharray={off ? REMOVE_DASH : NO_DASH} />
      {r.guard ? <Path id={`guard-${r.id}`} d={guardTicks(r.a, r.b, r.guard)} stroke={guard} strokeWidth={drawing.guardTickW} fill="none" /> : null}
      {was ? <Path id={`old-${r.id}`} d={`M${was[0]}L${was[1]}`} stroke={old} strokeWidth={drawing.removeW} strokeDasharray={REMOVE_DASH} fill="none" /> : null}
      {/* the face (founder 08.11): a thin dashed path on the side away from the house — a path, not a line (e2e counts lines) */}
      {/* just flipped (#3830 п.4): the face line in the ring's colour (`drawing.node`, no new colour), solid and as thick as the run — the eye finds the new side */}
      {/* nothing goes up where a gutter only comes off — it has no face */}
      {off ? null : <Path id={`face-${r.id}`} d={`M${r.face[0][0]} ${r.face[0][1]}L${r.face[1][0]} ${r.face[1][1]}`} stroke={r.flash ? halo : color} strokeWidth={r.flash ? drawing.runW : drawing.runW / 2} strokeDasharray={r.flash ? NO_DASH : `${drawing.runW} ${drawing.runW}`} fill="none" />}
    </G>
  );
});

/** a downspout's mark (spec 33 П20.8): the downspouts' colour with «D1» inside in the background's colour; a plain dot was missed.
 *  The shape is the downspout's kind (#4157, variant Б′, canvas/dsMark.ts): a rounded square or a disc, ribs — notches or teeth on its
 *  own edge. Picked: a thick outline in the ring's colour. e2e find it by `ds-<id>` (a square is no <circle>) */
export const DS_MARK_R = drawing.dsR + drawing.nodeR;
/** the knee of its elbows: out of the mark away from the house and round along the gutter; an offset — one step more. A wide mark («D9 · 20′», level on the
 *  screen) is left by its own edge */
function kneePath(d: SceneDs, r: number, tr: number): string {
  const [x0, y0] = d.at, [ix, iy] = d.out, [ax, ay] = d.along;
  const a = (-tr * Math.PI) / 180, sx = ix * Math.cos(a) - iy * Math.sin(a), sy = ix * Math.sin(a) + iy * Math.cos(a);
  // a mark that stands aside of its point (a corner is there): the knee goes from the mark, not from the corner
  const [mL, mR] = d.pill?.more ?? [0, 0], aside = Math.abs(sy) > Math.abs(sx) ? (mL < 0 ? -mL : mR < 0 ? mR : 0) : 0;
  const x = x0 + aside * Math.cos(a), y = y0 - aside * Math.sin(a);
  const half = r + Math.max(0, sx < 0 ? mL : mR);
  const reach = Math.min(half / (Math.abs(sx) || 1e-6), r / (Math.abs(sy) || 1e-6)), k = drawing.dsR;
  const pts: [number, number][] = [[x, y], [x + ix * (reach + k / 2), y + iy * (reach + k / 2)]];
  const step = (i: number, g: number) => { const p = pts[pts.length - 1]!; pts.push([p[0] + ix * k * i + ax * k * g, p[1] + iy * k * i + ay * k * g]); };
  step(0.6, 1);
  if (d.offsets) step(1, 0);
  return pts.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`).join("");
}
const DsMark = memo(function DsMark({ d, color, fill, word, halo, elbow, stripe, tr = 0 }: { d: SceneDs; elbow: string; /** its storey's colour, from the 2nd up: a stripe on each side (the founder 24.12) */ stripe?: string; color: string; fill: string; /** its number and length: `surf` — ≥ 4.5:1 on every storey (`bg` on the light storey 2 is 4.49) */ word: string; halo: string; /** the counter-turn of the words (#2988), degrees */ tr?: number }) {
  const [x, y] = d.at;
  // picked up (#1272): the mark itself is bigger; an outlet only (#4160) — the same shape, small, its «O1» a label beside it
  const r = (d.lifted ? DS_MARK_R * drawing.liftScale : DS_MARK_R) * (d.outlet ? OUTLET : 1);
  // #5149: with its length inside («D9 · 20′») the mark is wider and level on the screen, as the words in it
  const p = d.pill ?? (d.bare ? { more: [d.bare, d.bare] as [number, number], text: d.text } : undefined), tx = p ? x + (p.more[1] - p.more[0]) / 2 : x;
  // «D12» fills the small mark: written small, inside its edge
  const fs = !d.pill && d.text.length > 2 ? font.size.micro : FS;
  const off = d.work === "remove";
  const hollow = d.dim || off, edge = d.selected || d.dim || d.lifted, dash = off && !edge ? REMOVE_DASH : NO_DASH;
  return (
    <G id={`ds-${d.id}`}>
      {d.elbows + d.offsets ? <Path id={`elbow-${d.id}`} d={kneePath(d, r, tr)} stroke={elbow} strokeWidth={drawing.runW} strokeLinecap="round" strokeLinejoin="round" fill="none" /> : null}
      <Path id={`mark-${d.id}`} transform={`rotate(${p ? tr : 0} ${x} ${y})`} d={dsMarkPath(d.kind, x, y, r, d.alongX, p?.more)} fill={hollow ? fill : color} stroke={edge ? halo : off ? color : fill} strokeWidth={edge ? drawing.labelGap : drawing.runW / 2} strokeDasharray={dash} strokeLinejoin="round" />
      {stripe && !d.outlet ? [-1, 1].map((s) => {
        const u = x + s * (r + drawing.dsStripeGap + drawing.dsStripeW / 2) + (s < 0 ? -(p?.more[0] ?? 0) : p?.more[1] ?? 0);
        return <Path key={s} id={`stripe-${d.id}-${s}`} transform={`rotate(${p ? tr : 0} ${x} ${y})`} d={`M${u} ${y - r}V${y + r}`} stroke={hollow ? color : stripe} strokeWidth={drawing.dsStripeW} fill="none" />;
      }) : null}
      {/* «D1» inside (founder 08.11): the number, not an arrow */}
      {d.outlet ? null : <SvgText x={tx} y={y + fs * 0.35} fontSize={fs} fontFamily={font.families.semibold} fill={hollow ? color : word} textAnchor="middle" transform={`rotate(${tr} ${x} ${y})`}>
        {p?.text ?? d.text}
      </SvgText>}
    </G>
  );
});

/**
 * An end cap (#3443; founder 02.12, #3429: «эндкапы и даунспоты одинаково на чертеже обозначаются»; DS §19а, spec 77 §4.6; «Одна ДС» №4 —
 * variant А): a short bar ACROSS the gutter's end, as a closed end is drawn in a building drawing — `drawing.endCapLen` long, `endCapW`
 * thick, the storey's colour; «L» / «R» beyond the bar along the gutter, the storey's colour. A downspout is a square or a disc by its kind with its number (#4157),
 * a corner a diamond. Not a <circle> (e2e count the downspouts' circles). The finger's zone is the canvas's own (`hitMin` 44 round the end).
 */
export const CAP_HALF = drawing.dsR;
const CapMark = memo(function CapMark({ k, color, halo, tr = 0 }: { k: SceneCap; color: string; halo: string; tr?: number }) {
  const [x, y] = k.at;
  // picked up (#1272): the bar itself is bigger; a free end it can stick to has a dashed ring, a picked gutter's free end a ring (the handle, #504)
  const s = k.lifted ? drawing.liftScale : 1;
  const [nx, ny] = [-k.dir[1], k.dir[0]]; // across the gutter
  const ring = CAP_HALF + drawing.nodeR;
  // a ringed end (picked gutter's handle, lifted, a place to stick): the bar spans the ring in the ring's colour — on the picked gutter's
  // thick line of the same storey colour it was lost (design-review #3443); an open end has the ring only, so a cap still reads as a cap
  const ringed = !!(k.selected || k.lifted || k.target);
  const half = ringed ? ring * s : (drawing.endCapLen * s) / 2;
  const bar = ringed ? halo : color;
  const [lx, ly] = capLabelAt(k.at, k.dir, FS, s, ringed);
  const zone = capZoneHalf(FS, s, sizes.hitMin);
  return (
    <G id={k.id}>
      {k.lifted || k.target ? <Rect id={`${k.lifted ? "lift" : "target"}-${k.id}`} x={x - ring * s} y={y - ring * s} width={ring * s * 2} height={ring * s * 2} rx={radius.chip} fill="none" stroke={halo} strokeWidth={k.lifted ? drawing.labelGap : drawing.runW / 2} strokeDasharray={k.target ? `${drawing.runW} ${drawing.runW}` : NO_DASH} /> : null}
      {/* a picked gutter's free end is a handle (#504): a ring round the end — a rect, not a circle (e2e count circles) */}
      {k.selected ? <Rect id={`handle-${k.id}`} x={x - ring} y={y - ring} width={ring * 2} height={ring * 2} rx={radius.chip} fill="none" stroke={halo} strokeWidth={drawing.labelGap} /> : null}
      {/* the finger's zone, unseen («Одна ДС» №4, #3443): a square of at least `hitMin` 44 round the end with the letter inside — the
          mark's box is centred on the end (the canvas finds the end by distance, `FINGER` = hitMin / 2) */}
      <Rect id={`zone-${k.id}`} x={x - zone} y={y - zone} width={zone * 2} height={zone * 2} fill="none" stroke="none" />
      {/* a path, not a <line>: e2e count the gutters' lines */}
      <Path id={`bar-${k.id}`} d={`M${x - nx * half} ${y - ny * half}L${x + nx * half} ${y + ny * half}`} stroke={bar} strokeWidth={drawing.endCapW * s} strokeLinecap="round" fill="none" />
      <SvgText x={lx} y={ly + FS * 0.35} fontSize={FS} fontFamily={font.families.semibold} fill={color} textAnchor="middle" transform={`rotate(${tr} ${lx} ${ly})`}>
        {k.side}
      </SvgText>
    </G>
  );
});

/** the angle marked as in a drawing: a dash-dot arc across it (founder 12.11); its chip says the words and the degrees. Under the downspouts' marks: it crossed «D6» (#5149) */
const CornerArc = memo(function CornerArc({ id, arc, color }: { id: string; arc: NonNullable<SceneCorner["arc"]>; color: string }) {
  return <Path id={`arc-${id}`} d={`M${arc.from[0]} ${arc.from[1]}A${arc.r} ${arc.r} 0 0 ${arc.sweep} ${arc.to[0]} ${arc.to[1]}`} fill="none" stroke={color} strokeWidth={drawing.runW / 4} strokeDasharray={`${drawing.runW} ${drawing.runW / 2} ${drawing.runW / 4} ${drawing.runW / 2}`} />;
});

/** a corner: a diamond — filled inside, hollow outside (its chip says it in words) */
const CornerMark = memo(function CornerMark({ k, color, fill, halo }: { k: SceneCorner; color: string; fill: string; halo: string }) {
  const [x, y] = k.at;
  const r = drawing.dsR * (k.lifted ? drawing.liftScale : 1); // picked up (#1272): the mark itself is bigger
  const R = r * 2;
  return (
    <G id={k.id}>
      {k.lifted ? <Rect id={`lift-${k.id}`} x={x - R} y={y - R} width={R * 2} height={R * 2} rx={radius.chip} fill="none" stroke={halo} strokeWidth={drawing.labelGap} /> : null}
      {/* a splash guard (founder 09.11: seen on the drawing): a dashed square round the corner's mark */}
      {k.splash ? <Path id={`splash-${k.id}`} d={`M${x} ${y - R}L${x + R} ${y}L${x} ${y + R}L${x - R} ${y}Z`} fill="none" stroke={color} strokeWidth={drawing.runW / 2} strokeDasharray={`${drawing.runW} ${drawing.runW}`} /> : null}
      {/* a picked gutter's joint is a handle (#818): a ring round the mark, a rect like the caps' */}
      {k.handle ? <Rect id={`handle-${k.id}`} x={x - R} y={y - R} width={R * 2} height={R * 2} rx={radius.chip} fill="none" stroke={halo} strokeWidth={drawing.labelGap} /> : null}
      {/* the corner itself picked (#3066, #3071 design №7): a ROUND ring a step wider — «picked», not the square ring of a handle to drag
          (DS §15); a Rect rounded to a circle, never a <circle> (e2e count the downspouts' circles) */}
      {k.picked ? <Rect id={`picked-${k.id}`} x={x - R - drawing.labelGap} y={y - R - drawing.labelGap} width={(R + drawing.labelGap) * 2} height={(R + drawing.labelGap) * 2} rx={R + drawing.labelGap} fill="none" stroke={halo} strokeWidth={drawing.labelGap} /> : null}
      <Path d={`M${x} ${y - r}L${x + r} ${y}L${x} ${y + r}L${x - r} ${y}Z`} fill={k.kind === "in" ? color : fill} stroke={color} strokeWidth={drawing.runW / 2} />
    </G>
  );
});

const Label = memo(function Label({ l, bg, ink, tr = 0 }: { l: SceneLabel; bg: string; ink: string; tr?: number }) {
  const rows = l.rows ?? [l.text], fs = l.kind === "corner" ? font.size.micro : FS;
  // a turned canvas (#2988): the label turns back about its own middle — its words stay level on the screen
  return (
    <G id={`lbl-${l.id}`} transform={`rotate(${tr} ${l.x} ${l.y})`}>
      <Rect x={l.x - l.w / 2} y={l.y - l.h / 2} width={l.w} height={l.h} rx={radius.canvasLabel} fill={bg} />
      {/* a corner's degrees are small (founder 12.11: «маленькими буквами», #1275); a downspout's fittings — one under the other (#5149) */}
      {rows.map((row, i) => (
        <SvgText key={i} x={l.x} y={l.y + ((i + 0.5) / rows.length - 0.5) * l.h + fs * 0.35} fontSize={fs} fontFamily={font.families.medium} fill={ink} textAnchor="middle">
          {row}
        </SvgText>
      ))}
    </G>
  );
});

export const LABEL_FONT = FS;

export function SvgPainter({ scene, w, h, testID, pad = 0, turnDeg = 0 }: { scene: Scene; w: number; h: number; testID?: string; /** the drawing reaches this far past the canvas on each side (#2988: a turned canvas shows its corners) */ pad?: number; /** the canvas layer's turn, degrees: the words are turned back by it */ turnDeg?: number }) {
  const { c } = useTheme();
  const part = c.drawing.part, ofStory = (n: number) => c.drawing.story[n - 1] ?? c.drawing.story[0];
  const of = (color: string, x: { work: PartWork }) => (x.work === "remove" ? part.remove : color);
  const tr = turnDeg ? -turnDeg : 0;
  return (
    // the grid is not here (#1434): its own screen-sized layer under this one (GridLayer). With `pad` the sheet is bigger by it on every
    // side and its coordinates the same (the viewBox starts at −pad): a turned canvas has no empty corners
    <Svg width={w + 2 * pad} height={h + 2 * pad} viewBox={pad ? `${-pad} ${-pad} ${w + 2 * pad} ${h + 2 * pad}` : undefined} style={pad ? { position: "absolute", left: -pad, top: -pad } : undefined} testID={testID}>
      {scene.runs.map((r) => (
        <RunLine key={r.id} r={r} color={of(ofStory(r.story), r)} halo={c.drawing.node} guard={part.guard} old={part.remove} />
      ))}
      {scene.corners.map((k) => (k.arc ? <CornerArc key={k.id} id={k.id} arc={k.arc} color={of(part.fitting, k)} /> : null))}
      {/* the picked one last: its length lies over a neighbour's mark, not under it (#5234) */}
      {[...scene.ds].sort((a, b) => +a.selected - +b.selected).map((d) => (
        <DsMark key={d.id} d={d} color={of(d.outlet ? part.fitting : part.ds, d)} elbow={part.fitting} {...(d.story > 1 ? { stripe: ofStory(d.story) } : {})} fill={c.bg} word={c.surf} halo={c.drawing.node} tr={tr} />
      ))}
      {/* over the downspouts' marks: one put 2 ft from a corner hid the corner's diamond (#5149) */}
      {scene.corners.map((k) => (
        <CornerMark key={k.id} k={k} color={of(part.fitting, k)} fill={c.bg} halo={c.drawing.node} />
      ))}
      {scene.caps.map((k) => (
        <CapMark key={k.id} k={k} color={of(ofStory(k.story), k)} halo={c.drawing.node} tr={tr} />
      ))}
      {scene.labels.map((l) => (
        <Label key={l.id} l={l} bg={c.ov} ink={c.ink} tr={tr} />
      ))}
    </Svg>
  );
}
