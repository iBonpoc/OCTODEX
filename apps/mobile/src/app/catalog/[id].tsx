import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { space, component } from "@octo/design-tokens";
import { CATALOG_MARKUP_MAX_BPS, markupBpsForPrice, catalogCost } from "@octo/estimating-engine";
import { useStore } from "@/data/store";
import type { CatalogItem, CatalogKind, Supplier } from "@/data/types";
import { useI18n } from "@/i18n";
import { useHelp } from "@/features/help/useHelp";
import { uid } from "@/features/estimateDoc";
import { countsFromCost, editClean, editOk, editPrice, priceLocked } from "@/features/catalogEdit";
import { CatalogPicker, kindLabel } from "@/features/estimatePickers";
import { attributesLine } from "@/features/catalogMatch";
import { MoneyField, PctField, QtyField, useWrongNumbers } from "@/features/fields";
import { Button, IconButton, ReadOnly, TextField, useReadOnly } from "@/ui/controls";
import { SelectField } from "@/ui/selectField";
import { usePersistentState } from "@/data/persist";
import { UNITS } from "@/features/estimate/LineRow";
import { T } from "@/ui/primitives";
import { FieldError, useRequiredForm, type Problem } from "@/ui/requiredForm";
import { MAX_BPS } from "@/ui/numberInput";
import { useToast } from "@/ui/overlays";
import { EditorScreen } from "@/ui/templates";
import { useTrash } from "@/features/useTrash";
import { StatusNote } from "@/ui/statusNote";
import { Banner } from "@/ui/banner";
import { Card, Divider, Empty, FieldGroup, RowView, Screen } from "@/ui/surfaces";
import { canSeeSuppliers, historyOf, pickSupplier, supplierOf, supplierTaxAsk, type SupplierTaxAsk as SupplierTaxAskData } from "@/features/suppliers";
import { firstPurchaseTax } from "@/features/purchaseTax";
import { costIsNet } from "@/modules/registry";
import { SupplierTaxAsk } from "@/features/SupplierTaxAsk";
import { useHeldSheet } from "@/ui/heldSheet";
import { CostHistory, SupplierPicker } from "@/features/SupplierParts";
import { LineProfit } from "@/features/estimate/LineProfit";
import { ServiceCategoryRow } from "@/features/ServiceCategoryPicker";
import { BARCODE_MAX, normalizeBarcode, normalizeProductUrl } from "@/features/catalogCard";
import { catalogUnitCost, noPriceMark } from "@/features/estimateDoc";
import { FieldRow } from "@/ui/pairs";
import { Collapsible } from "@/ui/collapsible";
import { canEditCatalog, seeCosts } from "@/features/access";
import { companyMarkupBps } from "@/data/companyMarkup";
import { MarkupTitle, markupPct } from "@/features/CompanyMarkupField";
import { SHEET_REQUIRED } from "@/features/requiredFields";

const KINDS: CatalogKind[] = ["service", "labor", "material", "kit"];
/** the id of the choice «Своя…» in the unit list (as on an estimate line) */
const OWN = "__own__";
/** the number fields of the card */
type NumField = "price" | "cost" | "vendorTax" | "markup";
/** #5671: what stands in the form, to compare with how it was opened — a field cleared and one never filled are the same */
const typed = (v: unknown) => JSON.stringify(v, (_, x) => (x === "" ? undefined : x));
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
  const help = useHelp("catalogItem");
  /** «Сохранить» was pressed with something missing (the button is never pale, DS §11 п.3) */
  const [need, setNeed] = useState(false);
  const found = store.db.catalog.find((x) => x.id === id);
  const [it, setIt] = useState<CatalogItem>(
    () => found ?? { id: uid(), kind: kind0 && KINDS.includes(kind0) ? kind0 : "service", name: "", unit: "ea", priceCents: 0 },
  );
  /** #5671: the item as it was opened — «‹» over any other asks first */
  const [opened, setOpened] = useState(it);
  const leave = useRef<(() => void) | null>(null);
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
    setOpened((x) => ({ ...x, kind: lastKind }));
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
  // #5671: as it was when the screen opened — `found` goes away with «Удалить», and the question must not come up then
  const [openedFromCo] = useState(fromCo);
  // #5146 А4: the client price typed for a material — kept in the field while typing; the markup is counted from it
  const [typedPrice, setTypedPrice] = useState<number | null>(null);
  const [priceWhy, setPriceWhy] = useState<"below" | "over" | "nocost" | null>(null);
  /** the price and whose markup, as they stood when the price or the markup field was entered: typed back — nothing changed */
  const entry = useRef<{ price: number; fromCo: boolean; markupBps?: number } | null>(null);
  /** a typed price the basis points of the markup cannot make to the cent */
  const [rounded, setRounded] = useState(false);
  const resetPrice = () => {
    setTypedPrice(null);
    setPriceWhy(null);
    setRounded(false);
  };
  /** a barcode or a link the server would refuse is said at the field and stops «Сохранить» (cleanCardFields would drop it) */
  const badBarcode = it.barcode?.trim() ? !normalizeBarcode(it.barcode).ok : false;
  const badUrl = it.productUrl?.trim() ? !normalizeProductUrl(it.productUrl).ok : false;
  const [more, setMore] = useState(false);
  const sup = supplierOf(store.db, it.supplierId);
  /** #5482: a material with no cost when the card opened has the supplier's tax, else the standard one, until another is typed. Remembered: after
   *  «Сохранить» the stored item has a cost, and a second press must not take the tax off */
  const [firstCost] = useState(() => found?.costCents == null);
  const firstTax = isMat && firstCost ? firstPurchaseTax({ ...it, costCents: undefined }, sup) : undefined;
  const taxed: CatalogItem = firstTax === undefined ? it : { ...it, vendorTaxBps: firstTax };
  const taxBps = taxed.vendorTaxBps ?? 0;
  /** the item as the card counts it: «as the company» carries the company's number */
  const shown: CatalogItem = isMat && fromCo ? { ...taxed, markupBps: coBps } : taxed;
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
  // spec 36: the item's newest history rows from the server, when opened (only who sees costs)
  const loadHistory = store.loadCostHistory;
  useEffect(() => {
    if (found && !noCosts && found.kind === "material") loadHistory({ itemId: found.id });
    // once per item: the store's functions are not stable across renders, the read would loop
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found?.id, noCosts]);

  const comps = it.components ?? [];
  /** the wrong numbers of the fields on the screen (another kind has other fields) */
  const numberWords = (k: NumField) =>
    badFields[k] === "over" ? t("num.bad.over", { max: k === "vendorTax" ? 100 : (k === "markup" ? CATALOG_MARKUP_MAX_BPS : MAX_BPS) / 100 }) : k === "vendorTax" ? t("num.bad.percentMax", { max: 100 }) : t(k === "markup" ? "num.bad.percent" : "num.bad.money");
  const priceWords = () => (priceWhy === "over" ? t("cat.price.overMax", { max: CATALOG_MARKUP_MAX_BPS / 100 }) : priceWhy === "nocost" ? t("cat.price.noCost") : t("cat.price.belowCost", { amount: money(catalogCost(it.costCents ?? 0, taxBps)) }));
  const wrong = (): Problem[] => {
    const card: Problem[] = [...(badBarcode ? [{ id: "barcode", text: t("cat.barcodeBad") }] : []), ...(badUrl ? [{ id: "url", text: t("cat.urlBad") }] : [])];
    if (it.kind === "kit") return [...comps.flatMap((_, i) => (badFields[`qty-${i}`] ? [{ id: `qty-${i}`, text: t("est.row.needQty") }] : [])), ...card];
    const fields: NumField[] = isMat ? ["cost", "vendorTax", "markup", "price"] : noCosts ? ["price"] : ["price", "cost"];
    return [
      ...fields.filter((k) => badFields[k]).map((k) => ({ id: k as string, text: numberWords(k) })),
      ...(isMat && priceWhy && !badFields.price ? [{ id: "price", text: priceWords() }] : []),
      ...card,
    ];
  };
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
    leave.current?.();
    back();
  };
  /** «Сохранить» — the button in the body and the one in the question (#5671) */
  const submit = () => form.submit(wrong(), () => (ok ? save() : setNeed(true)));
  const trash = useTrash("catalog_item", found?.id, { after: () => { leave.current?.(); back(); }, testID: "catalog-act-delete" }); // #5432
  // #5671: «как у компании» is the item's own property; a price or a number still in its field counts too
  const dirty = typed(it) !== typed(opened) || fromCo !== openedFromCo || typedPrice !== null || Object.keys(badFields).length > 0;

  // what a unit leaves: the same line as at the bottom of an estimate's position (engine `lineFigures`)
  const profit = (
    <LineProfit
      line={{ id: "catalog", name: it.name, group: it.kind === "kit" ? "material" : it.kind, quantity: "1", unit: it.unit, unitPriceCents: price, unitCostCents: catalogUnitCost(shown), ...(price ? {} : { source: noPriceMark() }) }}
      costsVisible={!noCosts}
      open
    />
  );

  // the price list is the office's (#868; catalog_items_update — staff): the tech neither changes nor opens an item —
  // the list does not open it for him either (canEdit in catalog/index.tsx)
  if (!canEditCatalog(store.role))
    return (
      <Screen title={t("cat.edit")} back={back}>
        <Empty icon="alert" title={t("mny.noAccess")} testID="no-access" />
      </Screen>
    );

  return (
    <EditorScreen big dirty={dirty} leave={leave} ownSave={submit} testID="catalog-item" title={found ? t("cat.edit") : t("cat.new")} help={help} back={back} more={trash.items} onMore={trash.run}>
      <FieldGroup block>
        {/* the name: one text field — its label inside (DS §11 п.5, #3760; #4728: a block's field keeps its frame, as everywhere) */}
        <View testID="catalog-name">
          <TextField type="title" value={it.name} onChangeText={(v) => set({ name: v })} label={t("cat.name")} float testID="catalog-name-field" required />
        </View>
        {/* #5146 А5 (founder 23.12: «описание видит клиент… должно быть под названием») */}
        <View testID="catalog-desc">
          <TextField type="text" multiline rows={1} value={it.description ?? ""} onChangeText={(v) => set({ description: v || undefined })} label={t("cat.desc")} float />
        </View>
        <FieldRow testID="catalog-kind-unit">
          {/* «Тип ⌄» — a value of the form, a row with a menu (spec 56 §3 row 4), not a tab bar; who may not change the price of
              a material counted from its cost may not change its kind either (the server refuses it, #1971) */}
          <ReadOnly value={locked || outerRo}>
            <SelectField<CatalogKind>
              testID="catalog-kind"
              label={t("cat.kindLabel")}
              labelOnBorder
              value={it.kind}
              items={KINDS.map((k) => ({ key: k, label: t(kindLabel(k)) }))}
              onChange={(k) => {
                kindTouched.current = true;
                resetPrice();
                set({ kind: k });
              }}
            />
          </ReadOnly>
          <SelectField<string>
            testID="catalog-unit"
            label={t("cat.unitLabel")}
            labelOnBorder
            value={ownUnit ? OWN : it.unit}
            items={[...UNITS.map((u) => ({ key: u as string, label: u })), { key: OWN, label: t("est.row.unitOwn"), own: true }]}
            onChange={(u) => (u === OWN ? setPickedOwn(true) : (setPickedOwn(false), set({ unit: u })))}
          />
        </FieldRow>
        {locked ? (
          <View testID="catalog-kind-locked">
            <T v="caption" tone="mut">{t("cat.kind.locked")}</T>
          </View>
        ) : null}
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
          {/* #5146: who sees costs — the cost of a labour or a service too, and what it leaves */}
          <FieldRow testID="catalog-price-cost">
            <View testID="catalog-price">
              {/* #1807: counted by the server from a cost this person does not see — shown, not changed */}
              {/* #4740: the label inside the field, as every field (founder 19.12 #4729) — not a caption over it */}
              <ReadOnly value={locked || outerRo}>
                <MoneyField zeroEmpty={!found} cents={it.priceCents} onBad={onBad("price")} place={form.field("price")} onChange={(c) => set({ priceCents: c })} label={t("cat.price")} float />
              </ReadOnly>
            </View>
            {it.kind === "material" || noCosts ? null : (
              <View testID="catalog-cost">
                {/* #5516: a cost of $0 written on purpose is a cost; the field left empty — none */}
                <MoneyField zeroEmpty={it.costCents === undefined} cents={it.costCents ?? 0} onBad={onBad("cost")} place={form.field("cost")} onChange={(c) => set({ costCents: c })} onClear={() => set({ costCents: undefined })} label={t("cat.costOwn")} float />
              </View>
            )}
          </FieldRow>
          {locked ? (
            <View testID="catalog-price-locked">
              <T v="caption" tone="mut">{t("price.fromCost.locked")}</T>
            </View>
          ) : null}
          {it.kind !== "material" && !noCosts ? profit : null}
        </FieldGroup>
      ) : null}

      {isMat ? (
        <FieldGroup block>
          <T v="heading">{t("cat.buy")}</T>
          {/* spec 36 (S0c): the main supplier from the company's list — owner, admin, office; others keep the old text */}
          {supPick ? (
            <>
              {/* #5146 А7 (founder 23.12: «непонятно, что это селектор»): a field like every selector */}
              <SelectField<string>
                testID="catalog-supplier"
                label={t("cat.supplier")}
                labelOnBorder
                value={sup?.id}
                items={sup ? [{ key: sup.id, label: sup.active ? sup.name : t("sup.inArchive", { name: sup.name }) }] : []}
                onChange={() => {}}
                onOpen={() => setPickSup(true)}
                expanded={pickSup}
                opens="list"
                placeholder={t("sup.pick")}
              />
              {!sup && it.vendor?.trim() ? <T v="caption" tone="mut">{t("sup.oldVendor", { name: it.vendor.trim() })}</T> : null}
            </>
          ) : it.supplierId ? (
            // linked by the office: the name follows the supplier (a typed one would disagree with it — review SUP1 №3)
            <View testID="catalog-vendor-locked">
              <T v="caption" tone="mut">{t("sup.vendorLocked", { name: it.vendor ?? "—" })}</T>
            </View>
          ) : (
            <TextField type="company" value={it.vendor ?? ""} onChangeText={(v) => set({ vendor: v })} label={t("cat.vendor")} placeholder="Home Depot, ABC Supply…" />
          )}
          {supPick && sup ? (
            <View testID="catalog-sku">
              <TextField type="identifier" value={it.supplierSku ?? ""} onChangeText={(v) => set({ supplierSku: v })} label={t("sup.sku")} float />
            </View>
          ) : null}
          {/* #5146 А6: two fields in a row at most — the labels are whole */}
          <FieldRow testID="catalog-buy">
            <View testID="catalog-cost">
              <MoneyField zeroEmpty={!found} cents={it.costCents ?? 0} onBad={onBad("cost")} place={form.field("cost")} wordsBelow onChange={(c) => { resetPrice(); set({ costCents: c }); }} label={t("cat.costBuy")} float />
            </View>
            <PctField testID="catalog-vendor-tax" bps={taxBps} onBad={onBad("vendorTax")} place={form.field("vendorTax")} maxBps={10000} wordsBelow onChange={(b) => { resetPrice(); set({ vendorTaxBps: b }); }} label={t("cat.vendorTax")} float />
          </FieldRow>
          <RowView style={{ justifyContent: "space-between" }}>
            <T v="caption" tone="mut">{t("cat.costWithTax")}</T>
            <View testID="catalog-cost-tax">
              <T v="body" w="semibold" tabular>{money(catalogCost(it.costCents ?? 0, taxBps))}</T>
            </View>
          </RowView>

          {/* #2437 Б, #5146 А9: whose markup — the company's (follows Настройки → Документы) or this material's own */}
          <MarkupTitle title={t("cat.sell")} to="/company/documents" toLabel={t("cmk.help.toSettings")} testID="catalog-markup-help" />
          <FieldRow testID="catalog-sell">
            <View testID={fromCo ? "catalog-markup" : "catalog-markup-own"}>
              <PctField
                bps={(fromCo ? coBps : it.markupBps) ?? 0}
                onBad={onBad("markup")}
                place={form.field("markup")}
                maxBps={CATALOG_MARKUP_MAX_BPS}
                wordsBelow
                label={t("cat.markup")}
                float
                onTyping={(on) => {
                  if (on) entry.current = { price, fromCo, markupBps: it.markupBps };
                }}
                onChange={(b) => {
                  resetPrice();
                  // the company's number typed back into a field that followed the company — it follows it still
                  if (b === coBps && (entry.current?.fromCo ?? fromCo)) {
                    setFromCo(true);
                    return set({ markupBps: coBps });
                  }
                  setFromCo(false);
                  set({ markupBps: b });
                }}
              />
            </View>
            <View testID="catalog-price">
              <MoneyField zeroEmpty={!found}
                cents={typedPrice ?? price}
                onBad={onBad("price")}
                place={form.field("price")}
                wordsBelow
                label={t("cat.priceSell")}
                float
                onTyping={(on) => {
                  if (on) return void (entry.current = { price, fromCo, markupBps: it.markupBps });
                  // a price that cannot be kept stays in the field, with its words under it
                  if (priceWhy || typedPrice === null) return;
                  setRounded(typedPrice !== price);
                  setTypedPrice(null);
                }}
                onChange={(c) => {
                  setTypedPrice(c);
                  setRounded(false);
                  const was = entry.current;
                  if (was && c === was.price) {
                    setPriceWhy(null);
                    setFromCo(was.fromCo);
                    return set({ markupBps: was.fromCo ? coBps : was.markupBps });
                  }
                  const r = markupBpsForPrice(it.costCents ?? 0, taxBps, c);
                  setPriceWhy(r.ok ? null : r.why);
                  if (!r.ok) return;
                  setFromCo(false);
                  set({ markupBps: r.bps });
                }}
              />
            </View>
          </FieldRow>
          {wrong().filter((x) => x.id !== "barcode" && x.id !== "url").map((x) => <FieldError key={x.id} text={x.text} testID={`catalog-${x.id}-bad`} />)}
          {rounded ? (
            <View testID="catalog-price-rounded">
              <T v="caption" tone="mut">{t("cat.price.rounded", { amount: money(price) })}</T>
            </View>
          ) : null}
          <View testID="catalog-markup-co" style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2] }}>
            <T v="caption" tone="mut" style={{ flex: 1 }}>
              {fromCo ? t(coSet ? "cmk.card.general" : "cmk.card.generalUnset", { pct: markupPct(coBps) }) : t("cmk.card.own")}
            </T>
            {fromCo ? null : (
              <Button
                label={t("cmk.card.setGeneral", { pct: markupPct(coBps) })}
                variant="ghost"
                size="sm"
                onPress={() => {
                  resetPrice();
                  set({ markupBps: coBps });
                  setFromCo(true);
                }}
              />
            )}
          </View>
          {/* the founder (#4343): the server's 15 % is a fallback, never a choice — said, with the way to set the company's own */}
          {fromCo && !coSet ? (
            <View testID="catalog-markup-unset" style={{ gap: space[2] }}>
              <Banner
                tone="warn"
                title={t("cmk.card.unset", { pct: markupPct(coBps) })}
                action={{ label: t("cmk.card.toSettings"), onPress: () => router.push("/company/documents") }}
              />
            </View>
          ) : null}
          {profit}
        </FieldGroup>
      ) : null}

      {/* #5146 А4: the rest — out of the way until asked */}
      <Collapsible title={t("cat.more")} open={more || badBarcode || badUrl} onToggle={setMore} testID="catalog-more">
        <FieldGroup block>
          {/* one code on the screen is the supplier's (orchestrator 23.12); our own one is kept and shown when it is filled */}
          {found?.sku || it.sku ? (
            <View testID="catalog-own-sku">
              <TextField type="identifier" value={it.sku ?? ""} onChangeText={(v) => set({ sku: v.slice(0, BARCODE_MAX) })} label={t("cat.ownSku")} float />
            </View>
          ) : null}
          <View testID="catalog-barcode">
            <TextField type="identifier" value={it.barcode ?? ""} onChangeText={(v) => set({ barcode: v })} label={t("cat.barcode")} float error={badBarcode ? t("cat.barcodeBad") : undefined} />
          </View>
          <View testID="catalog-url">
            <TextField type="url" value={it.productUrl ?? ""} onChangeText={(v) => set({ productUrl: v })} label={t("cat.url")} float error={badUrl ? t("cat.urlBad") : undefined} />
          </View>
          <ServiceCategoryRow bare value={it.serviceCategoryId} onChange={(serviceCategoryId) => set({ serviceCategoryId })} />
        </FieldGroup>
      </Collapsible>

      {isMat && found && !noCosts && historyOf(store.db, { itemId: it.id }, 1).length ? <CostHistory entries={historyOf(store.db, { itemId: it.id }, 5)} testID="catalog-history" /> : null}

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
        <Button label={t("ue.save")} icon="check" full onPress={submit} />
      </View>
      <SupplierPicker
        visible={pickSup}
        onClose={() => setPickSup(false)}
        onPick={(s) => {
          setPickSup(false);
          // the question when the cost may already have the supplier's tax in it (#1835); else picked at once
          const ask = s ? supplierTaxAsk(taxed, s, costIsNet(taxed)) : null;
          // the question opens once the picker has left (review #1904 №4: never two sheets at once)
          if (s && ask) return void (afterSupPick.current = () => setTaxFor({ s, ask }));
          resetPrice();
          setIt((x) => ({ ...pickSupplier(x, s), placeholder: false }));
        }}
        onCreated={(s) => {
          beforeNew.current = it;
          const ask = supplierTaxAsk(taxed, s, costIsNet(taxed));
          if (ask) return void setTaxFor({ s, ask });
          resetPrice();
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
          resetPrice();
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
    </EditorScreen>
  );
}
