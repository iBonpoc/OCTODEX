/**
 * The questions of a drawing's material (#5314): the gutter (profile, material, size, colour) and the downspout (kind, material, size, colour),
 * nothing filled in. «Новый чертёж» asks them all, each with «Решим позже» (`later`): a low row under the tiles, the first item of a list
 * (clock); «Не выбрано» asks only what is open. The errors and the way to the first question with no answer — the form's (`form`, DS §11 п.3).
 */
import { useEffect, useRef, type ComponentRef } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useI18n, type DictKey } from "@/i18n";
import { ColorField, type ColorChoice } from "@/ui/colorField";
import { OptionTiles } from "@/ui/optionTile";
import { useSheetBody } from "@/ui/overlays";
import type { PickerItem } from "@/ui/pickerSheet";
import { T, type IconKey } from "@/ui/primitives";
import { Anchored, type RequiredForm } from "@/ui/requiredForm";
import { SelectField } from "@/ui/selectField";
import { DS_KINDS, DS_SIZES, PROFILE_ICON, SIZES_BY_PROFILE } from "../canvas/attrs";
import type { OpenChoices } from "../canvas/undecided";
import { colorHex } from "../colorHex";
import type { Choices } from "../settings";
import { sizeText } from "../sizeText";
import { useColorLabel } from "./AttrPanel";
import { answer, AS_RUN, LATER, MILL, picked, shapeAsked, type MaterialAnswers } from "./materialAnswers";
import { askSizes } from "./newAsk";

const k = (s: string) => `mod.gutters.attr.${s}` as DictKey;

export function MaterialQuestions({ asked, a, onAnswer, ch, later, dsNow, form, jump }: {
  asked: OpenChoices;
  a: MaterialAnswers;
  onAnswer: (a: MaterialAnswers) => void;
  ch: Choices;
  /** each question may be left for later */
  later: boolean;
  /** the working downspout: its sizes are offered while the kind is not asked */
  dsNow: { shape: string; dsStyle?: string };
  form: RequiredForm;
  /** the question to bring into sight (`n` — the press) */
  jump?: { id: string; n: number } | null;
}) {
  const { t } = useI18n();
  const colorLabel = useColorLabel();
  const body = useSheetBody();
  const root = useRef<ComponentRef<typeof View>>(null);
  const at = useRef<Record<string, ComponentRef<typeof View> | null>>({});
  useEffect(() => {
    const node = jump && at.current[jump.id];
    if (!node || !root.current) return;
    root.current.measureInWindow((_x, top) => node.measureInWindow((_nx, y) => body?.scrollTo(Math.max(0, y - top))));
  }, [jump, body]);
  const place = (id: string) => (n: ComponentRef<typeof View> | null) => void (at.current[id] = n);
  const word = t("mod.gutters.open.later");
  const set = (part: "run" | "ds", key: string) => (v: string) => {
    form.field(`${part}.${key}`).clear();
    if (part === "ds" && key === "kind") form.field("ds.size").clear();
    onAnswer(answer(a, part, key, v));
  };
  const laterItem: PickerItem<string>[] = later ? [{ key: LATER, label: word, top: true, leading: { mark: "clock" } }] : [];
  const pick = t("mod.gutters.open.pick");
  const tiles = (id: string, label: string, testID: string, items: { key: string; label: string; icon: IconKey }[], value: string | undefined, on: (v: string) => void) => (
    <View ref={place(id)} collapsable={false}>
      <Anchored field={form.field(id)} label={label}>
        <OptionTiles label={label} testID={testID} items={items} low={later ? { key: LATER, label: word, icon: "clock" } : undefined} value={value} onChange={on} />
      </Anchored>
    </View>
  );
  const select = (id: string, label: string, testID: string, items: PickerItem<string>[], value: string | undefined, on: (v: string) => void, wait?: string) => (
    <View ref={place(id)} collapsable={false}>
      <SelectField labelAbove label={label} testID={testID} field={form.field(id)} disabled={!!wait} placeholder={wait ?? pick} items={items} value={value ?? null} onChange={on} />
    </View>
  );
  const colour = (id: string, testID: string, own: ColorChoice<string>[], value: string | undefined, on: (v: string) => void) => (
    <View ref={place(id)} collapsable={false}>
      <ColorField
        labelAbove
        label={t(k("color"))}
        testID={testID}
        field={form.field(id)}
        placeholder={pick}
        colors={[...own, ...(later ? [{ key: LATER, label: word, top: true, mark: "clock" as const }] : []), { key: MILL, label: t(k("f.mill")), top: true, none: true }, ...(ch.palette as readonly string[]).map((c) => ({ key: c, label: colorLabel(c), hex: colorHex(c) }))]}
        value={value ?? null}
        onChange={on}
      />
    </View>
  );
  const materials = ch.offer.materials.map((m) => ({ key: m, label: t(k(`m.${m}`)) }));
  const asRun = t("mod.gutters.open.asRun");
  const profile = (picked(a.run.profile) ?? ch.run.profile) as keyof typeof SIZES_BY_PROFILE;
  const shape = shapeAsked(a, dsNow);
  const noKind = asked.ds.includes("kind") && !a.ds.kind;
  const kindLater = a.ds.kind === LATER;
  const kinds = DS_KINDS.filter((x) => ch.offer.dsStyles.includes(x.style));
  return (
    <View ref={root} collapsable={false} style={{ gap: space[4] }}>
      {asked.run.length ? (
        <View testID="open-run" style={{ gap: space[3] }}>
          <T v="heading" w="semibold">{t("mod.gutters.draw.ask.run")}</T>
          {asked.run.includes("profile") ? tiles("run.profile", t(k("profile")), "open-profile", ch.offer.profiles.map((p) => ({ key: p, label: t(k(`p.${p}`)), icon: PROFILE_ICON[p] })), a.run.profile, set("run", "profile")) : null}
          {asked.run.includes("material") ? select("run.material", t(k("material")), "open-material", [...laterItem, ...materials], a.run.material, set("run", "material")) : null}
          {asked.run.includes("size") ? select("run.size", t(k("size")), "open-size", [...laterItem, ...askSizes(ch.offer.sizes[profile], SIZES_BY_PROFILE[profile]).map((x) => ({ key: x, label: `${x}″` }))], a.run.size, set("run", "size")) : null}
          {asked.run.includes("color") ? colour("run.color", "open-color", [], a.run.color, set("run", "color")) : null}
        </View>
      ) : null}
      {asked.ds.length ? (
        <View testID="open-ds" style={{ gap: space[3] }}>
          <T v="heading" w="semibold">{t("mod.gutters.draw.ask.ds")}</T>
          {asked.ds.includes("kind") ? tiles("ds.kind", t(k("dsKind")), "open-ds-kind", kinds.map((x) => ({ key: x.key, label: t(k(`kind.${x.key}`)), icon: x.icon })), a.ds.kind, set("ds", "kind")) : null}
          {asked.ds.includes("material") ? select("ds.material", t(k("material")), "open-ds-material", [{ key: AS_RUN, label: asRun, top: true }, ...laterItem, ...materials], a.ds.material, set("ds", "material")) : null}
          {asked.ds.includes("size") ? select("ds.size", t(k("size")), "open-ds-size", [...laterItem, ...(kindLater ? [] : askSizes(ch.offer.dsSizes[shape], DS_SIZES[shape]).map((x) => ({ key: x, label: sizeText(x) })))], a.ds.size, set("ds", "size"), noKind ? t("mod.gutters.open.kindFirst") : undefined) : null}
          {asked.ds.includes("color") ? colour("ds.color", "open-ds-color", [{ key: AS_RUN, label: asRun, top: true }], a.ds.color, set("ds", "color")) : null}
        </View>
      ) : null}
    </View>
  );
}
