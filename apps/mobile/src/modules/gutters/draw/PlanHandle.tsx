/**
 * The handle of a sheet's corner (and, in 83-1б-2 C, of a scale point) — «та же ручка, что у холста» (DS §19а «Чертёж по фото»; spec 83 §5.4):
 * a ring without fill, `drawing.labelGap` thick, `drawing.node` — never `acc` (rule 2), `radius.chip` (the canvas handle's, one place to change it),
 * no icon (the photo is seen through it); `drawing.handle` across — bigger than on the canvas, a photo lies under it —, the touch zone
 * `size.hitMin` 44 (rule 3). Over a photo every mark has an `edgeW` edge of the theme's `bg` outside: one of the two is ≥ 3:1 on any photo.
 * Read as an adjustable: «Угол листа, левый верхний»; on the web the arrows move it (1 %, Shift 5 %). A drag is by the finger's travel from where
 * it took the handle — no jump to the finger's centre (rule 27a, `planCorners.dragCorner`).
 */
import { useRef } from "react";
import { Platform, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { drawing, radius, size } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";

export function PlanHandle({ x, y, label, onDrag, onNudge, testID }: {
  /** the centre, px of the photo's frame */
  x: number; y: number; label: string;
  /** the finger's travel since it took the handle: the screen moves the corner from where it stood then */
  onDrag: (dx: number, dy: number, phase: "start" | "move" | "end") => void;
  /** the keys on the web: a step in the direction (-1 / 0 / 1), Shift — bigger */
  onNudge: (dx: number, dy: number, big: boolean) => void;
  testID: string;
}) {
  const { c } = useTheme();
  const z = size.hitMin;
  const ring = drawing.handle;
  const moved = useRef(false);
  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    onActivate: () => { moved.current = false; onDrag(0, 0, "start"); },
    onUpdate: (e) => { moved.current = true; onDrag(e.translationX, e.translationY, "move"); },
    onDeactivate: (e) => onDrag(e.canceled ? 0 : e.translationX, e.canceled ? 0 : e.translationY, "end"),
  });
  const key = (e: { key?: string; shiftKey?: boolean; preventDefault?: () => void }) => {
    const d: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const v = e.key ? d[e.key] : undefined;
    if (!v) return;
    e.preventDefault?.();
    onNudge(v[0], v[1], !!e.shiftKey);
  };
  return (
    <GestureDetector gesture={pan}>
      <View
        testID={testID}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => (e.nativeEvent.actionName === "increment" ? onNudge(1, 0, false) : onNudge(-1, 0, false))}
        {...(Platform.OS === "web" ? ({ tabIndex: 0, onKeyDown: (e: never) => key(e) } as object) : {})}
        style={{ position: "absolute", left: x - z / 2, top: y - z / 2, width: z, height: z, alignItems: "center", justifyContent: "center" }}
      >
        {/* the edge outside, the ring inside */}
        <View pointerEvents="none" style={{ width: ring + 2 * drawing.edgeW, height: ring + 2 * drawing.edgeW, borderRadius: radius.chip, backgroundColor: "transparent", borderWidth: drawing.edgeW, borderColor: c.bg, alignItems: "center", justifyContent: "center" }}>
          <View style={{ width: ring, height: ring, borderRadius: radius.chip, borderWidth: drawing.labelGap, borderColor: c.drawing.node }} />
        </View>
      </View>
    </GestureDetector>
  );
}
