/**
 * The painter (docs/specs/33-gutters-canvas.md П20.1): draws a Scene with react-native-svg, nothing else — the signs (canvas/signs.ts, DS §19а «Знаки чертежа», #5521) in the
 * screen's frame, so the group of them is turned back about the canvas's centre, and the words over them. Colours: themes[t].drawing (#5149: a gutter in its storey's
 * colour, a downspout green, the storey is also the word «эт 2»).
 * #5149: `transform` and `strokeDasharray` are never `undefined` here — react-native-svg on iOS does not take a removed one back
 * (the old turn or dashes stay on the node). No turn is «rotate(0 …)», no dashes are `NO_DASH`.
 */
import { memo } from "react";
import Svg, { G, Line, Path, Rect, Text as SvgText } from "react-native-svg";
import { component, drawing, drawSign as S, font, iconMeta, icons, radius, size as sizes, space, themes } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { dsMarkPath, dsRibsPath } from "./dsMark";
import type { PartWork } from "./partKind";
import { capZoneHalf, LABEL_ICON, type Scene, type SceneLabel } from "./scene";
import { HANDLE, ONE, type SignCap, type SignCorner, type SignDs, type SignHandle, type SignRun, signWay } from "./signs";
import { mix, pathOf, type Pt } from "./signShapes";

const FS = font.size.caption;
export const LABEL_FONT = FS;
const NO_DASH: number[] = [];
const CUT: number[] = [...S.cutDash];
/** half of the ring round a lifted end and of the square of a place to stick (#1272) */
export const DS_MARK_R = drawing.dsR + drawing.nodeR;
export const CAP_HALF = drawing.dsR;
const EDGE = 2 * drawing.edgeW;
/** the way of a handle: two arrow heads on a line, inside its square */
const PULL = "M-5 0H5M-2.8 -2.4L-5.2 0L-2.8 2.4M2.8 -2.4L5.2 0L2.8 2.4";

interface Look { bg: string; ink: string; node: string; guard: string; old: string; ds: string; fitting: string; /** over a photo (#3557): every line has an edge of the canvas's ground — it is seen over any roof */ photo: boolean }

/** the house's side: slant strokes to the house — the other side is the gutter's face (#5537, the founder 30.12: «Давай штрихи к дому»). The same strokes everywhere;
 *  over a photo — light on a dark edge in either theme, so one of the two stands out from any roof; on the canvas's own ground — its ink (a light stroke there is a double line) */
const House = memo(function House({ r, w, edge, look }: { r: SignRun; w: number; edge: number; look: Look }) {
  const d = pathOf(r.hatch) || "M0 0";
  return (
    <G>
      {/* just flipped (#3830 п.4): the new side of the house is lit for a moment in the ring's colour */}
      {r.src.flash ? <Path id={`flash-${r.id}`} d={`${pathOf([r.band])}Z`} fill={look.node} /> : null}
      <Path d={d} stroke={look.photo ? themes.dark.bg : look.bg} strokeOpacity={S.hatchDark} strokeWidth={w + edge} fill="none" />
      <Path id={`house-${r.id}`} d={d} stroke={look.photo ? themes.dark.ink : look.ink} strokeWidth={w} fill="none" />
    </G>
  );
});

const RunLine = memo(function RunLine({ r, near, color, look }: { r: SignRun; near: number; color: string; look: Look }) {
  const { src, a, b, w } = r, off = src.work === "remove", line = pathOf([[a, b]]), x = r.gone && pathOf(r.gone.crosses), guard = r.mesh && pathOf(r.mesh.ties);
  const held = src.selected || src.lifted, sign = src.sign && signWay(r, src.sign), frame = (src.sign === "guard" ? r.mesh?.w ?? 0 : 2 * mix(S.cross, near)) + 2 * S.pick + S.dsEdge;
  const pale = (what: "old" | "guard") => (src.signPale && src.sign !== what ? component.dimOpacity : 1);
  return (
    <G>
      {/* paths, not <line>: e2e count the gutters' lines */}
      {look.photo ? <Path id={`edge-${r.id}`} d={line} stroke={look.bg} strokeWidth={(held ? w + S.halo : w) + EDGE} strokeLinecap="round" fill="none" /> : null}
      {/* picked up whole (#4099): the halo grows by the lift's scale, as a lifted end grows (#1272) */}
      {held ? <Line id={`halo-${r.id}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={look.node} strokeWidth={(w + S.halo) * (src.lifted ? drawing.liftScale : 1)} strokeLinecap="round" /> : null}
      {/* its sign is picked (#5550): a frame round the sign, the sign itself as it is — on each gutter it was put on as one */}
      {sign ? (
        <G id={`picked-${src.sign}-${r.id}`}>
          <Path d={pathOf([sign])} stroke={look.node} strokeWidth={frame} strokeLinecap="round" fill="none" />
          <Path d={pathOf([sign])} stroke={look.bg} strokeWidth={frame - 2 * S.pick} strokeLinecap="round" fill="none" />
        </G>
      ) : null}
      {/* what only comes off: the thin line of the old one is the whole gutter */}
      <Line id={`run-${r.id}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={color} strokeWidth={off ? S.oldW : w} strokeLinecap={off ? "butt" : "round"} />
      {/* from the 2nd storey up — a double line: the colour is not the only sign */}
      {src.story > 1 && !off ? <Path id={`two-${r.id}`} d={line} stroke={look.bg} strokeWidth={S.run2Gap} fill="none" /> : null}
      {r.mesh && guard ? (
        <G id={`guard-${r.id}`} opacity={pale("guard")}>
          {look.photo ? <Path d={guard} stroke={look.bg} strokeWidth={EDGE} strokeLinecap="round" fill="none" /> : null}
          <Path d={guard} stroke={look.guard} strokeWidth={mix(S.meshW, near)} strokeLinecap="round" fill="none" />
          <Path d={pathOf(r.mesh.mid)} stroke={look.guard} strokeWidth={S.meshW[0]} strokeOpacity={near} fill="none" />
        </G>
      ) : null}
      {r.gone && x ? (
        <G id={`${off ? "off" : "old"}-${r.id}`} opacity={pale("old")}>
          {look.photo ? <Path d={(off ? "" : pathOf([r.gone.line])) + x} stroke={look.bg} strokeWidth={S.crossW + EDGE} strokeLinecap="round" fill="none" /> : null}
          {off ? null : <Path d={pathOf([r.gone.line])} stroke={look.old} strokeWidth={S.oldW} fill="none" />}
          <Path d={x} stroke={look.old} strokeWidth={S.crossW} strokeLinecap="round" fill="none" />
        </G>
      ) : null}
    </G>
  );
});

/** a corner: a bracket round it, the same inside and outside (#5550); an inside one's splash guard — a shield before it. Its box is centred on the corner (e2e and the eye find it by it) */
const CornerMark = memo(function CornerMark({ k, near, color, look }: { k: SignCorner; near: number; color: string; look: Look }) {
  const { src, at: [x, y] } = k, R = drawing.dsR * 2 * (src.lifted ? drawing.liftScale : 1), w = mix(S.cornerW, near), box = S.zone;
  return (
    <G id={k.id}>
      <Rect id={`zone-${k.id}`} x={x - box} y={y - box} width={box * 2} height={box * 2} fill="none" stroke="none" />
      {src.lifted ? <Rect id={`lift-${k.id}`} x={x - R} y={y - R} width={R * 2} height={R * 2} rx={radius.chip} fill="none" stroke={look.node} strokeWidth={drawing.labelGap} /> : null}
      {src.picked ? <Rect id={`picked-${k.id}`} x={x - box} y={y - box} width={box * 2} height={box * 2} rx={radius.badge} fill="none" stroke={look.node} strokeWidth={S.pick} /> : null}
      {!k.mark ? null : (
        <>
          {look.photo ? <Path d={pathOf([k.mark])} stroke={look.bg} strokeWidth={w + EDGE} strokeLinecap="round" strokeLinejoin="round" fill="none" /> : null}
          <Path id={`${src.kind === "in" ? "in" : "out"}-${k.id}`} d={pathOf([k.mark])} stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </>
      )}
      {k.shield ? (
        <G id={`splash-${k.id}`}>
          <Path d={`${pathOf([k.shield.q])}Z`} fill={look.bg} stroke={color} strokeWidth={mix(S.shieldW, near)} strokeLinejoin="round" />
          <Path d={pathOf(k.shield.ribs)} stroke={color} strokeWidth={S.dsRibW} strokeOpacity={near} fill="none" />
        </G>
      ) : null}
    </G>
  );
});

/** an end cap (#3443; founder 02.12, #3429): a short bar ACROSS the gutter's end, its storey's colour; «L» / «R» — a word beside it (signLabels.ts) */
const CapMark = memo(function CapMark({ k, color, look }: { k: SignCap; color: string; look: Look }) {
  const { src, at: [x, y] } = k, s = src.lifted ? drawing.liftScale : 1, ring = DS_MARK_R * s, zone = capZoneHalf(s, sizes.hitMin), bar = pathOf([k.bar]);
  return (
    <G id={k.id}>
      {/* picked up (#1272) — a ring; a free end the lifted one can stick to — a dashed one */}
      {src.lifted || src.target ? <Rect id={`${src.lifted ? "lift" : "target"}-${k.id}`} x={x - ring} y={y - ring} width={ring * 2} height={ring * 2} rx={radius.chip} fill="none" stroke={look.node} strokeWidth={src.lifted ? drawing.labelGap : drawing.runW / 2} strokeDasharray={src.target ? `${drawing.runW} ${drawing.runW}` : NO_DASH} /> : null}
      {/* the finger's zone, unseen («Одна ДС» №4, #3443): a square of at least `hitMin` 44 round the end — the mark's box is centred on the end */}
      <Rect id={`zone-${k.id}`} x={x - zone} y={y - zone} width={zone * 2} height={zone * 2} fill="none" stroke="none" />
      {look.photo ? <Path d={bar} stroke={look.bg} strokeWidth={S.capW + EDGE} strokeLinecap="round" fill="none" /> : null}
      <Path id={`bar-${k.id}`} d={bar} stroke={color} strokeWidth={S.capW * s} strokeLinecap="round" fill="none" />
    </G>
  );
});

/** a downspout's mark: a small square or disc by its kind (#4157), ribs inside; e2e find it by `ds-<id>`, `mark-<id>` */
const DsMark = memo(function DsMark({ d, color, look }: { d: SignDs; color: string; look: Look }) {
  const [x, y] = d.at, { src, size } = d, off = src.work === "remove", hollow = src.dim || off || src.outlet, dashed = off, ring = size + S.ring;
  return (
    <G id={`ds-${d.id}`}>
      {src.selected || src.lifted ? <Rect id={`ring-${d.id}`} x={x - ring / 2} y={y - ring / 2} width={ring} height={ring} rx={radius.checkbox} fill="none" stroke={look.node} strokeWidth={S.pick} /> : null}
      <Path id={`mark-${d.id}`} d={dsMarkPath(src.kind, x, y, size)} fill={hollow ? look.bg : color} stroke={src.dim ? look.node : hollow ? color : look.bg} strokeWidth={hollow ? S.shieldW[1] : S.dsEdge / 2} strokeDasharray={dashed ? CUT : NO_DASH} strokeLinejoin="round" />
      <Path id={`ribs-${d.id}`} d={dsRibsPath(src.kind, x, y, size) || "M0 0"} stroke={hollow ? color : look.bg} strokeWidth={S.dsRibW} fill="none" />
    </G>
  );
});

/** the end of a picked gutter is pulled by it (#504, #818): a square off the end — the finger does not cover what it pulls */
const Handle = memo(function Handle({ h, look }: { h: SignHandle; look: Look }) {
  const [x, y] = h.at;
  return (
    <G id={`handle-${h.id}`}>
      <Path d={pathOf([[h.from, h.at]])} stroke={look.node} strokeWidth={drawing.edgeW} fill="none" />
      <Rect x={x - HANDLE} y={y - HANDLE} width={HANDLE * 2} height={HANDLE * 2} rx={radius.canvasLabel} fill={look.node} stroke={look.bg} strokeWidth={drawing.edgeW} />
      <G transform={`translate(${x} ${y}) rotate(${h.deg})`}><Path d={PULL} stroke={look.bg} strokeWidth={drawing.edgeW} strokeLinecap="round" strokeLinejoin="round" fill="none" /></G>
    </G>
  );
});

const Label = memo(function Label({ l, plate, ink, tr = 0 }: { l: SceneLabel; plate: string; ink: string; tr?: number }) {
  const rows = l.rows ?? [l.text], own = (i: number) => !!l.own && i >= l.own.row && i < l.own.row + l.own.n;
  // a turned canvas (#2988): the label turns back about its own middle — its words stay level on the screen
  return (
    <G id={`lbl-${l.id}`} transform={`rotate(${tr} ${l.x} ${l.y})`}>
      {/* on the canvas's own ground (the grid does not run through the words); a plate — in the hand, off its sign, over a photo */}
      <Rect x={l.x - l.w / 2} y={l.y - l.h / 2} width={l.w} height={l.h} rx={radius.canvasLabel} fill={plate} />
      {rows.map((row, i) => (
        <SvgText key={i} x={own(i) ? l.x + l.own!.dx : l.align ? l.x + (l.align === "start" ? -1 : 1) * (l.w / 2 - space[1]) : l.x - (l.edit ? LABEL_ICON / 2 : 0)} y={l.y + ((i + 0.5) / rows.length - 0.5) * l.h + l.fs * 0.35} fontSize={l.fs} fontFamily={l.kind === "len" ? font.families.medium : font.families.semibold} fill={ink} textAnchor={own(i) ? "middle" : l.align ?? "middle"}>
          {row}
        </SvgText>
      ))}
      {l.edit ? <G transform={`translate(${l.x + l.w / 2 - space[1] - sizes.iconXs} ${l.y - sizes.iconXs / 2}) scale(${sizes.iconXs / 24})`}><Path d={icons.pencil} fill="none" stroke={ink} strokeWidth={iconMeta.stroke} /></G> : null}
    </G>
  );
});

export function SvgPainter({ scene, w, h, testID, pad = 0, turnDeg = 0, overPhoto = false }: { /** a photo lies under the drawing */ overPhoto?: boolean; scene: Scene; w: number; h: number; testID?: string; /** the drawing reaches this far past the canvas on each side (#2988: a turned canvas shows its corners) */ pad?: number; /** the canvas layer's turn, degrees: the signs and the words are turned back by it */ turnDeg?: number }) {
  const { c } = useTheme();
  const part = c.drawing.part, ofStory = (n: number) => c.drawing.story[n - 1] ?? c.drawing.story[0];
  const of = (color: string, x: { work: PartWork }) => (x.work === "remove" ? part.remove : color);
  const tr = turnDeg ? -turnDeg : 0, s = scene.signs;
  const look: Look = { bg: c.bg, ink: c.ink, node: c.drawing.node, guard: part.guard, old: part.remove, ds: part.ds, fitting: part.fitting, photo: overPhoto };
  const hatchW = mix(S.hatchW, s.nearHouse), hatchEdge = mix(S.hatchEdge, s.nearHouse);
  const inkOf = (l: SceneLabel) => (l.ink === "ds" ? part.ds : l.ink === "story" ? ofStory(l.story ?? 1) : c.ink);
  // the finger is the surface's: a mark under it goes last in the picture once it is picked, and a browser cancels the drag of a node that moved (e2e 5149)
  return (
    // the grid is not here (#1434): its own screen-sized layer under this one (GridLayer). With `pad` the sheet is bigger by it on every
    // side and its coordinates the same (the viewBox starts at −pad): a turned canvas has no empty corners
    <Svg width={w + 2 * pad} height={h + 2 * pad} viewBox={pad ? `${-pad} ${-pad} ${w + 2 * pad} ${h + 2 * pad}` : undefined} style={{ pointerEvents: "none", ...(pad ? { position: "absolute" as const, left: -pad, top: -pad } : {}) }} testID={testID}>
      <G transform={`rotate(${tr} ${w / 2} ${h / 2})`}>
        {s.runs.map((r) => <House key={r.id} r={r} w={hatchW} edge={hatchEdge} look={look} />)}
        {/* two downspouts nearer than a finger tells apart: one frame, its word «2 DS» */}
        {s.groups.map((g) => (g.one ? null : <Rect key={g.id} id={g.id} x={g.box.x0} y={g.box.y0} width={g.box.x1 - g.box.x0} height={g.box.y1 - g.box.y0} rx={radius.canvasLabel} fill={part.ds} fillOpacity={S.frameFill} stroke={part.ds} strokeWidth={S.frameW} />))}
        {s.runs.map((r) => <RunLine key={r.id} r={r} near={s.near} color={of(ofStory(r.src.story), r.src)} look={look} />)}
        {s.flow.length ? <Path id="flow" d={pathOf(s.flow)} stroke={c.ink} strokeWidth={drawing.edgeW} strokeLinecap="round" strokeLinejoin="round" fill="none" /> : null}
        {s.corners.map((k) => <CornerMark key={k.id} k={k} near={s.near} color={of(part.fitting, k.src)} look={look} />)}
        {s.caps.map((k) => <CapMark key={k.id} k={k} color={of(ofStory(k.src.story), k.src)} look={look} />)}
        {s.end ? <Rect id="ring-end" x={s.end.at[0] - s.end.half} y={s.end.at[1] - s.end.half} width={2 * s.end.half} height={2 * s.end.half} rx={radius.checkbox} fill="none" stroke={look.node} strokeWidth={S.pick} /> : null}
        {s.handles.map((x) => <Handle key={`${x.id}:${x.end}`} h={x} look={look} />)}
        {/* the picked one last: it lies over a neighbour's mark, not under it (#5234) */}
        {[...s.ds].sort((a, b) => +a.src.selected - +b.src.selected).map((d) => (d.hidden ? null : <DsMark key={d.id} d={d} color={of(d.src.outlet ? part.fitting : part.ds, d.src)} look={look} />))}
        {s.groups.map((g) => (g.one ? <Path key={g.id} id={g.id} d={dsMarkPath(g.of[0]!.src.kind, g.at[0], g.at[1], ONE * 2 - 1)} fill={part.ds} stroke={c.bg} strokeWidth={S.dsEdge / 2} /> : null))}
        {s.warns.map(({ id, at: [x, y] }) => (
          <G key={id} id={`warn-${id}`}>
            <Path d={`M${x} ${y - S.warn}L${x + S.warn} ${y + S.warn * 0.8}H${x - S.warn}Z`} fill={c.status.warn.text} stroke={c.bg} strokeWidth={S.dsEdge / 2} strokeLinejoin="round" />
            <Path d={`M${x} ${y - S.warn * 0.35}v${S.warn * 0.5}M${x} ${y + S.warn * 0.5}v0.6`} stroke={c.bg} strokeWidth={S.crossW} strokeLinecap="round" />
          </G>
        ))}
        {scene.labels.map((l) => (l.lead ? <Path key={l.id} id={`lead-${l.id}`} d={pathOf([l.lead])} stroke={inkOf(l)} strokeWidth={S.leadW} fill="none" /> : null))}
      </G>
      {scene.labels.map((l) => (
        <Label key={l.id} l={l} plate={overPhoto || l.plate ? c.ov : c.bg} ink={inkOf(l)} tr={tr} />
      ))}
    </Svg>
  );
}
