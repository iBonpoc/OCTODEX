/**
 * A supplier (docs/specs/36 §7): contact, account, terms, the purchase tax; its price-list items and the history of
 * their costs; archive with «Отменить» (rule 5). Owner, admin, office only (nav/roles.ts). «new» (or any id
 * not on the phone) — a new supplier.
 */
import { ObjectScreen, EditorScreen } from "@/ui/templates";
import { seeCosts } from "@/features/access";
import { useRequiredForm } from "@/ui/requiredForm";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { space } from "@octo/design-tokens";
import { catalogCost } from "@octo/estimating-engine";
import { useStore } from "@/data/store";
import type { PaymentTerms, Supplier } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { useHelp } from "@/features/help/useHelp";
import { uid } from "@/features/estimateDoc";
import { applyTaxUndo, createdSupplier, emailBad, historyOf, itemsOfSupplier, itemsWithOtherTax, newSupplier, PAYMENT_TERMS, readSupplierTax } from "@/features/suppliers";
import { FieldRow, ButtonPair } from "@/ui/pairs";
import { SelectField } from "@/ui/selectField";
import { CostHistory } from "@/features/SupplierParts";
import { Button, TextField } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { Sheet, useToast } from "@/ui/overlays";
import { CardList, Empty, FieldGroup, FormMain, Screen } from "@/ui/surfaces";
import { useLeaveGuard } from "@/ui/templates";
import { ListCard } from "@/ui/listCard";
import { NotFound } from "@/ui/emptyStates";
import { type GuardedUndo } from "@/data/undo";
import { requiredIds } from "@/features/requiredFields";
import { SheetFooter } from "@/ui/sheetFooter";

type TermsKey = PaymentTerms | "none";

export default function SupplierScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const { t, money } = useI18n();
  const toast = useToast();
  const help = useHelp("supplier");
  const found = (store.db.suppliers ?? []).find((x) => x.id === id);
  const [s, setS] = useState<Supplier>(() => found ?? newSupplier(uid()));
  const [ask, setAsk] = useState<{ n: number; pct: string } | null>(null);
  const undoRef = useRef<GuardedUndo | null>(null);
  // the rate the form was opened with: only a rate the person changed goes through the door (a sync may bring another one meanwhile)
  const openedTax = useRef(found?.taxBps);
  const [taxText, setTaxText] = useState(() => (s.taxBps === undefined ? "" : String(s.taxBps / 100)));
  const set = (p: Partial<Supplier>) => setS((x) => ({ ...x, ...p }));
  const back = () => (router.canGoBack() ? router.back() : router.replace("/purchase-orders?view=suppliers" as never));
  // #2010 (rule 5): «назад», the swipe, the Android «Назад», the browser's back ask while the supplier differs from what opened (or
  // from what was last saved here); after «Сохранить», «Применить» or «В архив» the screen goes on its own (`done`)
  const opened = useRef(JSON.stringify([s, taxText]));
  // #4661 PR-3: the question's «Сохранить» — the supplier's own «Сохранить» (required fields asked as by the button)
  const guard = useLeaveGuard({ dirty: JSON.stringify([s, taxText]) !== opened.current, back, save: () => submit() });
  const done = () => {
    guard.lift();
    back();
  };
  const form = useRequiredForm(requiredIds("suppliers/[id].tsx"));
  /** what is wrong with the rate as typed; none — it is a rate (or empty: not set) */
  const taxWrong = (v: string): string | undefined => {
    const r = readSupplierTax(v);
    return r.ok ? undefined : t(r.over ? "num.bad.over" : "num.bad.percentMax", { max: 100 });
  };
  const submit = () =>
    form.submit(
      [
        ...(s.name.trim() !== "" ? [] : [{ id: "name", text: t("form.req.supName") }]),
        ...(emailBad(s.email) ? [{ id: "email", text: t("sup.emailBad") }] : []),
        ...(taxWrong(taxText) ? [{ id: "tax", text: taxWrong(taxText)! }] : []),
      ],
      save,
    );
  const costs = seeCosts(store.db, store.role, store.mode);
  const items = found ? itemsOfSupplier(store.db, found.id) : [];
  // spec 36: the newest history rows of this supplier from the server, when opened (director's check of #459 Н4)
  const loadHistory = store.loadCostHistory;
  useEffect(() => {
    if (found && costs) loadHistory({ supplierId: found.id });
    // once per supplier: the store's functions are not stable across renders, the read would loop
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found?.id, costs]);

  const save = () => {
    // #1834: the rate has one door (the server's supplier_set_tax); the rest of the supplier is saved as before. The upsert of the
    // form still carries the old rate (the server keeps the stored one), so only a real change goes through the door
    const rateChanged = !!found && costs && s.taxBps !== openedTax.current;
    const undoSave = store.saveSupplier(found ? { ...s, taxBps: found.taxBps } : s);
    const undoRate = rateChanged ? store.setSupplierTax(s.id, s.taxBps) : undefined;
    undoRef.current = undoRate ? store.undoTogether([undoSave, undoRate]) : undoSave;
    if (!found) createdSupplier.set(s.id);
    toast.show(t("sup.saved", { name: s.name.trim() }), undoRef.current);
    opened.current = JSON.stringify([s, taxText]);
    // the tax changed and some of its items count with another one: ask before changing their prices
    const other = costs && !rateChanged ? itemsWithOtherTax(store.db, { ...s, taxBps: s.taxBps }) : [];
    if (found && s.taxBps !== undefined && s.taxBps !== found.taxBps && other.length) {
      setAsk({ n: other.length, pct: (s.taxBps / 100).toString() });
      return;
    }
    done();
  };
  const apply = () => {
    const n = ask?.n ?? 0;
    const undoApply = store.applySupplierTax(s.id);
    const undoSave = undoRef.current;
    // one «Отменить» for both: the items' tax and the supplier's own (review SUP1 №6 — the second toast replaces the first);
    // the supplier's save already sent — only «Применить» (applyTaxUndo)
    toast.show(t("sup.applied", { n }), applyTaxUndo(store.undoTogether, undoSave, undoApply));
    setAsk(null);
    done();
  };
  const archive = (active: boolean) => {
    toast.show(t(active ? "sup.restoredToast" : "sup.archivedToast", { name: s.name }), store.setSupplierActive(s.id, active));
    done();
  };
  // an address of a supplier that is not on the phone (not loaded yet, another company's, archived elsewhere) is not a
  // new one: a form with a fresh id would make a double (review SUP1 №4)
  if (!found && id !== "new") {
    return (
      <Screen title={t("sup.edit")} back={back}>
        <NotFound testID="sup-not-found" title={t("sup.notFound")} listLabel={t("empty.toSuppliers")} onList={() => router.replace("/purchase-orders?view=suppliers" as never)} />
      </Screen>
    );
  }
  const taxField = form.field("tax", taxWrong);
  const terms: TermsKey = s.terms ?? "none";

  return (
    <Shell found={!!found} help={help} back={guard.back} name={s.name} kind={t("sup.nameLabel")} title={t("sup.new")} labels={{ expand: t("ds.proto.expand"), collapse: t("ds.proto.collapse"), more: (n: number) => t("ds.proto.moreN", { n }) }}>
      <FieldGroup>
        <View testID="sup-name">
          <TextField type="company" value={s.name} onChangeText={(v) => set({ name: v })} label={t("sup.nameLabel")} float field={form.field("name")} />
        </View>
        <TextField type="name" value={s.contactName ?? ""} onChangeText={(v) => set({ contactName: v })} label={t("sup.contact")} float />
        <View testID="sup-phone">
          <TextField type="phone" value={s.phone ?? ""} onChangeText={(v) => set({ phone: v })} label={t("sup.phone")} float />
        </View>
        <TextField type="email" value={s.email ?? ""} onChangeText={(v) => set({ email: v })} label={t("sup.email")} float field={form.field("email", (v) => (emailBad(v) ? t("sup.emailBad") : undefined))} />
        <View testID="sup-account">
          <TextField type="identifier" value={s.accountNumber ?? ""} onChangeText={(v) => set({ accountNumber: v })} label={t("sup.account")} float />
        </View>
        <TextField type="street" value={s.address ?? ""} onChangeText={(v) => set({ address: v })} label={t("sup.address")} float />
      </FieldGroup>

      <FieldGroup>
        {/* founder 19.12 (#4797): the terms and the tax — one line of two fields (as «Город / ZIP»); the empty tax is «not set», not 0% */}
        <FieldRow testID="sup-terms-tax">
          <View testID="supplier-terms">
            <SelectField<TermsKey>
              labelOnBorder
              label={t("sup.terms")}
              value={terms}
              onChange={(k) => set({ terms: k === "none" ? undefined : k })}
              items={[{ key: "none", label: t("sup.terms.none") }, ...PAYMENT_TERMS.map((k) => ({ key: k as TermsKey, label: t(`sup.terms.${k}` as DictKey) }))]}
            />
          </View>
          <View testID="sup-tax">
            {/* empty = not set (not 0%): its own text; what is not a rate up to 100% is said under the field and is not saved (#3325) */}
            <TextField
              type="percent"
              value={taxText}
              onChangeText={(v) => {
                setTaxText(v);
                const r = readSupplierTax(v);
                if (r.ok) set({ taxBps: r.bps });
              }}
              field={taxField}
              label={t("sup.tax")}
              float
              placeholder={t("sup.taxNone")}
              a11yLabel={t("sup.tax")}
              // DS §11 п.18: «Очистить» in the field — empty is «not set», not 0% (#4797)
              action={taxText !== "" ? { icon: "close", label: t("sup.taxClear"), testID: "sup-tax-clear", onPress: () => { setTaxText(""); taxField.clear(); set({ taxBps: undefined }); } } : undefined}
            />
          </View>
        </FieldRow>
        {s.terms === "custom" ? (
          <TextField type="text" value={s.termsNote ?? ""} onChangeText={(v) => set({ termsNote: v })} label={t("sup.termsNote")} placeholder={t("sup.termsNote")} />
        ) : null}
        {/* not set ≠ 0%: a supplier without a tax leaves an item's own when picked (spec 36 §1г); clear the field to unset it. One hint at a time */}
        <T v="caption" tone="mut">{t(s.taxBps === undefined ? "sup.taxNotSet" : "sup.taxHint")}</T>
        <TextField type="note" value={s.notes ?? ""} onChangeText={(v) => set({ notes: v })} label={t("sup.notes")} float multiline />
      </FieldGroup>

      <FormMain testID="sup-save">
        <Button label={t("ue.save")} icon="check" size="bar" full testID="supplier-save" onPress={submit} />
      </FormMain>

      {found ? (
        <>
          <T v="heading">{t("sup.itemsTitle")}</T>
          {items.length === 0 ? (
            <Empty icon="note" title={t("sup.noItems")} />
          ) : (
            <CardList>
              {items.map((it) => (
                <ListCard
                  key={it.id}
                  density="compact"
                  title={it.name}
                  lead={{ kind: "icon", icon: "box" }}
                  // our cost only for who sees costs (19 §9); the SKU is not money
                  value={costs && it.costCents !== undefined ? `${money(catalogCost(it.costCents, it.vendorTaxBps ?? 0))} / ${it.unit}` : undefined}
                  facts={{ ref: it.supplierSku }}
                  onPress={() => router.push(`/catalog/${it.id}`)}
                />
              ))}
            </CardList>
          )}
          {costs ? <CostHistory entries={historyOf(store.db, { supplierId: found.id }, 10)} showItem testID="sup-history" /> : null}
          <View testID="sup-archive">
            {found.active ? (
              <Button label={t("sup.archive")} icon="trash" variant="ghost" full onPress={() => archive(false)} />
            ) : (
              <Button label={t("sup.restore")} icon="undo" variant="ghost" full onPress={() => archive(true)} />
            )}
          </View>
        </>
      ) : null}

      <Sheet visible={!!ask} onClose={() => { setAsk(null); done(); }} title={t("sup.applyTitle", { pct: ask?.pct ?? "", n: ask?.n ?? 0 })}>
        <View style={{ gap: space[3] }}>
          <T v="body">{t("sup.applyHint")}</T>
          <SheetFooter>
            <ButtonPair
              ids={{ main: "sup-apply" }}
              main={{ label: t("sup.apply"), onPress: apply }}
              second={{ label: t("sup.notNow"), variant: "ghost", onPress: () => { setAsk(null); done(); } }}
            />
          </SheetFooter>
        </View>
      </Sheet>
      {guard.sheet}
    </Shell>
  );
}

function Shell({ found, help, back, name, title, labels, children }: any) {
  if (!found) return <EditorScreen testID="sup-new" title={title} help={help} back={back} dirty={false}>{children}</EditorScreen>;
  return <ObjectScreen<never> testID="sup-screen" help={help} back={back} header={{ testID: "sup-head", title: name, record: "Поставщик", labels }} sections={[]} section={undefined as never} onSection={() => {}} sectionsLabel="">{children}</ObjectScreen>;
}
