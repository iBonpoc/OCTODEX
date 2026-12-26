/**
 * «Впишите цены» (#5428): one screen for every price the app only gave an example of — from a measurement, from an estimate
 * and from «Цены и прайс». The fields are empty, the example stands under each; «Сохранить» writes what the person wrote (a
 * part at a time), makes what was not in the price list, all taken back by one «Вернуть». The rules — features/checkPrices.ts.
 */
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { CatalogItem } from "@/data/types";
import { companyMarkupBps } from "@/data/companyMarkup";
import type { GuardedUndo } from "@/data/undo";
import { useI18n } from "@/i18n";
import { ReadOnly, useReadOnly } from "@/ui/controls";
import { NumberField } from "@/ui/numberField";
import { formatBps } from "@/ui/numberInput";
import { useToast } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { useRequiredForm } from "@/ui/requiredForm";
import { Empty, FieldGroup, Screen } from "@/ui/surfaces";
import { EditorScreen } from "@/ui/templates/EditorScreen";
import { itemExampleOf } from "@/modules/registry";
import { seeCosts } from "./access";
import { useHelp } from "./help/useHelp";
import { checkAsksCost, checkCatalog, checkExample, checkFilled, checkLocked, checkNext, checkPlan, checkRows, hasGroup, type CheckRow } from "./checkPrices";
import type { QuickPriceInput } from "./quickPrice";

export interface CheckPricesProps {
  /** the items to check, as they were when the screen was opened */
  ids: readonly string[];
  /** items not in the price list yet — made only by «Сохранить» */
  drafts?: readonly CatalogItem[];
  /** how the drafts are made (a module's own way) */
  make?: (drafts: CatalogItem[]) => GuardedUndo;
  /** the field's name of an item (a module's own words for its work); else the item's name */
  nameOf?: (it: CatalogItem) => string | undefined;
  back: () => void;
}

export function CheckPricesScreen(p: CheckPricesProps) {
  const store = useStore();
  const { t, tn, money } = useI18n();
  const toast = useToast();
  const outerRo = useReadOnly();
  const noCosts = !seeCosts(store.db, store.role, store.mode);
  // the list as it was at the opening: a price once saved does not take its field from under the finger
  const [rows] = useState<CheckRow[]>(() =>
    checkRows({
      items: p.ids.map((id) => store.db.catalog.find((c) => c.id === id)).filter((x): x is CatalogItem => !!x),
      drafts: p.drafts,
      catalog: store.db.catalog,
      groupApplies: store.mode === "cloud",
      noCosts,
      markupBps: companyMarkupBps(store.db.company),
    }),
  );
  const [inputs, setInputs] = useState<Record<string, QuickPriceInput>>({});
  const [bad, setBad] = useState<Record<string, boolean>>({});
  const form = useRequiredForm();
  const help = useHelp("checkPrices");
  const catalog = checkCatalog(store.db.catalog, rows);
  const filled = rows.filter((r) => checkFilled(r, inputs[r.item.id], catalog, noCosts)).length;
  const dirty = filled > 0 || Object.values(bad).some(Boolean);
  const leave = useRef<(() => void) | null>(null);
  const [done, setDone] = useState(false);
  // the screen leaves once the guard has seen there is nothing to ask about
  useEffect(() => {
    if (done) p.back();
  }, [done]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!rows.length) {
    return (
      <Screen title={t("checkPrices.title")} back={p.back}>
        <Empty icon="check" title={t("checkPrices.empty")} />
      </Screen>
    );
  }

  // the name without its properties, as the estimate calls it; they stay only where two rows would read the same
  const heads = rows.map((r) => r.item.name.split(" · ")[0]!);
  const shortNames = (name: string) => {
    const head = name.split(" · ")[0]!;
    return heads.filter((h) => h === head).length > 1 ? name : head;
  };

  const save = () => {
    if (done) return;
    const problems: { id: string; text: string }[] = rows.filter((r) => bad[r.item.id]).map((r) => ({ id: r.item.id, text: t("num.bad.money") }));
    // a part of the list may be written and the rest left for later; nothing written — said at the first field to write
    const first = rows.find((r) => !checkLocked(r, catalog, noCosts));
    if (!problems.length && !filled && first) problems.push({ id: first.item.id, text: t(checkAsksCost(first, noCosts) ? "price.quick.needCost" : "price.quick.needPrice") });
    form.submit(problems, () => {
      const plan = checkPlan(rows, inputs, catalog, noCosts);
      const undos: (GuardedUndo | null)[] = [];
      if (plan.drafts.length && p.make) undos.push(p.make(plan.drafts));
      for (const it of plan.changed) undos.push(store.saveCatalogItem(it));
      toast.show(store.online ? t("checkPrices.saved") : t("offline.queued"), store.undoTogether(undos));
      leave.current?.();
      setDone(true);
    });
  };

  const field = (r: CheckRow) => {
    const id = r.item.id;
    const input = inputs[id];
    const asksCost = checkAsksCost(r, noCosts);
    const locked = checkLocked(r, catalog, noCosts);
    const next = checkNext(r, input, catalog, noCosts);
    const written = checkFilled(r, input, catalog, noCosts);
    const example = itemExampleOf(r.item) ?? checkExample(r, noCosts);
    const name = p.nameOf?.(r.item) ?? shortNames(r.item.name);
    const set = (v: QuickPriceInput) => setInputs((x) => ({ ...x, [id]: { ...x[id], ...v } }));
    const cents = asksCost ? input?.costCents : input?.priceCents;
    const client = written && next.priceCents > 0 ? money(next.priceCents) : null;
    return (
      <View key={id} testID={`cp-row-${id}`} style={{ gap: space[1] }}>
        <ReadOnly value={locked || outerRo}>
          <NumberField
            kind="money"
            zeroEmpty
            label={t(asksCost ? "checkPrices.cost" : "checkPrices.price", { name, unit: r.item.unit })}
            onLabelHeight={() => {}}
            unitWord={t("est.row.dollars")}
            testID={`cp-field-${id}`}
            cents={cents}
            field={form.field(id)}
            onChange={(c) => set(asksCost ? { costCents: c } : { priceCents: c })}
            onBad={(b) => setBad((x) => (!!x[id] === b ? x : { ...x, [id]: b }))}
          />
        </ReadOnly>
        {!written && example ? (
          <View testID={`cp-example-${id}`}>
            <T v="caption" tone="mut">{t("checkPrices.example", { price: money(example) })}</T>
          </View>
        ) : null}
        {asksCost && client ? (
          <View testID={`cp-client-${id}`}>
            <T v="caption" tone="mut">
              {next.costCents === undefined ? t("checkPrices.noCost", { price: client }) : t("checkPrices.client", { price: client, pct: `${formatBps(next.markupBps ?? 0)}%` })}
              {next.vendorTaxBps ? ` · ${t("price.quick.withTax", { pct: `${formatBps(next.vendorTaxBps)}%` })}` : ""}
            </T>
          </View>
        ) : null}
        {locked ? <T v="caption" tone="mut">{t("price.fromCost.locked")}</T> : null}
        {hasGroup(r) ? <T v="caption" tone="mut">{t("checkPrices.group")}</T> : null}
      </View>
    );
  };

  const work = rows.filter((r) => r.item.kind !== "material");
  const parts = rows.filter((r) => r.item.kind === "material");
  return (
    <EditorScreen
      testID="cp"
      title={t("checkPrices.title")}
      help={help}
      back={p.back}
      leave={leave}
      dirty={dirty && !done}
      save={{ label: filled ? tn("checkPrices.save", filled) : t("checkPrices.saveNone"), onPress: save, reason: t("checkPrices.under"), note: true, testID: "cp-save" }}
    >
      <T tone="mut">{t("checkPrices.intro")}</T>
      {work.length ? (
        <FieldGroup block title={t("checkPrices.work")} testID="cp-work">
          {work.map(field)}
        </FieldGroup>
      ) : null}
      {parts.length ? (
        <FieldGroup block title={t("checkPrices.parts")} testID="cp-parts">
          {parts.map(field)}
        </FieldGroup>
      ) : null}
    </EditorScreen>
  );
}
