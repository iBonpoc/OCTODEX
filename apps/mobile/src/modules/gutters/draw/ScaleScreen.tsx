/**
 * «Масштаб» — two points of a known length on the straightened sheet (spec 83 §5.1 п.3, §7 С2, С6; DS §19а «Чертёж по фото»; #3557 83-1б-2 C).
 * The sheet as the straightening made it (the photo through one perspective matrix, clipped to the sheet; a screenshot — the whole picture, `planArea`), `caption` hint over it, two handles — the
 * same ring as the corners' —, a line between them (`drawing.node`, an edge of `bg` outside: ≥ 3:1 on any photo); while a finger holds a handle the
 * loupe stands beside it: the photo ×`loupeZoom` with a cross, off the edge of the handle's zone by `loupeGap`, up and left, at the edge to the other
 * side; a mouse shows none (the wheel is the canvas's). «Ввести длину» opens the window of the length — the one a run has —, «Готово» in it puts the
 * plan under the drawing: its scale is `calibrate`'s, the length the person's. Two points too close → the words and the way out beside them (rule 33),
 * nothing is kept. Leaving with moved points asks «Выйти без сохранения?»; the plan stays without a scale, «Слои → Чертёж» sets it again.
 */
import { useMemo, useRef, useState } from "react";
import { Image, Platform, useWindowDimensions, View } from "react-native";
import Svg, { Line } from "react-native-svg";
import { router, useLocalSearchParams, useNavigation, type Href } from "expo-router";
import { drawing, radius, size, space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { Banner } from "@/ui/banner";
import { T } from "@/ui/primitives";
import { EditorScreen } from "@/ui/templates/EditorScreen";
import { moduleHref } from "../../registry";
import { gutterData, setUnderlay } from "../data";
import { straighten, type Pt } from "../canvas/underlay";
import { boxCorners, matrix4, photoToScreen, planArea, UNDERLAY_BOX } from "../canvas/underlayPlace";
import { defaultScalePoints, dragScalePoint, loupeAt, moveScalePoint, pointsTooClose, scaleFrom } from "../canvas/planScale";
import { liveUri } from "@/features/photoUri";
import { InputWindow } from "./InputWindow";
import { QuickLength } from "./LengthBody";
import { PlanHandle } from "./PlanHandle";
import { canvasBelow } from "./planBegin";
import { useKeptPlan } from "./useKeptPlan";

const MARGIN = size.hitMin / 2;

/** the photo as the straightened sheet, `k` px per inch of paper, its origin at (ox, oy) — one transform (the sheet and the loupe share it) */
function SheetImage({ uri, h, k, ox, oy }: { uri: string; h: Parameters<typeof photoToScreen>[0]; k: number; ox: number; oy: number }) {
  const m = matrix4(photoToScreen(h, 1, [0, 0], { k, ox, oy }));
  const style = { position: "absolute" as const, left: 0, top: 0, width: UNDERLAY_BOX, height: UNDERLAY_BOX, transformOrigin: "0px 0px", transform: [Platform.OS === "web" ? { matrix3d: m } : { matrix: m }] };
  return (
    <View style={style as never}>
      <Image source={{ uri }} style={{ width: UNDERLAY_BOX, height: UNDERLAY_BOX }} resizeMode="stretch" accessibilityIgnoresInvertColors />
    </View>
  );
}

export default function ScaleScreen() {
  const { m } = useLocalSearchParams<{ m?: string }>();
  const { t } = useI18n();
  const { c } = useTheme();
  const store = useStore();
  const nav = useNavigation();
  const win = useWindowDimensions();
  const row = m ? gutterData(store.db).measurements.find((x) => x.id === m) : undefined;
  const u = row?.underlay;
  useKeptPlan();
  const uri = u ? liveUri((store.db.files ?? []).find((f) => f.id === u.photoId)?.uri) : undefined;
  const sheet = useMemo(() => (u ? straighten(boxCorners(u.corners), u.paper, u.landscape) : null), [u]);
  const draw = `${moduleHref("gutters", "draw")}?m=${encodeURIComponent(m ?? "")}`;
  const back = () => (router.canGoBack() ? router.back() : router.replace(draw as Href));
  const [width, setWidth] = useState(0);
  const [pts, setPts] = useState<[Pt, Pt] | null>(null);
  const [dirty, setDirty] = useState(false);
  const [asked, setAsked] = useState(false);
  const [win2, setWin2] = useState(false); // the window of the length
  const [held, setHeld] = useState<{ i: 0 | 1 } | null>(null); // the handle a finger holds (the loupe)
  const grab = useRef<{ i: 0 | 1; start: Pt } | null>(null);
  const len = useRef<number | null>(null);

  const size2 = sheet?.size ?? ([1, 1] as Pt);
  const points = pts ?? (u?.scale ? ([u.scale.a, u.scale.b] as [Pt, Pt]) : defaultScalePoints(size2));
  const area = u ? planArea(u, size2) : { x: 0, y: 0, w: 1, h: 1 };
  const from: Pt = [area.x, area.y];
  const span: Pt = [area.w, area.h];
  const boxW = Math.max(0, Math.min(width - 2 * MARGIN, win.height * 0.55 * (area.w / area.h)));
  const k = boxW > 0 ? boxW / area.w : 0;
  const boxH = area.h * k;
  const px = (p: Pt): Pt => [MARGIN + (p[0] - area.x) * k, MARGIN + (p[1] - area.y) * k];
  const frame = { w: boxW + 2 * MARGIN, h: boxH + 2 * MARGIN };

  const drag = (i: 0 | 1) => (dx: number, dy: number, phase: "start" | "move" | "end") => {
    if (phase === "start") {
      grab.current = { i, start: points[i] };
      setHeld({ i });
      return;
    }
    const g = grab.current;
    if (!g || g.i !== i) return;
    setPts(dragScalePoint(points, i, g.start, dx, dy, k, span, from));
    setDirty(true);
    setAsked(false);
    if (phase === "end") {
      grab.current = null;
      setHeld(null);
    }
  };
  const nudge = (i: 0 | 1) => (dx: number, dy: number, big: boolean) => {
    const step = (big ? 0.5 : 0.1) * 1; // inches of paper
    setPts(moveScalePoint(points, i, [points[i][0] + dx * step, points[i][1] + dy * step], span, from));
    setDirty(true);
    setAsked(false);
  };
  const spread = () => {
    setPts(defaultScalePoints(size2));
    setAsked(false);
  };
  const open = () => {
    if (pointsTooClose(points)) return setAsked(true);
    len.current = u?.scale?.lengthIn ?? 240;
    setWin2(true);
  };
  const commit = () => {
    const n = len.current;
    const s = n === null ? null : scaleFrom(points, n);
    if (!u || !m || !s) return;
    setWin2(false);
    setDirty(false);
    const { by: _by, ...rest } = u; // the scale is these two points' now, not a side's (canvas/planSide.ts)
    setUnderlay(store, m, { ...rest, scale: s });
    // back to the canvas the step came from; opened by its address (or after a reload) — a canvas in its place
    if (canvasBelow(nav.getState()) && router.canGoBack()) router.back();
    else router.replace(draw as Href);
  };

  if (!u || !sheet || !uri || !m) {
    // nothing to set a scale on (the plan is gone, the photo is not on this phone): back to the canvas
    return (
      <EditorScreen testID="plan-scale" title={t("mod.gutters.plan.scale.title")} save={{ label: t("mod.gutters.plan.scale.back"), onPress: back, testID: "plan-scale-next" }} dirty={false} back={back}>
        <View testID="plan-scale-none"><Banner tone="warn" title={t("mod.gutters.plan.err.open")} action={{ label: t("mod.gutters.plan.scale.back"), onPress: back }} /></View>
      </EditorScreen>
    );
  }
  const a = px(points[0]);
  const b = px(points[1]);
  const showLoupe = held && Platform.OS !== "web";
  const lp = held ? loupeAt(px(points[held.i]), frame, size.hitMin, drawing.loupeGap, drawing.loupe / 2) : null;
  return (
    <>
      <EditorScreen
        testID="plan-scale"
        title={t("mod.gutters.plan.scale.title")}
        save={{ label: t("mod.gutters.plan.scale.next"), onPress: open, testID: "plan-scale-next" }}
        dirty={dirty}
        back={back}
      >
        <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ gap: space[3] }}>
          <T v="caption" tone="mut">{t("mod.gutters.plan.scale.hint")}</T>
          {boxW > 0 ? (
            <View testID="plan-scale-sheet" style={{ width: frame.w, height: frame.h }}>
              <View style={{ position: "absolute", left: MARGIN, top: MARGIN, width: boxW, height: boxH, overflow: "hidden", backgroundColor: c.surf2 }}>
                <SheetImage uri={uri} h={sheet.h} k={k} ox={-area.x * k} oy={-area.y * k} />
              </View>
              <Svg width={frame.w} height={frame.h} pointerEvents="none" style={{ position: "absolute", left: 0, top: 0 }}>
                <Line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={c.bg} strokeWidth={drawing.runW / 2 + 2 * drawing.edgeW} strokeLinecap="round" />
                <Line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={c.drawing.node} strokeWidth={drawing.runW / 2} strokeLinecap="round" />
              </Svg>
              {([0, 1] as const).map((i) => (
                <PlanHandle key={i} testID={`plan-point-${i}`} x={px(points[i])[0]} y={px(points[i])[1]} label={t(i === 0 ? "mod.gutters.plan.point.a" : "mod.gutters.plan.point.b")} onDrag={drag(i)} onNudge={nudge(i)} />
              ))}
              {showLoupe && lp && held ? (
                <View testID="plan-loupe" pointerEvents="none" style={{ position: "absolute", left: lp[0] - drawing.loupe / 2, top: lp[1] - drawing.loupe / 2, width: drawing.loupe, height: drawing.loupe, borderRadius: radius.chip, overflow: "hidden", backgroundColor: c.surf2, borderWidth: drawing.edgeW, borderColor: c.bg }}>
                  {/* the sheet ×loupeZoom, the held point at the loupe's centre */}
                  <SheetImage uri={uri} h={sheet.h} k={k * drawing.loupeZoom} ox={drawing.loupe / 2 - points[held.i][0] * k * drawing.loupeZoom} oy={drawing.loupe / 2 - points[held.i][1] * k * drawing.loupeZoom} />
                  <Svg width={drawing.loupe} height={drawing.loupe} style={{ position: "absolute", left: 0, top: 0 }}>
                    <Line x1={drawing.loupe / 2 - drawing.loupeCross / 2} y1={drawing.loupe / 2} x2={drawing.loupe / 2 + drawing.loupeCross / 2} y2={drawing.loupe / 2} stroke={c.bg} strokeWidth={drawing.runW / 2 + 2 * drawing.edgeW} />
                    <Line x1={drawing.loupe / 2} y1={drawing.loupe / 2 - drawing.loupeCross / 2} x2={drawing.loupe / 2} y2={drawing.loupe / 2 + drawing.loupeCross / 2} stroke={c.bg} strokeWidth={drawing.runW / 2 + 2 * drawing.edgeW} />
                    <Line x1={drawing.loupe / 2 - drawing.loupeCross / 2} y1={drawing.loupe / 2} x2={drawing.loupe / 2 + drawing.loupeCross / 2} y2={drawing.loupe / 2} stroke={c.drawing.node} strokeWidth={drawing.runW / 2} />
                    <Line x1={drawing.loupe / 2} y1={drawing.loupe / 2 - drawing.loupeCross / 2} x2={drawing.loupe / 2} y2={drawing.loupe / 2 + drawing.loupeCross / 2} stroke={c.drawing.node} strokeWidth={drawing.runW / 2} />
                  </Svg>
                </View>
              ) : null}
            </View>
          ) : null}
          {asked && pointsTooClose(points) ? (
            <View testID="plan-close-error"><Banner tone="warn" title={t("mod.gutters.plan.err.close")} action={{ label: t("mod.gutters.plan.spread"), onPress: spread }} /></View>
          ) : null}
        </View>
      </EditorScreen>
      <InputWindow visible={win2} onClose={() => setWin2(false)} scroll={false} testID="plan-length-window">
        <QuickLength run={{ id: "plan-scale" } as never} start={len.current ?? 240} onLength={(n) => (len.current = n)} onDone={commit} onCancel={() => setWin2(false)} />
      </InputWindow>
    </>
  );
}
