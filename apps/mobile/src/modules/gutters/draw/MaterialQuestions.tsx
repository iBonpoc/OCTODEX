/**
 * The questions of a drawing's material (#5314): the gutter (profile, size, colour) and the downspout (kind, size, colour), nothing filled in.
 * «Новый чертёж» asks them all, each with «Решим позже» (`later`); «Не выбрано» asks only what is open. Tiles 3 + 3 (DS §9 А2б, the second row):
 * the sixth is «Решим позже», the names whole on 390; a list has it first, its own group.
 */
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useI18n, type DictKey } from "@/i18n";
import { ColorField } from "@/ui/colorField";
import { OptionTiles } from "@/ui/optionTile";
import { T, type IconKey } from "@/ui/primitives";
import { SelectField } from "@/ui/selectField";
import { DS_KINDS, DS_SIZES, PROFILE_ICON, SIZES_BY_PROFILE } from "../canvas/attrs";
import type { OpenChoices } from "../canvas/undecided";
import { colorHex } from "../colorHex";
import type { Choices } from "../settings";
import { sizeText } from "../sizeText";
import { useColorLabel } from "./AttrPanel";
import { answer, AS_RUN, LATER, MILL, shapeAsked, type MaterialAnswers } from "./materialAnswers";
import { askSizes } from "./newAsk";

const k = (s: string) => `mod.gutters.attr.${s}` as DictKey;

export function MaterialQuestions({ asked, a, onAnswer, ch, later, dsNow }: {
  asked: OpenChoices;
  a: MaterialAnswers;
  onAnswer: (a: MaterialAnswers) => void;
  ch: Choices;
  /** each question may be left for later */
  later: boolean;
  /** the working downspout: its sizes are offered while the kind is not asked */
  dsNow: { shape: string; dsStyle?: string };
}) {
  const { t } = useI18n();
  const colorLabel = useColorLabel();
  const word = t("mod.gutters.open.later");
  const set = (part: "run" | "ds", key: string) => (v: string) => onAnswer(answer(a, part, key, v));
  const first = later ? [{ key: LATER, label: word, top: true }] : [];
  const pick = t("mod.gutters.open.pick");
  /** 3 in a row, the rest and «Решим позже» under them */
  const tiles = (label: string, testID: string, items: { key: string; label: string; icon: IconKey }[], value: string | undefined, on: (v: string) => void) => {
    const all = [...items, ...(later ? [{ key: LATER, label: word, icon: "clock" as const }] : [])];
    return (
      <View style={{ gap: space[1] }}>
        <T v="caption" tone="mut">{label}</T>
        <OptionTiles label={label} testID={testID} items={all.slice(0, 3)} more={all.slice(3)} value={value} onChange={on} />
      </View>
    );
  };
  const colours = (own: { key: string; label: string; none?: boolean }[]) => [
    ...first,
    ...own.map((x) => ({ ...x, top: true })),
    { key: MILL, label: t(k("f.mill")), top: true, none: true },
    ...(ch.palette as readonly string[]).map((c) => ({ key: c, label: colorLabel(c), hex: colorHex(c) })),
  ];
  const profile = (a.run.profile && a.run.profile !== LATER ? a.run.profile : ch.run.profile) as keyof typeof SIZES_BY_PROFILE;
  const shape = shapeAsked(a, dsNow);
  const noKind = asked.ds.includes("kind") && !a.ds.kind;
  const kindLater = a.ds.kind === LATER;
  const kinds = DS_KINDS.filter((x) => ch.offer.dsStyles.includes(x.style));
  return (
    <>
      {asked.run.length ? (
        <View testID="open-run" style={{ gap: space[3] }}>
          <T v="heading" w="semibold">{t("mod.gutters.draw.ask.run")}</T>
          {asked.run.includes("profile") ? tiles(t(k("profile")), "open-profile", ch.offer.profiles.map((p) => ({ key: p, label: t(k(`p.${p}`)), icon: PROFILE_ICON[p] })), a.run.profile, set("run", "profile")) : null}
          {asked.run.includes("size") ? <SelectField labelAbove label={t(k("size"))} testID="open-size" placeholder={pick} items={[...first, ...askSizes(ch.offer.sizes[profile], SIZES_BY_PROFILE[profile]).map((x) => ({ key: x, label: `${x}″` }))]} value={a.run.size ?? null} onChange={set("run", "size")} /> : null}
          {asked.run.includes("color") ? <ColorField labelAbove label={t(k("color"))} testID="open-color" placeholder={pick} colors={colours([])} value={a.run.color ?? null} onChange={set("run", "color")} /> : null}
        </View>
      ) : null}
      {asked.ds.length ? (
        <View testID="open-ds" style={{ gap: space[3] }}>
          <T v="heading" w="semibold">{t("mod.gutters.draw.ask.ds")}</T>
          {asked.ds.includes("kind") ? tiles(t(k("dsKind")), "open-ds-kind", kinds.map((x) => ({ key: x.key, label: t(k(`kind.${x.key}`)), icon: x.icon })), a.ds.kind, set("ds", "kind")) : null}
          {asked.ds.includes("size") ? <SelectField labelAbove label={t(k("size"))} testID="open-ds-size" disabled={noKind} placeholder={noKind ? t("mod.gutters.open.kindFirst") : pick} items={[...first, ...(kindLater ? [] : askSizes(ch.offer.dsSizes[shape], DS_SIZES[shape]).map((x) => ({ key: x, label: sizeText(x) })))]} value={a.ds.size ?? null} onChange={set("ds", "size")} /> : null}
          {asked.ds.includes("color") ? <ColorField labelAbove label={t(k("color"))} testID="open-ds-color" placeholder={pick} colors={colours([{ key: AS_RUN, label: t("mod.gutters.open.asRun") }])} value={a.ds.color ?? null} onChange={set("ds", "color")} /> : null}
        </View>
      ) : null}
    </>
  );
}
