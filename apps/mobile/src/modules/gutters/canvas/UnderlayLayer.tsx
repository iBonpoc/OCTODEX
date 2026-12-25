/**
 * «Чертёж по фото»: the plan under the grid and the drawing (spec 83 §5.1 п.4, DS §19а «Подложка»). Its own screen-sized layer, like the grid
 * (#1434): the photo is one Image in a square box and ONE perspective matrix puts it on the screen from the committed view and the live
 * transform of the fingers on the UI thread — a pinch or a pan moves the plan with the drawing at every frame, never a redraw of the photo.
 * The matrix is `underlayPlace.photoToScreen` (tested against the long way); react-native-web reads `matrix` as the 6-number one, so on the web it is `matrix3d`. Nothing is drawn when the sheet cannot be straightened.
 */
import { useMemo } from "react";
import { Image, Platform, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useTheme } from "@/theme/ThemeProvider";
import type { Live } from "./CanvasView";
import { liveView } from "./grid";
import { calibrate, straighten, type Underlay } from "./underlay";
import { boxCorners, matrix4, photoToScreen, underlayOpacityOf, UNDERLAY_BOX } from "./underlayPlace";

export function UnderlayLayer({ live, size, pad = 0, uri, onSeen, underlay, testID }: { live: Live; size: { w: number; h: number }; pad?: number; uri: string; /** the picture is on the screen (one from the cloud comes later) */ onSeen?: (uri: string) => void; underlay: Underlay; testID?: string }) {
  const { name } = useTheme();
  const { tx, ty, s, fx, fy, vk, vox, voy } = live;
  const sheet = useMemo(() => straighten(boxCorners(underlay.corners), underlay.paper, underlay.landscape), [underlay.corners, underlay.paper, underlay.landscape]);
  const scale = (underlay.scale && calibrate(underlay.scale.a, underlay.scale.b, underlay.scale.lengthIn)) || 0;
  const at = underlay.at ?? ([0, 0] as [number, number]);
  const opacity = underlayOpacityOf(underlay, name === "dark");
  const h = sheet?.h;
  const style = useAnimatedStyle(() => {
    if (!h || !(scale > 0) || vk.value === 0) return { opacity: 0 };
    const v = liveView(vk.value, vox.value, voy.value, s.value, tx.value, ty.value, fx.value, fy.value);
    return { opacity, transform: [Platform.OS === "web" ? { matrix3d: matrix4(photoToScreen(h, scale, at, v, pad)) } : { matrix: matrix4(photoToScreen(h, scale, at, v, pad)) }] };
  });
  if (!sheet || !(scale > 0)) return null;
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: -pad, top: -pad, width: size.w + 2 * pad, height: size.h + 2 * pad, overflow: "hidden" }} testID={testID}>
      <Animated.View style={[{ position: "absolute", left: 0, top: 0, width: UNDERLAY_BOX, height: UNDERLAY_BOX, transformOrigin: "0px 0px" }, style]}>
        <Image source={{ uri }} onLoad={onSeen ? () => onSeen(uri) : undefined} style={{ width: UNDERLAY_BOX, height: UNDERLAY_BOX }} resizeMode="stretch" accessibilityIgnoresInvertColors />
      </Animated.View>
    </View>
  );
}
