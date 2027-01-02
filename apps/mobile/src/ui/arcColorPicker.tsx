import { useEffect, useRef, useState } from "react";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, type SharedValue } from "react-native-reanimated";
import { component, motion, radius, space } from "@octo/design-tokens";
import { webTouch } from "./dragTouch";
import { useTheme } from "@/theme/ThemeProvider";
import { tFor, useI18n, type DocLang } from "@/i18n";
import { CheckMark } from "./checkMark";
import { Button } from "./controls";
import { ButtonPair } from "./pairs";
import { colorItems, type ColorChoice } from "./colorField";
import { haptics } from "./haptics";
import { FullscreenOverlay, Glass } from "./overlays";
import { PickerSheet } from "./pickerSheet";
import { Press, T } from "./primitives";
import {
  a11yPosition,
  arcFor,
  arcSpacing,
  cardSize,
  isLight,
  pageStep,
  cardPose,
  carouselColors,
  chosenIndex,
  clampIndex,
  drawWindow,
  dragPos,
  indexAfterChange,
  rowHeight,
  snapIndex,
  stepsThatFit,
  type ArcGeometry,
} from "./arcPickerRule";

const A = component.arcPicker;
const CARD = { maxW: A.card.w, maxH: A.card.h, share: A.phoneShare };
const TOP = space[2];

/**
 * The arc colour picker (DS §9б.6а; sample S20 «Arc carousel», founder 29.11 #3218: «показать свою палитру цветов клиенту… вот такая
 * карусель»; 02.12 #3479, #3555: «образцы большие… большая дуга, которая пролистывается»). Large colour cards on an arc, to show a palette
 * to a client: a swipe turns the row, a tap on a side card brings it to the centre — that is only looking. The colour is chosen by the one
 * button «Выбрать «<name>»» (or a pick in «Все цвета»): a client leafing through 8 colours does not write 8 colours (crm-reviewer).
 * The chosen one is marked by the check in the corner, not by being in the centre; nothing chosen — no card marked and «Цвет не выбран».
 * Only the palette rides the arc: «Без покраски» and the special group stay in the list. A card is a paper paint chip: the colour fills
 * it, the name on a strip at its foot (rule 2, 3rd exception — only in a colour choice); on a phone it is ≈ 72 % of the row (#3555
 * «образцы крупнее»). A tap on the centre card opens the full-screen sample (DS Б11): the screen is the colour, a strip at the foot says
 * what it is, «Выбрать этот цвет»; a sideways swipe pages the colours; closed only by «Закрыть» / «Назад» / Esc. The screen reader hears one
 * adjustable control «<title>», its value «<name>, N из M». Reduced motion: no inertia, at once. Web: ← → Home End.
 * The math is `arcPickerRule.ts` (unit-tested, rule 27а).
 */
export function ArcColorPicker<K extends string>({
  colors: all,
  value,
  onChange,
  title,
  group,
  clientLang,
  testID = "arc-picker",
}: {
  /** the client's language (`docLanguageFor`; no client — the company's `docLanguage`): the full-screen sample is shown to the client,
   *  so all its words and its screen reader speak it (rule 7, designer #3611); the colour's name stays as entered. None — the interface's */
  clientLang?: DocLang;
  /** what the colour is for, on the full-screen sample: «Образец цвета · <the part>», the module names the part */
  group?: string;
  colors: ColorChoice<K>[];
  value: K | null | undefined;
  onChange: (k: K) => void;
  /** the control's name and the title of the «all colours» list (the field's label: «Цвет») */
  title: string;
  testID?: string;
}) {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const colors = carouselColors(all);
  const keys = colors.map((x) => x.key);
  const n = colors.length;
  // the centre is a draft — what is being looked at; `value` is what is chosen
  const [index, setIndex] = useState(() => indexAfterChange(keys, value, 0));
  const indexRef = useRef(index);
  indexRef.current = index;
  const [near, setNear] = useState(index);
  const nearRef = useRef(index);
  const pos = useSharedValue(index);
  const start = useRef(index);
  const dragging = useRef(false);
  // a drag that started on a card ends with that card's press on the web: a press whose finger came down before a drag ended is not a tap
  const draggedAt = useRef(0);
  const pressInAt = useRef(0);
  const [listOpen, setListOpen] = useState(false);
  const [rowW, setRowW] = useState(0);
  const [full, setFull] = useState(false);
  const size = cardSize(rowW || A.card.w / A.phoneShare, CARD);
  const geo: ArcGeometry = arcFor(size.w, A.stepDeg);
  const SPACING = arcSpacing(geo);
  const steps = rowW ? stepsThatFit(rowW / 2, geo, size.w) : 1;
  const rowH = rowHeight(geo, size, steps, TOP, A.minScale);

  const passing = (at: number) => {
    const r = clampIndex(at, n);
    if (r !== nearRef.current) {
      nearRef.current = r;
      setNear(r);
      haptics.selection();
    }
  };
  const goTo = (i: number, velocity = 0) => {
    const to = clampIndex(i, n);
    pos.value = reduce ? to : withSpring(to, { ...motion.spring, velocity });
    passing(to);
    setIndex(to);
    indexRef.current = to;
  };

  // the value or the palette changed outside (a re-render, a pick from the list): the chosen colour comes to the centre, no reset to 0
  const keySig = keys.join("|");
  useEffect(() => {
    if (dragging.current) return;
    const to = indexAfterChange(keys, value, indexRef.current);
    if (to !== indexRef.current) goTo(to);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, keySig]);

  const pan = usePanGesture({
    runOnJS: true,
    enabled: n > 1,
    // a sideways drag turns the row; an up-and-down one is the page's scroll
    activeOffsetX: [-component.sheetBodySlop, component.sheetBodySlop],
    failOffsetY: [-component.sheetBodySlop, component.sheetBodySlop],
    // #5358: the web — a finger up or down on the arc scrolls the sheet
    // @ts-expect-error RNGH takes it (`allowedNativeProps`), its config type does not say so
    touchAction: webTouch("pan-y"),
    onActivate: () => {
      dragging.current = true;
      start.current = pos.value;
    },
    onUpdate: (e) => {
      const at = dragPos(start.current, e.translationX, SPACING, n);
      pos.value = at;
      // a tick on every card passed, and the cards around the finger drawn — as an iOS wheel
      passing(at);
    },
    onDeactivate: (e) => {
      dragging.current = false;
      draggedAt.current = Date.now();
      const at = dragPos(start.current, e.translationX, SPACING, n);
      goTo(snapIndex(at, e.velocityX, SPACING, n, { reduceMotion: reduce }), -e.velocityX / SPACING);
    },
  });

  const cur = colors[index];
  const chosen = chosenIndex(keys, value);
  // chosen in the list but not on the arc («Без покраски», the special group): said in words above the row
  const other = value != null && chosen < 0 ? all.find((x) => x.key === value)?.label : undefined;
  const where = a11yPosition(index, n);
  const pos1 = { n: String(where.n), of: String(where.of) };
  const said = cur ? t("ui.arcPicker.a11y", { name: cur.label, ...pos1 }) : t("ui.arcPicker.none");
  const [from, to] = drawWindow(near, n);
  const keyNav =
    Platform.OS === "web"
      ? ({
          onKeyDown: (e: { key: string; preventDefault: () => void }) => {
            const go = e.key === "ArrowRight" ? index + 1 : e.key === "ArrowLeft" ? index - 1 : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : null;
            if (go == null) return;
            e.preventDefault();
            goTo(go);
          },
        } as object)
      : null;

  return (
    <View testID={testID} style={{ gap: space[2] }}>
      <View testID={`${testID}-state`} style={{ alignItems: "center" }}>
        <T v="caption" tone="mut" tabular>
          {chosen >= 0 ? t("ui.arcPicker.pos", pos1) : `${t("ui.arcPicker.pos", pos1)} · ${other ? t("ui.arcPicker.other", { name: other }) : t("ui.arcPicker.none")}`}
        </T>
      </View>
      <GestureDetector gesture={pan}>
        <View
          testID={`${testID}-row`}
          accessible
          focusable
          accessibilityRole="adjustable"
          accessibilityLabel={title}
          accessibilityValue={{ text: said }}
          aria-valuetext={said}
          accessibilityHint={t("ui.arcPicker.hint")}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) => goTo(index + (e.nativeEvent.actionName === "increment" ? 1 : -1))}
          onLayout={(e) => setRowW(e.nativeEvent.layout.width)}
          {...keyNav}
          style={{ height: rowH, alignItems: "center", overflow: "hidden" }}
        >
          {colors.map((x, i) =>
            i >= from && i <= to ? (
              <ArcCard
                key={x.key}
                i={i}
                pos={pos}
                geo={geo}
                size={size}
                color={x}
                chosen={i === chosen}
                // the centre card opens its full-screen sample; a side card comes to the centre
                onPressIn={() => {
                  pressInAt.current = Date.now();
                }}
                onPress={() => (draggedAt.current >= pressInAt.current ? undefined : i === index ? setFull(true) : goTo(i))}
                testID={`${testID}-card-${x.key}`}
              />
            ) : null,
          )}
        </View>
      </GestureDetector>
      <View style={{ alignItems: "center", gap: space[1] }}>
        <View style={{ alignSelf: "stretch" }}>
          <ButtonPair
            main={
              cur
                ? { label: t("ui.arcPicker.choose", { name: cur.label }), disabled: index === chosen, onPress: () => { haptics.selection(); onChange(cur.key); }, testID: `${testID}-choose` }
                : { variant: "ghost", icon: "list", label: t("ui.arcPicker.all"), onPress: () => setListOpen(true), testID: `${testID}-all` }
            }
            second={cur ? { variant: "ghost", icon: "list", label: t("ui.arcPicker.all"), onPress: () => setListOpen(true), testID: `${testID}-all` } : null}
          />
        </View>
      </View>
      <ColorSample
        visible={full}
        colors={colors}
        index={index}
        chosen={chosen}
        group={group}
        lang={clientLang}
        onIndex={(i) => goTo(i)}
        onChoose={(k) => {
          haptics.success();
          onChange(k);
          setFull(false);
        }}
        onClose={() => setFull(false)}
        testID={`${testID}-sample`}
      />
      <PickerSheet
        visible={listOpen}
        title={title}
        items={colorItems(all)}
        value={value}
        search={all.length >= component.select.searchFrom}
        onSelect={(k) => {
          setListOpen(false);
          // a pick in the list is a choice (as in `ColorField`); a palette colour also comes to the centre
          onChange(k);
        }}
        onClose={() => setListOpen(false)}
        testID={`${testID}-list`}
      />
    </View>
  );
}

function ArcCard<K extends string>({ i, pos, geo, size, color, chosen, onPress, onPressIn, testID }: { i: number; pos: SharedValue<number>; geo: ArcGeometry; size: { w: number; h: number }; color: ColorChoice<K>; chosen: boolean; onPress: () => void; onPressIn: () => void; testID: string }) {
  const { c } = useTheme();
  const { t } = useI18n();
  const look = useAnimatedStyle(() => {
    const p = cardPose(i - pos.value, geo, { minScale: A.minScale });
    return {
      opacity: p.opacity,
      zIndex: Math.round(100 - Math.abs(i - pos.value) * 10),
      transform: [{ translateX: p.x }, { translateY: p.y }, { rotate: `${p.rotateDeg}deg` }, { scale: p.scale }],
    };
  }, [geo.radius, geo.stepDeg]);
  return (
    <Animated.View style={[{ position: "absolute", top: TOP, width: size.w, height: size.h }, look]}>
      {/* a paper paint chip: the colour fills the card, the name on a strip at its foot; the frame `bdField` keeps White and Black apart from the page (§3.4 п.3) */}
      <Press
        testID={testID}
        onPress={onPress}
        onPressIn={onPressIn}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        containerStyle={{ flex: 1 }}
        style={{
          flex: 1,
          overflow: "hidden",
          borderRadius: radius.card,
          backgroundColor: color.hex ?? c.surf2,
          borderWidth: chosen ? component.selectedBorder : component.hairline,
          borderColor: chosen ? c.focus : c.bdField,
        }}
      >
        <View testID={color.hex ? "arc-swatch" : "arc-swatch-empty"} style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          {color.hex ? null : (
            <T v="caption" tone="mut">
              {t("ui.arcPicker.noSample")}
            </T>
          )}
        </View>
        <View style={{ height: A.strip.h, backgroundColor: c.surf, justifyContent: "center", paddingHorizontal: space[3] }}>
          <T v="body" w="semibold" numberOfLines={2}>
            {color.label}
          </T>
        </View>
        {chosen ? <CheckMark placement="corner" testID={`${testID}-check`} /> : null}
      </Press>
    </Animated.View>
  );
}

/**
 * The full-screen sample (DS Б11 via `FullscreenOverlay`; founder 02.12 #3555: «нажимаешь на образец, он открывается на весь экран…
 * заливка экрана… с подписью… видно, что это… образец цвета»): the screen is the colour; at the foot a paint-chip strip — «Образец цвета ·
 * <group>», the name, «N из M», «Цвет на экране примерный…», «Выбрать этот цвет»; a tap on the colour hides / shows the strip (a clean
 * fill to show); a sideways swipe or ← → pages; «Закрыть» top left, Android «Назад» / Esc — no swipe down (Б11). The status bar's icons
 * follow the colour's lightness.
 */
function ColorSample<K extends string>({
  visible,
  colors,
  index,
  chosen,
  group,
  lang,
  onIndex,
  onChoose,
  onClose,
  testID,
}: {
  lang?: DocLang;
  visible: boolean;
  colors: ColorChoice<K>[];
  index: number;
  chosen: number;
  group?: string;
  onIndex: (i: number) => void;
  onChoose: (k: K) => void;
  onClose: () => void;
  testID: string;
}) {
  const { c } = useTheme();
  const { t: tUi } = useI18n();
  // the client's screen: its words in the client's language (rule 7, #3611)
  const t = lang ? tFor(lang) : tUi;
  const insets = useSafeAreaInsets();
  const [strip, setStrip] = useState(true);
  const cur = colors[index];
  const n = colors.length;
  const page = (dx: number, vx: number) => {
    const to = pageStep(dx, vx, index, n);
    if (to !== index) {
      haptics.selection();
      onIndex(to);
    }
  };
  const swipe = usePanGesture({
    runOnJS: true,
    enabled: visible && n > 1,
    activeOffsetX: [-component.sheetBodySlop, component.sheetBodySlop],
    onDeactivate: (e) => page(e.translationX, e.velocityX),
  });
  if (!cur) return null;
  const where = a11yPosition(index, n);
  const pos1 = { n: String(where.n), of: String(where.of) };
  const keyNav =
    Platform.OS === "web"
      ? ({
          onKeyDown: (e: { key: string; preventDefault: () => void }) => {
            if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
            e.preventDefault();
            page(e.key === "ArrowRight" ? -999 : 999, 0);
          },
        } as object)
      : null;
  return (
    <FullscreenOverlay visible={visible} onClose={onClose} statusBar={isLight(cur.hex) ? "dark" : "light"} testID={testID}>
      <GestureDetector gesture={swipe}>
        <View style={{ flex: 1, backgroundColor: cur.hex ?? c.surf2 }}>
          <Press
            testID={`${testID}-fill`}
            onPress={() => setStrip((v) => !v)}
            accessible
            focusable
            accessibilityRole="adjustable"
            accessibilityLabel={t("ui.arcPicker.sampleA11y", { name: cur.label, ...pos1 })}
            accessibilityValue={{ text: t("ui.arcPicker.a11y", { name: cur.label, ...pos1 }) }}
            aria-valuetext={t("ui.arcPicker.a11y", { name: cur.label, ...pos1 })}
            accessibilityActions={[{ name: "increment" }, { name: "decrement" }, { name: "escape" }]}
            onAccessibilityAction={(e) => (e.nativeEvent.actionName === "escape" ? onClose() : onIndex(clampIndex(index + (e.nativeEvent.actionName === "increment" ? 1 : -1), n)))}
            {...keyNav}
            containerStyle={{ flex: 1 }}
            style={{ flex: 1 }}
          >
            <View style={{ flex: 1 }} />
          </Press>
          <View style={{ position: "absolute", top: insets.top + space[2], left: insets.left + space[4] }}>
            <Glass solid style={{ borderRadius: radius.button }}>
              <Button variant="ghost" icon="close" label={t("ui.arcPicker.close")} onPress={onClose} testID={`${testID}-close`} />
            </Glass>
          </View>
          {strip ? (
            <View
              testID={`${testID}-strip`}
              style={{
                backgroundColor: c.surf,
                borderTopLeftRadius: radius.card,
                borderTopRightRadius: radius.card,
                paddingTop: space[4],
                paddingHorizontal: space[4] + Math.max(insets.left, insets.right),
                paddingBottom: insets.bottom + space[4],
                gap: space[1],
              }}
            >
              <T v="caption" tone="mut">
                {group ? t("ui.arcPicker.sampleOf", { group }) : t("ui.arcPicker.sample")}
              </T>
              <T v="title" numberOfLines={2}>
                {cur.label}
              </T>
              <T v="caption" tone="mut" tabular>
                {t("ui.arcPicker.pos", pos1)}
              </T>
              <T v="caption" tone="mut">
                {t("ui.arcPicker.approx")}
              </T>
              <View style={{ marginTop: space[2] }}>
                <Button
                  full
                  label={index === chosen ? t("ui.arcPicker.chosenThis") : t("ui.arcPicker.chooseThis")}
                  icon={index === chosen ? "check" : undefined}
                  disabled={index === chosen}
                  onPress={() => onChoose(cur.key)}
                  testID={`${testID}-choose`}
                />
              </View>
            </View>
          ) : null}
        </View>
      </GestureDetector>
    </FullscreenOverlay>
  );
}
