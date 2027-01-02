import { useNestedRadius } from "@/ui/nestedRadius";
import { useEffect, useRef, useState } from "react";
import { Image, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import { component, radius, space, size } from "@octo/design-tokens";
import { CATALOG_MARKUP_MAX_BPS } from "@octo/estimating-engine";
import { useStore } from "@/data/store";
import type { Address, Company, CompanyContact, CompanyLicense, EntityType, LicenseKind } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { uid } from "@/features/estimateDoc";
import { salesTaxForSave, salesTaxInDraft, salesTaxSwitched } from "@/features/estimateTax";
import { Labeled, RatePctField, usePercentWords, useWrongNumbers, WholeField } from "@/features/fields";
import { SETUP_STEPS, stepHint, stepTitle, wizardSteps, type SetupStep } from "@/features/companySetup";
import { tzLabel } from "@/features/scheduleSettings";
import { logoFit } from "@/features/logoFit";
import { ServiceCategoryEditor } from "@/features/ServiceCategoryPicker";
import { CompanyTerms } from "@/features/CompanyTerms";
import { Button, ChoiceChips, IconButton, ReadOnly, StatusChip, TextField, Toggle, useReadOnly } from "@/ui/controls";
import { ButtonPair } from "@/ui/pairs";
import { SelectField } from "@/ui/selectField";
import { T } from "@/ui/primitives";
import { useToast } from "@/ui/overlays";
import { ToggleRow } from "@/ui/toggleRow";
import { Card, Empty, FieldGroup, RowView, Screen } from "@/ui/surfaces";
import { FieldError, useRequiredForm, type Problem } from "@/ui/requiredForm";
import { namedError } from "@/ui/floatLabelRule";
import { StatusNote } from "@/ui/statusNote";
import { UnsavedAskSheet } from "@/ui/unsavedAskSheet";
import { useConfirm } from "@/ui/confirmDialog";
import { useLeaveGuard } from "@/ui/templates";
import { seeCosts } from "@/features/access";
import { companyMarkupBps, markupCandidates } from "@/data/companyMarkup";
import { HelpTitle, MarkupInput, MarkupTitle, markupPct } from "@/features/CompanyMarkupField";
import { resolveHelp, type ScreenHelp } from "@/features/help/helpRegistry";
import { useHelp } from "@/features/help/useHelp";
import { PayWaysEditor } from "@/features/payments/PayWaysEditor";
import { payWaysNow, withPayWays } from "@/features/payments/payWays";

const ENTITY: EntityType[] = ["llc", "corporation", "sole_proprietor", "partnership", "other"];
// license kinds are examples, not a rule of any state (#2065): «other» first, a California one is just one of them
const LIC: LicenseKind[] = ["other", "city_business", "cslb", "his"];
const emptyAddr: Address = { line1: "", city: "", state: "", zip: "" };

/**
 * One section of the company profile. With ?wizard=1 it is a step of the first-run setup:
 * "Save and continue" / "Skip" go to the next step; the last step returns home.
 */
/** the ends of «Действует, дней»: past them is an error, never a quiet cut */
const VALID_DAYS = { min: 1, max: 180 };

/** the words of a «?» from the registry (its link, when it has one, stays with the block's own «?») */
const helpText = (h: ScreenHelp) => (typeof h === "string" ? h : h.body);

export default function CompanySection() {
  const { section, wizard } = useLocalSearchParams<{ section: SetupStep; wizard?: string }>();
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const c = store.db.company;
  const [draft, setDraft] = useState<Company | null>(c ? (JSON.parse(JSON.stringify(c)) as Company) : null);
  // #2002 review: «Назад» saves only what was typed HERE — compared with the step as it opened, not with a company that
  // changed meanwhile (a sync, another director); and one tap goes once
  const opened = useRef(draft ? JSON.stringify(draft) : "");
  const leaving = useRef(false);
  const step = SETUP_STEPS.includes(section) ? section : "profile";
  const isWizard = wizard === "1";
  // #5151: an open contact / license editor has its own «Сохранить» — one filled button at a time
  const [editing, setEditing] = useState(false);
  // the wizard's steps: «Направления» only when no direction was chosen at the first run (#2007)
  const steps = c ? wizardSteps(c, store.db.serviceCategories, step) : SETUP_STEPS;
  const idx = steps.indexOf(step);
  // spec 26 §3 (07.11): the office sees the company settings, only the director changes them
  const ro = store.role !== "director";
  const back = () => (router.canGoBack() ? router.back() : router.replace("/company"));
  // #2437 Б: the company's markup on materials — who sees our costs sees it, the director changes it (its own table and write,
  // never in the company's patch); empty while the company has no number of its own (the server's 1500 is not a choice)
  const seesCosts = seeCosts(store.db, store.role, store.mode);
  const [mk, setMk] = useState<number | null>(c?.materialMarkupBps ?? null);
  // #5065: a text that is not the number («150» of a deposit) does not change it — «Сохранить» leads to the field (DS §11 п.3)
  const form = useRequiredForm();
  const nums = useWrongNumbers<"days" | "deposit" | "markup" | "salesTax">();
  const percentWords = usePercentWords();
  // #4987: the «?» of the blocks «Новые сметы» and «Оплата от клиентов» — entries of the registry (#890); `useHelp` is the SCREEN's «?»
  // (its guard), the blocks' step is #890 PR-3 — until then the entry is read with `resolveHelp`
  // the SCREEN's «?» — shown only on the step «Сметы и оплата» (#4358)
  const help = useHelp("companyDocuments");
  const estHelp = resolveHelp("coNewEstimates", t);
  const payHelp = resolveHelp("coPayment", t);
  const waysHelp = resolveHelp("coPayWays", t);
  const markupUnset = !ro && mk === null && c?.materialMarkupBps === undefined;
  const [dialog, ask] = useConfirm();
  // #5065: the wizard's «Назад» with a wrong number asks — the text went without a word
  const [askPrev, setAskPrev] = useState(false);
  const markupUndo = () =>
    step === "documents" && !ro && seesCosts && mk !== null && mk !== c?.materialMarkupBps ? store.setCompanyMaterialMarkup(mk) : null;
  // #2010 (rule 5): «назад», the swipe, the Android «Назад», the browser's back ask while this step has unsaved edits — the step's
  // fields (a list section — contacts, licenses — saves each row itself) or a typed markup (crm-review of #2437 Б); after «Сохранить»,
  // «Пропустить» or the wizard's «Назад» (it keeps what is typed) the screen goes on its own — `lift` first
  const listSection = step === "contacts" || step === "licenses";
  const markupDirty = step === "documents" && !ro && seesCosts && mk !== (c?.materialMarkupBps ?? null);
  // #5065: the company's own markup erased: it cannot be taken away (0 is an answer), so «Сохранено» with the old number kept was not true
  const markupErased = markupDirty && mk === null;
  // #5154: sales tax on with no rate is not a setting — asked at its field (we never put a rate of our own: states differ)
  const salesTax = draft?.estimate.salesTax;
  const salesTaxWrong = (): Problem[] => {
    const label = t("co.salesTaxRate");
    if (nums.wrong.salesTax) return [{ id: "salesTax", text: namedError(label, t("co.salesTaxBad")) }];
    return step === "documents" && salesTax?.enabled && !salesTax.ratePpm ? [{ id: "salesTax", text: t("co.salesTaxNeed") }] : [];
  };
  /** what is wrong in the row of «Новые сметы», in its order; the fields are narrow, the words under the row name theirs */
  const wrongInRow = (): Problem[] =>
    (["days", "deposit", "markup"] as const).flatMap((k) => {
      const bad = nums.wrong[k];
      if (!bad) return k === "markup" && markupErased ? [{ id: k, text: t("cmk.need") }] : [];
      const label = t(k === "days" ? "co.validDays" : k === "deposit" ? "company.depositPct" : "cmk.label");
      return [{ id: k, text: namedError(label, k === "days" ? t("num.bad.wholeIn", { min: VALID_DAYS.min, max: VALID_DAYS.max }) : percentWords(bad === "over", k === "deposit" ? 10000 : CATALOG_MARKUP_MAX_BPS)) }];
    });
  /** every field of the step that stops «Сохранить», in the order on the screen */
  const wrongNumbers = (): Problem[] => [...wrongInRow(), ...salesTaxWrong()];
  // #4661 PR-3: the question's «Сохранить» — the step's own save (no name or a wrong number — the step stays, its button says why).
  // In the wizard the person asked to go BACK: «Сохранить» keeps what is typed and goes to the step before (`goPrev`), never on to
  // the next step (`save` → `goNext`; found in #4691 п.2); step 1 has no step before — the question has no «Сохранить» there
  const guard = useLeaveGuard({
    dirty: !ro && ((!listSection && !!draft && JSON.stringify(draft) !== opened.current) || markupDirty || nums.any),
    back,
    save: isWizard ? (idx > 0 ? () => form.submit(wrongNumbers(), goPrev) : undefined) : () => { if (draft?.name.trim()) form.submit(wrongNumbers(), save); },
  });

  if (!c || !draft) {
    return (
      <Screen title={t("co.title")} back={back}>
        <Empty icon="home2" title={t("co.none")} />
      </Screen>
    );
  }
  const set = (p: Partial<Company>) => setDraft((d) => (d ? { ...d, ...p } : d));

  const candidates = step === "documents" && seesCosts ? markupCandidates(store.db.catalog).length : 0;
  const applyMarkup = async () => {
    const pct = markupPct(companyMarkupBps(c));
    const k = await ask({
      title: t("cmk.apply.title", { pct }),
      text: t("cmk.apply.text", { n: String(candidates) }),
      actions: [
        { key: "cancel", label: t("cmk.apply.cancel"), tone: "cancel", testID: "co-markup-apply-cancel" },
        { key: "go", label: t("cmk.apply.go"), tone: "primary", testID: "co-markup-apply-go" },
      ],
      testID: "co-markup-apply-ask",
    });
    if (k !== "go") return;
    const r = store.applyCompanyMarkup();
    if (r.n) toast.show(t("cmk.applied", { pct, n: String(r.n) }), r.undo);
  };
  const goNext = () => {
    guard.lift();
    const next = steps[idx + 1];
    if (isWizard && next) router.replace(`/company/${next}?wizard=1`);
    else if (isWizard) router.replace("/today");
    else back();
  };
  const patchOf = (): Partial<Company> => {
    // the time zone and the schedule are saved by «Расписание» (П4a), the lead assignee by «Продажи»: a section opened
    // before must not roll them back; the sales tax (#5154) — only when it was changed on this screen
    const { licenses: _l, contacts: _c, id: _i, timezone: _tz, scheduleSettings: _s, businessHours: _h, leadDefaultAssigneeId: _a, materialMarkupBps: _m, ...patch } = draft;
    const was = opened.current ? (JSON.parse(opened.current) as Company).estimate.salesTax : undefined;
    return { ...patch, estimate: salesTaxForSave(draft.estimate, was, c.estimate.salesTax), skipped: draft.skipped.filter((s) => s !== step) };
  };
  const save = () => {
    const undo0 = store.saveCompany(patchOf());
    const undo1 = markupUndo();
    const undo = undo1 ? store.undoTogether([undo0, undo1]) : undo0;
    toast.show(store.online ? t("co.saved") : t("offline.queued"), undo);
    // saved: what is on the screen now is the step «as it is» — a «назад» after it does not ask (#2010)
    opened.current = JSON.stringify(draft);
    // a new markup and materials without one: the screen stays — its next step «Применить N% к материалам» is here (crm-review)
    if (undo1 && !isWizard && candidates > 0) return;
    goNext();
  };
  // #2002 (founder 17.11): «Назад» to the step before — what is typed here is kept (saved as «Сохранить» saves it, quietly),
  // the step before opens with its own fields and its own «Сохранить и дальше» (its required fields are asked there again)
  const prev = isWizard && idx > 0 ? steps[idx - 1] : undefined;
  const goPrev = () => {
    if (!prev || leaving.current) return;
    leaving.current = true;
    // the name is on step 1 only: an empty name (step 1 skipped) does not stop what is typed on this step from being kept
    const changed = !listSection && JSON.stringify(draft) !== opened.current;
    if (changed && !ro) {
      store.saveCompany(patchOf());
    }
    if (!ro) markupUndo();
    guard.lift();
    router.replace(`/company/${prev}?wizard=1`);
  };
  const toPrev = () => (wrongNumbers().length ? setAskPrev(true) : goPrev());
  const dropToPrev = () => {
    if (!prev || leaving.current) return;
    leaving.current = true;
    guard.lift();
    router.replace(`/company/${prev}?wizard=1`);
  };
  const skip = () => {
    store.saveCompany({ skipped: Array.from(new Set([...c.skipped, step])) });
    goNext();
  };

  return (
    <Screen
      form
      title={t(stepTitle(step))}
      // #4358 вариант А: the screen's hint is in «?» (not a paragraph over the first block); rule 33 — with where the prices are
      help={step === "documents" ? help : undefined}
      back={guard.back}
      subtitle={isWizard ? t("co.stepOf", { i: idx + 1, n: steps.length }) : undefined}
    >
      {ro ? <StatusChip status="info" label={t("fix.co.readOnly")} soft /> : null}
      {step === "documents" ? null : (
        <T v="body" tone="mut">
          {t(stepHint(step))}
        </T>
      )}
      <ReadOnly value={ro}>

      {step === "profile" ? (
        <FieldGroup testID="co-group-profile">
          <Labeled label={t("co.name")}>
            <TextField type="company" value={draft.name} onChangeText={(v) => set({ name: v })} placeholder="Acme Home Services" required />
          </Labeled>
          <Labeled label={t("co.legalName")}>
            <TextField type="company" value={draft.legalName ?? ""} onChangeText={(v) => set({ legalName: v })} placeholder="Acme Home Services LLC" />
          </Labeled>
          <Labeled label={t("co.entity")}>
            <ChoiceChips value={draft.entityType ?? ("" as EntityType)} onChange={(v) => set({ entityType: v })} items={ENTITY.map((e) => ({ key: e, label: t(`co.entity.${e}` as DictKey) }))} />
          </Labeled>
          {store.role === "director" ? (
            <Labeled label={t("co.ein")}>
              <TextField type="ein" value={draft.ein ?? ""} onChangeText={(v) => set({ ein: v })} placeholder="12-3456789" hint={t("co.einWho")} />
            </Labeled>
          ) : null}
          <Labeled label={t("co.phone")}>
            <TextField type="phone" value={draft.phone ?? ""} onChangeText={(v) => set({ phone: v })} placeholder="(555) 555-0100" icon="phone" />
          </Labeled>
          <Labeled label={t("co.email")}>
            <TextField type="email" value={draft.email ?? ""} onChangeText={(v) => set({ email: v })} placeholder="office@company.com" icon="mail" />
          </Labeled>
          <Labeled label={t("co.website")}>
            <TextField type="url" value={draft.website ?? ""} onChangeText={(v) => set({ website: v })} placeholder="https://" icon="globe" />
          </Labeled>
        </FieldGroup>
      ) : null}

      {step === "address" ? (
        <>
          {/* DS §11 п.17 (#1455): the fields lie on the screen, a group under its title — no second plate */}
          <FieldGroup title={t("co.address")} testID="co-group-address">
            <AddressFields value={draft.address} onChange={(a) => set({ address: a })} />
          </FieldGroup>
          <FieldGroup testID="co-group-mailing">
            <RowView style={{ minHeight: size.hitMin }}>
              <T v="body" style={{ flex: 1 }}>
                {t("co.mailingDifferent")}
              </T>
              <Toggle label={t("co.mailingDifferent")} on={!!draft.mailingAddress} onChange={(on) => set({ mailingAddress: on ? { ...emptyAddr } : undefined })} />
            </RowView>
            {draft.mailingAddress ? <AddressFields value={draft.mailingAddress} onChange={(a) => set({ mailingAddress: a })} /> : null}
          </FieldGroup>
          {/* the time zone lives in «Расписание» (П4a); here, in the address — a line that leads there */}
          <Card onPress={() => router.push("/company/schedule")} accessibilityLabel={t("schs.title")}>
            <RowView style={{ justifyContent: "space-between" }}>
              <T v="body">{t("schs.tzLine", { tz: tzLabel(c.timezone) })}</T>
              <T v="caption" tone="mut">{t("schs.title")}</T>
            </RowView>
          </Card>
        </>
      ) : null}

      {step === "contacts" ? <ContactsEditor onEditing={setEditing} /> : null}
      {step === "licenses" ? <LicensesEditor onEditing={setEditing} /> : null}

      {step === "insurance" ? (
        <>
          <FieldGroup title={t("co.cgl")} testID="co-group-cgl">
            <TextField type="company" value={draft.insurance.cglCarrier ?? ""} onChangeText={(v) => set({ insurance: { ...draft.insurance, cglCarrier: v } })} label={t("co.carrier")} placeholder={t("co.carrier")} />
            <TextField type="identifier" value={draft.insurance.cglPolicy ?? ""} onChangeText={(v) => set({ insurance: { ...draft.insurance, cglPolicy: v } })} label={t("co.policy")} placeholder={t("co.policy")} />
          </FieldGroup>
          <FieldGroup title={t("co.wc")} testID="co-group-wc">
            <RowView style={{ minHeight: size.hitMin }}>
              <T v="body" style={{ flex: 1 }}>
                {t("co.wcExempt")}
              </T>
              <Toggle label={t("co.wcExempt")} on={!!draft.insurance.wcExempt} onChange={(on) => set({ insurance: { ...draft.insurance, wcExempt: on } })} />
            </RowView>
            {!draft.insurance.wcExempt ? (
              <>
                <TextField type="company" value={draft.insurance.wcCarrier ?? ""} onChangeText={(v) => set({ insurance: { ...draft.insurance, wcCarrier: v } })} label={t("co.carrier")} placeholder={t("co.carrier")} />
                <TextField type="identifier" value={draft.insurance.wcPolicy ?? ""} onChangeText={(v) => set({ insurance: { ...draft.insurance, wcPolicy: v } })} label={t("co.policy")} placeholder={t("co.policy")} />
              </>
            ) : null}
          </FieldGroup>
          <FieldGroup testID="co-group-cancel">
            <Labeled label={t("co.cancelEmail")}>
              <TextField type="email" value={draft.cancelEmail ?? ""} onChangeText={(v) => set({ cancelEmail: v })} placeholder="office@company.com" />
            </Labeled>
          </FieldGroup>
        </>
      ) : null}

      {step === "brand" ? <BrandEditor draft={draft} set={set} /> : null}

      {step === "trades" ? <ServiceCategoryEditor /> : null}
      {/* add-on modules of a direction (docs/specs/33 П15): their own screen, not a step of the first-run setup */}
      {step === "trades" && !wizard ? (
        <View testID="trades-modules">
          <Card onPress={() => router.push("/company/modules")} accessibilityLabel={t("mod.title")}>
            <T v="body" w="semibold">{t("mod.title")}</T>
            <T v="caption" tone="mut">{t("mod.tradesLink")}</T>
          </Card>
        </View>
      ) : null}

      {step === "documents" ? (
        <>
          {/* #4740 (founder 18.12 #4691, 19.12): no «Язык документов» and no terms per language — he keeps his own templates in each
              language; a client's language stays on the person (docLanguageFor), the company's stored default is kept as it is */}
          {/* #4740 (founder 19.12: «зачем разделил на каждую строку… Valid days, депозит, маркап — на одной»): the three numbers of a new
              estimate in one row, each in its frame with its label inside; the markup's «?» by the block's title; what is wrong — under the row */}
          {/* #4987 (founder «?» везде; #4989 п.4): the block's «?» says the estimate's days with an example and the deposit, then the markup */}
          <FieldGroup
            block
            testID="co-group-estimate"
            head={
              seesCosts ? (
                <MarkupTitle title={t("co.blk.newEstimates")} helpTitle={t("co.blk.newEstimates")} lead={helpText(estHelp)} to="/catalog" toLabel={t("cmk.help.toCatalog")} testID="co-markup-help" />
              ) : (
                <HelpTitle title={t("co.blk.newEstimates")} help={estHelp} testID="co-estimate-help" />
              )
            }
          >
            <RowView style={{ gap: space[2], alignItems: "flex-start" }}>
              <View testID="co-valid-days" style={{ flex: 1, minWidth: 0 }}>
                <WholeField
                  label={t("co.validDays")}
                  // #4987 (#4989 п.4): «Действует · 15 дн.» — the whole words («Смета действует, дней») do not fit a third of the row at 390
                  suffix={t("co.validDaysUnit")}
                  a11yLabel={t("co.validDaysA11y")}
                  value={draft.estimate.validDays}
                  {...VALID_DAYS}
                  onChange={(validDays) => set({ estimate: { ...draft.estimate, validDays } })}
                  onBad={nums.on("days")}
                  place={form.field("days")}
                />
              </View>
              {/* empty = no deposit (was «Процент | Нет» and a field under it) */}
              <View style={{ flex: 1, minWidth: 0 }}>
                <MarkupInput bps={draft.estimate.depositBps} maxBps={10000} onBad={nums.on("deposit")} place={form.field("deposit")} wordsBelow onChange={(b) => set({ estimate: { ...draft.estimate, depositBps: b } })} label={t("company.depositPct")} emptyWord={t("ue.none").toLowerCase()} testID="co-deposit" />
              </View>
              {seesCosts ? (
                <View style={{ flex: 1, minWidth: 0 }}>
                  {/* the founder (#4343): a company without its own number is asked for one — the fallback is said under the row (DS §13.2) */}
                  <MarkupInput bps={mk} onChange={setMk} onBad={nums.on("markup")} place={form.field("markup")} wordsBelow label={t("cmk.label")} testID="co-markup" invalid={markupUnset || !!form.errors.markup} />
                </View>
              ) : null}
            </RowView>
            {/* #5065: the three fields are narrow — what is wrong is said under the row */}
            {wrongInRow().filter((x) => x.id in nums.wrong || form.errors[x.id]).map((x) => <FieldError key={x.id} testID={`co-${x.id}-bad`} text={x.text} />)}
            {markupUnset && !nums.wrong.markup ? <FieldError testID="co-markup-error" text={t("cmk.unset", { pct: markupPct(companyMarkupBps(c)) })} /> : null}
            {/* the founder 13.12: materials with markup 0 get the company's number only by this button — asked, with «Вернуть» */}
            {seesCosts && !ro && c.materialMarkupBps !== undefined && mk === c.materialMarkupBps && !nums.wrong.markup && candidates > 0 ? (
              <View testID="co-markup-apply">
                <Button
                  label={t("cmk.apply", { pct: markupPct(c.materialMarkupBps), n: String(candidates) })}
                  variant="secondary"
                  full
                  onPress={applyMarkup}
                />
              </View>
            ) : null}
            {/* #5154 (founder 24.12): the company charges sales tax or not, and at what rate — one setting; off, no tax row anywhere */}
            <ToggleRow
              testID="co-sales-tax"
              label={t("co.salesTax")}
              caption={t("co.salesTaxHint")}
              value={!!salesTax?.enabled}
              onChange={(on) => set({ estimate: salesTaxSwitched(draft.estimate, c.estimate.salesTax, on) })}
            >
              <View style={{ gap: space[2] }}>
                <RatePctField
                  testID="co-sales-tax-rate"
                  label={t("co.salesTaxRate")}
                  unit
                  required
                  ppm={salesTax?.ratePpm ?? 0}
                  onChange={(ratePpm) => set({ estimate: salesTaxInDraft(draft.estimate, { enabled: true, ratePpm }) })}
                  onBad={nums.on("salesTax")}
                  place={form.field("salesTax")}
                  invalid={!!form.errors.salesTax}
                />
                {salesTaxWrong().filter((x) => nums.wrong.salesTax || form.errors[x.id]).map((x) => <FieldError key={x.id} testID="co-sales-tax-bad" text={x.text} />)}
              </View>
            </ToggleRow>
          </FieldGroup>
          <FieldGroup block title={t("co.tl.title")} testID="co-group-terms">
            <CompanyTerms noTitle noHint oneLang est={draft.estimate} onChange={(estimate) => set({ estimate })} />
          </FieldGroup>
          <FieldGroup block head={<HelpTitle title={t("co.payment")} help={payHelp} testID="co-payment-help" />} testID="co-group-payment">
            {/* #3866 (spec 82 §6, §14.3): «Срок оплаты счетов» — a change order's new invoice is due by it */}
            {/* #4740: one way for every field — «Срок оплаты счетов · Net 15 ⌄» in its frame (was a paragraph, a hint and a segment) */}
            <SelectField<string>
              testID="co-invoice-due"
              label={t("co.invoiceDue")}
              value={String(draft.payment.invoiceDueDays ?? 0)}
              onChange={(k) => set({ payment: { ...draft.payment, invoiceDueDays: Number(k) } })}
              items={[
                { key: "0", label: t("co.invoiceDue0") },
                { key: "15", label: t("co.invoiceDue15") },
                { key: "30", label: t("co.invoiceDue30") },
              ]}
            />
            {/* #4858 PR3б-1: the ways to be paid as a list (was two fields, Zelle and «Чек на…»); the old fields stay its mirror */}
            <PayWaysEditor readOnly={ro} help={waysHelp} ways={payWaysNow(draft.payment)} onChange={(ways) => set({ payment: withPayWays(draft.payment, ways) })} />
          </FieldGroup>
        </>
      ) : null}

      </ReadOnly>
      {ro || (listSection && !isWizard) ? null : (
        // the wizard: «‹ Назад» (secondary) on the left of the main one, from the 2nd step (DS §7.3: in a row the way back on the
        // left, the step forward on the right; one secondary next to the main one in a screen's bar)
        <RowView>
          {prev ? (
            <View testID="co-wizard-back">
              <Button label={t("co.back")} icon="chevronLeft" variant="secondary" size="bar" onPress={toPrev} />
            </View>
          ) : null}
          <View style={{ flex: 1 }} testID={listSection ? "co-next" : "co-save"}>
            {listSection ? (
              <Button label={steps[idx + 1] ? t("co.next") : t("co.finish")} icon="chevronRight" variant={editing ? "secondary" : "primary"} full onPress={goNext} />
            ) : (
              <Button label={isWizard ? (steps[idx + 1] ? t("co.saveNext") : t("co.finish")) : t("ue.save")} icon="check" full disabled={!draft.name.trim()} onPress={() => form.submit(wrongNumbers(), save)} />
            )}
          </View>
        </RowView>
      )}
      {isWizard && !ro ? <Button label={t("co.skip")} variant="ghost" full onPress={skip} /> : null}
      {dialog}
      {guard.sheet}
      <UnsavedAskSheet
        visible={askPrev}
        text={t("unsaved.screenText")}
        onSave={() => { setAskPrev(false); form.submit(wrongNumbers(), goPrev); }}
        onDiscard={() => { setAskPrev(false); dropToPrev(); }}
        onKeep={() => setAskPrev(false)}
      />
    </Screen>
  );
}

function AddressFields({ value, onChange }: { value: Address; onChange: (a: Address) => void }) {
  const { t } = useI18n();
  const set = (p: Partial<Address>) => onChange({ ...value, ...p });
  return (
    <View style={{ gap: space[2] }}>
      <TextField type="street" value={value.line1} onChangeText={(v) => set({ line1: v })} label={t("co.street")} placeholder={t("co.street")} icon="pin" />
      <TextField type="city" value={value.city} onChangeText={(v) => set({ city: v })} label={t("co.city")} placeholder={t("co.city")} />
      <RowView>
        <View style={{ flex: 1 }}>
          <TextField type="state" value={value.state} onChangeText={(v) => set({ state: v.toUpperCase().slice(0, 2) })} label={t("co.state")} placeholder="CA" />
        </View>
        <View style={{ flex: 2 }}>
          <TextField type="zip" value={value.zip} onChangeText={(v) => set({ zip: v.replace(/[^\d-]/g, "").slice(0, 10) })} label="ZIP" placeholder="ZIP" />
        </View>
      </RowView>
    </View>
  );
}

function ContactsEditor({ onEditing }: { onEditing: (open: boolean) => void }) {
  const ro = useReadOnly();
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const list = store.db.company?.contacts ?? [];
  const [edit, setEdit] = useState<CompanyContact | null>(null);
  const saving = !!edit && !ro; // its «Сохранить» is on the screen
  useEffect(() => {
    onEditing(saving);
    return () => onEditing(false);
  }, [saving, onEditing]);
  const blank = (): CompanyContact => ({ id: uid(), name: "", isPrimary: list.length === 0, onDocuments: true });
  return (
    <>
      {list.map((p) =>
        edit?.id === p.id ? null : (
          <Card key={p.id} onPress={() => setEdit({ ...p })} accessibilityLabel={p.name}>
            {/* #5230: the marks stand under the words — beside them they took the width and tore a phone and an email in two */}
            <View style={{ gap: space[1] }}>
              <T v="body" w="semibold">
                {p.name}
                {p.title ? ` · ${p.title}` : ""}
              </T>
              <T v="caption" tone="mut">
                {[p.phone, p.email].filter(Boolean).join(" · ")}
              </T>
              {p.isPrimary || p.onDocuments ? (
                // the chips' own side padding is taken off: one left edge with the words
                <RowView style={{ flexWrap: "wrap", marginLeft: -component.chip.px }}>
                  {p.isPrimary ? <StatusChip status="ok" label={t("co.primary")} /> : null}
                  {p.onDocuments ? <StatusChip status="neutral" label={t("co.onDocs")} /> : null}
                </RowView>
              ) : null}
            </View>
          </Card>
        ),
      )}
      {edit ? (
        <FieldGroup title={list.find((x) => x.id === edit.id)?.name ?? t("co.addPerson")} testID="co-contact-edit">
          <TextField type="name" value={edit.name} onChangeText={(v) => setEdit({ ...edit, name: v })} label={t("co.personName")} placeholder={t("co.personName")} icon="user" required />
          <TextField type="jobTitle" value={edit.title ?? ""} onChangeText={(v) => setEdit({ ...edit, title: v })} label={t("co.personTitle")} placeholder={t("co.personTitle")} />
          <TextField type="phone" value={edit.phone ?? ""} onChangeText={(v) => setEdit({ ...edit, phone: v })} label={t("co.phone")} placeholder={t("co.phone")} icon="phone" />
          <TextField type="email" value={edit.email ?? ""} onChangeText={(v) => setEdit({ ...edit, email: v })} label={t("co.email")} placeholder={t("co.email")} icon="mail" />
          <RowView style={{ minHeight: size.hitMin }}>
            <T v="body" style={{ flex: 1 }}>
              {t("co.primary")}
            </T>
            <Toggle label={t("co.primary")} on={edit.isPrimary} onChange={(on) => setEdit({ ...edit, isPrimary: on })} />
          </RowView>
          <RowView style={{ minHeight: size.hitMin }}>
            <T v="body" style={{ flex: 1 }}>
              {t("co.onDocsLong")}
            </T>
            <Toggle label={t("co.onDocsLong")} on={edit.onDocuments} onChange={(on) => setEdit({ ...edit, onDocuments: on })} />
          </RowView>
          <RowView style={{ justifyContent: "space-between" }}>
            {!ro && list.some((x) => x.id === edit.id) ? (
              <IconButton
                icon="trash"
                label={t("ue.removeLine")}
                onPress={() => {
                  toast.show(t("co.removed", { name: edit.name }), store.removeContact(edit.id));
                  setEdit(null);
                }}
              />
            ) : (
              <Button label={t("common.close")} variant="ghost" size="bar" onPress={() => setEdit(null)} />
            )}
            {ro ? null : <Button
              testID="co-contact-save"
              label={t("ue.save")}
              icon="check"
              disabled={!edit.name.trim()}
              onPress={() => {
                store.saveContact({ ...edit, name: edit.name.trim() });
                setEdit(null);
              }}
            />}
          </RowView>
        </FieldGroup>
      ) : ro ? null : (
        <Button testID="co-contact-add" label={t("co.addPerson")} icon="plus" variant="secondary" full onPress={() => setEdit(blank())} />
      )}
    </>
  );
}

/** MM/DD/YYYY ↔ YYYY-MM-DD */
const toUs = (iso?: string) => (iso ? `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}` : "");
const fromUs = (s: string): string | undefined => {
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[1]!.padStart(2, "0")}-${m[2]!.padStart(2, "0")}` : undefined;
};

function LicensesEditor({ onEditing }: { onEditing: (open: boolean) => void }) {
  const ro = useReadOnly();
  const store = useStore();
  const { t, day } = useI18n();
  const toast = useToast();
  const list = store.db.company?.licenses ?? [];
  const [edit, setEdit] = useState<(CompanyLicense & { exp: string; cls: string }) | null>(null);
  const saving = !!edit && !ro; // its «Сохранить» is on the screen
  useEffect(() => {
    onEditing(saving);
    return () => onEditing(false);
  }, [saving, onEditing]);
  const open = (l: CompanyLicense) => setEdit({ ...l, exp: toUs(l.expiresOn), cls: l.classes.join(", ") });
  const expired = (l: CompanyLicense) => !!l.expiresOn && new Date(l.expiresOn).getTime() < Date.now() - 86_400_000;
  return (
    <>
      {list.map((l) =>
        edit?.id === l.id ? null : (
          <Card key={l.id} onPress={() => open(l)} accessibilityLabel={l.number} status={expired(l) ? "bad" : undefined}>
            <RowView style={{ alignItems: "flex-start" }}>
              <View style={{ flex: 1, gap: space[1] }}>
                <T v="body" w="semibold">
                  {t(`co.lic.${l.kind}` as DictKey)} #{l.number}
                </T>
                <T v="caption" tone="mut">
                  {[l.classes.length ? `${t("co.classes")}: ${l.classes.join(", ")}` : "", l.expiresOn ? `${t("co.expires")} ${day(l.expiresOn + "T12:00:00")}` : ""]
                    .filter(Boolean)
                    .join(" · ")}
                </T>
              </View>
              {expired(l) ? <StatusChip status="bad" label={t("co.expired")} /> : l.onDocuments ? <StatusChip status="neutral" label={t("co.onDocs")} /> : null}
            </RowView>
          </Card>
        ),
      )}
      {edit ? (
        <FieldGroup title={list.some((x) => x.id === edit.id) ? `${t(`co.lic.${edit.kind}` as DictKey)} #${list.find((x) => x.id === edit.id)!.number}` : t("co.addLicense")} testID="co-license-edit">
          <ChoiceChips value={edit.kind} onChange={(k) => setEdit({ ...edit, kind: k })} items={LIC.map((k) => ({ key: k, label: t(`co.lic.${k}` as DictKey) }))} />
          <TextField type="identifier" value={edit.number} onChangeText={(v) => setEdit({ ...edit, number: v })} label={t("co.licNumber")} placeholder={t("co.licNumber")} required />
          <TextField type="identifier" value={edit.cls} onChangeText={(v) => setEdit({ ...edit, cls: v })} label={t("co.classesHint")} placeholder={t("co.classesHint")} />
          <TextField type="date" value={edit.exp} onChangeText={(v) => setEdit({ ...edit, exp: v })} label={t("co.expiresHint")} placeholder={t("co.expiresHint")} />
          {edit.exp && !fromUs(edit.exp) ? (
            <StatusNote tone="warn">{t("co.dateFormat")}</StatusNote>
          ) : null}
          <RowView style={{ minHeight: size.hitMin }}>
            <T v="body" style={{ flex: 1 }}>
              {t("co.onDocsLong")}
            </T>
            <Toggle label={t("co.onDocsLong")} on={edit.onDocuments} onChange={(on) => setEdit({ ...edit, onDocuments: on })} />
          </RowView>
          <RowView style={{ justifyContent: "space-between" }}>
            {!ro && list.some((x) => x.id === edit.id) ? (
              <IconButton
                icon="trash"
                label={t("ue.removeLine")}
                onPress={() => {
                  toast.show(t("co.removed", { name: edit.number }), store.removeLicense(edit.id));
                  setEdit(null);
                }}
              />
            ) : (
              <Button label={t("common.close")} variant="ghost" size="bar" onPress={() => setEdit(null)} />
            )}
            {ro ? null : <Button
              testID="co-license-save"
              label={t("ue.save")}
              icon="check"
              disabled={!edit.number.trim() || (!!edit.exp && !fromUs(edit.exp))}
              onPress={() => {
                const { exp, cls, ...l } = edit;
                store.saveLicense({
                  ...l,
                  number: l.number.trim(),
                  classes: cls.split(/[,\s]+/).map((x) => x.trim().toUpperCase()).filter(Boolean),
                  expiresOn: exp ? fromUs(exp) : undefined,
                });
                setEdit(null);
              }}
            />}
          </RowView>
        </FieldGroup>
      ) : ro ? null : (
        <Button
          testID="co-license-add"
          label={t("co.addLicense")}
          icon="plus"
          variant="secondary"
          full
          onPress={() => setEdit({ id: uid(), kind: "other", number: "", classes: [], onDocuments: true, exp: "", cls: "" })}
        />
      )}
    </>
  );
}

function BrandEditor({ draft, set }: { draft: Company; set: (p: Partial<Company>) => void }) {
  const nestInner = useNestedRadius(radius.inner); // DS §6.1а (#4045): in a card or a sheet — by the outer
  const ro = useReadOnly();
  const { t } = useI18n();
  const toast = useToast();
  const pick = async () => {
    // no square crop on picking (#2003: a wide logo was cut or squeezed); the crop itself is #2005
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 }).catch(() => null);
    const asset = res && !res.canceled ? res.assets[0] : undefined;
    const uri = asset?.uri;
    if (!uri) return;
    try {
      // the logo keeps its proportions: the longer side at most logoPx (#2003), kept as a data URI in the company profile
      // (shows on the client page and in PDFs)
      const fit = logoFit(asset.width, asset.height, component.logoPx);
      const out = await ImageManipulator.manipulateAsync(uri, [{ resize: fit }], {
        compress: 0.8,
        format: ImageManipulator.SaveFormat.PNG,
        base64: true,
      });
      if (out.base64) set({ brand: { ...draft.brand, logo: `data:image/png;base64,${out.base64}` } });
    } catch {
      // the raw text of the error is not for a person (#1642): say what failed and what to do
      toast.show(t("err.logo"), undefined, { tone: "bad" });
    }
  };
  const hex = draft.brand.color ?? "";
  const validHex = /^#[0-9a-fA-F]{6}$/.test(hex);
  return (
    <>
      <FieldGroup title={t("co.logo")} testID="co-group-logo">
        {draft.brand.logo ? (
          <Image testID="co-logo-image" source={{ uri: draft.brand.logo }} resizeMode="contain" style={{ width: component.logo, height: component.logo, borderRadius: nestInner }} accessibilityLabel={t("co.logo")} />
        ) : (
          <T v="caption" tone="mut">
            {t("co.noLogo")}
          </T>
        )}
        {ro ? null : draft.brand.logo ? (
          <ButtonPair
            equal
            main={{ label: t("co.changeLogo"), icon: "camera", variant: "secondary", onPress: pick }}
            second={{ label: t("co.removeLogo"), variant: "ghost", onPress: () => set({ brand: { ...draft.brand, logo: undefined } }) }}
          />
        ) : (
          <RowView>
            <Button label={t("co.pickLogo")} icon="camera" variant="secondary" onPress={pick} />
          </RowView>
        )}
      </FieldGroup>
      <FieldGroup title={t("co.color")} testID="co-group-color">
        <RowView>
          <View style={{ flex: 1 }}>
            <TextField type="color" value={hex} onChangeText={(v) => set({ brand: { ...draft.brand, color: v.trim() || undefined } })} label={t("co.colorHex")} placeholder="#1E6FD9" />
          </View>
          {validHex ? (
            <View style={{ width: component.dockBtn, height: component.dockBtn, borderRadius: radius.button, backgroundColor: hex }} accessibilityLabel={hex} />
          ) : null}
        </RowView>
        <T v="caption" tone="mut">
          {t("co.colorNote")}
        </T>
      </FieldGroup>
    </>
  );
}
