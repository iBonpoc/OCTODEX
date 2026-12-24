import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { space, component } from "@octo/design-tokens";
import { catalogCost } from "@octo/estimating-engine";
import { useStore } from "@/data/store";
import type { CatalogItem, CatalogKind, Supplier } from "@/data/types";
import { useI18n } from "@/i18n";
import { uid } from "@/features/estimateDoc";
import { countsFromCost, editClean, editOk, editPrice, priceLocked } from "@/features/catalogEdit";
import { CatalogPicker, kindLabel } from "@/features/estimatePickers";
import { attributesLine } from "@/features/catalogMatch";
import { Labeled, MoneyField, PctField, QtyField, useWrongNumbers } from "@/features/fields";
import { Button, IconButton, ReadOnly, TextField, useReadOnly } from "@/ui/controls";
import { ToggleRow } from "@/ui/toggleRow";
import { SelectField } from "@/ui/selectField";
import { usePersistentState } from "@/data/persist";
import { UNITS } from "@/features/estimate/LineRow";
import { T } from "@/ui/primitives";
import { FieldError, useRequiredForm, type Problem } from "@/ui/requiredForm";
import { MAX_BPS } from "@/ui/numberInput";
import { useToast } from "@/ui/overlays";
import { StatusNote } from "@/ui/statusNote";
import { Banner } from "@/ui/banner";
import { Card, Divider, Empty, FieldGroup, ListRow, RowView, Screen } from "@/ui/surfaces";
import { canSeeSuppliers, historyOf, pickSupplier, supplierOf, supplierTaxAsk, type SupplierTaxAsk as SupplierTaxAskData } from "@/features/suppliers";
import { SupplierTaxAsk } from "@/features/SupplierTaxAsk";
import { useHeldSheet } from "@/ui/heldSheet";
import { CostHistory, SupplierPicker } from "@/features/SupplierParts";
import { canEditCatalog, seeCosts } from "@/features/access";
import { companyMarkupBps } from "@/data/companyMarkup";
import { MarkupTitle, markupPct } from "@/features/CompanyMarkupField";
import { SHEET_REQUIRED } from "@/features/requiredFields";

const KINDS: CatalogKind[] = ["service", "labor", "material", "kit"];
/** the id of the choice «Своя…» in the unit list (as on an estimate line) */
const OWN = "__own__";
/** the number fields of the card */
type NumField = "price" | "cost" | "vendorTax" | "markup";
/** the kind a new item starts with: the last one chosen on this device (spec 56 §3а.4) */
const LAST_KIND = "octo.catalog.lastKind.v1";

/**
 * Catalog item. Material: supplier price + supplier tax (per supplier: 0, 10%, 10.25%…) + your markup
 * = the price that goes into estimates ($10 + 10.25% = $11.03; +10% = $12.13).
 */
export default function CatalogItemScreen() {
  const { id, kind: kind0 } = useLocalSearchParams<{ id: string; kind?: CatalogKind }>();
  const store = useStore();
  const { t, money } = useI18n();
  const toast = useToast();
  /** «Сохранить» was pressed with something missing (the button is never pale, DS §11 п.3) */
  const [need, setNeed] = useState(false);
  const found = store.db.catalog.find((x) => x.id === id);
  const [it, setIt] = useState<CatalogItem>(
    () => found ?? { id: uid(), kind: kind0 && KINDS.includes(kind0) ? kind0 : "service", name: "", unit: "ea", priceCents: 0 },
  );
  const [pick, setPick] = useState(false);
  const [pickSup, setPickSup] = useState(false);
  /** #5146 А8: the item before the new supplier was picked — back to it if that supplier's save is taken back */
  const beforeNew = useRef<CatalogItem | null>(null);
  /** #1835: a supplier with a tax picked for a cost typed without one — the question first, then the supplier */
  const [taxFor, setTaxFor] = useState<{ s: Supplier; ask: SupplierTaxAskData } | null>(null);
  const taxAsk = useHeldSheet(taxFor);
  const afterSupPick = useRef<(() => void) | null>(null);
  const set = (p: Partial<CatalogItem>) => setIt((x) => ({ ...x, ...p, placeholder: false }));
  // a new item starts with the kind chosen last on this device, unless the list was filtered by a kind (spec 56 §3а.4)
  const [lastKind, setLastKind, lastReady] = usePersistentState<CatalogKind | null>(LAST_KIND, null, { validate: (v) => v === null || KINDS.includes(v) });
  const kindTouched = useRef(false);
  useEffect(() => {
    if (found || kindTouched.current || !lastReady || !lastKind || (kind0 && KINDS.includes(kind0))) return;
    setIt((x) => ({ ...x, kind: lastKind }));
    // once, when the device's value has been read
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastReady]);
  // «Своя…»: the unit is written by hand — chosen so, or not one of the list
  const knownUnit = (UNITS as readonly string[]).includes(it.unit);
  const [pickedOwn, setPickedOwn] = useState(false);
  const ownUnit = pickedOwn || !knownUnit;
  const back = () => (router.canGoBack() ? router.back() : router.replace("/catalog"));
  // 19 §9: who does not get our costs (sales without view_costs) edits a material's price as it is — counting it from
  // a cost the phone does not have would overwrite the real price
  const noCosts = !seeCosts(store.db, store.role, store.mode);
  const isMat = countsFromCost(it, noCosts);
  // #2437 Б (founder 13.12): a material's markup «как у компании (N %)» or «своя»; a new material starts «as the company»
  const coBps = companyMarkupBps(store.db.company);
  const coSet = store.db.company?.materialMarkupBps !== undefined;
  const [fromCo, setFromCo] = useState(found ? !!found.markupFromCompany : true);
  /** the item as the card counts it: «as the company» carries the company's number */
  const shown: CatalogItem = isMat && fromCo ? { ...it, markupBps: coBps } : it;
  // by the stored item: switching the kind on this screen does not unlock its price (the store keeps the kind too)
  const locked = priceLocked(found ?? it, noCosts, store.db.catalog);
  const outerRo = useReadOnly();
  const price = editPrice(shown, store.db.catalog, noCosts);
  const ok = editOk(it, noCosts);
  const form = useRequiredForm(countsFromCost(it, noCosts) ? SHEET_REQUIRED.catalogCost : []);
  // #5051: a sum or a percent that is not a number: «Сохранить» goes to the field, nothing is saved on the value that stood before
  const { wrong: badFields, on: onBad } = useWrongNumbers<NumField | `qty-${number}`>();
  // spec 36: who sees suppliers picks one (the server reads none for sales and the tech)
  const supPick = canSeeSuppliers(store.role) && !store.db.suppliersLegacy;
  const sup = supplierOf(store.db, it.supplierId);
  // spec 36: the item's newest history rows from the server, when opened (only who sees costs)
  const loadHistory = store.loadCostHistory;
  useEffect(() => {
    if (found && !noCosts && found.kind === "material") loadHistory({ itemId: found.id });
    // once per item: the store's functions are not stable across renders, the read would loop
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found?.id, noCosts]);

  const comps = it.components ?? [];
  /** the wrong numbers of the fields on the screen (another kind has other fields) */
  const wrong = (): Problem[] =>
    it.kind === "kit" ? comps.flatMap((_, i) => (badFields[`qty-${i}`] ? [{ id: `qty-${i}`, text: t("est.row.needQty") }] : [])) :
    (isMat ? (["cost", "vendorTax", ...(fromCo ? [] : ["markup" as const])] as const) : (["price"] as const))
      .filter((k) => badFields[k])
      .map((k) => ({ id: k, text: badFields[k] === "over" ? t("num.bad.over", { max: k === "vendorTax" ? 100 : MAX_BPS / 100 }) : k === "vendorTax" ? t("num.bad.percentMax", { max: 100 }) : t(k === "markup" ? "num.bad.percent" : "num.bad.money") }));
  const save = () => {
    const prevCo = !!found?.markupFromCompany;
    const co = isMat && fromCo;
    // the flag is the server's (catalog_set_markup_from_company): the save carries it only when it stays on
    const { markupFromCompany: _f, ...noFlag } = shown;
    const clean = editClean(co && prevCo ? { ...noFlag, markupFromCompany: true } : noFlag, store.db.catalog, noCosts);
    if (!found) setLastKind(clean.kind);
    // «своя» from «как у компании»: off first (with the own number), then the save — the same number as the company's stays own
    const off = isMat && prevCo && !co ? store.setItemMarkupFromCompany(clean.id, false, clean.markupBps ?? 0) : null;
    const saved = store.saveCatalogItem(clean);
    // «как у компании» on: after the save (a new item exists on the server first)
    const on = co && !prevCo ? store.setItemMarkupFromCompany(clean.id, true) : null;
    // one «Вернуть» for all of it (all or nothing, DS §15.2)
    toast.show(t("cat.saved", { name: clean.name }), off || on ? store.undoTogether([off, saved, on]) : saved);
    back();
  };
  const remove = () => {
    toast.show(t("cat.removed", { name: it.name }), store.removeCatalogItem(it.id));
    back();
  };

  // the price list is the office's (#868; catalog_items_update — staff): the tech neither changes nor opens an item —
  // the list does not open it for him either (canEdit in catalog/index.tsx)
  if (!canEditCatalog(store.role))
    return (
      <Screen title={t("cat.edit")} back={back}>
        <Empty icon="alert" title={t("mny.noAccess")} testID="no-access" />
      </Screen>
    );

  return (
    <Screen form title={found ? t("cat.edit") : t("cat.new")} back={back}>
      <FieldGroup block>
        {/* «Тип ⌄» — a value of the form, a row with a menu (spec 56 §3 row 4), not a tab bar; who may not change the price of
            a material counted from its cost may not change its kind either (the server refuses it, #1971) */}
        <ReadOnly value={locked || outerRo}>
          <SelectField<CatalogKind>
            testID="catalog-kind"
            label={t("cat.kindLabel")}
            value={it.kind}
            items={KINDS.map((k) => ({ key: k, label: t(kindLabel(k)) }))}
            onChange={(k) => {
              kindTouched.current = true;
              set({ kind: k });
            }}
          />
        </ReadOnly>
        {locked ? (
          <View testID="catalog-kind-locked">
            <T v="caption" tone="mut">{t("cat.kind.locked")}</T>
          </View>
        ) : null}
        {/* the name: one text field — its label inside (DS §11 п.5, #3760; #4728: a block's field keeps its frame, as everywhere) */}
        <View testID="catalog-name">
          <TextField type="title" value={it.name} onChangeText={(v) => set({ name: v })} label={t("cat.name")} float testID="catalog-name-field" required />
        </View>
        <SelectField<string>
          testID="catalog-unit"
          label={t("cat.unitLabel")}
          value={ownUnit ? OWN : it.unit}
          items={[...UNITS.map((u) => ({ key: u as string, label: u })), { key: OWN, label: t("est.row.unitOwn"), own: true }]}
          onChange={(u) => (u === OWN ? setPickedOwn(true) : (setPickedOwn(false), set({ unit: u })))}
        />
        {ownUnit ? <TextField type="unit" value={it.unit} onChangeText={(v) => set({ unit: v })} placeholder="ea" label={t("est.row.unitOwn")} float testID="catalog-unit-own" /> : null}
        {/* properties a trade module set (docs/specs/33 П16): read here, changed in the module */}
        {it.attributes && Object.keys(it.attributes).length ? (
          <View testID="catalog-attributes">
            <T v="caption" tone="mut">{t("cat.attributes", { list: attributesLine(it.attributes) })}</T>
          </View>
        ) : null}
      </FieldGroup>

      {it.kind === "service" || it.kind === "labor" || (it.kind === "material" && noCosts) ? (
        <FieldGroup block>
          <View testID="catalog-price">
            {/* #1807: counted by the server from a cost this person does not see — shown, not changed */}
            {/* #4740: the label inside the field, as every field (founder 19.12 #4729) — not a caption over it */}
            <ReadOnly value={locked || outerRo}>
              <MoneyField cents={it.priceCents} onBad={onBad("price")} place={form.field("price")} onChange={(c) => set({ priceCents: c })} label={t("cat.price")} float />
            </ReadOnly>
          </View>
          {locked ? (
            <View testID="catalog-price-locked">
              <T v="caption" tone="mut">{t("price.fromCost.locked")}</T>
            </View>
          ) : null}
        </FieldGroup>
      ) : null}

      {isMat ? (
        <FieldGroup block>
          {/* spec 36 (S0c): the main supplier from the company's list — owner, admin, office; others keep the old text */}
          {supPick ? (
            <View testID="catalog-supplier">
              <ListRow
                title={sup ? (sup.active ? sup.name : t("sup.inArchive", { name: sup.name })) : t("sup.pick")}
                subtitle={sup ? t("sup.pick") : it.vendor?.trim() ? t("sup.oldVendor", { name: it.vendor.trim() }) : t("sup.noneSet")}
                onPress={() => setPickSup(true)}
              />
            </View>
          ) : it.supplierId ? (
            // linked by the office: the name follows the supplier (a typed one would disagree with it — review SUP1 №3)
            <View testID="catalog-vendor-locked">
              <T v="caption" tone="mut">{t("sup.vendorLocked", { name: it.vendor ?? "—" })}</T>
            </View>
          ) : (
            <TextField type="company" value={it.vendor ?? ""} onChangeText={(v) => set({ vendor: v })} placeholder={t("cat.vendor")} />
          )}
          {supPick && sup ? (
            <View testID="catalog-sku">
              <TextField type="identifier" value={it.supplierSku ?? ""} onChangeText={(v) => set({ supplierSku: v })} placeholder={t("sup.sku")} />
            </View>
          ) : null}
          {/* #2437 Б: whose markup — the company's (follows Настройки → Документы) or this material's own */}
          <MarkupTitle title={t("cmk.card.title")} to="/company/documents" toLabel={t("cmk.help.toSettings")} testID="catalog-markup-help" />
          <ToggleRow
            testID="catalog-markup-co"
            label={coSet ? t("cmk.card.company", { pct: markupPct(coBps) }) : t("cmk.card.companyUnset")}
            caption={t("cmk.card.ownHint")}
            value={fromCo}
            onChange={(co) => {
              // «своя» starts from the number in force, not from 0
              if (!co && fromCo) set({ markupBps: coBps });
              setFromCo(co);
            }}
          />
          {/* the founder (#4343): the server's 15 % is a fallback, never a choice — said, with the way to set the company's own */}
          {fromCo && !coSet ? (
            <View testID="catalog-markup-unset" style={{ gap: space[2] }}>
              <Banner
                tone="warn"
                title={t("cmk.card.unset", { pct: markupPct(coBps) })}
                action={{ label: t("cmk.card.toSettings"), icon: "chevronRight", onPress: () => router.push("/company/documents") }}
              />
            </View>
          ) : null}
          <RowView style={{ alignItems: "flex-end" }}>
            <Labeled label={t("cat.cost")}>
              <View testID="catalog-cost">
                <MoneyField cents={it.costCents ?? 0} onBad={onBad("cost")} place={form.field("cost")} wordsBelow onChange={(c) => set({ costCents: c })} />
              </View>
            </Labeled>
            <Labeled label={t("cat.vendorTax")}>
              <PctField testID="catalog-vendor-tax" bps={it.vendorTaxBps ?? 0} onBad={onBad("vendorTax")} place={form.field("vendorTax")} wordsBelow maxBps={10000} onChange={(b) => set({ vendorTaxBps: b })} />
            </Labeled>
            {fromCo ? null : (
              <Labeled label={t("cat.markup")}>
                <View testID="catalog-markup-own">
                  <PctField bps={it.markupBps ?? 0} onBad={onBad("markup")} place={form.field("markup")} wordsBelow onChange={(b) => set({ markupBps: b })} />
                </View>
              </Labeled>
            )}
          </RowView>
          {wrong().map((x) => <FieldError key={x.id} text={x.text} testID={`catalog-${x.id}-bad`} />)}
          <T v="caption" tone="mut">
            {t("cat.costWithTax", { amount: money(catalogCost(it.costCents ?? 0, it.vendorTaxBps ?? 0)) })}
          </T>
          <T v="heading" tabular>
            {t("cat.clientPrice", { amount: money(price) })}
          </T>
        </FieldGroup>
      ) : null}

      {isMat && found && !noCosts ? <CostHistory entries={historyOf(store.db, { itemId: it.id }, 5)} testID="catalog-history" /> : null}

      {it.kind === "kit" ? (
        <Card>
          <T v="heading">{t("cat.components")}</T>
          {comps.map((c, i) => {
            const sub = store.db.catalog.find((x) => x.id === c.itemId);
            return (
              <View key={`${c.itemId}-${i}`} style={{ gap: space[2] }}>
                {i > 0 ? <Divider /> : null}
                <RowView>
                  <T v="body" style={{ flex: 1 }} numberOfLines={2}>
                    {sub?.name ?? "—"}
                  </T>
                  <View testID={`catalog-part-qty-${i}`} style={{ width: component.qtyFieldW }}>
                    <QtyField qty={c.qty} a11yLabel={`${t("ue.qty")}: ${sub?.name ?? "—"}`} onBad={onBad(`qty-${i}`)} place={form.field(`qty-${i}`)} onChange={(q) => set({ components: comps.map((x, j) => (j === i ? { ...x, qty: q } : x)) })} />
                  </View>
                  <IconButton icon="trash" label={t("ue.removeLine")} onPress={() => set({ components: comps.filter((_, j) => j !== i) })} />
                </RowView>
                {badFields[`qty-${i}`] ? <FieldError text={t("est.row.needQty")} testID={`catalog-part-qty-${i}-bad`} /> : null}
              </View>
            );
          })}
          <Button label={t("cat.addComponent")} icon="plus" variant="ghost" size="sm" onPress={() => setPick(true)} />
          <T v="heading" tabular>
            {t("cat.clientPrice", { amount: money(price) })}
          </T>
        </Card>
      ) : null}

      {/* what is missing: a quiet line until «Сохранить» is pressed, then the warning at the button — one place, as on the other forms
          (design review of #1728: not a line and a toast) */}
      {!ok ? (
        need ? (
          <StatusNote tone="warn" testID="catalog-need">{t("cat.need")}</StatusNote>
        ) : (
          <T v="caption" tone="mut">
            {t("cat.need")}
          </T>
        )
      ) : null}
      <View testID="catalog-save">
        {/* always there to press (DS §11 п.3, #1728): an item without a name or a price says so */}
        <Button label={t("ue.save")} icon="check" full onPress={() => form.submit(wrong(), () => (ok ? save() : setNeed(true)))} />
      </View>
      {found ? <Button label={t("cat.remove")} icon="trash" variant="ghost" full onPress={remove} /> : null}
      <SupplierPicker
        visible={pickSup}
        onClose={() => setPickSup(false)}
        onPick={(s) => {
          setPickSup(false);
          // the question when the cost may already have the supplier's tax in it (#1835); else picked at once
          const ask = s ? supplierTaxAsk(it, s) : null;
          // the question opens once the picker has left (review #1904 №4: never two sheets at once)
          if (s && ask) return void (afterSupPick.current = () => setTaxFor({ s, ask }));
          setIt((x) => ({ ...pickSupplier(x, s), placeholder: false }));
        }}
        onCreated={(s) => {
          beforeNew.current = it;
          const ask = supplierTaxAsk(it, s);
          if (ask) return void setTaxFor({ s, ask });
          setIt((x) => ({ ...pickSupplier(x, s), placeholder: false }));
        }}
        onCreatedGone={(id) => {
          const was = beforeNew.current;
          setTaxFor(null);
          if (was) setIt((x) => (x.supplierId === id ? { ...x, supplierId: was.supplierId, vendor: was.vendor, vendorTaxBps: was.vendorTaxBps, costCents: was.costCents } : x));
        }}
        onExited={() => {
          const next = afterSupPick.current;
          afterSupPick.current = null;
          next?.();
        }}
        onNew={() => {
          setPickSup(false);
          router.push("/suppliers/new");
        }}
      />
      <SupplierTaxAsk
        ask={taxAsk.value?.ask ?? null}
        supplier={taxAsk.value?.s ?? null}
        unit={it.unit}
        visible={taxAsk.visible}
        onExited={taxAsk.onExited}
        // closed without an answer: no supplier is attached (no default)
        onClose={() => setTaxFor(null)}
        onAnswer={(a) => {
          const f = taxFor;
          setTaxFor(null);
          if (f) setIt((x) => ({ ...pickSupplier(x, f.s, a, f.ask), placeholder: false }));
        }}
      />
      <CatalogPicker
        visible={pick}
        exclude={["kit"]}
        onClose={() => setPick(false)}
        onPick={(x) => {
          set({ components: [...comps, { itemId: x.id, qty: "1" }] });
          setPick(false);
        }}
      />
    </Screen>
  );
}
