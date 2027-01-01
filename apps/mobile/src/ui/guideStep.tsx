/**
 * «Шаг с картинкой» (DS §8.14, #5582): how to set up something on ANOTHER site, one step a card — its number (or «✕ Не трогайте»),
 * the words, a picture of that site's page with our marks (what to press, what to tick, what to leave), and the two rows that go
 * with it: our link to paste there (`LinkRow`) and the line «we are waiting for the signal» (`WaitNote`).
 * A picture is not the page: it is always on the site's own white, a press on it only says so.
 */
import type { ReactNode } from "react";
import { ActivityIndicator, Image, View } from "react-native";
import { component, print, radius, size, space, statusIcon, themes, type StatusName } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { IconButton } from "./controls";
import { Icon, Press, T } from "./primitives";
import { Card } from "./surfaces";

/** «Нажмите на поле и выберите **Paste**»: the words of their page are bold */
export const strong = (text: string): ReactNode[] =>
  text.split("**").map((part, i) => (i % 2 ? <T key={i} w="semibold">{part}</T> : part));

export function GuideStep({ n, title, skip, children, testID }: {
  /** the step's number; none with `skip` */
  n?: number;
  title: string;
  /** «Не трогайте»: a ✕ in place of the number, the words `mut` — the picture is not faded */
  skip?: boolean;
  children?: ReactNode;
  testID?: string;
}) {
  const { c } = useTheme();
  return (
    <Card>
      <View testID={testID} style={{ gap: space[3] }}>
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: space[3] }}>
          <View style={{ minWidth: size.controlSm, minHeight: size.controlSm, borderRadius: radius.badge, alignItems: "center", justifyContent: "center", backgroundColor: skip ? "transparent" : c.surf2 }}>
            {skip ? <Icon name="close" color={c.mut} /> : <T w="semibold" tabular capped center>{String(n)}</T>}
          </View>
          <T v="heading" tone={skip ? "mut" : "ink"} style={{ flex: 1 }}>{title}</T>
        </View>
        {children}
      </View>
    </Card>
  );
}

/** what to press on the picture: per cent of the picture; `round` — their rounded fields and buttons, `tick` — a checkbox */
export interface GuideRing { x: number; y: number; w: number; h: number; shape: "round" | "tick" }
/** «✓ Отметьте» / «✕ Не отмечайте» in the picture's empty right side, at `y` per cent */
export interface GuideMark { y: number; yes: boolean; label: string }

export function GuidePicture({ source, ratio, alt, rings, marks, onPress, testID }: {
  source: number;
  /** width / height of the file */
  ratio: number;
  alt: string;
  rings?: readonly GuideRing[];
  marks?: readonly GuideMark[];
  onPress: () => void;
  testID?: string;
}) {
  // the site's page is white in both themes, its marks are the light theme's
  const paper = themes.light;
  return (
    <Press onPress={onPress} accessibilityRole="imagebutton" accessibilityLabel={alt} testID={testID}>
      <View style={{ alignSelf: "center", width: "100%", maxWidth: component.guidePictureMax, padding: space[3], borderRadius: radius.field, backgroundColor: print.paper }}>
        <View style={{ width: "100%", aspectRatio: ratio }}>
          <Image source={source} resizeMode="contain" style={{ width: "100%", height: "100%" }} accessibilityIgnoresInvertColors />
          {rings?.map((r, i) => (
            <View key={i} style={{ position: "absolute", left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%`, pointerEvents: "none" }}>
              <View style={{ position: "absolute", left: -space[1], top: -space[1], right: -space[1], bottom: -space[1], borderWidth: component.selectedBorder, borderColor: paper.accEdge, borderRadius: r.shape === "round" ? radius.sheet : radius.badge }} />
            </View>
          ))}
          {marks?.map((m) => (
            <View key={m.y} style={{ position: "absolute", right: 0, top: `${m.y}%`, height: 0, justifyContent: "center", pointerEvents: "none" }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: space[1] }}>
                <Icon name={m.yes ? "check" : "close"} s={size.iconSm} color={m.yes ? paper.ink : paper.mut} />
                <T v="caption" w="semibold" capped style={{ color: m.yes ? paper.ink : paper.mut }}>{m.label}</T>
              </View>
            </View>
          ))}
        </View>
      </View>
    </Press>
  );
}

/** our link to paste on their page: its start, «…» and its end in a field's frame, «Скопировать» beside it */
export function LinkRow({ label, value, tail, copyLabel, onCopy, testID }: {
  label: string;
  value: string;
  /** how many of the last characters always stay whole */
  tail: number;
  copyLabel: string;
  /** none — the link alone (its button is the screen's main one) */
  onCopy?: () => void;
  testID?: string;
}) {
  const { c } = useTheme();
  return (
    <View testID={testID} style={{ gap: space[1] }}>
      <T v="caption" tone="mut">{label}</T>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
        <View accessible accessibilityLabel={`${label}: ${value}`} style={{ flex: 1, minWidth: 0, minHeight: component.field.phone, flexDirection: "row", alignItems: "center", paddingHorizontal: space[3], borderRadius: radius.field, borderWidth: component.hairline, borderColor: c.bd }}>
          <T v="caption" numberOfLines={1} style={{ flexShrink: 1 }}>{value.slice(0, -tail)}</T>
          <T v="caption" numberOfLines={1} style={{ flexShrink: 0 }}>{value.slice(-tail)}</T>
        </View>
        {onCopy ? <IconButton icon="copy" label={copyLabel} onPress={onCopy} /> : null}
      </View>
    </View>
  );
}

/**
 * The words of the connection's state on such a screen: the tone's icon, a title when there is one, the words. No button of its
 * own: the way out is the screen's one main button in the pinned bar (DS §8.14, §13.2). `bare` — no card (inside one, or above that button: `center`).
 */
export function GuideNote({ tone, title, text, bare, center, testID }: {
  tone: Exclude<StatusName, "neutral">;
  title?: string;
  text?: string;
  bare?: boolean;
  center?: boolean;
  testID?: string;
}) {
  const { c } = useTheme();
  const color = c.status[tone].text;
  const body = (
    <View testID={testID} style={{ gap: space[2] }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: center ? "center" : "flex-start", gap: space[2] }}>
        {/* in a row with wrapping words the icon would be squeezed: its box keeps its size */}
        <View style={{ width: size.iconSm, flexShrink: 0 }}>
          <Icon name={statusIcon[tone]} s={size.iconSm} color={color} />
        </View>
        <T w={bare || title ? "semibold" : undefined} v={title ? "heading" : "body"} style={{ color: bare || title ? color : c.ink, flexShrink: 1 }}>{title ?? strong(text ?? "")}</T>
      </View>
      {title && text ? <T>{strong(text)}</T> : null}
    </View>
  );
  return bare ? body : <Card>{body}</Card>;
}

/** «Ждём сигнал…»: a spinner and the words, above the main button */
export function WaitNote({ label, testID }: { label: string; testID?: string }) {
  const { c } = useTheme();
  return (
    <View testID={testID} accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space[2] }}>
      <ActivityIndicator color={c.mut} />
      <T v="heading" style={{ flexShrink: 1 }}>{label}</T>
    </View>
  );
}
