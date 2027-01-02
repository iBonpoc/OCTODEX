import { useHelp } from "@/features/help/useHelp";
import { startAllowed } from "@/features/schedule";
import { reachState } from "@/features/reach";
import { scheduleSettingsOf } from "@/features/scheduleSettings";
import { useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { haptics } from "@/ui/haptics";
import { component, space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { ID } from "@/data/types";
import { DocLanguageField } from "@/features/client/DocLanguageField";
import { useNewClientMatch } from "@/features/client/useNewClientMatch";
import { useI18n, type DictKey, type DocLang } from "@/i18n";
import { uid } from "@/features/estimateDoc";
import { Labeled } from "@/features/fields";
import { canCreateJob, canDateNewJob, servable } from "@/features/newJob";
import { ServiceCategoryRow } from "@/features/ServiceCategoryPicker";
import { NotifySheet, useVisitForm, VisitFormFields } from "@/features/VisitForm";
import { Button, StatusChip, TextField } from "@/ui/controls";
import { ButtonPair } from "@/ui/pairs";
import { SelectField } from "@/ui/selectField";
import { PickerSheet } from "@/ui/pickerSheet";
import { ToggleRow } from "@/ui/toggleRow";
import { oneOfHint } from "@/ui/requiredForm";
import { Sheet, useToast, SheetScroll } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { Card, Divider, Empty, FieldGroup, ListRow, RowView, Screen, SectionTitle } from "@/ui/surfaces";
import { withAfter, type GuardedUndo } from "@/data/undo";
import { useLeaveGuard } from "@/ui/templates";

const NEW = "__new";

/**
 * «Новая работа» — one form (S17; docs/specs/17-job.md §7.3, 13 §3.5): client (pick or new) → address (a property of
 * the client or a new one) → name, type, direction, description → «Назначить позже» or a date (the same visit form and
 * «Сообщить клиенту?» as S9). Sales: only «Назначить позже». Offline: queued, «Новая работа» until the number comes.
 */
export default function NewJob() {
  const params = useLocalSearchParams<{ customerId?: string; propertyId?: string; then?: string }>();
  const store = useStore();
  const { db } = store;
  const { t } = useI18n();
  const help = useHelp("jobNew");
  const toast = useToast();
  const back = () => (router.canGoBack() ? router.back() : router.replace("/jobs"));
  const [notifyId, setNotifyId] = useState<string | null>(null);
  // #5092: as job/schedule — the visit just booked keeps its time in the form behind «Сообщить клиенту?»
  const f = useVisitForm({ durationMin: scheduleSettingsOf(db.company).jobMin, exceptId: notifyId ?? undefined });

  const preset = db.customers.find((c) => c.id === params.customerId && servable(c));
  const [customerId, setCustomerId] = useState<ID | typeof NEW | undefined>(preset?.id);
  const [propertyId, setPropertyId] = useState<ID | typeof NEW | undefined>(
    preset ? (db.properties.find((p) => p.id === params.propertyId && p.customerId === preset.id)?.id ?? db.properties.find((p) => p.customerId === preset.id)?.id) : undefined,
  );
  const [picker, setPicker] = useState(false);
  const [addrPicker, setAddrPicker] = useState(false);
  const [q, setQ] = useState("");
  // a new client (13 §3.3: name and one way to reach; the address of the job is the first property)
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  // #5046 (rule 7): not picked — the company's, and nothing is written on the person
  const [lang, setLang] = useState<DocLang>();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const types = (db.jobTypes ?? []).filter((x) => !x.archivedAt).sort((a, b) => a.position - b.position);
  const [jobTypeId, setJobTypeId] = useState<string>("");
  const [categoryId, setCategoryId] = useState<ID | undefined>();
  const dating = canDateNewJob(store.role);
  const [when, setWhen] = useState<"later" | "date">("later");
  const [createdId, setCreatedId] = useState<string | null>(null);
  // one tap = one job: the button stays off once saved (a double tap made two clients and two jobs)
  const [saved, setSaved] = useState(false);
  // #2354 (#2010): «назад» (the header's, a swipe, the system or browser back) with something typed or chosen asks first; a save
  // is not a loss — it lifts the guard before it leaves
  const typed = [name, phone, email, address, city, title, description].some((x) => x.trim().length > 0);
  const dirty = !saved && (typed || customerId !== preset?.id || (customerId === NEW && !!lang) || !!jobTypeId || !!categoryId || when === "date");
  // #4661 PR-3: the question's «Сохранить» is this form's own «Создать» (a missing field — the form stays)
  const guard = useLeaveGuard({ dirty, back, save: () => void save() });
  // #5119: a client typed here who may be there already is asked about first (as «＋ Клиент»); one press — one question, one job
  const match = useNewClientMatch();
  const busy = useRef(false);

  const newClient = customerId === NEW;
  const newAddress = newClient || propertyId === NEW;
  const client = newClient ? undefined : db.customers.find((c) => c.id === customerId);
  const props = client ? db.properties.filter((p) => p.customerId === client.id) : [];
  const addressItems = [...props.map((p) => ({ key: p.id as string, label: p.address || p.city || t("lead.noAddress") })), { key: NEW as string, label: t("job3.new.newAddress") }];
  const rows = useMemo(
    () =>
      db.customers
        .filter(servable)
        .filter((c) => !q.trim() || `${c.name} ${c.phone} ${db.properties.filter((p) => p.customerId === c.id).map((p) => p.address).join(" ")}`.toLowerCase().includes(q.trim().toLowerCase()))
        .slice(0, 50),
    [db.customers, db.properties, q],
  );

  if (!canCreateJob(store.role))
    return (
      <Screen title={t("job3.newJob")} back={back}>
        <Empty icon="wrench" title={t("job3.new.noRight")} />
      </Screen>
    );

  // #5331: the one rule of a new client — a phone or an email, and what is typed is right
  const reach = reachState([phone], [email]);
  const clientOk = newClient ? name.trim().length >= 2 && !reach.none && !reach.phoneBad && !reach.emailBad : !!client;
  const addressOk = newAddress ? !!address.trim() : !!propertyId;
  const titleOk = !!title.trim() && title.trim().length <= 200;
  const dateOk = when === "later" || !f.past;
  const ok = clientOk && addressOk && titleOk && dateOk && !saved;

  const save = async () => {
    if (!ok || busy.current) return;
    busy.current = true;
    // closed, or nothing may be made for him (said): nothing is written and the form stays as it was
    const answer = newClient ? await match.ask({ names: [name.trim()], phones: [phone.trim()], emails: [email.trim()], address: address.trim(), city: city.trim() }, true) : undefined;
    if (answer?.go === "no") {
      busy.current = false;
      return;
    }
    // the question may have stood long (his card was looked at): a time that has passed meanwhile is never booked — all goes back
    if (dating && when === "date" && !startAllowed(f.value.start)) {
      if (answer?.go === "same") answer.undo?.();
      toast.show(t("lead.book.past"), undefined, { tone: "bad" });
      busy.current = false;
      return;
    }
    // `busy` stays: a second press before the screen knows it is saved makes no second job
    setSaved(true);
    haptics.success();
    const undos: GuardedUndo[] = [];
    let cid = client?.id;
    let pid = newAddress ? undefined : (propertyId as ID);
    if (answer?.go === "same") {
      // «Тот же клиент»: the job is his. Kept here, not in the form: after «Вернуть» the form must not hold an address that is gone
      if (answer.undo) undos.push(answer.undo);
      cid = answer.customerId;
      pid = answer.propertyId;
    } else if (newClient) {
      const sourceId = db.sources.find((x) => x.active && x.name === "Referral")?.id ?? db.sources[0]?.id ?? "";
      // #5046: a picked language goes with the client (add_customer takes it)
      const r = store.addCustomer({ name: name.trim(), phone: phone.trim(), email: email.trim() || undefined, sourceId, address: address.trim(), city: city.trim(), ...(lang ? { language: lang } : {}) });
      undos.push(r.undo);
      cid = r.id;
      pid = r.propertyId;
    } else if (newAddress && cid) {
      pid = uid();
      undos.push(store.saveProperty({ id: pid, customerId: cid, address: address.trim(), city: city.trim(), stories: 1 }));
    }
    if (!cid || !pid) return;
    const job = store.addJob({ customerId: cid, propertyId: pid, title, description, jobTypeId: jobTypeId || undefined, serviceCategoryId: categoryId });
    undos.push(job.undo);
    // «Отменить» takes back everything this form made and leaves the job's screen (it would show an empty job)
    // all or nothing (DS §15.2): too late for one part — nothing goes back, the toast says so; only when it went back the
    // form starts over (made at the toast: the visit's undo joins first)
    const undoAll = () =>
      withAfter(store.undoTogether(undos), () => {
        setNotifyId(null);
        setCreatedId(null);
        setSaved(false);
        busy.current = false;
        router.replace("/job/new");
      });
    if (dating && when === "date") {
      const visitId = uid();
      undos.push(store.scheduleJob(job.id, { ...f.value, visitId }));
      toast.show(store.online ? t("job3.new.created") : t("offline.queued"), undoAll());
      setCreatedId(job.id);
      setNotifyId(visitId);
      return;
    }
    toast.show(store.online ? t("job3.new.created") : t("offline.queued"), undoAll());
    guard.lift();
    // #3072 (crm review): opened from «Запланировать выезд» — the new job goes straight to its schedule, one step less
    router.replace(params.then === "schedule" ? (`/job/schedule?jobId=${job.id}` as Href) : `/job/${job.id}`);
  };

  const missing: DictKey | null = !clientOk ? (newClient && reach.phoneBad ? "form.req.phone" : newClient && reach.emailBad ? "sup.emailBad" : "job3.new.needClient") : !addressOk ? "job3.new.needAddress" : !titleOk ? "job3.new.needTitle" : null;

  return (
    <>
    <Screen form title={t("job3.newJob")} help={help} back={guard.back} creating>
      <SectionTitle title={t("job3.new.client")} required />
      {client ? (
        <Card>
          <RowView style={{ justifyContent: "space-between" }}>
            <View style={{ flex: 1 }}>
              <T v="heading">{client.name}</T>
              {client.phone ? (
                <T v="caption" tone="mut">
                  {client.phone}
                </T>
              ) : null}
            </View>
            <Button label={t("job3.new.change")} size="sm" variant="ghost" onPress={() => setPicker(true)} />
          </RowView>
        </Card>
      ) : newClient ? (
        // the fields straight on the background, under the group's title (DS §11 п.17, #1411)
        <FieldGroup under>
          <Labeled label={t("lead.name")}>
            <TextField type="name" value={name} onChangeText={setName} placeholder={t("lead.name")} icon="user" required />
          </Labeled>
          <Labeled label={t("co.phone")}>
            <TextField type="phone" value={phone} onChangeText={setPhone} placeholder="(555) 555-0100" icon="phone" hint={oneOfHint(t("form.oneOf.reach"), phone, email)} />
          </Labeled>
          <Labeled label={t("co.email")}>
            <TextField type="email" value={email} onChangeText={setEmail} placeholder="client@example.com" icon="mail" />
          </Labeled>
          <DocLanguageField testID="job-new-lang" value={lang} onChange={setLang} />
          <Button label={t("job3.new.pickInstead")} size="sm" variant="ghost" onPress={() => setPicker(true)} />
        </FieldGroup>
      ) : (
        <ButtonPair
          second={{ label: t("job3.new.pick"), icon: "search", onPress: () => setPicker(true) }}
          main={{ label: t("job3.new.newClient"), icon: "plus", variant: "ghost", onPress: () => setCustomerId(NEW) }}
        />
      )}

      {customerId ? (
        <>
          {newClient ? <SectionTitle title={t("job3.new.address")} /> : null}
          {!newClient ? (
            // an object (a property of the client) — a row that opens the list with search (spec 56 А3), not chips
            <SelectField<string>
              label={t("job3.new.address")}
              required
              testID="job-new-address"
              items={addressItems}
              value={(propertyId ?? null) as string | null}
              onChange={(k) => setPropertyId(k)}
              onOpen={() => setAddrPicker(true)}
              expanded={addrPicker}
            />
          ) : null}
          {newAddress ? (
            <FieldGroup under>
              <Labeled label={t("co.street")}>
                <TextField type="street" value={address} onChangeText={setAddress} placeholder={t("co.street")} icon="pin" required />
              </Labeled>
              <Labeled label={t("co.city")}>
                <TextField type="city" value={city} onChangeText={setCity} placeholder="Pasadena, CA 91103" />
              </Labeled>
            </FieldGroup>
          ) : null}
        </>
      ) : null}

      <FieldGroup title={t("job3.new.job")}>
        <View testID="job-new-title">
          <TextField type="title" value={title} onChangeText={setTitle} label={t("job3.new.title")} placeholder={t("job3.new.titlePh")} required />
        </View>
        {types.length ? (
          <SelectField<string>
            label={t("job3.type")}
            testID="job-new-type"
            items={types.map((x) => ({ key: x.id, label: x.name ?? (x.seedKey ? t(`job3.jt.${x.seedKey}` as DictKey) : "") }))}
            value={jobTypeId || null}
            onChange={setJobTypeId}
          />
        ) : null}
        <Labeled label={t("job3.desc")}>
          <TextField type="note" value={description} onChangeText={setDescription} placeholder={t("job3.desc")} />
        </Labeled>
        <ServiceCategoryRow value={categoryId} onChange={setCategoryId} bare />
      </FieldGroup>

      {dating ? (
        <>
          <SectionTitle title={t("job3.schedule")} />
          {/* «Назначить дату» on / off — a row with a switch, the visit's fields right under it (spec 56 §3 row 2) */}
          <ToggleRow testID="job-new-date" label={t("job3.new.setDate")} value={when === "date"} onChange={(on) => setWhen(on ? "date" : "later")}>
            <VisitFormFields f={f} />
          </ToggleRow>
        </>
      ) : (
        <T v="caption" tone="mut">
          {t("job3.new.salesLater")}
        </T>
      )}

      {missing ? <StatusChip status="neutral" label={t(missing)} soft /> : null}
      <Button label={t("job3.new.create")} icon="check" variant="primary" full disabled={!ok} onPress={() => void save()} />

      <Sheet visible={picker} onClose={() => setPicker(false)} title={t("job3.new.pick")}>
        <View style={{ gap: space[3] }}>
          <TextField type="search" value={q} onChangeText={setQ} placeholder={t("job3.new.search")} icon="search" />
          <Button
            label={t("job3.new.newClient")}
            icon="plus"
            variant="ghost"
            onPress={() => {
              setCustomerId(NEW);
              setPropertyId(undefined);
              setPicker(false);
            }}
          />
          <SheetScroll style={{ maxHeight: component.sheetListMax }} keyboardShouldPersistTaps="handled">
            {rows.length === 0 ? <StatusChip status="neutral" label={t("clients.empty")} /> : null}
            {rows.map((c, i) => {
              const ps = db.properties.filter((p) => p.customerId === c.id);
              return (
                <View key={c.id}>
                  {i > 0 ? <Divider /> : null}
                  <ListRow chevron={false}
                    title={c.name}
                    subtitle={[c.phone, ps[0]?.address].filter(Boolean).join(" · ")}
                    onPress={() => {
                      setCustomerId(c.id);
                      setPropertyId(ps[0]?.id ?? NEW);
                      setPicker(false);
                    }}
                  />
                </View>
              );
            })}
          </SheetScroll>
        </View>
      </Sheet>
      {match.sheet}
      <NotifySheet
        visitId={notifyId}
        onClose={() => {
          setNotifyId(null);
          if (createdId) router.replace(`/job/${createdId}`);
        }}
      />
      <PickerSheet<string>
        visible={addrPicker}
        title={t("job3.new.address")}
        items={addressItems}
        value={(propertyId ?? null) as string | null}
        onSelect={(k) => {
          setPropertyId(k);
          setAddrPicker(false);
        }}
        onClose={() => setAddrPicker(false)}
        testID="job-new-address-picker"
      />
    </Screen>
    {guard.sheet}
    </>
  );
}
