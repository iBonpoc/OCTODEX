/**
 * The crop of a photo (GORIX-DS А12а, #3557; founder 25.12: «удобный кроппер, как в обычных приложениях… в айфоне: тянешь за углы, вниз,
 * вверх, по бокам, и все»): a full-screen mode (`FullscreenOverlay`), the photo whole, the frame round all of it. A corner or a side is
 * pulled, the inside moves the frame; what goes is dimmed. Below — «Отмена» and «Готово»: nothing pulled — one press, nothing is cut.
 * It only says the frame (shares of the photo, cropRule.ts); the cut is made where the photo is made smaller (data/photoShrink.ts).
 */
import { useEffect, useRef, useState } from "react";
import { Image, Platform, StyleSheet, View } from "react-native";
import { GestureDetector, GestureHandlerRootView, usePanGesture } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { component, size, space } from "@octo/design-tokens";
import { useI18n, type DictKey } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { Button } from "./controls";
import { CROP_PARTS, dragCrop, photoIn, WHOLE, type CropPart, type CropRect } from "./cropRule";
import { FullscreenOverlay } from "./overlays";
import { T } from "./primitives";
import { StatusNote } from "./statusNote";
import { RowView } from "./surfaces";

const Z = size.hitMin;
const ARM = space[5];
const THICK = space[1];
const KEY_STEP = space[2];

/** a corner's or a side's zone 44, its bracket inside; the frame's inside — «move» */
function Part({ part, f, onDrag, onEnd }: { part: CropPart; /** the frame, px of the screen's layer */ f: { x: number; y: number; w: number; h: number }; onDrag: (dx: number, dy: number) => void; onEnd: () => void }) {
  const { c } = useTheme();
  const { t } = useI18n();
  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    maxPointers: 1,
    onUpdate: (e) => onDrag(e.translationX, e.translationY),
    onDeactivate: onEnd,
  });
  const has = (s: string) => part !== "move" && part.includes(s);
  const corner = part.length === 2;
  const box =
    part === "move"
      ? { left: f.x, top: f.y, width: f.w, height: f.h }
      : {
          left: has("l") ? f.x - Z / 2 : has("r") ? f.x + f.w - Z / 2 : f.x + Z / 2,
          top: has("t") ? f.y - Z / 2 : has("b") ? f.y + f.h - Z / 2 : f.y + Z / 2,
          width: corner || has("l") || has("r") ? Z : Math.max(0, f.w - Z),
          height: corner || has("t") || has("b") ? Z : Math.max(0, f.h - Z),
        };
  // a bracket: a light bar with the ground's edge round it — seen on any photo
  const bar = (k: string, s: object) => <View key={k} style={{ position: "absolute", backgroundColor: c.drawing.node, borderWidth: component.hairline, borderColor: c.bg, ...s }} />;
  const [cx, cy] = [Number(box.width) / 2, Number(box.height) / 2];
  const bars = corner
    ? [
        bar("h", { height: THICK, width: ARM, top: has("t") ? cy - THICK : cy, left: has("l") ? cx - THICK : cx + THICK - ARM }),
        bar("v", { width: THICK, height: ARM, left: has("l") ? cx - THICK : cx, top: has("t") ? cy - THICK : cy + THICK - ARM }),
      ]
    : has("t") || has("b")
      ? [bar("s", { height: THICK, width: ARM, left: cx - ARM / 2, top: has("t") ? cy - THICK : cy })]
      : part === "move" ? [] : [bar("s", { width: THICK, height: ARM, top: cy - ARM / 2, left: has("l") ? cx - THICK : cx })];
  const keys = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>;
  return (
    <GestureDetector gesture={pan}>
      <View
        testID={`photo-crop-${part}`}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t(`crop.part.${part}` as DictKey)}
        {...(Platform.OS === "web"
          ? ({ tabIndex: 0, onKeyDown: (e: { key: string; preventDefault: () => void }) => { const d = keys[e.key]; if (d) { e.preventDefault(); onDrag(d[0] * KEY_STEP, d[1] * KEY_STEP); onEnd(); } } } as object)
          : {})}
        style={{ position: "absolute", ...box }}
      >
        {bars}
      </View>
    </GestureDetector>
  );
}

export function PhotoCrop({ uri, title, hint, onCancel, onDone, onBroken, busy, fail }: { /** none — closed */ uri: string | null; title: string; /** what to leave in the frame */ hint?: string; onCancel: () => void; onDone: (r: CropRect) => void; /** the picture does not open */ onBroken: () => void; /** being cut */ busy?: boolean; /** it did not open or was not cut: what is wrong and the way out, over the buttons — the screen stays (rule 33) */ fail?: { text: string; label: string; onPress: () => void } | null }) {
  const { c } = useTheme();
  const { t } = useI18n();
  const ins = useSafeAreaInsets();
  const [aspect, setAspect] = useState(0);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const [r, setR] = useState<CropRect>(WHOLE);
  const from = useRef<CropRect | null>(null); // the frame as it stood when a part was taken
  const broken = useRef(onBroken);
  broken.current = onBroken;
  useEffect(() => {
    if (!uri) return;
    let on = true;
    setR(WHOLE);
    setAspect(0);
    from.current = null;
    Image.getSize(uri, (w, h) => on && (w > 0 && h > 0 ? setAspect(w / h) : broken.current()), () => on && broken.current());
    return () => { on = false; };
  }, [uri]);
  const p = photoIn(aspect, room);
  const [ox, oy] = [(room.w - p.w) / 2, (room.h - p.h) / 2];
  const f = { x: ox + r.x * p.w, y: oy + r.y * p.h, w: r.w * p.w, h: r.h * p.h };
  const drag = (part: CropPart) => (dx: number, dy: number) => {
    if (busy) return;
    from.current ??= r;
    setR(dragCrop(from.current, part, dx, dy, p, Z * 2));
  };
  const dim = (k: string, s: { left: number; top: number; width: number; height: number }) => <View key={k} pointerEvents="none" style={{ position: "absolute", backgroundColor: c.scrim, ...s }} />;
  return (
    <FullscreenOverlay visible={!!uri} /* «Назад» and Esc wait as «Отмена» does: the photo is being put */ onClose={() => { if (!busy) onCancel(); }} testID="photo-crop">
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: c.bg, paddingTop: ins.top + space[4], paddingBottom: ins.bottom + space[4], paddingLeft: ins.left + space[4], paddingRight: ins.right + space[4], gap: space[4] }}>
        <View style={{ gap: space[1], alignItems: "center" }}>
          <T v="heading" w="semibold" center>{title}</T>
          {hint ? <T v="caption" tone="mut" center>{hint}</T> : null}
        </View>
        <View style={{ flex: 1 }} onLayout={(e) => setRoom({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
          {uri && p.w > 0 ? (
            <>
              <Image testID="photo-crop-photo" source={{ uri }} style={{ position: "absolute", left: ox, top: oy, width: p.w, height: p.h }} resizeMode="stretch" accessibilityIgnoresInvertColors />
              {dim("t", { left: ox, top: oy, width: p.w, height: f.y - oy })}
              {dim("b", { left: ox, top: f.y + f.h, width: p.w, height: oy + p.h - f.y - f.h })}
              {dim("l", { left: ox, top: f.y, width: f.x - ox, height: f.h })}
              {dim("r", { left: f.x + f.w, top: f.y, width: ox + p.w - f.x - f.w, height: f.h })}
              <View pointerEvents="none" testID="photo-crop-frame" style={{ position: "absolute", left: f.x, top: f.y, width: f.w, height: f.h, borderWidth: component.selectedBorder, borderColor: c.bg }}>
                <View style={[StyleSheet.absoluteFill, { borderWidth: component.hairline, borderColor: c.drawing.node }]} />
              </View>
              {CROP_PARTS.map((part) => <Part key={part} part={part} f={f} onDrag={drag(part)} onEnd={() => { from.current = null; }} />)}
            </>
          ) : null}
        </View>
        {fail ? <StatusNote testID="photo-crop-fail" tone="warn" v="body" action={{ label: fail.label, onPress: fail.onPress, testID: "photo-crop-again" }}>{fail.text}</StatusNote> : null}
        <RowView style={{ gap: space[2], justifyContent: "space-between" }}>
          <View testID="photo-crop-cancel"><Button label={t("common.cancel")} variant="ghost" size="bar" onPress={onCancel} disabled={busy} /></View>
          <View testID="photo-crop-done"><Button label={t("crop.done")} onPress={() => { if (p.w > 0) onDone(r); }} loading={busy} disabled={!(p.w > 0)} /></View>
        </RowView>
      </GestureHandlerRootView>
    </FullscreenOverlay>
  );
}
