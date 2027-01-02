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
import { holdsBack } from "./holdsBack";
import { registerDirtySheet, settleDirtySheets } from "@/ui/dirtySheets";
import { sheetTakesBack } from "@/ui/sheetBackHold";
import { sizeText } from "../sizeText";
import { useCallback, useEffect, useMemo, useRef, useState, useDeferredValue } from "react";
import { Dimensions, Platform, useWindowDimensions, View, type LayoutChangeEvent } from "react-native";
import { Redirect, router, Stack, useIsFocused, useLocalSearchParams, usePreventRemove, type Href } from "expo-router";
import * as Crypto from "expo-crypto";
import Svg, { Line } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReducedMotion } from "react-native-reanimated";
import { StatusNote } from "@/ui/statusNote";
import { GestureDetector, PointerType, usePanGesture, useSimultaneousGestures, useTapGesture } from "react-native-gesture-handler";
import { computeGutterParts, resolveGutterRules } from "@octo/estimating-engine";
import { breakpoint, component, drawing as dt, drawSign, font, gesture, motion, radius, size as sizes, space, z } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { useI18n, type DictKey } from "@/i18n";
import { moduleHref, moduleState, moduleUsable } from "@/modules/registry";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { Button, ChoiceChips, IconButton, StatusChip } from "@/ui/controls";
import { Icon, Press, T, type IconKey } from "@/ui/primitives";
import { Menu, Sheet, useToast } from "@/ui/overlays";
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
import { FoldScrim, Toolbar, type ToolCell, type ToolbarFold } from "@/ui/toolbar";
import { SummaryPlate } from "@/ui/summaryPlate";
import { draftFor, foldStands, kindChosen, toolPressed, type FoldKind } from "./toolRow";
import { DrawLegend } from "./DrawLegend";
import { CanvasView, useCanvasGestures, useLive } from "../canvas/CanvasView";
import { labelTurnDeg, toInner, toOuter, turned, turnPad, type ScreenBox } from "../canvas/outerTurn";
import { dsGrab, underFinger } from "../canvas/touch";
import { nextQuarter, northTurn, normAngle, sideUp } from "../canvas/viewRotate";
import { withTiming } from "react-native-reanimated";
import { tapRule, type LastTap } from "../canvas/doubleTap";
import { blinkPlan, dimAt } from "../canvas/dsBlink";
import { answerDsOld, clearSign, followHouse, restoreSign, setGuard, setOld, signRuns, type GuardScope, type OldScope, type SignWhat } from "../canvas/workScope";
import { signAt } from "../canvas/signs";
import { canPull, deleteTarget, endOfLift, endPickedOf, hasCap, holdsCorner, type PickedEnd } from "../canvas/endPick";
import { PickFlash, pickShape } from "../canvas/PickFlash";
import { NewDrawingAsk } from "./NewDrawingAsk";
import { OpenChoicesSheet } from "./OpenChoicesSheet";
import { chooseInDefaults, chooseOpen, chosenOf } from "./materialAnswers";
import { anyOpen, dsOpen, openOf, runOpen } from "../canvas/undecided";
import { chosenText, openList, openShort, quietAutoUpdate, recountedText } from "../openText";
import { outletOf } from "./outletPick"; // #535: the outlet the engine counts (the chosen one, else the pipe's)
import { asksNew } from "./newAsk";
import { adoptKept, dsFor, hasAny, likeElement, newDefaultsFromJson, newDirty, patchDs, patchRun, pruneStored, readDefaults, resetKind, runFor, storeDefaults, storedDefaults, workingDefaults, type NewDefaults } from "../canvas/toolDefaults";
import { ToggleRow } from "@/ui/toggleRow";
import { CornerSheet } from "./CornerSheet";
import { EndSheet } from "./EndSheet";
import { endRows } from "./endRows";
import { flippedRuns } from "./endCapAction";
import { autoDownspouts, commitAuto, fixHint, refillChain, shortChains } from "../canvas/autoDs";
import { dsSeries, dsStep, takeBackAll, takeBackDs, type DsStep } from "../canvas/dsUndo";
import { type Lift, SNAP_PHOTO_DEG, type Tol, liftTarget, setStoryChain, dsHeightsChanged, restoreStories, addDownspout, cornerTick, drawSnap, drawTick, endByKey, strokeEnd, DRAW_SLOP_PX, pullTick, withoutDs, alongAxis, finishStroke, flipFace, dragDs, cornerMovable, grabbedCorner, grabbedEnd, HELD_ORIGINAL, moveCorner, moveJoint, moveRun, jointEnds, detachFromJoint, sameDirection, swingEnd, type Refusal, splitCorner, setCapOff, setCornerAngle, setCornerSplash, hitTest, onCornerPoint, lineRefused, moveEnd, pushHistory, redo, removeElement, restoreRemoved, setCornerMethod, setDsAttrs, outletPatch, setRunAttrs, strokeStart, undo, type History, type Stroke, type Hit } from "../canvas/edit";
import { holdBegin, holdCancel, holdFire, holdMove, holdIsTap, type Hold } from "../canvas/holdLift";
import { dsKindOf, dsKindPatch, dsKindsFor, OFFERED_PROFILES, dsOnGutter, dsStoryPatch, dsStoryShown, PROFILE_ICON, type DsAttrs, type RunAttrs } from "../canvas/attrs";
import type { GutterProfile } from "@octo/estimating-engine";
import { dsKindWords, runKindText as kindTextOf } from "./kindText";
import { CornerSketch, CornerTriangle } from "./CornerSketch";
import { ghostChipAt } from "./ghostChip";
import { HandLoupe, MagnetWord } from "./HandPoint";
import { lineDeg, loupeBy, pointInHand } from "./pointInHand";
import { DsFlag } from "./DsFlag";
import { type FlagBox, flagWay } from "./flagAt";
import { haptics } from "@/ui/haptics";
import { markShown, saveMark } from "./saveMark";
import { InputWindow } from "./InputWindow";
import { partTitleText, partWindowFor } from "./partWindow";
import { partNos } from "../canvas/partNo";
import { grabRule, openingTool, type Tool } from "../canvas/grab";
import { movedText } from "./movedText";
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
import { runWork } from "../canvas/partKind";
import { fitDrawing, fitKey, frameView, keepFit, sidesKey } from "../canvas/fitDrawing";
import { dropFrame, plateBox, STORY_CELL_FALLBACK } from "./dropFrame";
import { dropHaptic, foldTipSeen, forgetOldDraft, keepFoldTip, loadToolbarPlace, placeAt, saveToolbarPlace, type ToolbarPlace } from "../canvas/localStore";
import { makeModuleStore, restoreStatus } from "../canvas/moduleStore";
import { gutterData, measurementOf, photosOf, retryPhoto, retryable, setNewDefaults, setUnderlay, UNDERLAY_TOO_BIG } from "../data";
import { UnderlayLayer } from "../canvas/UnderlayLayer";
import { planBounds, underlayOpacityOf } from "../canvas/underlayPlace";
import { PhotoDim } from "./PhotoDim";
import { usePlanSource } from "./PlanSource";
import { usePlanPhoto } from "./usePlanPhoto";
import { askWalls, dropWalls } from "./otherPhoto";
import { PlanStart } from "./PlanStart";
import type { FreshDrawing } from "./planBegin";
import { placeShot } from "./placeShot";
import { takePhotoOff } from "./planBegin";
import { atStorey, runK, saidHints, storeyK, typeLength, planWaits, rulerUnit, anchor, nearLine, shownPlan, traced, tracedOver } from "../canvas/planSide";
import { drawingKept, drawnOf } from "../canvas/readDrawing";
import type { Underlay } from "../canvas/underlay";
import { RulerLine } from "../canvas/RulerLine";
import { useNestedRadius } from "@/ui/nestedRadius";
import { usePeek } from "./usePeek";
import { rulerLen, usePlanRuler } from "./usePlanRuler";
import { joinedSaid } from "../view/autoStep";
import { estimateHref, exitStep } from "../view/exitStep";
import { estimateFromDrawing } from "../view/estimateInput";
import { canSeeClientMoney } from "@/features/clients";
import { makeSaver } from "../canvas/draftStore";
import { onAppLeave } from "@/data/appActive";
import { settleAllWriters } from "@/data/persist";
import { LinkSheet } from "./LinkSheet";
import { useLeadMatch } from "@/features/lead/useLeadMatch";
import { leadClientMatch, type LeadClientAnswer } from "@/features/leads";
import { newFeet, pipeFeet, summaryOf } from "./summary";
import { ActionRow, AimRow } from "./ActionRow";
import { AimLayer, type Aimed } from "./AimLayer";
import { RulerAim } from "./RulerAim";
import { RulerCheck } from "./RulerCheck";
import { aimWord, endsFree, carryPen, handOn, leadTo, ledStep, lineOf, notYet, onLine, penBook, penLine, penNow, splitMiddle, tooNear, type Pen } from "../canvas/trace";
import { saveStep } from "./saveStep";
import { toElements, type MeasurementRow } from "../canvas/model";
import { estimateRules } from "../estimateVersion";
import { choicesFor, readRules, toRulesOverride } from "../settings";
import { buildScene, manyStories, showPlace, storyOf, toPlan, toScreen, zoomLimits, type Insets, type Scene, type Story, type View as PlanView } from "../canvas/scene";
import { DS_MARK_R, LABEL_FONT, SvgPainter } from "../canvas/SvgPainter";
import { GridLayer } from "../canvas/GridLayer";
import { useJsGestureConfig } from "../canvas/jsGestureConfig";
import { HouseView } from "../three/HouseView";
import { partName } from "../prices";
import { clientLangOf, deleteBlock, estimateAction, estimateOfMeasurement, estimatesOn, leadToAsk, makeEstimate, recountsNow, removeMeasurementDetached } from "../estimateLink";
import { DeleteMeasurementSheet, NO_ESTIMATES } from "../view/DeleteMeasurementSheet";
import type { ModuleEstimateStore } from "@/modules/registry";
import { tFor } from "@/i18n/translate";
import { cornerChoiceOf, cornerCut, findCorners, capSide, houseSides, splashOff, runEnds, drawnLengthIn, runLengthIn, toMeasurement, withoutDuplicates, type CornerChoice, type Drawing, type DrawnDownspout, type DrawnRun, type FoundCorner, type P } from "../geometry";
import { localUndo, withAfter, type GuardedUndo } from "@/data/undo";
import { drawingChecks, markOk, PUT_CODES, shownHints, unmarkOk, type DrawingHint } from "../canvas/checks";
import { ChecksSheet } from "./ChecksSheet";
import { SameSheet } from "./SameSheet";
import { sameDownspouts, sameGutters } from "../canvas/same";
import { variantNoPrice } from "./checksPrice";

/** a finger's reach on the glass, whatever the zoom: half the 44 pt touch target */
const FINGER = sizes.hitMin / 2;
/** what the plate of «Прозрачность фото» takes more than the plate it stands in the place of, at most */
const DIM_ROOM = sizes.hitMin * 4;

/** a window opened BY a tap waits `durFast`: the `click` the browser sends after the touch — late on a busy page — must not land in it (see the tap handler) */
const afterTap = (f: () => void) => setTimeout(f, motion.durFast);
/** the width of a magnet's window across a ray, in the finger's pixels (a quarter of a hit target; plan inches = px ÷ scale, #818) */
const SNAP_PX = sizes.hitMin / 4;
/** a tap this soon after a two-finger gesture began or ended is not a tap */
const MULTI_TAP_MS = motion.durSlow * 2;
/** with the aim on: this far a finger has moved the sheet, it did not tap (half of what a stroke needs) */
const NUDGE_PX = DRAW_SLOP_PX / 2;
/** an end of a map's scale bar put right (вопрос 50): the whole bar would be this long on the screen then, px — the prototype's ×2.2 */
const BAR_NEAR_PX = 650;
const SAVE_AFTER_MS = 1000;
const EMPTY: Drawing = { runs: [], downspouts: [] };

/** a downspout size for the bar: «3×4», a round one «3″» */
const dsSizeText = sizeText; // one format everywhere (#1916)

const NO_VIEW: PlanView = { k: 1, ox: 0, oy: 0 };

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
  const plateR = useNestedRadius(radius.card);
  const { wide: wideScreen, device } = useDevice();
  // a phone on its side (founder 08.11): a clean sheet — no app menu, no side panel, only «назад» and «вписать»;
  // the attributes come in a sheet as on the phone held upright
  const win = useWindowDimensions();
  const flat = win.width > win.height && win.height <= breakpoint.phoneSide;
  const wide = wideScreen && !flat;
  useHideTabBar(flat);
  const toast = useToast();
  const writeUs = useTrialEndWrite("gutters");
  const store = useStore();
  /** who deletes a measurement (#2013: a tech changes only the estimates he made) */
  const who = { role: store.role, me: store.db.me };
  const params = useLocalSearchParams<{ m?: string; lead?: string; property?: string; estimate?: string; choose?: string; from?: string }>();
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
  // #5314: «Не выбрано» — the open choices of the drawing; `?choose=1` (the estimate's and the order's «Выбрать») opens them at once
  const [openSheet, setOpenSheet] = useState(params.choose === "1");
  const fromDoc = params.from === "doc";

  const [drawing, setDrawingRaw] = useState<Drawing>(EMPTY);
  /** #4230 Б: every drawing the canvas shows has its parts numbered — a new part gets the next ordinal, a part brought back keeps its own,
   *  in the parts' order (canvas/seq.ts); the numbered drawing is returned for `cur` */
  const planAt = useRef<Underlay | undefined>(undefined); // the plan the drawing's inches are of (usePlanRuler.tsx)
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
  /** what a finger does (canvas/grab.ts): a ready drawing opens for looking, an empty one for drawing (#5521) */
  const [tool0, setTool] = useState<Tool>("line");
  /** a kept drawing that may not be changed (the module off, past the trial) is only looked at: «Смотреть», whatever was pressed (#5546) */
  const closed = !canSave && !!params.m; // (a new one without the module is a try: it may be drawn, nothing is kept)
  const tool: Tool = closed ? "view" : tool0;
  /** #5523: how «Gutter» draws — points under the aim (the sheet moves, the aim stands) or by the finger, as ever; a downspout goes the same way */
  const [way, setWay] = useState<"aim" | "hand">("aim");
  /** the line led by the aim (canvas/trace.ts): on this screen only; `book` — what it was at each step of «Назад» */
  const [penKept, setPenKept] = useState<Pen | null>(null);
  const penRef = useRef<Pen | null>(null);
  const book = useRef(penBook()).current;
  const pen = useMemo(() => penNow(drawing, penKept), [drawing, penKept]);
  const ledRuns = useMemo(() => new Set(pen?.from ? penLine(drawing, pen).runs : []), [pen, drawing]);
  /** the drawing as the sheet shows it: without the automatic downspouts of the line still led by the aim — they come when it is over, not jumping from end to end with each point.
   *  They ARE in the drawing all the while: written, counted, taken back with it — one drawing, one truth */
  const seen = useMemo(() => (way === "aim" && tool !== "view" && pen ? notYet(drawing, pen) : drawing), [drawing, pen, way, tool]);
  const seenNow = useRef(seen);
  seenNow.current = seen;
  useEffect(() => { if (!book.has(drawing)) book.put(drawing, penNow(drawing, penRef.current)); }, [drawing, book]);
  /** the aim is on the screen: a finger moves the sheet and takes nothing (kept fresh each render for the gestures, made once) */
  const aiming = useRef(false);
  const aimed = useRef<Aimed | null>(null);
  const settleAim = useRef<() => void>(() => {});
  const aimTap = useRef<(h: Hit | null, onLabel: boolean, p: P) => boolean>(() => false);
  const fingerDown = useRef(false);
  const stopGlide = useRef<() => void>(() => {});
  const hushNow = useRef<() => void>(() => {}); // what was said of the last press is done with: the sheet or a part is moved
  /** the line's end under the aim — when it is out of sight, or (`always`) whenever it is not there */
  const bringPen = useRef<(at: P, always?: boolean) => void>(() => {});
  const endLineRef = useRef<(words?: boolean) => void>(() => {});
  /** the straight joint «Добавить угол» put in a gutter, picked: the next pull takes it */
  const [pickedJoint, setPickedJoint] = useState<P | null>(null);
  const jointNow = useRef<P | null>(null);
  const jointHeld = useRef(false); // …and in the hand now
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
  const [flash, setFlash] = useState(0); // the taps that picked something: each lights it red (#5521, PickFlash.tsx)
  useEffect(() => { if (pickedEnd && pickedEnd.id !== selected) setPickedEnd(null); }, [selected, pickedEnd]);
  /** a corner picked (#3066, spec 33-canvas-ui §3 «нажатие — выбрать угол»): the corner, not its gutter — nothing else is `selected` then */
  const [pickedCorner, setPickedCorner] = useState<string | null>(null);
  useEffect(() => { if (selected && pickedCorner) setPickedCorner(null); }, [selected, pickedCorner]);
  /** a sign picked by itself (#5550): «Демонтаж» or the guard of this gutter — with all it was put on as one (`signRuns`); nothing else is `selected` then */
  const [signTap, setSignTap] = useState<{ what: SignWhat; id: string } | null>(null);
  useEffect(() => { if ((selected || pickedCorner) && signTap) setSignTap(null); }, [selected, pickedCorner, signTap]);
  const joint = pickedJoint && !selected && !pickedCorner && !signTap && jointEnds(drawing, pickedJoint).length === 2 ? pickedJoint : null;
  jointNow.current = joint;
  const pickedSign = useMemo(() => { const ids = signTap ? signRuns(drawing, signTap.what, signTap.id) : []; return signTap && ids.length ? { ...signTap, ids } : null; }, [signTap, drawing]);
  // the drawing changed (a gutter drawn, an end pulled, the length set): what is picked is the gutter, not its cap — the lift of a
  // stroke on the web is a tap on its end
  const pulledEnd = useRef(false); // …unless it was that end itself the finger pulled: it stays the picked one (#5546)
  const drawnAt = useRef<{ d: Drawing | null; at: number }>({ d: null, at: 0 });
  useEffect(() => {
    if (drawnAt.current.d === drawing) return;
    const was = drawnAt.current.d;
    drawnAt.current = { d: drawing, at: Date.now() };
    // (its cap taken off or put back: the same end is still the picked one, #5521)
    setPickedEnd((e) => { const of = (x: Drawing | null) => x?.runs.find((r) => r.id === e?.id), [r0, r1] = [of(was), of(drawing)]; return e && r0 && r1 && (pulledEnd.current || (r0.a === r1.a && r0.b === r1.b)) ? e : null; });
  }, [drawing]);
  const [place, setPlace] = useState<ToolbarPlace>("bottom");
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<PlanView | null>(null);
  const [ghost, setGhost] = useState<{ a: P; b: P } | null>(null);
  const [ghostChip, setGhostChip] = useState({ w: 0, h: 0 });
  // a free end being swung (#818): the standing end, the end under the finger and the angle between — the chip beside it
  /** the point in the hand and what holds it: `a` — the standing end, `b` — the point; `held` — a step of an angle, another gutter's end, nothing */
  const [swing, setSwing] = useState<{ a: P; b: P; deg: number; held: "deg" | "end" | null } | null>(null);
  /** 390: the attribute sheet is open (820/1280 show the panel whenever something is picked) */
  const [sheet, setSheet] = useState(false);
  /** the properties of NEW gutters / downspouts of this drawing (#1563 PR B): set by two taps on a tool; none — the company's defaults */
  const [newDef, setNewDef] = useState<NewDefaults>({});
  /** «Новые желоба» / «Новые водостоки» open (a sheet on the phone, the side column wider) */
  const [newSheet, setNewSheet] = useState<Exclude<Tool, "view"> | null>(null);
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
  // «Обвести по фото» (#3557): the plan under the drawing is shown or not — on this screen only, like the layers; how strong it is — the measurement's
  const [showPlan, setShowPlan] = useState(true);
  /** «Прозрачность фото» is open; the value under the finger (`null` — the kept one) */
  const [dimOpen, setDimOpen] = useState(false);
  const [dimSide, setDimSide] = useState<{ a: P; b: P } | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [dimLive, setDimLive] = useState<number | null>(null);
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
  const [hint, setHint] = useState<"ds" | "select" | "move" | "aim" | "hold" | "draw" | "view" | null>(null);
  const live = useLive();
  const viewNow = view ?? NO_VIEW;
  // pan with two fingers and pinch: they run together with the one-finger draw and tap below (a second finger
  // cancels the stroke — founder 09.11: the pinch never came once the first finger had moved)
  // the plan under the drawing: the measurement's underlay and its photo as this page can read it (a photo only the server has — no plan drawn)
  const planKept = m ? gutterData(store.db).measurements.find((x) => x.id === m.id)?.underlay : undefined;
  /** as its lengths are SAID and counted: a side of a Google Earth picture — at the height of its storey (#5707, planSide.atStorey). For words and sums only: what is edited and kept is `drawing` */
  const told = useMemo(() => atStorey(drawing, planKept), [drawing, planKept]), seenTold = useMemo(() => (seen === drawing ? told : atStorey(seen, planKept)), [seen, drawing, told, planKept]);
  const planU = useMemo(() => shownPlan(planKept), [planKept]); // a picture with no ruler yet lies there too (canvas/planSide.ts)
  // the limits of the scale (#1281; the photo is a part of it, #5515): the whole drawing in a quarter of the screen at the farthest, 1″ as big as a finger's target at the nearest
  const zoomLim = useMemo(() => zoomLimits([...drawing.runs.flatMap((r) => [r.a, r.b]), ...(planU ? planBounds(planU) : [])], size.w > 0 ? size : { w: 390, h: 844 }, space[8], sizes.hitMin), [drawing.runs, size, planU]);
  /** a finger (or the mouse) touched the screen: from now the view is the person's, it never fits itself again (rule 27) */
  const touched = useRef(false);
  /** …and whether it was before this touch */
  const mine = useRef(false); // …already before this very press (`pick`): the wheel and the keyboard say it too, no touch comes first
  const onTouchView = useCallback((v: PlanView) => {
    touched.current = mine.current = true;
    setView(v);
    settleAim.current(); // the fingers lifted: the sheet comes to what the aim was held by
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
      touched.current = mine.current = true; // the person's view now: it does not fit itself back unturned
      // the same whole-drawing view as the opening's, at that turn (#4243, #5149): a full round comes back to it
      setView(fit(d, s, end));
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
  const cur = useRef({ drawing, view, tool, story, selected, pickedEnd, pickedCorner, m, canSave, ch, layers, autoDs, size, newDef, wide });
  cur.current = { drawing, view, tool, story, selected, pickedEnd, pickedCorner, m, canSave, ch, layers, autoDs, size, newDef, wide };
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
        planAt.current = v.m.underlay;
        const d = drawnOf(v.m, v.elements);
        // «saved» is what the screen would write for this drawing: only a real change is sent — opening the canvas
        // never turns a ready measurement into a draft (review M8b №7, e2e 154)
        saver.seed(toElements(d, mid), v.m);
        // an old drawing may have a gutter lying on another (#1256): cleaned once, here, keeping the one with the smallest id; the write
        // below is a real change, so an estimate made of this drawing says «Чертёж изменён» (#1314 review); «Отменить» puts it back
        const clean = withoutDuplicates(d);
        // #4230 Б: an old drawing is numbered in the order this phone shows it — written with its first real edit only (canvas/draftStore.ts)
        setDrawingRaw(numberMissing(clean));
        setTool(openingTool(clean));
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
  /** the top of the row over the toolbar, px: what is under it is not seen */
  const [rowY, setRowY] = useState(0);
  /** the free space of the canvas: what lies over it (the header, the toolbar, the chips) and the room for the labels */
  const freeInsets = useCallback((): Insets => {
    const c = coverRef.current;
    // the old margin (room for the length labels beside a line) and one step more where something lies over the canvas, so a
    // label never touches the header, the toolbar or the chips (#1667 design review: it was 6–9 px off the toolbar)
    const g = space[8];
    const e = (x: number) => (x > 0 ? x + space[4] : 0);
    return { t: e(c.t) + g, r: e(c.r) + g, b: e(c.b) + g, l: e(c.l) + g };
  }, []);
  /** #5523: how big the row of the round buttons at the bottom right is; its place is counted from what puts it there — on the web `onLayout` tells of a new size only */
  const [floatSize, setFloatSize] = useState({ w: 0, h: 0 });
  /** #5149: the house in volume instead of the plan — a look only, kept nowhere; `moved3` — turned or zoomed there, `reset3` — the presses of «Исходный вид» */
  const [want3, setWant3] = useState(false);
  const [moved3, setMoved3] = useState(false);
  const [reset3, setReset3] = useState(0);
  // the last gutter taken back — no house: the next line starts on the plan
  const noLines = !drawing.runs.length;
  useEffect(() => { if (noLines) setWant3(false); }, [noLines]);
  /** #4248: the scene the fit counts the labels by (set below, with the canvas's own label options) */
  const fitSceneRef = useRef<((d: Drawing, v: PlanView, s: { w: number; h: number }, th?: number) => Scene) | null>(null);
  /** the plan's sheet on the canvas (set below): the view takes it in with the drawing — the canvas opens on the plan (#3557) */
  const planPtsRef = useRef<[number, number][]>([]);
  /** «Весь чертёж» (canvas/fitDrawing.ts): counted once for the same lines on the same screen — a colour or a pick counts nothing (#5149) */
  const fitKept = useMemo(() => keepFit((d: Drawing, w: number, h: number, turn: number, _covers: Insets, compass: ScreenBox | null, more: [number, number][], scene: NonNullable<typeof fitSceneRef.current>, words: boolean) => fitDrawing({
    drawing: d, size: { w, h }, turn, insets: freeInsets(), compass, more, words, scene, dsR: DS_MARK_R, font: LABEL_FONT,
    lenW: (r) => { const len = fmtLen(runLengthIn(r), ch.lenFormat), n = storyOf(r.attrs.story); return textWidth(n > 1 ? `${len} · ${t("mod.gutters.story", { n })}` : len, LABEL_FONT, space[1]); },
  }), (d, w, h, turn, covers, compass, more, scene, words) => [fitKey(d), w, h, turn, sidesKey(covers), sidesKey(compass), more, scene, words]), [freeInsets, ch.lenFormat, dsLenText, t]);
  const fit = useCallback((d: Drawing, s: { w: number; h: number }, th = 0) => fitKept(d, s.w, s.h, th, coverRef.current, null, planPtsRef.current, fitSceneRef.current!, layers.labels), [fitKept, layers.labels]);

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
  /** the company's rule of automatic downspouts, for this drawing now; none — the person puts them */
  const autoNow = () => (cur.current.canSave && cur.current.autoDs ? { ...cur.current.autoDs, attrs: dsFor(cur.current.ch, cur.current.newDef), ch: cur.current.ch, newId: () => Crypto.randomUUID() } : null);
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
  /** the last edit brought more downspouts: a toast of the edit itself, which takes the place of theirs, says them too (`alsoDs`) */
  const putSaid = useRef(false);
  const alsoDs = (text: string) => (putSaid.current ? `${text} · ${t("mod.gutters.draw.dsAutoCount", { n: cur.current.drawing.downspouts.length })}` : text);
  const commit = useCallback(
    (made0: Drawing, prev = cur.current.drawing, placed = false, finger?: P[], /** a line led by the aim: what the program did with its downspouts is said once, when it is over (`sayLed`) */ quiet = false) => {
      putSaid.current = false;
      const made = anchor(made0, prev, planAt.current, !!finger, finger); // #3557: a gutter over the picture is remembered where it stands on it
      // every chain a change touched has its downspout(s) by itself (spec 33-gutters-ds-auto, #1246): one step of «Назад» with the change
      const auto = commitAuto(made, prev, placed, autoNow());
      const next = placed ? auto : followHouse(prev, auto); // #5550: a new gutter of a house «Весь дом» is a part of the house
      if (next === prev) return;
      // the program took automatic downspouts off (the chain wants fewer now: shorter, joined, split) or put more on a line that was there: said,
      // with «Вернуть» — the edit stays, what the program did does not (#1246, #5149; canvas/dsUndo.ts)
      // (the line led by the aim has them from its first side, as one by the pencil — the sheet does not draw them yet: `seen`, #5523)
      const was = penRef.current?.from ? penRef.current : null, open = !!was && !!penNow(next, was);
      // the edit took the line's end away: over with it, what came with the line is said now
      const rest = was && !open ? penLine(prev, was).runs.filter((id) => next.runs.some((x) => x.id === id)).map((id) => ledStep(was.base, next, id)).find((x) => x) : undefined;
      const now = quiet ? null : rest || dsStep(prev, made, next);
      const own = !!now && open && onLine(now, lineOf(next, was!.from!.id)); // (another line's — said at once)
      const mute = own && aiming.current;
      const step = own && !mute ? ledStep(was!.base, next, was!.from!.id) ?? now : now; // with the pencil in hand: with what the aim has put before it
      putSaid.current = !mute && step?.kind === "put";
      if (step && !mute) announceDs.current(next.downspouts.length, step);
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
      if (was && !open) { penRef.current = null; setPenKept(null); } // an edit by hand took the line's end: it is over
      else if (was && own && !mute) { penRef.current = { ...was, base: shown }; setPenKept(penRef.current); } // said already, with the pencil in hand: not once more at the end
      book.put(shown, penRef.current);
      nameIt();
      flush();
    },
    [],
  );

  const tolIn = () => FINGER / (cur.current.view?.k ?? 1);
  /** the width of a magnet's window in plan inches (pixels, not degrees: the same on a 3 ft and a 30 ft gutter) */
  const overPhoto = useRef(false); // a photo lies under the hand: a house at an angle is followed by its edge (#3557)
  const snapIn = (): Tol => { const w = SNAP_PX / (cur.current.view?.k ?? 1); return overPhoto.current ? { in: w, deg: SNAP_PHOTO_DEG, ray: w / 2 } : w; };
  /** …of a line being drawn: as narrow across as a pulled end's, however long the line */
  const snapDeg = (a: P, b: P) => (overPhoto.current ? Math.min(SNAP_PHOTO_DEG, (Math.asin(Math.min(1, SNAP_PX / 2 / Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1]) * (cur.current.view?.k ?? 1)))) * 180) / Math.PI) : undefined);
  /** #3557: the picture waits for its ruler — its two points are put by the aim, whatever the tool (usePlanRuler.tsx) */
  const ruler = useRef<Pick<ReturnType<typeof usePlanRuler>, "waits" | "press" | "shown">>({ waits: false, press: () => {}, shown: null });
  const drawSaid = useRef(false); // …and «задержите палец — и ведите»
  const holdSaid = useRef(false); // «подержите его полсекунды» was said on this opening
  const handAt = useRef<[number, number] | null>(null); // where a finger (not a mouse: it covers nothing) is on the canvas
  const ofPhoto = (id: string) => !!cur.current.drawing.runs.find((x) => x.id === id)?.ph;
  const plan = (x: number, y: number): P => (cur.current.view ? toPlan(cur.current.view, [x, y]) : [0, 0]);

  // one finger: draw a run, or drag an end of the picked run
  const dragRef = useRef<Stroke | null>(null);
  /** the finger moves the drawing itself (#5521): where it was a frame ago, on the screen; `panned` — the lift after it, and after a thing was moved, is not a tap (on the web it comes as one) */
  const panAt = useRef<[number, number] | null>(null);
  const panned = useRef(false);
  /** the drawing when no finger is on the canvas (spec 79 С7): the checks are counted from it */
  const [settled, setSettled] = useState<Drawing>(EMPTY);
  const moving = !!dragRef.current && drawing !== settled;
  /** where each word stood the last time: it stays there while the place is clean (`SceneOpts.kept`, #5521) — till the canvas is turned or
   *  zoomed a third nearer or farther: then each finds its best place anew (a length off the house's side again) */
  const wordsKept = useRef<{ words: Scene["kept"]; k: number; turn: number } | null>(null);
  useEffect(() => {
    if (!dragRef.current && !ghost) setSettled(drawing);
  }, [drawing, ghost, moving]);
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
  const downAbs = useRef<[number, number]>([0, 0]); // …on the screen, and whether that touch has moved the sheet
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
  /** the downspout this hold picked up: its word went to another place as it was picked — the drag after the hold still is of it (#5546) */
  const heldDs = useRef<string | null>(null);
  /** the downspout or outlet the last tap picked, where and when: its word moves as it is picked, the second tap falls where the word was (#5546) */
  const tapped1 = useRef<{ h: Hit; at: [number, number]; ms: number; /** it was its sign (#5550) */ sign?: SignWhat } | null>(null);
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
  /** a point of the layer where the turned screen shows it: the signs' own frame (canvas/signs.ts) */
  const onScreen = (at: [number, number]): [number, number] => { const th = live.r.value, q = th ? toOuter(th, cur.current.size.w / 2, cur.current.size.h / 2, at[0], at[1]) : null; return q ? [q.x, q.y] : at; };
  /** what is under the finger — the same for a tap, a hold and a drag (canvas/touch.ts, #5149) */
  const under = (at: [number, number]) => underFinger(withoutDs(seenNow.current, !cur.current.layers.ds), sceneRef.current, at, onScreen(at), plan(at[0], at[1]), tolIn(), live.r.value);
  /** #5707: a finger (not a mouse) is down; it has stood for `gesture.drawHoldMs` — where, if it would draw from there: the ring round it says so */
  const byFinger = useRef(false);
  const readyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** it has STOOD, not only been down: a slow finger that is on its way moves the drawing */
  const stoodStill = useRef(false);
  const [ready, setReady] = useState<[number, number] | null>(null);
  const notReady = () => {
    if (readyTimer.current) clearTimeout(readyTimer.current);
    readyTimer.current = null;
    setReady(null);
  };
  useEffect(() => () => { if (readyTimer.current) clearTimeout(readyTimer.current); }, []);
  /** what the finger that touched down does when it goes — the same for the ring, the lift and the drag itself */
  const grabNow = (h: Hit | null, held: boolean, stood: boolean) => {
    const { drawing: d, tool: tl, selected: sel, canSave: may } = cur.current;
    const end = h?.kind === "end" ? h : null;
    const corner = end ? findCorners(d).find((c) => c.runs.some((x) => x.id === end.id && x.end === end.end)) : undefined;
    const pe = endPickedOf(d, sel, cur.current.pickedEnd), onEnd = !!pe;
    const itself = !!h && (!end ? h.id === sel && !onEnd : corner ? corner.id === cur.current.pickedCorner : onEnd && pe.id === end.id && pe.end === end.end);
    const ofPicked = !!end && (end.id === sel || !!corner?.runs.some((x) => x.id === sel));
    const grab = grabRule({ tool: tl, hit: h?.kind ?? null, held, picked: itself, ofPicked, movable: !end || !!corner || canPull(d, end.id, end.end), canSave: may, finger: byFinger.current, ready: stood });
    return { end, corner, itself, grab };
  };
  const readyAtHold = () => {
    readyTimer.current = null;
    stoodStill.current = true;
    if (dragRef.current || panAt.current || aiming.current || ruler.current.waits) return;
    const j = jointNow.current, p = plan(downAt.current[0], downAt.current[1]);
    if (j && Math.hypot(p[0] - j[0], p[1] - j[1]) <= tolIn()) return; // (the joint «Добавить угол» put goes at once)
    if (grabNow(under(downAt.current), false, true).grab !== "draw") return;
    haptics.selection();
    setHint((x) => (x === "draw" ? null : x)); // done as it was told
    setReady(onScreen(downAt.current));
  };
  /** the hold ran out with the finger still: if it is on something that can be taken, `light` and the lifted look — before any move */
  const liftAtHold = () => {
    holdTimer.current = null;
    const h = under(downAt.current);
    const target = dragRef.current || !cur.current.canSave || cur.current.tool === "view" || aiming.current ? null : liftTarget(cur.current.drawing, plan(downAt.current[0], downAt.current[1]), tolIn(), h);
    // an end nobody picked under the pencil: the finger draws on from it, it does not pick it up (#5707)
    if (target && target.kind !== "ds" && target.kind !== "run" && grabNow(h, true, true).grab !== "take") return;
    const r = holdFire(hold.current, !!target);
    hold.current = r.hold;
    if (!r.light || !target) return;
    haptics.light();
    heldDs.current = target.kind === "ds" ? target.id : null;
    if (!holdsCorner(cur.current.drawing, target, cur.current.pickedCorner)) setSelected(target.id); // (the picked corner stays the picked one)
    setPickedEnd(endOfLift(target));
    setLifted(target);
  };
  // made once (#1403): a new config on every render registered the gesture again, in the middle of a pinch too
  const pan = usePanGesture(useJsGestureConfig<NonNullable<Parameters<typeof usePanGesture>[0]>>({
    runOnJS: true,
    maxPointers: 1,
    minDistance: DRAW_SLOP_PX,
    simultaneousWith: [canvas.pinch, canvas.pan, canvas.rot],
    onBegin: (e) => {
      if (openTimer.current) { clearTimeout(openTimer.current); openTimer.current = null; } // a new touch — a pinch, a line from this end, a label — comes instead of the window a tap was about to open
      setTouching(true);
      fingerDown.current = true;
      jointHeld.current = false;
      stopGlide.current();
      downAt.current = pt(e);
      downAbs.current = [e.absoluteX, e.absoluteY];
      handAt.current = e.pointerType === PointerType.MOUSE ? null : pt(e);
      downTime.current = Date.now();
      threeShown.current = false;
      alongShown.current = false;
      panned.current = false;
      // held on an end, a corner or a downspout for longPressMs without moving: picked up AT ONCE, before the finger goes (#1272, founder
      // 12.11: «не чувствую момента, когда можно тянуть»); the drag after it has no second «взял»
      hold.current = holdBegin().hold;
      pulledEnd.current = false;
      heldDs.current = null;
      setLifted(null);
      clearHold();
      if (!ruler.current.waits) holdTimer.current = setTimeout(liftAtHold, motion.longPressMs);
      byFinger.current = e.pointerType !== PointerType.MOUSE;
      notReady();
      stoodStill.current = false;
      if (byFinger.current && cur.current.tool === "line" && !aiming.current && !ruler.current.waits) readyTimer.current = setTimeout(readyAtHold, gesture.drawHoldMs);
    },
    // on its way before it has stood: this touch draws nothing (the gesture itself is told only after `DRAW_SLOP_PX`)
    onTouchesMove: (e) => {
      const q = readyTimer.current ? e.changedTouches[0] : undefined;
      if (q && Math.hypot(q.absoluteX - downAbs.current[0], q.absoluteY - downAbs.current[1]) > NUDGE_PX) notReady();
    },
    onFinalize: (e) => {
      setTouching(false);
      fingerDown.current = false;
      if (e.numberOfPointers > 1 && hold.current === "lifted" && !dragRef.current) haptics.warning(); // picked up and not moved yet: the second finger puts it back
      notReady();
      clearHold(); // let go without moving, or a second finger: nothing changes, no «medium» (the drawing is untouched)
      hold.current = holdCancel(hold.current).hold;
      setLifted(null);
    },
    onActivate: (e) => {
      if (aiming.current || jointNow.current) hushNow.current();
      notReady();
      clearHold(); // moved: before the hold it is drawing as ever; after it the pick-up was made already
      lineSnap.current = null;
      if (ruler.current.waits && !aiming.current) return;
      const { drawing: d, tool: tl } = cur.current;
      // nothing here is the finger's to move: the drawing goes under it (#5521)
      const goUnder = () => {
        // with the aim on the sheet is under the finger from where it touched: what a pull needs to be told from a tap is not lost (CRM review of #5619)
        panAt.current = aiming.current ? downAbs.current : [e.absoluteX, e.absoluteY];
        panned.current = true;
        touched.current = mine.current = true;
      };
      if (tl === "view" || aiming.current) return goUnder(); // (the aim: the sheet goes under it, #5523) // «Смотреть» (#5546, founder 30.12: «отключить все функции… просто свободно его двигать»): over a part and after a hold too
      const p0 = plan(downAt.current[0], downAt.current[1]);
      // the joint «Добавить угол» put: taken whole by the finger on it
      const j = jointNow.current;
      if (j && Math.hypot(p0[0] - j[0], p0[1] - j[1]) <= tolIn()) {
        dragRef.current = { kind: "joint", at: j, before: d, from: p0, held: [], tol: snapIn() };
        jointHeld.current = true;
        takeTick({ kind: "joint", id: jointEnds(d, j)[0]!.id, at: j });
        return;
      }
      const h = heldDs.current !== null ? { kind: "ds" as const, id: heldDs.current } : under(downAt.current);
      const held = Date.now() - downTime.current >= motion.longPressMs;
      // One rule for every part and tool (`grabRule`, #5521, #5546): what is picked itself, or was held first, is taken; «Gutter» goes on from an end nobody
      // picked (a corner, or the same gutter grown straight on); from the picked gutter's ring along it — a pull, across — a new line (#504)
      const sel = cur.current.selected, { end, corner, itself, grab } = grabNow(h, held, stoodStill.current);
      if (end && corner && grab === "take") {
        const hold1 = () => { if (!itself) setSelected(end.id); }; // (the corner picked itself stays the picked one)
        // a joint of three ends moves WHOLE (#4096, founder #4092; spec 33 П35 — it was «стык из трёх концов не двигается»)
        if (!cornerMovable(d, corner.id)) {
          const here = d.runs.find((r) => r.id === end.id);
          if (jointEnds(d, corner.at, here).length >= 3) {
            dragRef.current = { kind: "joint", at: corner.at, before: d, from: p0, held: [], tol: snapIn() };
            hold1();
            takeTick({ kind: "joint", id: end.id, at: corner.at }); // picked up (already, if the hold ran out first: #1272)
            return;
          }
          haptics.warning();
          toast.show(t("mod.gutters.draw.hint.threeEnds"), undefined, { tone: "bad" });
          return;
        }
        dragRef.current = { kind: "corner", cornerId: corner.id, before: d, from: p0, held: [true, true], tol: snapIn(), onEnd: null };
        hold1();
        takeTick({ kind: "corner", id: end.id, cornerId: corner.id });
        return;
      }
      if (end && grab === "take") {
        dragRef.current = { kind: "pull", id: end.id, end: end.end, before: d, from: p0, held: HELD_ORIGINAL, tol: snapIn(), onEnd: null };
        setSelected(end.id);
        setPickedEnd({ id: end.id, end: end.end });
        pulledEnd.current = true;
        takeTick({ kind: "end", id: end.id, end: end.end });
        return;
      }
      // the gutter itself (#4099, founder 10.12: «его можно приподнять и перетащить»; #5546): the whole of it moves; a joined end takes its neighbours along
      // (a corner, a joint of three), their far ends stay (spec 33 П35)
      if (h?.kind === "run" && grab === "take") {
        dragRef.current = { kind: "run", id: h.id, before: d, from: p0, held: false, tol: snapIn() };
        setSelected(h.id);
        takeTick({ kind: "run", id: h.id });
        return;
      }
      // a downspout under the finger slides along its run (founder 08.11)
      if (h?.kind === "ds" && grab === "take") {
        dragRef.current = { kind: "ds", id: h.id, before: d, off: dsGrab(d, h.id, p0) };
        takeTick({ kind: "ds", id: h.id });
        setSelected(h.id);
        return;
      }
      // «Желоб» from an end continues the gutter (a corner, or the same gutter grown straight on); so does a long press
      // on an end with «Водосток». «Выбрать» (a quick drag that moved an end) is gone (#687): the length is changed by
      // its label or «Свойства»; handles on the ends of the picked gutter come with #682
      if (grab === "draw") {
        setHint((x) => (x === "draw" ? null : x)); // done as it was told
        const a = strokeStart(d, h, p0, tolIn());
        // on the picked gutter's ring (a free end): along the gutter it is a pull, across it a new gutter (decided on the first move)
        const cap = end && end.id === sel && cur.current.canSave && canPull(d, end.id, end.end);
        dragRef.current = { kind: "line", a, from: p0, ...(cap ? { pullable: { id: end.id, end: end.end, before: d } } : {}) };
        setGhost({ a, b: a });
        return;
      }
      goUnder();
      // the pencil is on and the finger went at once: how to draw — once an opening
      if (tl === "line" && byFinger.current && (!h || end)) {
        if (!drawSaid.current) { drawSaid.current = true; hushNow.current(); setHint("draw"); }
        return;
      }
      // the part stayed where it is: how to take it (a gutter, and all over a photo — once an opening: a drawing is often moved by what lies under the finger)
      if (h && cur.current.canSave && !((overPhoto.current || h.kind !== "ds") && holdSaid.current)) { holdSaid.current = true; setHint("hold"); }
    },
    onUpdate: (e) => {
      if (dragRef.current && dragRef.current.kind !== "line") panned.current = true; // …nor picks what the finger ended over instead of what it moved
      if (panAt.current) {
        const [x, y] = panAt.current;
        panAt.current = [e.absoluteX, e.absoluteY];
        return canvas.mouse.drag(e.absoluteX - x, e.absoluteY - y);
      }
      if (handAt.current) handAt.current = pt(e);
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
        toast.show(t("mod.gutters.draw.overlapMove"), undefined, { tone: "bad" });
      };
      if (g.kind === "line" && g.pullable) {
        const run = g.pullable.before.runs.find((x) => x.id === g.pullable!.id);
        const far = Math.hypot(p[0] - (g.from ?? g.a)[0], p[1] - (g.from ?? g.a)[1]) > tolIn();
        const from = g.from ?? g.a; // (the finger may hold the handle, off the end: the end goes by its MOVE)
        if (run && far && alongAxis(run, from, p, tolIn())) {
          // along its own line: the end is taken and follows the finger (it may then leave the line: it swings, #818)
          dragRef.current = { kind: "pull", ...g.pullable, fromLine: true, from, held: HELD_ORIGINAL, tol: snapIn(), onEnd: null };
          takeTick({ kind: "end", id: g.pullable.id, end: g.pullable.end }); // picked up (the «Желоб» stroke turned into a pull)
          setGhost(null);
          setSelected(g.pullable.id);
          const sw = swingEnd(g.pullable.before, g.pullable.id, g.pullable.end, grabbedEnd(g.pullable.before, g.pullable.id, g.pullable.end, from, p), HELD_ORIGINAL, snapIn(), null, why);
          if (sw) setDrawing(sw.drawing);
          sayAlong();
          return;
        }
        if (far) dragRef.current = { kind: "line", a: g.a, from: g.from }; // across: a new gutter, as before
      }
      if (g.kind === "line") {
        // a tick on every snap on entering it: another gutter's end, a step of 45° (DS §15.6); #1258: the ghost by the same decision
        const end = strokeEnd(g.a, p, 1 / (cur.current.view?.k ?? 1), g.from);
        const key = drawSnap(d, g.a, end, tolIn(), undefined, lineSnap.current, snapDeg(g.a, end));
        const b = endByKey(g.a, end, key);
        setGhost({ a: g.a, b });
        setSwing(key ? { a: g.a, b, deg: lineDeg(d, g.a, b), held: key.startsWith("e:") ? "end" : "deg" } : null);
        if (drawTick(key, lineSnap.current)) haptics.selection();
        lineSnap.current = key;
      }
      else if (g.kind === "ds") setDrawing(dragDs(g, p));
      else if (g.kind === "corner") {
        const mv = moveCorner(g.before, g.cornerId, grabbedCorner(g.before, g.cornerId, g.from, p), g.held, g.tol, g.onEnd ?? null, why);
        // none: the joint would land on another gutter's end, or a side would be too short — the last frame stays
        if (mv) {
          setDrawing(mv.drawing);
          const f = findCorners(mv.drawing).find((c) => c.id === g.cornerId);
          const fixed = f ? f.runs.map((x) => mv.drawing.runs.find((r) => r.id === x.id)!).map((r, i) => (f.runs[i]!.end === 0 ? r.b : r.a)) : null;
          if (f && fixed) setSwing({ a: fixed[0]!, b: f.at, deg: mv.deg, held: mv.end ? "end" : mv.held.some(Boolean) ? "deg" : null });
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
          // (held in its own direction too: over a photo the point stands off the finger's way, and why is said, #5546)
          if (mv) setSwing({ a: g.end === 0 ? mv.b : mv.a, b: g.end === 0 ? mv.a : mv.b, deg: sw.deg, held: sw.end ? "end" : sw.snapped ? "deg" : null });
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
            toast.show(t("mod.gutters.draw.hint.threeJoin"), undefined, { tone: "bad" });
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
      if (panAt.current) {
        panAt.current = null;
        return canvas.mouse.dragEnd();
      }
      if (!g) return;
      // the final point is the lift itself; a cancelled stroke (a second finger came) keeps nothing
      const d = cur.current.drawing;
      const id = Crypto.randomUUID();
      // #1258: a line ends by the decision its last tick was made by (the key with its hysteresis), not by a second rule of its own
      const lift = g.kind === "line" ? strokeEnd(g.a, plan(...pt(e)), 1 / (cur.current.view?.k ?? 1), g.from) : plan(...pt(e)); // where the ghost ended
      const endKey = g.kind === "line" ? drawSnap(d, g.a, lift, tolIn(), undefined, lineSnap.current, snapDeg(g.a, lift)) : undefined;
      const next = finishStroke(g, d, lift, tolIn(), e.canceled, { id, attrs: runFor(cur.current.ch, cur.current.story, cur.current.newDef) }, endKey);
      if (g.kind === "end" || g.kind === "ds" || g.kind === "pull" || g.kind === "corner" || g.kind === "joint" || g.kind === "run") {
        if (e.canceled) {
          // a second finger came: the thing goes back to where it was, and the hand feels it (#5521)
          setDrawing(g.before);
          haptics.warning();
        } else {
          dsSaid.current = false;
          commit(next, g.before, false, [plan(...pt(e))]);
          if (next !== g.before) haptics.medium(); // set down (DS §15.6) — only when something moved
          if (g.kind === "joint" && jointHeld.current) {
            // pulled aside it is a corner now: that corner is the picked one
            const two = jointEnds(g.before, g.at), f = findCorners(next).find((k) => k.runs.every((x) => two.some((y) => y.id === x.id)));
            // slid along the wall it is in one line still: picked where it is now, the next pull takes it
            const r0 = next.runs.find((x) => x.id === two[0]?.id);
            setPickedJoint(f || !r0 ? null : two[0]!.end ? r0.b : r0.a);
            if (f) setPickedCorner(f.id);
          }
          // «Желоб»: drawn on / pulled out straight from the end → its length window, as growing a gutter always did (founder 09.11)
          if (g.kind === "pull" && g.fromLine && !ofPhoto(g.id) && next !== g.before && sameDirection(g.before, next, g.id)) {
            setQuickRun(g.id);
            quickGrew.current = true;
          } else if (next !== g.before) sayMoved.current(g, g.before);
        }
        liftTap.current = true;
        return;
      }
      // a line drawn over a gutter from one end to the other makes no second gutter on it (#1256): say so
      if (next === d && g.kind === "line") {
        const b = endByKey(g.a, lift, endKey ?? null);
        const why = e.canceled ? null : lineRefused(d, g.a, b, Number(cur.current.story) || 1, tolIn());
        if (why) {
          haptics.warning();
          toast.show(t(why === "dup" ? "mod.gutters.draw.dupRun" : "mod.gutters.draw.overlapRun"), undefined, { tone: "bad" });
        }
      }
      if (next !== d) {
        commit(next, d, false, g.kind === "line" ? [g.a, lift] : []);
        // a new gutter, or one that grew straight on from its free end (founder 09.11): its length sheet
        const grown = next.runs.length === d.runs.length ? next.runs.find((r, i) => r !== d.runs[i])?.id : undefined;
        const got = next.runs.some((r) => r.id === id) ? id : grown;
        setSelected(got ?? id);
        // over a photo a side has its length at once (#3557): one after another, no window between
        if (got && !ofPhoto(got)) setQuickRun(got);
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
      if (ruler.current.waits && !aiming.current) return;
      if (panned.current) { panned.current = false; return; } // the lift of the finger that moved the drawing
      if (liftTap.current && jointHeld.current) return; // …or pulled the joint: it, or the corner it is now, is the picked one
      dropSheetTimer(); // a tap after a downspout was put: its sheet does not open over what the tap does
      if (Date.now() - canvas.multiAt.current < MULTI_TAP_MS) { lastTap.current = null; return; } // the fingers of a pinch / two-finger pan lifting are not a tap (a pinch that ended over a length label opened its sheet)
      if (!holdIsTap(hold.current)) return; // a touch that picked something up (a hold) is not a tap: the release does not flip a cap or open a menu (#1272)
      const { drawing: d, tool: tl } = cur.current;
      const p = plan(...pt(e));
      // a tap on a label opens what it says (founder 09.11): a length → its length, a corner → the corner, the
      // fittings word over a downspout → its menu
      const [ex, ey] = pt(e);
      // (a label is level on the SCREEN: the finger is measured from its centre turned with the layer, #4246)
      const th = live.r.value;
      const labelAt = () => sceneRef.current?.labels.find((l) => { const q = th ? toOuter(th, l.x, l.y, ex, ey) : { x: ex, y: ey }; return Math.abs(q.x - l.x) <= l.w / 2 && Math.abs(q.y - l.y) <= l.h / 2; });
      if (tl === "view" && !aiming.current) {
        // «Смотреть» (#5546): a tap picks, opens and changes nothing — on a part it says how to change it; two on the empty place — the whole drawing
        tapped1.current = null;
        const on = !!under([ex, ey]) || !!labelAt();
        const v = tapRule({ tool: tl, onDs: false, lift: false, key: "", id: null, last: on ? null : lastTap.current, now: Date.now(), windowMs: motion.doubleTapMs });
        lastTap.current = on ? null : v.last;
        setHint(on ? "view" : null);
        if (v.act.do === "fit" && cur.current.size.w) { haptics.light(); setView(fit(d, cur.current.size, normAngle(live.r.value) || 0)); }
        return;
      }
      if (aiming.current) {
        // the corner brought right under the aim: a short slow way of the finger moves the sheet by as much; only a touch that stood is «bring this place here»
        const d = [e.absoluteX - downAbs.current[0], e.absoluteY - downAbs.current[1]] as const, way = Math.hypot(d[0], d[1]);
        if (way >= NUDGE_PX || (way >= NUDGE_PX / 3 && Date.now() - downTime.current >= motion.doubleTapMs && (ruler.current.waits || (!under([ex, ey]) && !labelAt()))) /* (a slow finger on a part picks it) */) {
          lastTap.current = null;
          touched.current = mine.current = true;
          canvas.mouse.drag(d[0], d[1]);
          canvas.mouse.dragEnd();
          return;
        }
      }
      if (aiming.current && aimTap.current(under([ex, ey]), !!labelAt(), p)) return;
      // the second tap close after the first one is on the same part, whatever has come under the finger meanwhile (its handles, its words: #5546)
      const t1 = tapped1.current, again = t1 && lastTap.current && !liftTap.current && Date.now() - t1.ms <= motion.doubleTapMs && Math.hypot(ex - t1.at[0], ey - t1.at[1]) <= sizes.hitMin / 2 ? t1 : null;
      tapped1.current = null;
      const lab = cur.current.canSave && !again ? labelAt() : undefined;
      // (the lift of a drag is a tap on the spot on the web: it opens no label it ended over — a downspout dragged under its own word, spec 170)
      if (lab?.id.startsWith("len:") && liftTap.current) return;
      if (lab?.id === "ruler") return liftTap.current ? undefined : ruler.current.press();
      if (lab?.id.startsWith("len:")) {
        setSelected(lab.id.slice(4));
        setPickedEnd(null); // the length is the gutter's: its end picked before is not the picked one any more
        // 820/1280: the column on the right already holds this gutter's length (its tape) — no window over it, one place to edit
        // (design-review #3066 №13); 390: the length window
        if (!cur.current.wide) setLenEdit(lab.id.slice(4));
        return;
      }
      // (the lift of a drag of an end or a corner is a tap on the spot on the web: not a tap on its label, #818 review)
      if (lab?.id.startsWith("corner:") && liftTap.current) return;
      // «135°» is its corner, «D1» its downspout: one tap picks the part, two open its window, as on the part itself (#5521, founder 30.12)
      const labCorner = lab?.id.startsWith("corner:") ? findCorners(d).find((f) => f.id === lab.id.slice(7))?.runs[0] : undefined;
      // what is under the finger; a tap on a downspout that is there never puts a second one on top — with any tool it is the common rule
      // (#1563, founder 14.11: «если выбран даунспот — меню сразу, если жёлоб — надо два раза»): one tap picks, two open its properties
      // (#5149: a mark with its length inside is wider than a finger's reach of its point — any part of it is the downspout)
      const h0: Hit | null = again?.h ?? (labCorner ? { kind: "end", id: labCorner.id, end: labCorner.end } : under([ex, ey]));
      // «×» or the mesh beside a gutter (#5550): the sign itself — where no end, corner or downspout is; «Downspout» puts one on the gutter all the same
      const onSign = again ? (again.sign && { what: again.sign, id: again.h.id }) : tl === "line" && !liftTap.current && (!h0 || h0.kind === "run") ? signAt(sceneRef.current?.signs, onScreen([ex, ey]), sizes.hitMin / 2) : undefined;
      const h: Hit | null = onSign ? { kind: "run", id: onSign.id } : h0;
      const rl = !h && !liftTap.current && overPhoto.current ? ruler.current.shown : null;
      if (rl && nearLine(p, rl.a, rl.b) <= tolIn()) return ruler.current.press();
      const found = h?.kind === "end" ? findCorners(d) : [];
      const corner = h?.kind === "end" ? found.find((f) => f.runs.some((x) => x.id === h.id && x.end === h.end)) : undefined;
      const key = !h ? "" : corner ? `corner:${corner.id}` : h.kind === "end" ? `end:${h.id}:${h.end}` : onSign ? `sign:${onSign.what}:${h.id}` : h.id;
      // the decision is `tapRule` (canvas/doubleTap.ts, unit-tested): one tap picks, two open — the same for every tool
      const tapped = tapRule({ tool: tl, onDs: h?.kind === "ds", onEnd: h?.kind === "end", lift: liftTap.current, key, id: h ? h.id : null, last: lastTap.current, now: Date.now(), windowMs: motion.doubleTapMs });
      lastTap.current = tapped.last;
      if (tapped.last && h) tapped1.current = { h, at: [ex, ey], ms: Date.now(), ...(onSign ? { sign: onSign.what } : {}) };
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
      if (h && !liftTap.current && downTime.current > drawnAt.current.at && Date.now() - drawnAt.current.at > motion.doubleTapMs) setHint(null); // (the lift of the line just drawn is a tap on its end on the web: it took away the hint that line brought)
      // a tap picks AT ONCE and never waits for a second one (spec 33 §3, #1273); what used to happen on the spot — the corner's sheet on an end,
      // the flip of a cap — is the second tap's (a double tap on the same object inside `doubleTapMs`) or a row of its sheet
      // a free end: not a corner, not butted to another gutter — and one with «без заглушки» stays one (its sheet brings the cap back)
      const freeEnd = h?.kind === "end" && !corner && (!!d.runs.find((r) => r.id === h.id)?.noCap?.[h.end] || runEnds(d, found)[h.id]?.[h.end]?.kind !== "join");
      if (tapped.act.do === "pick") {
        setPickedJoint(null);
        // a tap on a corner picks the corner (#3066): a ring round its mark, the gutters stay as they are
        if (corner) {
          if (cur.current.pickedCorner !== corner.id) haptics.selection();
          setSelected(null);
          setPickedEnd(null);
          setPickedCorner(corner.id);
          setFlash((n) => n + 1);
          return;
        }
        setPickedCorner(null);
        if (onSign) {
          haptics.selection();
          setSelected(null);
          setPickedEnd(null);
          setSignTap(onSign);
          setFlash((n) => n + 1);
          if (openTimer.current) { clearTimeout(openTimer.current); openTimer.current = null; }
          return;
        }
        setSignTap(null);
        if ((h ? h.id : null) !== cur.current.selected) haptics.selection();
        setSelected(h ? h.id : null);
        // a tap on a free end picks the end itself (#5521): 🗑 takes its cap off, not the gutter (#1855)
        // (not the lift of a drag: a gutter just drawn or an end just pulled is the gutter picked, its end under the finger is not a tap on the cap)
        // (a slow phone tells of the lift late: the touch that drew the line began before it was drawn)
        const ownTap = h?.kind === "end" && freeEnd && !liftTap.current && downTime.current > drawnAt.current.at && Date.now() - drawnAt.current.at > motion.doubleTapMs;
        // (the lift of the end just pulled: it is the picked one already)
        setPickedEnd((x) => (ownTap ? { id: h.id, end: h.end } : liftTap.current && h?.kind === "end" && x?.id === h.id && x.end === h.end ? x : null));
        setFlash((n) => (h && !liftTap.current ? n + 1 : 0));
        if (openTimer.current) { clearTimeout(openTimer.current); openTimer.current = null; }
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

  const planFile = (store.db.files ?? []).find((f) => f.id === planU?.photoId);
  const planPhoto = usePlanPhoto(planFile);
  const planUri = planPhoto.uri;
  const planDim = dimLive ?? (!planU ? 0 : planWaits(planKept) ? 1 : underlayOpacityOf(planU, themeName === "dark")); // nothing is drawn yet: the photo as it is — the scale bar is read off it
  const keepDim = (opacity: number) => {
    setDimLive(null);
    if (m && planKept && setUnderlay(store, m.id, { ...planKept, opacity }, "now") === UNDERLAY_TOO_BIG) toast.show(t("mod.gutters.plan.tooBig"), undefined, { tone: "bad" });
  };
  const loupeOf = {
    view, size: { ...size, top: ins.top }, turn: turnRad, uri: planUri, underlay: planU, opacity: planDim,
    lines: [...drawing.runs.map((r) => ({ a: r.a, b: r.b, color: c.drawing.story[storyOf(r.attrs.story) - 1]!, w: drawSign.run[1] })), ...(ghost ? [{ ...ghost, color: c.drawing.story[story - 1]!, w: dt.penW }] : [])],
  };
  /** the photo got another scale: the line led, and the one of every step of «Назад», goes on in the drawing as it is now (#5523) */
  const carryPens = (pairs: [Drawing, Drawing][], led: Pen | null, f: (d: Drawing) => Drawing = (d) => d) => {
    const done = new Map<Drawing, Drawing>(), to = (b: Drawing) => { const n = done.get(b) ?? f(b); done.set(b, n); return n; }; // (many steps began from one drawing)
    const kept = pairs.map(([x, y], i) => [y, i ? (book.has(x) ? carryPen(book.at(x), x, y, to) : undefined) : carryPen(led, x, y, to)] as const);
    for (const [y, x] of kept) if (x !== undefined) book.put(y, x);
    penRef.current = kept[0]![1] ?? null;
    setPenKept(penRef.current);
  };
  const planRuler = usePlanRuler({
    measurementId: m?.id, plan: planKept, seen: planPhoto.seen, canSave, fmt: ch.lenFormat, loupe: loupeOf,
    canvas: {
      now: () => ({ drawing: cur.current.drawing, hist: histRef.current }),
      put: (d, h, f) => {
        if (winRef.current) saveWin();
        const was = histRef.current, from = cur.current.drawing, led = penRef.current;
        setHist(h);
        const now = setDrawing(d);
        cur.current = { ...cur.current, drawing: now };
        carryPens([[from, now], ...was.past.map((x, i): [Drawing, Drawing] => [x, h.past[i] ?? x]), ...was.future.map((x, i): [Drawing, Drawing] => [x, h.future[i] ?? x])], led, f);
        nameIt();
        flush();
      },
      lost: () => { const h = histRef.current; if (!penRef.current?.from) carryPens([cur.current.drawing, ...h.past, ...h.future].map((x): [Drawing, Drawing] => [x, x]), penRef.current); },
      at: planAt,
      withDs: autoDs && canSave ? (d, prev) => followHouse(cur.current.drawing, commitAuto(d, prev, false, { ...autoDs, attrs: dsFor(ch, cur.current.newDef), ch, newId: () => Crypto.randomUUID() })) : null,
      storedDs: () => (m ? drawingKept(gutterData(storeRef.current.db), m.id).downspouts : []),
      view, setView, size, turn: turnRad, touched, clear, half: flat, busy: () => fingerDown.current,
    },
  });
  /** the picture is seen: always while its ruler is to be drawn */
  // a photo that waits for its ruler has no feet yet: nothing to look at in volume, and the ruler is put on the plan — it stays there after
  useEffect(() => { if (planRuler.waits) setWant3(false); }, [planRuler.waits]);
  const planOn = showPlan || planRuler.waits;
  const planShown = planOn && !!planU?.scale; // the photo lies under the drawing: no words over it but the step's own line (founder 25.12) and, once an opening, how a part is opened and moved (#5546)
  const rulerAll = planOn ? planRuler.shown : null;
  // gone under the row and the toolbar, only an edge of it was seen between them (#5523): it is not drawn till it is back in the free part
  const rulerOut = !!rulerAll && !planRuler.open && !!view && !!clear && size.w > 0 && (() => {
    const q = [rulerAll.a, rulerAll.b].map((p) => { const s = toScreen(view, p); return toOuter(turnRad, size.w / 2, size.h / 2, s[0], s[1]); }), x = q.map((e) => e.x), y = q.map((e) => e.y);
    // (the row is there with the aim, or over a pick; the pencil alone has none)
    const low = rowY + (tool !== "view" && (way === "aim" || selected || pickedCorner) ? 0 : sizes.hitMin + space[2]);
    return (rowY > 0 && Math.min(...y) > low - space[4]) || Math.max(...x) < clear.l || Math.min(...x) > size.w - clear.r;
  })();
  const rulerNow = rulerOut ? null : rulerAll;
  ruler.current = { ...planRuler, shown: rulerNow }; // what is not drawn is not pressed
  const rulerSaid = useMemo(() => (rulerNow && rulerNow.lengthIn !== null && !planRuler.asking ? { a: rulerNow.a, b: rulerNow.b, text: t("mod.gutters.plan.ruler.tag", { len: rulerLen(t, rulerNow.lengthIn, rulerUnit(planKept) ?? ch.lenFormat) }), edit: canSave } : undefined), [planKept, planOn, rulerOut, t, ch.lenFormat, planRuler.asking]); // eslint-disable-line react-hooks/exhaustive-deps -- the ruler is the plan's
  const lenWord = (r: DrawnRun) => fmtLen(runLengthIn(r), ch.lenFormat);

  /** the signs in words, read near enough (#5521); the names of the parts are English in every language (rule 7) */
  const signText = useMemo(() => ({ guard: t("mod.gutters.sign.guard"), guardPart: (part: string, len: string) => t("mod.gutters.sign.guardPart", { part, len }), splash: t("mod.gutters.sign.splash"), old: t("mod.gutters.sign.old"), remove: t("mod.gutters.sign.remove"), drain: t("mod.gutters.sign.drain"), ext: (len: string) => t("mod.gutters.sign.ext", { len }), group: (n: number) => t("mod.gutters.sign.group", { n }) }), [t]);
  const was = wordsKept.current, keptHere = was && view && was.turn === turnRad && view.k < was.k * 1.33 && view.k > was.k * 0.75 ? was : undefined;
  /** a free end picked by itself, with a cap or bare (#5521) */
  const endPicked = useMemo(() => endPickedOf(drawing, selected, pickedEnd), [pickedEnd, selected, drawing]);
  const scene = useMemo(
    () =>
      view && size.w > 0
        ? buildScene(seenTold, {
            fmt: ch.lenFormat,
            ruler: rulerSaid,
            elbowRules,
            view,
            viewport: size,
            turn: turnRad, // #4246: the labels are laid out where the turned screen shows them
            fontSize: LABEL_FONT,
            padX: space[1],
            selected: endPicked ? null : selected,
            pickedEnd: endPicked,
            pickedCorner,
            pickedSign,
            led: ledRuns,
            lift: lifted,
            // О3: the colour is never the only sign — every run's label says its storey
            lenWithStory: true,
            dsPad: DS_MARK_R,
            dsText: (n) => t("mod.gutters.ds", { n }),
            ...(keptHere ? { kept: keptHere.words } : {}),
            signText,
            clear,
            dsLenText,
            fittingText: (f) => (f.what === "bend" ? t("mod.gutters.view.dsBends", { n: f.qty }) : t(`mod.gutters.draw.fit.${f.what}`, { n: f.qty, of: f.of })), // bends — the same words as the review and the paper
            outletText: (n) => t("mod.gutters.outlet.no", { n }),
            storyText: (n) => t("mod.gutters.story", { n }),
            // #4159 (founder 10.12: «должно быть понятно, к какому гаттерсу этот даунспот относится»): every gutter says its number
            runText: (n, len) => t("mod.gutters.runLen", { n, len }),
            // only the angle between the walls, «135°» (founder 12.11, #1275): no «наруж./внутр./эркер» on the canvas; the kind and the guard are in the corner's sheet
            cornerText: (_kind, _splash, angleDeg) => `${angleDeg}°`,
            flashFace: faceFlash,
            dimDs: dim ? fresh : null,
            layers,
          })
        : null,
    [seenTold, view, size, turnRad, selected, endPicked, pickedCorner, pickedSign, ledRuns, t, dim, fresh, ch.lenFormat, layers, lifted, faceFlash, elbowRules, dsLenText, clear, signText, rulerSaid],
  );
  sceneRef.current = scene;
  if (scene && view) wordsKept.current = { words: scene.kept, k: keptHere?.k ?? view.k, turn: turnRad };
  // #4248: the same labels for the fit — no pick, no lift, no blink (the fit is of the drawing, not of what is in the hand)
  fitSceneRef.current = useCallback((d: Drawing, v: PlanView, s: { w: number; h: number }, th?: number) => buildScene(atStorey(d, planAt.current), { turn: th, fmt: ch.lenFormat, elbowRules, view: v, viewport: s, fontSize: LABEL_FONT, padX: space[1], lenWithStory: true, dsPad: DS_MARK_R, dsText: (n) => t("mod.gutters.ds", { n }), clear: coverRef.current, dsLenText, outletText: (n) => t("mod.gutters.outlet.no", { n }), storyText: (n) => t("mod.gutters.story", { n }), runText: (n, len) => t("mod.gutters.runLen", { n, len }), cornerText: (_kind, _splash, angleDeg) => `${angleDeg}°`, signText, layers }), [t, ch.lenFormat, elbowRules, dsLenText, signText, layers]);


  const sel = selected ? told.runs.find((r) => r.id === selected) ?? told.downspouts.find((s) => s.id === selected) : undefined;
  // «· эт N» only with more than one storey on the drawing (#1666, DS §19а — as the lengths on the canvas, #1275)
  const many = manyStories(drawing.runs);
  const capPicked = !!endPicked; // an end is picked, not its gutter
  // a picked corner (#3066): «Corner · Outside · 90°» — the part's name and its kind as the supplier says them (#2979)
  const pickedC = pickedCorner ? scene?.corners.find((k) => k.id === pickedCorner) : undefined;
  // #4159: one count of the parts' numbers — the canvas, the windows, the chip below and the PDF say the same (canvas/partNo.ts)
  const nos = useMemo(() => partNos(drawing), [drawing]);
  const selText = pickedSign
    ? t(`mod.gutters.tg.sel.${pickedSign.what}`, { n: pickedSign.ids.length })
    : pickedC
    ? t("mod.gutters.draw.selCorner", { kind: t(`mod.gutters.attr.ck.${pickedC.kind}`), deg: pickedC.angleDeg })
    : !sel
    ? null
    : endPicked && "a" in sel
      ? hasCap(drawing, sel.id, endPicked.end) ? t("mod.gutters.draw.selCap") : t("mod.gutters.win.end", { s: capSide(endPicked.end, houseSides(drawing)(sel)) })
      : "a" in sel
      ? t(many ? "mod.gutters.draw.selRun" : "mod.gutters.draw.selRunOne", { no: nos.run.get(sel.id) ?? 1, len: lenWord(sel), n: storyOf(sel.attrs.story) })
      : sel.outletOnly
      // #4160: an outlet only — «Outlet № 1 · 2×3», its own count; no kind (the pipe's kind is not there)
      ? t(many ? "mod.gutters.outlet.sel" : "mod.gutters.outlet.selOne", { no: nos.outlet.get(sel.id) ?? 1, size: dsSizeText(outletOf(sel)?.size ?? sel.size), n: storyOf(drawing.runs.find((r) => r.id === sel.runId)?.attrs.story) })
      : sel.chain
      // #495 а PR-2: a rain chain has no size — «Downspout № 1 · Rain Chain»
      ? t(many ? "mod.gutters.chain.sel" : "mod.gutters.chain.selOne", { no: nos.ds.get(sel.id) ?? 1, kind: t("mod.gutters.attr.kind.chain").replace("\n", " "), n: storyOf(sel.story ?? drawing.runs.find((r) => r.id === sel.runId)?.attrs.story) })
      : t(many ? "mod.gutters.draw.selDsKind" : "mod.gutters.draw.selDsKindOne", { no: nos.ds.get(sel.id) ?? 1, ...dsKindWords(t, sel), n: storyOf(drawing.runs.find((r) => r.id === sel.runId)?.attrs.story) }).replace(/ · (?= · |$)/g, "");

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
  /** «Демонтаж» and «Guard» of the gutter's window (#5550): on this gutter or on the whole house — the window's draft all the same */
  const onOld = (to: OldScope) => { const id = cur.current.selected; if (id) winCommit(setOld(cur.current.drawing, id, to, winRef.current?.drawing)); };
  const onGuard = (to: GuardScope, inches?: number) => { const id = cur.current.selected; if (id) winCommit(setGuard(cur.current.drawing, id, to, inches, winRef.current?.drawing)); };
  const onDsOld = (yes: boolean) => { const id = cur.current.selected; if (id) winCommit(setDsAttrs(cur.current.drawing, id, answerDsOld(cur.current.drawing, id, yes), cur.current.ch)); };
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
    if (id) winCommit(typeLength(cur.current.drawing, planAt.current, id, lengthIn));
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
  const quick = quickRun ? told.runs.find((r) => r.id === quickRun) : undefined;
  const editRun = lenEdit ? told.runs.find((r) => r.id === lenEdit) : undefined;
  /** «Отменить» or a tap outside the length sheet (founder 09.11): the gutter just drawn goes — no step left to undo */
  const quickTyped = useRef<number | null>(null);
  const cancelQuick = () => {
    const id = quickRun;
    setQuickRun(null);
    if (!id || !cur.current.drawing.runs.some((r) => r.id === id)) return;
    const u = undo(hist, cur.current.drawing), ledThen = penRef.current;
    const d0 = cur.current.drawing;
    // a new gutter goes; one that grew from its end goes back to its length before (not away — #479 with part 1)
    if (u && (!u.d.runs.some((r) => r.id === id) || quickGrew.current)) {
      setHist({ past: u.h.past, future: hist.future });
      backTo(u.d);
    } else setDrawing(removeElement(cur.current.drawing, id));
    setSelected(null);
    later.current();
    // #3881 (founder 09.12, А): a stray «Отменить» must not cost the gutter — «Gutter удалён · Вернуть» for 5 s (rule 5) puts it back as it was
    // (the line led by the aim: with its side back it goes on from that side's end)
    // a length typed and good when the window went (a tap outside, crm-review №1): «Вернуть» brings the gutter back WITH it, nothing typed is lost
    const typed = quickTyped.current;
    quickTyped.current = null;
    if (!quickGrew.current) toast.show(t("mod.gutters.attr.len.runRemoved"), localUndo(() => { penRef.current = ledThen; commit(typed !== null ? typeLength(d0, planAt.current, id, typed) : d0, cur.current.drawing, true); keepPen(penNow(cur.current.drawing, ledThen)); }));
  };
  const tape = m?.accuracy === "tape";
  const endRun = endSheet ? drawing.runs.find((r) => r.id === endSheet.id) : undefined;
  const endTitle = endRun && endSheet ? partTitleText(t, partWindowFor("end", "part", { side: capSide(endSheet.end, houseSides(drawing)(endRun)) })!) : undefined;
  const cornersNow = cornerSheet ? findCorners(drawing) : [];
  const corner = cornerSheet ? cornersNow.find((f) => f.id === cornerSheet) : undefined;
  const cut = corner ? cornerCut(told, corner) : null;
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
  planPtsRef.current = useMemo(() => (planU && planOn ? planBounds(planU) : []), [planU, planOn]);
  overPhoto.current = !!planU && planOn;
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
    : t("mod.gutters.win.dsOn", { n: nos.run.get(selRun.id) ?? 1, kind: runKindText(selRun), len: lenWord(selRun) });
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
  // «Новые желоба» / «Новые водостоки» (#1563 PR B): the rows of a gutter's / downspout's properties, for the new ones of this drawing
  const newTitle = partTitleText(t, partWindowFor(newSheet === "line" ? "run" : "ds", "tool")!);
  /** what the window shows: its draft (opened with what the drawing uses now) */
  const nd = newDraft ?? newDef;
  const newOwn = newSheet === "line" ? nd.run : nd.ds;
  const newEdited = newDirty(newDraft, newDef);
  /** a properties window is open (the sheet on 390, the column's window on 820/1280): its «Сохранить» is the screen's one accent */
  const winShown = !!newSheet || (!!sel && (wide || sheet));
  const openNew = (tl: Exclude<Tool, "view">) => {
    setSelected(null);
    setNewDraft((x) => draftFor(x, cur.current.newDef)); // the open one goes on: «Размер, цвет» over the open column loses no edit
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
  /** a step of the history on the canvas, with the line it was led with (#5523) */
  const backTo = (d: Drawing) => {
    const line = book.at(d), now = setDrawing(d);
    cur.current = { ...cur.current, drawing: now };
    keepPen(line);
    restAt.current = null;
    if (line) { setStoryN(line.story); bringPen.current(line.at); }
  };
  const doUndo = () => {
    const u = undo(histNow(), drawing);
    if (!u) return;
    setHint(null);
    setHist(u.h);
    backTo(u.d);
    setSelected(null);
    later.current();
  };
  const doRedo = () => {
    const r = redo(histNow(), drawing);
    if (!r) return;
    setHint(null);
    setHist(r.h);
    backTo(r.d);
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
    toast.show(alsoDs(t("mod.gutters.draw.cornerSplit.done")), localUndo(() => commit(before, cur.current.drawing, true))); // put back as it was: no recount (#1264)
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
    toast.show(alsoDs(t("mod.gutters.draw.jointDetached", { n: before.runs.findIndex((r) => r.id === id) + 1 })), localUndo(() => commit(before, cur.current.drawing, true)));
  };
  /** «Удалить End Cap» / «Поставить End Cap» of the end cap's window (#3443, spec 72 §4.4): an action, as the corner's «Разъединить» —
   *  what the window changed before it stays (DS §7.3), the window closes, the toast «Вернуть» 5 s puts the cap back as it was (rule 5) */
  /** «Повернуть лицевую сторону» of the end cap's window (#3830 п.1, both reviewers 09.12): an action at once, as «Удалить End Cap» — the window
   *  has no fields, so no draft and no «Сохранить»: the window closes, the line's new face side is lit, the toast says the side, «Вернуть» 5 s.
   *  #5546: the same row in the gutter's own window (no `end`) — a gutter with both ends in corners has no End Cap to go by */
  const flipNow = (id: string, end?: 0 | 1) => {
    if (winRef.current) saveWin();
    setEndSheet(null);
    if (end === undefined) setSheet(false);
    const before = cur.current.drawing;
    const next = flipFace(before, id);
    if (next === before) return;
    commit(next, before);
    const run = next.runs.find((r) => r.id === id);
    setFaceFlash(flippedRuns(before.runs, next.runs, houseSides(before), houseSides(next)));
    toast.show(end === undefined || !run ? t("mod.gutters.draw.faceTurned") : t("mod.gutters.draw.faceFlipped", { s: capSide(end, houseSides(next)(run)) }), localUndo(() => { const now = cur.current.drawing; commit(flipFace(now, id), now, true); }));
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
  const canDelete = !!joint || !!pickedCorner || !!pickedSign || !!deleteTarget(drawing, selected, pickedEnd);
  const doDelete = () => {
    if (joint) {
      // two gutters in one line again with a cap each, as a corner taken apart
      const before = cur.current.drawing, next = splitCorner(before, { runs: jointEnds(before, joint) }, tolIn());
      setPickedJoint(null);
      commit(next, before);
      toast.show(alsoDs(t("mod.gutters.draw.cornerSplit.done")), localUndo(() => commit(before, cur.current.drawing, true)));
      return;
    }
    // a picked corner: 🗑 takes the joint apart (crm-review #3066 №2) — the gutters stay, each with its own end cap; «Вернуть» on the toast
    if (!selected && cur.current.pickedCorner) return splitAt(cur.current.pickedCorner);
    // a picked sign (#5550): only it goes — off every gutter it was put on as one; the gutters stay
    if (!selected && pickedSign) {
      const { what, ids } = pickedSign, was = drawing;
      commit(clearSign(drawing, what, ids));
      setSignTap(null);
      toast.show(t(what === "old" ? "mod.gutters.tg.oldOff" : "mod.gutters.tg.guardOff"), localUndo(() => commit(restoreSign(cur.current.drawing, was, what, ids), cur.current.drawing, true)));
      return;
    }
    const target = deleteTarget(drawing, selected, pickedEnd);
    if (!selected || !target) return;
    if (target.kind === "cap") {
      // the cap only (#1855): the end stays a free end without one, and the picked one (a second 🗑 never takes the gutter, #5521); «Отменить» puts the cap back
      commit(setCapOff(drawing, target.id, target.end, true));
      toast.show(t("mod.gutters.draw.capRemoved"), localUndo(() => { const now = cur.current.drawing; commit(setCapOff(now, target.id, target.end, false), now, true); }));
      return;
    }
    const before = drawing;
    commit(removeElement(drawing, selected));
    setSelected(null);
    const gone = selected;
    // what the program put instead of it goes as it comes back: a pipe more than before would be counted
    const had = new Set(before.downspouts.map((x) => x.id)), instead = new Set(cur.current.drawing.downspouts.filter((x) => x.auto && !had.has(x.id)).map((x) => x.id));
    // «Отменить» puts back what was deleted and keeps what was drawn since
    toast.show(alsoDs(t("mod.gutters.draw.deleted")), localUndo(() => { const now = cur.current.drawing; commit(restoreRemoved({ ...now, downspouts: now.downspouts.filter((x) => !(x.auto && instead.has(x.id))) }, before, gone), now, true); })); // put back as it was: no recount (#1264)
  };
  /* ---------- tracing with the aim (#5523; spec 91 С8–С15) ---------- */
  const keepPen = (x: Pen | null) => {
    penRef.current = x;
    setPenKept(x);
    book.put(cur.current.drawing, x);
  };
  /** the end of the line just finished: not offered again till the aim has left it; `quietTill` — the second of two quick presses is not a new point */
  const restAt = useRef<P | null>(null);
  const quietTill = useRef(0);
  const [onTarget, setOnTarget] = useState(false); // (a downspout's gutter is under the aim)
  const [pointed, setPointed] = useState<ReturnType<typeof aimWord>>("point");
  /** a step of «Назад» that changes the line only, not the drawing: the first point, «Закончить», «Продолжить» */
  const penStep = (x: Pen | null) => {
    if (winRef.current) saveWin();
    const d = cur.current.drawing;
    book.put(d, penNow(d, penRef.current));
    setHist((h) => pushHistory(h, d));
    cur.current = { ...cur.current, drawing: setDrawing({ ...d }) };
    keepPen(x);
  };
  const moveFirst = () => { haptics.warning(); sayFor(t("mod.gutters.trace.moveFirst"), motion.toastInfoMs); };
  /** «Поставить точку» and the other words of the button; gives the gutter it made */
  const putPoint = (): { id: string; grew: boolean } | null => {
    const now = aimed.current, a = now?.aim;
    if (!now || Date.now() < quietTill.current) return null;
    stopGlide.current();
    hushNow.current();
    const d = cur.current.drawing, led = penNow(d, penRef.current);
    if (cur.current.tool === "ds") {
      if (!a?.run || a.there) return null;
      const id = Crypto.randomUUID();
      const next = addDownspout(d, id, a.p, tolIn(), dsFor(cur.current.ch, cur.current.newDef), cur.current.ch, { runId: a.run.id });
      if (next === d) return null;
      // on the line still led its automatic one is not seen: it gives way to the hand's at once (the same count as ever, for this line alone)
      const o = autoNow(), line = led?.from ? lineOf(next, led.from.id) : null;
      commit(o && led && line?.has(a.run.id) && next.runs.some((x) => line.has(x.id) && x.attrs.dsAuto) ? handOn(led.base, next, line, (x) => autoDownspouts(x, o, undefined, true, line)) : next, d, false, undefined, true);
      haptics.medium();
      setFresh(id);
      if (led) setTool("line"); // the line is still led: on with it
      return null;
    }
    if (!a) return null;
    if (!led) {
      const from = a.kind === "cont" && a.run ? a.run : null;
      const of = from ? storyOf(d.runs.find((x) => x.id === from.id)?.attrs.story) : cur.current.story;
      penStep({ at: a.p, from, story: of, base: d });
      setStoryN(of);
      haptics.medium();
      return null;
    }
    if (tooNear(led, a, now.px)) return moveFirst(), null;
    const r = leadTo(d, led, a, { id: Crypto.randomUUID(), attrs: runFor(cur.current.ch, led.story, cur.current.newDef) });
    if ("why" in r) {
      if (r.why === "short") return moveFirst(), null;
      haptics.warning();
      toast.show(t(r.why === "dup" ? "mod.gutters.draw.dupRun" : "mod.gutters.trace.overlap"), undefined, { tone: "bad" });
      return null;
    }
    const over = a.kind === "close" || a.kind === "join";
    book.put(d, led);
    penRef.current = over ? null : { at: a.p, from: r.from, story: led.story, base: led.base };
    commit(r.d, d, false, [led.at, a.p], true);
    keepPen(penRef.current);
    if (over) sayLed(led, r.from.id);
    haptics.medium();
    if (over) {
      restAt.current = a.p;
      quietTill.current = Date.now() + motion.doubleTapMs + motion.durFast;
      if (a.kind === "close") setView(fit(cur.current.drawing, cur.current.size, normAngle(live.r.value) || 0));
    }
    return { id: r.from.id, grew: r.d.runs.length === d.runs.length };
  };
  /** the line is over: the downspouts put on a gutter that was there before it, or taken off one, are said — a pipe is money (canvas/dsUndo.ts) */
  const sayLed = (led: Pen, id: string) => {
    const now = cur.current.drawing, step = ledStep(led.base, now, id);
    if (step) announceDs.current(now.downspouts.length, step);
  };
  const [endSaid, setEndSaid] = useState(false);
  /** «Закончить линию»: a step of «Назад»; its downspouts are put now */
  const endLine = (words = true) => {
    const d = cur.current.drawing, led = penNow(d, penRef.current);
    if (!led?.from) return led ? keepPen(null) : undefined; // (one point is no gutter yet)
    restAt.current = led.at;
    quietTill.current = Date.now() + motion.doubleTapMs + motion.durFast;
    penStep(null);
    sayLed(led, led.from.id);
    if (!words) return;
    haptics.medium();
    if (!endSaid) { setEndSaid(true); sayFor(t("mod.gutters.trace.done"), motion.toastInfoMs); }
  };
  endLineRef.current = endLine;
  /** «Продолжить линию» from the picked free end */
  const goOn = (id: string, end: 0 | 1) => {
    const d = cur.current.drawing, run = d.runs.find((x) => x.id === id);
    if (!run) return;
    endLine(false);
    const at = end ? run.b : run.a, of = storyOf(run.attrs.story);
    penStep({ at, from: { id, end }, story: of, base: cur.current.drawing });
    setStoryN(of);
    setSelected(null);
    setTool("line");
    setWay("aim");
    bringPen.current(at, true);
  };
  /** «Добавить угол» in the middle of the picked gutter: the joint is picked, the finger pulls it aside */
  const addCorner = (id: string) => {
    const before = cur.current.drawing, half = Crypto.randomUUID(), two = splitMiddle(before, id, half);
    if (!two) return toast.show(t("mod.gutters.trace.tooShort"), undefined, { tone: "bad" });
    if (winRef.current) saveWin();
    // the last side of the line led: its end is the second half's now, the line goes on
    const led = penRef.current;
    if (led?.from?.id === id && led.from.end === 1) penRef.current = { ...led, from: { id: half, end: 1 } };
    commit(two.d, before, true);
    keepPen(penRef.current);
    setSelected(null);
    setPickedJoint(two.at);
    setTool("line");
    setWay("hand");
    haptics.medium();
    sayFor(t("mod.gutters.trace.pullCorner"), motion.toastInfoMs);
  };
  /** the length under the aim pressed: the side is put there and its length typed at once; «Отменить» takes both back */
  const typeSide = () => {
    const made = putPoint();
    if (!made) return;
    quickGrew.current = made.grew;
    setQuickRun(made.id);
  };

  // «Эт N» (#4156, #5559): the storeys fold out in the toolbar and one is chosen (it went round 1→2→3→4→1 before). A picked gutter — it and its
  // chain through corners take the storey; a picked downspout — its own «Этаж» (the key goes when it is its gutter's): one step of «Назад», one toast
  // «Этаж N · Вернуть». The storey of the next lines follows (as the «Этаж» row of the window does). Nothing picked, a corner or an end cap —
  // the storey of the next lines only, said by a toast with no «Вернуть» (nothing on the drawing changed — rule 5 is not about it).
  /** what «Эт» shows (#4156): the storey of the picked gutter or downspout, else of the next lines — and says which (design-review (д)) */
  const storyShown: { n: Story; say: DictKey } = (() => {
    const r = sel && "a" in sel && !capPicked ? sel : undefined;
    if (r) return { n: storyOf(r.attrs.story), say: "mod.gutters.draw.storyPickedRun" };
    const s = sel && !("a" in sel) ? sel : undefined;
    if (s) return { n: storyOf(dsStoryShown(s, storyOf(drawing.runs.find((x) => x.id === s.runId)?.attrs.story))), say: "mod.gutters.draw.storyPickedDs" };
    return { n: pen && aiming.current ? pen.story : story, say: "mod.gutters.draw.storyNewA11y" };
  })();
  // #5149: the storey a tap with the downspout tool works on — the one the button says
  storyOn.current = storyShown.n;
  const toStory = (n: Story) => {
    const before = cur.current.drawing;
    const id = cur.current.selected;
    const run = id && !capPicked ? before.runs.find((r) => r.id === id) : undefined;
    const ds = id && !run && !capPicked ? before.downspouts.find((s) => s.id === id) : undefined;
    if (!run && !ds) {
      // a line is led: its gutters stay where they are, it is over — the next one is of the new storey; one point alone just goes there
      const led = aiming.current ? penNow(before, penRef.current) : null;
      if (led?.from) {
        endLine(false);
        setStoryN(n);
        haptics.medium();
        toast.show(t("mod.gutters.trace.storyDone", { n: led.story }), localUndo(() => { penRef.current = led; commit(before, cur.current.drawing, true); keepPen(led); setStoryN(led.story); }));
        return;
      }
      if (led) keepPen({ ...led, story: n });
      setStoryN(n);
      const what = cur.current.pickedCorner ? "mod.gutters.draw.storyNewNotCorner" : capPicked ? "mod.gutters.draw.storyNewNotCap" : "mod.gutters.draw.storyNew";
      toast.show(t(what, { n }));
      return;
    }
    const runStory = (rid: string) => storyOf(before.runs.find((r) => r.id === rid)?.attrs.story);
    const next = run ? setStoryChain(before, run.id, n) : setDsAttrs(before, ds!.id, dsStoryPatch(runStory(ds!.runId), n), cur.current.ch);
    if (run) setStoryN(n);
    if (next === before) return;
    commit(next, before);
    const after = cur.current.drawing;
    const lines = run ? before.runs.filter((r) => r.attrs.story !== after.runs.find((x) => x.id === r.id)?.attrs.story).length : 0;
    const taller = dsHeightsChanged(before, after);
    // the length went with the storey (a Google Earth picture, docs/specs/83 §8.4): said, never silently
    const sumOf = (d: Drawing) => d.runs.filter((r) => before.runs.some((b) => b.id === r.id && b.attrs.story !== after.runs.find((x) => x.id === r.id)?.attrs.story)).reduce((s, r) => s + runLengthIn(r), 0);
    const [len0, len1] = [before, after].map((d) => sumOf(atStorey(d, planAt.current))) as [number, number], lenChanged = len0 === len1 ? [] : [`${fmtLen(len0, ch.lenFormat)} → ${fmtLen(len1, ch.lenFormat)}`];
    const text = [
      t(ds ? "mod.gutters.draw.storyDs" : lines > 1 ? "mod.gutters.draw.storyChain" : "mod.gutters.draw.storyRun", { n, m: lines }),
      ...lenChanged,
      ...(taller ? [t("mod.gutters.draw.storyDsHeight", { k: taller })] : []),
    ].join(" · ");
    // «Вернуть» takes the storeys back and keeps what was drawn after (code-review №1)
    toast.show(text, localUndo(() => { const now = cur.current.drawing; commit(restoreStories(now, before, after), now, true); }));
  };
  /**
   * #5559 (founder 30.12): the row folded out in the toolbar — the kinds of the new gutters / downspouts, or the storeys. A press on a tool only puts it on;
   * on the one ALREADY in use — its kinds, and «Размер, цвет» under the same finger: one more press there opens the window of the new ones (#4793)
   */
  const [fold, setFold] = useState<FoldKind | null>(null);
  /** how far the toolbar is dragged by its grip, px */
  const [gripAt, setGripAt] = useState<[number, number]>([0, 0]);
  /** the storey cell's width (its word makes it wider than the others), measured where it stands natural — the carried plate's frame counts it (#4794) */
  const storyW = useRef<number>(0);
  /** «Смотреть» beside its eye (#5521 review: an eye alone reads as «show / hide») — on a wide screen, when the row with the word still fits */
  const lookW = useRef<number>(0);
  const lookWide = sizes.iconMd + space[1] + 2 * space[2] + textWidth(t("mod.gutters.draw.look"), font.size.caption, 0);
  const lookFits = wideScreen && plateBox(STORY_CELL_FALLBACK + space[2], lookWide).row.w <= (win.width - ins.left - ins.right - 2 * space[3] - panelSide) / (flat ? 2 : 1); // (a low window: the sums stand in the same row)
  const plate = () => plateBox(storyW.current || STORY_CELL_FALLBACK, lookFits ? lookW.current || lookWide : undefined, wide);
  /** the toolbar is being dragged by its grip: it stands out and says where to let go (founder 09.11) */
  const [gripping, setGripping] = useState(false);
  /** where it would stick if let go now — that edge is outlined while dragging (founder 09.11) */
  const [dropAt, setDropAt] = useState<ToolbarPlace | null>(null);
  const lifts = () => {
    setFold(null); // carried as it is, folded
    setGripping(true);
    haptics.light(); // picked up (DS §15.6, #1159)
  };
  const carried = useRef(false);
  const setToolbarAt = (e: { canceled: boolean; absoluteX: number; absoluteY: number }) => {
    setGripAt([0, 0]);
    setGripping(false);
    if (e.canceled) return;
    const p = placeAt(e.absoluteX, e.absoluteY, win.width, win.height);
    const dh = dropHaptic(place, p); // set down on another edge — only when it moved (DS §15.6)
    if (dh) haptics[dh]();
    setPlace(p);
    void saveToolbarPlace(p);
  };
  const gripPan = usePanGesture({
    runOnJS: true,
    onActivate: lifts,
    onUpdate: (e) => {
      setGripAt([e.translationX, e.translationY]);
      setDropAt(placeAt(e.absoluteX, e.absoluteY, win.width, win.height));
    },
    onFinalize: () => {
      setGripping(false);
      setDropAt(null);
    },
    onDeactivate: (e) => setToolbarAt(e),
  });
  /** the same carrying by a hold on the plate (a phone): it begins with the first move after the hold, so a hold alone moves nothing */
  const holdPan = usePanGesture({
    runOnJS: true,
    activateAfterLongPress: motion.longPressMs + motion.durFast, // after the cell has said its name
    onActivate: () => { carried.current = false; },
    onUpdate: (e) => {
      if (!carried.current) {
        if (Math.hypot(e.translationX, e.translationY) < DRAW_SLOP_PX) return;
        carried.current = true;
        lifts();
      }
      setGripAt([e.translationX, e.translationY]);
      setDropAt(placeAt(e.absoluteX, e.absoluteY, win.width, win.height));
    },
    onFinalize: () => {
      setGripping(false);
      setDropAt(null);
    },
    onDeactivate: (e) => {
      if (!carried.current) return;
      carried.current = false;
      setToolbarAt(e);
    },
  });
  /** a layer on or off (#930): off with the downspouts — no downspout stays picked, and the downspout tool gives way to «Желоб» */
  const toggleLayer = (l: "grid" | "labels" | "ds", on: boolean) => {
    setLayers((x) => ({ ...x, [l]: on }));
    if (l === "ds" && !on) {
      if (cur.current.drawing.downspouts.some((x) => x.id === cur.current.selected)) setSelected(null);
      if (cur.current.tool === "ds") setTool("view"); // the finger was putting downspouts, not drawing lines: nothing it does now may draw one (#5521 review)
      setSheet(false);
    }
  };
  /** #5521: «D3 сдвинут на 2′ · Вернуть» after every move (rule 5) — kept fresh each render: the gesture is made once */
  const sayMoved = useRef<(g: Stroke, before: Drawing) => void>(() => {});
  sayMoved.current = (g, before) => {
    const after = cur.current.drawing;
    if (dsSaid.current) return; // the program changed the downspouts with THIS move: that toast and «Назад» take it back
    const text = movedText(t, g, atStorey(before, planAt.current), atStorey(after, planAt.current), cur.current.ch.lenFormat);
    if (text) movedToast.current = { id: toast.show(text, localUndo(() => { if (cur.current.drawing === after) commit(before, after, true); })), after };
  };
  /** … whole or not at all: something was done after the move — its «Вернуть» goes, «Назад» walks back step by step (half a move taken back left corners and downspouts askew) */
  const movedToast = useRef<{ id: number; after: Drawing } | null>(null);
  useEffect(() => {
    if (!movedToast.current || movedToast.current.after === drawing) return;
    toast.hide(movedToast.current.id);
    movedToast.current = null;
  }, [drawing, toast]);
  /** the change being committed made the program say «Водостоков стало N» */
  const dsSaid = useRef(false);
  /** the toast «Водостоков стало N» (kept fresh each render: `commit` is made once) */
  const announceDs = useRef<(n: number, step: DsStep) => void>(() => {});
  /** a house drawn wall by wall: one toast with the last number, «Вернуть» takes back all it stands for; another line — a toast of its own (`dsSeries`) */
  const dsToast = useRef<{ id: number; steps: DsStep[] } | null>(null);
  announceDs.current = (n, step) => {
    dsSaid.current = true;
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
      const kept = workingDefaults(newDefaultsFromJson(keptNow.current));
      const r = adoptKept(cur.current.newDef, kept, workingDefaults(newDefaultsFromJson(old)));
      adopted.current = mId;
      setNewDef(r.nd);
      const queued = r.write ? setNewDefaults(store, mId, r.nd, "now") !== null : false;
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
    setNewDefaults(store, mId, newDef, "now");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mId, newDef]);
  // another phone's choice came with a read → the screen's
  useEffect(() => {
    if (!mId || adopted.current !== mId || JSON.stringify(hasAny(cur.current.newDef) ? storedDefaults(cur.current.newDef) : null) === keptKey) return;
    setNewDef(workingDefaults(newDefaultsFromJson(JSON.parse(keptKey))) ?? {});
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
  /** a tool was just picked: the layout under the toolbar waits for the window of a second tap (the toolbar does not move under it) */
  const [toolFresh, setToolFresh] = useState(false);
  const freshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (freshTimer.current) clearTimeout(freshTimer.current); }, []);
  /** the words in the plate for a while: what the eye is for, the kind just chosen */
  const [said, setSaid] = useState<string | null>(null);
  const [saidShort, setSaidShort] = useState<string | undefined>(undefined);
  const saidTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (saidTimer.current) clearTimeout(saidTimer.current); }, []);
  const sayFor = (words: string, ms: number, short?: string) => {
    setSaid(words);
    setSaidShort(short);
    if (saidTimer.current) clearTimeout(saidTimer.current);
    saidTimer.current = setTimeout(() => setSaid(null), ms);
  };
  const hush = () => { if (saidTimer.current) clearTimeout(saidTimer.current); setSaid(null); };
  hushNow.current = hush;
  /** «Нажмите ещё раз — виды», once for a company on this phone: as a tool is put on over a drawing (null — not known yet) */
  const [tipDue, setTipDue] = useState(false);
  const companyId = company?.id ?? "demo";
  useEffect(() => {
    let on = true;
    void foldTipSeen(companyId).then((seen) => on && setTipDue(!seen));
    return () => { on = false; };
  }, [companyId]);
  const tipDone = () => { if (tipDue) { setTipDue(false); void keepFoldTip(companyId); } };
  const unfold = (k: FoldKind) => {
    touched.current = mine.current;
    hush();
    if (k !== "story") {
      tipDone(); // found by itself
      // the kinds are the new ones': nothing on the drawing is meant, nothing stays picked
      setSelected(null);
      setPickedCorner(null);
    }
    setFold(k);
  };
  const foldUp = () => { touched.current = mine.current; setFold(null); };
  /** the eye's first press on this canvas tells what it is for (founder 30.12: «не понимаю, что означает глаз») */
  const [lookSaid, setLookSaid] = useState(false);
  const lookPress = () => {
    pick("view");
    if (!lookSaid) {
      setLookSaid(true);
      sayFor(t("mod.gutters.draw.lookFirst"), motion.toastInfoMs);
    }
  };
  const toolPress = (tl: Exclude<Tool, "view">, by: "aim" | "hand" = way) => {
    if (toolPressed(cur.current.tool, tl) === "unfold" && by === way) return unfold(tl);
    setWay(by);
    // the aim's button is for what is under the aim: nothing stays picked in its place
    if (by === "aim") { setSelected(null); setPickedCorner(null); setPickedEnd(null); setSignTap(null); }
    if (by === "aim" && tl === "line" && pen) bringPen.current(pen.at, true);
    setToolFresh(true);
    if (freshTimer.current) clearTimeout(freshTimer.current);
    freshTimer.current = setTimeout(() => setToolFresh(false), motion.doubleTapMs + motion.durFast);
    pick(tl);
    // «Водосток» says where to tap, and there is one line of words: the tip waits for a tool that says nothing
    if (tipDue && drawing.runs.length && tl !== "ds") {
      tipDone();
      sayFor(t("mod.gutters.draw.foldTip"), motion.toastInfoMs);
    }
  };
  const pick = (tl: Tool) => {
    hush(); // what was said of the tool before
    touched.current = mine.current; // a tool is not a place: a ready drawing opened and «Gutter» pressed at once — the whole house still finds its place (#5521)
    if (tl === "view") setGhost(null);
    // «Водосток» needs the downspouts seen: the layer comes back on (a downspout is never put in the dark, #930 review)
    if (tl === "ds" && !layers.ds) setLayers((x) => ({ ...x, ds: true }));
    setTool(tl);
    setPickedJoint(null);
    setHint(tl === "ds" ? "ds" : null); // («Gutter» is said by the yellow frame: a line of words here moved the drawing under the finger about to draw)
  };
  /** a finding pressed picks its place to be fixed: «Смотреть» gives way to «Gutter» (#5546: in it nothing is picked) */
  const toEdit = () => setTool((x) => (x === "view" ? "line" : x));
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
  type WhoKey = "layers" | "help" | "photos" | "plan" | "dim" | "three" | "client" | "delete";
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
  /** the photos of the place are a row of «⋯» (#5523); on 820 / 1280 they stand in the panel */
  const photosOpen = !!mPhotos && !wide && canSave && !planRuler.waits;
  // #4281 (rule 32): every item its own drawing (icons.json); the dangerous one — `trash`, never `close`
  // nothing drawn (the last gutter taken back) — there is no house to show
  const on3 = want3 && !planRuler.waits && drawing.runs.length > 0 && size.w > 0;
  const fine = useMemo(() => finePointer(), []);
  // «Как рисовать» speaks to the device (#4097): a phone — fingers only; the tablet app — fingers and its trackpad or mouse; a computer — the mouse
  const helpDev = useMemo(() => { const sc = Dimensions.get("screen"); return helpDevice({ os: Platform.OS, isPad: (Platform as { isPad?: boolean }).isPad, w: sc.width, h: sc.height, fine }); }, [fine]);
  /** «?» tells about what is on the screen: the plan or the house in volume — in the header or, on a phone, in «⋯» */
  const help = on3
    ? { q: t("mod.gutters.three.help.q"), text: `${t(helpDev === "mouse" ? "mod.gutters.three.help.mouse" : "mod.gutters.three.help.touch")}\n\n${t("mod.gutters.three.help.more")}` }
    : { q: t("mod.gutters.draw.help.q"), text: `${helpText(t, helpDev)}\n\n${t("mod.gutters.draw.help.brief")}` };
  // not linked — the header's own button does it; it is not there while the photo waits for its ruler: a row here
  const clientRow = !!inStore && canSave && (linked || planRuler.waits);
  const whoItems: { key: WhoKey; label: string; icon: IconKey; group?: boolean; destructive?: boolean; testID?: string }[] = [
    // «вписать» left the header (#1273): the whole drawing is a double tap on the empty place, and a row here
    // the row says where it goes (crm-review №3); its own icon — a tick reads «chosen» in a menu (design-review №5)
    // #4750 (founder 19.12, #4787, #4793): flat rows, three groups (#3557: the photo's │ Слои · Клиент… │ Удалить замер). «Просмотр замера» is the plate's (also «Готово», the list and the lead's card), «Весь рисунок» the button under the compass; the picked one's window opens by a press on it, the new ones' — by a press on the tool that is already chosen (no «Свойства» row)
    // no «Где панель» (founder 18.11, #2156: «Зачем она там?») — the toolbar moves by its grip; no «Точность замера» (#768, #1764)
    // all about the photo under the drawing is one window (#5523, founder 31.12: «кнопки дублирующиеся»); with no photo yet — «Обвести по фото»
    ...(canSave && m ? [planU ? { key: "dim" as const, label: t("mod.gutters.plan.under"), icon: "image" as const, testID: "draw-who-plan-dim" } : { key: "plan" as const, label: t("mod.gutters.plan.src.title"), icon: "image" as const, testID: "draw-who-plan" }] : []),
    ...(photosOpen ? [{ key: "photos" as const, label: photoN ? `${t("mod.gutters.photo.place")} · ${photoN}` : t("mod.gutters.photo.place"), icon: "camera" as const, testID: "draw-who-photos" }] : []),
    // the way back stands on the volume itself («План», the corner)
    ...(drawing.runs.length && !planRuler.waits && !on3 ? [{ key: "three" as const, label: t("mod.gutters.three.show"), icon: "box" as const, testID: "draw-who-3d" }] : []),
    { key: "layers", label: t("mod.gutters.draw.layersItem"), icon: "layers" },
    ...(clientRow ? [{ key: "client" as const, label: t(linked ? "mod.gutters.link.change" : "mod.gutters.link.menu"), icon: "link" as const, group: true, testID: "draw-who-client" }] : []),
    { key: "help" as const, label: help.q, icon: "help" as const, group: !clientRow, testID: "draw-who-help" },
    ...(inStore && canSave ? [{ key: "delete" as const, label: t("mod.gutters.draw.mDelete"), icon: "trash" as const, destructive: true }] : []),
  ];
  const newDrawing: FreshDrawing | undefined = m && !inStore ? { m, newDefaults: newDef } : undefined;
  /** «Обвести по фото»: the picture lies on the canvas at once, whatever is drawn already (#3557) */
  const placePlan = async (uri: string, screen?: number) => {
    if (!m) return;
    const walls = tracedOver(cur.current.drawing, planKept);
    const way = walls.length ? await askWin(askWalls(t)) : "keep";
    if (!way) return;
    const gone = new Set(way === "drop" ? walls : []);
    const put = (d: Drawing) => { setHist(pushHistory(histRef.current, cur.current.drawing)); cur.current = { ...cur.current, drawing: setDrawing(d) }; setSelected(null); flush(); };
    const onReplaced = (u: GuardedUndo) => {
      const took = gone.size ? dropWalls(cur.current.drawing, gone) : null;
      if (took) put(took.left);
      toast.show(t("mod.gutters.plan.replaced"), took ? withAfter(u, () => put(took.back(cur.current.drawing))) : u);
    };
    if (!(await placeShot(() => storeRef.current, uri, { measurementId: m.id, screen, fresh: newDrawing, lines: () => cur.current.drawing.runs.filter((r) => !gone.has(r.id)), onReplaced }))) toast.show(t("mod.gutters.plan.err.open"), undefined, { tone: "bad" });
  };
  const planSource = usePlanSource(placePlan);
  const onWho = (k: WhoKey) => {
    if (k === "layers") return setMoreSheet(k);
    if (k === "plan") return planSource.pick();
    if (k === "help") return setHelpOpen(true);
    if (k === "photos") return setPhotoSheet(true);
    if (k === "three") { dropSheetTimer(); /* the window of a downspout just put does not open over the volume */ setMoved3(false); setDimOpen(false); return setWant3(true); }
    if (k === "dim") { setWant3(false); /* the photo lies on the plan */ setDimSide(photoSide()); return setDimOpen(true); }
    if (!m) return;
    flush();
    if (k === "client") setLinkSheet(true);
    else if (deleteBlock(store.db, m.id, who)) toast.show(t(deleteBlock(store.db, m.id, who) === "signed" ? "mod.gutters.draw.deleteSigned" : "mod.gutters.del.notYours"), undefined, { tone: "bad" });
    // an open estimate stands on it: asked first (#2013), the question holds what it said while it goes out
    else if (estimatesOn(store.db, m.id).drafts.length || estimatesOn(store.db, m.id).sent.length) setAskDelete(estimatesOn(store.db, m.id));
    else deleteNow();
  };
  const planOff = () => {
    if (!m) return;
    const u = takePhotoOff(store as unknown as ModuleEstimateStore, m.id, who);
    if (!u) return;
    setDimOpen(false);
    setDimSide(null);
    toast.show(t("mod.gutters.plan.removed"), u);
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
    if (block) return toast.show(t(block === "signed" ? "mod.gutters.draw.deleteSigned" : "mod.gutters.del.notYours"), undefined, { tone: "bad" });
    deleting.current = true;
    const undo = removeMeasurementDetached(store as unknown as ModuleEstimateStore, mm.id, who);
    if (!undo) {
      deleting.current = false;
      return toast.show(t("mod.gutters.est.off"), undefined, { tone: "bad" });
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
  /** the same without the row of the picked one (told in the very layout that has it): the round buttons of 820 / 1280 share its line and never jump onto the grip as it comes */
  const [barOnly, setBarOnly] = useState(0);
  /** the hints and the summary chips' block (bottom column, toolbar at the bottom): a toast takes its place (#3895) */
  const [sumH, setSumH] = useState(0);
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
  const [exiting, setExiting] = useState<{ go: () => void; estimate?: true; chosen?: { before: Drawing; nd: NewDefaults; status: MeasurementRow["status"]; said: string | null } } | null>(null);
  const leaving = useRef(false);
  /**
   * #5523 (founder 31.12: «кнопка готова… должна просто сохранить и показать анимацию, что она сохранилась»): the drawing is WRITTEN — «✓ Сохранено» stands on the
   * pressed button for a moment, then the next screen. Not written — no mark and no way on: the drawing is here, the person presses again
   */
  const [savedNow, setSavedNow] = useState(false);
  /** the button is as wide as its «✓ Сохранено» from the beginning: nothing jumps when it comes (the longest word of it — offline it stands in two lines) */
  const savedW = Math.ceil(Math.max(...[t("mod.gutters.draw.savedDone"), ...t("mod.gutters.draw.saved").split(" ")].map((w) => textWidth(w, font.size.micro, 0)))) + sizes.iconXs + space[1] * 4;
  /** «✓ Сохранено» stands now: «‹» pressed meanwhile wins over the step that waits for it */
  const marking = useRef(false);
  /** the number of the last way out begun: an older one that wakes up after its wait does nothing */
  const pass = useRef(0);
  const focusNow = useRef(true);
  /** the refusal was said on the way out: the next «‹» leaves. Written since (by itself too) — the next refusal is a new one and is said again */
  const warnedOut = useRef(false);
  useEffect(() => { if (!store.notSavedOnDevice) warnedOut.current = false; }, [store.notSavedOnDevice]);
  /** «Готово» / «Смета» writes now; «‹» pressed meanwhile waits here for the write to end */
  const saving = useRef(false);
  const backAsked = useRef<(() => void) | null>(null);
  /** written = on the PHONE, not in the app's memory (review of PR 1 №1): the store took the change, its record went to the device and the device did not refuse it */
  const onPhone = async (mm: MeasurementRow, d: Drawing) => {
    const was = storeRef.current.db;
    const r = await saver.flush(mm, toElements(d, mm.id));
    if (r === "failed") return r;
    const tick = () => new Promise((ok) => setTimeout(ok, 0));
    // the change is the store's on the next render, its record is scheduled right after it
    for (let i = 0; r === "saved" && storeRef.current.db === was && i < 50; i++) await tick();
    await tick();
    if (await settleAllWriters()) { warnedOut.current = false; return r; }
    // something was refused: the store says on a render to come whether it is its own record (a filter's or a cache's is not the drawing)
    for (const till = Date.now() + motion.durSlow * 2; !storeRef.current.notSavedOnDevice && Date.now() < till; ) await tick();
    return storeRef.current.notSavedOnDevice ? ("failed" as const) : r;
  };
  const save = async (my: number) => {
    const write = async () => {
      const { m: mm, canSave: ok, drawing: d } = cur.current;
      if (!mm || !ok) return "nothing" as const;
      if (timer.current) clearTimeout(timer.current);
      return onPhone(mm, d);
    };
    const mark = async () => {
      if (!cur.current.canSave) return;
      marking.current = true;
      setSavedNow(true);
      haptics.medium();
      await new Promise((ok) => setTimeout(ok, motion.longPressMs + (reduceRef.current ? 0 : motion.durSlow)));
      if (my !== pass.current) return;
      marking.current = false;
      if (shown.current) setSavedNow(false);
    };
    saving.current = true;
    backAsked.current = null;
    const end = await saveStep({ write, mark, here: () => my === pass.current && shown.current && focusNow.current, back: () => !!backAsked.current });
    if (my === pass.current) saving.current = false;
    // nothing of this screen stays over the next one: «⋯» opened while the mark stood would offer «Удалить замер» over the estimate
    if (end === "go") { setWhoAt(null); setMoreSheet(null); setPhotoSheet(false); setHelpOpen(false); setLinkSheet(false); setChecksOpen(false); }
    if (end !== "go" && my === pass.current) leaving.current = false;
    if (end === "back") (backAsked.current as (() => void) | null)?.();
    if (end === "failed") {
      later.current();
      toast.show(t("mod.gutters.draw.notWritten"), undefined, { tone: "bad" });
    }
    return end === "go";
  };
  const leaveBy = async (go: () => void, estimate?: true, chosen?: { before: Drawing; nd: NewDefaults; status: MeasurementRow["status"]; said: string | null }) => {
    if (leaving.current && (estimate || !marking.current)) {
      if (!estimate && saving.current) backAsked.current = () => void leaveBy(go, undefined, chosen);
      return;
    }
    leaving.current = true;
    endLineRef.current(false); // the line led by the aim is over: its downspouts are in what is written
    const my = ++pass.current;
    saving.current = false;
    if (marking.current) { marking.current = false; setSavedNow(false); }
    if (estimate) {
      if (await save(my)) setExiting({ go, estimate });
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    const mm = cur.current.m;
    try {
      // refused by the phone: said once, with what to do — and the second «‹» leaves (never a dead end)
      if (mm && cur.current.canSave && (await onPhone(mm, cur.current.drawing)) === "failed" && !warnedOut.current) {
        warnedOut.current = true;
        if (my === pass.current) leaving.current = false;
        later.current();
        toast.show(t("mod.gutters.draw.notWrittenBack"), undefined, { tone: "bad" });
        return;
      }
    } finally {
      // crm-review №6: a write that throws never leaves «‹» dead — the step runs with what the store has
      if (leaving.current) setExiting({ go, ...(chosen ? { chosen } : {}) });
    }
  };
  const money$ = canSeeClientMoney(store.role);
  const focused = useIsFocused();
  focusNow.current = focused;
  const linkedNow = !!(m && (inStore?.leadId ?? m.leadId ?? inStore?.propertyId ?? m.propertyId));
  const lift = usePreventRemove(holdsBack() && !exiting && focused && money$ && linkedNow && drawing.runs.length > 0, ({ data, repeat }) => {
    if (!sheetTakesBack(data.action)) void leaveBy(repeat); // #5674: a sheet with typed input asks first
  });
  // one pass per way out (#5478): the router goes back a moment later (its queue), so `exiting` stays set till the screen has left — cleared
  // at once it held the screen again before the router came, and «‹» went round for ever: the write, the estimate, the same «back», held again
  useEffect(() => { if (!focused) setExiting(null); }, [focused]);
  const match = useLeadMatch();
  /** the estimate of the written drawing, then its editor; a refusal is said and the person stays on the canvas */
  const makeNow = (id: string, answer?: LeadClientAnswer) => {
    const row = measurementOf(gutterData(store.db), id);
    if (!row) return;
    const r = estimateFromDrawing(store, row.m, row.elements, undefined, answer);
    if (!r.ok) return void toast.show(t(r.reason === "noClient" ? "mod.gutters.est.noClient" : r.reason === "signed" ? "mod.gutters.est.signed" : r.reason === "notHere" ? "est.tech.notHere" : "mod.gutters.est.off"), undefined, { tone: "bad" });
    const n = store.db.estimates.find((e) => e.id === r.estimateId)?.number;
    toast.show(recountedText(t, r.recounted) ?? (r.joined ? joinedSaid(t, n) : t(r.updated ? "mod.gutters.est.updated" : "mod.gutters.est.made")), r.undo);
    router.push(estimateHref(store.db, r.estimateId) as Href);
  };
  // the answer comes later: the write runs with the store of then, not of the press
  const makeRef = useRef(makeNow);
  makeRef.current = makeNow;
  useEffect(() => {
    if (!exiting) return;
    const go = () => {
      leaving.current = false;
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
    // #5314 (founder's order by the coordinator 24.12): chosen from the estimate — its draft is counted again at once; «Вернуть» takes both back
    if (exiting.chosen) {
      const { before, nd, status, said } = exiting.chosen;
      const mm = m!;
      const has = row ? estimateAction(store.db, row.m, true) : null;
      const ready = !!row && !!has && (has.kind === "update" || (has.kind === "open" && !has.signed));
      // a sent estimate is what the client has: not touched here, its own «Обновить» asks (recountsNow)
      const r = row && ready && recountsNow(store.db, row.m.id) ? estimateFromDrawing(store, row.m, row.elements) : null;
      const sent = ready && !r;
      // the drawing goes back only with its estimate: too late for the estimate — neither does, and the toast says so (#5386)
      const back = localUndo(() => {
        setNewDefaults(storeRef.current, mm.id, nd, "now");
        void saver.flush(mm, toElements(before, mm.id)).then(() => restoreStatus(storeRef.current, mm.id, status));
      });
      toast.show([(r?.ok ? recountedText(t, r.recounted) : null) ?? said ?? t(r?.ok ? "mod.gutters.open.doneEst" : "mod.gutters.open.done"), sent ? t("mod.gutters.open.sentKept") : ""].filter(Boolean).join(". "), r?.ok ? withAfter(r.undo, back) : back);
      return go();
    }
    // by itself on the way out: never with a question over the screen left — then the lead's step «Сделать смету» asks (#4841)
    const asks = row ? leadToAsk(store.db, row.m) : null;
    const unsure = !!asks && store.role !== "tech" && leadClientMatch(store.db, store.db.leads.find((l) => l.id === asks)!).act === "ask";
    if (row && !unsure && exitStep(store.db, row.m, { drawn: row.elements.some((e) => e.kind === "run"), money: money$ }) === "silent") {
      const r = estimateFromDrawing(store, row.m, row.elements);
      if (r.ok && !quietAutoUpdate(r)) {
        const n = store.db.estimates.find((e) => e.id === r.estimateId)?.number;
        toast.show(recountedText(t, r.recounted) ?? (r.joined ? joinedSaid(t, n) : t(r.updated ? "mod.gutters.est.updated" : "mod.gutters.est.madeAuto")), r.undo);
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
  // (`leaving`, the same lock as «Смета» and «‹»: it opens again when the canvas is back on the screen)
  useEffect(() => { if (focused) leaving.current = false; }, [focused]);
  // a new drawing's measurement made by its plan (planBegin.ts): the address names it once the canvas is back on the screen
  useEffect(() => { if (focused && planU) nameIt(); }, [focused, !!planU]);
  const done = async () => {
    const mm = cur.current.m;
    if (!mm || leaving.current) return;
    leaving.current = true;
    endLineRef.current(false);
    if (await save(++pass.current)) router.push(`${moduleHref("gutters", "view")}?m=${encodeURIComponent(mm.id)}&from=draw` as Href);
  };

  // on its side (founder 08.11): one strip at the bottom — the card and the toolbar as a row beside it (a column would
  // not fit the height); the grip puts the toolbar left or right of the card
  const at = place;
  const side = !flat && (at === "left" || at === "right");
  /** the toolbar beside the chip, not under it: on a side, or the phone on its side (#1630) */
  const row = side || flat;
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
  // #5523: the row over the toolbar comes with a pick and goes with it — the drawing does not move for it
  const calm = !ghost && !gripping && !on3 && !dimOpen && !planRuler.waits;
  const partRow = canDelete && calm && tool !== "view";
  /** #5523: the aim stands on the sheet: «Gutter» or «Downspout» by points. Its button is in the same row, while nothing is picked */
  const aimHere = way === "aim" && tool !== "view" && !on3 && !planRuler.waits && !waitRead && size.w > 0;
  /** …and over a photo that waits for its ruler: the same aim puts the ruler's two points (вопрос 50) */
  const rulerHere = planRuler.aiming && canSave && size.w > 0 && !dimOpen; // («Фото под чертежом» open: one panel at a time)
  aiming.current = aimHere || rulerHere;
  const aimRow = aimHere && calm && !partRow && !quickRun;
  const acts = partRow || aimRow;
  // (its height is known, so what is measured is told without it in the very same layout: «Весь рисунок» never flashes as it comes)
  const actsNow = useRef(acts);
  actsNow.current = acts;
  /** 820 / 1280: the round buttons stand at the right edge of the canvas: on the line of the row over the toolbar where there is room past the row's end, else over that row (#5523:
   *  the row of the aim is as wide as the toolbar). Counted for ALL of them, whichever are seen now, and the same with the row and without it: «Весь рисунок» coming and going must
   *  not change what «the whole» is (it would call itself back). «Повернуть на 90°» is in words only where the words stand past the row too. The drawing is kept clear of that line */
  const level = place === "bottom" || place === "top"; // the row stands in the middle, over the toolbar or alone
  const sideRoom = wide && level && lay.current.tbW > 0 ? (win.width - panelSide - lay.current.tbW) / 2 - space[3] - space[2] : 0;
  const others = 2 * (component.button.phone + space[2]);
  const turnWords = device === "desktop" && sideRoom >= textWidth(t("mod.gutters.draw.turn90"), font.size.button, 0) + component.button.glyph + space[2] + 2 * space[4] + others;
  const beside = turnWords || sideRoom >= component.button.phone + others;
  const overRow = wide && level && !beside ? sizes.hitMin + space[2] : 0;
  // (a phone: the compass stands over the toolbar while the view is turned — the turned drawing is kept clear of it too)
  const turnH = wide ? (level && lay.current.tbW > 0 ? sizes.hitMin + overRow : 0) : !flat && place === "bottom" && (normAngle(turnRad) || 0) !== 0 ? component.button.phone + space[2] : 0;
  /** over a photo the sheet is kept clear of the row too: it is always there with the aim, and the photo's lower edge — where a map's scale bar is — would stand under it (#5523) */
  // (820 / 1280: the line of the round buttons is kept clear already, and the row stands on it or under it)
  const photoRow = planShown && canSave && !planRuler.waits && !(wide && turnH) ? sizes.hitMin + space[2] : 0;
  const covers = useMemo((): Insets => {
    const L = lay.current;
    const H = size.h;
    if (!H || L.colY < 0) return { t: L.header, r: 0, b: 0, l: 0 };
    if (side) {
      const w = L.tbW + space[3];
      return { t: L.header, b: Math.max(0, H - (L.colY + Math.max(L.sumY, 0))) + photoRow, l: at === "left" ? w + ins.left : 0, r: at === "right" ? w + ins.right : 0 };
    }
    return { t: L.header, b: Math.max(0, H - L.colY) + turnH + photoRow, l: 0, r: 0 };
  }, [layN, size.h, at, side, ins.left, ins.right, turnH, photoRow]);
  coverRef.current = covers;
  useEffect(() => setClear(covers), [covers]);
  /** where the aim stands: in the middle, `aimY` down the sheet's free part — between the header and the row over the toolbar. By what is always there, not by what comes and
   *  goes (the figures, a banner, the row): the aim never jumps */
  const [aimX, aimY, rowTop] = useMemo((): [number, number, number] => {
    const bar = plateBox(STORY_CELL_FALLBACK, undefined, wide).row.h + space[3], under = side || (at === "top" && !flat) ? space[3] : bar;
    const top = ins.top + space[2] + sizes.hitMin + space[3] + (at === "top" && !flat ? bar : 0), bottom = size.h - ins.bottom - under - sizes.hitMin - space[2];
    return [Math.round((covers.l + size.w - covers.r) / 2), Math.round(top + Math.max(0, bottom - top) * dt.aimY), bottom];
  }, [covers.l, covers.r, size.w, size.h, ins.top, ins.bottom, side, at, flat, wide]);
  const aimAt = useMemo((): [number, number] => [aimX, aimY], [aimX, aimY]);
  useEffect(() => setRowY(rowTop), [rowTop]);
  useEffect(() => {
    live.aimOn.value = aimHere || rulerHere ? 1 : 0;
    live.ax.value = aimAt[0];
    live.ay.value = aimAt[1];
  }, [aimHere, rulerHere, aimAt, live]);
  // the sheet goes by itself, a little: to what the aim is held by, to the place tapped, to the line's end
  const glide = useRef<number | null>(null);
  const quietSettle = useRef(false);
  stopGlide.current = () => {
    if (glide.current === null) return;
    cancelAnimationFrame(glide.current);
    glide.current = null;
    quietSettle.current = true;
    canvas.mouse.dragEnd();
  };
  const glideTo = (p: P, ms: number, then = false) => {
    const on = aimed.current?.on;
    if (!on) return;
    stopGlide.current();
    const s = on(p), dx = aimAt[0] - s[0], dy = aimAt[1] - s[1];
    if (Math.hypot(dx, dy) < 0.75) return;
    touched.current = mine.current = true;
    const over = () => { quietSettle.current = !then; canvas.mouse.dragEnd(); };
    if (reduce) { canvas.mouse.drag(dx, dy); return over(); }
    const t0 = Date.now();
    let gone = 0;
    const step = () => {
      const q = Math.min(1, (Date.now() - t0) / ms), e = 1 - (1 - q) ** 3;
      canvas.mouse.drag(dx * (e - gone), dy * (e - gone));
      gone = e;
      if (q < 1) { glide.current = requestAnimationFrame(step); return; }
      glide.current = null;
      over();
    };
    glide.current = requestAnimationFrame(step);
  };
  useEffect(() => () => { if (glide.current !== null) cancelAnimationFrame(glide.current); }, []);
  settleAim.current = () => {
    if (quietSettle.current) { quietSettle.current = false; return; }
    if (!aiming.current) return;
    // (the view of this commit is on the screen a frame later: what the aim is held by is read then)
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const now = aimed.current, a = now?.aim;
      if (!aiming.current || restAt.current /* just finished: the sheet is free to go from that end */ || fingerDown.current || glide.current !== null || !now || !a || a.kind === "free" || cur.current.selected) return;
      glideTo(a.p, motion.durFast);
    }));
  };
  bringPen.current = (p, always) => requestAnimationFrame(() => requestAnimationFrame(() => {
    const s = aiming.current ? aimed.current?.on(p) : undefined, gap = space[3];
    if (s && (always || s[0] < covers.l + gap || s[0] > size.w - covers.r - gap || s[1] < covers.t || s[1] > size.h - covers.b)) glideTo(p, motion.durBase);
  }));
  /** a tap while the aim is on: a part under the finger is picked as ever (false); the sheet's empty place, or an end while a line is led, comes under the aim */
  aimTap.current = (h, onLabel, p) => {
    if (planRuler.waits) return rulerTap(p), true;
    const d = cur.current.drawing, end = h?.kind === "end" ? h : null;
    const toEnd = !!end && !!penNow(d, penRef.current) && endsFree(d, end);
    if (cur.current.tool === "ds" ? h?.kind === "ds" : (h && !toEnd) || onLabel) return hushNow.current(), false;
    tapped1.current = null;
    if (cur.current.selected || cur.current.pickedCorner || jointNow.current || signTap) {
      setSelected(null); setPickedCorner(null); setPickedEnd(null); setPickedJoint(null); setSignTap(null);
      lastTap.current = null;
      return true;
    }
    const v = tapRule({ tool: "view", onDs: false, lift: false, key: "", id: null, last: lastTap.current, now: Date.now(), windowMs: motion.doubleTapMs });
    lastTap.current = v.last;
    if (v.act.do === "fit") { stopGlide.current(); haptics.light(); setView(fit(d, cur.current.size, normAngle(live.r.value) || 0)); }
    else glideTo(end ? (d.runs.find((x) => x.id === end.id)![end.end ? "b" : "a"]) : p, motion.durBase, true);
    return true;
  };
  /** the photo's ruler by the aim (вопрос 50): what of the plan is under it now */
  const rulerAt = useRef<{ p: P; px: number } | null>(null);
  const onRulerAim = (x: Aimed & { p: P }) => { aimed.current = x; rulerAt.current = x; };
  const putRuler = () => {
    const now = rulerAt.current;
    if (!now) return;
    stopGlide.current();
    const r = planRuler.put(now.p, now.px);
    if (r !== "close" && r !== "off") return haptics.medium();
    haptics.warning();
    sayFor(t(r === "off" ? "mod.gutters.plan.ruler.off" : "mod.gutters.plan.ruler.closeAim"), motion.toastInfoMs);
  };
  /** the end of a found bar comes near under the aim: the photo this wide on the screen, its marks are told apart by eye */
  const holdEnd = (i: 0 | 1) => {
    const c = planRuler.check, p = c?.[i ? "b" : "a"], L = c ? Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]) : 0;
    if (!p || !(L > 0) || !view) return;
    planRuler.hold(i);
    touched.current = true;
    const k = Math.max(view.k, BAR_NEAR_PX / L), q = toInner(normAngle(live.r.value) || 0, size.w / 2, size.h / 2, aimAt[0], aimAt[1]);
    setView({ k, ox: q.x - p[0] * k, oy: q.y + p[1] * k });
  };
  /** a tap over the photo: a place comes under the aim; the first point — it is taken up again; an end of a found bar — it is put right */
  const rulerTap = (p: P) => {
    const near = (q: P) => { const on = aimed.current?.on, a = on?.(q), b = on?.(p); return !!a && !!b && Math.hypot(a[0] - b[0], a[1] - b[1]) <= sizes.hitMin / 2; };
    const { check, held } = planRuler, one = check ? null : planRuler.stands;
    if (check && held === null) return near(check.a) ? holdEnd(0) : near(check.b) ? holdEnd(1) : undefined;
    if (one && near(one)) { planRuler.lift(); return glideTo(one, motion.durBase, true); }
    glideTo(p, motion.durBase, true);
  };
  // its length typed, the line's end may be elsewhere
  const typing = useRef(false);
  useEffect(() => {
    if (quickRun) { typing.current = true; return; }
    if (typing.current && pen) bringPen.current(pen.at, true);
    typing.current = false;
  }, [quickRun]); // eslint-disable-line react-hooks/exhaustive-deps
  const onAimed = (x: Aimed) => {
    aimed.current = x;
    const w = aimWord(x.aim, { tool: tool === "ds" ? "ds" : "line", pen: !!pen, any: drawing.runs.length > 0 });
    setPointed((o) => (o === w ? o : w));
    setOnTarget(!!x.aim);
  };
  // «Прозрачность фото» open: its plate covers neither the photo's bottom nor the ruler (design-review #3557) — the view moves up by what is needed,
  // and back when the plate is closed. A photo seen bigger than the free place: only the ruler is kept in sight
  const freeH = size.h - covers.t - covers.b - space[8];
  usePeek({ side: dimOpen ? dimSide : null, band: dimOpen && freeH > 0 ? { x: -1e5, y: covers.t, w: 2e5, h: freeH } : null, view, setView, size, turn: turnRad, touched, free: true });
  const photoSide = () => {
    const at = planPtsRef.current;
    if (!view || !at.length) return null;
    const [xs, ys] = [at.map((q) => q[0]), at.map((q) => q[1])];
    const all: { a: P; b: P } = { a: [Math.min(...xs), Math.min(...ys)], b: [Math.max(...xs), Math.max(...ys)] };
    return (all.b[1] - all.a[1]) * view.k <= freeH - DIM_ROOM && !turnRad ? all : rulerNow ? { a: rulerNow.a, b: rulerNow.b } : null;
  };
  // a photo just put under this canvas: the view takes it in, as at the opening — before `whole` below is counted
  // (a ruler's length moves nothing on the screen: usePlanRuler.tsx)
  const planScale = planU?.scale ? JSON.stringify([planU.photoId, traced(planU) ? planU.corners : planU.scale]) : null;
  const planSeen = useRef<string | null>(null);
  if (planScale !== planSeen.current) { planSeen.current = planScale; if (planScale) touched.current = false; }
  /** #4750: the view is away from the whole drawing — «Весь рисунок» shows; near it (a few px) it does not */
  // counted at the turn the canvas stands at (a turned canvas has its own whole-drawing view, `fitTurned`); the plan's sheet and the bars'
  // cover are part of what «the whole» is — they are in the deps (`planU`, `showPlan`, the compass' place comes with `fit`)
  const whole = useMemo(() => (size.w > 0 && size.h > 0 ? frameView({ view, touched: touched.current, drawing, settled, fit: (d) => fit(d, size, turnRad) }) : null), [view, size, drawing, settled, fit, turnRad, planU, showPlan, covers]); // eslint-disable-line react-hooks/exhaustive-deps
  const away = !!whole?.away;
  useEffect(() => {
    // (the view became somebody's in this very commit — `usePeek` brought a side near on an untouched canvas: `whole` was counted before that)
    if (m && whole && whole.view !== view && !(touched.current && view)) setView(whole.view);
  }, [m, whole, view]);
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
  const lookWord = lookFits && !side;
  // the row goes with what it was opened over: another tool or pick, the volume, a window, the ruler, the toolbar's other place
  useEffect(() => setFold(null), [tool, on3, newSheet, at, wide, flat, win.width, planRuler.waits, waitRead]);
  useEffect(() => setFold((x) => (foldStands(x, !!selected) ? x : null)), [selected]);
  // the tools show what is chosen (#1274): the gutter's profile, the downspout's kind
  const open = openOf(drawing);
  const lineIcon = runOpen(runFor(ch, story, newDef)).includes("profile") ? ("xsOpen" as const) : PROFILE_ICON[(runFor(ch, story, newDef).profile as GutterProfile)] ?? "channel";
  const dsIcon = (() => { const a = dsFor(ch, newDef); return dsOpen(a).includes("kind") ? ("downspout" as const) : dsKindOf(a.shape, a.dsStyle).icon; })(); // never a chain: «Новые» do not carry it
  const newWhat = (k: "line" | "ds") => t(k === "line" ? "mod.gutters.draw.line" : "mod.gutters.draw.downspout").toLowerCase();
  const kindIs = (k: "line" | "ds", kind: string) => t("mod.gutters.draw.foldNew", { what: newWhat(k), kind: kind.replace(/\s+/g, " ") });
  /** the kinds of the new ones as the window «Для новых …» offers them, written by its own rules (`patchRun` / `patchDs`); a drawn «Euro» is offered to no one (#5538) */
  const kindsOf = (k: "line" | "ds") => {
    const pickKind = (is: (x: NewDefaults) => boolean, write: (x: NewDefaults) => NewDefaults, word: string) => {
      foldUp();
      const r = kindChosen({ def: newDef, draft: newDraft }, is, write);
      if (!r) return;
      setNewDef(r.def);
      setNewDraft(r.draft); // the open column shows it
      sayFor(kindIs(k, word), motion.longPressMs * 3, word.replace(/\s+/g, " "));
    };
    if (k === "line") {
      return ch.offer.profiles.filter((p) => OFFERED_PROFILES.includes(p)).map((p) => {
        const word = t(`mod.gutters.attr.p.${p}`);
        const is = (x: NewDefaults) => { const run = runFor(ch, story, x); return !runOpen(run).includes("profile") && run.profile === p; };
        return { key: p, icon: PROFILE_ICON[p], word, selected: is(newDef), onPress: () => pickKind(is, (x) => patchRun(ch, x, { profile: p }), word) };
      });
    }
    const kindNow = (y: NewDefaults) => { const ds = dsFor(ch, y); return dsKindOf(ds.shape, ds.dsStyle); };
    return dsKindsFor(ch.offer.dsStyles, kindNow(newDef)).map((x) => {
      const word = t(`mod.gutters.attr.kind.${x.key}`);
      const is = (y: NewDefaults) => !dsOpen(dsFor(ch, y)).includes("kind") && kindNow(y).key === x.key;
      return { key: x.key, icon: x.icon, word, selected: is(newDef), onPress: () => pickKind(is, (y) => patchDs(ch, y, dsKindPatch(x)), word) };
    });
  };
  const foldRow: ToolbarFold | null = !fold || waitRead ? null
    : fold === "story" ? {
      at: "story",
      head: { icon: "close", label: t("mod.gutters.draw.foldClose"), onPress: foldUp },
      options: ([1, 2, 3, 4] as const).map((n) => ({ key: `story-${n}`, word: t("mod.gutters.draw.storyShort", { n }), bar: c.drawing.story[n - 1]!, label: t("mod.gutters.draw.storyRun", { n }), selected: storyShown.n === n, onPress: () => { foldUp(); if (n !== storyShown.n) toStory(n); } })),
      onClose: foldUp,
    }
    : {
      at: fold === "line" && way === "aim" ? "aim" : fold,
      head: { icon: "sliders", word: t("mod.gutters.draw.foldSet"), label: t("mod.gutters.draw.foldSetA11y", { what: newWhat(fold) }), onPress: () => { foldUp(); hush(); openNew(fold); } },
      options: kindsOf(fold),
      onClose: foldUp,
    };
  /** what is said under the figures before any hint: what the open row chooses, else the words of the moment */
  const plateWords = !foldRow ? said : fold === "story" ? t(storyShown.say, { n: storyShown.n }) : kindIs(fold!, foldRow.options.find((o) => o.selected)?.word ?? t("mod.gutters.open.sheetTitle"));
  /** the row over a toolbar that stands by itself in the middle (820 / 1280, at the bottom) is as wide as it: one pair of edges */
  const twin = !row && !grow && level && lay.current.tbW > 0;
  const tip = { below: at === "top", sayEnd: side && at === "right" };
  const toolCells: ToolCell[] = [
    { id: "view", testID: "draw-tool-view", icon: "eye", label: t("mod.gutters.draw.look"), a11y: t("mod.gutters.draw.lookA11y"), word: lookWord, say: lookWord || !lookSaid ? undefined : t("mod.gutters.draw.look"), selected: tool === "view", onPress: lookPress, ...tip },
    (() => {
      const on = tool === "line" && way === "aim", label = t("mod.gutters.trace.tool");
      return { id: "aim", testID: "draw-tool-aim", icon: "aim", label, a11y: on ? t("mod.gutters.draw.toolAgain", { tool: label }) : undefined, say: undefined /* its button says what it does, and the tip would lie on it */, selected: on, opens: on && !closed, disabled: closed, onPress: () => toolPress("line", "aim"), ...tip } satisfies ToolCell;
    })(),
    ...(["line", "ds"] as const).map((k): ToolCell => {
      const label = t(k === "line" ? "mod.gutters.draw.line" : "mod.gutters.draw.downspout");
      const on = tool === k && (k === "ds" || way === "hand");
      return { id: k, testID: `draw-tool-${k}`, icon: k === "line" ? "pencil" : dsIcon, label, a11y: on ? t("mod.gutters.draw.toolAgain", { tool: label }) : undefined, say: (tipDue && drawing.runs.length) || (k === "ds" && way === "aim") ? undefined : t(k === "line" ? "mod.gutters.draw.drawing" : "mod.gutters.draw.placing"), selected: on, opens: on && !closed, disabled: closed, onPress: () => (k === "line" ? toolPress(k, "hand") : toolPress(k)), ...tip };
    }),
    { id: "story", testID: "draw-story", body: t("mod.gutters.draw.storyShort", { n: storyShown.n }), bar: c.drawing.story[storyShown.n - 1], label: t("mod.gutters.draw.storyCell"), a11y: t(storyShown.say, { n: storyShown.n }), opens: true, onPress: () => unfold("story"), ...tip },
    { id: "undo", testID: "draw-undo", icon: "undo", label: t("mod.gutters.draw.undo"), onPress: doUndo, disabled: !canUndo, off: !canUndo, ...tip },
    // «Вперёд» beside «Назад» (founder 09.11): «Ещё» is gone — how it was measured and the toolbar's place open from the accuracy mark at the top
    { id: "redo", testID: "draw-redo", icon: "redo", label: t("mod.gutters.draw.redoShort"), onPress: doRedo, disabled: !canRedo, off: !canRedo, ...tip },
  ];
  // (none while the picture waits for its ruler: any stroke is the ruler, #3557)
  const bar = planRuler.waits ? null : (
    // #4615 design-review: while the measurement is read nothing on the toolbar works — it looks off (DS §7 «Недоступно»), as the panel under a window
    <Toolbar
      testID="draw-toolbar"
      accessibilityLabel={t("mod.gutters.draw.tools")}
      cells={toolCells}
      end={wide ? grip : null}
      fold={foldRow}
      row={!side}
      stretch={grow}
      held={gripping}
      covered={gripping || (!wide && (!!newSheet || sheet))}
      // the carried plate's frame counts the wide cells (#4794), as they stand natural
      onCell={(id, len) => { if (id === "view" && lookWord) lookW.current = len; if (id === "story" && !grow && !side) storyW.current = len; }}
      pointerEvents={waitRead ? "none" : "auto"}
      aria-disabled={waitRead || undefined}
      accessibilityState={waitRead ? { disabled: true } : undefined}
      onLayout={onLay("tbW", (l) => l.width)}
      style={{ opacity: waitRead ? component.dimOpacity : 1, alignSelf: grow ? "stretch" : undefined, flexShrink: 0, transform: [{ translateX: gripAt[0] }, { translateY: gripAt[1] }] }}
    />
  );
  /** a phone shows no grip (#5523): the plate itself is held and taken to another edge; held still — the cell says its name, as before */
  const tools = bar && !wide ? <GestureDetector gesture={holdPan}><View collapsable={false} testID="draw-tools-hold" style={{ alignSelf: grow ? "stretch" : undefined, flexShrink: 0 }}>{bar}</View></GestureDetector> : bar;
  // the summary chip: the parts are the engine's (rule 8) from the drawing as it is when the finger rests — not on every frame of a drag
  const calmDrawing = useDeferredValue(seenTold);
  const parts = useMemo(() => (calmDrawing.runs.length ? computeGutterParts(toMeasurement(calmDrawing, { method: rules.corner }), rules.over).parts : []), [calmDrawing, rules]);
  // «Дальше: водостоки» goes when «Водосток» is picked (the user is doing it) — but only once the window of a double tap is over (#1563 PR B):
  // the row going away at once moved the whole toolbar down by its height under the finger, and the second of two taps on the tool landed
  // on the canvas
  const summary0 = summaryOf(seenTold, parts, (tool === "ds" && !toolFresh) || !!ghost, rules.over.dsPerStory === false);
  // the hint and the totals are for a drawing that is saved. What is picked is not written here (#5546, founder 30.12: «внизу где-то писать, это не нужно»)
  const summary = canSave ? summary0 : null;
  // spec 79 (#3449): the drawing's checks from the drawing as it was when the finger last left the canvas (С7: a drag or a line being
  // drawn changes nothing — code review 79-2 №1: a deferred value is recounted DURING a gesture) — never a popup (§5.2, #1856).
  // While nothing at all drains (no downspout yet) «Дальше: downspout» already says it: «Нет downspout» is not said twice (review №2/№6)
  const runPerDsFt = useMemo(() => readRules(settings).runPerDsFt, [settings]);
  // #4028: from the drawing as the finger left it (spec 79 С7), and the ones marked «Оставить так» left out (`shortChains`)
  // (the line led by the aim is not over: nothing is lacking on it yet)
  const short = useMemo(() => (canSave && autoDs ? shortChains(settled, autoDs.spacingIn).filter((x) => !x.runIds.some((id) => ledRuns.has(id))) : []), [canSave, autoDs, settled, ledRuns]);
  // #5149: a line short of downspouts is said once — by the banner over the canvas while the program puts them, else here (the same key)
  const settledTold = useMemo(() => atStorey(settled, planKept), [settled, planKept]);
  const hints = useMemo(() => { const said = new Set(short.map((c) => c.key)); return saidHints(shownHints(settled, runPerDsFt, rules.over), settled, settledTold).filter((h) => !said.has(h.key) && !h.runIds.some((id) => ledRuns.has(id))); }, [settled, settledTold, runPerDsFt, short, rules, ledRuns]);
  const keptHints = useMemo(() => drawingChecks(settled, runPerDsFt, true), [settled, runPerDsFt]);
  // the settled drawing's parts: only the no-price banner's role rule (`variantNoPrice`) reads them — «Проверить» has no price item (#4790)
  const settledParts = useMemo(() => (settledTold.runs.length ? computeGutterParts(toMeasurement(settledTold, { method: rules.corner }), rules.over).parts : []), [settledTold, rules]);
  const checksN = hints.length;
  // #4221 «Поставить downspout»: the picked gutter's chain has «Воды больше» (not kept) — the plate under it
  // #4874 (rule 33: the fix next to the finding): «Нет downspout — воде некуда уйти» too — its row on «Проверка чертежа» picks the chain's gutter
  // and shows the place, the plate under it «Поставить downspout» puts them as the company's rule wants (the same `loadChain`, one «Назад»)
  // #5149: «Не хватает downspout» puts them too; «Воде далеко до слива» moves the one that stands badly («Передвинуть downspout»)
  const fixOf = (d: Drawing, h: DrawingHint): Drawing => {
    const r = readRules(settings);
    return followHouse(d, fixHint(d, h, { spacingIn: r.runPerDsFt * 12, edgeIn: r.dsEdgeIn, attrs: dsFor(cur.current.ch, cur.current.newDef), ch: cur.current.ch, newId: () => Crypto.randomUUID() }));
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
    // from the window of the gutter or of its end: what it changed before stays, it closes, the toast has «Вернуть» — as the face's side (DS §7.3)
    if (winRef.current) saveWin();
    setEndSheet(null);
    setSheet(false);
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
  /** #5546: the row of the picked gutter's window and of its end's — «Поставить downspout» / «Передвинуть downspout» (it was a plate under the pick) */
  const fixRow = loadable ? { label: fixLabel, icon: loadable.code === "far_ds" ? dsIcon : ("plus" as const), onPress: loadNow } : undefined;
  /** «?» of the window (rule 33): where I am · what for · what to do · where it is set (the prices — not a technician's) */
  const toPrices = store.role === "tech" ? undefined : { href: moduleHref("gutters", "prices") as Href, label: t("mod.gutters.view.helpTo") };
  const winHelp = !sel || kindPage ? undefined : { body: t("a" in sel ? "mod.gutters.tg.help.run" : sel.outletOnly ? "mod.gutters.tg.help.outlet" : "mod.gutters.tg.help.ds"), to: toPrices };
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
      ) : "a" in sel ? <RunAttrsView key={sel.id} photoLen={"a" in sel ? Math.round(drawnLengthIn(sel) * runK(sel, planKept)) : undefined} runs={told.runs} began={(winDraft ? atStorey(winDraft.drawing, planKept) : told).runs.find((r) => r.id === sel.id)} onOld={onOld} onGuard={onGuard} help={wide ? winHelp : undefined} scope={canSave ? t("mod.gutters.win.onlyRun") : undefined} ends={ends.map((r) => ({ end: r.end, label: t("mod.gutters.win.end", { s: r.side }), onPress: () => openEnd(sel.id, r.end) }))} onFlip={canSave ? () => flipNow(sel.id) : undefined} fix={fixRow} title={wide ? selTitle : undefined} no={nos.run.get(sel.id)} run={sel} onAttrs={onRunAttrs} onLength={onLength} ch={ch} lenUnit={lenUnit} onLenUnit={setLenUnit} onKind={() => setKindPage(true)} /> : <DsAttrsView key={sel.id} onOld={onDsOld} help={wide ? winHelp : undefined} scope={canSave && !sel.outletOnly && !sel.chain ? t("mod.gutters.win.onlyDs") : undefined} rulesOver={rules.over} title={wide ? selTitle : undefined} onRun={dsOnRun} onMore={dsBrief === sel.id ? () => setDsBrief(null) : undefined} ds={sel} onAttrs={onDsAttrs} ch={ch} run={drawing.runs.find((r) => r.id === sel.runId)?.attrs} onKind={() => setKindPage(true)} onOutlet={canSave && dsBrief !== sel.id ? () => outletNow(sel.id) : undefined} nowhere={outletNowhere(drawing, sel)} below={splashBelow(drawing, sel, nos.run)} />}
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
  const showChecks = canSave && !planRuler.waits && !gripping && !ghost && checksN > 0;
  // the window of what is picked for a screen reader: the canvas is no button (#4793); a finger opens it by two taps
  const openSelWindow = () => {
    if (pickedSign) { setSelected(pickedSign.id); return setSheet(true); }
    if (pickedC) return setCornerSheet(pickedC.id);
    if (capPicked && pickedEnd) return setEndSheet({ id: pickedEnd.id, end: pickedEnd.end });
    setDsBrief(null);
    setSheet(true);
  };
  /** the plate: the figures of the drawing — also on a phone on its side (#4819: the only way to the review there) */
  const showPlate = !!summary && !gripping && !planRuler.waits;
  const summaryA11y = !summary ? "" : summary.kind === "nextDs" ? t("mod.gutters.draw.openViewA11y", { g: summary.gutterFt }) : t("mod.gutters.draw.summaryA11y", { g: summary.gutterFt, d: summary.dsCount, p: summary.pipeFt });
  // #818 (founder 12.11: «не понимаю, как тянуть край»), #5546: once per opening of the canvas, when a part is first picked — any part, any tool, on the grid
  // and over a photo — one line says how it is moved and opened (the bubble the tools' hints use: it never replaces a toast with «Отменить», rule 5)
  // #4238: not while the length window of a gutter just drawn is open (or going on to the gutter's whole window, «Ещё свойства ›») — under
  // it the bubble is unseen, and the window's «Применить» with a typed length took it away with its commit before it was ever seen; it comes
  // once the window is closed
  const movedHint = useRef(false);
  useEffect(() => {
    if (movedHint.current || !canSave || !(selected || pickedCorner) || quickRun || moreAfter.current || sheet || (fresh && fresh === selected)) return; // (a downspout just put: its window comes)
    movedHint.current = !aiming.current;
    setHint(aiming.current ? "aim" : "move");
  }, [selected, pickedCorner, canSave, quickRun, sheet, fresh]); // eslint-disable-line react-hooks/exhaustive-deps
  // «Смотреть»: nothing is picked while it is on (#5546) — so the bin has nothing to take either
  useEffect(() => {
    if (tool !== "view" || !(selected || pickedCorner || signTap)) return;
    setSelected(null);
    setSignTap(null);
    setPickedCorner(null);
  }, [tool, selected, pickedCorner, signTap]);
  // «Просмотр. Чтобы менять…», «Чтобы рисовать…» are an answer to a touch: they go by themselves
  useEffect(() => {
    if (hint !== "view" && hint !== "draw") return;
    const id = setTimeout(() => setHint((x) => (x === hint ? null : x)), motion.toastInfoMs);
    return () => clearTimeout(id);
  }, [hint]);
  // the last gutter is gone: an empty canvas is for drawing (#5521)
  useEffect(() => {
    if (!settled.runs.length) setTool((x) => (x === "view" ? "line" : x));
  }, [settled]);
  // a mouse draws «мышью», not «пальцем» (#2195 п.3): the pointer of the web page, a phone and a tablet app are fingers
  const aimHint = !aimHere || partRow ? null
    : tool === "ds" ? (hint === "ds" && !onTarget ? t("mod.gutters.trace.hint.ds") : null)
    : drawing.runs.length ? null
    : t(`mod.gutters.trace.hint.${pen ? "next" : "first"}${planShown ? "Photo" : ""}`);
  const hintText = aimHint ? aimHint : aimHere && hint === "ds" ? null : planRuler.check && planRuler.held === null ? null : planRuler.waits ? t(planRuler.held !== null ? "mod.gutters.plan.check.move" : planRuler.second ? "mod.gutters.plan.ruler.hint2" : planRuler.ready ? "mod.gutters.plan.ruler.hint" : store.online ? "mod.gutters.plan.loading" : "mod.gutters.plan.loadingOffline") : traced(planU) && !drawing.runs.length ? t(fine ? "mod.gutters.plan.ruler.next" : "mod.gutters.plan.ruler.nextHold") : hint && (!planShown || hint === "move" || hint === "aim" || hint === "hold" || hint === "draw" || hint === "view") ? t(`mod.gutters.draw.hint.${hint === "view" && closed ? "viewClosed" : hint === "aim" && wide ? "aimWide" : hint}`)
    // an empty drawing with «Gutter» on: how the first line is drawn, until it is there
    : tool === "line" && !drawing.runs.length && !planU && !flat ? t(fine ? "mod.gutters.draw.hint.lineMouse" : "mod.gutters.draw.hint.line") : null;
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
  const shortShown = !!(short.length && shortRun && !planRuler.waits && !gripping && !ghost && !shortQuiet);
  const refill = () => {
    const o = cur.current.autoDs;
    const s0 = short[0];
    if (!o || !s0) return;
    // put back as the rule wants: one step of «Назад», no second pass of the automatic downspouts (`placed`)
    // every short chain at once (code-reviewer #1576: with two short the button fixed only the first, the warning stayed)
    commit(followHouse(cur.current.drawing, refillChain(cur.current.drawing, short.flatMap((c) => c.runIds), { ...o, attrs: dsFor(cur.current.ch, cur.current.newDef), ch: cur.current.ch, newId: () => Crypto.randomUUID() })), cur.current.drawing, true);
  };

  /** the parts of the plan under and over the volume: they keep their place and size (the plan's fit and «План» stand on them), unseen, out of reach
   *  of a finger, the keys and a screen reader (#5399: the toolbar stuck to the top still took presses) */
  const away3 = on3 ? { pointerEvents: "none" as const, "aria-hidden": true, accessibilityElementsHidden: true, importantForAccessibility: "no-hide-descendants" as const, ...(Platform.OS === "web" ? ({ inert: true } as object) : {}) } : { pointerEvents: "box-none" as const };
  /** the figures and «Проверить N» — ONE plate under the client's name (#5523; #4750): a tap on the figures opens «Просмотр замера», on «Проверить N» — the checks */
  const sumPlate = (showPlate || showChecks) && !gripping ? (
    <View {...away3} {...(foldRow ? { pointerEvents: "none" as const } : {})} style={{ alignItems: "flex-start", opacity: on3 ? 0 : 1 }}>
    {/* #4750 (variant Г, DS §19а): ONE plate — the figures (gutter ft · downspout ft) and «Проверить N» in the same row; a tap on the figures
        opens «Просмотр замера» (the hint «Дальше» — the downspout tool), on «Проверить N» — the checks */}
    <SummaryPlate
      testID={showPlate ? "draw-summary" : undefined}
      // the figures open the review (`done()`: the drawing is written first); #4819: also with no downspout yet
      // (the «＋ downspout» cell next to the figures is the tool's own zone) and on a phone on its side
      onPress={showPlate && canSave && inStore ? () => void done() : undefined}
      label={summaryA11y}
      then={showPlate && summary.kind === "nextDs" && !pen /* the line is still led */ ? { children: <View testID="draw-next" style={{ flexDirection: "row", alignItems: "center", gap: space[1] }}><Icon name="plus" s={sizes.iconSm} color={c.ink} /><Icon name={dsIcon} s={sizes.iconSm} color={c.ink} /></View>, onPress: () => pick("ds"), label: t("mod.gutters.check.ds_loadPut"), testID: "draw-next-press" } : undefined}
      alert={showChecks ? { text: t("mod.gutters.check.row", { n: checksN }), onPress: () => setChecksOpen(true), testID: "draw-checks" } : undefined}
    >
      {showPlate ? <DrawLegend runs={told.runs} pipeFt={summary.kind === "total" ? summary.pipeFt : undefined} lineIcon={lineIcon} dsIcon={dsIcon} /> : null}
    </SummaryPlate>
    </View>
  ) : null;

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
  const ghostBox = { w: size.w, h: size.h, top: ins.top + space[8] + space[6] };
  /** the drawn layers reach past the canvas when it may turn (#2988): its corners are never empty */
  const pad = size.w > 0 ? turnPad(size.w, size.h) : 0;
  const planNode = planOn && planU && planUri && size.w > 0 ? <UnderlayLayer key="plan" live={live} size={size} pad={pad} uri={planUri} onSeen={planPhoto.onSeen} underlay={planU} opacity={planDim} testID="draw-plan" /> : null;
  // once for a pick: what is taken or drawn meanwhile does not bring the outline a second time (#5546)
  useEffect(() => { if (lifted || ghost) setFlash(0); }, [lifted, ghost]);
  const flashOf = flash && !lifted && !ghost ? pickShape(scene, selected, pickedCorner, pickedSign) : null;
  /** the free canvas on the screen: less the header, the panel and the tools; the compass with 3D, and «whole drawing» under it, stand inside */
  const open2 = { l: covers.l + space[2], t: covers.t + space[2], r: size.w - covers.r - space[2], b: size.h - covers.b - space[2] }; // (the column on 820/1280 stands beside the canvas, not over it)
  const isTurned = (normAngle(turnRad) || 0) !== 0;
  const readyD = dt.readyR + dt.readyR; // the ring of a finger that stood, across
  const floats = drawing.runs.length > 0 && !!view && size.w > 0 && lay.current.header > 0 && !on3 && !gripping && !dimOpen && (wide || away || isTurned);
  const floatR = ins.right + space[3] + (side && at === "right" ? lay.current.tbW + space[3] : 0);
  const floatB = side ? ins.bottom + space[3] + (sumH ? sumH + space[2] : 0) : wide ? barOnly + overRow + (sizes.hitMin - component.button.phone) / 2 : barH + space[2];
  // the toast stands over the toolbar, its row and the round buttons over them (#5523: the figures are under the client's name, nothing has to step aside)
  const toastB = (wide && !side ? barOnly + overRow : barH) + (floats && !side && floatSize.h ? floatSize.h + space[2] : 0);
  useEffect(() => {
    setFooterInset(toastB);
    return () => setFooterInset(0);
  }, [toastB]);
  /** the words of the canvas keep clear of them */
  const compassBox = floats && floatSize.w ? { l: size.w - floatR - floatSize.w, t: size.h - floatB - floatSize.h, r: size.w - floatR, b: size.h - floatB } : null;
  /** #5546: the point in the hand — over a photo, under a finger, the loupe shows where it will stand */
  const inHand = view && size.w && (lifted || ghost) ? pointInHand(drawing, dragRef.current && "before" in dragRef.current ? dragRef.current.before : drawing, lifted, ghost) : null;
  const handPx = inHand && view ? toScreen(view, inHand) : null;
  const handLoupe = handPx && planNode && handAt.current && !planRuler.waits
    ? { at: handPx, on: outerPt(handPx), by: loupeBy(outerPt(handPx), outerPt(handAt.current), dt.loupe / 2, sizes.hitMin / 2 + dt.loupeGap, open2, compassBox) }
    : null;
  /** the number of the gutter whose end holds the point */
  const endOwner = (p: P) => nos.run.get(drawing.runs.find((r) => r.id !== (lifted && "id" in lifted ? lifted.id : "") && [r.a, r.b].some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) <= 1.5))?.id ?? "") ?? "";
  /** what the magnet's word may not lie on: the words of the drawing, the live length, the finger, the loupe, the compass */
  const wordsBy = (): FlagBox[] => {
    const f = handAt.current && outerPt(handAt.current), r = sizes.hitMin / 2, R = dt.loupe / 2;
    const len = gAo && gBo && ghostChip.w ? ghostChipAt(gAo, gBo, ghostChip, ghostBox, dt.labelGap + dt.runWSel) : null;
    return [
      ...(scene?.labels ?? []).map((l) => { const [x, y] = outerPt([l.x, l.y]); return { l: x - l.w / 2, t: y - l.h / 2, r: x + l.w / 2, b: y + l.h / 2 }; }),
      ...(len ? [{ l: len.left, t: len.top, r: len.left + ghostChip.w, b: len.top + ghostChip.h }] : []),
      ...(f ? [{ l: f[0] - r, t: f[1] - r, r: f[0] + r, b: f[1] + r }] : []),
      ...(handLoupe ? [{ l: handLoupe.by[0] - R, t: handLoupe.by[1] - R, r: handLoupe.by[0] + R, b: handLoupe.by[1] + R }] : []),
      ...(compassBox ? [compassBox] : []),
    ];
  };
  /** #5546: what the flag of the downspout in the hand says and where it may stand */
  const flag = (() => {
    const s = lifted?.kind === "ds" ? told.downspouts.find((x) => x.id === lifted.id) : undefined, run = s && told.runs.find((x) => x.id === s.runId);
    if (!s || !run || !view || !size.w) return null;
    const L = runLengthIn(run), on = (q: P) => outerPt(toScreen(view, q)), a = on(run.a), b = on(run.b), k = L ? s.atIn / L : 0;
    const way = flagWay(a, b, s.atIn, L), len = way.near.map((x) => fmtLen(x, ch.lenFormat));
    const name = s.outletOnly ? t("mod.gutters.outlet.no", { n: nos.outlet.get(s.id) ?? 1 }) : t("mod.gutters.ds", { n: nos.ds.get(s.id) ?? 1 });
    const from = dragRef.current?.kind === "ds" ? dragRef.current.before.downspouts.find((x) => x.id === s.id)?.runId : undefined;
    return {
      at: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k] as const,
      free: open2,
      not: compassBox,
      name: from !== undefined && from !== s.runId ? `${name} · ${t("mod.gutters.outlet.splashOn", { n: nos.run.get(s.runId) ?? "" })}` : name,
      far: [`${way.arrows[0]} ${len[0]}`, `${len[1]} ${way.arrows[1]}`] as const,
    };
  })();
  // #4094 (founder, #4092): the window of a line never moves the drawing — the view before it opened is the view after it closed.
  // The shift of #4068 (spec 33 П41) is gone: a vertical line never fits above the window, and the person lost the place they were at
  const gBo = gB ? outerPt(gB) : null;
  // no line and no plan yet: «Обвести по фото» stands beside «Как рисовать» — the row of «⋯», the same step (#3557)
  const planStart = canSave && m && !planU?.scale ? <PlanStart onPress={() => onWho("plan")} /> : undefined;
  const rulerSeen = planNode ? rulerNow : null;
  const pipe3 = on3 ? Math.round(pipeFeet(settledParts, rules.over.dsPerStory === false)) : 0;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }} testID="draw-screen" onStartShouldSetResponderCapture={() => { mine.current = touched.current; touched.current = true; return false; }}>
      {/* no edge swipe back on the canvas (founder 09.11): drawing from the left edge left the screen */}
      <Stack.Screen options={{ gestureEnabled: false, fullScreenGestureEnabled: false }} />
      {/* the drawing under everything */}
      <View ref={canvasBox} collapsable={false} {...away3} {...(foldRow ? { pointerEvents: "none" as const } : {})} onLayout={() => canvasBox.current?.measureInWindow((x: number, y: number) => { canvasAt.current = [x, y]; })} style={{ position: "absolute", left: 0, right: panelSide, top: 0, bottom: 0, opacity: on3 ? 0 : 1 /* the photo and the drawing are not painted under the house (#5478) */ }}>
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
              {rulerSeen && view ? <RulerLine a={toScreen(view, rulerSeen.a)} b={toScreen(view, rulerSeen.b)} red={planRuler.open} w={size.w} h={size.h} pad={pad} /> : null}
              {scene ? <SvgPainter overPhoto={!!planNode} scene={scene} w={size.w} h={size.h} pad={pad} turnDeg={-labelTurnDeg(turnRad)} testID="draw-svg" /> : null}
              {joint && view ? (() => {
                // the joint «Добавить угол» put in a gutter: the same ring as round a picked corner
                const [x, y] = toScreen(view, joint), z = drawSign.zone, side2 = z + z;
                return <View testID="draw-joint" pointerEvents="none" style={{ position: "absolute", left: x - z, top: y - z, width: side2, height: side2, borderRadius: radius.badge, borderWidth: drawSign.ring, borderColor: c.drawing.node, transform: [{ rotate: `${labelTurnDeg(turnRad)}deg` }] }} />;
              })() : null}
              {flashOf ? <PickFlash key={flash} onOver={() => setFlash(0)} of={flashOf} w={size.w} h={size.h} pad={pad} turnDeg={-labelTurnDeg(turnRad)} /> : null}
              {gA && gB && !planRuler.waits ? (
                <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0 }}>
                  <Svg width={size.w} height={size.h}>
                    {planNode ? <Line x1={gA[0]} y1={gA[1]} x2={gB[0]} y2={gB[1]} stroke={c.bg} strokeWidth={dt.penW + 2 * dt.edgeW} strokeLinecap="round" /> : null}
                    <Line testID="draw-led" x1={gA[0]} y1={gA[1]} x2={gB[0]} y2={gB[1]} stroke={c.drawing.story[story - 1]} strokeWidth={dt.penW} strokeLinecap="round" />
                  </Svg>
                </View>
              ) : null}
            </View>
          </GestureDetector>
        </CanvasView>
      </View>

      {aimHere && view ? (
        <AimLayer
          live={live} size={size} at={aimAt} drawing={seen} tool={tool === "ds" ? "ds" : "line"} pen={pen} story={story} photo={planShown} rest={restAt} down={fingerDown}
          fmt={(n) => fmtLen(Math.round(n * storeyK(planKept, pen?.story ?? story)), ch.lenFormat)}
          onAim={onAimed}
          onType={aimRow ? typeSide : undefined}
        />
      ) : null}
      {rulerHere && view ? <RulerAim live={live} size={size} at={aimAt} from={planRuler.stands} ends={planRuler.held === null ? planRuler.check : null} onAim={onRulerAim} /> : null}
      {/* the house in volume (#5149): over the canvas, under the header; the column on the right stays */}
      {on3 ? (
        <HouseView
          drawing={settledTold} rules={elbowRules} canvasTurn={turnRad} reset={reset3} onMoved={setMoved3}
          size={size} top={lay.current.header + space[2] + component.button.phone} edge={{ l: ins.left + space[3], r: ins.right + space[3], b: ins.bottom + space[3] }}
          nos={nos} lenFormat={ch.lenFormat} dsLen={dsLenText}
          legend={
            <SummaryPlate testID="draw-3d-legend" label={t("mod.gutters.draw.summaryA11y", { g: newFeet(settledTold), d: nos.ds.size, p: pipe3 })}>
              <DrawLegend runs={settledTold.runs} pipeFt={settled.downspouts.length ? pipe3 : undefined} lineIcon={lineIcon} dsIcon={dsIcon} />
            </SummaryPlate>
          }
        />
      ) : null}
      {/* a touch may change the drawing now (#5521): the yellow frame round the canvas, off in «Смотреть» */}
      {tools && tool !== "view" && !aimHere && !on3 ? <View testID="draw-frame" pointerEvents="none" style={{ position: "absolute", left: ins.left, top: ins.top, right: ins.right + panelSide, bottom: ins.bottom, borderWidth: dt.modeW, borderColor: c.acc, borderRadius: ins.bottom ? radius.card : 0 }}>
          {/* yellow on the light paper is 1.2 : 1 — the chosen thing's dark edge (`accEdge`) runs along it inside */}
          {themeName === "light" ? <View testID="draw-frame-edge" style={{ flex: 1, borderWidth: component.hairline, borderColor: c.accEdge }} /> : null}
        </View> : null}
      {/* top, ONE row (#1274, founder 12.11: «шапка — в одну строку»): back · the name (a lead, an address, «Привязать»; «Замер» before it is saved)
          · a small mark when the drawing is only on the phone (no cloud when all is saved) · fit · photos · «⋯» · «Готово»; a module that is off or
          past the trial says it under the row before the work starts */}
      <View pointerEvents="box-none" onLayout={onLay("header", (l) => l.y + l.height)} style={{ paddingTop: ins.top + space[2], paddingLeft: ins.left + space[3], paddingRight: ins.right + space[3] + panelSide, gap: space[2], zIndex: foldRow && at === "top" ? z.dragged : undefined }}>
        {/* an open row of the toolbar stuck to the top: the rest of the header waits under `FoldScrim` */}
        <View pointerEvents={foldRow ? "none" : "box-none"} style={{ gap: space[2] }}>
        <RowView style={{ alignItems: "center", gap: space[1] }}>
          <View testID="draw-back"><IconButton icon="chevronLeft" label={t("mod.title")} onPress={back} /></View>
          <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: space[1] }}>
            {!canSave || (planRuler.waits && head.kind === "link") ? (
              <T v="heading" w="semibold">{t("mod.gutters.draw.title")}</T>
            ) : head.kind !== "link" ? (
              // #4095 (spec 33 П45, draw/headTitle.ts): a lead — its name; a client's address — the street, the city, else the client's
              // name; never an empty pin
              <View testID={head.kind === "lead" ? "draw-lead" : "draw-place"} style={{ flexShrink: 1, minWidth: 0 }}>
                <Button label={head.label} accessibilityLabel={t(`mod.gutters.draw.head.${head.say}`, { name: head.sub ? `${head.label}, ${head.sub}` : head.label })} variant="over" size="phone" shrink lines={head.sub ?? ""} onPress={() => router.push(head.href as never)} />
              </View>
            ) : inStore ? (
              <View testID="draw-to-lead" style={{ flexShrink: 1, minWidth: 0 }}>
                {/* in the name's own place and size (#5523): one phrase in two small lines; read aloud whole */}
                <Button label={t("mod.gutters.draw.toLead")} lines={t("mod.gutters.draw.toLead2")} accessibilityLabel={t("mod.gutters.draw.toLeadFull")} variant="outline" size="phone" shrink onPress={() => setLinkSheet(true)} />
              </View>
            ) : (
              <T v="heading" w="semibold">{t("mod.gutters.draw.title")}</T>
            )}
          </View>
          {m ? (
            <View ref={whoRef} collapsable={false} testID="draw-who">
              <IconButton icon="more" label={t("mod.gutters.draw.whoMenu")} onPress={() => { planRuler.hush(); dropSheetTimer(); /* the window of a downspout just put does not open over the menu */ whoRef.current?.measureInWindow((x: number, y: number, w: number, h: number) => setWhoAt({ x, y, w, h })); }} />
            </View>
          ) : null}
          {inStore && !planRuler.waits ? (
            // the header's buttons are one height (DS §19а: «высота кнопки 36»; founder 16.11, #1752: «Готово другого размера»)
            // while a window is open its «Сохранить» is the one accent (rule 2, DS §7.3): «Готово» steps back to secondary (#3090 п.3). Not hidden:
            // on 820/1280 the column's window is open whenever something is picked, and «Готово» is the way to the view (hiding it, 97907f3, broke that)
            estMain ? (
              <View testID={`draw-estimate-${estNow.kind === "open" && estNow.signed ? "signed" : estNow.kind}`}>
                {/* one word on every width (rule 34; design-review №2: «Сделать смету» left «Kev…» of the name at 390); no icon — the
                    client's name stays whole at 390 (e2e 4111 С6, 4129 С2: «Смета» is narrower than «Готово» was) */}
                <Button label={t("mod.gutters.draw.est")} accessibilityLabel={t(estNow.kind === "make" ? "mod.gutters.est.make" : estNow.kind === "update" ? "mod.gutters.est.update" : "mod.gutters.est.open")} variant={winShown || acts /* a part is picked: what is done now is in its row (#5523) */ ? "secondary" : "primary"} size="bar" oneLine style={{ minWidth: savedW }} saved={savedNow ? t(store.online ? "mod.gutters.draw.savedDone" : "mod.gutters.draw.saved") : undefined} onPress={() => void leaveBy(() => {}, true)} />
              </View>
            ) : (
              <View testID="draw-done"><Button label={t("mod.gutters.view.done")} variant={winShown || acts || !drawing.runs.length /* nothing drawn yet: the canvas is what to do */ ? "secondary" : "primary"} size="bar" oneLine style={{ minWidth: savedW }} saved={savedNow ? t(store.online ? "mod.gutters.draw.savedDone" : "mod.gutters.draw.saved") : undefined} onPress={() => void done()} /></View>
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
          <View {...away3} style={{ opacity: on3 ? 0 : 1 }}>
          <Banner
            tone="warn"
            compact
            testID="draw-ds-short"
            // #4035, #5562: one row — the title (two lines where it does not fit), «Добавить» and the «✕» = «Оставить так»; which gutter and how many are said (`hint`), not shown
            title={short.length > 1 ? t("mod.gutters.draw.dsShort.titleMany", { n: short.length }) : t("mod.gutters.draw.dsShort.title")}
            // «водостоков 0 из 1», not «стоит 0» (read as a price); the story only when there is more than one, in full (design-reviewer #1570)
            hint={t("mod.gutters.draw.dsShort.hint", {
              run: new Set(settled.runs.map((r) => storyOf(r.attrs.story))).size > 1
                ? t("mod.gutters.draw.dsShort.runStory", { len: lenWord(shortRun), n: storyOf(shortRun.attrs.story) })
                : t("mod.gutters.draw.dsShort.run", { len: lenWord(shortRun) }),
              need: short[0]!.need,
              have: short[0]!.have,
            })}
            action={{ label: short.length > 1 ? t("mod.gutters.draw.dsShort.actionMany") : t("mod.gutters.draw.dsShort.action"), onPress: refill }}
            dismiss={{ label: t("mod.gutters.check.ok"), onPress: keepShort }}
          />
          </View>
        ) : null}
        {/* #5314: what the client has not chosen — one line; away while a line is drawn; «Не хватает downspout» wins (one banner, DS Б9) */}
        {canSave && !flat && anyOpen(open) && !planRuler.waits && !shortShown && !markShown(mark) && !gripping && !ghost ? (
          <Banner tone="info" compact testID="draw-open" title={openShort(t, open)} hint={openList(t, open)} action={{ label: t("mod.gutters.open.choose"), onPress: () => setOpenSheet(true) }} />
        ) : null}
        </View>
        {at === "top" && !flat ? null : sumPlate}
        {/* the toolbar stuck to the top (founder 09.11): under the header; the plate under it, so that its coming and going never moves the toolbar */}
        {at === "top" && !flat ? <View {...away3} style={{ alignItems: grow ? "stretch" : "center", opacity: on3 ? 0 : 1 }}>{tools}</View> : null}
        {at === "top" && !flat ? sumPlate : null}
      </View>

      {waitRead && waitShown ? (
        // #4615: a measurement opened by its address before the company's data came — not read yet, so nothing is drawn on it (the read
        // would put its own drawing over the strokes, silently); the card takes the touches. Without the network — when it loads (DS §13.2)
        <View style={{ position: "absolute", left: space[6] + covers.l, right: space[6] + panelSide + covers.r, top: covers.t + space[2], bottom: covers.b + space[2], alignItems: "center", justifyContent: "center" }} testID="draw-loading">
          <Empty icon="clock" title={t(store.online ? "mod.gutters.draw.loading" : "mod.gutters.draw.loadingOffline")} hint={store.online ? undefined : t("mod.gutters.draw.loadingOfflineHint")} />
        </View>
      ) : !drawing.runs.length && !ghost && !wide && !waitRead && !planShown && !aimHere ? (
        <View pointerEvents="box-none" style={{ position: "absolute", left: space[6] + covers.l, right: space[6] + panelSide + covers.r, top: covers.t + space[2], bottom: covers.b + space[2], alignItems: "center", justifyContent: "center" }} testID="draw-empty">
          {/* «Как рисовать» (founder 18.11, #2186): the four steps while the canvas is empty; every touch goes through to the canvas.
              Between the header and the bottom column (#2195 п.5: on its side the card ran over the toolbar); a phone on its side —
              the steps in two columns, so the card fits the low canvas */}
          <EmptyHelp lineIcon={lineIcon} dsIcon={dsIcon} device={helpDev} hand cols={flat ? 2 : 1} action={flat ? undefined : planStart} />
        </View>
      ) : null}
      {/* the live length beside the line being drawn (founder 09.11, #689), not at the top of the screen */}
      {gA && gB && !planRuler.waits ? (
        <View
          pointerEvents="none"
          testID="draw-ghost-len"
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout;
            if (width !== ghostChip.w || height !== ghostChip.h) setGhostChip({ w: width, h: height });
          }}
          style={{ position: "absolute", opacity: ghostChip.w ? 1 : 0, ...ghostChipAt(gAo!, gBo!, ghostChip, ghostBox, dt.labelGap + dt.runWSel) }}
        >
          <View style={{ paddingVertical: space[1], paddingHorizontal: space[2], borderRadius: radius.badge, backgroundColor: c.ov, borderWidth: component.hairline, borderColor: c.bd }}><T v="caption" w="semibold">{fmtLen(Math.round(ghostLen * storeyK(planKept, story)), ch.lenFormat)}</T></View>
        </View>
      ) : null}

      {/* the finger stood long enough: it draws from here (#5707) */}
      {ready && !ghost && !lifted ? <View testID="draw-ready" pointerEvents="none" style={{ position: "absolute", left: ready[0] - dt.readyR, top: ready[1] - dt.readyR, width: readyD, height: readyD, borderRadius: dt.readyR, borderWidth: dt.edgeW, borderColor: c.bg }}>
          <View style={{ flex: 1, borderRadius: dt.readyR, borderWidth: dt.ringW, borderColor: c.drawing.story[story - 1] }} />
        </View> : null}
      {/* by the point in the hand (#5546): the photo there, larger; the angle, or the end that holds it (#818) */}
      {handLoupe ? <HandLoupe {...handLoupe} of={loupeOf} /> : null}
      {swing && view ? <MagnetWord from={outerPt(toScreen(view, swing.a))} at={outerPt(toScreen(view, swing.b))} word={swing.held === "end" ? t("mod.gutters.draw.magnetEnd", { n: endOwner(swing.b) }) : `${swing.deg}°`} held={!!swing.held} free={open2} taken={wordsBy()} /> : null}

      {/* the words of the canvas — one place for all of them, always the same: under the header at the left, clear of the round buttons and of the finger; no touch
          lands on them and they take no room of the drawing (#5546, the founder's prototype) */}
      {/* one line of words at a time (review of PR 1 №9): what was just chosen or said, else the hint; the figures over it are never covered */}
      {!gripping && !dimOpen && !on3 && covers.t > 0 && (plateWords || (hintText && !planRuler.asking && !handLoupe && !flag)) ? (
        <View testID="draw-hint" pointerEvents="none" style={{ position: "absolute", top: covers.t + space[2], left: (at === "left" && side ? covers.l : ins.left) + space[3], right: ins.right + space[3] + panelSide, alignItems: "flex-start" }}>
          <View testID={plateWords ? "plate-say" : undefined} accessibilityLiveRegion="polite" style={{ paddingVertical: space[1], paddingHorizontal: space[2], borderRadius: radius.card, backgroundColor: c.ov, borderWidth: component.hairline, borderColor: c.bd }}>
            <T v="caption" w="semibold">{plateWords || hintText}</T>
            {!plateWords && planRuler.ready && !planRuler.second && !planRuler.check ? <T v="caption" tone="mut">{t("mod.gutters.plan.ruler.eg")}</T> : null}
          </View>
        </View>
      ) : null}

      {/* what is picked, for a screen reader only (#5546: nothing is written on the screen about it): said as it is picked, «activate» opens its window */}
      {selText && !on3 ? (
        <View testID="draw-selected" pointerEvents="none" accessible role="status" accessibilityLiveRegion="polite" accessibilityLabel={selText} accessibilityActions={canSave ? [{ name: "activate" }] : undefined} onAccessibilityAction={openSelWindow} style={{ position: "absolute", left: ins.left, top: ins.top, width: component.hairline, height: component.hairline, overflow: "hidden" }}>
          <T v="caption">{selText}</T>
        </View>
      ) : null}

      {/* a downspout or an outlet in the hand: its flag (#5546) */}
      {flag ? <DsFlag {...flag} /> : null}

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
            ...dropFrame(dropAt, plate(), { w: win.width, h: win.height, l: ins.left, r: ins.right, b: ins.bottom, panelSide, headerBottom: lay.current.header - (at === "top" && !flat ? plate().row.h + space[2] : 0), flat, stretch: !wide && !flat }),
          }}
        />
      ) : null}
      <View
        {...away3}
        // its top is where the drawing ends (#1667, «вписать»); its height is the toast's lane above it (#1819)
        onLayout={(e) => {
          onLay("colY", (l) => l.y + (actsNow.current && !row ? sizes.hitMin : 0))(e);
          setBarH(Math.round(e.nativeEvent.layout.height));
          setBarOnly(Math.round(e.nativeEvent.layout.height) - (actsNow.current && !row ? sizes.hitMin : 0));
        }}
        style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingLeft: ins.left + space[3], paddingRight: ins.right + space[3] + panelSide, paddingBottom: ins.bottom + space[3], gap: space[2], opacity: on3 ? 0 : 1, zIndex: foldRow && at !== "top" ? z.dragged : undefined }}
      >
        {/* the toolbar keeps its place (#1630): below the chip and the hints when at the bottom; beside them, at its own edge, when on a side
            or when the phone lies on its side — the chip coming and going never moves it under the finger */}
        <View pointerEvents="box-none" style={row ? { flexDirection: "row", alignItems: "flex-end", gap: space[2] } : { gap: space[2] }}>
        {row && toolsFirst ? tools : null}
        <View
          testID="draw-chips-block"
          pointerEvents={foldRow ? "none" : "box-none"}
          onLayout={(e) => {
            onLay("sumY", (l) => l.y + (actsNow.current && row ? sizes.hitMin : 0))(e);
            setSumH(Math.round(e.nativeEvent.layout.height));
          }}
          style={[row ? { flex: 1, alignItems: toolsFirst ? "flex-end" : "flex-start", gap: space[2] } : { gap: space[2] }]}
        >
        {(flat || (aimHere && !wide)) && !drawing.runs.length && !ghost && !pen ? planStart : null}
        {/* the cloud refused the photo: it is on this device only — said here, it is in no strip of photos (#1441) */}
        {planFile?.upload && planU && canSave && !gripping ? (
          <View style={{ alignSelf: "center", paddingVertical: space[2], paddingHorizontal: space[3], borderRadius: plateR, backgroundColor: c.ov, borderWidth: component.hairline, borderColor: c.bd }}>
          <StatusNote testID="draw-plan-upload" tone="warn" action={retryable(planFile) ? { label: t("photoUp.retry"), testID: "draw-plan-upload-retry", onPress: () => { const u = retryPhoto(store, planFile.id); if (u) toast.show(store.online ? t("photoUp.retried") : t("offline.queued"), u); } } : { label: t("mod.gutters.plan.other"), testID: "draw-plan-upload-other", onPress: planSource.pick }}>
            {t("mod.gutters.plan.err.sent")}
          </StatusNote>
          </View>
        ) : null}
        {dimOpen && planU && canSave ? <PhotoDim opacity={planDim} uri={planUri} seen={!!planNode && !planRuler.waits} onLive={setDimLive} onKeep={keepDim} onReplace={() => { setDimOpen(false); setDimSide(null); planSource.pick(); }} onRemove={planOff} onClose={() => { setDimOpen(false); setDimSide(null); }} /> : null}
        {/* the photo's ruler: its points by the aim, or the ends of a found bar to be looked at (вопрос 50) */}
        {rulerHere && planRuler.check && planRuler.held === null ? <RulerCheck {...planRuler.check} half={flat} of={loupeOf} onEnd={holdEnd} onSelf={planRuler.self} onYes={planRuler.yes} /> : rulerHere ? (
          <AimRow
            width={wide ? component.modalW : undefined}
            word={t("mod.gutters.trace.point")}
            widest={t("mod.gutters.trace.point")}
            off={false}
            onPoint={putRuler}
            back={planRuler.held !== null ? { label: t("common.cancel"), onPress: () => void planRuler.back() } : planRuler.second ? { label: t("common.back"), onPress: () => { const p = planRuler.back(); if (p) glideTo(p, motion.durBase, true); } } : undefined}
          />
        ) : null}
        {/* what can be done with what is picked (#5523) */}
        {aimRow ? (
          <AimRow
            width={twin ? lay.current.tbW : undefined}
            tight={row}
            word={t(`mod.gutters.trace.${pointed}`)}
            widest={t("mod.gutters.trace.point")}
            room={twin ? lay.current.tbW : win.width - panelSide - ins.left - ins.right - 2 * space[3] - (row ? lay.current.tbW + space[2] : 0)}
            off={pointed === "there" || pointed === "taken" || (pointed === "ds" && !onTarget)}
            onPoint={() => void putPoint()}
            onEnd={tool === "line" && pen?.from ? () => endLine() : undefined}
          />
        ) : null}
        {partRow ? (
          <ActionRow
            width={twin ? lay.current.tbW : undefined}
            tight={row}
            // 820 / 1280: the length is in the column beside — one place to edit it
            onLength={canSave && !wide && sel && "a" in sel && !capPicked ? () => setLenEdit(sel.id) : undefined}
            onCorner={canSave && sel && "a" in sel && !capPicked ? () => addCorner(sel.id) : undefined}
            phone={!wide}
            room={twin ? lay.current.tbW : win.width - panelSide - ins.left - ins.right - 2 * space[3] - (row ? lay.current.tbW + space[2] : 0)}
            onGoOn={canSave && endPicked && endsFree(drawing, endPicked) ? () => goOn(endPicked.id, endPicked.end) : undefined}
            onDelete={doDelete}
            deleteWord={pickedC || joint ? t("mod.gutters.draw.cornerSplitShort") : capPicked ? t("mod.gutters.draw.capDelete") : undefined}
          />
        ) : null}
        </View>
        {row && !toolsFirst ? tools : null}
        </View>
        {/* at the bottom the toolbar is the lowest, at the very edge (#1630): the chip and the hints above it come and go without moving
            it — a toolbar that jumps under the finger sends the next tap to the canvas (a downspout put by a double tap on «Водосток») */}
        {row || at === "top" ? null : <View pointerEvents="box-none" style={{ alignItems: grow ? "stretch" : "center" }}>{tools}</View>}
      </View>

      {/* #5149: the way back from the volume — the corner under the header; «Исходный вид» beside it once the house was turned */}
      {on3 && lay.current.header > 0 ? (
        <View pointerEvents="box-none" style={{ position: "absolute", top: lay.current.header + space[2], right: ins.right + space[3] + panelSide, flexDirection: "row", gap: space[2] }}>
          {moved3 ? <View testID="draw-3d-reset"><IconButton icon="refresh" label={t("mod.gutters.three.reset")} onPress={() => setReset3((n) => n + 1)} /></View> : null}
          <View testID="draw-3d-toggle"><Button variant="over" label={t("mod.gutters.three.back")} accessibilityLabel={t("mod.gutters.three.backLong")} onPress={() => { setMoved3(false); setWant3(false); }} /></View>
        </View>
      ) : null}
      {/* #5523: at the bottom right, near the thumb, and only when there is something to press: the compass (#4101) — while the view is turned, a press is north up
          again (two fingers turn a phone's drawing: founder 31.12 «нужна ли она, если я могу это руками делать»); the turn by 90° (#4161) — 820 / 1280, where there is
          a mouse; «Весь рисунок» (#4750) — while the view is away from the whole drawing */}
      {floats ? (
        <View
          testID="draw-float"
          pointerEvents={foldRow ? "none" : "box-none"}
          onLayout={(e) => { const w = Math.round(e.nativeEvent.layout.width), hh = Math.round(e.nativeEvent.layout.height); setFloatSize((o) => (o.w === w && o.h === hh ? o : { w, h: hh })); }}
          style={{
            position: "absolute", flexDirection: "row", alignItems: "center", gap: space[2],
            right: floatR + panelSide,
            bottom: floatB,
          }}
        >
          {isTurned ? (
            <View testID="draw-north"><IconButton icon="compass" iconTurn={live.r} label={t("mod.gutters.draw.northUp")} accessibilityValue={{ text: t("mod.gutters.draw.turnTop", { side: t(`mod.gutters.draw.side.${sideUp(turnRad)}`) }) }} onPress={turnNorth} /></View>
          ) : null}
          {wide ? (
            <View testID="draw-turn">{turnWords ? <Button variant="over" icon="refresh" label={t("mod.gutters.draw.turn90")} onPress={turnNext} /> : <IconButton icon="refresh" label={t("mod.gutters.draw.turn90")} onPress={turnNext} />}</View>
          ) : null}
          {away ? <View testID="draw-fit"><IconButton icon="expand" label={t("mod.gutters.draw.fit")} onPress={() => { if (!size.w) return; wordsKept.current = null; /* each word finds its best place anew: a length that had no room outside goes back there */ setView(fit(drawing, size, turnRad)); }} /></View> : null}
        </View>
      ) : null}
      {/* 820/1280: the panel on the right (what is picked, or how to pick); 390: the sheet from «Свойства» */}
      {/* (while a picture waits for its ruler — nothing but the picture and what to do, #3557) */}
      {wide && !planRuler.waits ? (
        // the length window of a new gutter (it goes away on «Отменить») stands over the column: the column dims and takes no
        // touch until it closes — one place to edit the length (design-review #3066 №13)
        <View testID="draw-panel" pointerEvents={quick || waitRead ? "none" : "auto"} accessibilityElementsHidden={!!quick || waitRead} importantForAccessibility={quick || waitRead ? "no-hide-descendants" : "auto"} style={{ opacity: quick || waitRead ? component.dimOpacity : 1, position: "absolute", right: ins.right + space[3], top: ins.top + space[2], bottom: ins.bottom + space[3], width: component.panelW, padding: space[3], borderRadius: radius.card, backgroundColor: c.ov, borderWidth: component.hairline, borderColor: c.bd, gap: space[2] }}>
          {on3 ? (
            // the drawing is only looked at there: an open window stands under it as it was — with what is typed and not yet taken — and is back with the plan
            <View style={{ flex: 1, gap: space[4] }}>
              {mPhotos}
              <View testID="draw-panel-3d" style={{ flex: 1, justifyContent: "center" }}>
                <T tone="mut" center>{t("mod.gutters.three.panel")}</T>
              </View>
            </View>
          ) : null}
          <View testID="draw-panel-plan" style={on3 ? { display: "none" } : { flex: 1, gap: space[2] }}>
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
          ) : on3 ? null : (
            <View style={{ flex: 1, gap: space[4] }}>
              {mPhotos}
              {!drawing.runs.length && !ghost && !planShown ? (
                // #2195 п.4 (design review of #2186): from 820 an empty canvas stays clean — «Как рисовать» stands in the panel,
                // where the properties will be (as Freeform keeps its canvas empty); after the first line — the panel's own words
                // at the top of the panel, as the properties will stand (an inspector reads from the top; design review of #2195 п.4)
                <View testID="draw-panel-empty" style={{ flex: 1, justifyContent: "flex-start" }}>
                  <EmptyHelp lineIcon={lineIcon} dsIcon={dsIcon} device={helpDev} bare action={planStart} />
                </View>
              ) : (
                <View testID="draw-panel-empty" style={{ flex: 1, justifyContent: "center" }}>
                  <T tone="mut" center>{t(closed ? "mod.gutters.draw.hint.viewClosed" : tool === "view" ? "mod.gutters.draw.hint.view" : "mod.gutters.attr.none")}</T>
                </View>
              )}
            </View>
          )}
          </View>
        </View>
      ) : null}
      {foldRow ? <FoldScrim onClose={foldUp} label={t("mod.gutters.draw.foldClose")} /> : null}
      <Sheet
        title={kindPage ? kindTitle : selTitle}
        help={winHelp}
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
        ch={ch}
        onStart={(nd) => { setNewDef(nd); setAsking(false); }}
        onClose={() => { setAsking(false); back(); }}
      />
      <OpenChoicesSheet
        visible={openSheet && canSave && anyOpen(open)}
        drawing={drawing}
        ch={ch}
        onClose={() => { setOpenSheet(false); if (fromDoc) back(); }}
        onPick={(a) => {
          const before = cur.current.drawing;
          const ndBefore = cur.current.newDef;
          const next = chooseOpen(before, a, ch);
          if (next === before) return false;
          setOpenSheet(false);
          const said = chosenText(t, chosenOf(before, next));
          const status = (m && measurementOf(gutterData(storeRef.current.db), m.id)?.m.status) || "draft";
          commit(next);
          // the next ones drawn take the choice too
          setNewDef((x) => chooseInDefaults(x, a, ch));
          // opened from the estimate or the order: back there, the draft counted again at once (no «Обновить смету»)
          if (fromDoc) { void leaveBy(() => { lift(); if (router.canGoBack()) router.back(); else router.replace("/estimates" as Href); }, undefined, { before, nd: ndBefore, status, said }); return true; }
          toast.show(said ?? t("mod.gutters.open.done"), localUndo(() => { commit(before, cur.current.drawing, true); setNewDef(ndBefore); }));
          return true;
        }}
      />
      {match.sheet}
      {m ? <LinkSheet visible={linkSheet} onClose={() => setLinkSheet(false)} measurementId={m.id} linked={linked} /> : null}
      <ChecksSheet
        visible={checksOpen}
        canPut={fixable}
        hints={hints}
        kept={keptHints}
        drawing={told}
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
            toEdit();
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
          if (h.runIds[0]) { toEdit(); setSelected(h.runIds[0]); if (fixable(h)) dsAfterChecks.current = h.runIds[0]; } // its window with «Поставить downspout» after the sheet (rule 33)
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
      <Menu visible={!!whoAt} anchor={whoAt} items={whoItems} onSelect={onWho} onClose={() => setWhoAt(null)} foot={canSave ? t("mod.gutters.draw.selfSaved") : undefined} whole />
      <InputWindow visible={canSave && !!editRun} onClose={() => setLenEdit(null)} scroll={false}>
        {editRun ? <QuickLength key={editRun.id} fmt={lenUnit ?? ch.lenFormat} onUnit={setLenUnit} run={editRun} start={runLengthIn(editRun)} onLength={(n) => commit(typeLength(cur.current.drawing, planKept, editRun.id, n))} onDone={() => setLenEdit(null)} onCancel={() => setLenEdit(null)} /> : null}
      </InputWindow>
      {planRuler.window}
      {/* «Ещё свойства ›» (spec 72 С3): the gutter's whole window opens once the length window has gone — never two at once (#743) */}
      <InputWindow visible={canSave && !!quick} onClose={cancelQuick} scroll={false} onExited={() => { const id = moreAfter.current; moreAfter.current = null; if (id) { setSelected(id); setSheet(true); } }}>
        {quick ? <QuickLength fmt={lenUnit ?? ch.lenFormat} onUnit={setLenUnit} run={quick} onLength={(n) => commit(typeLength(cur.current.drawing, planKept, quick.id, n))} onDone={() => setQuickRun(null)} onCancel={cancelQuick} onTyped={(n) => { quickTyped.current = n; }} onMore={() => { moreAfter.current = quick.id; setQuickRun(null); }} /> : null}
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
            fix={selected === endSheet.id ? fixRow : undefined}
          />
        ) : null}
      </Sheet>
      {/* half the screen on the phone (#3071, design review №8): the corner on the canvas stays in view while its kind changes; pulled up — all of it */}
      <Sheet
        title={cornerTitle}
        help={{ body: t("mod.gutters.tg.help.corner"), to: toPrices }}
        visible={canSave && !!corner}
        onClose={() => { discardWin(); setCornerSheet(null); }}
        height="medium"
        dirty={winEdited}
        onSave={() => { saveWin(); setCornerSheet(null); }}
        footer={<WinButtons onClose={() => { discardWin(); setCornerSheet(null); }} onSave={() => { saveWin(); setCornerSheet(null); }} dirty={winEdited} />}
      >
        {corner ? (
          <CornerSheet
            d={told}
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
              {/* the photo under the drawing — one more layer (a photo that waits for its ruler is always seen) */}
              {planU?.scale && !planRuler.waits ? <View testID="draw-plan-show"><ToggleRow label={t("mod.gutters.plan.show")} value={showPlan} onChange={setShowPlan} /></View> : null}
              <View testID="draw-layers-hint"><T v="caption" tone="mut">{t("mod.gutters.draw.layersHint")}</T></View>
            </View>
          ) : null}
        </View>
      </Sheet>
      {planSource.node}
      <Sheet visible={helpOpen} onClose={() => setHelpOpen(false)} title={help.q}><T v="body">{help.text}</T></Sheet>
      <Sheet visible={!wide && photoSheet && !!mPhotos} onClose={() => setPhotoSheet(false)}>
        {mPhotos}
      </Sheet>
      {winAsk}
    </View>
  );
}
