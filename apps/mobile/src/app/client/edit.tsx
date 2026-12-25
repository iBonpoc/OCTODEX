import { useRef, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { offerNewClient, splitTyped } from "@/features/estimate/newClientHandoff";
import { useNewClientMatch } from "@/features/client/useNewClientMatch";
import { useHelp } from "@/features/help/useHelp";
import type { TypedClient } from "@/features/newClientMatch";
import { useStore } from "@/data/store";
import { companyState } from "@/features/companySetup";
import type { BillingAddress, PhoneLabel } from "@/data/types";
import type { DocLang } from "@/i18n/translate";
import { DocLanguageField } from "@/features/client/DocLanguageField";
import { useI18n } from "@/i18n";
import { Labeled } from "@/features/fields";
import { SourceSheet } from "@/features/lead/SourcePicker";
import { sourceOf } from "@/features/leads";
import {
  billingOk,
  displayName,
  emptyBilling,
  mainEmailsOf,
  mainPhonesOf,
  nameOk,
  namePartsOf,
  phoneOk,
  withMainContactsAll,
  type NameParts,
  type PhoneLine,
} from "@/features/clientForm";
import { reachState } from "@/features/reach";
import { TextField } from "@/ui/controls";
import { MultiValueField } from "@/ui/multiValueField";
import { requiredIds } from "@/features/requiredFields";
import { SelectField } from "@/ui/selectField";
import { ToggleRow } from "@/ui/toggleRow";
import { useToast } from "@/ui/overlays";
import { Empty, FieldGroup, Screen } from "@/ui/surfaces";
import { FieldRow } from "@/ui/pairs";
import { Anchored, useRequiredForm, oneOfHint } from "@/ui/requiredForm";
import { EditorScreen } from "@/ui/templates";

/**
 * Новый / правка клиента — шаблон «Редактор» (DS §12.11, design/gorix-ds/GORIX-DS.md §12.11 «Новый клиент», LAYOUT-RULES §3): fields in groups with
 * their titles, labels over the fields, the name as a pair «Имя · Фамилия» in a row, the street and the city in a row; ONE step
 * «Создать клиента» / «Сохранить» pinned at the bottom (EditorScreen), always active (DS §11 п.3, #3348): the hint over it says the
 * first thing missing; a press with a missing field puts the error under every one and scrolls to the first (`useRequiredForm`);
 * «назад» with unsaved changes asks «Выйти без сохранения?» (rule 5). The rules of the form (features/clientForm) are only called.
 *
 * The client form (docs/specs/13-app-structure.md §3.3 «Изменить», wave 4; spec 56 §3а.5): first name, last name, company; the
 * main person's phones and emails as iPhone «Контакты» (`MultiValueField`); the main property address; «Источник · Google ⌄»;
 * «Язык документов» (#2897, a new client only); «Без налога» and «Счета на другой адрес» — switches with their fields right under them (DS §11 п.19).
 * Without `id` — a new client entered by hand (repeat customer, neighbor, phone call); it is active at once.
 */
export default function EditClient() {
  // `for` (#2887): opened from an estimate's client sheet — once made, the client goes back to that estimate
  // `name`: what was typed in that sheet's search — a name goes to the name, digits to the phone (#2887, crm-reviewer №2)
  const { id, for: forKey, name: typedName } = useLocalSearchParams<{ id?: string; for?: string; name?: string }>();
  const typed = splitTyped(typedName);
  const store = useStore();
  const { t } = useI18n();
  const help = useHelp("clientEdit");
  const toast = useToast();
  const creating = !id;
  const c = id ? store.db.customers.find((x) => x.id === id) : undefined;
  const p = id ? store.db.properties.find((x) => x.customerId === id) : undefined;
  // #795 PR-2: the client as the editor opened it — a field another phone changed meanwhile is refused, not written over
  const [opened] = useState(c);
  const [name, setName] = useState<NameParts>(c ? namePartsOf(c) : { first: typed.first, last: typed.last, company: "" });
  // each line has its own key: a line keeps its field when one above it goes
  const seq = useRef(0);
  const line = (x: PhoneLine, k: string): PhoneLine & { k: string } => ({ ...x, k });
  const [phones, setPhones] = useState<(PhoneLine & { k: string })[]>(() => (c && mainPhonesOf(c).length ? mainPhonesOf(c) : [{ number: typed.phone, label: "mobile" as const }]).map((x, i) => line(x, `p${i}`)));
  const [emails, setEmails] = useState<{ k: string; address: string }[]>(() => (c && mainEmailsOf(c).length ? mainEmailsOf(c) : [typed.email]).map((address, i) => ({ k: `e${i}`, address })));
  const nextKey = (pre: string) => `${pre}n${++seq.current}`;
  const [sourceOpen, setSourceOpen] = useState(false);
  const [address, setAddress] = useState(p?.address ?? (c ? "" : typed.street));
  const [city, setCity] = useState(p?.city ?? "");
  // #4368 (founder 13.12): a new client has no source until it is known — none is guessed; the card asks «Источник не указан → Указать»
  const [sourceId, setSourceId] = useState(c?.sourceId ?? "");
  // #2897 (rule 7): the language of the new client's documents. Not picked — the company's, and nothing is written on the person
  // (a later change of the company's default still reaches them); a saved client's language is set in «Контакты» (rule 34)
  const [lang, setLang] = useState<DocLang>();
  const [billingOwn, setBillingOwn] = useState(!!c?.billing);
  const [billing, setBilling] = useState<BillingAddress>(c?.billing ?? emptyBilling(companyState(store.db.company)));
  const [taxExempt, setTaxExempt] = useState(!!c?.taxExempt);
  const [taxNote, setTaxNote] = useState(c?.taxExemptNote ?? "");
  const back = () => (router.canGoBack() ? router.back() : router.replace(id ? `/client/${id}` : "/clients"));
  // what the form held when it opened: «назад» asks only when something changed
  const snap = JSON.stringify([name, phones.map((x) => [x.number, x.label]), emails.map((e) => e.address), address, city, sourceId, billingOwn, billing, taxExempt, taxNote, lang]);
  const [first] = useState(snap);
  const dirty = snap !== first;
  const form = useRequiredForm(requiredIds("client/edit.tsx"), {
    clientName: oneOfHint(t("form.oneOf.name"), name.first, name.last, name.company),
    ...(creating ? { reach: oneOfHint(t("form.oneOf.reach"), ...phones.map((x) => x.number), ...emails.map((e) => e.address)) } : null),
  });
  // #5119: a client who may be there already is asked about before a new one is made; the form is left only after the answer
  const match = useNewClientMatch();
  const leave = useRef<(() => void) | null>(null);
  const busy = useRef(false);
  // the form is the office's: the tech has no «Изменить» and the server refuses his customers update (customers_update).
  // #4503 (founder 16.12, #4440): a NEW client the tech may add — add_customer takes the name, one phone, one email, the
  // source, the address and the documents' language (#5046), nothing more (#4515: name parts, company and people), so his form is that much
  const tech = store.role === "tech";
  if ((tech && !creating) || (!creating && !c)) {
    return (
      <Screen title={t("clients.title")} back={back}>
        <Empty icon="user" title={t("clients.empty")} />
      </Screen>
    );
  }
  const setPart = (k: keyof NameParts) => (v: string) => setName((x) => ({ ...x, [k]: v }));
  const setB = (k: keyof BillingAddress) => (v: string) => setBilling((x) => ({ ...x, [k]: v }));
  const shown = displayName(name);
  const filled = phones.map((x) => x.number.trim()).filter(Boolean);
  const email = emails.map((e) => e.address.trim()).find(Boolean) ?? "";
  // #5331: a new client — a name and ONE way to reach (a phone or an email), no address needed; what is typed must be right. An existing
  // one may have neither (a business client), and what was saved before is not refused: only a new or changed email is checked
  const had = c ? mainEmailsOf(c) : [];
  const state = reachState(filled, emails.map((e) => e.address).filter((x) => !had.includes(x.trim())));
  const phoneBad = creating ? state.phoneBad : !filled.every(phoneOk);
  // each problem stands under its field (DS §11 п.3, #3348)
  const missing = [
    ...(nameOk(name) ? [] : [{ id: "clientName", text: t("client.f.nameNeeded") }]),
    ...(phoneBad
      ? [{ id: "reach", text: t("proto.client.form.phoneBad") }]
      : creating && !filled.length && !email
        ? [{ id: "reach", text: t("proto.client.form.reach") }]
        : []),
    ...(state.emailBad ? [{ id: "email", text: t("sup.emailBad") }] : []),
    ...(!creating && billingOwn && !billingOk(billing) ? [{ id: "billing", text: t("proto.client.form.billing") }] : []),
  ];
  const reach = form.field("reach");
  const mail = form.field("email");

  /** a new client: the question first; closed — nothing is written and the form stays */
  const create = async () => {
    // one press — one client: open again only when the form stays
    if (busy.current) return;
    busy.current = true;
    const who: TypedClient = { names: [shown, name.company], phones: filled, emails: emails.map((e) => e.address), address: address.trim(), city: city.trim() };
    const goes = !!forKey && router.canGoBack();
    const r = await match.ask(who, goes);
    if (r.go === "no") {
      busy.current = false;
      return;
    }
    if (r.go === "new") return made();
    const said = r.said ?? t("leadMatch.client", { name: r.name });
    leave.current?.();
    // the estimate or the measurement holds him at once: no «Вернуть» there, as for a client just made (#2887)
    if (goes && offerNewClient(forKey, { customerId: r.customerId, propertyId: r.propertyId })) {
      toast.show(said);
      return router.back();
    }
    toast.show(said, r.undo);
    router.replace(`/client/${r.customerId}`);
  };
  const save = () => (creating ? void create() : keep());
  const parts = { firstName: name.first, lastName: name.last, companyName: name.company };
  const made = () => {
    leave.current?.();
    const r = store.addCustomer({ name: shown, phone: filled[0] ?? "", email: email || undefined, sourceId, address: address.trim(), city: city.trim(), ...(tech && lang ? { language: lang } : {}) });
    // #4503: the tech's client is add_customer alone — his customers update (name parts) and people would be refused (#4515)
    const undos = tech ? [r.undo] : [r.undo, store.updateCustomer(r.id, parts, null)];
    // more than one phone or email, or a label other than «Мобильный»: the main person gets them all (the first is the primary)
    const lines = phones.filter((x) => x.number.trim());
    if (!tech && (lang || lines.length > 1 || lines.some((x) => x.label !== "mobile") || emails.filter((e) => e.address.trim()).length > 1)) {
      const made = { id: r.id, name: shown, phone: filled[0] ?? "", email: email || undefined, sourceId, balanceCents: 0 };
      const [main, ...others] = withMainContactsAll(made, lines, emails.map((e) => e.address));
      undos.push(store.saveCustomerPeople(r.id, [{ ...main!, language: lang }, ...others], null));
    }
    // all or nothing (DS §15.2): the client and its name parts go back together, or neither
    // #2887: made from an estimate — back to it (it takes the client and its property; #5331: none without an address). No «Вернуть» there (crm-reviewer №1):
    // the estimate holds the client at once, and an undo would leave it on a client that is gone; a creation is not
    // irreversible (rule 5) — the client is deleted from its card. With no estimate under the form — the client's card.
    const toEstimate = !!forKey && router.canGoBack() && offerNewClient(forKey, { customerId: r.id, propertyId: r.propertyId });
    const said = store.online ? t("clients.created", { name: shown }) : t("offline.queued");
    if (toEstimate) {
      toast.show(said);
      router.back();
    } else {
      toast.show(said, store.undoTogether(undos));
      router.replace(`/client/${r.id}`);
    }
  };
  /** the edit of an existing client */
  const keep = () => {
    leave.current?.();
    // «Без налога» (П-2a): only when it changed — a signed document never changes, new ones get the exempt profile
    const taxPatch =
      taxExempt !== !!c!.taxExempt || (taxExempt && taxNote.trim() !== (c!.taxExemptNote ?? "")) ? { taxExempt, taxExemptNote: taxExempt ? taxNote : "" } : {};
    const undos = [
      store.updateCustomer(c!.id, { name: shown, ...parts, ...(sourceId !== c!.sourceId ? { sourceId } : {}), billing: billingOwn ? billing : null, ...taxPatch }, opened),
    ];
    // #795 PR-2: «changed» against the opening (code-reviewer №1): another phone's people coming in meanwhile are no edit of mine
    const from = opened ?? c!;
    const samePhones = JSON.stringify(phones.filter((x) => x.number.trim()).map((x) => ({ number: x.number.trim(), label: x.label }))) === JSON.stringify(mainPhonesOf(from));
    const sameEmails = JSON.stringify(emails.map((e) => e.address.trim()).filter(Boolean)) === JSON.stringify(mainEmailsOf(from));
    if (!samePhones || !sameEmails) undos.push(store.saveCustomerPeople(c!.id, withMainContactsAll(c!, phones, emails.map((e) => e.address)), opened?.people ?? null));
    if (p && (address !== p.address || city !== p.city)) undos.push(store.updateProperty(p.id, { address: address.trim(), city: city.trim() }));
    toast.show(store.online ? t("co.saved") : t("offline.queued"), store.undoTogether(undos));
    back();
  };

  return (
    <EditorScreen help={help}
      testID="client-form"
      title={creating ? t("clients.new") : t("client.editTitle")}
      back={back}
      dirty={dirty}
      leave={leave}
      // the step stays pressable (DS §11 п.3): the first thing missing is said over it once something is typed; a press shows them all
      save={{ testID: "client-save", label: creating ? t("clients.create") : t("ue.save"), reason: dirty ? missing[0]?.text : undefined, onPress: () => form.submit(missing, save) }}
    >
      <FieldGroup block title={t("proto.client.form.who")} testID="client-block-who">
        {/* #3772: «Имя», «Фамилия», «Компания» — each its own row, as iPhone «Контакты» (a half row cut «Фамилия · необяз…» at 390);
            a name OR a company is required (one of two) — neither says «необязательно», the last name does */}
        <Labeled label={t("client.f.first")}>
          <TextField type="name" value={name.first} onChangeText={setPart("first")} placeholder={t("client.f.first")} icon="user" field={form.field("clientName")} />
        </Labeled>
        <Labeled label={t("client.f.last")}>
          <TextField type="name" value={name.last} onChangeText={(v) => { setPart("last")(v); form.field("clientName").clear(); }} placeholder={t("client.f.last")} />
        </Labeled>
        {!tech ? (
          <Labeled label={t("client.f.company")}>
            <TextField type="text" value={name.company} onChangeText={(v) => { setPart("company")(v); form.field("clientName").clear(); }} placeholder={t("client.f.companyHint")} label={t("client.f.company")} />
          </Labeled>
        ) : null}
      </FieldGroup>

      <FieldGroup block title={t("proto.client.form.reachTitle")} testID="client-block-reach">
        {/* as iPhone «Контакты» (spec 56 §3а.5, DS §9 А14а): ⊖ removes (the form is saved or left as a whole — no toast here),
            the label is a menu, «Сделать основным» moves a number up; the first one is the primary */}
        {/* #3760: the wrong frame is on the first phone's own field (as «Имя», «Улица»), not around the row; the words under the group */}
        {tech ? (
          // #4503: the tech — one phone and one email (add_customer takes one of each; #4515)
          <>
            <Anchored field={reach} frame={false}>
              <View testID="client-phone-one">
                <TextField type="phone" value={phones[0]?.number ?? ""} onChangeText={(v) => { reach.clear(); setPhones((xs) => [{ ...(xs[0] ?? line({ number: "", label: "mobile" }, "p0")), number: v }]); }} placeholder="(555) 555-0100" icon="phone" label={t("co.phone")} />
              </View>
            </Anchored>
            <Anchored field={mail} frame={false}>
              <View testID="client-email-one">
                <TextField type="email" value={emails[0]?.address ?? ""} onChangeText={(v) => { reach.clear(); mail.clear(); setEmails([{ k: "e0", address: v }]); }} placeholder="client@example.com" icon="mail" label={t("co.email")} invalid={!!mail.error} />
              </View>
            </Anchored>
          </>
        ) : (
        <>
        <Anchored field={reach} frame={false}>
        <MultiValueField<PhoneLabel>
          testID="client-phones"
          invalid={!!reach.error}
          rows={phones.map((x) => ({ id: x.k, label: x.label, value: x.number }))}
          labels={(["mobile", "home", "work", "other"] as const).map((l) => ({ key: l, label: t(`phone.${l}`) }))}
          valueType="phone"
          noteFor={(_r, k) => (k === 0 && phones.length > 1 ? t("person.primary") : undefined)}
          placeholder="(555) 555-0100"
          fieldLabel={t("co.phone")}
          addLabel={t("cw4.addPhone")}
          removeLabel={t("cw4.removePhone")}
          menuTitle={t("cw4.menu")}
          onChange={(id, patch) => { reach.clear(); setPhones((xs) => xs.map((x) => (x.k === id ? { ...x, ...(patch.label ? { label: patch.label } : null), ...(patch.value !== undefined ? { number: patch.value } : null) } : x))); }}
          onRemove={(id) => setPhones((xs) => xs.filter((x) => x.k !== id))}
          onAdd={() => setPhones((xs) => [...xs, line({ number: "", label: "mobile" }, nextKey("p"))])}
          actionsFor={(r, i) => (i > 0 ? [{ key: "primary", label: t("person.makePrimary"), onPress: () => setPhones((xs) => [...xs.filter((x) => x.k === r.id), ...xs.filter((x) => x.k !== r.id)]) }] : [])}
        />
        </Anchored>
        {/* #3772: «телефон или email» — the wrong frame is on both: the first phone and the first email */}
        <Anchored field={mail} frame={false}>
        <MultiValueField<string>
          testID="client-emails"
          invalid={!!reach.error || !!mail.error}
          rows={emails.map((x) => ({ id: x.k, label: "", value: x.address }))}
          labels={[]}
          valueType="email"
          noteFor={(_r, k) => (k === 0 && emails.length > 1 ? t("person.primary") : undefined)}
          placeholder="client@example.com"
          fieldLabel={t("co.email")}
          addLabel={t("cw4.addEmail")}
          removeLabel={t("cw4.removeEmail")}
          menuTitle={t("co.email")}
          onChange={(id, patch) => { reach.clear(); mail.clear(); setEmails((xs) => xs.map((x) => (x.k === id && patch.value !== undefined ? { ...x, address: patch.value } : x))); }}
          onRemove={(id) => setEmails((xs) => xs.filter((x) => x.k !== id))}
          onAdd={() => setEmails((xs) => [...xs, { k: nextKey("e"), address: "" }])}
          actionsFor={(r, i) => (i > 0 ? [{ key: "primary", label: t("person.makePrimary"), onPress: () => setEmails((xs) => [...xs.filter((x) => x.k === r.id), ...xs.filter((x) => x.k !== r.id)]) }] : [])}
        />
        </Anchored>
        </>
        )}
      </FieldGroup>

      {p || creating ? (
        <FieldGroup block title={t("proto.client.form.addressTitle")} testID="client-block-address">
          <Labeled label={t("co.street")}>
            <TextField type="street" value={address} onChangeText={setAddress} placeholder={t("co.street")} icon="pin" />
          </Labeled>
          {/* #3772: the example is not shown in a field with a floating label (#3478) — the label says the format */}
          <Labeled label={t("w3772.cityStateZip")}>
            <TextField type="city" value={city} onChangeText={setCity} placeholder="Pasadena, CA 91103" />
          </Labeled>
        </FieldGroup>
      ) : null}

      <FieldGroup block title={t("proto.client.form.more")} testID="client-block-more">
        {/* «Источник · Google ⌄» (spec 56 §3а.5): a row of a form; the company's list with its groups and «＋ Новый источник» is the sheet */}
        <SelectField
          testID="client-source"
          label={t("lead.source")}
          value={sourceId}
          items={sourceOf(store.db, sourceId) ? [{ key: sourceId, label: sourceOf(store.db, sourceId)!.name }] : []}
          placeholder={t("src.choose")}
          onChange={setSourceId}
          onOpen={() => setSourceOpen(true)}
          // #4740: the company's list opens — «›», as the lead's source (one look for one field)
          opens="list"
        />
        {/* #2897; #5046: the tech picks it too (add_customer takes it) */}
        {creating ? <DocLanguageField testID="client-lang" value={lang} onChange={setLang} /> : null}
      </FieldGroup>
      {/* outside the block: a sheet is not a row of it */}
      <SourceSheet visible={sourceOpen} value={sourceId} pickOnly={tech} onClose={() => setSourceOpen(false)} onPick={(id) => { setSourceId(id); setSourceOpen(false); }} />

      {!creating ? (
        <FieldGroup block>
          <ToggleRow testID="client-tax-exempt" label={t("client.f.taxExempt")} caption={t("client.f.taxExemptHint")} value={taxExempt} onChange={setTaxExempt}>
            <Labeled label={t("client.f.taxExemptNote")}>
              <TextField type="text" value={taxNote} onChangeText={setTaxNote} placeholder={t("client.f.taxExemptNoteHint")} label={t("client.f.taxExemptNote")} />
            </Labeled>
          </ToggleRow>
        </FieldGroup>
      ) : null}

      {!creating ? (
          <FieldGroup block>
            {/* off = the property's address (spec 56 §3а.5): the address fields stand right under the switch while it is on (DS §11 п.19) */}
            <ToggleRow testID="client-billing-own" label={t("cw4.billingOther")} caption={billingOwn ? t("client.f.billingHint") : t("cw4.billingOff")} value={billingOwn} onChange={setBillingOwn}>
              <FieldGroup under>
                <Labeled label={t("prop.street")}>
                  <TextField type="street" value={billing.line1} onChangeText={setB("line1")} placeholder={t("prop.street")} icon="pin" label={`${t("client.row.billing")}: ${t("prop.street")}`} field={creating ? undefined : form.field("billing")} />
                </Labeled>
                <Labeled label={t("prop.unit")}>
                  <TextField type="unit" value={billing.unit ?? ""} onChangeText={setB("unit")} placeholder={t("prop.unit")} />
                </Labeled>
                <Labeled label={t("co.city")}>
                  <TextField type="city" value={billing.city} onChangeText={(v) => { setB("city")(v); form.field("billing").clear(); }} placeholder={t("co.city")} label={`${t("client.row.billing")}: ${t("co.city")}`} required={!creating} />
                </Labeled>
                <FieldRow>
                  <Labeled label={t("co.state")}>
                    <TextField type="state" value={billing.state ?? ""} onChangeText={setB("state")} placeholder={companyState(store.db.company) || t("co.state")} label={t("co.state")} />
                  </Labeled>
                  <Labeled label={t("lead.missing.zip")}>
                    <TextField type="zip" value={billing.zip ?? ""} onChangeText={setB("zip")} placeholder="91103" label={t("lead.missing.zip")} />
                  </Labeled>
                </FieldRow>
              </FieldGroup>
            </ToggleRow>
          </FieldGroup>
      ) : null}
      {match.sheet}
    </EditorScreen>
  );
}
