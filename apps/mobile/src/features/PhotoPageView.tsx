/**
 * #5555 (DS §19.2а): the client's page with a module's drawing over the photo of the house, on a screen (features/photoPage.ts: the data, how every mark looks; the paper is
 * `photoPageHtml` there). The picture is a piece of the document — the same in both themes; the tables are the theme's. It takes the whole width given to it, no card
 * round it: on a phone of 390 its words are then 12 px, in a card they would be smaller. From the paper's own width on — the paper's layout.
 */
import { useState } from "react";
import { Image, View, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, Line, Rect, Text as SvgText } from "react-native-svg";
import { component, font, print as P, radius, space, spaceHalf } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { ListGroup } from "@/ui/groupedList";
import { useNestedRadius } from "@/ui/nestedRadius";
import { T } from "@/ui/primitives";
import { RowView } from "@/ui/surfaces";
import { drawPhoto, drawSign, type Figure, type PhotoPage, type PhotoPart, type PhotoRow, type PhotoSheet, type PhotoSign } from "./photoPage";

function Fig({ f }: { f: Figure }) {
  switch (f.k) {
    case "line": return <Line x1={f.x1} y1={f.y1} x2={f.x2} y2={f.y2} stroke={f.color} strokeWidth={f.w} {...(f.dash ? { strokeDasharray: [...f.dash] } : { strokeLinecap: "round" as const })} />;
    case "circle": return <Circle cx={f.x} cy={f.y} r={f.r} fill={f.fill} stroke={f.edge} strokeWidth={f.w} />;
    case "rect": return <Rect x={f.x} y={f.y} width={f.w} height={f.h} rx={f.round} fill={f.fill} stroke={f.edge} strokeWidth={f.ew} />;
    case "text": return <SvgText x={f.x} y={f.y} fontSize={f.fs} fontFamily={font.families.semibold} textAnchor="middle" fill={f.color}>{f.s}</SvgText>;
  }
}
const figs = (fs: readonly Figure[]) => fs.map((f, i) => <Fig key={i} f={f} />);

function Picture({ sheet, src, label, onBroken }: { sheet: PhotoSheet; src?: string; label: string; onBroken: () => void }) {
  const { c } = useTheme(), r = useNestedRadius(radius.tip);
  return (
    <View testID="photo-page-picture" accessible accessibilityRole="image" accessibilityLabel={label} style={{ aspectRatio: sheet.w / sheet.h, borderRadius: r, overflow: "hidden", backgroundColor: P.paper, ...(src ? {} : { borderWidth: component.hairline, borderColor: c.bd }) }}>
      {src ? (
        <>
          <Image testID="photo-page-photo" source={{ uri: src }} onError={onBroken} resizeMode="stretch" style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%" }} accessibilityIgnoresInvertColors />
          <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: P.paper, opacity: P.photo.veil }} />
        </>
      ) : null}
      {/* (over the photo by its own layer: on the web what is not positioned lies under what is) */}
      <View testID="photo-page-drawing" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
        <Svg viewBox={`0 0 ${sheet.w} ${sheet.h}`} width="100%" height="100%">{figs(drawPhoto(sheet.items))}</Svg>
      </View>
    </View>
  );
}

const Sign = ({ s }: { s: PhotoSign }) => (
  <Svg viewBox={`0 0 ${P.photo.swatchW} ${P.photo.swatchH}`} width={P.photo.swatchW} height={P.photo.swatchH}>{figs(drawSign(s))}</Svg>
);

function Row({ r }: { r: PhotoRow }) {
  const w = r.b ? "semibold" : undefined;
  return (
    <View accessible accessibilityLabel={[r.title, r.note, r.value, r.more, r.sub].filter(Boolean).join(", ")}>
    <RowView style={{ paddingVertical: space[2], paddingHorizontal: space[4], gap: space[3], minHeight: component.rowCompact, alignItems: "flex-start" }}>
      {/* the sign stands at the title, whatever is written under it */}
      {r.sign ? <View style={{ height: font.size.body * font.lineHeight.body, justifyContent: "center" }}><Sign s={r.sign} /></View> : null}
      <View style={{ flex: 1, minWidth: 0, gap: spaceHalf.hair }}>
        <T v="body" w={w}>{r.title}</T>
        {r.note ? <T v="caption" tone="mut">{r.note}</T> : null}
        {r.sub ? <T v="caption" tone="mut">{r.sub}</T> : null}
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

/** `src` — the photo cut to the drawing's frame; none or broken — the same drawing on white, never an empty page */
export function PhotoPageView({ page, src }: { page: PhotoPage; src?: string }) {
  const [w, setW] = useState(0);
  const [broken, setBroken] = useState<string>();
  const sheet = w >= P.photo.paper.w ? page.paper : page.phone;
  return (
    <View testID="photo-page" onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)} style={{ gap: space[3] }}>
      <View style={{ gap: spaceHalf.hair }}>
        <T v="heading" w="semibold">{page.title}</T>
        {page.where ? <T v="caption" tone="mut">{page.where}</T> : null}
      </View>
      <Picture sheet={sheet} src={src === broken ? undefined : src} label={[page.title, page.where].filter(Boolean).join(", ")} onBroken={() => setBroken(src)} />
      {[...page.parts, ...(sheet.parts ?? [])].map((p, i) => <Table key={i} p={p} />)}
      {page.notes.length ? (
        <View style={{ gap: spaceHalf.hair }}>
          {page.notes.map((s, i) => <T key={i} v={i ? "caption" : "body"} w={i ? undefined : "semibold"} tone={i ? "mut" : "ink"}>{s}</T>)}
        </View>
      ) : null}
    </View>
  );
}
