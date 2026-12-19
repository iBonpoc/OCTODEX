/**
 * A supplier (docs/specs/36 §7): contact, account, terms, the purchase tax; its price-list items and the history of
 * their costs; archive with «Отменить» (rule 5). Owner, admin, office only (nav/roles.ts). «new» (or any id
 * not on the phone) — a new supplier.
 */
import { seeCosts } from "@/features/access";
import { useRequiredForm } from "@/ui/requiredForm";
import { useEffect, useRef, useState } from "react";
import { Linking, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { space } from "@octo/design-tokens";
import { catalogCost } from "@octo/estimating-engine";
import { useStore } from "@/data/store";
import type { PaymentTerms, Supplier } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { uid } from "@/features/estimateDoc";
import { applyTaxUndo, emailBad, historyOf, itemsOfSupplier, itemsWithOtherTax, PAYMENT_TERMS } from "@/features/suppliers";
import { mailtoHref } from "@/features/contactLinks";
import { FieldRow } from "@/ui/pairs";
import { SelectField } from "@/ui/selectField";
import { parsePctToBps } from "@octo/estimating-engine";
import { CostHistory } from "@/features/SupplierParts";
import { Button, TextField } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { Sheet, useToast } from "@/ui/overlays";
import { CardList, Empty, FieldGroup, RowView, Screen } from "@/ui/surfaces";
import { useLeaveGuard } from "@/ui/templates";
import { ListCard } from "@/ui/listCard";
import { NotFound } from "@/ui/emptyStates";
import { type GuardedUndo } from "@/data/undo";

type TermsKey = PaymentTerms | "none";

export default function SupplierScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const { t, money } = useI18n();
  const toast = useToast();
  const found = (store.db.suppliers ?? []).find((x) => x.id === id);
  const [s, setS] = useState<Supplier>(() => found ?? { id: uid(), name: "", active: true });
  const [ask, setAsk] = useState<{ n: number; pct: string } | null>(null);
  const undoRef = useRef<GuardedUndo | null>(null);
  // the rate the form was opened with: only a rate the person changed goes through the door (a sync may bring another one meanwhile)
  const openedTax = useRef(found?.taxBps);
  const [taxText, setTaxText] = useState(() => (found?.taxBps === undefined ? "" : String(found.taxBps / 100)));
  const set = (p: Partial<Supplier>) => setS((x) => ({ ...x, ...p }));
  const back = () => (router.canGoBack() ? router.back() : router.replace("/suppliers"));
  // #2010 (rule 5): «назад», the swipe, the Android «Назад», the browser's back ask while the supplier differs from what opened (or
  // from what was last saved here); after «Сохранить», «Применить» or «В архив» the screen goes on its own (`done`)
  const opened = useRef(JSON.stringify([s, taxText]));
  // #4661 PR-3: the question's «Сохранить» — the supplier's own «Сохранить» (required fields asked as by the button)
  const guard = useLeaveGuard({ dirty: JSON.stringify([s, taxText]) !== opened.current, back, save: () => submit() });
  const done = () => {
    guard.lift();
    back();
  };
  const form = useRequiredForm();
  const submit = () =>
    form.submit(
      [
        ...(s.name.trim() !== "" ? [] : [{ id: "name", text: t("form.req.supName") }]),
        ...(emailBad(s.email) ? [{ id: "email", text: t("sup.emailBad") }] : []),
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
        <NotFound testID="sup-not-found" title={t("sup.notFound")} listLabel={t("empty.toSuppliers")} onList={() => router.replace("/suppliers")} />
      </Screen>
    );
  }
  const mail = mailtoHref(s.email);
  const terms: TermsKey = s.terms ?? "none";

  return (
    <Screen form title={found ? t("sup.edit") : t("sup.new")} back={guard.back}>
      <FieldGroup>
        <View testID="sup-name">
          <TextField type="company" value={s.name} onChangeText={(v) => set({ name: v })} placeholder={t("sup.name")} label={t("sup.nameLabel")} field={form.field("name")} />
        </View>
        <TextField type="name" value={s.contactName ?? ""} onChangeText={(v) => set({ contactName: v })} placeholder={t("sup.contact")} />
        <View testID="sup-phone">
          <TextField type="phone" value={s.phone ?? ""} onChangeText={(v) => set({ phone: v })} placeholder={t("sup.phone")} />
        </View>
        <TextField type="email" value={s.email ?? ""} onChangeText={(v) => set({ email: v })} placeholder={t("sup.email")} field={form.field("email", (v) => (emailBad(v) ? t("sup.emailBad") : undefined))} />
        <View testID="sup-account">
          <TextField type="identifier" value={s.accountNumber ?? ""} onChangeText={(v) => set({ accountNumber: v })} placeholder={t("sup.account")} />
        </View>
        <TextField type="street" value={s.address ?? ""} onChangeText={(v) => set({ address: v })} placeholder={t("sup.address")} />
        {mail ? (
          <RowView>
            {mail ? <Button label={t("sup.write")} icon="mail" variant="secondary" size="sm" onPress={() => void Linking.openURL(mail).catch(() => undefined)} /> : null}
          </RowView>
        ) : null}
      </FieldGroup>

      <FieldGroup>
        {/* founder 19.12 (#4797): the terms and the tax — one line of two fields (as «Город / ZIP»); the empty tax is «not set», not 0% */}
        <FieldRow testID="sup-terms-tax">
          <View testID="supplier-terms">
            <SelectField<TermsKey>
              labelAbove
              label={t("sup.terms")}
              value={terms}
              onChange={(k) => set({ terms: k === "none" ? undefined : k })}
              items={[{ key: "none", label: t("sup.terms.none") }, ...PAYMENT_TERMS.map((k) => ({ key: k as TermsKey, label: t(`sup.terms.${k}` as DictKey) }))]}
            />
          </View>
          <View testID="sup-tax" style={{ gap: space[1] }}>
            {/* the caption over the frame, as the terms field beside it (DS §8.3 a row of narrow fields: the label over) */}
            <T v="caption" tone="mut" numberOfLines={1}>{t("sup.tax")}</T>
            {/* empty = not set (not 0%): its own text, the engine parses it */}
            <TextField
              type="percent"
              value={taxText}
              onChangeText={(v) => {
                setTaxText(v);
                const b = v.trim() === "" ? null : parsePctToBps(v);
                if (v.trim() === "") set({ taxBps: undefined });
                else if (b !== null) set({ taxBps: Math.min(b, 10000) });
              }}
              placeholder={t("sup.taxNone")}
              a11yLabel={t("sup.tax")}
            />
          </View>
        </FieldRow>
        {s.terms === "custom" ? (
          <TextField type="text" value={s.termsNote ?? ""} onChangeText={(v) => set({ termsNote: v })} placeholder={t("sup.termsNote")} />
        ) : null}
        {/* not set ≠ 0%: a supplier without a tax leaves an item's own when picked (spec 36 §1г); clear the field to unset it */}
        {s.taxBps === undefined ? <T v="caption" tone="mut">{t("sup.taxNotSet")}</T> : null}
        <T v="caption" tone="mut">{t("sup.taxHint")}</T>
        <TextField type="note" value={s.notes ?? ""} onChangeText={(v) => set({ notes: v })} placeholder={t("sup.notes")} multiline />
      </FieldGroup>

      <View testID="sup-save">
        <Button label={t("ue.save")} icon="check" full testID="supplier-save" onPress={submit} />
      </View>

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
          <View testID="sup-apply">
            <Button label={t("sup.apply")} icon="check" full onPress={apply} />
          </View>
          <Button label={t("sup.notNow")} variant="ghost" full onPress={() => { setAsk(null); done(); }} />
        </View>
      </Sheet>
      {guard.sheet}
    </Screen>
  );
}
