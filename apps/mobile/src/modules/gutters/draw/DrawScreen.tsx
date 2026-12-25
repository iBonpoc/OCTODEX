/**
 * «Замер» — the measuring canvas (docs/specs/33-gutters-module.md §7; docs/specs/33-gutters-canvas.md П20.4 M4b).
 * The whole screen is the drawing. One finger draws a run along the roof edge (it sticks to other runs' ends and to
 * 45° steps — from an end it continues the gutter), puts a downspout on a run, or («Выбрать») picks and drags an end;
 * two fingers move and zoom. The toolbar (36 visible,
 * 44 to touch — rule 3) sits at the bottom, under the right hand or under the left; the $ is always at the bottom —
 * a preview from the engine: the company's price list where it has the part (M7d), else sample rates (rule 9); the estimate is M8. Storeys by colour + «эт N» (founder О3).
 * Saved 1 s after a gesture ends through the core's queue (module.op, spec 33 П21 M5a; tables П19), offline too;
 * `?m=<id>` opens a measurement, none — a new one; a module that is off or past its
 * trial draws but saves nothing, and says so before the work starts (§6, founder О2). Delete → «Отменить» 5 s (rule 5).
 */
import { canvasUnsaved, unsentAfter } from "./unsent";
import { registerDirtySheet, settleDirtySheets } from "@/ui/dirtySheets";
import { sizeText } from "../sizeText";
import { useCallback, useEffect, useMemo, useRef, useState, useDeferredValue } from "react";
import { Dimensions, Platform, useWindowDimensions, View, type LayoutChangeEvent } from "react-native";
import { Redirect, router, Stack, useIsFocused, useLocalSearchParams, usePreventRemove, type Href } from "expo-router";
import * as Crypto from "expo-crypto";
import Svg, { Line } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReducedMotion } from "react-native-reanimated";
import { GestureDetector, usePanGesture, useSimultaneousGestures, useTapGesture } from "react-native-gesture-handler";
import { computeGutterParts, resolveGutterRules } from "@octo/estimating-engine";
import { breakpoint, component, drawing as dt, motion, radius, size as sizes, space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { useI18n, type DictKey } from "@/i18n";
import { moduleHref, moduleState, moduleUsable } from "@/modules/registry";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { Button, ChoiceChips, IconButton, StatusChip } from "@/ui/controls";
import { Icon, Press, T, type IconKey } from "@/ui/primitives";
import { HelpButton, Menu, Sheet, useToast, useToastShown } from "@/ui/overlays";
import { trialEndBanner } from "@/features/trialEnd";
import { useTrialEndWrite } from "@/features/useTrialEndWrite";
import { EmptyHelp, helpDevice, helpText } from "./EmptyHelp";
import { waitsForRead } from "./readWait";
import { headTitle } from "./headTitle";
import { finePointer } from "@/ui/pointer";
import { Banner } from "@/ui/banner";
import { Empty, ListRow, RowView } from "@/ui/surfaces";
import { useHideTabBar } from "@/nav/tabBarHide";
import { goTo } from "@/nav/go";
import { setFooterInset, setToastRight } from "@/ui/footerInset";
import { Toolbar, ToolButton } from "@/ui/toolbar";
import { PlateStat, SummaryPlate } from "@/ui/summaryPlate";
import { CanvasView, useCanvasGestures, useLive } from "../canvas/CanvasView";
import { fitTurned, hitsBox, labelTurnDeg, toInner, toOuter, turned, turnPad, type FitLabel, type ScreenBox } from "../canvas/outerTurn";
import { fitLabels } from "../canvas/fitLabels";
import { nextQuarter, northTurn, normAngle, sideUp } from "../canvas/viewRotate";
import { withTiming } from "react-native-reanimated";
import { isDoubleTap, tapRule, type LastTap } from "../canvas/doubleTap";
import { blinkPlan, dimAt } from "../canvas/dsBlink";
import { deleteTarget, hasCap, type PickedEnd } from "../canvas/endPick";
import { NewDrawingAsk } from "./NewDrawingAsk";
import { outletOf } from "./outletPick"; // #535: the outlet the engine counts (the chosen one, else the pipe's)
import { asksNew } from "./newAsk";
import { adoptKept, dsFor, hasAny, likeElement, newDefaultsFromJson, newDirty, patchDs, patchRun, pruneStored, readDefaults, resetKind, runFor, storeDefaults, type NewDefaults } from "../canvas/toolDefaults";
import { ToggleRow } from "@/ui/toggleRow";
import { CornerSheet } from "./CornerSheet";
import { EndSheet } from "./EndSheet";
import { endRows } from "./endRows";
import { flippedRuns } from "./endCapAction";
import { commitAuto, fixHint, refillChain, shortChains } from "../canvas/autoDs";
import { dsSeries, dsStep, takeBackAll, takeBackDs, type DsStep } from "../canvas/dsUndo";
import { leftCapAt, sideGuessed, sideUnsaid, type Lift, liftTarget, setStoryChain, storyCircled, dsHeightsChanged, restoreStories, addDownspout, cornerTick, drawSnap, drawTick, endByKey, pullTick, withoutDs, alongAxis, finishStroke, flipFace, moveDs, cornerMovable, grabbedCorner, grabbedEnd, HELD_ORIGINAL, moveCorner, moveJoint, moveRun, jointEnds, detachFromJoint, sameDirection, swingEnd, type Refusal, splitCorner, setCapOff, setCornerAngle, setCornerSplash, hitTest, onCornerPoint, lineRefused, moveEnd, pushHistory, redo, removeElement, restoreRemoved, setCornerMethod, setDsAttrs, outletPatch, setLength, setRunAttrs, startAt, undo, type History, type Stroke } from "../canvas/edit";
import { holdBegin, holdCancel, holdFire, holdMove, holdIsTap, type Hold } from "../canvas/holdLift";
import { dsKindOf, dsKindOfDs, dsOnGutter, dsStoryPatch, dsStoryShown, PROFILE_ICON, type DsAttrs, type RunAttrs } from "../canvas/attrs";
import type { GutterProfile } from "@octo/estimating-engine";
import { runKindText as kindTextOf } from "./kindText";
import { CornerSketch, CornerTriangle } from "./CornerSketch";
import { ghostChipAt } from "./ghostChip";
import { haptics } from "@/ui/haptics";
import { markShown, saveMark } from "./saveMark";
import { InputWindow } from "./InputWindow";
import { partTitleText, partWindowFor } from "./partWindow";
import { partNos } from "../canvas/partNo";
import { numberMissing, withSeq } from "../canvas/seq";
import { outletNowhere, splashBelow } from "../canvas/water";
import { AttrBody, CornerMethodPick, DsAttrsView, DsKindPage, RunAttrsView, RunKindPage, WinButtons, type RunCorner } from "./AttrPanel";
import { QuickLength } from "./LengthBody";
import { winDirty, winDiscard, winSave, winStartOn, type WinStart } from "./winDraft";
import { useConfirm } from "@/ui/confirmDialog";
import { MeasurePhotos } from "./Photos";
import { dsLabelFt } from "../canvas/dsLength";
import { fmtLen, type LenUnit } from "../canvas/format";
import { textWidth } from "../canvas/labels";
import { dropFrame, plateBox, STORY_CELL_FALLBACK } from "./dropFrame";
import { dropHaptic, forgetOldDraft, loadToolbarPlace, placeAt, saveToolbarPlace, type ToolbarPlace } from "../canvas/localStore";
import { makeModuleStore } from "../canvas/moduleStore";
import { gutterData, measurementOf, photosOf, setNewDefaults } from "../data";
import { UnderlayLayer } from "../canvas/UnderlayLayer";
import { planBounds } from "../canvas/underlayPlace";
import { PlanLayers } from "./PlanLayers";
import { PlanSource, startPlanPhoto } from "./PlanSource";
import { hasCameraSource } from "./planPick";
import { liveUri } from "@/features/photoUri";
import { joinedSaid } from "../view/autoStep";
import { estimateHref, exitStep } from "../view/exitStep";
import { estimateFromDrawing } from "../view/estimateInput";
import { canSeeClientMoney } from "@/features/clients";
import { makeSaver } from "../canvas/draftStore";
import { onAppLeave } from "@/data/appActive";
import { LinkSheet } from "./LinkSheet";
import { useLeadMatch } from "@/features/lead/useLeadMatch";
import { leadClientMatch, type LeadClientAnswer } from "@/features/leads";
import { gutterFeet, pipeFeet, summaryOf } from "./summary";
import { toastLane } from "./toastLane";
import { fromElements, toElements, type MeasurementRow } from "../canvas/model";
import { estimateRules } from "../estimateVersion";
import { choicesFor, readRules, toRulesOverride } from "../settings";
import { autoFitView, buildScene, fitView, manyStories, showPlace, nextStoryOf, pillAt, storyOf, toPlan, toScreen, zoomLimits, type Insets, type Scene, type Story, type View as PlanView } from "../canvas/scene";
import { DS_MARK_R, LABEL_FONT, SvgPainter } from "../canvas/SvgPainter";
import { GridLayer } from "../canvas/GridLayer";
import { useJsGestureConfig } from "../canvas/jsGestureConfig";
import { House3D } from "../three/House3D";
import { demoHouseName } from "../three/demoHouses";
import { houseOf } from "../three/house";
import { fittingsOf, guardFeet, guardOnAll, guardPatch, guardsBack, guardShare, keepFullGuards } from "../canvas/partKind";
import { bestLook, firstLook, sameLook, type Look, type Picked } from "../three/view3";
import { partName } from "../prices";
import { clientLangOf, deleteBlock, estimateAction, estimateOfMeasurement, estimatesOn, leadToAsk, makeEstimate, removeMeasurementDetached } from "../estimateLink";
import { DeleteMeasurementSheet, NO_ESTIMATES } from "../view/DeleteMeasurementSheet";
import type { ModuleEstimateStore } from "@/modules/registry";
import { tFor } from "@/i18n/translate";
import { chainOf, cornerChoiceOf, cornerCut, findCorners, capSide, houseSides, splashOff, runEnds, runLengthIn, toMeasurement, withoutDuplicates, type CornerChoice, type Drawing, type DrawnDownspout, type DrawnRun, type FoundCorner, type P } from "../geometry";
import { localUndo } from "@/data/undo";
import { drawingChecks, markOk, PUT_CODES, shownHints, unmarkOk, type DrawingHint } from "../canvas/checks";
import { ChecksSheet } from "./ChecksSheet";
import { SameSheet } from "./SameSheet";
import { sameDownspouts, sameGutters } from "../canvas/same";
import { variantNoPrice } from "./checksPrice";

type Tool = "line" | "ds";
/** a finger's reach on the glass, whatever the zoom: half the 44 pt touch target */
const FINGER = sizes.hitMin / 2;

/** a window opened BY a tap waits `durFast`: the `click` the browser sends after the touch — late on a busy page — must not land in it (see the tap handler) */
const afterTap = (f: () => void) => setTimeout(f, motion.durFast);
/** the width of a magnet's window across a ray, in the finger's pixels (a quarter of a hit target; plan inches = px ÷ scale, #818) */
const SNAP_PX = sizes.hitMin / 4;
/** a tap this soon after a two-finger gesture began or ended is not a tap */
const MULTI_TAP_MS = motion.durSlow * 2;
const SAVE_AFTER_MS = 1000;
const EMPTY: Drawing = { runs: [], downspouts: [] };

/** a downspout size for the bar: «3×4», a round one «3″» */
const dsSizeText = sizeText; // one format everywhere (#1916)

const NO_VIEW: PlanView = { k: 1, ox: 0, oy: 0 };

/** the chip with the angle beside a swung end: the same look and place as the live length of a new gutter */
function SwingChip({ swing, view, box, gap, out = (q) => q }: { swing: { a: P; b: P; deg: number }; view: PlanView; box: { w: number; h: number; top: number }; gap: number; /** a point of the (maybe turned) canvas on the screen (#2988) */ out?: (q: [number, number]) => [number, number] }) {
  const [chip, setChip] = useState({ w: 0, h: 0 });
  const a = out(toScreen(view, swing.a)), b = out(toScreen(view, swing.b));
  return (
    <View
      pointerEvents="none"
      testID="draw-swing-chip"
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width !== chip.w || height !== chip.h) setChip({ w: width, h: height });
      }}
      style={{ position: "absolute", opacity: chip.w ? 1 : 0, ...ghostChipAt(a, b, chip, box, gap) }}
    >
      <StatusChip status="neutral" label={`${swing.deg}°`} />
    </View>
  );
}

/**
 * #2273: an old link «Смета из замера» to the canvas (estimate=1 with a measurement) goes to the review at once — the canvas never
 * mounts (it used to draw a frame, then replace itself). The review finds the measurement or says it is not there.
 */
export default function DrawScreen() {
  const params = useLocalSearchParams<{ m?: string; estimate?: string }>();
  if (params.estimate === "1" && typeof params.m === "string" && params.m)
    return <Redirect href={`${moduleHref("gutters", "view")}?m=${encodeURIComponent(params.m)}&estimate=1` as Href} />;
  return <DrawCanvas />;
}

function DrawCanvas() {
  const { t, money } = useI18n();
  const { c, name: themeName } = useTheme();
  const { wide: wideScreen, device } = useDevice();
  // a phone on its side (founder 08.11): a clean sheet — no app menu, no side panel, only «назад» and «вписать»;
  // the attributes come in a sheet as on the phone held upright
  const win = useWindowDimensions();
  const flat = win.width > win.height && Math.min(win.width, win.height) < breakpoint.tablet;
  const wide = wideScreen && !flat;
  useHideTabBar(flat);
  const toast = useToast();
  const writeUs = useTrialEndWrite("gutters");
  const store = useStore();
  /** who deletes a measurement (#2013: a tech changes only the estimates he made) */
  const who = { role: store.role, me: store.db.me };
  const params = useLocalSearchParams<{ m?: string; lead?: string; property?: string; estimate?: string; view?: string }>();
  const ins = useSafeAreaInsets();
  const access = moduleState(store.db.company?.modules?.gutters).access;
  // the «not saved» banner (#3583): #3808 — «Подключить» is the director's alone, the others are told who turns it on; #2166 — the
  // trial over: «Написать нам» (no payment yet), not «Подключить» to a disabled button. Its words and action as props (rule 33 guard)
  const banner =
    access === "expired"
      ? trialEndBanner(store.role === "director", t, writeUs)
      : {
          title: t("mod.gutters.set.locked"),
          hint: t(store.role === "director" ? "mod.gutters.draw.notSavedHint" : "mod.gutters.notOnHintStaff"),
          action: store.role === "director" ? { label: t("mod.gutters.draw.connect"), onPress: () => router.push("/company/modules/gutters") } : undefined,
        };
  const canSave = moduleUsable(access);
  // what the company installs, its palette and defaults (settings M7b): new elements and the attribute panel
  const settings = store.db.company?.modules?.gutters?.settings;
  const ch = useMemo(() => choicesFor(settings), [settings]);
  // the company's rules and use (M7c) and its corner method: the $ under the drawing counts by them
  // #5149: a measurement with a sent or signed estimate — by that estimate's version, as its review
  const { estimates, company } = store.db;
  const rules = useMemo(
    () => ({ over: (params.m ? estimateRules({ estimates, company }, params.m) : undefined) ?? toRulesOverride(settings), corner: readRules(settings).corner }),
    [settings, params.m, estimates, company],
  );
  /** #1974, #2664: the company's own defaults of the fittings — the marks over the downspouts say what the estimate counts */
  const elbowRules = useMemo(() => resolveGutterRules(rules.over), [rules.over]);
  /** #5149: «D9 · 20′» in the mark of every downspout — the feet the estimate takes (its version's rule), in the company's format */
  const dsLenText = useCallback((x: DrawnDownspout, run: DrawnRun["attrs"]) => {
    const ft = dsLabelFt(x, run, rules.over);
    return ft > 0 ? fmtLen(ft * 12, ch.lenFormat) : undefined;
  }, [rules.over, ch.lenFormat]);
  /** the downspouts it puts by itself (#1246): the company's setting — one per `runPerDsFt` of chain, `dsEdgeIn` from the end */
  const autoDs = useMemo(() => { const r = readRules(settings); return r.dsAuto ? { spacingIn: r.runPerDsFt * 12, edgeIn: r.dsEdgeIn } : null; }, [settings]);
  // #4153: a NEW drawing asks first which gutter and downspout (`asksNew`: once, when the screen opens — never for one opened again)
  // decided once, the first moment the module's access is known to allow drawing (code-review #4153 №2: a cold start straight onto the
  // canvas gets the access a moment later) — never again after that, and not when a line is already there
  const [asking, setAsking] = useState(false);
  const askDecided = useRef(false);
  const newAtOpen = useRef(params.m).current;
  useEffect(() => {
    if (askDecided.current || !canSave) return;
    askDecided.current = true;
    if (asksNew({ m: newAtOpen, canSave, askNew: readRules(settings).askNew }) && cur.current.drawing.runs.length === 0) setAsking(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canSave, settings]);
  const [askDraft, setAskDraft] = useState<NewDefaults | null>(null);

  const [drawing, setDrawingRaw] = useState<Drawing>(EMPTY);
  /** #4230 Б: every drawing the canvas shows has its parts numbered — a new part gets the next ordinal, a part brought back keeps its own,
   *  in the parts' order (canvas/seq.ts); the numbered drawing is returned for `cur` */
  const setDrawing = useCallback((next: Drawing): Drawing => {
    const n = withSeq(next, cur.current.drawing);
    setDrawingRaw(n);
    return n;
  }, []);
  const [hist, setHist] = useState<History>({ past: [], future: [] });
  const histRef = useRef(hist);
  histRef.current = hist;
  /** the properties window's draft (DS §7.3, winDraft.ts): the drawing and history before its first edit; null — no edit in it yet */
  const [winDraft, setWin] = useState<WinStart>(null);
  const winRef = useRef<WinStart>(null);
  /** a commit that comes from the window (its edits stay one draft); any other commit keeps the window's edits as they are */
  const inWin = useRef(false);
  const [m, setM] = useState<MeasurementRow | null>(null);
  /** #4615: opened by its address and not read yet — the canvas takes no drawing (`readWait.ts`) */
  const waitRead = waitsForRead(params.m, !!m);
  /** DS Б12: a wait under `motion.spinnerDelayMs` shows nothing (online the data mostly comes at once — no flash); offline — at once */
  const [waitShown, setWaitShown] = useState(false);
  useEffect(() => {
    if (!waitRead) return setWaitShown(false);
    if (!store.online) return setWaitShown(true);
    const tm = setTimeout(() => setWaitShown(true), motion.spinnerDelayMs);
    return () => clearTimeout(tm);
  }, [waitRead, store.online]);
  const [savedOnce, setSavedOnce] = useState(false);
  const [tool, setTool] = useState<Tool>("line");
  const [story, setStoryN] = useState<Story>(1);
  const [selected, setSelected] = useState<string | null>(null);
  /** spec 72 §4 (#3300): a downspout just set down — its window shows the height only until «Ещё свойства ›» */
  const [dsBrief, setDsBrief] = useState<string | null>(null);
  /** the gutter whose whole window «Ещё свойства ›» asked for: opened once the length window has gone (#743) */
  const moreAfter = useRef<string | null>(null);
  useEffect(() => {
    if (dsBrief && selected !== dsBrief) setDsBrief(null);
  }, [selected, dsBrief]);
  /** a cap picked on its own (#1855): the gutter is `selected`, this end its picked cap; gone when another thing is picked */
  const [pickedEnd, setPickedEnd] = useState<PickedEnd>(null);
  useEffect(() => { if (pickedEnd && pickedEnd.id !== selected) setPickedEnd(null); }, [selected, pickedEnd]);
  /** a corner picked (#3066, spec 33-canvas-ui §3 «нажатие — выбрать угол»): the corner, not its gutter — nothing else is `selected` then */
  const [pickedCorner, setPickedCorner] = useState<string | null>(null);
  useEffect(() => { if (selected && pickedCorner) setPickedCorner(null); }, [selected, pickedCorner]);
  // the drawing changed (a gutter drawn, an end pulled, the length set): what is picked is the gutter, not its cap — the lift of a
  // stroke on the web is a tap on its end
  const drawnAt = useRef<{ d: unknown; at: number }>({ d: null, at: 0 });
  useEffect(() => {
    if (drawnAt.current.d === drawing) return;
    drawnAt.current = { d: drawing, at: Date.now() };
    setPickedEnd(null);
  }, [drawing]);
  const [place, setPlace] = useState<ToolbarPlace>("bottom");
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<PlanView | null>(null);
  const [ghost, setGhost] = useState<{ a: P; b: P } | null>(null);
  const [ghostChip, setGhostChip] = useState({ w: 0, h: 0 });
  // a free end being swung (#818): the standing end, the end under the finger and the angle between — the chip beside it
  const [swing, setSwing] = useState<{ a: P; b: P; deg: number } | null>(null);
  /** 390: the attribute sheet is open (820/1280 show the panel whenever something is picked) */
  const [sheet, setSheet] = useState(false);
  /** the properties of NEW gutters / downspouts of this drawing (#1563 PR B): set by two taps on a tool; none — the company's defaults */
  const [newDef, setNewDef] = useState<NewDefaults>({});
  /** «Новые желоба» / «Новые водостоки» open (a sheet on the phone, the side column wider) */
  const [newSheet, setNewSheet] = useState<Tool | null>(null);
  /** the window «Новые …» edits a draft; «Сохранить» makes it the drawing's, «Закрыть» drops it (#2987: one window, one way to save) */
  const [newDraft, setNewDraft] = useState<NewDefaults | null>(null);
  /** «Новые — так же» in a gutter's / downspout's own window (#2987): on «Сохранить» the next ones are drawn like it */
  const [alsoNew, setAlsoNew] = useState(false);
  /** 390: the sheet of the measurement's photos */
  const [photoSheet, setPhotoSheet] = useState(false);
  /** «Ещё»: «Вернуть» and where the toolbar sits — rare, off the main row (П20.8) */
  // «⋯» → «Слои» (the place of the toolbar is by its grip since #2156; «Точность замера» gone, #1764)
  const [moreSheet, setMoreSheet] = useState<"acc" | "layers" | null>(null);
  // the layers of the view (#930): on this screen only, not saved with the measurement; all on to begin with
  const [layers, setLayers] = useState({ grid: true, labels: true, ds: true });
  // «Чертёж по фото» (#3557): the plan under the drawing is shown or not — on this screen only, like the layers; its brightness is the measurement's
  const [showPlan, setShowPlan] = useState(true);
  const [planSource, setPlanSource] = useState(false);
  /** the gutter just drawn: its length by hand at once (просьба основателя 08.11) */
  const [quickRun, setQuickRun] = useState<string | null>(null);
  // #3919: the unit picked in a length window — the next length windows of this canvas open in it; leaving the canvas (or another
  // measurement) gives the company's format back; never stored (the unit's setting is the company's)
  const [lenUnit, setLenUnit] = useState<LenUnit | null>(null);
  /** a length label tapped (founder 09.11): the length of that gutter, without its properties */
  const [lenEdit, setLenEdit] = useState<string | null>(null);
  /** the length sheet is open for a gutter that grew straight on from its end (not a new one): «Отменить» undoes the growth */
  const quickGrew = useRef(false);
  const sceneRef = useRef<Scene | null>(null);
  /** the corner tapped: inside / outside (founder 08.11) */
  const [cornerSheet, setCornerSheet] = useState<string | null>(null);
  /** «Проверка чертежа» (spec 79 §5.2); `?checks=1` (the review's «Показать») opens it with the canvas */
  const [checksOpen, setChecksOpen] = useState(false);
  // #4189: a downspout whose window opens once «Проверка чертежа» has gone (its bottom has no length — the field is there)
  const dsAfterChecks = useRef<string | null>(null);
  /** #4508: «Сделать одинаковыми» — its sheet opens once «Проверка чертежа» has gone (never two windows at once, #743) */
  const sameAfterChecks = useRef<DrawingHint | null>(null);
  const [sameFor, setSameFor] = useState<DrawingHint | null>(null);
  // «Конец желоба» (a double tap on a free end, #1273): the run and its end
  const [endSheet, setEndSheet] = useState<{ id: string; end: 0 | 1 } | null>(null);
  /** «Где левый End Cap? Нажмите на конец» (#5149, founder 24.12): the gutter just drawn whose face side only a person can say; it never blocks — any
   *  other step (a downspout, another gutter, a tap elsewhere) leaves the program's guess */
  const [askCap, setAskCap] = useState<string | null>(null);
  const askRef = useRef<{ id: string; answer: (end: 0 | 1) => void } | null>(null);
  /** the gutters whose face was just flipped from the end cap's window (#3830 п.4): lit for `blinkSteps × blinkStepMs` (0.5 s) */
  const [faceFlash, setFaceFlash] = useState<readonly string[] | null>(null);
  useEffect(() => {
    if (!faceFlash) return;
    const id = setTimeout(() => setFaceFlash(null), motion.blinkSteps * motion.blinkStepMs);
    return () => clearTimeout(id);
  }, [faceFlash]);
  // the last tap on the canvas: a second one on the same object inside `motion.doubleTapMs` is a double tap (spec 33 §3); a single tap never waits for it
  const lastTap = useRef<LastTap | null>(null);
  // the window a double tap is about to open (`afterTap`): gone with the screen and with the tool
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (openTimer.current) clearTimeout(openTimer.current); }, []);
  useEffect(() => { if (openTimer.current) { clearTimeout(openTimer.current); openTimer.current = null; } }, [tool]);
  /** a downspout just put blinks, then its sheet opens (#1763, DS §19а): `motion.blinkSteps` beats of `motion.blinkStepMs` (≈0.5 s), the
   *  order and time are `blinkPlan` (canvas/dsBlink.ts, unit-tested); `dim` — its off beat. Reduce motion: no blink, the sheet at once */
  const [fresh, setFresh] = useState<string | null>(null);
  const [dim, setDim] = useState(false);
  const reduce = useReducedMotion();
  const reduceRef = useRef(reduce);
  reduceRef.current = reduce;
  // the sheet of the downspout just put, waiting for its blink to end: any next tap, a tool change or leaving the screen cancels it
  const sheetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dropSheetTimer = () => { if (sheetTimer.current) { clearTimeout(sheetTimer.current); sheetTimer.current = null; } };
  useEffect(() => dropSheetTimer, []);
  useEffect(dropSheetTimer, [tool]);
  useEffect(() => {
    const plan = blinkPlan(reduce);
    if (!fresh || !plan.steps) return setFresh(null);
    let n = 0;
    setDim(dimAt(0));
    const iv = setInterval(() => {
      n += 1;
      if (n >= plan.steps) {
        clearInterval(iv);
        setDim(false);
        setFresh(null);
      } else setDim(dimAt(n));
    }, plan.stepMs);
    return () => { clearInterval(iv); setDim(false); };
  }, [fresh, reduce]);
  /** the hint of the tool just picked; gone after the first thing done with it (П20.8) */
  const [hint, setHint] = useState<Tool | "select" | "move" | null>(null);
  const live = useLive();
  const viewNow = view ?? NO_VIEW;
  // pan with two fingers and pinch: they run together with the one-finger draw and tap below (a second finger
  // cancels the stroke — founder 09.11: the pinch never came once the first finger had moved)
  // the limits of the scale (#1281): the whole drawing in a quarter of the screen at the farthest, 1″ as big as a finger's target at the nearest
  const zoomLim = useMemo(() => zoomLimits(drawing.runs.flatMap((r) => [r.a, r.b]), size.w > 0 ? size : { w: 390, h: 844 }, space[8], sizes.hitMin), [drawing.runs, size]);
  /** a finger (or the mouse) touched the screen: from now the view is the person's, it never fits itself again (rule 27) */
  const touched = useRef(false);
  const onTouchView = useCallback((v: PlanView) => {
    touched.current = true;
    setView(v);
  }, []);
  // a pinch or a pan commits through `onTouchView`: the view is the person's even if the touch never reached the JS responder (#1667 review)
  /** the turn of the canvas by two fingers (#2988, radians; 0 — north up): kept when the fingers lift — the labels turn back by it, «север вверх» shows */
  const [turnRad, setTurnRad] = useState(0);
  const canvas = useCanvasGestures(viewNow, onTouchView, live, 2, { lim: zoomLim, viewport: size.w > 0 ? size : { w: 390, h: 844 }, onEdge: () => haptics.selection() }, { onTurn: setTurnRad, onSnap: () => haptics.selection() });
  /** where the canvas stands in the window: a finger's point on a turned canvas is read from its absolute place (#2988) */
  const canvasBox = useRef<React.ComponentRef<typeof View>>(null);
  const canvasAt = useRef<[number, number]>([0, 0]);
  /**
   * The finger's point on the drawing's surface (its own px, as `e.x, e.y` were): not turned — the event's own point, as ever; turned (#2988)
   * — the absolute point → the canvas → the unturned frame (`toInner`) → less the live scale and shift. The same on an iPhone and the web
   * (inside a turned view their local points differ)
   */
  const pt = (e: { x: number; y: number; absoluteX?: number; absoluteY?: number }): [number, number] => {
    const th = live.r.value;
    if (!th || e.absoluteX === undefined || e.absoluteY === undefined) return [e.x, e.y];
    const q = toInner(th, live.cx.value, live.cy.value, e.absoluteX - canvasAt.current[0], e.absoluteY - canvasAt.current[1]);
    const k = live.s.value || 1;
    return [(q.x - live.tx.value) / k, (q.y - live.ty.value) / k];
  };
  /** «Север вверх» (spec 33 П39): back to 0° about the canvas's centre — the point at the centre stays (no shift is needed) */
  /** #4161 (founder 10.12: «я на неё нажимал, и оно… крутило чертеж по кругу»; leader's decisions 11.12 by the design- and crm-review): the
   *  compass turns the view on to the next side, counter-clockwise (N → E → S → W at the top) — four presses bring north up again; the whole
   *  drawing is fitted into the turned canvas (about the canvas's centre it left the screen), a tick, the toast names the side at the top.
   *  Only the view turns: the drawing, its L / R and every PDF stay as they are */
  const turnNext = () => turnTo(nextQuarter(live.r.value));
  /** #4210 (Maps: a tap on its compass is north at once): a long press on the compass — north up, the short way; one press of «ещё раз» not
   *  needed. North already up — the view stays, the tick and the toast still say it */
  const turnNorth = () => turnTo(northTurn(live.r.value), true);
  const turnTo = (to: number, long = false) => {
    const end = normAngle(to) || 0; // a full round gives −0: north is 0
    const { drawing: d, size: s } = cur.current;
    const moves = (normAngle(live.r.value) || 0) !== end;
    if (moves && s.w > 0 && d.runs.length) {
      touched.current = true; // the person's view now: it does not fit itself back unturned
      // room for the labels, which stay level on a turned canvas (both reviewers 11.12: «№ 1 · 34′ 11″» beside an upright gutter was
      // cut by the edge): each label counted where it stands — its point, its offset, its box (#4243: the widest one on every side made
      // north up on 390 half the size of the opening's fit) — inside the canvas's own insets
      const pts = [...d.runs.flatMap((r) => [r.a, r.b]), ...planPtsRef.current], ls = scene ? fitLabels(scene, d, viewNow, { th: end, gap: dt.labelGap, dsPad: DS_MARK_R }) : [];
      setView(clearOfCompass((m) => fitTurned(pts, s, m, end, ls), pts, end, s));
    }
    if (moves) {
      live.r.value = withTiming(to, { duration: reduce ? 0 : motion.durBase }, (done) => {
        if (done) live.r.value = end;
      });
      setTurnRad(end);
    }
    // a long press is felt when it fires, as every long press (DS §15.6 «Действие по долгому нажатию»); a press — the light tick
    if (long) haptics.medium();
    else haptics.selection();
    // one toast for a series of presses (both reviewers 11.12: three «Сверху: …» stacked over the drawing) — the next press takes it over
    const prev = turnToast.current;
    turnToast.current = toast.show(t("mod.gutters.draw.turnTop", { side: t(`mod.gutters.draw.side.${sideUp(end)}`) }), undefined, prev !== null && toast.showing(prev) ? { grow: prev } : undefined);
  };
  /** the toast of the compass's last press (#4161): the next press takes it over instead of stacking another */
  const turnToast = useRef<number | null>(null);

  // the latest values for gesture callbacks and the delayed save
  const storyOn = useRef<Story>(1);
  const cur = useRef({ drawing, view, tool, story, selected, pickedCorner, m, canSave, ch, layers, autoDs, size, newDef, wide });
  cur.current = { drawing, view, tool, story, selected, pickedCorner, m, canSave, ch, layers, autoDs, size, newDef, wide };
  // the store of this render for the save that runs later (module.op through the core's queue)
  const storeRef = useRef(store);
  storeRef.current = store;
  const mid = useRef(typeof params.m === "string" && params.m ? params.m : Crypto.randomUUID()).current;
  const mstore = useRef(makeModuleStore(() => storeRef.current, mid)).current;
  const saver = useRef(makeSaver(mstore)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** the address names the measurement after its first save, once, and only while this screen is shown (review M5a №5) */
  const named = useRef(!!params.m);
  const shown = useRef(true);

  /** #811: the measurement is read once, when the company's data is on the phone (a cold start in the cloud gets it a moment later) */
  const read = useRef(false);
  useEffect(() => {
    if (!store.companyLoaded || read.current) return;
    let on = true;
    // the draft M4b kept on the phone (device-wide, no owner): not moved into a company — it would go to whoever is
    // signed in (review M5a №6); M4b never reached the phones' channel
    void forgetOldDraft();
    void mstore.load().then((v) => {
      if (!on) return;
      read.current = true;
      if (v) {
        const d = fromElements(v.elements);
        // «saved» is what the screen would write for this drawing: only a real change is sent — opening the canvas
        // never turns a ready measurement into a draft (review M8b №7, e2e 154)
        saver.seed(toElements(d, mid), v.m);
        // an old drawing may have a gutter lying on another (#1256): cleaned once, here, keeping the one with the smallest id; the write
        // below is a real change, so an estimate made of this drawing says «Чертёж изменён» (#1314 review); «Отменить» puts it back
        const clean = withoutDuplicates(d);
        // #4230 Б: an old drawing is numbered in the order this phone shows it — written with its first real edit only (canvas/draftStore.ts)
        setDrawingRaw(numberMissing(clean));
        // read-only (or the module off): nothing is written, so nothing is said — the toast would come at every opening (director, 13.11)
        if (clean !== d && cur.current.canSave) {
          later.current();
          toast.show(t("mod.gutters.draw.dupCleaned"), localUndo(() => commit(d, cur.current.drawing)));
        }
      }
      // a new one from a lead or a property is linked to it (S4g); from home — a draft without either (S1b)
      const one = (x: string | string[] | undefined) => (typeof x === "string" && x ? x : null);
      setM(v?.m ?? { id: mid, label: null, status: "draft", accuracy: "rough", propertyId: one(params.property), leadId: one(params.lead) });
    });
    return () => {
      on = false;
    };
  }, [store.companyLoaded]);
  useEffect(() => {
    let on = true;
    void loadToolbarPlace().then((p) => on && setPlace(p));
    return () => {
      on = false;
    };
  }, []);

  // «вписать» keeps the drawing clear of what lies over the canvas (#1667): the header on top, the toolbar and the summary
  // chips at the bottom, the toolbar at a side — measured below (`covers`), plus the old margin
  const coverRef = useRef<Insets>({ t: 0, r: 0, b: 0, l: 0 });
  /** `covers` of the last layout, for the words of the canvas: none stands under the header or the plate (#5149) */
  const [clear, setClear] = useState<Insets>();
  /** the free space of the canvas: what lies over it (the header, the toolbar, the chips) and the room for the labels */
  const freeInsets = useCallback((): Insets => {
    const c = coverRef.current;
    // the old margin (room for the length labels beside a line) and one step more where something lies over the canvas, so a
    // label never touches the header, the toolbar or the chips (#1667 design review: it was 6–9 px off the toolbar)
    const g = space[8];
    const e = (x: number) => (x > 0 ? x + space[4] : 0);
    return { t: e(c.t) + g, r: e(c.r) + g, b: e(c.b) + g, l: e(c.l) + g };
  }, []);
  /** #4244: where the compass stands on the canvas (its own layout, screen px; none — not shown yet) */
  const [compassAt, setCompassAt] = useState<ScreenBox | null>(null);
  /** the house in volume (the 3D trial): how it is looked at, `home` — as it opens; null — the drawing. A look only: nothing of the drawing changes there */
  const [look, setLook] = useState<Look | "home" | null>(() => (params.view === "3d" ? "home" : null)); // `view=3d` — a link straight into the volume
  /** what was tapped there: its word is on the screen («D3 · 10′», a wall — «40′») */
  const [picked3, setPicked3] = useState<Picked | null>(null);
  /** a fit kept clear of the compass (#4244): done as always, and again with the top lower only when a line comes into its corner — the
   *  corner has the margin the header has (a cover + space[4], + the labels' room space[8], `freeInsets`), so the labels by a line are
   *  kept off it too; an empty corner costs nothing. The lines, not the labels' boxes: after a turn the labels are laid out again, and their
   *  places from before the turn put «AAA» into an empty corner (design-review #4244, 390) */
  const clearOfCompass = useCallback(
    (made: (m: Insets) => PlanView, pts: readonly (readonly [number, number])[], th: number, s: { w: number; h: number }): PlanView => {
      const labels: readonly FitLabel[] = [];
      const m = freeInsets();
      const v = made(m);
      if (!compassAt || !pts.length) return v;
      const g = space[4] + space[8];
      const corner = { x0: compassAt.x0 - g, y0: 0, x1: s.w, y1: compassAt.y1 + g };
      if (!hitsBox(pts, labels, v, th, s, corner)) return v;
      // the least top margin that leaves the corner empty (design-review #4244: all of the compass's height cost 820 a tenth of the size
      // where the drawing reached in by 3 px) — by halving, below the compass at most
      const top = Math.max(m.t, compassAt.y1 + g);
      let lo = m.t, hi = top;
      for (let i = 0; i < 12 && hi - lo > 1; i++) {
        const mid = (lo + hi) / 2;
        if (hitsBox(pts, labels, made({ ...m, t: mid }), th, s, corner)) lo = mid;
        else hi = mid;
      }
      return made({ ...m, t: hi });
    },
    [freeInsets, compassAt],
  );
  /** #4248: the scene the fit counts the labels by (set below, with the canvas's own label options) */
  const fitSceneRef = useRef<((d: Drawing, v: PlanView, s: { w: number; h: number }, th?: number) => Scene) | null>(null);
  /** the plan's sheet on the canvas (set below): the view takes it in with the drawing — the canvas opens on the plan (#3557) */
  const planPtsRef = useRef<[number, number][]>([]);
  const fit = useCallback((d: Drawing, s: { w: number; h: number }, th = 0) => {
    const pts = [...d.runs.flatMap((r) => [r.a, r.b]), ...planPtsRef.current];
    // room for each length and downspout word where it wants to stand — outside from the house (#4248: by the edge a vertical gutter's
    // length went to the house side); the labels are counted once, at the plain fit: their offsets are px, the same at any scale
    const v0 = fitView(pts, s, freeInsets());
    const sc = d.runs.length ? fitSceneRef.current?.(d, v0, s) : undefined;
    const long = new Map(d.runs.map((r) => [`len:${r.id}`, { w: textWidth(fmtLen(runLengthIn(r), ch.lenFormat), LABEL_FONT, space[1]), up: (Number(r.attrs.story) || 1) > 1 }]));
    // #5149: a wall that runs up the screen counts its length alone — the number gives way to a bigger house; the wide marks («D5 · 10′») and the
    // caps' letters are counted too, so all of it stands `space[3]` off the edge
    const c0 = Math.cos(th), s0 = Math.sin(th), upright = (r: Drawing["runs"][number]) => { const x = r.b[0] - r.a[0], y = r.a[1] - r.b[1]; return Math.abs(s0 * x + c0 * y) > Math.abs(c0 * x - s0 * y); };
    const alone = new Set(d.runs.filter(upright).map((r) => `len:${r.id}`));
    const words: FitLabel[] = sc ? [
      ...fitLabels({ ...sc, labels: sc.labels.map((l) => (alone.has(l.id) && !long.get(l.id)!.up ? { ...l, w: Math.min(l.w, long.get(l.id)!.w) } : l)) }, d, v0, { th, gap: dt.labelGap, dsPad: DS_MARK_R }),
      ...sc.caps.map((x): FitLabel => ({ at: toPlan(v0, x.at), off: [x.dir[0] * LABEL_FONT, x.dir[1] * LABEL_FONT], w: LABEL_FONT, h: LABEL_FONT })),
    ] : [];
    const marks: FitLabel[] = sc ? [
      // a mark as wide as its words, with its knee; by a corner of a wall up the screen it stands outside, beside the corner's sign
      ...sc.ds.flatMap((x): FitLabel[] => {
        const own = d.downspouts.find((q) => q.id === x.id), run = own && d.runs.find((r) => r.id === own.runId), len = run && dsLenText(own, run.attrs);
        if (!len || x.outlet) return [];
        const w = textWidth(`${x.text} · ${len}`, LABEL_FONT, dt.labelGap), knee = x.elbows + x.offsets ? DS_MARK_R + space[2] : 0, up = upright(run);
        const byCorner = up && sc.corners.some((k) => Math.hypot(k.at[0] - x.at[0], k.at[1] - x.at[1]) < 2 * DS_MARK_R), out = byCorner ? (w + knee) / 2 + dt.dsR : 0;
        return [{ at: toPlan(v0, x.at), off: [x.out[0] * out, x.out[1] * out], w: byCorner || !up ? w + (up ? knee : 0) : w + 2 * knee, h: 2 * DS_MARK_R + (up ? 0 : 2 * knee) }];
      }),
    ] : [];
    // #5149: a wall by the edge whose length has no room there («40′» left of the house at 390): its length alone is counted too, and the
    // margin (`space[8]`, the room of words nobody counted) gives way to it: the biggest house with the most lengths
    const made = (more: number, ls: readonly FitLabel[], add: readonly FitLabel[] = []) => clearOfCompass((m0) => { const m = { ...m0, l: m0.l + more, r: m0.r + more }, all = [...ls, ...add]; return all.length ? fitTurned(pts, s, m, th, all) : fitView(pts, s, m); }, pts, th, s);
    // a view is judged by what it says: the walls' lengths, then what stands closer than `space[3]` to the edge, then the downspouts' lengths, then the bigger house
    const judge = (v: PlanView) => {
      const x = fitSceneRef.current?.(d, v, s, th), off = space[3] - 1;
      const have = new Set(x?.labels.filter((l) => l.id.startsWith("len:")).map((l) => l.id));
      const xOf = (q: readonly [number, number]) => (th ? toOuter(th, s.w / 2, s.h / 2, q[0], q[1]).x : q[0]);
      const inside = (at: number, l: number, r: number) => at - l >= off && at + r <= s.w - off;
      const marked = x?.ds.filter((q) => q.pill && inside(xOf(q.at), DS_MARK_R + q.pill.more[0], DS_MARK_R + q.pill.more[1])).length ?? 0;
      const kneeAt = (q: NonNullable<typeof x>["ds"][number], way: 1 | -1) => (q.elbows + q.offsets && Math.round(th ? toOuter(th, 0, 0, q.out[0], q.out[1]).x : q.out[0]) === way ? DS_MARK_R + dt.runW : 0);
      const close = (x?.labels.filter((l) => !inside(xOf([l.x, l.y]), l.w / 2, l.w / 2)).length ?? 0) + (x?.ds.filter((q) => !inside(xOf(q.at), DS_MARK_R + (q.pill?.more[0] ?? 0) + kneeAt(q, -1), DS_MARK_R + (q.pill?.more[1] ?? 0) + kneeAt(q, 1))).length ?? 0);
      return { v, have, marked, close };
    };
    const better = (a: ReturnType<typeof judge>, b: ReturnType<typeof judge>) => a.have.size - b.have.size || b.close - a.close || a.marked - b.marked || a.v.k - b.v.k * 1.001;
    const tight = space[3] - space[8]; // the margin of words nobody counted: every word is counted now
    let best = judge(made(tight, words));
    const take = (v: PlanView) => { const x = judge(v); if (better(x, best) > 0) best = x; };
    if (marks.length && fitSceneRef.current) take(made(tight, [...words, ...marks]));
    // a mark still too near the edge: a little smaller, while every length said is still said
    if (fitSceneRef.current) for (let step = tight + space[1]; step <= 0 && best.close; step += space[1]) take(made(step, words));
    // the words are counted at one scale, and a crowded house (one storey inside the other, 14 marks) moves them far off its walls there: the plain margins are tried too
    if (best.have.size < d.runs.length && fitSceneRef.current) for (let step = tight; step <= space[8] && best.have.size < d.runs.length; step += space[2]) take(made(step, []));
    if (best.have.size < d.runs.length && fitSceneRef.current) {
      // the same view on a sheet wider than the screen: what the edge hid stands there
      const P = s.w, wide = { ...best.v, ox: best.v.ox + P, oy: best.v.oy + P };
      const hid = fitSceneRef.current(d, wide, { w: s.w + 2 * P, h: s.h + 2 * P }), have = best.have;
      const add = fitLabels({ ...hid, labels: hid.labels.filter((l) => long.has(l.id) && !have.has(l.id)).map((l) => ({ ...l, w: Math.min(l.w, long.get(l.id)!.w) })) }, d, wide, { th, gap: dt.labelGap, dsPad: DS_MARK_R });
      for (const step of [tight, tight / 2, 0]) if (best.have.size < d.runs.length) take(made(step, words, add));
    }
    return best.v;
  }, [clearOfCompass, freeInsets, ch.lenFormat, dsLenText]);

  const later = useRef<() => void>(() => {});
  // #1912: «Обновить» must not reload under a stroke or an unwritten change: while one lasts, this screen is a sheet with unsaved work
  const [touching, setTouching] = useState(false);
  const [unsent, setUnsent] = useState(false);
  const unsavedNow = canvasUnsaved({ touching, unsent });
  useEffect(() => {
    if (!unsavedNow) return;
    return registerDirtySheet({ ask: () => flushRef.current() });
  }, [unsavedNow]);
  const flushRef = useRef<() => void>(() => {});
  /** the address gets the measurement's id at its first edit (a reload opens it again) — only while this screen is shown */
  const nameIt = () => {
    const mm = cur.current.m;
    if (named.current || !mm || !cur.current.canSave || !shown.current) return;
    named.current = true;
    router.setParams({ m: mm.id });
  };
  const flush = useCallback(() => {
    const { drawing: d, m: mm, canSave: ok } = cur.current;
    if (!mm || !ok) return;
    if (shown.current) setUnsent(true);
    void saver.flush(mm, toElements(d, mm.id)).then((r) => {
      if (shown.current) setUnsent(unsentAfter(r)); // #1912: a failed write stays «unsent» until it lands
      if (r === "saved") {
        if (!shown.current) return;
        setSavedOnce(true);
        // a reload (web) or «back» and in again opens this measurement, not a new one
        if (!named.current) {
          named.current = true;
          router.setParams({ m: mm.id });
        }
      }
      // the write failed: its change is still unsent — try again a bit later
      else if (r === "failed") later.current();
    });
  }, [saver]);
  flushRef.current = flush;
  // a gesture ended: write 1 s later (the queue gets one write per gesture, not per movement — П14.2 №5)
  later.current = () => {
    if (timer.current) clearTimeout(timer.current);
    if (shown.current) setUnsent(true);
    timer.current = setTimeout(flush, SAVE_AFTER_MS);
  };
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
    flush();
    shown.current = false;
  }, [flush]);
  // the app leaves (sent to the background, the tab hidden, the page left): what is unsent is written right then
  useEffect(() => onAppLeave(flush), [flush]);

  /** one finished edit: history, the drawing, the save */
  const commit = useCallback(
    (edited: Drawing, prev = cur.current.drawing, placed = false) => {
      // a guard on the whole gutter stays on the whole of it when its length changes (#5149)
      const made = keepFullGuards(prev, edited);
      // every chain a change touched has its downspout(s) by itself (spec 33-gutters-ds-auto, #1246): one step of «Назад» with the change
      const next = commitAuto(made, prev, placed, cur.current.canSave && cur.current.autoDs ? { ...cur.current.autoDs, attrs: dsFor(cur.current.ch, cur.current.newDef), ch: cur.current.ch, newId: () => Crypto.randomUUID() } : null);
      if (next === prev) return;
      // the program took automatic downspouts off (the chain wants fewer now: shorter, joined, split) or put more on a line that was there: said,
      // with «Вернуть» — the edit stays, what the program did does not (#1246, #5149; canvas/dsUndo.ts)
      const step = dsStep(prev, made, next);
      if (step) announceDs.current(next.downspouts.length, step);
      // a downspout put by the program must not stand unseen: the layer of downspouts is switched on (#1246 review)
      if (next.downspouts.length > prev.downspouts.length && !cur.current.layers.ds) setLayers((x) => ({ ...x, ds: true }));
      setHint(null);
      const w = inWin.current ? null : winRef.current;
      if (w) {
        // an edit beside the window (820/1280: the canvas under the open column): the window's edits are kept, as one step
        winRef.current = null;
        setWin(null);
        setHist(pushHistory(winSave(w, prev, histRef.current), prev));
      } else setHist((h) => pushHistory(h, prev));
      const shown = setDrawing(next);
      // written at once, not a second later (founder 09.11: «отвлёкся, смахнул, обновилось — чертёж пропал»; e2e 213):
      // the drawing goes into the phone's copy of the data on every finished edit, and the address names the
      // measurement now — a reload, an update or a killed app opens this one, not a new empty one
      cur.current = { ...cur.current, drawing: shown };
      nameIt();
      flush();
    },
    [],
  );

  const tolIn = () => FINGER / (cur.current.view?.k ?? 1);
  /** the width of a magnet's window in plan inches (pixels, not degrees: the same on a 3 ft and a 30 ft gutter) */
  const snapIn = () => SNAP_PX / (cur.current.view?.k ?? 1);
  const plan = (x: number, y: number): P => (cur.current.view ? toPlan(cur.current.view, [x, y]) : [0, 0]);

  // one finger: draw a run, or drag an end of the picked run
  const dragRef = useRef<Stroke | null>(null);
  /** the drawing when no finger is on the canvas (spec 79 С7): the checks are counted from it */
  const [settled, setSettled] = useState<Drawing>(EMPTY);
  useEffect(() => {
    if (!dragRef.current && !ghost) setSettled(drawing);
  }, [drawing, ghost]);
  /** «Показать» on the review (spec 79 §5.2): the canvas opens with «Проверка чертежа» — once, when the drawing is there */
  const checksParam = useLocalSearchParams<{ checks?: string }>().checks;
  const askChecks = useRef(checksParam === "1");
  useEffect(() => {
    if (!askChecks.current || !settled.runs.length) return;
    askChecks.current = false;
    setChecksOpen(true);
  }, [settled]);
  /** a stroke just ended and no finger has touched down since: on the web the lift of a drag is also a tap on the spot — not a tap on an end cap (it turned the new line's face, #854) */
  const liftTap = useRef(false);
  /** what the line being drawn is held by (`drawSnap`): a tick on entering a snap, none while it stays */
  const lineSnap = useRef<string | null>(null);
  // where the finger touched down: the pan activates only after it has moved a little
  const downAt = useRef<[number, number]>([0, 0]);
  // when it touched down: held still before moving = a long press (founder 08.11: from an end cap — a new line)
  const downTime = useRef(0);
  /** the «joint of three ends» toast was shown in this drag (#1282) */
  const threeShown = useRef(false);
  // #1330: the «would lie along another gutter» toast — once a drag
  const alongShown = useRef(false);
  /** the hold that picks something up (canvas/holdLift.ts, #1272): the state of this touch, its timer, and what is lifted (the point is drawn bigger) */
  const hold = useRef<Hold>("idle");
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [lifted, setLifted] = useState<Lift | null>(null);
  const clearHold = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
  };
  useEffect(() => clearHold, []); // the screen is left with a touch down: no timer left running
  /** the touch took something (at its first move): `light` once, unless the hold did it already; the point is lifted */
  const takeTick = (target: Lift | null, atOnce = true) => {
    const r = holdMove(hold.current, atOnce);
    hold.current = r.hold;
    if (r.light) haptics.light();
    if (target) setLifted(target);
  };
  /** the hold ran out with the finger still: if it is on something that can be taken, `light` and the lifted look — before any move */
  const liftAtHold = () => {
    holdTimer.current = null;
    const target = dragRef.current || !cur.current.canSave ? null : liftTarget(withoutDs(cur.current.drawing, !cur.current.layers.ds), plan(downAt.current[0], downAt.current[1]), tolIn());
    const r = holdFire(hold.current, !!target);
    hold.current = r.hold;
    if (!r.light || !target) return;
    haptics.light();
    setSelected(target.id);
    setLifted(target);
  };
  // made once (#1403): a new config on every render registered the gesture again, in the middle of a pinch too
  const pan = usePanGesture(useJsGestureConfig<NonNullable<Parameters<typeof usePanGesture>[0]>>({
    runOnJS: true,
    maxPointers: 1,
    simultaneousWith: [canvas.pinch, canvas.pan, canvas.rot],
    onBegin: (e) => {
      setTouching(true);
      downAt.current = pt(e);
      downTime.current = Date.now();
      threeShown.current = false;
      alongShown.current = false;
      // held on an end, a corner or a downspout for longPressMs without moving: picked up AT ONCE, before the finger goes (#1272, founder
      // 12.11: «не чувствую момента, когда можно тянуть»); the drag after it has no second «взял»
      hold.current = holdBegin().hold;
      setLifted(null);
      clearHold();
      holdTimer.current = setTimeout(liftAtHold, motion.longPressMs);
    },
    onFinalize: () => {
      setTouching(false);
      clearHold(); // let go without moving, or a second finger: nothing changes, no «medium» (the drawing is untouched)
      hold.current = holdCancel(hold.current).hold;
      setLifted(null);
    },
    onActivate: () => {
      clearHold(); // moved: before the hold it is drawing as ever; after it the pick-up was made already
      lineSnap.current = null;
      const { drawing: d, tool: tl } = cur.current;
      const p0 = plan(downAt.current[0], downAt.current[1]);
      const h = hitTest(withoutDs(d, !cur.current.layers.ds), p0, tolIn());
      const held = Date.now() - downTime.current >= motion.longPressMs;
      // An end or a corner taken (#818, П35; founder 12.11: «долгое нажатие работает в любом режиме»). Taken: by a long press on any end
      // with ANY tool, and by a drag from an end with the downspout tool (it has no other use for it; the picked gutter's ring too).
      // Not taken: «Желоб» without a hold — it goes on from the end, as drawing always did: a new line (a corner, or the same gutter
      // grown straight on); from the picked gutter's ring along the gutter it is a pull, across it a new line (#504).
      const endHere = h?.kind === "end" && cur.current.canSave ? h : null;
      if (endHere) {
        const corner = findCorners(d).find((c) => c.runs.some((x) => x.id === endHere.id && x.end === endHere.end));
        const sel = cur.current.selected;
        const ring = endHere.id === sel || (!!corner && corner.runs.some((x) => x.id === sel));
        if (held || (ring && tl !== "line") || tl === "ds") {
          // a joint of three ends moves WHOLE (#4096, founder #4092; spec 33 П35 — it was «стык из трёх концов не двигается»)
          if (corner && !cornerMovable(d, corner.id)) {
            const here = d.runs.find((r) => r.id === endHere.id);
            if (jointEnds(d, corner.at, here).length >= 3) {
              dragRef.current = { kind: "joint", at: corner.at, before: d, from: p0, held: [], tol: snapIn() };
              setSelected(endHere.id);
              takeTick({ kind: "joint", id: endHere.id, at: corner.at }); // picked up (already, if the hold ran out first: #1272)
              return;
            }
            haptics.warning();
            toast.show(t("mod.gutters.draw.hint.threeEnds"));
            return;
          }
          if (corner && cornerMovable(d, corner.id)) {
            dragRef.current = { kind: "corner", cornerId: corner.id, before: d, from: p0, held: [true, true], tol: snapIn(), onEnd: null };
            setSelected(endHere.id);
            takeTick({ kind: "corner", id: endHere.id, cornerId: corner.id }); // picked up (already, if the hold ran out first: #1272)
            return;
          }
          if (!corner && runEnds(d, findCorners(d))[endHere.id]?.[endHere.end]?.kind === "cap") {
            dragRef.current = { kind: "pull", id: endHere.id, end: endHere.end, before: d, from: p0, held: HELD_ORIGINAL, tol: snapIn(), onEnd: null };
            setSelected(endHere.id);
            takeTick({ kind: "end", id: endHere.id, end: endHere.end }); // picked up (already, if the hold ran out first: #1272)
            return;
          }
        }
      }
      // the middle of a gutter held (#4099, founder 10.12: «его можно приподнять и перетащить»): the whole gutter moves, with any tool;
      // a joined end takes its neighbours along (a corner, a joint of three), their far ends stay (spec 33 П35)
      if (held && h?.kind === "run" && cur.current.canSave) {
        dragRef.current = { kind: "run", id: h.id, before: d, from: p0, held: false, tol: snapIn() };
        setSelected(h.id);
        takeTick({ kind: "run", id: h.id }); // picked up (already, if the hold ran out first: #1272)
        return;
      }
      // a downspout under the finger slides along its run (founder 08.11), whatever the tool
      if (h?.kind === "ds" && cur.current.canSave) {
        dragRef.current = { kind: "ds", id: h.id, before: d };
        takeTick({ kind: "ds", id: h.id });
        setSelected(h.id);
        return;
      }
      // «Желоб» from an end continues the gutter (a corner, or the same gutter grown straight on); so does a long press
      // on an end with «Водосток». «Выбрать» (a quick drag that moved an end) is gone (#687): the length is changed by
      // its label or «Свойства»; handles on the ends of the picked gutter come with #682
      if (tl === "line") {
        const a = startAt(d, p0, tolIn());
        // on the picked gutter's ring (a free end): along the gutter it is a pull, across it a new gutter (decided on the first move)
        const cap = h?.kind === "end" && h.id === cur.current.selected && cur.current.canSave && runEnds(d, findCorners(d))[h.id]?.[h.end]?.kind === "cap";
        dragRef.current = { kind: "line", a, ...(cap && h?.kind === "end" ? { pullable: { id: h.id, end: h.end, before: d } } : {}) };
        setGhost({ a, b: a });
      }
    },
    onUpdate: (e) => {
      const g = dragRef.current;
      if (!g) return;
      const p = plan(...pt(e));
      const d = cur.current.drawing;
      // #1330 (П48): a frame refused because a gutter would lie along another — say so once a drag (the last frame stays)
      const why: Refusal = {};
      const sayAlong = () => {
        if (!why.overlap || alongShown.current) return;
        alongShown.current = true;
        haptics.warning();
        toast.show(t("mod.gutters.draw.overlapMove"));
      };
      if (g.kind === "line" && g.pullable) {
        const run = g.pullable.before.runs.find((x) => x.id === g.pullable!.id);
        const far = Math.hypot(p[0] - g.a[0], p[1] - g.a[1]) > tolIn();
        if (run && far && alongAxis(run, g.a, p, tolIn())) {
          // along its own line: the end is taken and follows the finger (it may then leave the line: it swings, #818)
          dragRef.current = { kind: "pull", ...g.pullable, fromLine: true, from: g.a, held: HELD_ORIGINAL, tol: snapIn(), onEnd: null };
          takeTick({ kind: "end", id: g.pullable.id, end: g.pullable.end }); // picked up (the «Желоб» stroke turned into a pull)
          setGhost(null);
          setSelected(g.pullable.id);
          const sw = swingEnd(g.pullable.before, g.pullable.id, g.pullable.end, grabbedEnd(g.pullable.before, g.pullable.id, g.pullable.end, g.a, p), HELD_ORIGINAL, snapIn(), null, why);
          if (sw) setDrawing(sw.drawing);
          sayAlong();
          return;
        }
        if (far) dragRef.current = { kind: "line", a: g.a }; // across: a new gutter, as before
      }
      if (g.kind === "line") {
        // a tick on every snap on entering it: another gutter's end, a step of 45° (DS §15.6); #1258: the ghost by the same decision
        const key = drawSnap(d, g.a, p, tolIn(), undefined, lineSnap.current);
        setGhost({ a: g.a, b: endByKey(g.a, p, key) });
        if (drawTick(key, lineSnap.current)) haptics.selection();
        lineSnap.current = key;
      }
      else if (g.kind === "ds") setDrawing(moveDs(g.before, g.id, p));
      else if (g.kind === "corner") {
        const mv = moveCorner(g.before, g.cornerId, grabbedCorner(g.before, g.cornerId, g.from, p), g.held, g.tol, g.onEnd ?? null, why);
        // none: the joint would land on another gutter's end, or a side would be too short — the last frame stays
        if (mv) {
          setDrawing(mv.drawing);
          const f = findCorners(mv.drawing).find((c) => c.id === g.cornerId);
          const fixed = f ? f.runs.map((x) => mv.drawing.runs.find((r) => r.id === x.id)!).map((r, i) => (f.runs[i]!.end === 0 ? r.b : r.a)) : null;
          if (f && fixed) setSwing({ a: fixed[0]!, b: f.at, deg: mv.deg });
          // a tick on EVERY snap on entering it: a side onto a step / its own direction, the joint onto another gutter's end (DS §15.6, table «место → вибрация» in spec 33)
          if (cornerTick(mv, g)) haptics.selection();
          g.held = mv.keys; // #1258: which magnet holds each side, not only «held»
          g.onEnd = mv.end ?? null;
        }
      }
      else if (g.kind === "joint") {
        // the joint follows the finger by its move from the touch (never jumps to it): every end at it, every far end stays (#4096)
        const mv = moveJoint(g.before, g.at, [g.at[0] + p[0] - g.from[0], g.at[1] + p[1] - g.from[1]], g.held, g.tol, why);
        // none: a side too short or inside out, or onto another gutter's end — the last frame stays
        if (mv) {
          setDrawing(mv.drawing);
          // a tick on entering a magnet (a side onto its own direction or a step of 45°), as the corner's (DS §15.6)
          if (mv.keys.some((k, i) => k !== false && k !== (g.held[i] ?? false))) haptics.selection();
          g.held = mv.keys;
        }
      }
      else if (g.kind === "run") {
        // the gutter follows the finger by its move from the touch (never jumps to it), held on a step of 45° (#4099)
        const mv = moveRun(g.before, g.id, [p[0] - g.from[0], p[1] - g.from[1]], g.held, g.tol, why);
        // none: a neighbour too short or turned over, a corner laid flat, an end onto another gutter's end — the last frame stays
        if (mv) {
          setDrawing(mv.drawing);
          if (mv.key !== false && mv.key !== g.held) haptics.selection(); // a tick on entering a magnet (DS §15.6)
          g.held = mv.key;
        }
      }
      else if (g.kind === "pull") {
        // the end follows the finger (by its move from the touch): along its own line it stays straight and only grows or shrinks,
        // across it swings round the other end, held at 45° steps (#818, П30) — no corridor, no tool to switch to
        const sw = swingEnd(g.before, g.id, g.end, grabbedEnd(g.before, g.id, g.end, g.from, p), g.held ?? null, g.tol, g.onEnd ?? null, why);
        // none: the end would land on another gutter's end — the last frame stays (and is what the lift keeps)
        if (sw) {
          setDrawing(sw.drawing);
          const mv = sw.drawing.runs.find((x) => x.id === g.id);
          if (mv && sw.step !== HELD_ORIGINAL) setSwing({ a: g.end === 0 ? mv.b : mv.a, b: g.end === 0 ? mv.a : mv.b, deg: sw.deg });
          else setSwing(null);
          // a tick on EVERY snap on entering it (a step of 45°, the gutter's own direction, another gutter's end), not on every move at its edge
          if (pullTick(sw, g)) haptics.selection();
          g.held = sw.step;
          g.onEnd = sw.end ?? null;
        } else {
          // #1282: the end would join a corner → a joint of three ends (П35): say so, once per drag, the last frame stays
          const r0 = g.before.runs.find((x) => x.id === g.id);
          if (r0 && !threeShown.current && onCornerPoint(g.before, r0, new Set([g.id]), grabbedEnd(g.before, g.id, g.end, g.from, p), tolIn())) {
            threeShown.current = true;
            haptics.warning();
            toast.show(t("mod.gutters.draw.hint.threeJoin"));
          }
        }
      }
      else setDrawing(moveEnd(g.before, g.id, g.end, p, tolIn(), why));
      sayAlong();
    },
    onDeactivate: (e) => {
      const g = dragRef.current;
      dragRef.current = null;
      setGhost(null);
      setSwing(null);
      if (!g) return;
      // the final point is the lift itself; a cancelled stroke (a second finger came) keeps nothing
      const d = cur.current.drawing;
      const id = Crypto.randomUUID();
      // #1258: a line ends by the decision its last tick was made by (the key with its hysteresis), not by a second rule of its own
      const endKey = g.kind === "line" ? drawSnap(d, g.a, plan(...pt(e)), tolIn(), undefined, lineSnap.current) : undefined;
      const next = finishStroke(g, d, plan(...pt(e)), tolIn(), e.canceled, { id, attrs: runFor(cur.current.ch, cur.current.story, cur.current.newDef) }, endKey);
      if (g.kind === "end" || g.kind === "ds" || g.kind === "pull" || g.kind === "corner" || g.kind === "joint" || g.kind === "run") {
        if (e.canceled) setDrawing(g.before);
        else {
          commit(next, g.before);
          if (next !== g.before) haptics.medium(); // set down (DS §15.6) — only when something moved
          // «Желоб»: drawn on / pulled out straight from the end → its length window, as growing a gutter always did (founder 09.11)
          if (g.kind === "pull" && g.fromLine && next !== g.before && sameDirection(g.before, next, g.id)) {
            setQuickRun(g.id);
            quickGrew.current = true;
          }
        }
        liftTap.current = true;
        return;
      }
      // a line drawn over a gutter from one end to the other makes no second gutter on it (#1256): say so
      if (next === d && g.kind === "line") {
        const b = endByKey(g.a, plan(...pt(e)), endKey ?? null);
        const why = e.canceled ? null : lineRefused(d, g.a, b, Number(cur.current.story) || 1, tolIn());
        if (why) {
          haptics.warning();
          toast.show(t(why === "dup" ? "mod.gutters.draw.dupRun" : "mod.gutters.draw.overlapRun"));
        }
      }
      if (next !== d) {
        commit(next, d);
        // a new gutter, or one that grew straight on from its free end (founder 09.11): its length sheet
        const grown = next.runs.length === d.runs.length ? next.runs.find((r, i) => r !== d.runs[i])?.id : undefined;
        const got = next.runs.some((r) => r.id === id) ? id : grown;
        setSelected(got ?? id);
        if (got) setQuickRun(got);
        setAskCap(next.runs.some((r) => r.id === id) && sideGuessed(next, id) ? id : null);
        quickGrew.current = !!grown && got === grown;
      }
    },
  }, [canvas.pinch, canvas.pan, canvas.rot]));
  // a tap: the downspout tool puts one on the nearest run; otherwise pick what is under the finger
  const tap = useTapGesture(useJsGestureConfig<NonNullable<Parameters<typeof useTapGesture>[0]>>({
    runOnJS: true,
    simultaneousWith: [canvas.pinch, canvas.pan, canvas.rot],
    onBegin: () => {
      liftTap.current = false;
    },
    onActivate: (e) => {
      dropSheetTimer(); // a tap after a downspout was put: its sheet does not open over what the tap does
      if (Date.now() - canvas.multiAt.current < MULTI_TAP_MS) { lastTap.current = null; return; } // the fingers of a pinch / two-finger pan lifting are not a tap (a pinch that ended over a length label opened its sheet)
      if (!holdIsTap(hold.current)) return; // a touch that picked something up (a hold) is not a tap: the release does not flip a cap or open a menu (#1272)
      const { drawing: d, tool: tl } = cur.current;
      const p = plan(...pt(e));
      // «Где левый End Cap?»: the nearer end within a finger of the tap is the left one (not the lift of the stroke that drew it)
      const ask = askRef.current;
      if (ask && !liftTap.current) {
        const r = d.runs.find((x) => x.id === ask.id)!;
        const [da, db] = [r.a, r.b].map((q) => Math.hypot(q[0] - p[0], q[1] - p[1])) as [number, number];
        if (Math.min(da, db) > tolIn()) setAskCap(null);
        else if (Date.now() - drawnAt.current.at > motion.doubleTapMs) {
          lastTap.current = null;
          ask.answer(da <= db ? 0 : 1);
          return;
        }
      }
      // a tap on a label opens what it says (founder 09.11): a length → its length, a corner → the corner, the
      // fittings word over a downspout → its menu
      const [ex, ey] = pt(e);
      // (a label is level on the SCREEN: the finger is measured from its centre turned with the layer, #4246)
      const th = live.r.value;
      const lab = cur.current.canSave ? sceneRef.current?.labels.find((l) => { const q = th ? toOuter(th, l.x, l.y, ex, ey) : { x: ex, y: ey }; return Math.abs(q.x - l.x) <= l.w / 2 && Math.abs(q.y - l.y) <= l.h / 2; }) : undefined;
      // (the lift of a drag is a tap on the spot on the web: it opens no label it ended over — a downspout dragged under its own word, spec 170)
      if ((lab?.id.startsWith("len:") || lab?.id.startsWith("ds:")) && liftTap.current) return;
      if (lab?.id.startsWith("len:")) {
        setSelected(lab.id.slice(4));
        // 820/1280: the column on the right already holds this gutter's length (its tape) — no window over it, one place to edit
        // (design-review #3066 №13); 390: the length window
        if (!cur.current.wide) setLenEdit(lab.id.slice(4));
        return;
      }
      // (the lift of a drag of an end or a corner is a tap on the spot on the web: not a tap on its label, #818 review)
      if (lab?.id.startsWith("corner:") && liftTap.current) return;
      if (lab?.id.startsWith("corner:")) {
        setSelected(null);
        setPickedCorner(lab.id.slice(7));
        setCornerSheet(lab.id.slice(7));
        return;
      }
      if (lab?.id.startsWith("ds:")) {
        setSelected(lab.id.slice(3));
        setDsBrief(null); // a drawn downspout's own window — all of it (spec 72 С1; code-review #3300)
        setSheet(true);
        return;
      }
      // what is under the finger; a tap on a downspout that is there never puts a second one on top — with any tool it is the common rule
      // (#1563, founder 14.11: «если выбран даунспот — меню сразу, если жёлоб — надо два раза»): one tap picks, two open its properties
      // (#5149: a mark with its length inside is wider than a finger's reach of its point — any part of it is the downspout)
      const wideDs = sceneRef.current ? pillAt(sceneRef.current.ds, ex, ey, DS_MARK_R, th) : undefined;
      const h = wideDs && d.downspouts.some((x) => x.id === wideDs) ? { kind: "ds" as const, id: wideDs } : hitTest(withoutDs(d, !cur.current.layers.ds), p, tolIn());
      const found = h?.kind === "end" ? findCorners(d) : [];
      const corner = h?.kind === "end" ? found.find((f) => f.runs.some((x) => x.id === h.id && x.end === h.end)) : undefined;
      const key = !h ? "" : corner ? `corner:${corner.id}` : h.kind === "end" ? `end:${h.id}:${h.end}` : h.id;
      // the decision is `tapRule` (canvas/doubleTap.ts, unit-tested): one tap picks, two open — the same for every tool
      const tapped = tapRule({ tool: tl, onDs: h?.kind === "ds", onEnd: h?.kind === "end", lift: liftTap.current, key, id: h ? h.id : null, last: lastTap.current, now: Date.now(), windowMs: motion.doubleTapMs });
      lastTap.current = tapped.last;
      if (tapped.act.do === "ignore") return;
      if (tapped.act.do === "place") {
        const id = Crypto.randomUUID();
        const next = addDownspout(d, id, p, tolIn() * 1.5, dsFor(cur.current.ch, cur.current.newDef), cur.current.ch, { story: storyOn.current });
        if (next !== d) {
          commit(next);
          haptics.medium(); // set down on the gutter (DS §15.6)
          setSelected(id);
          setFresh(id);
          setDsBrief(id);
          // its menu (founder 09.11): fittings, size, colour — on the phone a sheet, wider the side panel is open. Kept (founder 15.11,
          // README §12 п.20: «ставится одним нажатием на жёлоб, как сейчас — оставить»); after its blink, so the blink is seen (#1763)
          const at = blinkPlan(reduceRef.current).sheetAtMs;
          if (at > 0) sheetTimer.current = setTimeout(() => { sheetTimer.current = null; setSheet(true); }, at);
          else setSheet(true);
        }
        return;
      }
      if (h) setHint(null);
      // a tap picks AT ONCE and never waits for a second one (spec 33 §3, #1273); what used to happen on the spot — the corner's sheet on an end,
      // the flip of a cap — is the second tap's (a double tap on the same object inside `doubleTapMs`) or a row of its sheet
      // a free end: not a corner, not butted to another gutter — and one with «без заглушки» stays one (its sheet brings the cap back)
      const freeEnd = h?.kind === "end" && !corner && (!!d.runs.find((r) => r.id === h.id)?.noCap?.[h.end] || runEnds(d, found)[h.id]?.[h.end]?.kind !== "join");
      if (tapped.act.do === "pick") {
        // a tap on a corner picks the corner (#3066): a ring round its mark, the gutters stay as they are
        if (corner) {
          if (cur.current.pickedCorner !== corner.id) haptics.selection();
          setSelected(null);
          setPickedEnd(null);
          setPickedCorner(corner.id);
          return;
        }
        setPickedCorner(null);
        if ((h ? h.id : null) !== cur.current.selected) haptics.selection();
        setSelected(h ? h.id : null);
        // a tap on a free end with a cap picks the cap: 🗑 takes it off, not the gutter (#1855)
        // (not the lift of a drag: a gutter just drawn or an end just pulled is the gutter picked, its end under the finger is not a tap on the cap)
        setPickedEnd(h?.kind === "end" && freeEnd && !liftTap.current && Date.now() - drawnAt.current.at > motion.doubleTapMs && hasCap(d, h.id, h.end) ? { id: h.id, end: h.end } : null);
        return;
      }
      haptics.light();
      if (tapped.act.do === "fit") {
        if (cur.current.size.w) setView(fit(d, cur.current.size, normAngle(live.r.value) || 0)); // two taps on the empty place: the whole drawing, at the turn the canvas stands at
        return;
      }
      if (tapped.act.do === "none" || !h) return;
      if (corner) {
        // the second tap on a corner: its sheet, the corner stays the picked one (#3066)
        setSelected(null);
        setPickedCorner(corner.id);
        if (openTimer.current) clearTimeout(openTimer.current);
        const cid = corner.id;
        openTimer.current = afterTap(() => {
          openTimer.current = null;
          if (cur.current.pickedCorner !== cid || cur.current.tool !== tl) return;
          setCornerSheet(cid);
        });
        return;
      }
      setSelected(h.id);
      if (!cur.current.canSave && h.kind === "end") return;
      // the window opens a moment later (`durFast`): the browser sends the tap's `click` after the touch ends, to whatever lies under the finger
      // then — a row of a window opened in the same beat would be pressed by the tap that opened it (the toast has the same guard,
      // `toastArmMs`; found by e2e 211)
      if (openTimer.current) clearTimeout(openTimer.current);
      const pickedId = h.id;
      openTimer.current = afterTap(() => {
        openTimer.current = null;
        // what was picked meanwhile or another tool: the tap that asked is no longer the person's wish
        if (cur.current.selected !== pickedId || cur.current.tool !== tl) return;
        if (freeEnd && h.kind === "end") setEndSheet({ id: h.id, end: h.end }); // (a corner opens above: #3066)
        else { setDsBrief(null); setSheet(true); } // the run's (or a downspout's) properties — all of them (spec 72 §4): a sheet on the phone, wider the panel is already open
      });
    },
  }, [canvas.pinch, canvas.pan, canvas.rot]));
  const fingers = useSimultaneousGestures(pan, tap);

  const askFor = askCap && canSave && !quickRun && sideGuessed(drawing, askCap) ? askCap : null;
  askRef.current = askFor ? { id: askFor, answer: (end) => answerCap(askFor, end) } : null;
  const scene = useMemo(
    () =>
      view && size.w > 0
        ? buildScene(drawing, {
            fmt: ch.lenFormat,
            elbowRules,
            view,
            viewport: size,
            turn: turnRad, // #4246: the labels are laid out where the turned screen shows them
            apart: space[4], // #4248: «AAA» beside a length never reads as one label
            fontSize: LABEL_FONT,
            padX: space[1],
            gap: dt.labelGap,
            selected,
            askCap: askFor,
            pickedCorner,
            lift: lifted,
            // О3: the colour is never the only sign — every run's label says its storey
            lenWithStory: true,
            dsPad: DS_MARK_R,
            dsText: (n) => t("mod.gutters.ds", { n }),
            brief: true, // #5149: in the work the drawing says the least
            clear,
            dsLenText,
            fittingText: (f) => t(`mod.gutters.draw.fit.${f.what}`, { n: f.qty, of: f.of }),
            outletText: (n) => t("mod.gutters.outlet.no", { n }),
            storyText: (n) => t("mod.gutters.story", { n }),
            // #4159 (founder 10.12: «должно быть понятно, к какому гаттерсу этот даунспот относится»): every gutter says its number
            runText: (n, len) => t("mod.gutters.runLen", { n, len }),
            // only the angle between the walls, «135°» (founder 12.11, #1275): no «наруж./внутр./эркер» on the canvas; the kind and the guard are in the corner's sheet
            cornerText: (_kind, _splash, angleDeg) => `${angleDeg}°`,
            faceOff: dt.runW * 2,
            flashFace: faceFlash,
            dimDs: dim ? fresh : null,
            layers,
          })
        : null,
    [drawing, view, size, turnRad, selected, askFor, pickedCorner, t, dim, fresh, ch.lenFormat, layers, lifted, faceFlash, elbowRules, dsLenText, clear],
  );
  sceneRef.current = scene;
  // #4248: the same labels for the fit — no pick, no lift, no blink (the fit is of the drawing, not of what is in the hand)
  fitSceneRef.current = (d, v, s, th) => buildScene(d, { turn: th, fmt: ch.lenFormat, elbowRules, view: v, viewport: s, fontSize: LABEL_FONT, padX: space[1], gap: dt.labelGap, apart: space[4], lenWithStory: true, dsPad: DS_MARK_R, dsText: (n) => t("mod.gutters.ds", { n }), brief: true, dsLenText, outletText: (n) => t("mod.gutters.outlet.no", { n }), storyText: (n) => t("mod.gutters.story", { n }), runText: (n, len) => t("mod.gutters.runLen", { n, len }), cornerText: (_kind, _splash, angleDeg) => `${angleDeg}°`, faceOff: dt.runW * 2, layers });


  const sel = selected ? drawing.runs.find((r) => r.id === selected) ?? drawing.downspouts.find((s) => s.id === selected) : undefined;
  // «· эт N» only with more than one storey on the drawing (#1666, DS §19а — as the lengths on the canvas, #1275)
  const many = manyStories(drawing.runs);
  const capPicked = !!sel && "a" in sel && !!pickedEnd && pickedEnd.id === sel.id && hasCap(drawing, pickedEnd.id, pickedEnd.end);
  // a picked corner (#3066): «Corner · Outside · 90°» — the part's name and its kind as the supplier says them (#2979)
  const pickedC = pickedCorner ? scene?.corners.find((k) => k.id === pickedCorner) : undefined;
  // #4159: one count of the parts' numbers — the canvas, the windows, the chip below and the PDF say the same (canvas/partNo.ts)
  const nos = useMemo(() => partNos(drawing), [drawing]);
  const selText = pickedC
    ? t("mod.gutters.draw.selCorner", { kind: t(`mod.gutters.attr.ck.${pickedC.kind}`), deg: pickedC.angleDeg })
    : !sel
    ? null
    : capPicked
      ? t("mod.gutters.draw.selCap")
      : "a" in sel
      ? t(many ? "mod.gutters.draw.selRun" : "mod.gutters.draw.selRunOne", { no: nos.run.get(sel.id) ?? 1, len: fmtLen(runLengthIn(sel), ch.lenFormat), n: storyOf(sel.attrs.story) })
      : sel.outletOnly
      // #4160: an outlet only — «Outlet № 1 · 2×3», its own count; no kind (the pipe's kind is not there)
      ? t(many ? "mod.gutters.outlet.sel" : "mod.gutters.outlet.selOne", { no: nos.outlet.get(sel.id) ?? 1, size: dsSizeText(outletOf(sel)?.size ?? sel.size), n: storyOf(drawing.runs.find((r) => r.id === sel.runId)?.attrs.story) })
      : sel.chain
      // #495 а PR-2: a rain chain has no size — «Downspout № 1 · Rain Chain»
      ? t(many ? "mod.gutters.chain.sel" : "mod.gutters.chain.selOne", { no: nos.ds.get(sel.id) ?? 1, kind: t("mod.gutters.attr.kind.chain").replace("\n", " "), n: storyOf(sel.story ?? drawing.runs.find((r) => r.id === sel.runId)?.attrs.story) })
      : t(many ? "mod.gutters.draw.selDsKind" : "mod.gutters.draw.selDsKindOne", { no: nos.ds.get(sel.id) ?? 1, kind: t(`mod.gutters.attr.kind.${dsKindOf(sel.shape, sel.dsStyle).key}`).replace("\n", " "), size: dsSizeText(sel.size), n: storyOf(drawing.runs.find((r) => r.id === sel.runId)?.attrs.story) });
  /** #5149: on a phone, beside «Проверить N», the picked downspout is short — «D1 · 2×3 · эт 2»: its kind is the icon, its whole name in its window and read aloud */
  const selShort = sel && !pickedC && !("a" in sel) && !sel.outletOnly && !sel.chain
    ? [t("mod.gutters.ds", { n: nos.ds.get(sel.id) ?? 1 }), dsSizeText(sel.size), ...(many ? [t("mod.gutters.story", { n: storyOf(drawing.runs.find((r) => r.id === sel.runId)?.attrs.story) })] : [])].join(" · ")
    : null;
  /** the picked downspout's kind icon on the bottom bar (#929): the kind seen at a glance, no colour */
  const selDsIcon = pickedC ? (pickedC.kind === "in" ? "cornerIn" : "cornerOut") : sel && !("a" in sel) ? (sel.outletOnly ? "outlet" : dsKindOfDs(sel).icon) : null;

  // the attribute panel (П21.8): every choice shows on the canvas at once; the window's choices are one draft (DS §7.3, winDraft.ts) —
  // «Сохранить» keeps them as one step of «Назад», «Закрыть» with edits asks «Сохранить изменения?»
  const winCommit = (made: Drawing) => {
    const start = winStartOn(winRef.current, cur.current.drawing, histRef.current);
    if (start !== winRef.current) {
      winRef.current = start;
      setWin(start);
    }
    inWin.current = true;
    try {
      commit(made);
    } finally {
      inWin.current = false;
    }
  };
  /** «Сохранить»: the window's edits stay, as one step */
  const saveWin = () => {
    const w = winRef.current;
    winRef.current = null;
    setWin(null);
    if (w) setHist(winSave(w, cur.current.drawing, histRef.current));
  };
  /** «Сохранить» of a gutter's / downspout's window: its edits kept, and with «Новые — так же» on the next ones drawn like it (#2987) */
  const saveObj = () => {
    const d = cur.current.drawing, id = cur.current.selected;
    const run = d.runs.find((r) => r.id === id), ds = d.downspouts.find((x) => x.id === id);
    if (alsoNew && run) setNewDef((x) => likeElement(cur.current.ch, x, { kind: "run", attrs: run.attrs }));
    else if (alsoNew && ds) {
      const { id: _i, runId: _r, atIn: _a, ...attrs } = ds;
      setNewDef((x) => likeElement(cur.current.ch, x, { kind: "ds", attrs, run: d.runs.find((r) => r.id === ds.runId)?.attrs }));
    }
    setAlsoNew(false);
    saveWin();
  };
  /** «Не сохранять» (or «Закрыть» with no edit left): the drawing and its history as before the window */
  const discardWin = () => {
    const back = winDiscard(winRef.current);
    winRef.current = null;
    setWin(null);
    if (!back) return;
    setHist(back.hist);
    cur.current = { ...cur.current, drawing: setDrawing(back.drawing) };
    flush();
  };
  const winEdited = useMemo(() => winDirty(winDraft, drawing), [winDraft, drawing]);
  // a corner's or an end cap's window opens over the column on 820/1280 (design-review #3300): the column's open draft is kept first, as its
  // own step — else that window's «Закрыть» would take the column's edits back with its own
  const partOver = !!cornerSheet || !!endSheet;
  useEffect(() => {
    if (partOver && winRef.current) saveWin();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partOver]);
  const onRunAttrs = (p: Partial<RunAttrs>) => {
    const id = cur.current.selected;
    if (!id) return;
    if (p.story !== undefined) setStoryN(storyOf(p.story));
    winCommit(setRunAttrs(cur.current.drawing, id, p, cur.current.ch));
  };
  /** the window's «Guard» (#5149, spec 73 §4.1): on the whole length of this gutter */
  const onGuard = (kind: string | null) => {
    const run = cur.current.drawing.runs.find((x) => x.id === cur.current.selected);
    if (run) onRunAttrs(guardPatch(run, kind));
  };
  /** the same guard on every gutter, at once, with «Вернуть»: the open window's edits are kept first, as its own step */
  const onGuardAll = (kind: string) => {
    if (winRef.current) saveWin();
    setSheet(false); // the drawing with its new guards, and «Вернуть», are seen
    const before = cur.current.drawing, next = guardOnAll(before, kind);
    if (next === before) return;
    commit(next, before);
    toast.show(t("mod.gutters.guard.allDone"), localUndo(() => { const now = cur.current.drawing; commit(guardsBack(now, before), now, true); }));
  };
  const onDsAttrs = (p: Partial<DsAttrs>) => {
    const id = cur.current.selected;
    if (id) winCommit(setDsAttrs(cur.current.drawing, id, p, cur.current.ch));
  };
  // the corners of the picked run (M7c): stored on its runs, else the company's method
  /** spec 72 §4 (#3300): the way the corner is made lives in the corner's window (it was in the gutter's «Ещё») */
  const cornerMethodOf = (f: FoundCorner): RunCorner => {
    const own = cornerChoiceOf(drawing, f);
    return { found: f, method: own?.method ?? rules.corner, own: !!own, def: rules.corner };
  };
  const onCorner = (f: FoundCorner, method: CornerChoice["method"] | null) => winCommit(setCornerMethod(cur.current.drawing, f, method));
  const onLength = (lengthIn: number | null) => {
    const id = cur.current.selected;
    if (id) winCommit(setLength(cur.current.drawing, id, lengthIn));
  };
  // the window closed or shows another element by other means (another one picked, the photo removed): its edits are kept
  const winKey = sel && !newSheet && (wide || sheet) ? sel.id : null;
  const winKeyRef = useRef(winKey);
  useEffect(() => {
    if (winKeyRef.current === winKey) return;
    winKeyRef.current = winKey;
    setAlsoNew(false);
    if (winRef.current) saveWin();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [winKey]);
  const [winAsk, askWin] = useConfirm();
  /** 820/1280: «Закрыть» of the column — with edits, the same question as the sheet's (DS Б1/Б3 words) */
  const closePanel = async () => {
    if (winDirty(winRef.current, cur.current.drawing)) {
      const a = await askWin({
        title: t("sheet.unsavedTitle"),
        text: t("sheet.unsavedText"),
        testID: "attr-win-ask",
        actions: [
          { key: "save", label: t("ue.save"), tone: "primary", testID: "attr-win-ask-save" },
          { key: "discard", label: t("sheet.discard"), tone: "danger", testID: "attr-win-ask-discard" },
          { key: "back", label: t("sheet.keepEditing"), tone: "cancel", testID: "attr-win-ask-back" },
        ],
      });
      if (a === "save") saveWin();
      else if (a === "discard") discardWin();
      else return;
    } else discardWin();
    setSelected(null);
  };
  const quick = quickRun ? drawing.runs.find((r) => r.id === quickRun) : undefined;
  const editRun = lenEdit ? drawing.runs.find((r) => r.id === lenEdit) : undefined;
  /** «Отменить» or a tap outside the length sheet (founder 09.11): the gutter just drawn goes — no step left to undo */
  const quickTyped = useRef<number | null>(null);
  const cancelQuick = () => {
    const id = quickRun;
    setQuickRun(null);
    if (!id || !cur.current.drawing.runs.some((r) => r.id === id)) return;
    const u = undo(hist, cur.current.drawing);
    const d0 = cur.current.drawing;
    // a new gutter goes; one that grew from its end goes back to its length before (not away — #479 with part 1)
    if (u && (!u.d.runs.some((r) => r.id === id) || quickGrew.current)) {
      setHist({ past: u.h.past, future: hist.future });
      setDrawing(u.d);
    } else setDrawing(removeElement(cur.current.drawing, id));
    setSelected(null);
    later.current();
    // #3881 (founder 09.12, А): a stray «Отменить» must not cost the gutter — «Gutter удалён · Вернуть» for 5 s (rule 5) puts it back as it was
    // a length typed and good when the window went (a tap outside, crm-review №1): «Вернуть» brings the gutter back WITH it, nothing typed is lost
    const typed = quickTyped.current;
    quickTyped.current = null;
    if (!quickGrew.current) toast.show(t("mod.gutters.attr.len.runRemoved"), localUndo(() => commit(typed !== null ? setLength(d0, id, typed) : d0, cur.current.drawing, true)));
  };
  const tape = m?.accuracy === "tape";
  const endRun = endSheet ? drawing.runs.find((r) => r.id === endSheet.id) : undefined;
  const endTitle = endRun && endSheet ? partTitleText(t, partWindowFor("end", "part", { side: capSide(endSheet.end, houseSides(drawing)(endRun)) })!) : undefined;
  const cornersNow = cornerSheet ? findCorners(drawing) : [];
  const corner = cornerSheet ? cornersNow.find((f) => f.id === cornerSheet) : undefined;
  const cut = corner ? cornerCut(drawing, corner) : null;
  // #3805: a corner has no number on the canvas — its window names it by its two gutters, by the canvas's own count (canvas/partNo.ts)
  const cornerRuns = corner ? corner.runs.map((r) => nos.run.get(r.id)) : [];
  const cornerTitle = corner ? partTitleText(t, partWindowFor("corner", "part", cornerRuns.every((n): n is number => n !== undefined) ? { corner: [cornerRuns[0]!, cornerRuns[1]!] } : {})!) : undefined;
  /** the corner is a joint of three ends or more (#4096): each gutter at it, by its number — the window's «Отсоединить Gutter N» */
  const cornerJoint = corner ? (() => {
    const ends = jointEnds(drawing, corner.at, drawing.runs.find((r) => r.id === corner.runs[0].id));
    return ends.length >= 3 ? ends.map((x) => ({ ...x, n: drawing.runs.findIndex((r) => r.id === x.id) + 1 })) : undefined;
  })() : undefined;
  const cornerKind = (kind: "in" | "out") => {
    // the sheet stays open (founder 09.11: a tap closed it) — the kind switches, the cut below follows
    if (!corner || corner.kind === kind || corner.kind === "bay") return;
    const before = cur.current.drawing;
    const next = flipFace(before, corner.runs[0].id);
    winCommit(next); // a draft of the corner's window: «Сохранить» keeps it, «Не сохранять» takes it back (DS §7.3, #3071)
    // the whole line's side changed: its other corners changed too, under the window — say so (#3071, crm review №4); the window's
    // «Закрыть → Не сохранять» takes it all back
    const kinds = (x: Drawing) => new Map(findCorners(x).map((k) => [k.id, k.kind]));
    const was = kinds(before), now = kinds(next);
    const others = [...now].filter(([id, k]) => id !== corner.id && was.get(id) !== undefined && was.get(id) !== k).length;
    if (others > 0) toast.show(t("mod.gutters.draw.sideFlipped", { n: others }));
  };
  // photos (П21.10): only of what the server has (a files row points at the measurement and its element — FK). The
  // module does not save (off, past the trial — founder О2): the photos it has are shown, nothing is added (M5e)
  const stored = gutterData(store.db);
  const mStored = !!m && stored.measurements.some((x) => x.id === m.id);
  // the plan under the drawing: the measurement's underlay and its photo as this page can read it (a photo only the server has — no plan drawn)
  const planU = m ? stored.measurements.find((x) => x.id === m.id)?.underlay : undefined;
  planPtsRef.current = planU && showPlan ? planBounds(planU) : [];
  const planUri = planU ? liveUri((store.db.files ?? []).find((f) => f.id === planU.photoId)?.uri) : undefined;
  const has = (elementId?: string) => !!m && photosOf(store.db, m.id, elementId).length > 0;
  const elPhotos =
    sel && m && stored.elements.some((e) => e.id === sel.id) && (canSave || has(sel.id)) ? (
      <MeasurePhotos measurementId={m.id} elementId={sel.id} testID="attr-photos" onRemoved={() => setSheet(false)} readOnly={!canSave} />
    ) : null;
  const photoN = m ? photosOf(store.db, m.id).length : 0;
  const mPhotos = m && mStored && (canSave || has()) ? <MeasurePhotos measurementId={m.id} testID="draw-photos" onRemoved={() => setPhotoSheet(false)} readOnly={!canSave} /> : null;
  // spec 72 (#3300): one window per kind of part — its title in the sheet's head on the phone, on top of the side column wider;
  // #4159: the numbers are the canvas's and the PDF's (canvas/partNo.ts)
  const selWin = !sel ? null : "a" in sel
    ? partWindowFor("run", "part", { n: nos.run.get(sel.id) ?? 1 })
    : sel.outletOnly
    ? partWindowFor("ds", "part", { n: nos.outlet.get(sel.id) ?? 1, outlet: true }) // #4160: «Outlet № 1», the outlets' own count
    : partWindowFor("ds", "part", { n: nos.ds.get(sel.id) ?? 1, chain: !!sel.chain }); // долги #4607: «Rain Chain № 1», not «Downspout № 1»
  // #4155 (founder 10.12: «сверху, где написано, допустим, gutter 1, должно быть написано, какой это стиль гаттера… и размер»): a gutter's
  // window is titled by its kind — «K-Style 5″»; «Gutter N» stays on the canvas and in the estimate
  const runKindText = (r: DrawnRun) => kindTextOf(t, r.attrs); // #4177: one function with the drawing's checks (`draw/kindText.ts`)
  const selTitle = sel && "a" in sel ? runKindText(sel) : selWin ? partTitleText(t, selWin) : undefined;
  // #4159 (founder 10.12: «должно быть понятно, к какому гаттерсу этот даунспот относится»): under a downspout's title — its gutter as the
  // canvas says it: the number, the kind, the length (design-review #4159: one thing in the title, its gutter in the line under it)
  const selRun = sel && !("a" in sel) ? drawing.runs.find((r) => r.id === sel.runId) : undefined;
  // #4160: an outlet only — «Gutter № 1 · K-Style 5″ · без downspout» (the gutter it is cut in, and that there is no pipe)
  const dsOnRun = !selRun ? undefined
    : sel && !("a" in sel) && sel.outletOnly ? t("mod.gutters.outlet.on", { n: nos.run.get(selRun.id) ?? 1, kind: runKindText(selRun) })
    : t("mod.gutters.win.dsOn", { n: nos.run.get(selRun.id) ?? 1, kind: runKindText(selRun), len: fmtLen(runLengthIn(selRun), ch.lenFormat) });
  // #4154: the page «Вид gutter» of the picked line (behind «Сменить вид ›»): «‹ Назад» goes back to the window, the draft stays
  const [kindPage0, setKindPage] = useState(false);
  // the page is left when the pick changes or the window closes (code-review #4154 №1: on 390 «Закрыть» / ✕ / «Сохранить» keep the pick —
  // the window opened again must open on itself, not on the page); a downspout picked never shows it, not even for a frame (№3)
  useEffect(() => setKindPage(false), [selected, sheet]);
  // #4158: a downspout has its page «Вид downspout» too (its kind and size behind «Сменить вид ›»); the short window right after it is
  // set down (`dsBrief`) has none
  const kindPage = kindPage0 && !!sel && ("a" in sel || dsBrief !== sel.id);
  const kindTitle = t(sel && !("a" in sel) ? "mod.gutters.win.kindTitleDs" : "mod.gutters.win.kindTitle");
  // #4100 (founder 10.12: «в троеточии не всё нужно»): «Gutter end · L/R» of the picked gutter's free ends — rows of its «Свойства»
  // window, not of «⋯» (a screen reader still has the way: «⋯ → Свойства → Gutter end»). On the phone the window goes first (its own
  // question when it holds changes), the end's window opens once it is gone — one sheet at a time; from 820 the column stays
  const ends = canSave && sel && "a" in sel ? endRows(drawing, sel) : [];
  const endAfter = useRef<{ id: string; end: 0 | 1 } | null>(null);
  const openEnd = (id: string, end: 0 | 1) => {
    if (wide) return setEndSheet({ id, end });
    if (!winEdited) {
      endAfter.current = { id, end };
      discardWin();
      return setSheet(false);
    }
    // the window's own «Сохранить изменения?»: saved or not — the end's window next; «Продолжить правку» — nothing
    void settleDirtySheets().then((ok) => { if (ok) endAfter.current = { id, end }; });
  };
  const attrs = !sel ? null : (
    <>
      {kindPage ? (
        <>
          {/* 820/1280: the column has no sheet head — the page's own «‹ Назад» and title on top of it (design-review #4154 №4) */}
          {wide ? (
            <View testID="attr-kind-back" style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
              <IconButton icon="chevronLeft" label={t("common.back")} onPress={() => setKindPage(false)} />
              <T v="heading" w="semibold">{kindTitle}</T>
            </View>
          ) : null}
          {"a" in sel ? <RunKindPage run={sel} onAttrs={onRunAttrs} ch={ch} /> : <DsKindPage ds={sel} onAttrs={onDsAttrs} ch={ch} />}
        </>
      ) : "a" in sel ? <RunAttrsView key={sel.id} scope={canSave ? t("mod.gutters.win.onlyRun") : undefined} ends={ends.map((r) => ({ end: r.end, label: t("mod.gutters.win.end", { s: r.side }), onPress: () => openEnd(sel.id, r.end) }))} title={wide ? selTitle : undefined} no={nos.run.get(sel.id)} run={sel} onAttrs={onRunAttrs} onGuard={onGuard} onGuardAll={guardOnAll(drawing, sel.attrs.guardType ?? "") !== drawing ? onGuardAll : undefined} onLength={onLength} ch={ch} lenUnit={lenUnit} onLenUnit={setLenUnit} onKind={() => setKindPage(true)} /> : <DsAttrsView key={sel.id} scope={canSave && !sel.outletOnly && !sel.chain ? t("mod.gutters.win.onlyDs") : undefined} rulesOver={rules.over} title={wide ? selTitle : undefined} onRun={dsOnRun} onMore={dsBrief === sel.id ? () => setDsBrief(null) : undefined} ds={sel} onAttrs={onDsAttrs} ch={ch} run={drawing.runs.find((r) => r.id === sel.runId)?.attrs} onKind={() => setKindPage(true)} onOutlet={canSave && dsBrief !== sel.id ? () => outletNow(sel.id) : undefined} nowhere={outletNowhere(drawing, sel)} below={splashBelow(drawing, sel, nos.run)} />}
      {/* #4160: an outlet only is not a kind of downspout for the next ones («Новые — так же» does not carry `outletOnly`) */}
      {canSave && !kindPage && ("a" in sel || (!sel.outletOnly && !sel.chain)) ? (
        <ToggleRow
          testID="attr-also-new"
          label={t("mod.gutters.draw.alsoNew")}
          caption={t("a" in sel ? "mod.gutters.draw.alsoNewRun" : "mod.gutters.draw.alsoNewDs")}
          value={alsoNew}
          onChange={setAlsoNew}
        />
      ) : null}
      {kindPage ? null : elPhotos}
    </>
  );
  // «Новые желоба» / «Новые водостоки» (#1563 PR B): the rows of a gutter's / downspout's properties, for the new ones of this drawing
  const newTitle = partTitleText(t, partWindowFor(newSheet === "line" ? "run" : "ds", "tool")!);
  /** what the window shows: its draft (opened with what the drawing uses now) */
  const nd = newDraft ?? newDef;
  const newOwn = newSheet === "line" ? nd.run : nd.ds;
  const newEdited = newDirty(newDraft, newDef);
  /** a properties window is open (the sheet on 390, the column's window on 820/1280): its «Сохранить» is the screen's one accent */
  const winShown = !!newSheet || (!!attrs && (wide || sheet));
  const openNew = (tl: Tool) => {
    setSelected(null);
    setNewDraft(cur.current.newDef);
    setNewSheet(tl);
  };
  const closeNew = () => {
    setNewSheet(null);
    setNewDraft(null);
  };
  const saveNew = () => {
    if (newDraft) setNewDef(newDraft);
    closeNew();
  };
  /** 820/1280: «Закрыть» of the column with edits — the same question as a gutter's window (DS Б1/Б3) */
  const closeNewPanel = async () => {
    if (newEdited) {
      const a = await askWin({
        title: t("sheet.unsavedTitle"),
        text: t("sheet.unsavedText"),
        testID: "attr-win-ask",
        actions: [
          { key: "save", label: t("ue.save"), tone: "primary", testID: "attr-win-ask-save" },
          { key: "discard", label: t("sheet.discard"), tone: "danger", testID: "attr-win-ask-discard" },
          { key: "back", label: t("sheet.keepEditing"), tone: "cancel", testID: "attr-win-ask-back" },
        ],
      });
      if (a === "save") return saveNew();
      if (a !== "discard") return;
    }
    closeNew();
  };
  /** «Новые gutter» / «Новые downspout» (#2987, founder 27.11: «нужно продумать, какие должны открываться меню»): the same window as one
   *  gutter's / downspout's — its title, what it is for, its rows, «Как в настройках компании»; «Закрыть / Сохранить» at the bottom */
  const newBody = () => !newSheet ? null : (
    <View testID="draw-new-defaults" style={{ gap: space[4] }}>
      <View style={{ gap: space[1] }}>
        {wide ? <View testID="draw-new-title"><T v="heading" w="semibold">{newTitle}</T></View> : null}
        <T v="caption" tone="mut">{t("mod.gutters.draw.newDefaults.hint")}</T>
      </View>
      {newSheet === "line" ? (
        <RunAttrsView forNew run={{ id: "new-run", a: [0, 0], b: [0, 0], attrs: runFor(ch, story, nd) }} onAttrs={(p) => setNewDraft((x) => patchRun(ch, x ?? newDef, p))} onLength={() => {}} ch={ch} />
      ) : (
        <DsAttrsView forNew ds={{ ...dsOnGutter(dsFor(ch, nd), runFor(ch, story, nd), ch), chosen: dsFor(ch, nd).chosen, id: "new-ds", runId: "", atIn: 0 }} onAttrs={(p) => setNewDraft((x) => patchDs(ch, x ?? newDef, p))} ch={ch} run={runFor(ch, story, nd)} />
      )}
      {newOwn ? (
        <View testID="draw-new-defaults-reset" style={{ alignItems: "flex-start" }}>
          <Button label={t("mod.gutters.draw.newDefaults.reset")} icon="undo" variant="secondary" size="sm" onPress={() => setNewDraft((x) => resetKind(x ?? newDef, newSheet === "line" ? "run" : "ds"))} />
        </View>
      ) : null}
    </View>
  );
  /** 820/1280: the panel is a column on the right, always there; the canvas and its bars stay left of it */
  const panelSide = wide ? ins.right + component.panelW + space[3] : 0;

  /** «Назад» / «Вперёд» beside the open column (820/1280): the window's edits are kept first, as one step */
  const histNow = () => {
    const w = winRef.current;
    if (!w) return hist;
    winRef.current = null;
    setWin(null);
    return winSave(w, drawing, hist);
  };
  // #3983 (#1498 п.7): ↶ / ↷ with nothing to step to look off (`disabled`: muted, the long press still says the name) — an open window's
  // edits are a step too (`histNow` saves them first)
  const canUndo = hist.past.length > 0 || !!winDraft;
  const canRedo = hist.future.length > 0 && !winDraft;
  const doUndo = () => {
    const u = undo(histNow(), drawing);
    if (!u) return;
    setHint(null);
    setHist(u.h);
    setDrawing(u.d);
    setSelected(null);
    later.current();
  };
  const doRedo = () => {
    const r = redo(histNow(), drawing);
    if (!r) return;
    setHint(null);
    setHist(r.h);
    setDrawing(r.d);
    later.current();
  };
  /** «Разъединить угол» (#933): two gutters with their own end caps; the toast brings it back — from the corner's window and from 🗑 with the corner picked (#3066) */
  const splitAt = (cornerId: string) => {
    if (winRef.current) saveWin(); // «Разъединить» is an action: what the window changed before it stays (DS §7.3, #3071)
    const before = cur.current.drawing;
    const f = findCorners(before).find((x) => x.id === cornerId);
    setCornerSheet(null);
    setPickedCorner(null);
    if (!f) return;
    const next = splitCorner(before, f, tolIn());
    if (next === before) return;
    commit(next, before);
    toast.show(t("mod.gutters.draw.cornerSplit.done"), localUndo(() => commit(before, cur.current.drawing, true))); // put back as it was: no recount (#1264)
  };
  /** «Отсоединить Gutter N» of a joint of three (#4096, spec 33 П35): that gutter's end leaves the joint and is set back along it; the
   *  window closes (an action, as «Разъединить»: what it changed before stays, DS §7.3), the toast «Вернуть» 5 s puts it back (rule 5) */
  const detachAt = (id: string, end: 0 | 1) => {
    if (winRef.current) saveWin();
    const before = cur.current.drawing;
    setCornerSheet(null);
    setPickedCorner(null);
    const next = detachFromJoint(before, id, end, tolIn());
    if (next === before) return;
    commit(next, before);
    toast.show(t("mod.gutters.draw.jointDetached", { n: before.runs.findIndex((r) => r.id === id) + 1 }), localUndo(() => commit(before, cur.current.drawing, true)));
  };
  /** «Удалить End Cap» / «Поставить End Cap» of the end cap's window (#3443, spec 72 §4.4): an action, as the corner's «Разъединить» —
   *  what the window changed before it stays (DS §7.3), the window closes, the toast «Вернуть» 5 s puts the cap back as it was (rule 5) */
  /** «Сменить сторону лица» of the end cap's window (#3830 п.1, both reviewers 09.12): an action at once, as «Удалить End Cap» — the window
   *  has no fields, so no draft and no «Сохранить»: the window closes, the line's new face side is lit, the toast says the side, «Вернуть» 5 s */
  /** the answer: this end is the left one; one step of «Назад», no second pass of the automatic downspouts (`placed`): only the caps change */
  const answerCap = (id: string, end: 0 | 1) => {
    const before = cur.current.drawing;
    commit(leftCapAt(before, id, end), before, true);
    haptics.medium();
    setAskCap(null);
    setPickedEnd(null);
    setSelected(id);
    toast.show(t("mod.gutters.ask.done"), localUndo(() => { const now = cur.current.drawing; commit(sideUnsaid(now, id), now, true); setAskCap(id); }));
  };
  const flipNow = (id: string, end: 0 | 1) => {
    setEndSheet(null);
    const before = cur.current.drawing;
    const next = flipFace(before, id);
    if (next === before) return;
    commit(next, before);
    const run = next.runs.find((r) => r.id === id);
    setFaceFlash(flippedRuns(before.runs, next.runs, houseSides(before), houseSides(next)));
    const side = run ? capSide(end, houseSides(next)(run)) : "L";
    toast.show(t("mod.gutters.draw.faceFlipped", { s: side }), localUndo(() => { const now = cur.current.drawing; commit(flipFace(now, id), now, true); }));
  };
  /** #4160 (founder 10.12: «как мне удалить даунспот, а аутлет оставить?… через аутлет вода перетекает в нижний гаттерс»): «Убрать downspout,
   *  оставить outlet» / «Поставить downspout» of a downspout's window — an action, as «Удалить End Cap»: what the window changed before stays
   *  (DS §7.3), the window closes, the toast «Вернуть» 5 s puts the downspout back as it was (rule 5). Changed by hand it is no more `auto`
   *  (setDsAttrs): the program would take an automatic one away or move it (autoDs.ts) */
  const outletNow = (id: string) => {
    if (winRef.current) saveWin();
    setSheet(false);
    const before = cur.current.drawing;
    const was = before.downspouts.find((x) => x.id === id);
    if (!was) return;
    // долги #4607: a chain left as an outlet only is no chain any more (`outletPatch`); «Вернуть» puts it back whole — `was`
    const next = setDsAttrs(before, id, outletPatch(was), cur.current.ch);
    if (next === before) return;
    commit(next, before);
    toast.show(t(was.outletOnly ? "mod.gutters.outlet.unmade" : was.chain ? "mod.gutters.chain.made" : "mod.gutters.outlet.made"), localUndo(() => {
      const now = cur.current.drawing;
      if (now.downspouts.some((x) => x.id === id)) commit({ ...now, downspouts: now.downspouts.map((x) => (x.id === id ? was : x)) }, now, true);
    }));
  };
  const capNow = (id: string, end: 0 | 1, off: boolean) => {
    if (winRef.current) saveWin();
    setEndSheet(null);
    const before = cur.current.drawing;
    const next = setCapOff(before, id, end, off);
    if (next === before) return;
    commit(next, before);
    toast.show(t(off ? "mod.gutters.draw.capRemoved" : "mod.gutters.draw.capPut"), localUndo(() => { const now = cur.current.drawing; commit(setCapOff(now, id, end, !off), now, true); }));
  };
  const doDelete = () => {
    // a picked corner: 🗑 takes the joint apart (crm-review #3066 №2) — the gutters stay, each with its own end cap; «Вернуть» on the toast
    if (!selected && cur.current.pickedCorner) return splitAt(cur.current.pickedCorner);
    if (!selected) return;
    const target = deleteTarget(drawing, selected, pickedEnd);
    if (target?.kind === "cap") {
      // the cap only (#1855): the end stays a free end without one, the gutter stays picked; «Отменить» puts the cap back
      commit(setCapOff(drawing, target.id, target.end, true));
      setPickedEnd(null);
      toast.show(t("mod.gutters.draw.capRemoved"), localUndo(() => { const now = cur.current.drawing; commit(setCapOff(now, target.id, target.end, false), now, true); }));
      return;
    }
    const before = drawing;
    commit(removeElement(drawing, selected));
    setSelected(null);
    const gone = selected;
    // «Отменить» puts back what was deleted and keeps what was drawn since
    toast.show(t("mod.gutters.draw.deleted"), localUndo(() => commit(restoreRemoved(cur.current.drawing, before, gone), cur.current.drawing, true))); // put back as it was: no recount (#1264)
  };
  /** a series of «Эт» on one picked thing (#4156): the drawing before the first press, the drawing after the last, its toast */
  const storySeries = useRef<{ id: string; before: Drawing; after: Drawing; toast: number } | null>(null);
  // «Эт» (#4156, founder 10.12; it replaces #1608): a picked gutter — it and its chain through corners go one storey up (1→2→3→4→1);
  // a picked downspout — its own «Этаж» (the key goes when it is its gutter's). Presses in a row on the same thing are ONE step of «Назад»
  // and one toast «Этаж N · Вернуть» that takes the whole series back; the series ends when the pick changes, the toast is gone or another
  // edit came between. The storey of the next lines follows (as the «Этаж» row of the window does). Nothing picked, a corner or an end cap —
  // the storey of the next lines only, said by a toast with no «Вернуть» (nothing on the drawing changed — rule 5 is not about it).
  /** what «Эт» shows (#4156): the storey of the picked gutter or downspout, else of the next lines — and says which (design-review (д)) */
  const storyShown: { n: Story; say: DictKey } = (() => {
    const r = sel && "a" in sel && !capPicked ? sel : undefined;
    if (r) return { n: storyOf(r.attrs.story), say: "mod.gutters.draw.storyPickedRun" };
    const s = sel && !("a" in sel) ? sel : undefined;
    if (s) return { n: storyOf(dsStoryShown(s, storyOf(drawing.runs.find((x) => x.id === s.runId)?.attrs.story))), say: "mod.gutters.draw.storyPickedDs" };
    return { n: story, say: "mod.gutters.draw.storyNewA11y" };
  })();
  // #5149: the storey a tap with the downspout tool works on — the one the button says
  storyOn.current = storyShown.n;
  const nextStory = () => {
    const d = cur.current.drawing;
    const id = cur.current.selected;
    const run = id && !capPicked ? d.runs.find((r) => r.id === id) : undefined;
    const ds = id && !run && !capPicked ? d.downspouts.find((s) => s.id === id) : undefined;
    if (!run && !ds) {
      const n = nextStoryOf(story);
      setStoryN(n);
      storySeries.current = null;
      const what = cur.current.pickedCorner ? "mod.gutters.draw.storyNewNotCorner" : capPicked ? "mod.gutters.draw.storyNewNotCap" : "mod.gutters.draw.storyNew";
      toast.show(t(what, { n }));
      return;
    }
    const s0 = storySeries.current;
    // an open draft of the window (820/1280: the column beside the canvas) ends the series — its own step must not mix with it (code-review №2)
    const goOn = !!s0 && s0.id === id && s0.after === d && toast.showing(s0.toast) && !winRef.current;
    const before = goOn ? s0!.before : d;
    const runStory = (rid: string) => storyOf(d.runs.find((r) => r.id === rid)?.attrs.story);
    const n = run ? nextStoryOf(storyOf(run.attrs.story)) : nextStoryOf(storyOf(dsStoryShown(ds!, runStory(ds!.runId))));
    const next = run ? setStoryChain(d, run.id, n) : setDsAttrs(d, ds!.id, dsStoryPatch(runStory(ds!.runId), n), cur.current.ch);
    if (next === d) return;
    // the series is one step: the press before it is taken off the history and this one stands on the drawing before the series
    if (goOn) setHist((h) => ({ ...h, past: h.past.slice(0, -1) }));
    commit(next, before);
    const after = cur.current.drawing;
    if (run) setStoryN(n);
    const lines = run ? d.runs.filter((r) => r.attrs.story !== after.runs.find((x) => x.id === r.id)?.attrs.story).length : 0;
    const taller = dsHeightsChanged(before, after);
    const text = [
      t(ds ? "mod.gutters.draw.storyDs" : lines > 1 ? "mod.gutters.draw.storyChain" : "mod.gutters.draw.storyRun", { n, m: lines }),
      ...(taller ? [t("mod.gutters.draw.storyDsHeight", { k: taller })] : []),
    ].join(" · ");
    if (storyCircled(before, after)) {
      // the series came back to where it began (1 → 2 → 3 → 4 → 1, #4175 code-review №3): no change — no step in «Назад», the same toast
      // in place with no «Вернуть»; the next press begins a new series
      setHist((h) => ({ ...h, past: h.past.slice(0, -1) }));
      storySeries.current = null;
      toast.show(text, undefined, goOn ? { grow: s0!.toast } : undefined);
      return;
    }
    // «Вернуть» takes the storeys of the series back and keeps what was drawn after it (code-review №1)
    const tid = toast.show(text, localUndo(() => { const now = cur.current.drawing; commit(restoreStories(now, before, after), now, true); }), goOn ? { grow: s0!.toast } : undefined);
    storySeries.current = { id: id!, before, after, toast: tid };
  };
  /** how far the toolbar is dragged by its grip, px */
  const [gripAt, setGripAt] = useState<[number, number]>([0, 0]);
  /** the storey cell's width (its word makes it wider than the others), measured where it stands natural — the carried plate's frame counts it (#4794) */
  const storyW = useRef<number>(0);
  /** the toolbar is being dragged by its grip: it stands out and says where to let go (founder 09.11) */
  const [gripping, setGripping] = useState(false);
  /** where it would stick if let go now — that edge is outlined while dragging (founder 09.11) */
  const [dropAt, setDropAt] = useState<ToolbarPlace | null>(null);
  const gripPan = usePanGesture({
    runOnJS: true,
    onActivate: () => {
      setGripping(true);
      haptics.light(); // picked up (DS §15.6, #1159)
    },
    onUpdate: (e) => {
      setGripAt([e.translationX, e.translationY]);
      setDropAt(placeAt(e.absoluteX, e.absoluteY, win.width, win.height));
    },
    onFinalize: () => {
      setGripping(false);
      setDropAt(null);
    },
    onDeactivate: (e) => {
      setGripAt([0, 0]);
      setGripping(false);
      if (e.canceled) return;
      const p = placeAt(e.absoluteX, e.absoluteY, win.width, win.height);
      const dh = dropHaptic(place, p); // set down on another edge — only when it moved (DS §15.6)
      if (dh) haptics[dh]();
      setPlace(p);
      void saveToolbarPlace(p);
    },
  });
  /** a layer on or off (#930): off with the downspouts — no downspout stays picked, and the downspout tool gives way to «Желоб» */
  const toggleLayer = (l: "grid" | "labels" | "ds", on: boolean) => {
    setLayers((x) => ({ ...x, [l]: on }));
    if (l === "ds" && !on) {
      if (cur.current.drawing.downspouts.some((x) => x.id === cur.current.selected)) setSelected(null);
      if (cur.current.tool === "ds") setTool("line");
      setSheet(false);
    }
  };
  /** the toast «Водостоков стало N» (kept fresh each render: `commit` is made once) */
  const announceDs = useRef<(n: number, step: DsStep) => void>(() => {});
  /** a house drawn wall by wall: one toast with the last number, «Вернуть» takes back all it stands for; another line — a toast of its own (`dsSeries`) */
  const dsToast = useRef<{ id: number; steps: DsStep[] } | null>(null);
  announceDs.current = (n, step) => {
    const was = dsToast.current && toast.showing(dsToast.current.id) ? dsToast.current : null;
    const steps = dsSeries(was?.steps ?? [], step);
    const spacingIn = readRules(settings).runPerDsFt * 12;
    const id = toast.show(t("mod.gutters.draw.dsAutoCount", { n }), localUndo(() => { const now = cur.current.drawing; commit(takeBackAll(now, steps, spacingIn), now, true); }), was && steps.length > 1 ? { grow: was.id } : undefined);
    dsToast.current = { id, steps };
  };
  // the properties of new objects of this drawing, kept on this phone per measurement (#1563 PR B, option Б; canvas/toolDefaults.ts): read
  // when the measurement is known — a choice made before (a new drawing, or during the read) wins and is written (`adopt`); every write
  // re-reads the stored map in one queue; the entries of measurements that are gone are pruned once the phone's data is loaded (not at the
  // delete, which has «Отменить»)
  const mId = m?.id ?? null;
  // #3919: another measurement on the same screen — its length windows start in the company's format again
  const unitFor = useRef(mId);
  useEffect(() => {
    // a new drawing gets its id at the first gutter: that is the same canvas, the unit stays
    const was = unitFor.current;
    unitFor.current = mId;
    if (was && was !== mId) setLenUnit(null);
  }, [mId]);
  /**
   * #4996: «Для новых …» is the measurement's (`newDefaults`, its own op — every phone, tablet and the office draw with it). The screen
   * holds a choice made before the measurement is in the store (a new drawing before its first save): once it is, the choice is adopted —
   * the screen's if any (written to the measurement), else the measurement's; none there, the phone's old entry (before #4996) is moved in
   * once and its entry removed.
   */
  const keptNd = mId ? gutterData(store.db).measurements.find((x) => x.id === mId)?.newDefaults : undefined;
  const keptKey = JSON.stringify(keptNd ?? null);
  /** the measurement's choice as the store has it NOW (code review №1: a read may bring another device's while the phone's entry is read) */
  const keptNow = useRef(keptNd);
  keptNow.current = keptNd;
  const known = !!mId && gutterData(store.db).measurements.some((x) => x.id === mId);
  /** the measurement whose choice the screen holds now (adopted): writes go only after that */
  const adopted = useRef<string | null>(null);
  useEffect(() => {
    if (!mId || !known || adopted.current === mId) return;
    let on = true;
    void readDefaults(mId).then((old) => {
      if (!on) return;
      const kept = newDefaultsFromJson(keptNow.current);
      const r = adoptKept(cur.current.newDef, kept, newDefaultsFromJson(old));
      adopted.current = mId;
      setNewDef(r.nd);
      const queued = r.write ? setNewDefaults(store, mId, r.nd) !== null : false;
      // the phone's entry goes once the measurement keeps a choice (its own, or this one queued) — not when nothing went (the module off:
      // code review №2, the choice would be lost)
      if (r.dropPhone && (kept || queued || !r.write)) void storeDefaults(mId, {});
    });
    return () => {
      on = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mId, known]);
  // my choice → the measurement (the same again — nothing)
  useEffect(() => {
    if (!mId || adopted.current !== mId) return;
    setNewDefaults(store, mId, newDef);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mId, newDef]);
  // another phone's choice came with a read → the screen's
  useEffect(() => {
    if (!mId || adopted.current !== mId || JSON.stringify(hasAny(cur.current.newDef) ? cur.current.newDef : null) === keptKey) return;
    setNewDef(newDefaultsFromJson(JSON.parse(keptKey)) ?? {});
  }, [mId, keptKey]);
  // the phone's old entries of measurements that are gone: once the phone's data is loaded (not before — the list would be short, review #1563 PR B)
  const pruned = useRef(false);
  useEffect(() => {
    if (pruned.current || store.loading || !mId) return;
    pruned.current = true;
    void pruneStored(new Set([mId, ...gutterData(store.db).measurements.map((x) => x.id)]));
  }, [store.loading, store.db, mId]);
  // a pick on the canvas shows its own properties: «новые» close (wider the column shows one thing at a time)
  useEffect(() => {
    if (!selected) return;
    setNewSheet(null);
    setNewDraft(null);
  }, [selected]);
  /** two taps on «Желоб» / «Водосток» in the toolbar: the properties of new ones (#1563 PR B); one tap picks the tool, as before */
  const toolTap = useRef<LastTap | null>(null);
  /** a tool was just picked: the layout under the toolbar waits for the window of a second tap (the toolbar does not move under it) */
  const [toolFresh, setToolFresh] = useState(false);
  const freshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (freshTimer.current) clearTimeout(freshTimer.current); }, []);
  const toolPress = (tl: Tool) => {
    const now = Date.now();
    // #4793 (founder 19.12): a press on the tool that is ALREADY chosen opens the window of the new ones (the row «Как рисовать новые» left «⋯»); a quick
    // double press on another one picks it and opens it, as before
    if (cur.current.tool === tl || isDoubleTap(toolTap.current, now, tl, motion.doubleTapMs)) {
      toolTap.current = null;
      openNew(tl);
      return;
    }
    toolTap.current = { at: now, id: tl };
    setToolFresh(true);
    if (freshTimer.current) clearTimeout(freshTimer.current);
    freshTimer.current = setTimeout(() => setToolFresh(false), motion.doubleTapMs + motion.durFast);
    pick(tl);
  };
  const pick = (tl: Tool) => {
    // «Водосток» needs the downspouts seen: the layer comes back on (a downspout is never put in the dark, #930 review)
    if (tl === "ds" && !layers.ds) setLayers((x) => ({ ...x, ds: true }));
    setTool(tl);
    setHint(tl);
  };
  // the measurement as the store has it now (a lead linked by «Сделать заявкой» or by the office shows at once)
  const inStore = m ? gutterData(store.db).measurements.find((x) => x.id === m.id) : undefined;
  const leadId = inStore?.leadId ?? m?.leadId ?? null;
  const lead = leadId ? store.db.leads.find((l) => l.id === leadId) : undefined;
  const placeId = inStore?.propertyId ?? m?.propertyId ?? null;
  const addr = placeId ? store.db.properties.find((p) => p.id === placeId) : undefined;
  /** the header's name (#4095, spec 33 П45): a lead's name, a client's address or name — or «Привязать» */
  const head = headTitle({ lead, place: addr, client: addr ? store.db.customers.find((x) => x.id === addr.customerId) : undefined });
  /** S1b: a saved draft without a lead → the core's new-lead form; the new lead takes the draft (ModuleDef.leadCreated) */
  // «Сделать заявкой» → a new lead, an open lead or a client's address (founder 09.11, LinkSheet)
  const [linkSheet, setLinkSheet] = useState(false);
  // «⋯» (founder 09.11, #692 #690; spec 33 П24 Б5, Б6): link to another, unlink back to the drafts, delete the measurement
  const whoRef = useRef<React.ComponentRef<typeof View>>(null);
  const [whoAt, setWhoAt] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  type WhoKey = "layers" | "plan" | "client" | "delete";
  // #4677 (founder 18.12, #4669: «С чертежа сразу смета»): the header's main button is the estimate's step — «Сделать смету» /
  // «Обновить смету» / «Открыть смету» (signed: its card); the review is the plate's figures (#4787: no «Готово» in «⋯»). Who makes no estimate
  // (a tech, no money), a drawing with no lead or client («Сделать заявкой» is the review's), nothing drawn — «Готово» as before
  // (crm-review №1) a lead's new drawing is not in the store until its first write: from the first run it is «Сделать смету» already,
  // never «Готово» for a second and then the estimate
  const estNow =
    !canSave || !canSeeClientMoney(store.role) || !drawing.runs.length ? ({ kind: "none" } as const)
    : inStore ? estimateAction(store.db, inStore, true)
    : (leadId || placeId) ? ({ kind: "make" } as const)
    : ({ kind: "none" } as const);
  const estMain = estNow.kind === "make" || estNow.kind === "update" || estNow.kind === "open";
  const linked = !!leadId || !!placeId;
  // #4281 (rule 32): every item its own drawing (icons.json); the dangerous one — `trash`, never `close`
  const whoItems: { key: WhoKey; label: string; icon: IconKey; destructive?: boolean; testID?: string }[] = [
    // «вписать» left the header (#1273): the whole drawing is a double tap on the empty place, and a row here
    // the row says where it goes (crm-review №3); its own icon — a tick reads «chosen» in a menu (design-review №5)
    // #4750 (founder 19.12, #4787, #4793): four flat rows — Слои · Чертёж по фото · Клиент… · Удалить замер. «Просмотр замера» is the plate's (also «Готово», the list and the lead's card), «Весь рисунок» the button under the compass; the picked one's window opens by a press on it, the new ones' — by a press on the tool that is already chosen (no «Свойства» row)
    // no «Где панель» (founder 18.11, #2156: «Зачем она там?») — the toolbar moves by its grip; no «Точность замера» (#768, #1764)
    { key: "layers", label: t("mod.gutters.draw.layersItem"), icon: "layers" },
    // «Чертёж по фото» (#3557, DS §19а): the photo of a plan under the drawing — only of a measurement the server can hold a photo of; with a plan
    // already set it leads to «Слои → Чертёж» (one place to set it, no second way in)
    ...(canSave && inStore ? [{ key: "plan" as const, label: t("mod.gutters.plan.src.title"), icon: "image" as const, testID: "draw-who-plan" }] : []),
    // «Клиент…»: the window of the link — pick another, and «Отвязать» when it is linked
    ...(inStore ? [{ key: "client" as const, label: t("mod.gutters.link.menu"), icon: "link" as const, testID: "draw-who-client" }] : []),
    ...(inStore ? [{ key: "delete" as const, label: t("mod.gutters.draw.mDelete"), icon: "trash" as const, destructive: true }] : []),
  ];
  const onWho = (k: WhoKey) => {
    if (k === "layers") return setMoreSheet(k);
    if (k === "plan") return planU ? setMoreSheet("layers") : hasCameraSource ? setPlanSource(true) : void (m && startPlanPhoto(m.id, "library"));
    if (!m) return;
    flush();
    if (k === "client") setLinkSheet(true);
    else if (deleteBlock(store.db, m.id, who)) toast.show(t(deleteBlock(store.db, m.id, who) === "signed" ? "mod.gutters.draw.deleteSigned" : "mod.gutters.del.notYours"));
    // an open estimate stands on it: asked first (#2013), the question holds what it said while it goes out
    else if (estimatesOn(store.db, m.id).drafts.length || estimatesOn(store.db, m.id).sent.length) setAskDelete(estimatesOn(store.db, m.id));
    else deleteNow();
  };
  const [askDelete, setAskDelete] = useState<ReturnType<typeof estimatesOn> | null>(null);
  /** one deletion at a time (rule 5: a second press never puts an empty «Отменить» over the first one's) */
  const deleting = useRef(false);
  const deleteNow = () => {
    setAskDelete(null);
    const mm = cur.current.m;
    if (!mm || deleting.current) return;
    // asked again at the press: signed meanwhile or not this person's to change — never deleted
    const block = deleteBlock(store.db, mm.id, who);
    if (block) return toast.show(t(block === "signed" ? "mod.gutters.draw.deleteSigned" : "mod.gutters.del.notYours"));
    deleting.current = true;
    const undo = removeMeasurementDetached(store as unknown as ModuleEstimateStore, mm.id, who);
    if (!undo) {
      deleting.current = false;
      return toast.show(t("mod.gutters.est.off"));
    }
    flush();
    // to the list of measurements (founder 16.11, #1819: he stayed on an empty canvas «Замер»): the canvas of a deleted one is
    // never shown — the list below is popped to, else it takes this screen's place (goTo); «Отменить» brings it back there
    goTo(moduleHref("gutters", "list"));
    toast.show(t("mod.gutters.draw.mDeleted"), undo);
  };
  // the toast stands above what lies at the bottom of the canvas — the hints, the chips and the toolbar (#1819: «Замер удалён ·
  // Отменить» lay on the toolbar); the same lane the pinned action bar gives (ui/footerInset), gone with the screen
  const [barH, setBarH] = useState(0);
  /** the hints and the summary chips' block (bottom column, toolbar at the bottom): a toast takes its place (#3895) */
  const [sumH, setSumH] = useState(0);
  const toastOn = useToastShown();
  // from 820 the side panel of properties stands at the right over the whole height: the toast is centred in the canvas, not on it (#1895)
  useEffect(() => {
    setToastRight(panelSide);
    return () => setToastRight(0);
  }, [panelSide]);
  // #4472 (#4461, founder 16.12: «после замера непонятно, как сделать смету»): any way out of the canvas makes or updates the estimate as
  // «Готово» does — «‹» here, the Android «назад» (held below; the iOS swipe is off on the canvas). The drawing is written first; the step
  // runs on the next render, with the store that has the write (`exiting`). Its own estimate that went to the client is asked, never
  // changed by itself — its step «Обновить смету» stands in «Сейчас» of the lead and of the measurement's card (view/exitStep.ts; the
  // director's call 16.12 on the reviews: no question on the way out, DS Б3, §12.2а п.1). The web's browser «назад» is not held: holding it there asks «leave the page?» on
  // every reload of a drawing.
  const [exiting, setExiting] = useState<{ go: () => void; estimate?: true } | null>(null);
  const leaving = useRef(false);
  const leaveBy = async (go: () => void, estimate?: true) => {
    if (leaving.current) return;
    leaving.current = true;
    if (timer.current) clearTimeout(timer.current);
    const mm = cur.current.m;
    try {
      if (mm && cur.current.canSave) await saver.flush(mm, toElements(cur.current.drawing, mm.id));
    } finally {
      // crm-review №6: a write that throws never leaves «‹» dead — the step runs with what the store has
      setExiting(estimate ? { go, estimate } : { go });
    }
  };
  const money$ = canSeeClientMoney(store.role);
  const focused = useIsFocused();
  const linkedNow = !!(m && (inStore?.leadId ?? m.leadId ?? inStore?.propertyId ?? m.propertyId));
  const lift = usePreventRemove(Platform.OS !== "web" && !exiting && focused && money$ && linkedNow && drawing.runs.length > 0, ({ repeat }) => void leaveBy(repeat));
  const match = useLeadMatch();
  /** the estimate of the written drawing, then its editor; a refusal is said and the person stays on the canvas */
  const makeNow = (id: string, answer?: LeadClientAnswer) => {
    const row = measurementOf(gutterData(store.db), id);
    if (!row) return;
    const r = estimateFromDrawing(store, row.m, row.elements, undefined, answer);
    if (!r.ok) return void toast.show(t(r.reason === "noClient" ? "mod.gutters.est.noClient" : r.reason === "signed" ? "mod.gutters.est.signed" : r.reason === "notHere" ? "est.tech.notHere" : "mod.gutters.est.off"));
    const n = store.db.estimates.find((e) => e.id === r.estimateId)?.number;
    toast.show(r.joined ? joinedSaid(t, n) : t(r.updated ? "mod.gutters.est.updated" : "mod.gutters.est.made"), r.undo);
    router.push(estimateHref(store.db, r.estimateId) as Href);
  };
  // the answer comes later: the write runs with the store of then, not of the press
  const makeRef = useRef(makeNow);
  makeRef.current = makeNow;
  useEffect(() => {
    if (!exiting) return;
    const go = () => {
      leaving.current = false;
      setExiting(null);
      exiting.go();
    };
    const row = m ? measurementOf(gutterData(store.db), m.id) : null;
    // #4677: «Сделать / Обновить / Открыть смету» — the drawing written, the estimate made or brought up to it (the review's one way,
    // estimateInput.ts), then its editor; a refusal is said and the person stays on the canvas
    if (exiting.estimate) {
      leaving.current = false;
      setExiting(null);
      if (!row) return;
      const a = estimateAction(store.db, row.m, row.elements.some((e) => e.kind === "run"));
      if (a.kind === "open") return void router.push(estimateHref(store.db, a.estimateId) as Href);
      if (a.kind !== "make" && a.kind !== "update") return;
      // #4841: the lead gets its client with this estimate — «Тот же клиент / Новый клиент» first, when it is not sure
      const lead = leadToAsk(store.db, row.m);
      if (!lead) return makeNow(row.m.id);
      return void match.ask(lead).then((x) => (x.go ? makeRef.current(row.m.id, x.answer) : undefined));
    }
    // by itself on the way out: never with a question over the screen left — then the lead's step «Сделать смету» asks (#4841)
    const asks = row ? leadToAsk(store.db, row.m) : null;
    const unsure = !!asks && store.role !== "tech" && leadClientMatch(store.db, store.db.leads.find((l) => l.id === asks)!).act === "ask";
    if (row && !unsure && exitStep(store.db, row.m, { drawn: row.elements.some((e) => e.kind === "run"), money: money$ }) === "silent") {
      const r = estimateFromDrawing(store, row.m, row.elements);
      if (r.ok) {
        const n = store.db.estimates.find((e) => e.id === r.estimateId)?.number;
        toast.show(r.joined ? joinedSaid(t, n) : t(r.updated ? "mod.gutters.est.updated" : "mod.gutters.est.madeAuto"), r.undo);
      }
    }
    go();
    // the step runs once per way out: `exiting` is its only trigger
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exiting]);
  const back = () =>
    void leaveBy(() => {
      lift();
      if (router.canGoBack()) router.back();
      else router.replace("/company/modules");
    });

  // the save mark (#507): saved at all, and whether something still waits to go out
  const mark = saveMark({ saved: savedOnce, online: store.online, pending: store.queue.length });

  // «Готово» (founder 09.11, #698; spec 33 П20.25): the drawing saved, then «Просмотр замера» — the total, the estimate
  // and the list live there now, not under the drawing (#700)
  // one way to the review at a time (#4776): `done` waits for the write, a second press in that wait would open a second review over the first
  const going = useRef(false);
  useEffect(() => { if (focused) going.current = false; }, [focused]);
  const done = async () => {
    const mm = cur.current.m;
    if (!mm || going.current) return;
    going.current = true;
    if (timer.current) clearTimeout(timer.current);
    try {
      if (cur.current.canSave) await saver.flush(mm, toElements(cur.current.drawing, mm.id));
    } catch (e) {
      going.current = false; // the write refused: the person may press again
      throw e;
    }
    router.push(`${moduleHref("gutters", "view")}?m=${encodeURIComponent(mm.id)}&from=draw` as Href);
  };

  // on its side (founder 08.11): one strip at the bottom — the card and the toolbar as a row beside it (a column would
  // not fit the height); the grip puts the toolbar left or right of the card
  const at = place;
  const side = !flat && (at === "left" || at === "right");
  /** the toolbar beside the chip, not under it: on a side, or the phone on its side (#1630) */
  const row = side || flat;
  // #3895 (#3830 п.10, design-reviewer + crm-reviewer 09.12): while a toast is on, it stands where the chips stand — the chips step aside
  // (unseen, untouchable, their place kept: the drawing's fit never moves), back with no animation when it goes; a toolbar at a side
  // keeps the old lane (the chips stand beside it, not under the toast)
  const chipsAside = toastOn && !row && sumH > 0;
  useEffect(() => {
    setFooterInset(chipsAside ? toastLane(barH, sumH, space[2]) : barH);
    return () => setFooterInset(0);
  }, [barH, sumH, chipsAside]);
  /** in that row the toolbar is at the left edge (the left side; lying, unless put on the right) */
  const toolsFirst = at === "left" || (flat && at !== "right");

  // what lies over the canvas, measured (#1667): the header's bottom; the bottom column's top, its toolbar (at the bottom
  // edge) and its summary chips; the toolbar's width at a side edge. The chips and the toolbar's place come after the
  // first frame — until a finger touches, the drawing fits itself again as they come (`autoFitView`), then never
  const lay = useRef({ header: 0, colY: -1, sumY: -1, tbW: 0 });
  const [layN, setLayN] = useState(0);
  const onLay = useCallback((k: "header" | "colY" | "sumY" | "tbW", f: (l: LayoutChangeEvent["nativeEvent"]["layout"]) => number) => (e: LayoutChangeEvent) => {
    const v = Math.round(f(e.nativeEvent.layout));
    if (lay.current[k] !== v) {
      lay.current[k] = v;
      setLayN((n) => n + 1);
    }
  }, []);
  // since #1630 the bottom column holds the hints, the chips and (at the bottom) the toolbar, pressed to the bottom: its top is
  // where the drawing ends. On a side the toolbar stands in one row with the chips: it covers its side (its width), the
  // chips only their own height at the bottom
  const covers = useMemo((): Insets => {
    const L = lay.current;
    const H = size.h;
    if (!H || L.colY < 0) return { t: L.header, r: 0, b: 0, l: 0 };
    if (side) {
      const w = L.tbW + space[3];
      return { t: L.header, b: Math.max(0, H - (L.colY + Math.max(L.sumY, 0))), l: at === "left" ? w + ins.left : 0, r: at === "right" ? w + ins.right : 0 };
    }
    return { t: L.header, b: Math.max(0, H - L.colY), l: 0, r: 0 };
  }, [layN, size.h, at, side, ins.left, ins.right]);
  coverRef.current = covers;
  useEffect(() => setClear(covers), [covers]);
  /** #4750: the view is away from the whole drawing — «Весь рисунок» shows; near it (a few px) it does not */
  const away = useMemo(() => {
    if (!view || !size.w || !drawing.runs.length) return false;
    // counted at the turn the canvas stands at (a turned canvas has its own whole-drawing view, `fitTurned`); the plan's sheet and the bars'
    // cover are part of what «the whole» is — they are in the deps (`planU`, `showPlan`, the compass' place comes with `fit`)
    const f = fit(drawing, size, turnRad);
    return !!f && (Math.abs(f.k - view.k) > f.k * 0.02 || Math.abs(f.ox - view.ox) > space[2] || Math.abs(f.oy - view.oy) > space[2]);
  }, [view, size, drawing, fit, turnRad, planU, showPlan, covers]);
  useEffect(() => {
    if (!m || size.w <= 0 || size.h <= 0) return;
    const next = autoFitView(touched.current, view, fit(drawing, size, turnRad));
    if (next !== view) setView(next);
  }, [view, m, size, drawing, fit, covers, turnRad]);
  // the grip (founder 08.11): drag the toolbar, let go — it sticks to the nearest edge
  const grip = (
    <GestureDetector gesture={gripPan}>
      <View testID="draw-grip" accessibilityRole="adjustable" accessibilityLabel={t("mod.gutters.draw.grip")} style={{ minWidth: side ? sizes.hitMin : sizes.iconMd, minHeight: side ? sizes.iconMd : sizes.hitMin, alignItems: "center", justifyContent: "center" }}>
        <Icon name="grip" s={sizes.iconMd} color={c.ink} />
      </View>
    </GestureDetector>
  );
  /** 390 at the bottom: the row takes the width, six cells share it */
  const grow = !side && !wide && !flat;
  // the tools show what is chosen (#1274): the gutter's profile, the downspout's kind
  const lineIcon = PROFILE_ICON[(runFor(ch, story, newDef).profile as GutterProfile)] ?? "channel";
  const dsIcon = (() => { const a = dsFor(ch, newDef); return dsKindOf(a.shape, a.dsStyle).icon; })(); // never a chain: «Новые» do not carry it
  const tools = (
    // #4615 design-review: while the measurement is read nothing on the toolbar works — it looks off (DS §7 «Недоступно»), as the panel under a window
    <Toolbar
      testID="draw-toolbar"
      row={!side}
      held={gripping}
      pointerEvents={waitRead ? "none" : "auto"}
      aria-disabled={waitRead || undefined}
      accessibilityState={waitRead ? { disabled: true } : undefined}
      onLayout={onLay("tbW", (l) => l.width)}
      style={{ opacity: waitRead ? component.dimOpacity : 1, alignSelf: grow ? "stretch" : undefined, flexShrink: 0, transform: [{ translateX: gripAt[0] }, { translateY: gripAt[1] }] }}
    >
      <View testID="draw-tool-line" style={grow ? { flex: 1 } : { flexShrink: 0 }}><ToolButton icon={lineIcon} label={t("mod.gutters.draw.line")} selected={tool === "line"} a11y={tool === "line" ? t("mod.gutters.draw.toolAgain", { tool: t("mod.gutters.draw.line") }) : undefined} onPress={() => toolPress("line")} grow={grow} below={at === "top"} /></View>
      <View testID="draw-tool-ds" style={grow ? { flex: 1 } : { flexShrink: 0 }}><ToolButton icon={dsIcon} label={t("mod.gutters.draw.downspout")} selected={tool === "ds"} a11y={tool === "ds" ? t("mod.gutters.draw.toolAgain", { tool: t("mod.gutters.draw.downspout") }) : undefined} onPress={() => toolPress("ds")} grow={grow} below={at === "top"} /></View>
      <View testID="draw-story" onLayout={(e) => { if (!grow) storyW.current = e.nativeEvent.layout.width; }} style={grow ? { flex: 1 } : { flexShrink: 0 }}><ToolButton body={t("mod.gutters.draw.storyShort", { n: storyShown.n })} ring={c.drawing.story[storyShown.n - 1]} label={t("mod.gutters.draw.storyCell")} a11y={t(storyShown.say, { n: storyShown.n })} onPress={nextStory} grow={grow} below={at === "top"} /></View>
      <View testID="draw-undo" {...({ "aria-disabled": !canUndo || undefined } as object)} style={grow ? { flex: 1 } : { flexShrink: 0 }}><ToolButton icon="undo" label={t("mod.gutters.draw.undo")} onPress={doUndo} grow={grow} below={at === "top"} disabled={!canUndo} /></View>
      {/* «Вперёд» beside «Назад» (founder 09.11): «Ещё» is gone — how it was measured and the toolbar's place open from
          the accuracy mark at the top */}
      <View testID="draw-redo" {...({ "aria-disabled": !canRedo || undefined } as object)} style={grow ? { flex: 1 } : { flexShrink: 0 }}><ToolButton icon="redo" label={t("mod.gutters.draw.redoShort")} onPress={doRedo} grow={grow} below={at === "top"} disabled={!canRedo} /></View>
      {/* the bin (#1274, founder 12.11: «🗑 в панели, виден всегда, активен только при выборе»): «Отменить» for 5 s after (rule 5) */}
      {/* the bin without a pick: a `disabled` button is deaf to the long press that says its name, so the cell is not disabled — it answers nothing, and the state is said here */}
      <View testID="draw-delete" {...({ "aria-disabled": (!sel && !pickedC) || undefined } as object)} style={grow ? { flex: 1 } : { flexShrink: 0 }}><ToolButton icon="trash" label={t("mod.gutters.draw.delete")} onPress={doDelete} grow={grow} disabled={!sel && !pickedC} below={at === "top"} /></View>
      {grip}
    </Toolbar>
  );
  // the summary chip: the parts are the engine's (rule 8) from the drawing as it is when the finger rests — not on every frame of a drag
  const calmDrawing = useDeferredValue(drawing);
  const parts = useMemo(() => (calmDrawing.runs.length ? computeGutterParts(toMeasurement(calmDrawing, { method: rules.corner }), rules.over).parts : []), [calmDrawing, rules]);
  // «Дальше: водостоки» goes when «Водосток» is picked (the user is doing it) — but only once the window of a double tap is over (#1563 PR B):
  // the row going away at once moved the whole toolbar down by its height under the finger, and the second of two taps on the tool landed
  // on the canvas
  const summary0 = summaryOf(drawing, parts, selText ? { text: selText, dsIcon: selDsIcon } : null, (tool === "ds" && !toolFresh) || !!ghost, rules.over.dsPerStory === false);
  // a module that is off still says what is picked (as the old row did); the hint and the totals are for a drawing that is saved
  const summary = canSave || summary0?.kind === "selected" ? summary0 : null;
  // spec 79 (#3449): the drawing's checks from the drawing as it was when the finger last left the canvas (С7: a drag or a line being
  // drawn changes nothing — code review 79-2 №1: a deferred value is recounted DURING a gesture) — never a popup (§5.2, #1856).
  // While nothing at all drains (no downspout yet) «Дальше: downspout» already says it: «Нет downspout» is not said twice (review №2/№6)
  const runPerDsFt = useMemo(() => readRules(settings).runPerDsFt, [settings]);
  // #4028: from the drawing as the finger left it (spec 79 С7), and the ones marked «Оставить так» left out (`shortChains`)
  const short = useMemo(() => (canSave && autoDs ? shortChains(settled, autoDs.spacingIn) : []), [canSave, autoDs, settled]);
  // #5149: a line short of downspouts is said once — by the banner over the canvas while the program puts them, else here (the same key)
  const hints = useMemo(() => { const said = new Set(short.map((c) => c.key)); return shownHints(settled, runPerDsFt, rules.over).filter((h) => !said.has(h.key)); }, [settled, runPerDsFt, short, rules]);
  const keptHints = useMemo(() => drawingChecks(settled, runPerDsFt, true), [settled, runPerDsFt]);
  // the settled drawing's parts: only the no-price banner's role rule (`variantNoPrice`) reads them — «Проверить» has no price item (#4790)
  const settledParts = useMemo(() => (settled.runs.length ? computeGutterParts(toMeasurement(settled, { method: rules.corner }), rules.over).parts : []), [settled, rules]);
  const checksN = hints.length;
  // #4221 «Поставить downspout»: the picked gutter's chain has «Воды больше» (not kept) — the plate under it
  // #4874 (rule 33: the fix next to the finding): «Нет downspout — воде некуда уйти» too — its row on «Проверка чертежа» picks the chain's gutter
  // and shows the place, the plate under it «Поставить downspout» puts them as the company's rule wants (the same `loadChain`, one «Назад»)
  // #5149: «Не хватает downspout» puts them too; «Воде далеко до слива» moves the one that stands badly («Передвинуть downspout»)
  const fixOf = (d: Drawing, h: DrawingHint): Drawing => {
    const r = readRules(settings);
    return fixHint(d, h, { spacingIn: r.runPerDsFt * 12, edgeIn: r.dsEdgeIn, attrs: dsFor(cur.current.ch, cur.current.newDef), ch: cur.current.ch, newId: () => Crypto.randomUUID() });
  };
  /** the finding has its fix under the picked gutter (a line whose water no move helps — an outlet only — has none: no button that does nothing) */
  const fixable = (h: DrawingHint) => PUT_CODES.has(h.code) || movable.has(h.key);
  // the places are tried once per drawing and only when asked for (a picked gutter, the sheet) — not for each row at each render
  const asksFix = canSave && (checksOpen || !!selected);
  const movable = useMemo(() => new Set(asksFix ? hints.filter((h) => h.code === "far_ds" && fixOf(settled, h) !== settled).map((h) => h.key) : []), [asksFix, hints, settled, settings]); // eslint-disable-line react-hooks/exhaustive-deps
  const loadable = useMemo(() => (selected && canSave ? hints.find((h) => h.runIds.includes(selected) && fixable(h)) ?? null : null), [selected, canSave, hints, movable]); // eslint-disable-line react-hooks/exhaustive-deps
  const fixLabel = t(loadable?.code === "far_ds" ? "mod.gutters.check.far_dsMove" : "mod.gutters.check.ds_loadPut");
  /** the chain gets the downspouts its water wants (`loadChain`): one step of «Назад», no second pass of the automatic ones (`placed`) */
  const loadNow = () => {
    if (!loadable) return;
    const before = cur.current.drawing;
    const next = fixOf(before, loadable);
    const back = localUndo(() => { const now = cur.current.drawing; commit(takeBackDs(now, { was: before, next }, readRules(settings).runPerDsFt * 12), now, true); });
    if (loadable.code === "far_ds") {
      if (next === before) return;
      commit(next, before, true);
      toast.show(t("mod.gutters.check.dsMoveDone"), back);
      return;
    }
    const had = new Set(before.downspouts.map((x) => x.id));
    const put = next.downspouts.filter((x) => !had.has(x.id)).map((x) => x.id);
    // nothing to put (code-review #4874): no step of «Назад», no toast that says «0»
    if (next === before || !put.length) return;
    commit(next, before, true);
    // #4874 (rule 5, the leader of shift 63): «Вернуть» for 5 s — the downspouts put here come off, the automatic ones it moved and the chain's
    // marks go back, the rest as it is now; already gone — nothing (no empty «Назад»)
    toast.show(t("mod.gutters.check.dsPutDone", { n: put.length }), back);
  };
  const showChecks = canSave && !gripping && !ghost && checksN > 0;
  // #4793 (director 20.12, review п.(а)): the plate of what is picked opens its window — an End Cap its actions, a gutter or a downspout its
  // properties — the way to it a screen reader reaches (the canvas is no button, and «Свойства» left «⋯»). On 820/1280 that window is the
  // column already open beside the canvas: the plate is no button there (design-review: «Gutter № 1 ›» must never lead to the review)
  const plateOpensSel = !wide && !!sel && !pickedC;
  const openSelWindow = () => {
    if (capPicked && pickedEnd) return setEndSheet({ id: pickedEnd.id, end: pickedEnd.end });
    setDsBrief(null);
    setSheet(true);
  };
  /** the plate: the figures of the drawing, or what is picked — also on a phone on its side (#4819: the only way to the review there) */
  const showPlate = !!summary && !gripping;
  /** the picked gutter's line has a free end with a cap: its «L» and «R» can be swapped */
  const selCaps = useMemo(() => {
    if (!canSave || !selected || !drawing.runs.some((r) => r.id === selected)) return null;
    for (const id of [selected, ...chainOf(drawing, selected)]) for (const end of [0, 1] as const) if (hasCap(drawing, id, end)) return { id, end };
    return null;
  }, [canSave, selected, drawing]);
  const summaryA11y = !summary ? "" : summary.kind === "selected" ? summary.text : summary.kind === "nextDs" ? t("mod.gutters.draw.openViewA11y", { g: summary.gutterFt }) : t("mod.gutters.draw.summaryA11y", { g: summary.gutterFt, d: summary.dsCount, p: summary.pipeFt });
  // #818 (founder 12.11: «не понимаю, как тянуть край»): once per opening of the canvas, when a gutter is first picked, the hint bubble says how
  // an end and a corner are taken, with any tool (the bubble the tools' hints use: it never replaces a toast with «Отменить», rule 5)
  // #4238: not while the length window of a gutter just drawn is open (or going on to the gutter's whole window, «Ещё свойства ›») — under
  // it the bubble is unseen, and the window's «Применить» with a typed length took it away with its commit before it was ever seen; it comes
  // once the window is closed
  const movedHint = useRef(false);
  useEffect(() => {
    if (movedHint.current || !canSave || !selected || quickRun || askFor || moreAfter.current || !drawing.runs.some((r) => r.id === selected)) return;
    movedHint.current = true;
    setHint("move");
  }, [selected, canSave, drawing.runs, quickRun, askFor]);
  // a mouse draws «мышью», not «пальцем» (#2195 п.3): the pointer of the web page, a phone and a tablet app are fingers
  const fine = useMemo(() => finePointer(), []);
  // «Как рисовать» speaks to the device (#4097): a phone — fingers only; the tablet app — fingers and its trackpad or mouse; a computer — the mouse
  const helpDev = useMemo(() => { const sc = Dimensions.get("screen"); return helpDevice({ os: Platform.OS, isPad: (Platform as { isPad?: boolean }).isPad, w: sc.width, h: sc.height, fine }); }, [fine]);
  const hintText = hint && !(hint === "line" && !drawing.runs.length) ? t(hint === "line" && fine ? "mod.gutters.draw.hint.lineMouse" : `mod.gutters.draw.hint.${hint}`) : null;
  // a chain short of downspouts (#1570, founder 14.11: «удалил водосток — пусть пишет, что не хватает»): a warning while it lasts, with «Поставить водосток»
  const shortRun = short[0] ? settled.runs.filter((r) => short[0]!.runIds.includes(r.id)).sort((u, v) => runLengthIn(v) - runLengthIn(u))[0] : undefined;
  // #4028 (founder 09.12: «когда Gutters удаляешь, появляется вот такое уведомление» — with the toast «Удалено · Вернуть» at once): a
  // shortage just made waits while the toast lasts (`motion.toastUndoMs`) — «Вернуть» may take it back; then the banner, if it still is
  // (a drawing opened short says it at once: only a shortage made on this canvas waits)
  const shortSeen = useRef<Set<string> | null>(null);
  const quietTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [shortQuiet, setShortQuiet] = useState(false);
  useEffect(() => {
    if (!settled.runs.length) return;
    const now = new Set(short.map((c) => c.key));
    const fresh = shortSeen.current !== null && [...now].some((k) => !shortSeen.current!.has(k));
    shortSeen.current = now;
    if (!fresh) return;
    setShortQuiet(true);
    if (quietTimer.current) clearTimeout(quietTimer.current);
    quietTimer.current = setTimeout(() => setShortQuiet(false), motion.toastUndoMs);
  }, [short, settled]);
  useEffect(() => () => { if (quietTimer.current) clearTimeout(quietTimer.current); }, []);
  /** «Оставить так» (#4163, was «Так задумано»; #4028: «может быть, там старый даунспот… или не нужно его ставить»): kept on the chain's gutter, one step of «Назад»,
   *  «Вернуть» on the toast for 5 s (rule 5) — the same as on «Проверка чертежа» */
  const keepShort = () => {
    const before = cur.current.drawing;
    const kept = short.reduce((d, c) => markOk(d, c), before);
    if (kept === before) return;
    commit(kept);
    toast.show(t("mod.gutters.check.okDone"), localUndo(() => { const now = cur.current.drawing; commit(short.reduce((d, c) => unmarkOk(d, c), now), now, true); }));
  };
  /** the banner «Не хватает downspout» is on the screen (warn): then it is the one banner (DS Б9 — the most urgent), not «Нет сети» (#4129) */
  const shortShown = !!(short.length && shortRun && !gripping && !ghost && !shortQuiet);
  const refill = () => {
    const o = cur.current.autoDs;
    const s0 = short[0];
    if (!o || !s0) return;
    // put back as the rule wants: one step of «Назад», no second pass of the automatic downspouts (`placed`)
    // every short chain at once (code-reviewer #1576: with two short the button fixed only the first, the warning stayed)
    commit(refillChain(cur.current.drawing, short.flatMap((c) => c.runIds), { ...o, attrs: dsFor(cur.current.ch, cur.current.newDef), ch: cur.current.ch, newId: () => Crypto.randomUUID() }), cur.current.drawing, true);
  };

  const ghostLen = ghost ? Math.round(Math.hypot(ghost.b[0] - ghost.a[0], ghost.b[1] - ghost.a[1])) : 0;
  const gA = ghost && view ? toScreen(view, ghost.a) : null;
  const gB = ghost && view ? toScreen(view, ghost.b) : null;
  /** a point of the canvas on the screen: the chips over the canvas stand where the turned drawing shows it (#2988) */
  const outerPt = (q: [number, number]): [number, number] => {
    if (!turned(turnRad)) return q;
    const o = toOuter(turnRad, size.w / 2, size.h / 2, q[0], q[1]);
    return [o.x, o.y];
  };
  const gAo = gA ? outerPt(gA) : null;
  // #4094 (founder, #4092): the window of a line never moves the drawing — the view before it opened is the view after it closed.
  // The shift of #4068 (spec 33 П41) is gone: a vertical line never fits above the window, and the person lost the place they were at
  const gBo = gB ? outerPt(gB) : null;
  /** the drawn layers reach past the canvas when it may turn (#2988): its corners are never empty */
  const pad = size.w > 0 ? turnPad(size.w, size.h) : 0;
  const planNode = showPlan && planU && planUri && size.w > 0 ? <UnderlayLayer key="plan" live={live} size={size} pad={pad} uri={planUri} underlay={planU} testID="draw-plan" /> : null;

  // nothing drawn (the last gutter deleted by «Назад») — there is no house to show
  const on3 = drawing.runs.length > 0 && look !== null;
  const house3 = useMemo(() => (on3 ? houseOf(settled, elbowRules) : null), [on3, settled, elbowRules]); // eslint-disable-line react-hooks/exhaustive-deps
  const home3 = useMemo(() => (house3 ? bestLook(house3.parts, turnRad) : firstLook(turnRad)), [house3, turnRad]);
  const three = !on3 ? null : look === "home" ? home3 : look;
  const storyAt = (r: Drawing["runs"][number]) => Math.min(4, Math.max(1, Number(r.attrs.story) || 1));
  const text3 = (p: Picked) => {
    const x = p.kind === "ds" ? drawing.downspouts.find((d) => d.id === p.id) : undefined;
    const r = drawing.runs.find((q) => q.id === (x ? x.runId : p.id));
    if (!r) return "";
    if (!x) {
      const g = guardShare(r);
      return [fmtLen(runLengthIn(r), ch.lenFormat), g === 1 ? t("mod.gutters.guard.word") : g ? `${t("mod.gutters.guard.word")} ${fmtLen(g * runLengthIn(r), ch.lenFormat)}` : ""].filter(Boolean).join(" · ");
    }
    const { elbows } = fittingsOf(x, r, elbowRules);
    return [t("mod.gutters.ds", { n: nos.ds.get(x.id) ?? 1 }), storyAt(r) > 1 ? t("mod.gutters.story", { n: storyAt(r) }) : "", dsLenText(x, r.attrs), elbows ? t(elbows === 1 ? "mod.gutters.three.elbow" : "mod.gutters.three.elbows", { n: elbows }) : ""].filter(Boolean).join(" · ");
  };
  /** what is drawn, in feet, and what each colour is (#5149): the icon and the word in the part's colour, a gutter's in its storey's; a guard only when there is one */
  const guardFt = guardFeet(drawing.runs);
  const levels = [...new Set(drawing.runs.map(storyAt))].sort();
  const legend = (gutterFt: number, pipeFt: number | null) => {
    const rows = [
      // one storey — «gutter 140′»; more — each in its own colour and word: «эт 1 172′», «эт 2 72′» (the icon says it is a gutter)
      ...(levels.length > 1
        ? levels.map((n) => ({ key: `story${n}`, icon: lineIcon, color: c.drawing.story[n - 1], text: t("mod.gutters.legend.story", { s: n, n: gutterFeet({ ...drawing, runs: drawing.runs.filter((r) => storyAt(r) === n) }) }) }))
        : [{ key: "gutter", icon: lineIcon, color: c.drawing.story[(levels[0] ?? 1) - 1], text: t("mod.gutters.legend.gutter", { n: gutterFt }) }]),
      ...(pipeFt === null ? [] : [{ key: "downspout", icon: dsIcon, color: c.drawing.part.ds, text: t("mod.gutters.legend.downspout", { n: pipeFt }) }]),
      ...(guardFt ? [{ key: "guard", icon: "guard" as const, color: c.drawing.part.guard, text: t("mod.gutters.legend.guard", { n: guardFt }) }] : []),
    ];
    return <View testID="draw-legend" style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: rows.length > 2 ? space[1] : space[2], flexShrink: 1, minWidth: 0 }}>{rows.map((x) => <PlateStat key={x.key} icon={x.icon} color={x.color} text={x.text} />)}</View>;
  };
  const legendA11y = t("mod.gutters.draw.summaryA11y", { g: gutterFeet(settled), d: settled.downspouts.filter((x) => !x.outletOnly).length, p: Math.round(pipeFeet(settledParts)) });
  const threeTop = lay.current.header + space[2] + component.button.phone;
  const threeSize = { w: Math.max(0, size.w), h: Math.max(0, size.h - threeTop) };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }} testID="draw-screen" onStartShouldSetResponderCapture={() => { touched.current = true; return false; }}>
      {/* no edge swipe back on the canvas (founder 09.11): drawing from the left edge left the screen */}
      <Stack.Screen options={{ gestureEnabled: false, fullScreenGestureEnabled: false }} />
      {/* the drawing under everything */}
      <View ref={canvasBox} collapsable={false} onLayout={() => canvasBox.current?.measureInWindow((x: number, y: number) => { canvasAt.current = [x, y]; })} style={{ position: "absolute", left: 0, right: panelSide, top: 0, bottom: 0 }}>
        <CanvasView
          turnable
          view={viewNow}
          onView={onTouchView}
          live={live}
          size={size}
          onSize={setSize}
          gestures={canvas}
          testID="draw-canvas"
          // the grid (#1434): a screen-sized layer under the drawing, following the live view on the UI thread — not clipped on an iPhone
          under={view && size.w > 0 ? [planNode, layers.grid ? <GridLayer key="grid" live={live} size={size} minPx={space[6]} pad={pad} testID="draw-grid" /> : null] : null}
        >
          <GestureDetector gesture={fingers}>
            <View style={{ width: size.w, height: size.h }} testID="draw-surface">
              {scene ? <SvgPainter scene={scene} w={size.w} h={size.h} pad={pad} turnDeg={-labelTurnDeg(turnRad)} testID="draw-svg" /> : null}
              {gA && gB ? (
                <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0 }}>
                  <Svg width={size.w} height={size.h}>
                    <Line x1={gA[0]} y1={gA[1]} x2={gB[0]} y2={gB[1]} stroke={c.drawing.story[story - 1]} strokeWidth={dt.runWSel} strokeLinecap="round" strokeDasharray={`${dt.runWSel * 2} ${dt.runWSel}`} />
                  </Svg>
                </View>
              ) : null}
            </View>
          </GestureDetector>
        </CanvasView>
      </View>

      {/* the house in volume (the 3D trial): over the canvas, under the header; the panel on the right stays */}
      {three && threeSize.w > 0 && threeSize.h > 0 ? (
        <View testID="draw-3d" style={{ position: "absolute", left: 0, top: 0, width: size.w, height: size.h, paddingTop: threeTop, backgroundColor: c.bg }}>
          <House3D drawing={settled} rules={elbowRules} look={three} onLook={(f) => setLook((l) => (l ? f(l === "home" ? home3 : l) : l))} size={threeSize} picked={picked3} onPick={setPicked3} textOf={text3} storyText={(n) => t("mod.gutters.story", { n })} label={t("mod.gutters.three.a11y", { g: drawing.runs.length, d: drawing.downspouts.length })} />
          <View pointerEvents="none" style={{ position: "absolute", left: ins.left + space[3], right: ins.right + space[3], bottom: ins.bottom + space[3], alignItems: "center", gap: space[2] }}>
            {/* the colours in words: the canvas's own plate, here only to read */}
            <SummaryPlate testID="draw-3d-legend" label={legendA11y}>{legend(gutterFeet(settled), settled.downspouts.length ? Math.round(pipeFeet(settledParts)) : null)}</SummaryPlate>
            <View testID="draw-3d-note">
              <T v="caption" tone="mut" center>{[house3?.roof ? t("mod.gutters.three.roof") : "", house3?.open ? t("mod.gutters.three.open") : ""].filter(Boolean).join(" ")}</T>
            </View>
          </View>
        </View>
      ) : null}
      {/* top, ONE row (#1274, founder 12.11: «шапка — в одну строку»): back · the name (a lead, an address, «Привязать»; «Замер» before it is saved)
          · a small mark when the drawing is only on the phone (no cloud when all is saved) · fit · photos · «⋯» · «Готово»; a module that is off or
          past the trial says it under the row before the work starts */}
      <View pointerEvents="box-none" onLayout={onLay("header", (l) => l.y + l.height)} style={{ paddingTop: ins.top + space[2], paddingLeft: ins.left + space[3], paddingRight: ins.right + space[3] + panelSide, gap: space[2] }}>
        <RowView style={{ alignItems: "center", gap: space[1] }}>
          <View testID="draw-back"><IconButton icon="chevronLeft" label={t("mod.title")} onPress={back} /></View>
          <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: space[1] }}>
            {flat || !canSave ? (
              <T v="heading" w="semibold">{t("mod.gutters.draw.title")}</T>
            ) : head.kind !== "link" ? (
              // #4095 (spec 33 П45, draw/headTitle.ts): a lead — its name; a client's address — the street, the city, else the client's
              // name; never an empty pin
              <View testID={head.kind === "lead" ? "draw-lead" : "draw-place"} style={{ flexShrink: 1 }}>
                <Button label={head.label} accessibilityLabel={t(`mod.gutters.draw.head.${head.say}`, { name: head.label })} variant="ghost" size="phone" shrink onPress={() => router.push(head.href as never)} />
              </View>
            ) : demoHouseName(mId) ? (
              <T v="caption" w="semibold" numberOfLines={2} style={{ flexShrink: 1, minWidth: 0 }}>{t(demoHouseName(mId)!)}</T>
            ) : inStore ? (
              <View testID="draw-to-lead" style={{ flexShrink: 1 }}>
                {/* the filled pill is the button; no «＋» before the word: with the header's buttons at 40 (rule 3, #2350) «Привязать» is whole at 390 (e2e 412).
                    #4095: the founder's words «Привязать к лиду или клиенту» where they fit — the computer (1280); at 820 the side panel leaves
                    the header too narrow (it was cut «…к лиду или кл…»), there and on the phone «Привязать»; read aloud whole everywhere */}
                <Button label={device === "desktop" ? t("mod.gutters.draw.toLeadFull") : t("mod.gutters.draw.toLead")} accessibilityLabel={t("mod.gutters.draw.toLeadFull")} variant="outline" size="phone" shrink onPress={() => setLinkSheet(true)} />
              </View>
            ) : (
              <T v="heading" w="semibold">{t("mod.gutters.draw.title")}</T>
            )}
            {/* «?» beside the name (DS §12.2): the same steps as on the empty canvas, any time (#2186); by the words — the mark 18,
                not the round 40: at 390 the circle cut the client's name and «Привязать» (DS Б7 «место → размер», #4139) */}
            {/* the touch zones (44) of «?» and the camera do not overlap (rule 3; design review #5149): the name gives way; with «Привязать» a step
                less — at 375 the word is whole (e2e 5234) */}
            <View style={{ marginLeft: space[1], marginRight: demoHouseName(mId) ? space[3] : space[2] }}>
              {three ? <HelpButton title={t("mod.gutters.three.help.q")} text={t(helpDev === "mouse" ? "mod.gutters.three.help.mouse" : "mod.gutters.three.help")} testID="draw-help" /> : <HelpButton title={t("mod.gutters.draw.help.q")} text={`${helpText(t, helpDev)}\n\n${t("mod.gutters.draw.help.brief")}`} testID="draw-help" />}
            </View>
          </View>
          {mPhotos && !wide && !flat && canSave ? (
            <View testID="draw-photos-open" style={{ marginRight: space[1] /* a step more than the row's gap: the count on the corner must not touch «⋯» */ }}>
              {/* #4792 (founder 19.12: «кнопки… овальные»): the shared IconButton, as «⋯» and «‹» — a square of its role; the photos' count is its round corner count */}
              <IconButton icon="camera" label={photoN ? `${t("mod.gutters.photo.open")} · ${photoN}` : t("mod.gutters.photo.open")} badge={{ n: photoN }} testID="draw-photos-btn" onPress={() => setPhotoSheet(true)} />
            </View>
          ) : null}
          {canSave ? (
            <View ref={whoRef} collapsable={false} testID="draw-who">
              <IconButton icon="more" label={t("mod.gutters.draw.whoMenu")} onPress={() => whoRef.current?.measureInWindow((x: number, y: number, w: number, h: number) => setWhoAt({ x, y, w, h }))} />
            </View>
          ) : null}
          {inStore ? (
            // the header's buttons are one height (DS §19а: «высота кнопки 36»; founder 16.11, #1752: «Готово другого размера»)
            // while a window is open its «Сохранить» is the one accent (rule 2, DS §7.3): «Готово» steps back to secondary (#3090 п.3). Not hidden:
            // on 820/1280 the column's window is open whenever something is picked, and «Готово» is the way to the view (hiding it, 97907f3, broke that)
            estMain ? (
              <View testID={`draw-estimate-${estNow.kind === "open" && estNow.signed ? "signed" : estNow.kind}`}>
                {/* one word on every width (rule 34; design-review №2: «Сделать смету» left «Kev…» of the name at 390); no icon — the
                    client's name stays whole at 390 (e2e 4111 С6, 4129 С2: «Смета» is narrower than «Готово» was) */}
                <Button label={t("mod.gutters.draw.est")} accessibilityLabel={t(estNow.kind === "make" ? "mod.gutters.est.make" : estNow.kind === "update" ? "mod.gutters.est.update" : "mod.gutters.est.open")} variant={winShown ? "secondary" : "primary"} size="bar" oneLine onPress={() => void leaveBy(() => {}, true)} />
              </View>
            ) : (
              <View testID="draw-done"><Button label={t("mod.gutters.view.done")} variant={winShown ? "secondary" : "primary"} size="bar" oneLine onPress={() => void done()} /></View>
            )
          ) : null}
        </RowView>
        {/* #4129 (B′, founder 12.12 «придумай, как красиво сделать», the leader's choice by design review) + #4125: no network and the
            drawing waits on the phone — the shared Banner under the header (DS Б9, §19а), in words; one banner: «Не хватает downspout» (warn) wins; the round mark in the header is gone, the
            client's name is whole. Nothing when all is saved and sent (no cloud, #1274); none while the module is off (its own banner) */}
        {canSave && !flat && markShown(mark) && !shortShown ? (
          <View testID="draw-offline">
            <Banner tone="info" testID="draw-offline-banner" title={t("mod.gutters.draw.offline.title")} hint={t("mod.gutters.draw.offline.hint")} />
          </View>
        ) : null}
        {/* #4615: while the measurement is read, the module's state is not known yet — not «Модуль не подключён» (the waiting card says it) */}
        {canSave || waitRead ? null : (
          // #3583 (audit #3565, the leader's choice Б): the shared Banner (DS Б9), not a box of its own (rule 29) — on the demo site the
          // module is off until «Подключить», and the canvas says so with the way there
          <View testID="draw-not-saved" style={{ gap: space[2] }}>
            {/* design-review #3633: the same title as the review's («Модуль не подключён» / «Пробный период закончился»), the hint says
                what it means here; «Подключить» only to whom it is for — the director (as PricesScreen), the others read */}
            <Banner
              tone="warn"
              testID="draw-not-saved-banner"
              title={banner.title}
              hint={banner.hint}
              action={banner.action}
            />
            {/* past the trial a draft opens for reading — its photos too (founder О2) */}
            {mPhotos && !wide ? (
              <View testID="draw-photos-open" style={{ alignSelf: "flex-start" }}>
                <Button label={t("mod.gutters.photo.open")} icon="camera" size="sm" variant="ghost" onPress={() => setPhotoSheet(true)} />
              </View>
            ) : null}
          </View>
        )}
        {/* a chain short of downspouts (#1570): under the header, as a banner stands (DS) — not at the bottom, where the hand draws */}
        {shortShown ? (
          <Banner
            tone="warn"
            compact
            testID="draw-ds-short"
            // #4035 (founder 09.12: «сверху, но… не на 2 строчки»): one line — the title; which gutter and how many are said (`hint`), not shown
            title={short.length > 1 ? t("mod.gutters.draw.dsShort.titleMany", { n: short.length }) : t("mod.gutters.draw.dsShort.title")}
            // «водостоков 0 из 1», not «стоит 0» (read as a price); the story only when there is more than one, in full (design-reviewer #1570)
            hint={t("mod.gutters.draw.dsShort.hint", {
              run: new Set(settled.runs.map((r) => storyOf(r.attrs.story))).size > 1
                ? t("mod.gutters.draw.dsShort.runStory", { len: fmtLen(runLengthIn(shortRun), ch.lenFormat), n: storyOf(shortRun.attrs.story) })
                : t("mod.gutters.draw.dsShort.run", { len: fmtLen(runLengthIn(shortRun), ch.lenFormat) }),
              need: short[0]!.need,
              have: short[0]!.have,
            })}
            action={{ label: short.length > 1 ? t("mod.gutters.draw.dsShort.actionMany") : t("mod.gutters.draw.dsShort.action"), onPress: refill, icon: "plus" }}
            dismiss={{ label: t("mod.gutters.check.ok"), onPress: keepShort }}
          />
        ) : null}
        {/* the toolbar stuck to the top (founder 09.11): under the header */}
        {at === "top" && !flat ? <View pointerEvents="box-none" style={{ alignItems: grow ? "stretch" : "center" }}>{tools}</View> : null}
      </View>

      {waitRead && waitShown ? (
        // #4615: a measurement opened by its address before the company's data came — not read yet, so nothing is drawn on it (the read
        // would put its own drawing over the strokes, silently); the card takes the touches. Without the network — when it loads (DS §13.2)
        <View style={{ position: "absolute", left: space[6] + covers.l, right: space[6] + panelSide + covers.r, top: covers.t + space[2], bottom: covers.b + space[2], alignItems: "center", justifyContent: "center" }} testID="draw-loading">
          <Empty icon="clock" title={t(store.online ? "mod.gutters.draw.loading" : "mod.gutters.draw.loadingOffline")} hint={store.online ? undefined : t("mod.gutters.draw.loadingOfflineHint")} />
        </View>
      ) : !drawing.runs.length && !ghost && !wide && !waitRead ? (
        <View pointerEvents="none" style={{ position: "absolute", left: space[6] + covers.l, right: space[6] + panelSide + covers.r, top: covers.t + space[2], bottom: covers.b + space[2], alignItems: "center", justifyContent: "center" }} testID="draw-empty">
          {/* «Как рисовать» (founder 18.11, #2186): the four steps while the canvas is empty; every touch goes through to the canvas.
              Between the header and the bottom column (#2195 п.5: on its side the card ran over the toolbar); a phone on its side —
              the steps in two columns, so the card fits the low canvas */}
          <EmptyHelp lineIcon={lineIcon} dsIcon={dsIcon} device={helpDev} cols={flat ? 2 : 1} />
        </View>
      ) : null}
      {/* the live length beside the line being drawn (founder 09.11, #689), not at the top of the screen */}
      {gA && gB ? (
        <View
          pointerEvents="none"
          testID="draw-ghost-len"
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout;
            if (width !== ghostChip.w || height !== ghostChip.h) setGhostChip({ w: width, h: height });
          }}
          style={{ position: "absolute", opacity: ghostChip.w ? 1 : 0, ...ghostChipAt(gAo!, gBo!, ghostChip, { w: size.w, h: size.h, top: ins.top + space[8] + space[6] }, dt.labelGap + dt.runWSel) }}
        >
          <StatusChip status="neutral" label={fmtLen(ghostLen, ch.lenFormat)} />
        </View>
      ) : null}

      {/* the angle beside a free end being swung (#818): «90°» when it is held at a step */}
      {swing && view ? <SwingChip swing={swing} view={view} box={{ w: size.w, h: size.h, top: ins.top + space[8] + space[6] }} gap={dt.labelGap + dt.runWSel} out={outerPt} /> : null}

      {/* bottom: the toolbar (bottom / right hand / left hand) and the $ — always at the bottom */}
      {/* the word of the grip (founder 09.11): in the middle of the screen, where no edge's frame stands (#4794: at the bottom it lay over the frame) */}
      {gripping ? (
        <View pointerEvents="none" style={{ position: "absolute", left: ins.left + space[3], right: ins.right + space[3] + panelSide, top: win.height / 2, alignItems: "center" }}>
          <View testID="draw-grip-hint" style={{ paddingVertical: space[2], paddingHorizontal: space[3], borderRadius: radius.card, backgroundColor: c.ov, borderWidth: component.hairline, borderColor: c.bd }}>
            <T v="caption" w="semibold" center>{t("mod.gutters.draw.gripHint")}</T>
          </View>
        </View>
      ) : null}
      {/* where the toolbar sticks if let go now (founder 09.11): that edge outlined */}
      {gripping && dropAt ? (
        <View
          pointerEvents="none"
          testID={`draw-drop-${dropAt}`}
          style={{
            position: "absolute",
            borderWidth: dt.runW / 2,
            borderStyle: "dashed",
            borderColor: c.ink,
            borderRadius: radius.card,
            // #4794: the plate's own rectangle where it will stand — not the whole edge
            ...dropFrame(dropAt, plateBox(storyW.current || STORY_CELL_FALLBACK), { w: win.width, h: win.height, l: ins.left, r: ins.right, b: ins.bottom, panelSide, headerBottom: lay.current.header - (at === "top" && !flat ? plateBox(storyW.current || STORY_CELL_FALLBACK).row.h + space[2] : 0), flat, stretch: !wide && !flat }),
          }}
        />
      ) : null}
      <View
        pointerEvents={three ? "none" : "box-none"}
        // its top is where the drawing ends (#1667, «вписать»); its height is the toast's lane above it (#1819)
        onLayout={(e) => {
          onLay("colY", (l) => l.y)(e);
          setBarH(Math.round(e.nativeEvent.layout.height));
        }}
        // in 3D nothing is drawn or picked: the tools keep their place and size (the drawing's fit stands on them), unseen and out of reach
        aria-hidden={!!three}
        accessibilityElementsHidden={!!three}
        importantForAccessibility={three ? "no-hide-descendants" : "auto"}
        {...(three && Platform.OS === "web" ? ({ inert: true } as object) : {})}
        style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingLeft: ins.left + space[3], paddingRight: ins.right + space[3] + panelSide, paddingBottom: ins.bottom + space[3], gap: space[2], opacity: three ? 0 : 1 }}
      >
        {/* the toolbar keeps its place (#1630): below the chip and the hints when at the bottom; beside them, at its own edge, when on a side
            or when the phone lies on its side — the chip coming and going never moves it under the finger */}
        <View pointerEvents="box-none" style={row ? { flexDirection: "row", alignItems: "flex-end", gap: space[2] } : { gap: space[2] }}>
        {row && toolsFirst ? tools : null}
        <View
          testID="draw-chips-block"
          pointerEvents={chipsAside ? "none" : "box-none"}
          accessibilityElementsHidden={chipsAside}
          importantForAccessibility={chipsAside ? "no-hide-descendants" : "auto"}
          onLayout={(e) => {
            onLay("sumY", (l) => l.y)(e);
            setSumH(Math.round(e.nativeEvent.layout.height));
          }}
          style={[row ? { flex: 1, alignItems: toolsFirst ? "flex-end" : "flex-start", gap: space[2] } : { gap: space[2] }, chipsAside ? { opacity: 0 } : null]}
        >
        {hintText && !gripping ? (
          <View pointerEvents="none" testID="draw-hint" style={{ alignSelf: "center", paddingVertical: space[2], paddingHorizontal: space[3], borderRadius: radius.card, backgroundColor: c.ov, borderWidth: component.hairline, borderColor: c.bd }}>
            <T v="caption" w="semibold" center>{hintText}</T>
          </View>
        ) : null}
        {/* the summary chip (#1274, founder 12.11: «строки выбора нет — маленькая полупрозрачная плашка-сводка в нижнем углу», over the drawing, no row of its own):
            what is picked, else «Дальше: водостоки», else the totals; a tap opens the measurement's «Просмотр» (the materials and the sum) */}
        {askFor && !gripping && !ghost ? (
          <View testID="draw-ask-cap" accessibilityLiveRegion="polite" pointerEvents="none" style={{ alignSelf: "flex-start", maxWidth: "100%", gap: space[1], paddingHorizontal: space[3], paddingVertical: space[2], borderRadius: radius.button, backgroundColor: c.ov, borderWidth: component.hairline, borderColor: c.bd }}>
            <T v="caption" w="semibold">{t("mod.gutters.ask.left")}</T>
            <T v="caption" tone="mut">{t("mod.gutters.ask.hint")}</T>
          </View>
        ) : null}
        {/* the plate stays under the question: it does not hold up the way to the length, the downspouts and the estimate */}
        {showPlate || showChecks ? (
          <View pointerEvents="box-none" style={{ alignItems: "flex-start", gap: space[2], flexShrink: 1 }}>
            {/* #4750 (variant Г, DS §19а): ONE plate — the figures (gutter ft · downspout ft) and «Проверить N» in the same row; a tap on the figures
                opens «Просмотр замера» (the hint «Дальше» — the downspout tool; a picked corner — its window), on «Проверить N» — the checks */}
            <SummaryPlate
              testID={showPlate ? "draw-summary" : undefined}
              // the figures open the review (`done()`: the drawing is written first), a picked corner — its window; #4819: also with no downspout yet
              // (the «＋ downspout» cell next to the figures is the tool's own zone) and on a phone on its side
              // #4793: on a phone the plate of a picked gutter / downspout / End Cap opens ITS window; on 820/1280 its column is open — no button
              onPress={showPlate && canSave && (summary.kind === "selected" ? !!pickedC || plateOpensSel : inStore) ? () => { if (pickedC && summary.kind === "selected") setCornerSheet(pickedC.id); else if (summary.kind === "selected") openSelWindow(); else if (inStore) void done(); } : undefined}
              label={summaryA11y}
              then={showPlate && summary.kind === "nextDs" ? { children: <View testID="draw-next" style={{ flexDirection: "row", alignItems: "center", gap: space[1] }}><Icon name="plus" s={sizes.iconSm} color={c.ink} /><Icon name={dsIcon} s={sizes.iconSm} color={c.ink} /></View>, onPress: () => pick("ds"), label: t("mod.gutters.check.ds_loadPut"), testID: "draw-next-press" } : undefined}
              alert={showChecks ? { text: t("mod.gutters.check.row", { n: checksN }), onPress: () => setChecksOpen(true), testID: "draw-checks" } : undefined}
            >
              {showPlate ? (
                summary.kind === "selected" ? (
                  <View testID="draw-selected" style={{ flexDirection: "row", alignItems: "center", gap: space[2], flexShrink: 1, minWidth: 0 }}>
                    {summary.dsIcon ? <View testID="draw-selected-kind"><Icon name={summary.dsIcon} s={sizes.iconSm} color={c.ink} /></View> : null}
                    <T v="caption" w="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{(!wide && showChecks && selShort) || summary.text}</T>
                  </View>
                ) : summary.kind === "nextDs" ? (
                  legend(summary.gutterFt, null)
                ) : (
                  legend(summary.gutterFt, summary.pipeFt)
                )
              ) : null}
            </SummaryPlate>

            {/* #4221: «Поставить downspout» under the picked gutter the water from above falls on (the hint's row shows the place and picks it) */}
            {summary?.kind === "selected" && loadable && !flat ? (
              <SummaryPlate testID="draw-ds-load" onPress={loadNow} label={fixLabel}>
                <PlateStat icon={loadable.code === "far_ds" ? dsIcon : "plus"} text={fixLabel} />
              </SummaryPlate>
            ) : null}
            {/* the face side of the picked gutter, changed later by one press (#5149): the same step as «Сменить сторону лица» of an end's window */}
            {!askFor && selCaps && !flat ? (
              <SummaryPlate testID="draw-swap-lr" onPress={() => flipNow(selCaps.id, selCaps.end)} label={t("mod.gutters.ask.swap")}>
                <PlateStat icon="repeat" text={t("mod.gutters.ask.swap")} />
              </SummaryPlate>
            ) : null}
          </View>
        ) : null}
        </View>
        {row && !toolsFirst ? tools : null}
        </View>
        {/* at the bottom the toolbar is the lowest, at the very edge (#1630): the chip and the hints above it come and go without moving
            it — a toolbar that jumps under the finger sends the next tap to the canvas (a downspout put by a double tap on «Водосток») */}
        {row || at === "top" ? null : <View pointerEvents="box-none" style={{ alignItems: grow ? "stretch" : "center" }}>{tools}</View>}
      </View>

      {/* The compass (#2988, spec 33 П39): shown whenever there is a drawing; a press — the next side up (#4161), a long press — north up at once
          (#4210; VoiceOver: the action «Север вверх», the side on top is its value). On the canvas, in the top right
          corner under the header, as the compass in Maps: in the header it took the room of «Привязать» («При…» at 390, review of #3014).
          A compass (#4101, founder 10.12: «должен быть компас. Такой, как в картах»): its needle turns with the view (`live.r`, the same
          value that turns the layer) and points to the drawing's north */}
      {drawing.runs.length ? (
        <View pointerEvents="box-none" onLayout={(e) => { const l = e.nativeEvent.layout; setCompassAt((o) => (o && o.x0 === l.x && o.y0 === l.y && o.x1 === l.x + l.width && o.y1 === l.y + l.height ? o : { x0: l.x, y0: l.y, x1: l.x + l.width, y1: l.y + l.height })); }} style={{ position: "absolute", top: lay.current.header + space[2], right: ins.right + space[3] + panelSide, flexDirection: "row", gap: space[2] }}>
          {/* the 3D trial: one place, one press there and back, beside the compass (never a column) */}
          <View testID="draw-3d-toggle"><Button size="phone" variant="secondary" label={t(three ? "mod.gutters.three.back" : "mod.gutters.three.open3d")} accessibilityLabel={t(three ? "mod.gutters.three.backLong" : "mod.gutters.three.openLong")} onPress={() => { setPicked3(null); if (three) return setLook(null); setPhotoSheet(false); setLook("home"); }} /></View>
          {three ? (sameLook(three, home3) ? null : <View testID="draw-3d-reset"><IconButton icon="refresh" label={t("mod.gutters.three.reset")} onPress={() => setLook("home")} /></View>) : <View testID="draw-north"><IconButton
            icon="compass"
            iconTurn={live.r}
            label={t("mod.gutters.draw.turn")}
            accessibilityValue={{ text: t("mod.gutters.draw.turnTop", { side: t(`mod.gutters.draw.side.${sideUp(turnRad)}`) }) }}
            accessibilityHint={(normAngle(turnRad) || 0) === 0 ? undefined : t("mod.gutters.draw.northUpHint")}
            // its own name (not «longpress»): VoiceOver puts it in the rotor's «Действия» (design-review #4210); hidden while north is up (DS Б5)
            accessibilityActions={(normAngle(turnRad) || 0) === 0 ? undefined : [{ name: "northUp", label: t("mod.gutters.draw.northUp") }]}
            onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === "northUp") turnNorth(); }}
            onPress={turnNext}
            onLongPress={turnNorth}
          /></View>}
        </View>
      ) : null}
      {/* #4750 (founder 19.12: «Весь рисунок» in «⋯» is a double): a button under the compass, only while the view is away from the whole drawing */}
      {drawing.runs.length && compassAt && away && !three ? (
        <View pointerEvents="box-none" style={{ position: "absolute", top: compassAt.y1 + space[2], right: ins.right + space[3] + panelSide }}>
          <View testID="draw-fit"><IconButton icon="expand" label={t("mod.gutters.draw.fit")} onPress={() => { if (size.w) setView(fit(drawing, size, turnRad)); }} /></View>
        </View>
      ) : null}
      {/* 820/1280: the panel on the right (what is picked, or how to pick); 390: the sheet from «Свойства» */}
      {wide ? (
        // the length window of a new gutter (it goes away on «Отменить») stands over the column: the column dims and takes no
        // touch until it closes — one place to edit the length (design-review #3066 №13)
        <View testID="draw-panel" pointerEvents={quick || waitRead ? "none" : "auto"} accessibilityElementsHidden={!!quick || waitRead} importantForAccessibility={quick || waitRead ? "no-hide-descendants" : "auto"} style={{ opacity: quick || waitRead ? component.dimOpacity : 1, position: "absolute", right: ins.right + space[3], top: ins.top + space[2], bottom: ins.bottom + space[3], width: component.panelW, padding: space[3], borderRadius: radius.card, backgroundColor: c.ov, borderWidth: component.hairline, borderColor: c.bd, gap: space[2] }}>
          {newSheet ? (
            <>
              <AttrBody>{newBody()}</AttrBody>
              <WinButtons onClose={() => void closeNewPanel()} onSave={saveNew} dirty={newEdited} />
            </>
          ) : attrs ? (
            <>
              <AttrBody>{attrs}</AttrBody>
              <WinButtons onClose={() => void closePanel()} onSave={() => { saveObj(); setSelected(null); }} dirty={winEdited || alsoNew} />
            </>
          ) : (
            <View style={{ flex: 1, gap: space[4] }}>
              {mPhotos}
              {!drawing.runs.length && !ghost ? (
                // #2195 п.4 (design review of #2186): from 820 an empty canvas stays clean — «Как рисовать» stands in the panel,
                // where the properties will be (as Freeform keeps its canvas empty); after the first line — the panel's own words
                // at the top of the panel, as the properties will stand (an inspector reads from the top; design review of #2195 п.4)
                <View testID="draw-panel-empty" style={{ flex: 1, justifyContent: "flex-start" }}>
                  <EmptyHelp lineIcon={lineIcon} dsIcon={dsIcon} device={helpDev} bare />
                </View>
              ) : (
                <View testID="draw-panel-empty" style={{ flex: 1, justifyContent: "center" }}>
                  <T tone="mut" center>{t("mod.gutters.attr.none")}</T>
                </View>
              )}
            </View>
          )}
        </View>
      ) : null}
      <Sheet
        title={kindPage ? kindTitle : selTitle}
        onBack={kindPage ? () => setKindPage(false) : undefined}
        visible={!wide && sheet && !!attrs && !newSheet}
        onClose={() => { discardWin(); setSheet(false); }}
        onExited={() => {
          const e = endAfter.current;
          endAfter.current = null;
          if (e) setEndSheet(e);
        }}
        dirty={winEdited}
        onSave={() => { saveObj(); setSheet(false); }}
        footer={<WinButtons onClose={() => { discardWin(); setSheet(false); }} onSave={() => { saveObj(); setSheet(false); }} dirty={winEdited || alsoNew} />}
      >
        <AttrBody inSheet>{attrs}</AttrBody>
      </Sheet>
      <Sheet
        title={newTitle}
        visible={!wide && !!newSheet}
        onClose={closeNew}
        dirty={newEdited}
        onSave={saveNew}
        footer={<WinButtons onClose={closeNew} onSave={saveNew} dirty={newEdited} />}
      >
        <AttrBody inSheet>{newBody()}</AttrBody>
      </Sheet>
      <NewDrawingAsk
        visible={asking}
        draft={askDraft ?? newDef}
        was={newDef}
        ch={ch}
        story={story}
        onDraft={setAskDraft}
        onStart={() => { if (askDraft) setNewDef(askDraft); setAskDraft(null); setAsking(false); }}
        onClose={(answered) => { setAskDraft(null); setAsking(false); if (!answered) back(); }}
      />
      {match.sheet}
      {m ? <LinkSheet visible={linkSheet} onClose={() => setLinkSheet(false)} measurementId={m.id} linked={linked} /> : null}
      <ChecksSheet
        visible={checksOpen}
        canPut={(h) => !flat && fixable(h)}
        hints={hints}
        kept={keptHints}
        drawing={drawing}
        fmt={ch.lenFormat}
        onClose={() => { dsAfterChecks.current = null; sameAfterChecks.current = null; setChecksOpen(false); }}
        onExited={() => {
          const same = sameAfterChecks.current;
          sameAfterChecks.current = null;
          if (same) setSameFor(same);
          const id = dsAfterChecks.current;
          dsAfterChecks.current = null;
          // picked something else meanwhile: the person's wish is no longer this window
          if (id && cur.current.selected === id) { setDsBrief(null); setSheet(true); }
        }}
        // the place on the canvas: its gutter picked (a downspout off every gutter has no place — the sheet only closes)
        onGo={(h: DrawingHint) => {
          setChecksOpen(false);
          // #4508: kinds of gutter or downspout mixed — the choice «Сделать одинаковыми» once the sheet has gone
          if (h.code === "mixed_gutter" || h.code === "mixed_ds") {
            sameAfterChecks.current = h;
            return;
          }
          // #4189 (design / crm review 11.12): a bottom with no length — the downspout itself picked, brought into sight and its window
          // opened on the length's field once the sheet has gone (2 presses to fix instead of 4)
          // #4197 PR-2a: an outlet with nowhere for its water — the same: the outlet picked, its window («Поставить downspout») after the sheet
          if ((h.code === "ds_bottom_no_len" || h.code === "ds_roof_first" || h.code === "outlet_nowhere") && h.downspoutId) {
            const d = cur.current.drawing;
            const x = d.downspouts.find((y) => y.id === h.downspoutId);
            const r = x && d.runs.find((y) => y.id === x.runId);
            if (!x || !r) return;
            setSelected(x.id);
            dsAfterChecks.current = x.id;
            const t = Math.min(1, Math.max(0, x.atIn / (runLengthIn(r) || 1)));
            const v = cur.current.view;
            if (v && cur.current.size.w) {
              const next = showPlace(v, [[r.a[0] + (r.b[0] - r.a[0]) * t, r.a[1] + (r.b[1] - r.a[1]) * t]], cur.current.size, freeInsets());
              if (next !== v) onTouchView(next);
            }
            return;
          }
          if (h.runIds[0]) setSelected(h.runIds[0]);
          // #4162 (founder 10.12: «Мне ж чертёж весь придется искать?»): the place is brought into sight — its gutters (two almost-meeting
          // ends: those ends) — at the person's scale; already seen — nothing moves
          const d = cur.current.drawing;
          const runOf = (id: string) => d.runs.find((r) => r.id === id);
          const pts: P[] = h.code === "near_corner" && h.ends
            ? h.runIds.slice(0, 2).flatMap((id, i) => { const r = runOf(id); return r ? [h.ends![i] ? r.b : r.a] : []; })
            : h.runIds.flatMap((id) => { const r = runOf(id); return r ? [r.a, r.b] : []; });
          const v = cur.current.view;
          if (v && pts.length && cur.current.size.w) {
            const next = showPlace(v, pts, cur.current.size, freeInsets());
            if (next !== v) onTouchView(next);
          }
        }}
        // «Оставить так» (#4163): kept in the drawing (one step of «Назад»), «Вернуть» on the toast for 5 s (rule 5)
        onKeep={(h: DrawingHint) => {
          const before = cur.current.drawing;
          const kept = markOk(before, h);
          if (kept === before) return;
          commit(kept);
          toast.show(t("mod.gutters.check.okDone"), localUndo(() => { const now = cur.current.drawing; commit(unmarkOk(now, h), now, true); }));
        }}
        onBack={(h: DrawingHint) => commit(unmarkOk(cur.current.drawing, h))}
      />
      <SameSheet
        hint={sameFor}
        fmt={ch.lenFormat}
        noPrice={(code, key) => variantNoPrice(store.role, settledParts, store.db.catalog, code, key)}
        onClose={() => setSameFor(null)}
        onKeep={(h) => {
          setSameFor(null);
          const before = cur.current.drawing;
          const kept = markOk(before, h);
          if (kept === before) return;
          commit(kept);
          toast.show(t("mod.gutters.check.okDone"), localUndo(() => { const now = cur.current.drawing; commit(unmarkOk(now, h), now, true); }));
        }}
        // one drawing: one step of «Назад» and «Вернуть» on the toast for 5 s (rule 5); the estimate follows the drawing as after a change by hand
        onPick={(h, key) => {
          setSameFor(null);
          const before = cur.current.drawing;
          const next = h.code === "mixed_gutter" ? sameGutters(before, key, ch) : sameDownspouts(before, key, ch);
          if (next === before) return;
          commit(next);
          toast.show(t("mod.gutters.check.sameDone"), localUndo(() => commit(before, cur.current.drawing, true)));
        }}
      />
      <DeleteMeasurementSheet visible={!!askDelete} on={askDelete ?? NO_ESTIMATES} onDelete={deleteNow} onClose={() => setAskDelete(null)} />
      <Menu visible={!!whoAt} anchor={whoAt} items={whoItems} onSelect={onWho} onClose={() => setWhoAt(null)} />
      <InputWindow visible={canSave && !!editRun} onClose={() => setLenEdit(null)} scroll={false}>
        {editRun ? <QuickLength key={editRun.id} fmt={lenUnit ?? ch.lenFormat} onUnit={setLenUnit} run={editRun} start={runLengthIn(editRun)} onLength={(n) => commit(setLength(cur.current.drawing, editRun.id, n))} onDone={() => setLenEdit(null)} onCancel={() => setLenEdit(null)} /> : null}
      </InputWindow>
      {/* «Ещё свойства ›» (spec 72 С3): the gutter's whole window opens once the length window has gone — never two at once (#743) */}
      <InputWindow visible={canSave && !!quick} onClose={cancelQuick} scroll={false} onExited={() => { const id = moreAfter.current; moreAfter.current = null; if (id) { setSelected(id); setSheet(true); } }}>
        {quick ? <QuickLength fmt={lenUnit ?? ch.lenFormat} onUnit={setLenUnit} run={quick} onLength={(n) => commit(setLength(cur.current.drawing, quick.id, n))} onDone={() => setQuickRun(null)} onCancel={cancelQuick} onTyped={(n) => { quickTyped.current = n; }} onMore={() => { moreAfter.current = quick.id; setQuickRun(null); }} /> : null}
      </InputWindow>
      {/* «Gutter end · L/R» (a double tap on a free end, #1273): the line's face on top, «Удалить End Cap» an action (#3443) */}
      {/* #3830 (design-reviewer + crm-reviewer 09.12): no fields, only actions — an action sheet: each row done at once with «Вернуть»,
          no draft and no «Закрыть | Сохранить» below; closed by ✕ or a swipe (DS §7.3, the exception of a window without fields) */}
      <Sheet
        title={endTitle}
        visible={canSave && !!endRun}
        onClose={() => setEndSheet(null)}
      >
        {endRun && endSheet ? (
          <EndSheet
            capOff={!!endRun.noCap?.[endSheet.end]}
            side={capSide(endSheet.end, houseSides(drawing)(endRun))}
            onCap={(off) => capNow(endSheet.id, endSheet.end, off)}
            onFlip={() => flipNow(endSheet.id, endSheet.end)}
          />
        ) : null}
      </Sheet>
      {/* half the screen on the phone (#3071, design review №8): the corner on the canvas stays in view while its kind changes; pulled up — all of it */}
      <Sheet
        title={cornerTitle}
        visible={canSave && !!corner}
        onClose={() => { discardWin(); setCornerSheet(null); }}
        height="medium"
        dirty={winEdited}
        onSave={() => { saveWin(); setCornerSheet(null); }}
        footer={<WinButtons onClose={() => { discardWin(); setCornerSheet(null); }} onSave={() => { saveWin(); setCornerSheet(null); }} dirty={winEdited} />}
      >
        {corner ? (
          <CornerSheet
            d={drawing}
            f={corner}
            cut={cut}
            fmt={ch.lenFormat}
            tape={tape}
            splashOn={!splashOff(drawing, corner)}
            onKind={cornerKind}
            onSplash={(on) => winCommit(setCornerSplash(cur.current.drawing, corner, on))}
            onSplit={() => splitAt(corner.id)}
            onAngle={(deg) => winCommit(setCornerAngle(cur.current.drawing, corner, deg))}
            method={<CornerMethodPick c={cornerMethodOf(corner)} onCorner={onCorner} />}
            joint={cornerJoint}
            onDetach={detachAt}
          />
        ) : null}
      </Sheet>
      <Sheet visible={moreSheet !== null} onClose={() => setMoreSheet(null)}>
        <View testID="draw-more-sheet" style={{ gap: space[2] }}>
          {moreSheet === "layers" ? (
            <View testID="draw-layers" style={{ gap: space[2] }}>
              <T v="heading">{t("mod.gutters.draw.layersTitle")}</T>
              {/* #3983 (#1206, DS Н-48 «строка с переключателем»): the whole row flips its layer — ToggleRow in the field's frame (DS §11 п.17а), not a lone Toggle */}
              {(["grid", "labels", "ds"] as const).map((l) => (
                <View key={l} testID={`draw-layer-${l}`}>
                  <ToggleRow label={t(`mod.gutters.draw.layer.${l}`)} caption={l === "ds" ? t("mod.gutters.draw.layer.dsHint") : l === "labels" ? t("mod.gutters.draw.layer.labelsHint") : undefined} value={layers[l]} onChange={(on) => toggleLayer(l, on)} />
                </View>
              ))}
              {planU && m ? <PlanLayers measurementId={m.id} underlay={planU} dark={themeName === "dark"} show={showPlan} onShow={setShowPlan} readOnly={!canSave} onRemoved={() => setMoreSheet(null)} onEdit={() => setMoreSheet(null)} /> : null}
              <View testID="draw-layers-hint"><T v="caption" tone="mut">{t("mod.gutters.draw.layersHint")}</T></View>
            </View>
          ) : null}
        </View>
      </Sheet>
      {m && inStore ? <PlanSource visible={planSource} measurementId={m.id} onClose={() => setPlanSource(false)} /> : null}
      <Sheet visible={!wide && photoSheet && !!mPhotos} onClose={() => setPhotoSheet(false)}>
        {mPhotos}
      </Sheet>
      {winAsk}
    </View>
  );
}
