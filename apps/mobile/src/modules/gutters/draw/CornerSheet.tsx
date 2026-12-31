/**
 * The corner's sheet (#1276, founder 12.11: «чертёж угла — каша, ничего не понятно»; spec 33 §1): from the top — the kind (outside / inside) as two
 * pictures with their words and one line what it changes; the drawing of the corner (two gutters from above as strips, the wall solid, the face
 * dashed, the cut line, the arc with its degrees); under it a table for each piece — along the wall, along the face, the cut; one line that the
 * measure is rough; the splash guard of an inside corner; «Разъединить угол»; the triangle for an angle taken on site.
 * The sheet only shows and asks: the drawing's edits are the owner's (`DrawScreen`).
 */
import { useState } from "react";
import { View } from "react-native";
import { component, radius, size as sizes, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { OptionTiles } from "@/ui/optionTile";
import { ToggleRow } from "@/ui/toggleRow";
import { Collapsible } from "@/ui/collapsible";
import { T } from "@/ui/primitives";
import { Card, ListRow, RowView } from "@/ui/surfaces";
import { ABOUT, fmtLen, type LenFormat } from "../canvas/format";
import { cutDeg } from "../canvas/cornerAngle";
import { partNos } from "../canvas/partNo";
import { runLengthIn, type CornerCutRun, type Drawing, type FoundCorner } from "../geometry";
import { CornerSketch, CornerTriangle } from "./CornerSketch";

export function CornerSheet({ d, f, cut, fmt, tape, splashOn, onKind, onSplash, onSplit, onAngle, method, joint, onDetach }: {
  /** a joint of three ends or more (#4096): each gutter at it, by its number on the drawing — a row «Отсоединить Gutter N» each */
  joint?: { id: string; end: 0 | 1; n: number }[];
  onDetach?: (id: string, end: 0 | 1) => void;
  /** the way it is made (spec 72 §4: from the gutter's «Ещё» to here) — the owner's field */
  method?: React.ReactNode;
  d: Drawing;
  f: FoundCorner;
  cut: { angleDeg: number; runs: CornerCutRun[] } | null;
  fmt: LenFormat;
  /** the lengths were taped (not rough) */
  tape: boolean;
  splashOn: boolean;
  onKind: (kind: "in" | "out") => void;
  onSplash: (on: boolean) => void;
  onSplit: () => void;
  onAngle: (deg: number) => void;
}) {
  const { t } = useI18n();
  const { c } = useTheme();
  const [sketchW, setSketchW] = useState(0);
  const kind = f.kind === "in" ? "in" : "out";
  /** #3557: a length read off a photo is not cut by as if measured */
  const about = (id: string) => (d.runs.some((r) => r.id === id && r.byPhoto) ? ABOUT : "");
  const isJoint = !!joint && joint.length >= 3 && !!onDetach;
  return (
    <View testID="corner-sheet" style={{ gap: space[3] }}>
      {f.kind === "bay" ? <T tone="mut">{t("mod.gutters.attr.ck.bay")}</T> : null}
      {/* the kind and «Разъединить» (DS §9 А2б — the corner is the tiles' first place; founder 16.11 «Наружный, внутренний и разъединить…
          3 кнопки»; #3066 — it was an own pair of pills on Press, rule 29): two tiles to choose, the action apart; the names are the supplier's
          (Berger «Miter - Outside or Inside», #2979) in every language */}
      <OptionTiles
        testID="corner-kind"
        label={t("mod.gutters.draw.cornerTitle")}
        items={[
          { key: "out" as const, label: t("mod.gutters.attr.ck.out"), icon: "cornerOut" as const },
          { key: "in" as const, label: t("mod.gutters.attr.ck.in"), icon: "cornerIn" as const },
        ]}
        value={f.kind === "bay" ? null : kind}
        onChange={onKind}
        // a joint of three (#4096, design review п.2): no «Разъединить» of one pair beside «Отсоединить Gutter N» — one action, one place
        action={isJoint ? undefined : { label: t("mod.gutters.draw.cornerSplitShort"), icon: "unlink", onPress: onSplit, testID: "corner-split" }}
      />
      <T v="caption" tone="mut">{t("mod.gutters.draw.cornerNote")}</T>
      {/* a joint of three (#4096, founder #4092: «разъединить эти гаттерсы я не могу»; spec 33 П35): it moves whole by a hold; here any one
          gutter leaves it — a row each, as a menu of actions in a window (ListRow in one Card, rule 12); «Вернуть» 5 s puts it back */}
      {isJoint ? (
        <View testID="corner-joint" style={{ gap: space[2] }}>
          <T v="caption" w="semibold">{t("mod.gutters.draw.jointTitle")}</T>
          {/* design review #4096: a gutter is known on the canvas by its length (no numbers there) — «Gutter 1 · 19′»; no icon on the rows
              (the same picture on each would repeat, rule 32); rows of a choice window's height */}
          <Card>
            {joint!.map((j) => {
              const r = d.runs.find((x) => x.id === j.id);
              return (
                <View key={`${j.id}:${j.end}`} testID={`corner-detach-${j.id}`}>
                  <ListRow title={t("mod.gutters.draw.jointDetach", { n: j.n, len: r ? about(r.id) + fmtLen(runLengthIn(r), fmt) : "" })} chevron={false} minHeight={component.rowOption} onPress={() => onDetach!(j.id, j.end)} />
                </View>
              );
            })}
          </Card>
          <T v="caption" tone="mut">{t("mod.gutters.draw.jointNote")}</T>
        </View>
      ) : null}
      {/* the splash guard of an inside corner, right under its kind (reviews #3066: it goes into the estimate — not below the fold): a ToggleRow (DS А5) */}
      {f.kind === "in" ? <ToggleRow testID="corner-splash" label={t("mod.gutters.draw.splash")} caption={t("mod.gutters.tg.splash")} value={splashOn} onChange={onSplash} /> : null}
      {method}
      {/* spec 72 §4.5 (#3300, founder 01.12: «чертежи, которые раскрываются… однотипные»): the sketch, «Раскрой» and «Угол по замеру» —
          sections of one make (Collapsible, DS §19а): «Раскрой» first and open (design-review #3300: seen without scrolling on 390), the sketch
          and the triangle folded */}
      {cut ? (
        <Collapsible title={t("mod.gutters.draw.cutTitle")} defaultOpen testID="corner-sec-cut">
        <View testID="corner-cut" style={{ gap: space[2] }}>
          <View testID="corner-cut-angle"><T v="caption" tone="mut">{t("mod.gutters.draw.cutAngle", { deg: cut.angleDeg })}</T></View>
          {/* a card for each piece: along the wall · along the face · the cut */}
          {cut.runs.map((r) => (
            <View key={r.id} testID={`corner-cut-${r.id}`}><Card inner style={{ gap: space[2] }}>
              <T v="caption" w="semibold">{t("mod.gutters.draw.cutRun", { n: partNos(d).run.get(r.id) ?? 0 })}</T>
              <RowView style={{ gap: space[3], alignItems: "flex-start" }}>
                <View style={{ flex: 1 }}>
                  <T v="caption" tone="mut">{t("mod.gutters.draw.cutWallCol")}</T>
                  <View testID="cut-back"><T v="body" tabular>{about(r.id) + fmtLen(r.backIn, fmt)}</T></View>
                </View>
                <View style={{ flex: 1 }}>
                  <T v="caption" tone="mut">{t("mod.gutters.draw.cutFaceCol")}</T>
                  <View testID="cut-front"><T v="body" w="semibold" tabular>{about(r.id) + fmtLen(r.frontIn, fmt)}</T></View>
                </View>
                <View style={{ flex: 1 }}>
                  <T v="caption" tone="mut">{t("mod.gutters.draw.cutMiter")}</T>
                  {/* spec 77 §4.2 (#3442): the cut to 0.1° («46.4°»), not to a half — the saw is set by it */}
                  <View testID="cut-miter"><T v="body" tabular>{`${cutDeg(cut.angleDeg)}°`}</T></View>
                </View>
              </RowView>
            </Card></View>
          ))}
          {cut.runs.some((r) => about(r.id)) ? <View testID="corner-cut-photo"><T v="caption" tone="mut">{t("mod.gutters.pdf.byPhoto")}</T></View> : null}
          {/* the measure is rough: ONE line, at the bottom of the cut */}
        </View>
        </Collapsible>
      ) : null}
      <Collapsible title={t("mod.gutters.draw.triTitle")} testID="corner-sec-tri">
        <CornerTriangle key={f.id} d={d} f={f} onAngle={onAngle} bare />
      </Collapsible>
      {/* spec 77 §4.4 С6 (#3442): the small drawing at the bottom — under «Раскрой» and «Угол по замеру»; only the letters and the degrees on it */}
      {cut ? (
        <Collapsible title={t("mod.gutters.win.sketch")} testID="corner-sec-sketch">
          <View style={{ gap: space[2] }}>
            <View onLayout={(e) => setSketchW(e.nativeEvent.layout.width)}>
              {sketchW > 0 ? <CornerSketch d={d} f={f} cut={cut.runs} w={sketchW} angleDeg={cut.angleDeg} fmt={fmt} /> : null}
            </View>
            {/* the key of the drawing (#3078): its numbers are the gutters of «Раскрой» above, where the lengths are */}
            <View testID="corner-sketch-key"><T v="caption" tone="mut">{t("mod.gutters.draw.sketchKey")}</T></View>
          </View>
        </Collapsible>
      ) : null}
    </View>
  );
}
