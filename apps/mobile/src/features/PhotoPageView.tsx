/**
 * #5555 (DS §19.2а): the client's page with a module's drawing over the photo of the house, on a screen (features/photoPage.ts: the data, how every mark looks; the paper is
 * `photoPageHtml` there). The picture is a piece of the document — the same in both themes; the tables are the theme's. It takes the whole width given to it, no card
 * round it: on a phone of 390 its words are then 12 px, in a card they would be smaller. Where there is room for it with words of 12 px — the paper's layout.
 */
import { useState } from "react";
import { Image, useWindowDimensions, View, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, Line, Rect, Text as SvgText } from "react-native-svg";
import { component, font, print as P, radius, size, space, spaceHalf } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { ListGroup } from "@/ui/groupedList";
import { useNestedRadius } from "@/ui/nestedRadius";
import { T } from "@/ui/primitives";
import { RowView } from "@/ui/surfaces";
import { drawPhoto, drawSign, FACT_SEP, photoSrc, sheetFor, underTitle, type Figure, type PhotoPage, type PhotoPart, type PhotoRow, type PhotoSheet, type PhotoSign } from "./photoPage";

function Fig({ f }: { f: Figure }) {
  switch (f.k) {
    case "line": return <Line x1={f.x1} y1={f.y1} x2={f.x2} y2={f.y2} stroke={f.color} strokeWidth={f.w} {...(f.dash ? { strokeDasharray: [...f.dash] } : { strokeLinecap: "round" as const })} />;
    case "circle": return <Circle cx={f.x} cy={f.y} r={f.r} fill={f.fill} {...(f.edge ? { stroke: f.edge, strokeWidth: f.w } : {})} />;
    case "rect": return <Rect x={f.x} y={f.y} width={f.w} height={f.h} rx={f.round} fill={f.fill} {...(f.edge ? { stroke: f.edge, strokeWidth: f.ew } : {})} />;
    case "text": return <SvgText x={f.x} y={f.y} fontSize={f.fs} fontFamily={font.families.semibold} textAnchor="middle" fill={f.color}>{f.s}</SvgText>;
  }
}
const figs = (fs: readonly Figure[]) => fs.map((f, i) => <Fig key={i} f={f} />);

/** a photo on this phone and the part of it the page shows, shares of it: what the page will be before its copy is cut (the choice in the estimate) */
export interface CutPhoto { uri: string; x: number; y: number; w: number; h: number }
const pct = (n: number): `${number}%` => `${n * 100}%`;

/** the drawing over its photo. `small` — a picture of the page, not the page: no name of its own for a test or a screen reader */
export function PhotoPicture({ sheet, src, cut, label, onBroken, small, width }: { sheet: PhotoSheet; src?: string; cut?: CutPhoto; label: string; onBroken?: () => void; small?: boolean; /** the widest it is */ width?: number }) {
  const { c } = useTheme(), r = useNestedRadius(radius.tip);
  if (cut) return (
    <View testID="photo-page-cut" accessible accessibilityRole="image" accessibilityLabel={label} style={{ aspectRatio: sheet.w / sheet.h, width: "100%", ...(width ? { maxWidth: width, alignSelf: "center" } : {}), borderRadius: r, overflow: "hidden", backgroundColor: P.paper }}>
      <Image source={{ uri: cut.uri }} onError={onBroken} resizeMode="stretch" style={{ position: "absolute", left: pct(-cut.x / cut.w), top: pct(-cut.y / cut.h), width: pct(1 / cut.w), height: pct(1 / cut.h) }} accessibilityIgnoresInvertColors />
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: P.paper, opacity: P.photo.veil }} />
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}><Svg viewBox={`0 0 ${sheet.w} ${sheet.h}`} width="100%" height="100%">{figs(drawPhoto(sheet.items))}</Svg></View>
    </View>
  );
  return (
    <View testID={small ? undefined : "photo-page-picture"} accessible={!small} accessibilityRole="image" accessibilityLabel={label} style={{ aspectRatio: sheet.w / sheet.h, width: "100%", ...(width ? { maxWidth: width, alignSelf: "center" as const } : {}), borderRadius: r, overflow: "hidden", backgroundColor: P.paper, ...(src ? {} : { borderWidth: component.hairline, borderColor: c.bd }) }}>
      {src ? (
        <>
          <Image testID="photo-page-photo" source={{ uri: src }} onError={onBroken} resizeMode="stretch" style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%" }} accessibilityIgnoresInvertColors />
          <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: P.paper, opacity: P.photo.veil }} />
        </>
      ) : null}
      {/* (over the photo by its own layer: on the web what is not positioned lies under what is) */}
      <View testID={small ? undefined : "photo-page-drawing"} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
        <Svg viewBox={`0 0 ${sheet.w} ${sheet.h}`} width="100%" height="100%">{figs(drawPhoto(sheet.items))}</Svg>
      </View>
    </View>
  );
}

const Sign = ({ s }: { s: PhotoSign }) => (
  <Svg viewBox={`0 0 ${P.photo.swatchW} ${P.photo.swatchH}`} width={P.photo.swatchW} height={P.photo.swatchH}>{figs(drawSign(s))}</Svg>
);

/** facts of one line, each whole: the dot stands before a fact and is cut off where the fact begins a line — none is left hanging at the end of one */
function Facts({ s }: { s: string }) {
  return (
    <View style={{ overflow: "hidden" }}><View style={{ flexDirection: "row", flexWrap: "wrap", marginLeft: -space[3] }}>
      {s.split(FACT_SEP).map((x, i) => (
        <View key={i} style={{ flexDirection: "row", maxWidth: "100%" }}>
          <View style={{ width: space[3], alignItems: "center" }}><T v="caption" tone="mut">·</T></View>
          <T v="caption" tone="mut" style={{ flexShrink: 1 }}>{x}</T>
        </View>
      ))}
    </View></View>
  );
}

function Row({ r }: { r: PhotoRow }) {
  const w = r.b ? "semibold" : undefined;
  return (
    <View accessible accessibilityLabel={[r.title, r.note, r.value, r.more, r.sub].filter(Boolean).join(", ")}>
    <RowView style={{ paddingVertical: space[2], paddingHorizontal: space[4], gap: space[3], minHeight: component.rowCompact, alignItems: "flex-start" }}>
      {/* the sign stands at the title, whatever is written under it */}
      {r.sign ? <View style={{ height: font.size.body * font.lineHeight.body, justifyContent: "center" }}><Sign s={r.sign} /></View> : null}
      <View style={{ flex: 1, minWidth: 0, gap: spaceHalf.hair }}>
        <T v="body" w={w}>{r.title}</T>
        {r.note ? <Facts s={r.note} /> : null}
        {r.sub ? <Facts s={r.sub} /> : null}
      </View>
      {r.value || r.more ? (
        <View style={{ alignItems: "flex-end", gap: spaceHalf.hair }}>
          {r.value ? <T v="body" w={w} tabular>{r.value}</T> : null}
          {r.more ? <T v="caption" tone="mut" tabular>{r.more}</T> : null}
        </View>
      ) : null}
    </RowView>
    </View>
  );
}
const Table = ({ p }: { p: PhotoPart }) => (p.rows.length ? <ListGroup title={p.title} inset={space[4]}>{p.rows.map((r, i) => <Row key={i} r={r} />)}</ListGroup> : null);

/** `src` — the photo cut to the drawing's frame; none or broken — the same drawing on white, never an empty page. `titled={false}` — its title and option stand over it already
 *  (a folded page of the document) */
export function PhotoPageView({ page, src: raw, titled = true }: { page: PhotoPage; src?: string; titled?: boolean }) {
  const [w, setW] = useState(0);
  const [broken, setBroken] = useState<string>();
  const src = photoSrc(raw), under = titled ? underTitle(page) : page.where; // the folded heading names the option too
  // a tall house is not taller than the screen it is read on (what stands over it left out) — nor narrower than a phone's sheet: its words would be too small
  const { height } = useWindowDimensions(), most = Math.max(page.phone.w, (height - 3 * size.hitMin) * (page.phone.w / page.phone.h));
  const sheet = sheetFor(page, Math.min(w, most));
  return (
    <View testID="photo-page" onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)} style={{ gap: space[3] }}>
      {titled || under ? (
        <View style={{ gap: spaceHalf.hair }}>
          {titled ? <T v="heading" w="semibold">{page.title}</T> : null}
          {under ? <Facts s={under} /> : null}
        </View>
      ) : null}
      <PhotoPicture sheet={sheet} width={most} src={src === broken ? undefined : src} label={[page.title, page.option?.name, page.where].filter(Boolean).join(", ")} onBroken={() => setBroken(src)} />
      {[...page.parts, ...(sheet.parts ?? [])].map((p, i) => <Table key={i} p={p} />)}
      {page.only || page.notes.length ? (
        <View style={{ gap: spaceHalf.hair }}>
          {page.only ? <T v="body" w="semibold">{page.only}</T> : null}
          {page.notes.map((s, i) => <T key={i} v="caption" tone="mut">{s}</T>)}
        </View>
      ) : null}
    </View>
  );
}
