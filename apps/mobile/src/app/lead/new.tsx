import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { useStore } from "@/data/store";
import { useHelp } from "@/features/help/useHelp";
import { useI18n } from "@/i18n";
import { Labeled } from "@/features/fields";
import { zipBad } from "@/features/leads";
import { requiredIds } from "@/features/requiredFields";
import { statusOf } from "@/features/clients";
import { companyState } from "@/features/companySetup";
import { emailBad } from "@/features/suppliers";
import { FoundClientRow } from "@/features/lead/matchQuestion";
import { matchReason, whyText } from "@/features/lead/matchReason";
import { byAddressOnly, newLeadFound } from "@/features/lead/newLeadFound";
import { SourceField } from "@/features/lead/SourcePicker";
import { TextField } from "@/ui/controls";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { formatPhoneUS } from "@/ui/inputFormat";
import { useToast } from "@/ui/overlays";
import { FieldGroup, RowView } from "@/ui/surfaces";
import { useRequiredForm } from "@/ui/requiredForm";
import { Collapsible } from "@/ui/collapsible";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { reachState } from "@/features/reach";
import { EditorScreen } from "@/ui/templates";
import { moduleDef } from "@/modules/registry";

/**
 * Новый лид — шаблон «Редактор» (DS §12.11, §11 п.17.1, #5091): ONE block — name, phone, what the client needs, the street (city and
 * ZIP beside each other), «Ещё: email, штат, источник» folded; Enter leads field by field; ONE step «Сохранить лид» pinned at the bottom (EditorScreen) with what is still missing over it; «назад» with something
 * typed asks «Выйти без сохранения?» (rule 5). Who is there already (phone, email, address, name — #4841) → the rows of the lead's card before saving.
 * New lead in ~10 seconds, during the call: name, phone (paste), what they need. An email instead of a phone is in «Ещё».
 * Everything else is filled later on the lead card.
 */
export default function NewLead() {
  const { t, day } = useI18n();
  const help = useHelp("leadNew");
  const store = useStore();
  const { db, role } = store;
  const toast = useToast();
  // made from a module's thing (S1b «Сделать заявкой», spec 33 П21): the module links it to the new lead
  const from = useLocalSearchParams<{ module?: string; ref?: string }>();
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  // #4369: email, state (the company's by default — most jobs are in its state) and ZIP, as on the client form
  const [email, setEmail] = useState("");
  const [state, setState] = useState(() => companyState(db.company));
  const [zip, setZip] = useState("");
  // #4368 (founder 13.12: «я не сразу знаю, откуда он пришёл»): no source by default — none is guessed; the lead is saved
  // without one and its card asks «Источник не указан → Указать» (rule 33)
  const [sourceId, setSourceId] = useState("");
  const [message, setMessage] = useState("");
  // #5091: the rare fields are folded; opened by hand, or by «Сохранить» when the answer is there (no phone — an email will do; a wrong email)
  const [more, setMore] = useState(false);
  // #5091: Enter / «Далее» goes to the next field — a counter per field (`focusNow`)
  const [go, setGo] = useState<{ to: "phone" | "message" | "street" | "city" | "zip" | null; n: number }>({ to: null, n: 0 });
  const next = (to: NonNullable<typeof go.to>) => () => setGo((g) => ({ to, n: g.n + 1 }));
  const focusOf = (id: NonNullable<typeof go.to>) => (go.to === id ? go.n : undefined);
  // the move is made once (the field's own effect runs before this one): a field drawn again later never takes the focus
  useEffect(() => {
    if (go.to) setGo((g) => ({ to: null, n: g.n }));
  }, [go]);
  // #4841: by the phone, the email, the address and the name — the rule of the lead's card. Deferred: with thousands of clients the
  // typing does not wait for the search
  const now = useMemo(() => ({ phone, name, email, address, city, zip }), [phone, name, email, address, city, zip]);
  const typed = useDeferredValue(now);
  const found = useMemo(() => newLeadFound(db, role, typed), [db, role, typed]);
  const reason = found.asks ? matchReason(found.lead, found.ask) : undefined;
  // #5331: a name and ONE way to reach — a phone or an email; the address may wait
  const reach = reachState([phone], [email]);
  const form = useRequiredForm(requiredIds("lead/new.tsx"));
  const missing = [
    ...(name.trim().length > 1 ? [] : [{ id: "name", text: t("form.req.name") }]),
    ...(reach.phoneBad ? [{ id: "phone", text: t("form.req.phone") }] : reach.none ? [{ id: "phone", text: t("proto.client.form.reach") }] : []),
    ...(reach.emailBad ? [{ id: "email", text: t("sup.emailBad") }] : []),
    ...(zipBad(zip) ? [{ id: "zip", text: t("lead4369.zipBad") }] : []),
  ];
  const submit = () => {
    if (reach.none || reach.emailBad) setMore(true);
    form.submit(missing, save);
  };
  const ownState = state.trim().toUpperCase() !== companyState(db.company);
  // the folded fields count too: «Выйти без сохранения?» asks about them
  const dirty = !!(phone || name.trim() || email.trim() || address.trim() || city.trim() || zip.trim() || message.trim() || sourceId || ownState);
  const source = db.sources.find((x) => x.id === sourceId)?.name;
  // what is filled in the folded part is seen in its heading while it is folded; open — the fields say it themselves
  const moreTitle = t("c5091.more", {
    list: [(!more && email.trim()) || t("c5091.more.email"), (!more && ownState && state.trim().toUpperCase()) || t("c5091.more.state"), (!more && source) || t("c5091.more.source")].join(", "),
  });
  const back = () => (router.canGoBack() ? router.back() : router.replace("/leads"));
  const paste = async () => {
    const s = await Clipboard.getStringAsync().catch(() => "");
    if (s) setPhone(formatPhoneUS(s));
  };
  const save = () => {
    const r = store.addLead({
      name: name.trim(),
      phone: phone.trim(),
      address: address.trim() || undefined,
      city: city.trim(),
      email: email.trim() || undefined,
      // the state alone is not an address: kept only with a street, a city or a ZIP (else the card showed «CA» as the address)
      state: address.trim() || city.trim() || zip.trim() ? state.trim().toUpperCase() || undefined : undefined,
      zip: zip.trim() || undefined,
      sourceId,
      message: message.trim(),
      service: undefined,
    });
    const linked = from.module && from.ref ? moduleDef(from.module)?.leadCreated?.({ ref: from.ref, leadId: r.id }, store) : undefined;
    // «Отменить» (rule 5): the lead and the module's link to it, both or neither (#1244, DS §15.2)
    const undo = store.undoTogether([r.undo, linked]);
    toast.show(store.online ? t("lead.saved", { name: name.trim() }) : t("offline.queued"), undo);
    router.replace(`/lead/${r.id}`);
  };
  // beside what was typed: found by the address alone — under the address, else under the phone
  const atAddress = byAddressOnly(found);
  const foundBlock = found.clients.length || found.leads.length ? (
    // #4841: right under the phone, so it is seen while the call goes on (the founder 23.12), not under the address behind the pinned button.
    // The same rows and words as on the lead's card; the lead is still saved (04 §4), the answer is given on its card
    <ListGroup title={t(found.asks ? "leadMatch.title" : "proto.leads.dups")} note={reason ? `${whyText(reason, undefined, t)} ${t("lead.newAsk")}` : undefined} testID="new-lead-dups">
      {found.clients.map((f) => {
        const c = f.customer;
        const asked = found.ask.some((x) => x.customer.id === c.id);
        return (
          <FoundClientRow
            key={c.id}
            f={f}
            whole={asked}
            noAnswer
            said={[...(asked && reason ? reason.said : []), ...(typed.name.trim() ? [] : (["name"] as const))]}
            note={found.linked === c.id ? t("lead.alreadyClientHint") : undefined}
            testID={statusOf(c) === "do_not_service" ? `new-lead-noservice-${c.id}` : `new-lead-dup-client-${c.id}`}
            onOpen={() => router.push(`/client/${c.id}`)}
          />
        );
      })}
      {found.leads.map((l) => (
        <GroupRow
          key={l.id}
          testID={`new-lead-dup-lead-${l.id}`}
          lead={{ icon: "inbox" }}
          title={l.name}
          subtitle={t("lead.dupLead", { date: day(l.receivedAt) })}
          status={{ status: "warn", label: t("proto.leads.dupSign") }}
          onPress={() => router.push(`/lead/${l.id}`)}
        />
      ))}
    </ListGroup>
  ) : null;
  return (
    <EditorScreen help={help}
      testID="new-lead"
      title={t("lead.title")}
      back={back}
      dirty={dirty}
      // the step stays pressable: a tap shows each missing field (useRequiredForm); the first one is said over the button
      save={{ testID: "lead-save", label: t("lead.save"), reason: dirty ? missing[0]?.text : undefined, onPress: submit }}
    >
      {/* «Вставить» an icon inside the phone field (DS §11 п.17–18, #1411); one block, no title (п.17.1, #5091) */}
      <FieldGroup block under testID="new-lead-fields">
        <Labeled label={t("lead.name")}>
          <TextField type="name" value={name} onChangeText={setName} placeholder={t("lead.name")} icon="user" autoFocus chain onSubmit={next("phone")} field={form.field("name")} />
        </Labeled>
        <Labeled label={t("lead.phone")}>
          <TextField
            type="phone"
            value={phone}
            onChangeText={setPhone}
            placeholder="(555) 555-0100"
            label={t("lead.phone")}
            icon="phone"
            field={form.field("phone")}
            focusNow={focusOf("phone")}
            chain
            onSubmit={next("message")}
            action={{ icon: "copy", label: t("field.pastePhone"), onPress: paste, testID: "new-lead-paste" }}
          />
        </Labeled>
        {atAddress ? null : foundBlock}
        <Labeled label={t("lead.message")}>
          <TextField type="note" value={message} onChangeText={setMessage} placeholder={t("lead.messagePh")} focusNow={focusOf("message")} chain onSubmit={next("street")} testID="new-lead-message" />
        </Labeled>
        <Labeled label={t("lead.sec.address")}>
          <TextField type="street" value={address} onChangeText={setAddress} placeholder={t("co.street")} icon="pin" focusNow={focusOf("street")} chain onSubmit={next("city")} testID="new-lead-street" />
        </Labeled>
        <RowView style={{ alignItems: "flex-start" }}>
          <Labeled label={t("co.city")}>
            <TextField type="city" value={city} onChangeText={setCity} placeholder="Pasadena" focusNow={focusOf("city")} chain onSubmit={next("zip")} testID="new-lead-city" />
          </Labeled>
          <Labeled label={t("lead.missing.zip")}>
            <TextField type="zip" value={zip} onChangeText={setZip} placeholder="91103" focusNow={focusOf("zip")} onSubmit={() => {}} field={form.field("zip", (v) => (zipBad(v) ? t("lead4369.zipBad") : undefined))} />
          </Labeled>
        </RowView>
        {atAddress ? foundBlock : null}
        <Collapsible testID="new-lead-more" title={moreTitle} open={more} onToggle={setMore}>
          <View style={{ gap: space[3], paddingTop: space[2] }}>
            <Labeled label={t("co.email")}>
              {/* #5331: an email answers «phone or email» too; while neither is there the frame is on both (DS §11 п.4) */}
              <TextField type="email" value={email} onChangeText={(v) => { setEmail(v); if (form.errors.phone === t("proto.client.form.reach")) form.field("phone").clear(); }} placeholder="client@example.com" icon="mail" invalid={form.errors.phone === t("proto.client.form.reach")} field={form.field("email", (v) => (emailBad(v) ? t("sup.emailBad") : undefined))} />
            </Labeled>
            <Labeled label={t("co.state")}>
              <TextField type="state" value={state} onChangeText={setState} placeholder="CA" testID="new-lead-state" />
            </Labeled>
            <SourceField value={sourceId} onChange={setSourceId} testID="new-lead-source" />
          </View>
        </Collapsible>
      </FieldGroup>
    </EditorScreen>
  );
}

