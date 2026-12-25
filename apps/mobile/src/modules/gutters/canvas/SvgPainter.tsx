/**
 * The painter (docs/specs/33-gutters-canvas.md П20.1): draws a Scene with react-native-svg, nothing else. Every element
 * is memoised on plain props, so moving one point redraws that line and its labels only. Colours: themes[t].drawing
 * (founder О3 — storeys by colour on the canvas only, always with «эт N»), labels in ink on the overlay colour.
 * #5149: `transform` and `strokeDasharray` are never `undefined` here — react-native-svg on iOS does not take a removed one back
 * (the old turn or dashes stay on the node). No turn is «rotate(0 …)», no dashes are `NO_DASH`.
 */
import { memo } from "react";
import Svg, { G, Line, Path, Rect, Text as SvgText } from "react-native-svg";
import { drawing, font, iconMeta, icons, radius, size as sizes, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { dsMarkPath, OUTLET } from "./dsMark";
import { capLabelAt, capZoneHalf, LABEL_ICON, type Scene, type SceneCap, type SceneCorner, type SceneDs, type SceneLabel, type SceneRun } from "./scene";

const FS = font.size.caption;
const NO_DASH: number[] = [];

const RunLine = memo(function RunLine({ r, color, halo, edge }: { r: SceneRun; color: string; halo: string; /** over a photo (#3557): an `edgeW` edge of the canvas's ground — the line or its edge is seen over any roof */ edge?: string }) {
  const w = r.selected ? drawing.runWSel : drawing.runW;
  return (
    <G>
      {/* a path, not a <line>: e2e count the gutters' lines */}
      {edge ? <Path id={`edge-${r.id}`} d={`M${r.a[0]} ${r.a[1]}L${r.b[0]} ${r.b[1]}`} stroke={edge} strokeWidth={(r.selected || r.lifted ? w + drawing.labelGap : w) + 2 * drawing.edgeW} strokeLinecap="round" fill="none" /> : null}
      {/* picked up whole (#4099): the picked halo grows by the lift's scale, as a lifted end or downspout grows (#1272) */}
      {r.selected || r.lifted ? <Line id={`halo-${r.id}`} x1={r.a[0]} y1={r.a[1]} x2={r.b[0]} y2={r.b[1]} stroke={halo} strokeWidth={(w + drawing.labelGap) * (r.lifted ? drawing.liftScale : 1)} strokeLinecap="round" /> : null}
      <Line x1={r.a[0]} y1={r.a[1]} x2={r.b[0]} y2={r.b[1]} stroke={color} strokeWidth={w} strokeLinecap="round" />
      {/* the face (founder 08.11): a thin dashed path on the side away from the house — a path, not a line (e2e counts lines) */}
      {/* just flipped (#3830 п.4): the face line in the ring's colour (`drawing.node`, no new colour), solid and as thick as the run — the eye finds the new side */}
      <Path id={`face-${r.id}`} d={`M${r.face[0][0]} ${r.face[0][1]}L${r.face[1][0]} ${r.face[1][1]}`} stroke={r.flash ? halo : color} strokeWidth={r.flash ? drawing.runW : drawing.runW / 2} strokeDasharray={r.flash ? NO_DASH : `${drawing.runW} ${drawing.runW}`} fill="none" />
    </G>
  );
});

/** a downspout's mark (spec 33 П20.8): its storey's colour with «D1» inside in the background's colour; a plain dot was missed.
 *  The shape is the downspout's kind (#4157, variant Б′, canvas/dsMark.ts): a rounded square or a disc, ribs — notches or teeth on its
 *  own edge. Picked: a thick outline in the ring's colour. e2e find it by `ds-<id>` (a square is no <circle>) */
export const DS_MARK_R = drawing.dsR + drawing.nodeR;
const DsMark = memo(function DsMark({ d, color, fill, halo, tr = 0 }: { d: SceneDs; color: string; fill: string; halo: string; /** the counter-turn of the words (#2988), degrees */ tr?: number }) {
  const [x, y] = d.at;
  // picked up (#1272): the mark itself is bigger; an outlet only (#4160) — the same shape, small, its «O1» a label beside it
  const r = (d.lifted ? DS_MARK_R * drawing.liftScale : DS_MARK_R) * (d.outlet ? OUTLET : 1);
  return (
    <G id={`ds-${d.id}`}>
      <Path id={`mark-${d.id}`} d={dsMarkPath(d.kind, x, y, r, d.alongX)} fill={d.dim ? fill : color} stroke={d.selected || d.dim || d.lifted ? halo : fill} strokeWidth={d.selected || d.dim || d.lifted ? drawing.labelGap : drawing.runW / 2} strokeLinejoin="round" />
      {/* «D1» inside (founder 08.11): the number, not an arrow */}
      {d.outlet ? null : <SvgText x={x} y={y + FS * 0.35} fontSize={FS} fontFamily={font.families.semibold} fill={d.dim ? color : fill} textAnchor="middle" transform={`rotate(${tr} ${x} ${y})`}>
        {d.text}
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
      {/* the angle marked as in a drawing: a dash-dot arc across it (founder 12.11); its chip says the words and the degrees */}
      {k.arc ? <Path id={`arc-${k.id}`} d={`M${k.arc.from[0]} ${k.arc.from[1]}A${k.arc.r} ${k.arc.r} 0 0 ${k.arc.sweep} ${k.arc.to[0]} ${k.arc.to[1]}`} fill="none" stroke={color} strokeWidth={drawing.runW / 4} strokeDasharray={`${drawing.runW} ${drawing.runW / 2} ${drawing.runW / 4} ${drawing.runW / 2}`} /> : null}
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
  // a turned canvas (#2988): the label turns back about its own middle — its words stay level on the screen
  return (
    <G id={`lbl-${l.id}`} transform={`rotate(${tr} ${l.x} ${l.y})`}>
      <Rect x={l.x - l.w / 2} y={l.y - l.h / 2} width={l.w} height={l.h} rx={radius.canvasLabel} fill={bg} />
      {/* a corner's degrees are small (founder 12.11: «маленькими буквами», #1275) */}
      <SvgText x={l.x - (l.edit ? LABEL_ICON / 2 : 0)} y={l.y + (l.kind === "corner" ? font.size.micro : FS) * 0.35} fontSize={l.kind === "corner" ? font.size.micro : FS} fontFamily={font.families.medium} fill={ink} textAnchor="middle">
        {l.text}
      </SvgText>
      {l.edit ? <G transform={`translate(${l.x + l.w / 2 - space[1] - sizes.iconXs} ${l.y - sizes.iconXs / 2}) scale(${sizes.iconXs / 24})`}><Path d={icons.pencil} fill="none" stroke={ink} strokeWidth={iconMeta.stroke} /></G> : null}
    </G>
  );
});

export const LABEL_FONT = FS;

export function SvgPainter({ scene, w, h, testID, pad = 0, turnDeg = 0, overPhoto = false }: { /** a photo lies under the drawing */ overPhoto?: boolean; scene: Scene; w: number; h: number; testID?: string; /** the drawing reaches this far past the canvas on each side (#2988: a turned canvas shows its corners) */ pad?: number; /** the canvas layer's turn, degrees: the words are turned back by it */ turnDeg?: number }) {
  const { c } = useTheme();
  const story = c.drawing.story;
  const tr = turnDeg ? -turnDeg : 0;
  return (
    // the grid is not here (#1434): its own screen-sized layer under this one (GridLayer). With `pad` the sheet is bigger by it on every
    // side and its coordinates the same (the viewBox starts at −pad): a turned canvas has no empty corners
    <Svg width={w + 2 * pad} height={h + 2 * pad} viewBox={pad ? `${-pad} ${-pad} ${w + 2 * pad} ${h + 2 * pad}` : undefined} style={pad ? { position: "absolute", left: -pad, top: -pad } : undefined} testID={testID}>
      {scene.runs.map((r) => (
        <RunLine key={r.id} r={r} color={story[r.story - 1]!} halo={c.drawing.node} edge={overPhoto ? c.bg : undefined} />
      ))}
      {scene.corners.map((k) => (
        <CornerMark key={k.id} k={k} color={c.drawing.node} fill={c.bg} halo={c.drawing.node} />
      ))}
      {scene.caps.map((k) => (
        <CapMark key={k.id} k={k} color={story[k.story - 1]!} halo={c.drawing.node} tr={tr} />
      ))}
      {scene.ds.map((d) => (
        <DsMark key={d.id} d={d} color={story[d.story - 1]!} fill={c.bg} halo={c.drawing.node} tr={tr} />
      ))}
      {scene.labels.map((l) => (
        <Label key={l.id} l={l} bg={c.ov} ink={c.ink} tr={tr} />
      ))}
    </Svg>
  );
}
