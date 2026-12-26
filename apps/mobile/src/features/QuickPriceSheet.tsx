/**
 * «Цена» — one catalog item's price in a sheet (spec 53 §6.3, wave 53-1): the card, then «Сохранить» — two taps.
 * A material whose cost this person sees: the cost and the markup, the client price counted live by the engine; labor,
 * a service and who does not see costs: the client price. Saved by the store's own item save (by field, wave 53-0),
 * with «Отменить». The rules are pure in features/quickPrice.ts. A kit is never priced here (the full editor).
 */
import { seeCosts } from "./access";
import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { CatalogItem } from "@/data/types";
import { useI18n } from "@/i18n";
import { formatBps, MAX_BPS } from "@/ui/numberInput";
import { Button, ReadOnly, useReadOnly } from "@/ui/controls";
import { NumberField } from "@/ui/numberField";
import { Sheet, useToast } from "@/ui/overlays";
import { ButtonPair } from "@/ui/pairs";
import { T } from "@/ui/primitives";
import { useRequiredForm } from "@/ui/requiredForm";
import { StatusNote } from "@/ui/statusNote";
import { priceLocked } from "./catalogEdit";
import { quickAsksCost, quickChanged, quickGroupIds, quickKeeps, quickNeed, quickNextOf, quickNoMarkup, quickPack, quickPriceItem, type QuickPriceInput } from "./quickPrice";

/**
 * #4766 (the founder 19.12: «соглашаюсь, что 25, — и меня не пропускает дальше»; «сохранить и продолжить или выход»): the sheet opened
 * from a banner of sample prices goes through them. `items` — the samples left (the open one among them); `onKeep` — «Сохранить» on an
 * untouched sample keeps it as it is (the owner's «Оставить так», `samplesOk`) instead of doing nothing; `onNext` — open the next one.
 */
export interface QuickSeries {
  items: readonly CatalogItem[];
  onKeep: (ids: string[]) => void;
  onNext: (next: CatalogItem) => void;
  /** #5457: a work with no price may be passed over (the price list); a measurement needs its price — asked */
  passUnpriced?: boolean;
}

/** a rate as the US writes it (rule 7: numbers en-US in every language) */
const pctText = (bps: number) => `${formatBps(bps)}%`;

/**
 * `item` — the item while the sheet is open and the last one while it goes out (the owner holds it: `useHeldSheet`, DS Б1
 * #1163); `visible` — open; `onExited` — it has left. The owner keys it by the opening, so each opening starts fresh.
 */
export function QuickPriceSheet({ item, visible, onClose, onExited, series }: { item: CatalogItem | null; visible: boolean; onClose: () => void; onExited: () => void; series?: QuickSeries }) {
  const store = useStore();
  const { t, tn, money } = useI18n();
  const toast = useToast();
  const [input, setInput] = useState<QuickPriceInput>({});
  /** «Сохранить» was pressed with something missing: the hint under the field (the button is never pale, DS §11 п.3) */
  const [need, setNeed] = useState(false);
  const outerRo = useReadOnly();
  // #5051: a number that is not one («12.345»): «Сохранить» goes to the field, the digits before it are not saved
  const form = useRequiredForm();
  const [bad, setBad] = useState<Partial<Record<"cost" | "markup" | "price", "bad" | "over">>>({});
  const onBad = (k: "cost" | "markup" | "price") => (b: boolean, over: boolean) => setBad((x) => { const v = b ? (over ? "over" as const : "bad" as const) : undefined; return x[k] === v ? x : { ...x, [k]: v }; });
  if (!item) return null;

  const noCosts = !seeCosts(store.db, store.role, store.mode);
  const asksCost = quickAsksCost(item, noCosts);
  const locked = priceLocked(item, noCosts, store.db.catalog);
  const next = quickPriceItem(item, input, store.db.catalog, noCosts);
  const changed = quickChanged(item, input, noCosts, store.db.catalog);
  const missing = series && quickKeeps(item, input, noCosts, series.passUnpriced) ? null : quickNeed(item, input, noCosts);
  const pack = asksCost ? quickPack(item) : null;
  const unit = item.unit;
  const set = (p: QuickPriceInput) => {
    setNeed(false);
    setInput((x) => ({ ...x, ...p }));
  };
  // #4766: one price for the item's whole price group (#1913) — said in the sheet and in the toast, so a save that changes N items is no surprise
  const groupIds = quickGroupIds(item, store.db.catalog, store.mode === "cloud");
  const nextOne = series ? quickNextOf(series.items, groupIds) : null;
  const wrong = (["cost", "markup", "price"] as const).filter((k) => bad[k]).map((k) => ({ id: k, text: bad[k] === "over" ? t("num.bad.over", { max: MAX_BPS / 100 }) : t(k === "markup" ? "num.bad.percent" : "num.bad.money") }));
  const save = (go: "next" | "exit" = "exit") => {
    if (wrong.length) return void form.submit(wrong, () => {});
    if (missing) return setNeed(true);
    if (changed) {
      const undo = store.saveCatalogItem(next);
      toast.show(store.online ? (groupIds.length > 1 ? tn("price.quick.savedN", groupIds.length) : t("price.quick.saved")) : t("offline.queued"), undo);
    } else if (series && item.placeholder) series.onKeep(groupIds);
    if (go === "next" && nextOne && series) series.onNext(nextOne);
    else onClose();
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      onExited={onExited}
      title={t("price.quick.title")}
      // #5280: a price the server counts from a cost this person does not see is only shown — nothing to explain about entering it
      help={asksCost ? { body: t("c5280.quickCost") } : locked ? undefined : { body: t("c5280.quickPrice") }}
      dirty={changed}
      onSave={missing || wrong.length ? undefined : () => save()}
      footer={
        nextOne ? (
          // #4766 (crm- and design-review 19.12, DS §7.3, Б1): in a series of samples — the shared pair in one row, «Сохранить» (save and
          // close) on the left, «Продолжить» (save, the next one) — the main — on the right; the last one of the series — «Сохранить цену»
          <ButtonPair
            testID="qp-series"
            ids={{ second: "qp-save", main: "qp-save-next" }}
            second={{ label: t("price.quick.saveExit"), icon: "check", variant: "secondary", size: "bar", onPress: () => save("exit") }}
            main={{ label: t("price.quick.saveNext"), icon: "check", size: "bar", onPress: () => save("next") }}
          />
        ) : (
          <View style={{ gap: space[1] }}>
            <View testID="qp-save">
              <Button label={t("price.quick.save")} icon="check" size="bar" full onPress={() => save("exit")} />
            </View>
            {/* the full editor; once something is typed it is saved here first (no way to lose it unasked); not in a series */}
            {changed || series ? null : (
              <View testID="qp-open">
                <Button
                  label={t("price.quick.open")}
                  variant="ghost"
                  full
                  onPress={() => {
                    onClose();
                    router.push(`/catalog/${item.id}`);
                  }}
                />
              </View>
            )}
          </View>
        )
      }
    >
      <View testID="qp-sheet" style={{ gap: space[3] }}>
        {/* the item's whole name: its properties are what tells one price from the next (design review 53-1) */}
        <View testID="qp-name">
          <T v="heading">{item.name}</T>
        </View>
        {groupIds.length > 1 ? (
          <View testID="qp-group">
            <T v="caption" tone="mut">{tn("price.quick.group", groupIds.length)}</T>
          </View>
        ) : null}
        {series && series.items.length > 1 ? (
          <View testID="qp-left">
            <T v="caption" tone="mut">{t("price.quick.left", { n: series.items.length })}</T>
          </View>
        ) : null}
        {asksCost ? (
          <>
            <View style={{ flexDirection: "row", gap: space[3] }}>
              <View style={{ flex: 3 }} testID="qp-cost">
                <NumberField kind="money" required label={t("price.quick.cost", { unit })} unitWord={t("est.row.dollars")} cents={input.costCents ?? item.costCents ?? 0} onChange={(c) => set({ costCents: c })} onBad={onBad("cost")} field={form.field("cost")} />
              </View>
              <View style={{ flex: 2 }} testID="qp-markup">
                <NumberField kind="percent" label={t("price.quick.markup")} bps={input.markupBps ?? item.markupBps ?? 0} onChange={(b) => set({ markupBps: b })} onBad={onBad("markup")} field={form.field("markup")} />
              </View>
            </View>
            {pack ? (
              <View testID="qp-pack">
                <T v="caption" tone="mut">
                  {pack.n ? t("price.quick.packN", { buy: pack.buy, n: pack.n, unit }) : t("price.quick.pack", { buy: pack.buy, unit })}
                </T>
              </View>
            ) : null}
            {need && missing === "cost" ? <StatusNote tone="warn" testID="qp-need">{t("price.quick.needCost")}</StatusNote> : null}
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space[2] }} testID="qp-client">
              <T v="body" tone="mut">
                {t("price.quick.client")}
                {item.vendorTaxBps ? ` · ${t("price.quick.withTax", { pct: pctText(item.vendorTaxBps) })}` : ""}
              </T>
              <T v="body" w="semibold">{`${money(next.priceCents)} / ${unit}`}</T>
            </View>
            {/* a hint, not a problem (design review 53-1): no status colour */}
            {quickNoMarkup(item, input, noCosts) ? (
              <View testID="qp-nomarkup">
                <T v="caption" tone="mut">{t("price.quick.noMarkup")}</T>
              </View>
            ) : null}
          </>
        ) : (
          <>
            <View testID="qp-price">
              {/* #1807: counted by the server from a cost this person does not see — shown, not changed */}
              <ReadOnly value={locked || outerRo}>
                <NumberField kind="money" required={!asksCost} label={t("price.quick.price", { unit })} unitWord={t("est.row.dollars")} cents={input.priceCents ?? item.priceCents} onChange={(c) => set({ priceCents: c })} onBad={onBad("price")} field={form.field("price")} />
              </ReadOnly>
            </View>
            {locked ? (
              <View testID="qp-price-locked">
                <T v="caption" tone="mut">{t("price.fromCost.locked")}</T>
              </View>
            ) : null}
            {need && missing === "price" ? <StatusNote tone="warn" testID="qp-need">{t("price.quick.needPrice")}</StatusNote> : null}
          </>
        )}
      </View>
    </Sheet>
  );
}
