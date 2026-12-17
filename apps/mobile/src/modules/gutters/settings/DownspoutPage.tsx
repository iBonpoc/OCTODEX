/**
 * «Настройки Gutters → Downspout» (#4463): what every new downspout starts with — its shape and size, kind, metal, colour, what is at
 * the bottom and how long; «Стены обычно» — one line (founder 16.12: the drawing does not ask the wall any more), it gives the screws
 * or anchors of the client's estimate (#4335). «Что показывать на чертеже» — one row «›», a sheet of checks (DS А4).
 */
import { useState } from "react";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { T } from "@/ui/primitives";
import { SelectField } from "@/ui/selectField";
import { Card } from "@/ui/surfaces";
import { DS_BOTTOMS, DS_SHAPES, DS_SIZES, DS_STYLES, MILL_ONLY, WALLS } from "../canvas/attrs";
import { BOTTOM_HAS_LEN, BOTTOM_LEN_FT } from "../settings";
import { sizeText } from "../sizeText";
import { a, k, OfferSheet, SettingsPage, Step, useGutterSettings, v2, Warned } from "./useGutterSettings";

export default function DownspoutSettingsPage() {
  const s = useGutterSettings();
  const { t, ch, setDs, colorLabel } = s;
  const [open, setOpen] = useState(false);
  const offer = ch.offer;
  const ds = ch.ds;
  const gauges = offer.gauges[ds.material] ?? [];
  const shown = [
    DS_SHAPES.flatMap((sh) => offer.dsSizes[sh].map(sizeText)).join(" "),
    offer.dsStyles.map((x) => t(a(`st.${x}`))).join(", "),
    offer.bottoms.map((b) => t(a(`b.${b}`))).join(", "),
  ].join(" · ");
  return (
    <SettingsPage s={s} title={t(v2("row.downspout"))} part="downspout">
      <Card>
        <Warned at="gset-ds-shape">
          <SelectField label={t(a("shape"))} testID="gset-ds-shape" items={DS_SHAPES.map((x) => ({ key: x, label: t(a(`sh.${x}`)) }))} value={ds.shape} onChange={(v) => setDs("shape", v)} />
        </Warned>
        <Warned at="gset-ds-size">
          <SelectField label={t(a("size"))} testID="gset-ds-size" items={offer.dsSizes[ds.shape].map((x) => ({ key: x, label: sizeText(x) }))} value={ds.size} onChange={(v) => setDs("size", v)} />
        </Warned>
        <Warned at="gset-ds-style">
          <SelectField label={t(a("dsStyle"))} testID="gset-ds-style" items={offer.dsStyles.map((x) => ({ key: x, label: t(a(`st.${x}`)) }))} value={ds.dsStyle} onChange={(v) => setDs("dsStyle", v)} />
        </Warned>
        <Warned at="gset-ds-material">
          <SelectField label={t(a("material"))} testID="gset-ds-material" items={offer.materials.map((m) => ({ key: m, label: t(a(`m.${m}`)) }))} value={ds.material} onChange={(v) => setDs("material", v)} />
        </Warned>
        {gauges.length ? (
          <Warned at="gset-ds-gauge">
            <SelectField label={t(a("gauge"))} testID="gset-ds-gauge" items={gauges.map((g) => ({ key: g, label: g }))} value={ds.gauge ?? gauges[0]!} onChange={(v) => setDs("gauge", v)} />
          </Warned>
        ) : null}
        {MILL_ONLY.has(ds.material) ? null : (
          <Warned at="gset-ds-finish">
            <SelectField label={t(a("finish"))} testID="gset-ds-finish" items={(["painted", "mill"] as const).map((f) => ({ key: f, label: t(a(`f.${f}`)) }))} value={ds.finish} onChange={(v) => setDs("finish", v)} />
          </Warned>
        )}
        {ds.finish === "painted" && !MILL_ONLY.has(ds.material) ? (
          <Warned at="gset-ds-color">
            <SelectField label={t(a("color"))} testID="gset-ds-color" items={ch.palette.map((c) => ({ key: c, label: colorLabel(c) }))} value={ds.color ?? ch.palette[0]!} onChange={(v) => setDs("color", v)} />
          </Warned>
        ) : null}
        <Warned at="gset-ds-bottom">
          <SelectField label={t(a("bottom"))} testID="gset-ds-bottom" items={offer.bottoms.map((b) => ({ key: b, label: t(a(`b.${b}`)) }))} value={ds.bottom} onChange={(v) => setDs("bottom", v)} />
        </Warned>
        {/* #4158: the length a bottom with one takes when it is picked (written into the downspout, seen and changed there) */}
        {BOTTOM_HAS_LEN.has(ds.bottom) ? (
          <Step id="gset-ds-bottomLen" label={t(k("dsBottomLen"))} unit="ft" value={ds.bottomLenFt} range={BOTTOM_LEN_FT} onChange={(v) => setDs("bottomLenFt", v)} />
        ) : null}
        {/* #4335: the wall gives the screws or anchors of the estimate; one line here, never asked on the drawing (founder 16.12) */}
        <Warned at="gset-ds-wall">
          <SelectField label={t(v2("dsWall"))} testID="gset-ds-wall" items={WALLS.map((w) => ({ key: w, label: t(a(`w.${w}`)) }))} value={ds.wall} onChange={(v) => setDs("wall", v)} />
        </Warned>
        <T v="caption" tone="mut">{t(v2("dsWallHint"))}</T>
      </Card>

      <ListGroup title={t(v2("showOnDrawing"))} testID="gset-ds-offer">
        <GroupRow testID="gset-offer-ds" title={t(v2("dsShow"))} subtitle={shown} subtitleLines={2} chevron onPress={() => setOpen(true)} />
      </ListGroup>

      <OfferSheet s={s} visible={open} onClose={() => setOpen(false)} title={t(v2("dsShow"))} testID="gset-ds-sheet"
        lists={[
          ...DS_SHAPES.map((sh) => ({ id: `gset-ds-${sh}`, label: t(k("dsSizesOf"), { what: t(a(`sh.${sh}`)) }), group: "dsSizes" as const, sub: sh, items: DS_SIZES[sh].map((x) => ({ key: x, title: sizeText(x) })), value: offer.dsSizes[sh] })),
          { id: "gset-ds-styles", label: t(k("dsStyles")), group: "dsStyles", sub: null, items: DS_STYLES.map((x) => ({ key: x, title: t(a(`st.${x}`)) })), value: offer.dsStyles },
          { id: "gset-bottoms", label: t(k("bottoms")), group: "bottoms", sub: null, items: DS_BOTTOMS.map((b) => ({ key: b, title: t(a(`b.${b}`)) })), value: offer.bottoms },
        ]} />
    </SettingsPage>
  );
}
