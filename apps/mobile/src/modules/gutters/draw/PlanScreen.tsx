/**
 * «Выпрямить лист» — the sheet's four corners on the photo, its paper and how it lies (spec 83 §5.1 п.2, §7 С1/С7/С8; DS §19а «Чертёж по фото»;
 * #3557 83-1б-2 B). A full-screen step (not a sheet: dragging a handle inside a sheet fights the sheet's swipe): «‹ Холст», «?», «⋯ → Сбросить углы»;
 * the photo in the column with the margin of half a touch zone (the handle at the sheet's edge is on screen whole), `caption` hint over it, under it
 * «Формат бумаги» (the nearest offered, «Предложено по пропорции листа») and «Книжный · Альбомный»; the one main step «Далее».
 * On top — what the picture is (`kind`): «Скриншот» (straight already: no handles, no paper, «Далее» at once — `shotSheet` sets the corners so that nothing is
 * stretched) or «Фото листа» (the corners and the paper); offered by the picture's proportion, a plan opened for a change — as it was set.
 * Errors — the way out next to them (rule 33): corners out of order → «Сбросить углы» beside the words, never a wrong sheet; the photo did not open →
 * «Выбрать фото». «Далее» sets the plan on the measurement: the photo (a file of the measurement) and its underlay in their own queue ops.
 * Leaving with moved corners asks «Выйти без сохранения?» (nothing here to save, DS Б3).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Image, useWindowDimensions, View } from "react-native";
import Svg, { Polygon } from "react-native-svg";
import { router, useIsFocused, useLocalSearchParams, type Href } from "expo-router";
import { useStripHold } from "@/ui/stripHold";
import * as Crypto from "expo-crypto";
import { drawing, size, space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { Banner } from "@/ui/banner";
import { Segmented } from "@/ui/controls";
import { SelectField } from "@/ui/selectField";
import { T } from "@/ui/primitives";
import { EditorScreen } from "@/ui/templates/EditorScreen";
import { moduleHref } from "../../registry";
import { addPhoto, gutterData, removePhoto, setUnderlay, UNDERLAY_TOO_BIG } from "../data";
import { liveUri } from "@/features/photoUri";
import { underlayFits, underlayFromJson } from "../canvas/underlay";
import { PAPERS, type Paper } from "../canvas/underlay";
import { cornersError, defaultCorners, dragCorner, guessKind, isShot, nudgeCorner, offered, PAPER_LIST, shotSheet, type Corners, type PlanKind } from "../canvas/planCorners";
import { PlanHandle } from "./PlanHandle";
import { getPlanDraft, setPlanDraft } from "./planDraft";
import { pickPlanPhoto } from "./planPick";

const MARGIN = size.hitMin / 2;
const CORNER_KEYS = ["tl", "tr", "br", "bl"] as const;

export default function PlanScreen() {
  useStripHold(useIsFocused(), "hide"); // #5358: the plan's corners are set on the picture — the app's top strip waits
  const { m } = useLocalSearchParams<{ m?: string }>();
  const { t } = useI18n();
  const { c } = useTheme();
  const store = useStore();
  const win = useWindowDimensions();
  const draftIn = getPlanDraft(m);
  // «Изменить углы и масштаб» of a plan that is set (Слои → Чертёж): no new photo — the plan's own, its corners and paper as kept
  const own = !draftIn && m ? gutterData(store.db).measurements.find((x) => x.id === m)?.underlay : undefined;
  const ownUri = own ? liveUri((store.db.files ?? []).find((f) => f.id === own.photoId)?.uri) : undefined;
  const [uri, setUri] = useState<string | undefined>(draftIn?.uri ?? ownUri);
  const [aspect, setAspect] = useState<number | null>(null); // the photo's width / height; null — not read yet
  const [broken, setBroken] = useState(false);
  const [corners, setCorners] = useState<Corners>(() => (own ? (own.corners.map((p) => [...p]) as Corners) : defaultCorners()));
  const [paper, setPaper] = useState<Paper | null>(own?.paper ?? null); // the person's own choice; null — what is offered
  const [landscape, setLandscape] = useState<boolean | null>(own ? own.landscape : null);
  const [picked, setPicked] = useState<PlanKind | null>(null); // the person's own choice of what the picture is; null — what is offered
  const [asked, setAsked] = useState(false); // «Далее» was pressed with a wrong sheet
  const [dirty, setDirty] = useState(false);
  const [width, setWidth] = useState(0);
  const grab = useRef<{ i: number; start: [number, number] } | null>(null);
  const draw = `${moduleHref("gutters", "draw")}?m=${encodeURIComponent(m ?? "")}`;
  const back = () => (router.canGoBack() ? router.back() : router.replace(draw as Href));

  // the photo's size: the frame is the photo's own shape
  useEffect(() => {
    if (!uri) return;
    setBroken(false);
    Image.getSize(uri, (w, h) => (w > 0 && h > 0 ? setAspect(w / h) : setBroken(true)), () => setBroken(true));
  }, [uri]);
  // no photo (a reload lost it, or the screen opened by its address): back to the canvas
  useEffect(() => {
    if (!uri) router.replace(draw as Href);
  }, [uri, draw]);

  const offer = useMemo(() => offered(corners, aspect ?? 1), [corners, aspect]);
  const shownPaper: Paper = paper ?? offer?.paper ?? "letter";
  const shownLandscape = landscape ?? offer?.landscape ?? false;
  // what the picture is: the person's choice, else a plan as it was set, else by the picture's proportion
  const kind: PlanKind = picked ?? (aspect === null ? "sheet" : own ? (isShot(own, aspect) ? "shot" : "sheet") : guessKind(aspect));
  const shot = kind === "shot" && aspect !== null ? shotSheet(aspect) : null;
  const error = shot ? null : cornersError(corners);

  const boxW = Math.max(0, Math.min(width - 2 * MARGIN, aspect ? (win.height * 0.55) * aspect : 0));
  const boxH = aspect ? boxW / aspect : 0;
  const px = (p: [number, number]): [number, number] => [MARGIN + p[0] * boxW, MARGIN + p[1] * boxH];

  const drag = (i: number) => (dx: number, dy: number, phase: "start" | "move" | "end") => {
    if (phase === "start") {
      grab.current = { i, start: [corners[i]![0] * boxW, corners[i]![1] * boxH] };
      return;
    }
    const g = grab.current;
    if (!g || g.i !== i) return;
    setCorners((cur) => dragCorner(cur, i, g.start, [0, 0], [dx, dy], { w: boxW, h: boxH }));
    setDirty(true);
    setAsked(false);
    if (phase === "end") grab.current = null;
  };
  const nudge = (i: number) => (dx: number, dy: number, big: boolean) => {
    setCorners((cur) => nudgeCorner(cur, i, dx, dy, big));
    setDirty(true);
    setAsked(false);
  };
  const reset = () => {
    setCorners(defaultCorners());
    setPaper(null);
    setLandscape(null);
    setDirty(false);
    setAsked(false);
  };
  const chooseKind = (k: PlanKind) => {
    if (k === kind) return;
    // a screenshot's corners are not the corners of a sheet: the handles start where they always do
    if (k === "sheet" && own && aspect !== null && isShot({ corners, paper: shownPaper, landscape: shownLandscape }, aspect)) reset();
    setPicked(k);
    setDirty(true);
    setAsked(false);
  };
  const choose = async () => {
    const next = await pickPlanPhoto("library");
    if (!next || !m) return;
    setPlanDraft({ measurementId: m, uri: next });
    setUri(next);
    setPicked(null);
    setFailed(false);
    going.current = false;
    reset();
  };
  const [failed, setFailed] = useState(false); // the plan could not be set (a sheet the server would refuse): the words and the way out beside them (rule 33)
  const going = useRef(false); // a second press while the first is being done adds no second photo
  const next = () => {
    if (!uri || !m || broken || aspect === null || going.current) return;
    if (error) return setAsked(true);
    going.current = true;
    const sheet = shot ?? { corners, paper: shownPaper, landscape: shownLandscape };
    const fail = () => {
      going.current = false;
      setFailed(true);
    };
    if (own) {
      // the corners changed: the scale's points were on the old sheet — it is set again on the next step
      const r = setUnderlay(store, m, { ...own, ...sheet, scale: null });
      // null here is «nothing changed» (the same corners and paper again): the step goes on; only a sheet too big is a failure
      if (r === UNDERLAY_TOO_BIG) return fail();
    } else {
      const id = Crypto.randomUUID();
      const u = { photoId: id, ...sheet, scale: null };
      // said BEFORE the photo is added: a photo left with no plan is a file nobody sees
      const v = underlayFromJson(u);
      if (!v || !underlayFits(v)) return fail();
      addPhoto(store, { id, measurementId: m, uri, at: new Date().toISOString() });
      const r = setUnderlay(store, m, u);
      if (r === UNDERLAY_TOO_BIG || r === null) {
        removePhoto(store, id);
        return fail();
      }
    }
    setPlanDraft(null);
    setDirty(false);
    router.replace(`${moduleHref("gutters", "scale")}?m=${encodeURIComponent(m)}` as Href);
  };

  const poly = corners.map((p) => px(p).join(",")).join(" ");
  const papers = PAPER_LIST.map((k) => ({ key: k, label: `${t(`mod.gutters.plan.paper.${k}`)} · ${PAPERS[k][0]}×${PAPERS[k][1]}″` }));
  return (
    <EditorScreen
      testID="plan-straighten"
      title={t("mod.gutters.plan.straight.title")}
      save={{ label: t("mod.gutters.plan.next"), onPress: next, testID: "plan-next" }}
      more={shot ? undefined : [{ key: "reset", label: t("mod.gutters.plan.reset"), icon: "undo" }]}
      onMore={(k) => k === "reset" && reset()}
      dirty={dirty}
      back={back}
    >
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ gap: space[3] }}>
        {!broken && aspect !== null ? (
          <Segmented
            label={t("mod.gutters.plan.kind")}
            value={kind}
            onChange={chooseKind}
            items={[{ key: "shot", label: t("mod.gutters.plan.kind.shot") }, { key: "sheet", label: t("mod.gutters.plan.kind.sheet") }]}
            radio
            testID="plan-kind"
          />
        ) : null}
        <T v="caption" tone="mut">{t(shot ? "mod.gutters.plan.kind.shotHint" : "mod.gutters.plan.straight.hint")}</T>
        {broken ? (
          <View testID="plan-broken"><Banner tone="warn" title={t("mod.gutters.plan.err.open")} action={{ label: t("mod.gutters.plan.err.pick"), onPress: () => void choose() }} /></View>
        ) : uri && aspect !== null && boxW > 0 ? (
          <View testID="plan-photo" style={{ width: boxW + 2 * MARGIN, height: boxH + 2 * MARGIN }}>
            <Image source={{ uri }} style={{ position: "absolute", left: MARGIN, top: MARGIN, width: boxW, height: boxH }} resizeMode="stretch" accessibilityIgnoresInvertColors />
            {shot ? null : (
              <>
                {/* the sheet's frame: its edge (the theme's bg) outside, the selection line (drawing.node) in it */}
                <Svg width={boxW + 2 * MARGIN} height={boxH + 2 * MARGIN} pointerEvents="none" style={{ position: "absolute", left: 0, top: 0 }}>
                  <Polygon points={poly} fill="none" stroke={c.bg} strokeWidth={drawing.runW / 2 + 2 * drawing.edgeW} strokeLinejoin="round" />
                  <Polygon points={poly} fill="none" stroke={c.drawing.node} strokeWidth={drawing.runW / 2} strokeLinejoin="round" />
                </Svg>
                {corners.map((p, i) => {
                  const [x, y] = px(p);
                  return <PlanHandle key={CORNER_KEYS[i]} testID={`plan-corner-${CORNER_KEYS[i]}`} x={x} y={y} label={t(`mod.gutters.plan.corner.${CORNER_KEYS[i]!}`)} onDrag={drag(i)} onNudge={nudge(i)} />;
                })}
              </>
            )}
          </View>
        ) : null}
        {failed ? (
          <View testID="plan-set-error"><Banner tone="warn" title={t("mod.gutters.plan.err.set")} action={{ label: t("mod.gutters.plan.err.pick"), onPress: () => void choose() }} /></View>
        ) : null}
        {asked && error ? (
          <View testID="plan-order-error"><Banner tone="warn" title={t("mod.gutters.plan.err.order")} action={{ label: t("mod.gutters.plan.reset"), onPress: reset }} /></View>
        ) : null}
        {shot ? null : (
          <>
            <View testID="plan-paper">
              <SelectField label={t("mod.gutters.plan.paper")} value={shownPaper} items={papers} onChange={(k) => setPaper(k)} />
              {paper === null && offer ? <T v="caption" tone="mut">{t("mod.gutters.plan.paperHint")}</T> : null}
            </View>
            <View testID="plan-landscape">
              <Segmented
                label={t("mod.gutters.plan.paper")}
                value={shownLandscape ? "land" : "port"}
                onChange={(k) => setLandscape(k === "land")}
                items={[{ key: "port", label: t("mod.gutters.plan.portrait") }, { key: "land", label: t("mod.gutters.plan.landscape") }]}
                radio
                testID="plan-landscape-seg"
              />
            </View>
          </>
        )}
      </View>
    </EditorScreen>
  );
}
