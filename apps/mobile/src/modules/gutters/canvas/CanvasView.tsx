/**
 * The canvas layer (docs/specs/33-gutters-canvas.md П20.1): pan and pinch move one transform on the UI thread — the
 * drawing is not redrawn during the gesture; when the fingers lift, the new view is committed and the painter redraws
 * crisp at the new scale. `live` lets the speed bench drive the same transform without fingers.
 */
import { useLayoutEffect, useMemo, useRef, type ComponentRef, type ReactNode } from "react";
import { Platform, View, type LayoutChangeEvent } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, type SharedValue } from "react-native-reanimated";
import { GestureDetector, usePanGesture, usePinchGesture, useRotationGesture, useSimultaneousGestures } from "react-native-gesture-handler";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import { clampView, type View as PlanView, type ZoomLimits } from "./scene";
import { commitRef, endGesture, IDENTITY, panFrame, pinchFrame, pinchLimit, rebase, stepOf, trackpadFrame, type LiveState, type SentSettle, type Tf } from "./gestureState";
import { panIn, pinchIn, turnStep, type PinchE } from "./outerTurn";
import { endRot, idleRot, rotFrame, type RotState } from "./viewRotate";
import { WHEEL_IDLE_MS, type WheelStep } from "./wheel";
import { useWebCanvasMouse, type CanvasMouse } from "./webMouse";

/** #4065: an iPad's trackpad and mouse reach the canvas's own gestures (iOS only: the web has the wheel of #4058, Android — later) */
const TRACKPAD = Platform.OS === "ios";

/** the live part of the transform: shift, scale about a focal point (screen px of the canvas) */
export interface Live {
  tx: SharedValue<number>; ty: SharedValue<number>; s: SharedValue<number>; fx: SharedValue<number>; fy: SharedValue<number>;
  /** the committed view the live transform is against (k, ox, oy; k 0 — none yet), written by the settle on the UI thread in ONE step with
   * the live transform (#1403): the grid layer (#1434) draws the view on the screen from both, and never sees a new view with an old transform */
  vk: SharedValue<number>; vox: SharedValue<number>; voy: SharedValue<number>;
  /** the turn of the whole canvas layer about its centre (#2988, radians, clockwise on the screen; 0 — north up) and that centre */
  r: SharedValue<number>; cx: SharedValue<number>; cy: SharedValue<number>;
  /** #5523: the aim is on (1) and where it stands on the screen: two fingers and the wheel zoom and turn about it, whatever is under them — the point under the aim stays */
  aimOn: SharedValue<number>; ax: SharedValue<number>; ay: SharedValue<number>;
}

export function useLive(): Live {
  return { tx: useSharedValue(0), ty: useSharedValue(0), s: useSharedValue(1), fx: useSharedValue(0), fy: useSharedValue(0), vk: useSharedValue(0), vox: useSharedValue(0), voy: useSharedValue(0), r: useSharedValue(0), cx: useSharedValue(0), cy: useSharedValue(0), aimOn: useSharedValue(0), ax: useSharedValue(0), ay: useSharedValue(0) };
}

/** the committed view after a live transform: p' = f + s·(p − f) + t */
export function commitView(v: PlanView, tx: number, ty: number, s: number, fx: number, fy: number): PlanView {
  return { k: v.k * s, ox: fx + s * (v.ox - fx) + tx, oy: fy + s * (v.oy - fy) + ty };
}

/**
 * The canvas's own two gestures (pan, pinch). A screen that has one-finger gestures inside the canvas makes them with
 * this hook and lists `pinch` and `pan` in their `simultaneousWith`: otherwise the inner one-finger gesture, once it has
 * activated (the first finger moved before the second landed — always so on a phone), keeps the touch and the pinch never
 * comes (founder 09.11: «moved, but did not shrink»).
 */
/** the limits of the scale and what to do at one (#1281): the viewport is for the clamp at the commit; `onEdge` is the tick when the pinch reaches a limit */
export interface ZoomGuard { lim: ZoomLimits; viewport: { w: number; h: number }; onEdge?: () => void }
/** the turn by two fingers (#2988): on where it is wanted (the drawing screen); `onTurn` — the angle when the fingers lift, `onSnap` — the tick at a right angle */
export interface TurnGuard { onTurn?: (rad: number) => void; onSnap?: () => void }

export function useCanvasGestures(view: PlanView, onView: (v: PlanView) => void, live: Live, panPointers = 1, zoom?: ZoomGuard, turn?: TurnGuard) {
  const { tx, ty, s, fx, fy, vk, vox, voy, r, cx, cy, aimOn, ax, ay } = live;
  // the gesture's callbacks may be the ones made at an earlier render: they read the view of now from a ref
  const now = useRef({ view, onView, zoom, turn });
  now.current = { view, onView, zoom, turn };
  // commits made and not rendered yet: the view set (clamped) and the commit's own view (`ref`, before the clamp)
  const pending = useRef<{ view: PlanView; ref: PlanView }[]>([]);
  /** the settles sent to the UI thread, the latest few: a commit taken there before some of them ran gets their steps (commitRef) */
  const sent = useRef<SentSettle[]>([]);
  /** when a two-finger segment last began or ended (ms): a tap right after it is the fingers lifting, not a tap (a pinch that ends over a length label opened its sheet) */
  const multiAt = useRef(0);
  const markMulti = () => {
    multiAt.current = Date.now();
  };
  /**
   * A commit from the UI thread: the live transform `S, Tx, Ty` and the view it is against THERE (`bk, box, boy`; k 0 — none settled yet).
   * Not against the view the JS thread renders now: the two differ while a settle is on its way to the UI thread, and a commit taken
   * there before it would take that view twice (#1403, review: a finger lifts twice in one pinch → the drawing jumps).
   */
  const commit = (S: number, Tx: number, Ty: number, bk: number, box: number, boy: number, /** one finger or the mouse moved it (#5521): the next tap is a tap */ one = false) => {
    if (!one) markMulti();
    const t = { S, Tx, Ty };
    const z = now.current.zoom;
    const raw = bk > 0 ? commitRef({ k: bk, ox: box, oy: boy }, t, sent.current) : commitRef(now.current.view, t, []);
    // the scale before the gesture: a view already past a limit is not pulled in by a pan (#1290 п.5)
    const v = z ? clampView(raw, z.lim, z.viewport, bk > 0 ? bk : now.current.view.k) : raw;
    pending.current.push({ view: v, ref: raw });
    now.current.onView(v);
  };
  /** the view last settled: the same view again is only another render of the screen, never a reason to touch the live transform (#1403) */
  const settled = useRef<PlanView | null>(null);
  /** the render of `v` arrived (Canvas' layout effect): the UI thread re-bases the live transform on it (#1403) */
  const settleView = (v: PlanView) => {
    if (settled.current === v) return;
    settled.current = v;
    const i = pending.current.findIndex((p) => p.view === v);
    const ref = i < 0 ? null : pending.current[i]!.ref; // a view not ours (the «fit» button, a new size): the live transform goes whole
    pending.current = i < 0 ? [] : pending.current.slice(i + 1);
    sent.current = [...sent.current.slice(-15), { view: { k: v.k, ox: v.ox, oy: v.oy }, step: ref ? stepOf(ref, v) : null }];
    scheduleOnUI(applySettle, v.k, v.ox, v.oy, ref);
  };
  /**
   * The settle on the UI thread, between two frames of the fingers (#1403): the live transform is re-based from the view it is against
   * there onto the rendered one (`rebase`: the picture does not move), read and written in one step — on the JS thread it was read, then
   * written back a moment later, and the frames between were lost (a jump). The view is written in the same step: the grid never draws a
   * new view under an old transform.
   */
  const applySettle = (k: number, ox: number, oy: number, ref: PlanView | null) => {
    "worklet";
    const next = ref && vk.value > 0 ? rebase({ k: vk.value, ox: vox.value, oy: voy.value }, { S: s.value, Tx: tx.value, Ty: ty.value }, ref) : IDENTITY;
    vk.value = k;
    vox.value = ox;
    voy.value = oy;
    tx.value = next.Tx;
    ty.value = next.Ty;
    s.value = next.S;
    fx.value = 0;
    fy.value = 0;
  };
  /** the zoom goes about the aim while it is on */
  const about = (e: PinchE): PinchE => {
    "worklet";
    return aimOn.value ? { scaleChange: e.scaleChange, numberOfPointers: e.numberOfPointers, focalX: ax.value, focalY: ay.value } : e;
  };
  // the live transform is kept in the origin form (fx = fy = 0): p' = S·p + T
  const seg = useSharedValue(false);
  const nPinch = useSharedValue(0);
  const nPan = useSharedValue(0);
  const edge = useSharedValue<-1 | 0 | 1>(0);
  /** the fingers' scale before the soft stop (#1290 п.3: the squeeze is of it, not of the squeezed one) */
  const rawS = useSharedValue(1);
  /** the scale limits as factors of the view on the screen are kMin / vk and kMax / vk (the live scale is against that view) */
  const kMin = useSharedValue(zoom ? zoom.lim.kMin : 0);
  const kMax = useSharedValue(zoom ? zoom.lim.kMax : 0);
  useLayoutEffect(() => {
    kMin.value = zoom ? zoom.lim.kMin : 0;
    kMax.value = zoom ? zoom.lim.kMax : 0;
  }, [zoom?.lim.kMin, zoom?.lim.kMax, kMin, kMax]);
  const edgeTick = () => now.current.zoom?.onEdge?.();
  const state = (): LiveState => {
    "worklet";
    return { S: s.value, Tx: tx.value, Ty: ty.value, seg: seg.value, nPinch: nPinch.value, nPan: nPan.value, edge: edge.value, R: rawS.value };
  };
  const put = (st: LiveState, req: Tf | null, one = false) => {
    "worklet";
    tx.value = st.Tx;
    ty.value = st.Ty;
    s.value = st.S;
    rawS.value = st.R ?? st.S;
    fx.value = 0;
    fy.value = 0;
    if (st.seg && !seg.value && !one) scheduleOnRN(markMulti); // a two-finger segment began (before `seg` is written)
    seg.value = st.seg;
    nPinch.value = st.nPinch;
    nPan.value = st.nPan;
    if (st.edge !== 0 && st.edge !== edge.value) scheduleOnRN(edgeTick); // a tick on reaching a limit of the scale, once
    edge.value = st.edge;
    if (req) scheduleOnRN(commit, req.S, req.Tx, req.Ty, vk.value, vox.value, voy.value, one); // with the view it is against here
  };
  const end = () => {
    "worklet";
    const st = state();
    put(st, endGesture(st));
  };
  const endOne = () => {
    "worklet";
    const st = state();
    put(st, endGesture(st), true);
  };
  // The configs are made ONCE (again only if `panPointers` changes): RNGH 3 keys its handler on the config object
  // (useClonedAndRemappedConfig → useGesture's effect), and a new object on every render of the screen sent the config to the native
  // handler and registered it again on every render — in the middle of a pinch too (#1403: «пальцы отлипают»). What the callbacks hold is
  // stable: shared values, refs, and `commit` / `markMulti` / `edgeTick`, which read the refs.
  const panConfig = useMemo(
    () => ({
      minPointers: panPointers,
      // an iPad's trackpad (two fingers) and mouse wheel move the canvas (#4065); the web has its own wheel (#4058)
      enableTrackpadTwoFingerGesture: TRACKPAD,
      onUpdate: (e: Parameters<typeof panFrame>[1]) => {
        "worklet";
        if (aimOn.value && e.numberOfPointers > 1) return; // (two fingers are the zoom about the aim; one moves the sheet)
        const st = state();
        // the layer may be turned (#2988): the shift goes into its own (unturned) frame
        put(st, panFrame(st, panIn(r.value, trackpadFrame(e, panPointers, TRACKPAD)), panPointers));
      },
      onDeactivate: end,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [panPointers],
  );
  const pinchConfig = useMemo(
    () => ({
      onUpdate: (e: Parameters<typeof pinchFrame>[1]) => {
        "worklet";
        const st = state();
        put(st, pinchFrame(st, pinchIn(r.value, cx.value, cy.value, about(trackpadFrame(e, 2, TRACKPAD))), pinchLimit(kMin.value, kMax.value, vk.value)));
      },
      onDeactivate: end,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  // the turn by two fingers (#2988; spec 33 П39): past the threshold the layer turns about the canvas's centre and the inner frame shifts
  // so the point under the fingers stays (outerTurn.ts); a right angle sticks with one tick (rotFrame, stage 0). A turn is part of the
  // two-finger segment: its shift is committed with the pinch and the pan, once
  const rs = useSharedValue<RotState>(idleRot());
  const rBase = useSharedValue(0);
  const turnOn = !!turn;
  const snapTick = () => now.current.turn?.onSnap?.();
  const turnDone = (rad: number) => now.current.turn?.onTurn?.(rad);
  const rotConfig = useMemo(
    () => ({
      enabled: turnOn,
      onBegin: () => {
        "worklet";
        rs.value = idleRot();
        rBase.value = r.value;
      },
      onUpdate: (e: { rotationChange: number; anchorX: number; anchorY: number; numberOfPointers: number }) => {
        "worklet";
        if (e.numberOfPointers < 2) return;
        const q = rs.value;
        const st0: RotState = { raw: q.raw, on: q.on, dir: q.dir, armed: q.armed, snap: q.snap, shown: q.shown };
        const f = rotFrame(st0, rBase.value, e.rotationChange);
        rs.value = st0;
        if (f.d === 0) return;
        const st = state();
        r.value = turnStep(st, r.value, f.d, aimOn.value ? ax.value : e.anchorX, aimOn.value ? ay.value : e.anchorY, cx.value, cy.value);
        st.seg = true;
        put(st, null);
        if (f.tick) scheduleOnRN(snapTick);
      },
      onDeactivate: () => {
        "worklet";
        const q = rs.value;
        const st0: RotState = { raw: q.raw, on: q.on, dir: q.dir, armed: q.armed, snap: q.snap, shown: q.shown };
        endRot(st0);
        rs.value = st0;
        end();
        scheduleOnRN(turnDone, r.value);
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [turnOn],
  );
  // the mouse and the trackpad on the web (#4058): the wheel and a drag by the middle button (or Space + the left one) move the same
  // live transform as the fingers — a «segment» that the wheel keeps open and closes after WHEEL_IDLE_MS of quiet, the drag on its release
  const mouseFrame = (zoom: boolean, a: number, b: number, x: number, y: number) => {
    "worklet";
    const st = state();
    if (zoom) {
      put(st, pinchFrame(st, pinchIn(r.value, cx.value, cy.value, about({ scaleChange: a, numberOfPointers: 2, focalX: x, focalY: y })), pinchLimit(kMin.value, kMax.value, vk.value)));
    } else put(st, panFrame(st, panIn(r.value, { changeX: a, changeY: b, numberOfPointers: panPointers }), panPointers), true);
  };
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mouseEnd = () => {
    if (idle.current) clearTimeout(idle.current);
    idle.current = null;
    scheduleOnUI(end);
  };
  const mouse = useMemo<CanvasMouse>(
    () => ({
      wheel: (step: WheelStep, x: number, y: number) => {
        if (step.kind === "zoom") scheduleOnUI(mouseFrame, true, step.s, 0, x, y);
        else scheduleOnUI(mouseFrame, false, step.dx, step.dy, 0, 0);
        if (idle.current) clearTimeout(idle.current);
        idle.current = setTimeout(mouseEnd, WHEEL_IDLE_MS);
      },
      drag: (dx: number, dy: number) => scheduleOnUI(mouseFrame, false, dx, dy, 0, 0),
      dragEnd: () => {
        if (idle.current) clearTimeout(idle.current);
        idle.current = null;
        scheduleOnUI(endOne);
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [panPointers],
  );
  const pan = usePanGesture(panConfig);
  const pinch = usePinchGesture(pinchConfig);
  const rot = useRotationGesture(rotConfig);
  const both = useSimultaneousGestures(pan, pinch, rot);
  // one object for the screen's whole life (the gestures themselves are kept by the library): a new object every render made the
  // canvas settle again after every render (#1403); `settleView` reads what it needs from refs and shared values
  const settleRef = useRef(settleView);
  settleRef.current = settleView;
  const stableSettle = useMemo(() => (v: PlanView) => settleRef.current(v), []);
  return useMemo(() => ({ pan, pinch, rot, both, settleView: stableSettle, multiAt, mouse }), [pan, pinch, rot, both, stableSettle, mouse]);
}

export type CanvasGestures = ReturnType<typeof useCanvasGestures>;

export function CanvasView(props: {
  view: PlanView;
  onView: (v: PlanView) => void;
  live: Live;
  size: { w: number; h: number };
  onSize: (s: { w: number; h: number }) => void;
  /** 1 on the bench; 2 while drawing (one finger draws) */
  panPointers?: number;
  /** made by the screen with useCanvasGestures when it has gestures of its own inside */
  gestures?: CanvasGestures;
  /** drawn under the scaled layer and never scaled: the grid (#1434), which follows the live view by itself */
  under?: ReactNode;
  /** the layer turns by `live.r` about the canvas's centre (#2988): the grid and the drawing together */
  turnable?: boolean;
  children: ReactNode;
  testID?: string;
}) {
  return props.gestures ? <Canvas {...props} gestures={props.gestures} /> : <OwnGestures {...props} />;
}

function OwnGestures(props: Parameters<typeof CanvasView>[0]) {
  const g = useCanvasGestures(props.view, props.onView, props.live, props.panPointers);
  return <Canvas {...props} gestures={g} />;
}

function Canvas({ view, live, size, onSize, gestures, under, children, testID, turnable }: Parameters<typeof CanvasView>[0] & { gestures: CanvasGestures }) {
  const { tx, ty, s, fx, fy, r, cx, cy } = live;
  useLayoutEffect(() => {
    cx.value = size.w / 2;
    cy.value = size.h / 2;
  }, [size.w, size.h, cx, cy]);
  // the whole layer — the grid and the drawing — turns about the canvas's centre (the transform's own origin)
  const turnSt = useAnimatedStyle(() => ({ transform: [{ rotate: `${r.value}rad` }] }));
  // the painter has redrawn at the committed view: drop the live transform in the same frame — only when the VIEW changed, never on
  // another render of the screen (#1403: a blink or a hint re-rendered mid-pinch and the drawing jumped back under the fingers)
  const settleNow = useRef(gestures.settleView);
  settleNow.current = gestures.settleView;
  useLayoutEffect(() => {
    settleNow.current(view);
  }, [view]);

  const st = useAnimatedStyle(() => {
    const cx = size.w / 2;
    const cy = size.h / 2;
    return { transform: [{ translateX: (fx.value - cx) * (1 - s.value) + tx.value }, { translateY: (fy.value - cy) * (1 - s.value) + ty.value }, { scale: s.value }] };
  });
  const host = useRef<ComponentRef<typeof View>>(null);
  useWebCanvasMouse(host, gestures.mouse, size);
  const layout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (Math.round(width) !== size.w || Math.round(height) !== size.h) onSize({ w: Math.round(width), h: Math.round(height) });
  };
  const canvas = (
    <GestureDetector gesture={gestures.both}>
      <View style={{ flex: 1, overflow: "hidden" }} onLayout={layout} testID={testID}>
        {turnable ? (
          <Animated.View pointerEvents="box-none" style={[{ position: "absolute", left: 0, top: 0, width: size.w, height: size.h }, turnSt]}>
            {under}
            <Animated.View style={[{ width: size.w, height: size.h }, st]}>{children}</Animated.View>
          </Animated.View>
        ) : (
          <>
            {under}
            <Animated.View style={[{ width: size.w, height: size.h }, st]}>{children}</Animated.View>
          </>
        )}
      </View>
    </GestureDetector>
  );
  // on the web the canvas sits in a host that hears the wheel and the mouse first (#4058); a phone and a tablet app — as before
  return Platform.OS === "web" ? (
    <View ref={host} style={{ flex: 1 }}>
      {canvas}
    </View>
  ) : (
    canvas
  );
}
