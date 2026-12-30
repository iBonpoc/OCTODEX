/**
 * #5517 (the founder 30.12: «по поводу изменить число elbow, outlet и крепеж… нужно спрашивать»): one question after the quantity of a module's line
 * was changed — the other lines that go with it, their numbers now and after (the module's own count, `linkedQtyOf`), «Оставить» and «Изменить» side
 * by side. What the person typed and what cannot be told is said apart and never changed. Closing it keeps everything as it is.
 */
import { View } from "react-native";
import { component, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import type { LinkedQty } from "@/modules/registry";
import { shownQty } from "@/features/estimateDoc";
import { Sheet, SheetScroll } from "@/ui/overlays";
import { ButtonPair } from "@/ui/pairs";
import { T } from "@/ui/primitives";
import { Divider, ListRow, SectionTitle } from "@/ui/surfaces";

export function LinkedQtySheet({ ask, visible, onAnswer, onExited }: { ask: LinkedQty | null; visible: boolean; onAnswer: (change: boolean) => void; onExited: () => void }) {
  const { t } = useI18n();
  if (!ask) return null;
  const said = (to: readonly string[]) => (to.length > 2 ? `${shownQty(to[0]!)}–${shownQty(to[to.length - 1]!)}` : to.map((q) => shownQty(q)).join(` ${t("est.linked.or")} `));
  const rows = (list: readonly { id: string; name: string; right: string; sub?: string }[], kind: string) => (
    <View>
      {list.map((r, i) => (
        <View key={r.id} testID={`est-linked-${kind}-${r.id}`}>
          {i ? <Divider /> : null}
          <ListRow title={r.name} lines={2} subtitle={r.sub} right={<T v="body" tabular>{r.right}</T>} />
        </View>
      ))}
    </View>
  );
  return (
    <Sheet
      visible={visible}
      onClose={() => onAnswer(false)}
      onExited={onExited}
      title={t(ask.titleKey)}
      footer={
        <ButtonPair
          keepRow
          fill
          ids={{ main: "est-linked-change", second: "est-linked-keep" }}
          main={{ label: t("est.linked.change"), onPress: () => onAnswer(true) }}
          second={{ label: t("est.linked.keep"), variant: "secondary", onPress: () => onAnswer(false) }}
        />
      }
    >
      <View testID="est-linked" style={{ gap: space[3] }}>
        <T v="body" tone="mut">{t(ask.noteKey, ask.params)}</T>
        <SheetScroll style={{ maxHeight: component.sheetListMax }}>
          {rows(ask.change.map((r) => ({ ...r, right: `${shownQty(r.from)} → ${shownQty(r.to)} ${r.unit}` })), "row")}
          {ask.depends.length ? <SectionTitle title={t("est.linked.depends")} /> : null}
          {rows(ask.depends.map((r) => ({ ...r, right: `${shownQty(r.from)} → ${said(r.to)} ${r.unit}` })), "depends")}
          {ask.byHand.length ? <SectionTitle title={t("est.linked.byHand")} /> : null}
          {rows(ask.byHand.map((r) => ({ ...r, right: `${shownQty(r.from)} ${r.unit}`, sub: t("est.linked.would", { to: said(r.to), unit: r.unit }) })), "hand")}
        </SheetScroll>
      </View>
    </Sheet>
  );
}
