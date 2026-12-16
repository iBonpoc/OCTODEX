/**
 * «Настройки Gutters → Крепления» (#4463): the hangers the company works with, by family (K-Style, Fascia, Box · Half Round, Euro —
 * spec П18.6), each with its step; one of a family is «обычное» — a new gutter gets it. A tap on a hanger opens its sheet (the step,
 * the spike's length by size, «Сделать обычным»); «Какими работаем ›» — a sheet of checks (DS А4). No «край × крепление» table.
 * The step is one for every hanger for now (rules.hangerSpacingIn) — the sheet says so; a step per hanger is К1 (the estimate's count).
 */
import { useState } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { SPIKE_LENGTHS } from "@octo/estimating-engine";
import { Button } from "@/ui/controls";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { Sheet } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { SelectField } from "@/ui/selectField";
import { familyKits, RULE_NUMS, setPath, SPIKE_SIZES } from "../settings";
import { a, FieldWarn, inch, k, OfferSheet, SettingsPage, Step, Switch, useGutterSettings, v2, Warned } from "./useGutterSettings";

/** the two families: the profile that names the family's «обычное», and every profile of it (each gets the same «обычное») */
const FAMILIES = [
  { fam: "k", profile: "k", profiles: ["k", "fascia", "box"] },
  { fam: "half_round", profile: "half_round", profiles: ["half_round", "euro"] },
] as const;
const SPIKE = "spike";

export default function HangersSettingsPage() {
  const s = useGutterSettings();
  const { t, ch, rules, use, raw, save, put, setRule } = s;
  const [kit, setKit] = useState<string | null>(null);
  const [list, setList] = useState<(typeof FAMILIES)[number]["fam"] | null>(null);
  const mount = ch.run.mount;
  const every = t(v2("kitEvery"), { n: inch(rules.hangerSpacingIn) });
  const spikes = SPIKE_SIZES.map((sz) => t(v2("spikeFor"), { len: inch(use.spikeLenIn[sz]!), size: inch(sz) })).join(" · ");
  const famOf = (id: string) => FAMILIES.find((f) => familyKits(f.profile).includes(id))!;
  const isDefault = (id: string) => ch.hangerByMount[famOf(id).profile][mount] === id;
  /** «Сделать обычным»: every profile of the family gets it for the edge a new gutter has (one save, one «Отменить») */
  const makeDefault = (id: string) => {
    let next: Record<string, unknown> = raw as Record<string, unknown>;
    for (const p of famOf(id).profiles) next = setPath(next, ["hangerByMount", p, mount], id);
    save(next, "gset-hanger-default");
  };
  const open = kit;
  return (
    <SettingsPage s={s} title={t(v2("row.hangers"))} part="hangers">
      {FAMILIES.map((f) => {
        const kits = familyKits(f.profile);
        const on = ch.offer.hangers.filter((id) => kits.includes(id));
        return (
          <ListGroup key={f.fam} title={t(v2(`fam.${f.fam}`))} testID={`gset-hangers-${f.fam}`}>
            {on.map((id) => (
              <GroupRow
                key={id}
                testID={`gset-hanger-${id}`}
                title={t(a(`k.${id}`))}
                subtitle={[every, ...(id === SPIKE && use.spikeBySize ? [spikes] : []), ...(isDefault(id) ? [t(v2("kitDefault"))] : [])].join(" · ")}
                subtitleLines={2}
                chevron
                onPress={() => setKit(id)}
              />
            ))}
            <GroupRow testID={`gset-hangers-${f.fam}-which`} title={t(v2("whichKits"))} subtitle={t(v2("nOfM"), { n: on.length, m: kits.length })} chevron onPress={() => setList(f.fam)} />
          </ListGroup>
        );
      })}

      <Sheet visible={!!open} onClose={() => setKit(null)} title={open ? t(a(`k.${open}`)) : ""}>
        {open ? (
          <View style={{ gap: space[3] }} testID="gset-hanger-sheet">
            <Step id="gset-rule-hangerSpacingIn" label={t(v2("step"))} unit={t(k("in"))} value={rules.hangerSpacingIn} range={RULE_NUMS.hangerSpacingIn} onChange={(v) => setRule("hangerSpacingIn", v)} />
            <T v="caption" tone="mut">{t(v2("stepAll"))}</T>
            {open === SPIKE ? (
              <Switch id="gset-use-spikeBySize" label={t(v2("spikeBySize"))} caption={t(k("u.rebindHint"))} value={use.spikeBySize} onChange={(v) => put("gset-use-spikeBySize", ["use", "spikeBySize"], v)}>
                {SPIKE_SIZES.map((sz) => (
                  <Warned key={sz} at={`gset-use-spike-${sz}`}>
                    <SelectField label={t(k("u.spike"), { size: inch(sz) })} testID={`gset-use-spike-${sz}`} items={SPIKE_LENGTHS.map((x) => ({ key: x, label: inch(x) }))} value={use.spikeLenIn[sz]!} onChange={(x) => put(`gset-use-spike-${sz}`, ["use", "spikeLenIn", sz], x)} />
                  </Warned>
                ))}
              </Switch>
            ) : null}
            {isDefault(open) ? (
              <View testID="gset-hanger-is-default"><T v="caption" tone="mut">{t(v2("isDefault"))}</T></View>
            ) : s.ro ? null : (
              // code review №1: only the owner / admin changes it (module_save_settings) — no button for the office or a module that is off
              <Button testID="gset-hanger-default" label={t(v2("makeDefault"))} variant="secondary" full onPress={() => makeDefault(open)} />
            )}
            <FieldWarn at="gset-hanger-default" />
          </View>
        ) : null}
      </Sheet>

      {FAMILIES.map((f) => {
        const kits = familyKits(f.profile);
        return (
          <OfferSheet key={f.fam} s={s} visible={list === f.fam} onClose={() => setList(null)} title={t(v2("whichKits"))} testID={`gset-hangers-${f.fam}-sheet`}
            lists={[{ id: `gset-hangers-${f.fam}-list`, label: t(v2(`fam.${f.fam}`)), group: "hangers", sub: null, items: kits.map((id) => ({ key: id, title: t(a(`k.${id}`)) })), value: ch.offer.hangers.filter((id) => kits.includes(id)), known: kits }]} />
        );
      })}
    </SettingsPage>
  );
}
