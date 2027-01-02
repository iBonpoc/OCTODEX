/**
 * Sheets of the client card (docs/specs/04 §7.2; spec 56 wave 4): people (several phones / emails each, as iPhone «Контакты»),
 * tags (company list with checks, + new), the reason of «Не обслуживаем».
 */
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import * as Crypto from "expo-crypto";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { peopleOf } from "@/data/people";
import { clientStatusChip, statusOf, tagLabel } from "@/features/clients";
import { markPrimaryFirst, primaryFirst } from "@/features/clientForm";
import type { Customer, CustomerStatus, Person, PersonRole, PhoneLabel } from "@/data/types";
import { useI18n, type DictKey, type DocLang } from "@/i18n";
import { DocLanguageField } from "@/features/client/DocLanguageField";
import { Button, StatusChip, TextField } from "@/ui/controls";
import { ActionRow, MultiValueField } from "@/ui/multiValueField";
import { OptionRows } from "@/ui/optionRow";
import { SelectField } from "@/ui/selectField";
import { T } from "@/ui/primitives";
import { Sheet, useToast } from "@/ui/overlays";
import { FieldGroup, RowView, SectionTitle } from "@/ui/surfaces";
import { localUndo, type GuardedUndo } from "@/data/undo";
import { SheetFooter } from "@/ui/sheetFooter";

const ROLES: PersonRole[] = ["main", "spouse", "assistant", "tenant", "property_manager", "accountant", "other"];
const LABELS: PhoneLabel[] = ["mobile", "home", "work", "other"];

export type PeopleFocus = "email" | "phone" | "person";

export function PeopleSheet({ visible, customer, focus, onExited, onClose }: { visible: boolean; customer: Customer; focus?: PeopleFocus; onExited?: () => void; onClose: () => void }) {
  const store = useStore();
  return <PeopleEditSheet visible={visible} focus={focus} onExited={onExited} mainName={customer.name} people={peopleOf(customer)} onSave={(p, base) => store.saveCustomerPeople(customer.id, p, base)} onClose={onClose} />;
}

const newPerson = (): EdPerson => ({ id: Crypto.randomUUID(), name: "", role: "spouse", phones: [{ k: rowKey(), number: "", label: "mobile" }], emails: [] });

type PhoneRow = { k: string; number: string; label: PhoneLabel };
type EmailRow = { k: string; address: string };
/** a person as the sheet edits it: each phone and email has its own key (a row keeps its field when one above goes) */
type EdPerson = Omit<Person, "phones" | "emails"> & { phones: PhoneRow[]; emails: EmailRow[] };

let rowSeq = 0;
const rowKey = () => `r${++rowSeq}`;
/** the primary first (spec 56 §3а.3): the model keeps a flag, the sheet keeps the order */
const toEd = (people: Person[]): EdPerson[] =>
  primaryFirst(people).map((p) => ({ ...p, phones: p.phones.map((x) => ({ k: rowKey(), number: x.number, label: x.label })), emails: p.emails.map((x) => ({ k: rowKey(), address: x.address })) }));
/** on save the first phone and the first email of each person are the primary ones (DS §9 А14а) */
const fromEd = (people: EdPerson[]): Person[] =>
  markPrimaryFirst(people.map((p) => ({ ...p, phones: p.phones.map(({ number, label }) => ({ number, label })), emails: p.emails.map(({ address }) => ({ address })) })));

/**
 * People of a client or a lead (one shape, docs/specs/04 §3.2 and docs/14 §2): the first is the client / lead itself
 * (its name, role "main"); the others have a name and «Кто это». As iPhone «Контакты» (spec 56 §3а.3, DS §9 А14а): rows
 * `⊖ [Мобильный ⌄] number`, «⊕ Добавить телефон / email», «Язык документов» (`DocLanguageField`); «Сохранить» pinned at the bottom. No chips.
 */
export function PeopleEditSheet({
  visible,
  focus,
  onExited,
  mainName,
  people: initial,
  clientLang,
  onSave,
  onClose,
}: {
  visible: boolean;
  /** #4369: «＋ Email» — the sheet opens on an email field of the main person (a new empty one when it has none), keyboard up.
   *  #5105: «phone» — the same for a phone; «person» — on the name of a new contact person at the end */
  focus?: PeopleFocus;
  /** #5105: the sheet has left the screen */
  onExited?: () => void;
  mainName: string;
  people: Person[];
  /** #5046: the lead's own language (from the request) — it goes when the main person has none. #5058: only while the lead has
   *  no client: with one, what goes by the client (the invoice) does not know the request */
  clientLang?: DocLang;
  /** returns the undo for the toast; `base` — the list the sheet opened with (#795 PR-2: a save over another phone's is refused) */
  onSave: (people: Person[], base: Person[]) => GuardedUndo;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const [people, setPeople] = useState<EdPerson[]>(() => toEd(initial));
  const [dirty, setDirty] = useState(false);
  const key = JSON.stringify(initial);
  // the email row that takes the keyboard at the opening (#4369); a sheet opened with no focus — none
  const [focusRow, setFocusRow] = useState<string | undefined>();
  // #795 PR-2: the list the edits are made from. The sheet follows the store until it is touched (another phone's save comes in
  // while it is open): then it keeps the person's edits and this base — their save is checked against it, not lost by a reset
  const base = useRef<Person[]>(initial);
  const wasVisible = useRef(false);
  useEffect(() => {
    const opening = visible && !wasVisible.current;
    wasVisible.current = visible;
    if (visible && (opening || !dirty)) {
      base.current = JSON.parse(key) as Person[];
      const fresh = toEd(JSON.parse(key) as Person[]);
      if (focus === "email" && fresh[0]) {
        const empty = fresh[0].emails.find((x) => !x.address.trim());
        const row = empty ?? { k: rowKey(), address: "" };
        if (!empty) fresh[0] = { ...fresh[0], emails: [...fresh[0].emails, row] };
        setFocusRow(row.k);
      } else if (focus === "phone" && fresh[0]) {
        const empty = fresh[0].phones.find((x) => !x.number.trim());
        const row = empty ?? { k: rowKey(), number: "", label: "mobile" as PhoneLabel };
        if (!empty) fresh[0] = { ...fresh[0], phones: [...fresh[0].phones, row] };
        setFocusRow(row.k);
      } else if (focus === "person") {
        const p = newPerson();
        fresh.push(p);
        setFocusRow(p.id);
      } else setFocusRow(undefined);
      setPeople(fresh);
      setDirty(false);
    }
  }, [visible, key, focus]);
  const edit = (i: number, fn: (p: EdPerson) => EdPerson) => {
    setPeople((ps) => ps.map((p, k) => (k === i ? fn(p) : p)));
    setDirty(true);
  };
  /** a removal (a number, an email, a person) at once, «Вернуть» in the toast (rule 5) */
  const removeWithUndo = (text: string, fn: (ps: EdPerson[]) => EdPerson[]) => {
    const before = people;
    setPeople(fn);
    setDirty(true);
    toast.show(text, localUndo(() => setPeople(before)));
  };
  const save = () => {
    // the main contact is the client / lead itself: same name
    const out = fromEd(people).map((p, i) => (i === 0 ? { ...p, name: mainName, role: "main" as const } : p));
    toast.show(t("person.saved"), onSave(out, base.current));
    setDirty(false);
    onClose();
  };
  const labels = LABELS.map((l) => ({ key: l, label: t(`phone.${l}` as DictKey) }));
  /** phones and emails of one person, then its language */
  const fields = (p: EdPerson, i: number) => (
    <>
      <MultiValueField<PhoneLabel>
        testID={`people-${i}-phones`}
        rows={p.phones.map((x) => ({ id: x.k, label: x.label, value: x.number }))}
        labels={labels}
        valueType="phone"
        autoFocusId={focusRow}
        noteFor={(_r, k) => (k === 0 && p.phones.length > 1 ? t("person.primary") : undefined)}
        placeholder={t("person.phone")}
        fieldLabel={t("co.phone")}
        addLabel={t("cw4.addPhone")}
        removeLabel={t("cw4.removePhone")}
        menuTitle={t("cw4.menu")}
        onChange={(id, patch) => edit(i, (x) => ({ ...x, phones: x.phones.map((y) => (y.k === id ? { ...y, ...(patch.label ? { label: patch.label } : null), ...(patch.value !== undefined ? { number: patch.value } : null) } : y)) }))}
        onRemove={(id) => removeWithUndo(t("cw4.phoneRemoved"), (ps) => ps.map((x, k) => (k === i ? { ...x, phones: x.phones.filter((y) => y.k !== id) } : x)))}
        onAdd={() => edit(i, (x) => ({ ...x, phones: [...x.phones, { k: rowKey(), number: "", label: "mobile" }] }))}
        actionsFor={(r, k) =>
          k > 0 ? [{ key: "primary", label: t("person.makePrimary"), onPress: () => edit(i, (x) => ({ ...x, phones: [...x.phones.filter((y) => y.k === r.id), ...x.phones.filter((y) => y.k !== r.id)] })) }] : []
        }
      />
      <MultiValueField<string>
        testID={`people-${i}-emails`}
        rows={p.emails.map((x) => ({ id: x.k, label: "", value: x.address }))}
        labels={[]}
        valueType="email"
        autoFocusId={focusRow}
        noteFor={(_r, k) => (k === 0 && p.emails.length > 1 ? t("person.primary") : undefined)}
        placeholder={t("person.email")}
        fieldLabel={t("co.email")}
        addLabel={t("cw4.addEmail")}
        removeLabel={t("cw4.removeEmail")}
        menuTitle={t("person.email")}
        onChange={(id, patch) => edit(i, (x) => ({ ...x, emails: x.emails.map((y) => (y.k === id && patch.value !== undefined ? { ...y, address: patch.value } : y)) }))}
        onRemove={(id) => removeWithUndo(t("cw4.emailRemoved"), (ps) => ps.map((x, k) => (k === i ? { ...x, emails: x.emails.filter((y) => y.k !== id) } : x)))}
        onAdd={() => edit(i, (x) => ({ ...x, emails: [...x.emails, { k: rowKey(), address: "" }] }))}
        actionsFor={(r, k) =>
          k > 0 ? [{ key: "primary", label: t("person.makePrimary"), onPress: () => edit(i, (x) => ({ ...x, emails: [...x.emails.filter((y) => y.k === r.id), ...x.emails.filter((y) => y.k !== r.id)] })) }] : []
        }
      />
      <DocLanguageField
        testID={`people-${i}-lang`}
        value={p.language}
        // #5046: `docLanguageFor` — the person's own → the main contact's (or the lead's) → the company's
        fromClient={i === 0 ? undefined : people[0]?.language}
        fromRequest={clientLang}
        onChange={(language) => edit(i, (x) => ({ ...x, language }))}
      />
    </>
  );
  const main = people[0];
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t("client.contacts")}
      dirty={dirty}
      onSave={save}
      onExited={onExited}
      footer={<Button testID="people-save" label={t("ue.save")} full onPress={save} idle={!dirty} />}
    >
      <View testID="people-sheet" style={{ gap: space[3] }}>
        {/* every person's fields straight on the sheet (DS §11 п.17, #1411; #4120: no fields in a card on the glass) — a further person is a
            group titled by who they are */}
        <View>
          <T v="heading">{mainName}</T>
          <T v="caption" tone="mut">
            {t("client.mainContacts")}
          </T>
        </View>
        {main ? fields(main, 0) : null}
        <View>
          <SectionTitle title={t("client.moreContacts")} />
          <T v="caption" tone="mut">
            {t("cw4.moreHint")}
          </T>
        </View>
        {people.slice(1).map((p, j) => {
          const i = j + 1;
          return (
            <View key={p.id} testID={`people-${i}`}>
              <FieldGroup under title={p.name.trim() || t(`person.role.${p.role}` as DictKey)}>
                <TextField type="name" testID={`people-${i}-name`} autoFocus={focusRow === p.id} value={p.name} onChangeText={(v) => edit(i, (x) => ({ ...x, name: v }))} label={t("person.name")} placeholder={t("person.name")} />
                <SelectField<PersonRole>
                  testID={`people-${i}-role`}
                  label={t("cw4.who")}
                  value={p.role}
                  items={ROLES.filter((r) => r !== "main").map((r) => ({ key: r, label: t(`person.role.${r}` as DictKey) }))}
                  onChange={(r) => edit(i, (x) => ({ ...x, role: r }))}
                />
                {fields(p, i)}
                <ActionRow testID={`people-${i}-delete`} tone="bad" label={t("cw4.deleteContact")} onPress={() => removeWithUndo(t("cw4.contactRemoved"), (ps) => ps.filter((x) => x.id !== p.id))} />
              </FieldGroup>
            </View>
          );
        })}
        <ActionRow
          testID="people-add"
          icon="plusCircle"
          label={t("client.addContact")}
          onPress={() => {
            setPeople((ps) => [...ps, newPerson()]);
            setDirty(true);
          }}
        />
      </View>
    </Sheet>
  );
}

/**
 * The client's tags (DS §9 А4, spec 56 §3а.6): rows with a check (`OptionRows multiple`) — the changes pile up, «Готово · N» at the
 * bottom applies them; «✕» and the swipe close without them. A new tag joins the list checked.
 */
export function TagsSheet({ visible, customer, onClose }: { visible: boolean; customer: Customer; onClose: () => void }) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const [sel, setSel] = useState<string[]>(customer.tagIds ?? []);
  const [name, setName] = useState("");
  useEffect(() => {
    if (visible) {
      setSel(customer.tagIds ?? []);
      setName("");
    }
  }, [visible, customer]);
  const live = store.db.tags.filter((x) => x.active || sel.includes(x.id)).sort((a, b) => a.position - b.position);
  const dirty = sel.slice().sort().join() !== (customer.tagIds ?? []).slice().sort().join();
  const save = () => {
    if (dirty) toast.show(t("tag.saved"), store.setCustomerTags(customer.id, sel));
    onClose();
  };
  const exists = store.db.tags.some((x) => tagLabel(x, t).toLowerCase() === name.trim().toLowerCase() || x.name.toLowerCase() === name.trim().toLowerCase());
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t("tag.title")}
      dirty={dirty}
      onSave={save}
      footer={<Button testID="tags-done" label={t("cw4.done", { n: sel.length })} variant="secondary" size="bar" full onPress={save} />}
    >
      <T v="caption" tone="mut">
        {t("tag.hint")}
      </T>
      <OptionRows<string> multiple testID="tags-rows" label={t("tag.title")} value={sel} onChange={setSel} items={live.map((x) => ({ key: x.id, title: tagLabel(x, t) }))} />
      <SectionTitle title={t("tag.new")} />
      <RowView>
        <View style={{ flex: 1 }}>
          <TextField type="title" value={name} onChangeText={setName} label={t("tag.name")} placeholder={t("tag.newPlaceholder")} />
        </View>
        <Button
          label={t("tag.add")}
          icon="plus"
          variant="secondary"
          disabled={!name.trim() || exists}
          onPress={() => {
            const r = store.saveTag({ name: name.trim(), active: true });
            setSel((s) => [...s, r.id]);
            setName("");
          }}
        />
      </RowView>
    </Sheet>
  );
}

/**
 * «Не обслуживаем» needs a reason (04 §12.8): the status itself is chosen in the `StatusPicker` at the chip (DS §9 А10); this sheet is
 * the page of that choice — what the mark does and why, «Сохранить».
 */
export function StatusSheet({ visible, customer, onClose, preset }: { visible: boolean; customer: Customer; onClose: () => void; preset: CustomerStatus }) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const st = preset;
  const [reason, setReason] = useState(customer.statusReason ?? "");
  useEffect(() => {
    if (visible) setReason(customer.statusReason ?? "");
  }, [visible, customer]);
  // #5671 follow-up (rule 5): the status is chosen at the chip, not typed here — only a written reason is lost by closing
  const dirty = st === "do_not_service" && reason.trim() !== (customer.statusReason ?? "").trim();
  const ok = st !== "do_not_service" || reason.trim().length >= 2;
  const save = () => {
    if (!ok) return;
    toast.show(t("client.statusSaved"), store.setCustomerStatus(customer.id, st, reason.trim()));
    onClose();
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={t("client.statusTitle")} dirty={dirty} onSave={ok ? save : undefined}>
      <StatusChip status={clientStatusChip[st].s} label={t(clientStatusChip[st].l)} />
      <T v="caption" tone="mut">
        {t(`client.stHint.${st}` as DictKey)}
      </T>
      {st === "do_not_service" ? <TextField type="note" value={reason} onChangeText={setReason} label={t("client.reasonPlaceholder")} placeholder={t("client.reasonPlaceholder")} required /> : null}
      <SheetFooter>
        <Button label={t("ue.save")} onPress={save} idle={!dirty} disabled={!ok} />
      </SheetFooter>
    </Sheet>
  );
}
