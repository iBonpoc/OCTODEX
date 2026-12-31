/**
 * «Настройки Gutters → Gutter» (#4463): what every new gutter drawn on the canvas starts with — the form, size, metal, thickness, paint
 * and colour (one value each, DS §9 А2 — a menu «⌄» or a list «›»); what the canvas offers at all — «Что показывать на чертеже», rows
 * «›» with a sheet of checks (А4). On a house the gutter is changed on the drawing.
 */
import { useState } from "react";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { SelectField } from "@/ui/selectField";
import { Card } from "@/ui/surfaces";
import { GAUGES_BY_MATERIAL, MATERIALS, MILL_ONLY, OFFERED_PROFILES, SIZES_BY_PROFILE } from "../canvas/attrs";
import { a, inch, k, OfferSheet, SettingsPage, useGutterSettings, v2, Warned } from "./useGutterSettings";

export default function GutterSettingsPage() {
  const s = useGutterSettings();
  const { t, ch, setRun, colorLabel } = s;
  const [open, setOpen] = useState<null | "shapes" | "metals">(null);
  const offer = ch.offer;
  const gauges = offer.gauges[ch.run.material] ?? [];
  const metals = offer.materials.map((m) => [t(a(`m.${m}`)), ...((GAUGES_BY_MATERIAL[m] ?? []).length ? offer.gauges[m] ?? [] : [])].join(" ")).join(" · ");
  const shapes = offer.profiles.map((p) => `${t(a(`p.${p}`))} ${offer.sizes[p].map(inch).join(" ")}`).join(" · ");
  return (
    <SettingsPage s={s} title={t(v2("row.gutter"))} part="gutter">
      <Card>
        <Warned at="gset-run-profile">
          <SelectField label={t(a("profile"))} testID="gset-run-profile" items={offer.profiles.map((p) => ({ key: p, label: t(a(`p.${p}`)) }))} value={ch.run.profile} onChange={(v) => setRun("profile", v)} />
        </Warned>
        <Warned at="gset-run-size">
          <SelectField label={t(a("size"))} testID="gset-run-size" items={offer.sizes[ch.run.profile].map((x) => ({ key: x, label: inch(x) }))} value={ch.run.size} onChange={(v) => setRun("size", v)} />
        </Warned>
        <Warned at="gset-run-material">
          <SelectField label={t(a("material"))} testID="gset-run-material" items={offer.materials.map((m) => ({ key: m, label: t(a(`m.${m}`)) }))} value={ch.run.material} onChange={(v) => setRun("material", v)} />
        </Warned>
        {gauges.length ? (
          <Warned at="gset-run-gauge">
            <SelectField label={t(a("gauge"))} testID="gset-run-gauge" items={gauges.map((g) => ({ key: g, label: g }))} value={ch.run.gauge ?? gauges[0]!} onChange={(v) => setRun("gauge", v)} />
          </Warned>
        ) : null}
        {MILL_ONLY.has(ch.run.material) ? null : (
          <Warned at="gset-run-finish">
            <SelectField label={t(a("finish"))} testID="gset-run-finish" items={(["painted", "mill"] as const).map((f) => ({ key: f, label: t(a(`f.${f}`)) }))} value={ch.run.finish} onChange={(v) => setRun("finish", v)} />
          </Warned>
        )}
        {ch.run.finish === "painted" && !MILL_ONLY.has(ch.run.material) ? (
          // the one big list of colours (founder 16.12): long — the list with its search opens by itself (DS Б0)
          <Warned at="gset-run-color">
            <SelectField label={t(a("color"))} testID="gset-run-color" items={ch.palette.map((c) => ({ key: c, label: colorLabel(c) }))} value={ch.run.color ?? ch.palette[0]!} onChange={(v) => setRun("color", v)} />
          </Warned>
        ) : null}
      </Card>

      <ListGroup title={t(v2("showOnDrawing"))} testID="gset-offer">
        <GroupRow testID="gset-offer-shapes" title={t(v2("shapesSizes"))} subtitle={shapes} subtitleLines={2} chevron onPress={() => setOpen("shapes")} />
        <GroupRow testID="gset-offer-metals" title={t(v2("metalsGauges"))} subtitle={metals} subtitleLines={2} chevron onPress={() => setOpen("metals")} />
      </ListGroup>

      <OfferSheet s={s} visible={open === "shapes"} onClose={() => setOpen(null)} title={t(v2("shapesSizes"))} testID="gset-shapes-sheet" intro={t(k("offerHint"))}
        lists={[
          { id: "gset-profiles", label: t(k("profiles")), group: "profiles", sub: null, items: OFFERED_PROFILES.map((p) => ({ key: p, title: t(a(`p.${p}`)) })), value: offer.profiles },
          ...OFFERED_PROFILES.map((p) => ({
            id: `gset-sizes-${p}`, label: t(k("sizesOf"), { what: t(a(`p.${p}`)) }), group: "sizes" as const, sub: p, items: SIZES_BY_PROFILE[p].map((x) => ({ key: x, title: inch(x) })), value: offer.sizes[p],
            shownIf: (d: Record<string, string[]>) => (d["gset-profiles"] ?? []).includes(p),
          })),
        ]} />
      <OfferSheet s={s} visible={open === "metals"} onClose={() => setOpen(null)} title={t(v2("metalsGauges"))} testID="gset-metals-sheet"
        lists={[
          { id: "gset-materials", label: t(k("materials")), group: "materials", sub: null, items: MATERIALS.map((m) => ({ key: m, title: t(a(`m.${m}`)) })), value: offer.materials },
          ...MATERIALS.filter((m) => (GAUGES_BY_MATERIAL[m] ?? []).length).map((m) => ({
            id: `gset-gauges-${m}`, label: t(k("gaugesOf"), { what: t(a(`m.${m}`)) }), group: "gauges" as const, sub: m, items: (GAUGES_BY_MATERIAL[m] ?? []).map((g) => ({ key: g, title: g })), value: offer.gauges[m] ?? [],
            shownIf: (d: Record<string, string[]>) => (d["gset-materials"] ?? []).includes(m),
          })),
        ]} />
    </SettingsPage>
  );
}
