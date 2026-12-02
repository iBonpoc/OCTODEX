/**
 * «Показать цвета клиенту» (#3611; founder 02.12: «как предложил дизайнер… да, окей, делаем»; «такой же… и наоборот»; #3646 the client's
 * language). The sheet the contractor hands to the client: «Gutters | Downspouts» on top, the company's palette on the arc (the shared
 * ArcColorPicker, DS §9б.6а — only in a sheet), a tap on the centre card shows the colour full screen with «Выбрать этот цвет». Chosen
 * for one part, the sheet goes on to the other; there «Same as Gutters · <colour>» gives the same in one press (both ways). Under it what
 * is chosen and «Готово». Every word here is the CLIENT's language (rule 7, #3646): the phone is in the client's hands. The colour's
 * name — as the company has it; «Gutters» / «Downspouts» — English everywhere (#2979). Nothing is written until «Готово».
 */
import { createContext, useState } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import type { DocLang } from "@/i18n";
import { tFor } from "@/i18n";
import { ArcColorPicker } from "@/ui/arcColorPicker";
import type { ColorChoice } from "@/ui/colorField";
import { Button, Segmented } from "@/ui/controls";
import { Sheet } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { RowView } from "@/ui/surfaces";
import { COLORS } from "../canvas/attrs";
import { colorHex } from "../colorHex";
import { nextTab, sameAs, type ClientColors, type PartKind } from "./showColorsRule";

/** the drawing's way to open the showing — the colour field of a gutter / downspout puts «Показать клиенту ›» first in its list */
export const ShowColorsOpen = createContext<(() => void) | null>(null);

const PART: Record<PartKind, string> = { gutters: "Gutters", downspouts: "Downspouts" };

export function ShowColors({ visible, onClose, onDone, palette, lang }: {
  visible: boolean;
  onClose: () => void;
  onDone: (c: ClientColors) => void;
  /** the company's palette (Gutters settings), the colour ids */
  palette: readonly string[];
  /** the client's language (docLanguageFor; no client — the company's) */
  lang: DocLang;
}) {
  const tc = tFor(lang);
  const name = (c: string) => ((COLORS as readonly string[]).includes(c) ? tc(`mod.gutters.attr.c.${c}` as never) : c);
  const colors: ColorChoice<string>[] = palette.map((c) => ({ key: c, label: name(c), hex: colorHex(c) }));
  const [tab, setTab] = useState<PartKind>("gutters");
  const [chosen, setChosen] = useState<ClientColors>({});
  const choose = (part: PartKind, c: string) => {
    const next = { ...chosen, [part]: c };
    setChosen(next);
    setTab(nextTab(next, part));
  };
  const same = sameAs(chosen, tab);
  const reset = () => { setTab("gutters"); setChosen({}); };
  const close = () => { reset(); onClose(); };
  const done = () => { const c = chosen; reset(); onDone(c); };
  const none = tc("mod.gutters.show.none");
  return (
    <Sheet visible={visible} onClose={close} title={tc("mod.gutters.show.title")} height="large" footer={
      <View style={{ gap: space[2] }}>
        {same ? (
          <View testID="show-same">
            <Button variant="secondary" full label={tc(same.from === "gutters" ? "mod.gutters.show.sameGutters" : "mod.gutters.show.sameDs", { c: name(same.color) })} onPress={() => choose(tab, same.color)} />
          </View>
        ) : null}
        <View testID="show-summary">
          <RowView style={{ justifyContent: "space-between", gap: space[2] }}>
            <T v="caption" tone="mut">{`Gutters: ${chosen.gutters ? name(chosen.gutters) : none}`}</T>
            <T v="caption" tone="mut">{`Downspouts: ${chosen.downspouts ? name(chosen.downspouts) : none}`}</T>
          </RowView>
        </View>
        <View testID="show-done"><Button full label={tc("mod.gutters.show.done")} disabled={!chosen.gutters && !chosen.downspouts} onPress={done} /></View>
      </View>
    }>
      <View testID="show-colors" style={{ gap: space[3] }}>
        <Segmented full testID="show-part" items={(["gutters", "downspouts"] as const).map((p) => ({ key: p, label: PART[p] }))} value={tab} onChange={setTab} />
        <ArcColorPicker
          key={tab}
          testID={`show-arc-${tab}`}
          title={tc("mod.gutters.show.pick", { part: PART[tab] })}
          group={PART[tab]}
          clientLang={lang}
          colors={colors}
          value={chosen[tab] ?? null}
          onChange={(c) => choose(tab, c)}
        />
        <T v="caption" tone="mut" style={{ textAlign: "center" }}>{tc("mod.gutters.show.hint")}</T>
      </View>
    </Sheet>
  );
}
