import { useDeferredValue, useMemo, useState } from "react";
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
import { FieldGroup } from "@/ui/surfaces";
import { useRequiredForm, oneOfHint, FieldHint } from "@/ui/requiredForm";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { reachState } from "@/features/reach";
import { EditorScreen } from "@/ui/templates";
import { moduleDef } from "@/modules/registry";

/**
 * Новый лид — шаблон «Редактор» (DS §12.11, LAYOUT-RULES §3): the fields in three groups «Кто · Адрес работ · Что нужно», the street and the city
 * in a row, ONE step «Сохранить лид» pinned at the bottom (EditorScreen) with what is still missing over it; «назад» with something
 * typed asks «Выйти без сохранения?» (rule 5). Who is there already (phone, email, address, name — #4841) → the rows of the lead's card before saving.
 * New lead in ~10 seconds, during the call: name, phone (paste) or email, address, source, what they need.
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
  const submit = () => form.submit(missing, save);
  const dirty = !!(phone || name.trim() || email.trim() || address.trim() || city.trim() || zip.trim() || message.trim());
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
  // beside what was typed: found by the address alone — under the address, else under «Кто»
  const atAddress = byAddressOnly(found);
  const foundBlock = found.clients.length || found.leads.length ? (
    // #4841: right under «Кто», so it is seen while the call goes on (the founder 23.12), not under the address behind the pinned button.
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
      {/* «Вставить» an icon inside the phone field (DS §11 п.17–18, #1411) */}
      <FieldGroup block title={t("proto.leads.form.who")} under testID="new-lead-fields">
        <Labeled label={t("lead.name")}>
          <TextField type="name" value={name} onChangeText={setName} placeholder={t("lead.name")} icon="user" field={form.field("name")} />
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
            action={{ icon: "copy", label: t("field.pastePhone"), onPress: paste, testID: "new-lead-paste" }}
          />
        </Labeled>
        <View style={{ gap: space[1] }}>
          <Labeled label={t("co.email")}>
            {/* #5331: an email answers «phone or email» too; while neither is there the frame is on both (DS §11 п.4) */}
            <TextField type="email" value={email} onChangeText={(v) => { setEmail(v); if (form.errors.phone === t("proto.client.form.reach")) form.field("phone").clear(); }} placeholder="client@example.com" icon="mail" invalid={form.errors.phone === t("proto.client.form.reach")} field={form.field("email", (v) => (emailBad(v) ? t("sup.emailBad") : undefined))} />
          </Labeled>
          {/* the words of the «one of» group stand under the pair */}
          <FieldHint testID="field-phone-hint" text={form.errors.phone ? undefined : oneOfHint(t("form.oneOf.reach"), phone, email)} />
        </View>
      </FieldGroup>

      {atAddress ? null : foundBlock}

      <FieldGroup block title={t("lead.sec.address")} testID="new-lead-address">
        <Labeled label={t("co.street")}>
          <TextField type="street" value={address} onChangeText={setAddress} placeholder={t("co.street")} icon="pin" />
        </Labeled>
        <Labeled label={t("co.city")}>
          <TextField type="city" value={city} onChangeText={setCity} placeholder="Pasadena" />
        </Labeled>
        {/* #4740 (design review): «Штат · необязательно» did not fit half a row in RU — each its own row (DS §11 п.4, as «Имя», «Фамилия») */}
        <Labeled label={t("co.state")}>
          <TextField type="state" value={state} onChangeText={setState} placeholder="CA" label={t("co.state")} testID="new-lead-state" />
        </Labeled>
        <Labeled label={t("lead.missing.zip")}>
          <TextField type="zip" value={zip} onChangeText={setZip} placeholder="91103" label={t("lead.missing.zip")} field={form.field("zip", (v) => (zipBad(v) ? t("lead4369.zipBad") : undefined))} />
        </Labeled>
      </FieldGroup>

      {atAddress ? foundBlock : null}

      <FieldGroup block title={t("lead.sec.request")} testID="new-lead-request">
        <SourceField value={sourceId} onChange={setSourceId} testID="new-lead-source" />
        <Labeled label={t("lead.message")}>
          <TextField type="note" value={message} onChangeText={setMessage} placeholder={t("lead.messagePh")} />
        </Labeled>
      </FieldGroup>
    </EditorScreen>
  );
}

