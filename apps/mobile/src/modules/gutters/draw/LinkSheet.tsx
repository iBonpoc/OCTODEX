/**
 * «Привязать замер» (founder 09.11, #688; spec 33 П24 Б1–Б3): on top «Лиды / Клиенты» and a search (no focus on open — the
 * founder saw an iOS «Вставить» and did not know why); a new lead right here by its phone (and a name, if wanted); an
 * open lead; a client's address. A measurement already linked goes to another one (relink, #692). Picker rows are
 * ListRow (rule 12); every link can be undone for 5 s (rule 5).
 */
import * as Clipboard from "expo-clipboard";
import { useEffect, useRef, useState } from "react";
import { router, useIsFocused } from "expo-router";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { reachState } from "@/features/reach";
import { oneOfHint } from "@/ui/requiredForm";
import { propertyTitle } from "@/features/properties";
import { AddressRows } from "@/features/client/AddressRows";
import { Button, Segmented, TextField } from "@/ui/controls";
import { newProperty, PropertySheet } from "@/features/client/PropertySheets";
import { formatPhoneUS } from "@/ui/inputFormat";
import { Icon, T } from "@/ui/primitives";
import { Sheet, useToast } from "@/ui/overlays";
import { Empty, ListRow } from "@/ui/surfaces";
import { gutterData, linkChoices, relink, undoAll } from "../data";
import { moveAddress, movedSaid } from "../moveAddress";
import type { Customer, Property } from "@/data/types";
import { type GuardedUndo } from "@/data/undo";
import { takeNewClient } from "@/features/estimate/newClientHandoff";

/** #4364 (founder 13.12): «＋ Новый клиент» of this sheet opens the client form with this key; the form leaves the client
 *  made here (#2887's handoff), the screen under the sheet takes it on its focus and links the measurement to its address */
export const linkHandoffKey = (measurementId: string) => `gutters:${measurementId}`;

type Tab = "leads" | "clients";

/**
 * `onLinked` (review K1 #3186 №3): the card that opened the sheet takes the link's undo and says it itself — when the estimate
 * comes by itself right after the link, ONE toast with ONE «Вернуть» takes back the estimate, the link and the new lead together
 * (never an estimate left on a lead that is gone). None — the sheet says it, as before.
 */
export function LinkSheet({ visible, onClose, measurementId, onLinked, start = "leads", linked, places: atPlaces }: { /** #5511: opens on the addresses of the measurement's own client — «Сменить адрес» of its card */ places?: boolean; /** #4750: the measurement is linked — «Отвязать (в черновики)» is the first row (it left «⋯») */ linked?: boolean; visible: boolean; onClose: () => void; measurementId: string; onLinked?: (undo: GuardedUndo | null, who: string) => void; /** #4364 PR-В: «Выбрать клиента» opens on the clients */ start?: Tab }) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>(start);
  const [q, setQ] = useState("");
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  /** the fields the person has left: a wrong value is said then, not while it is typed (DS §11 п.1) */
  const [left, setLeft] = useState({ phone: false, email: false });
  const [picked, setPicked] = useState<Customer | null>(null);
  /** the client the measurement is of now: its address's, else its lead's */
  const m = gutterData(store.db).measurements.find((x) => x.id === measurementId);
  const own = (() => {
    const id = store.db.properties.find((p) => p.id === m?.propertyId)?.customerId ?? store.db.leads.find((l) => l.id === m?.leadId)?.customerId;
    return id ? store.db.customers.find((c) => c.id === id) : undefined;
  })();
  const client = picked ?? (atPlaces ? own : undefined) ?? null;
  const placesOf = (c: Customer) => store.db.properties.filter((p) => p.customerId === c.id);
  const { leads, clients, leadsN, clientsN } = linkChoices(store.db, q);
  // #4428: «Нет адреса · Добавить адрес» — this sheet goes away, the address form comes once it is gone (one sheet at a time); saved —
  // the measurement is linked to it (one «Вернуть» for both); closed without saving — this sheet comes back as it was
  const [away, setAway] = useState(false);
  const [addFor, setAddFor] = useState<Customer | null>(null);
  const [newPlace, setNewPlace] = useState<Property | null>(null);
  const placeSaved = useRef(false);
  // the call the contractor is on: the number pasted by an icon inside the field (DS §11 п.18, #1453; as «Новый лид»)
  const paste = async () => {
    const s = await Clipboard.getStringAsync().catch(() => "");
    if (s) setPhone(formatPhoneUS(s));
  };
  const reset = () => {
    setTab(start);
    setPicked(null);
    setQ("");
    setPhone("");
    setName("");
    setEmail("");
    setLeft({ phone: false, email: false });
  };
  const done = (undo: GuardedUndo | null, who: string, said?: string) => {
    reset();
    onClose();
    if (onLinked) onLinked(undo, who);
    else toast.show(said ?? t("mod.gutters.link.done", { who }), undo ?? undefined);
  };
  /** #5511: to an address — its estimate goes along or the toast says that it stays (moveAddress.ts); `made` — the undo of an address just added */
  const toPlace = (c: Customer, p: Property, made?: GuardedUndo) => {
    const r = moveAddress(store, measurementId, p);
    const undo = made ? undoAll(store, [made, r.undo]) : r.undo;
    // another address of the client it is of already, or an estimate that moved or stayed — said by the address; a new link — by whose it is
    done(undo, [c.name, propertyTitle(p)].filter(Boolean).join(" · "), (m?.propertyId && own?.id === c.id) || r.moved || r.left ? movedSaid(t, r, p) : undefined);
  };
  const close = () => {
    reset();
    onClose();
  };
  /** the address form for a client (only the office adds addresses — as on the client's card) */
  const addPlace = (c: Customer) => {
    placeSaved.current = false;
    setAddFor(c);
    setAway(true);
  };
  const placeDone = (p: Property, undo: GuardedUndo) => {
    placeSaved.current = true;
    const c = addFor ?? store.db.customers.find((x) => x.id === p.customerId);
    setAddFor(null);
    setAway(false);
    // the address and the link: both or neither (DS §15.2, design + crm review #4428)
    if (c) toPlace(c, p, undo);
  };
  // #4364: back from «Новый клиент» — the client made for THIS measurement; it is linked to the client's address at once (one
  // «Вернуть» for the link; the client itself is made by the form, as from an estimate — #2887 crm-reviewer №1). The sheet
  // stays mounted on its screen while the form is over it, so it is the one that takes it. Back without a client: nothing.
  const focused = useIsFocused();
  /** this sheet opened the form (a screen may hold more than one of these sheets: only the one asked takes the client) */
  const asked = useRef(false);
  useEffect(() => {
    if (!focused || !asked.current) return;
    asked.current = false;
    const made = takeNewClient(linkHandoffKey(measurementId));
    if (!made) return;
    const c = store.db.customers.find((x) => x.id === made.customerId);
    const p = store.db.properties.find((x) => x.id === made.propertyId);
    if (c && p) toPlace(c, p);
    // #5331: made without an address — «Новый объект» at once (this sheet is closed already, so the form opens straight away)
    else if (c && !made.propertyId) {
      placeSaved.current = false;
      setAddFor(c);
      setAway(true);
      setNewPlace(newProperty(c.id));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, measurementId]);
  /** «＋ Новый клиент» (#4364, as in the estimate's client sheet #2887): the form over this screen with what was typed in the search */
  const newClient = () => {
    const typed = q.trim();
    asked.current = true;
    close();
    router.push(`/client/edit?for=${encodeURIComponent(linkHandoffKey(measurementId))}${typed ? `&name=${encodeURIComponent(typed)}` : ""}`);
  };
  // #4503 в (founder 16.12): the tech too adds a client and an address right here (the base takes them: add_customer / add_property, #4511)
  // #5511: one address too — the question: his next house is «Новый адрес», never put to the first one unasked
  const onClientRow = (x: { c: Customer; places: Property[] }) => (x.places.length ? () => setPicked(x.c) : () => addPlace(x.c));
  // a new lead by its phone (founder: «создать новый лид — можно ввести телефон») or its email (#5331); the name is what there is if none
  const reach = reachState([phone], [email]);
  const canAdd = !reach.none && !reach.phoneBad && !reach.emailBad;
  const newLead = () => {
    const source = store.db.sources.find((s) => s.active)?.id ?? "";
    const who = name.trim() || phone.trim() || email.trim();
    const r = store.addLead({ name: who, phone: phone.trim(), email: email.trim() || undefined, city: "", sourceId: source, message: "", service: undefined });
    const linked = relink(store, measurementId, { leadId: r.id });
    // the lead and the measurement's link to it: both or neither (#1244, DS §15.2)
    done(undoAll(store, [r.undo, linked]), who);
  };
  return (
    <>
    <Sheet
      visible={visible && !away}
      onClose={close}
      height="large"
      // #4428 (design review): the address step is a page of this sheet — «‹ Назад» in its head goes back to the list, the search kept
      onBack={picked ? () => setPicked(null) : undefined}
      onExited={() => {
        if (away && addFor) setNewPlace(newProperty(addFor.id));
      }}
      title={client ? t("mod.gutters.link.pickPlace", { name: client.name }) : t(start === "clients" ? "mod.gutters.view.pickTitle" : "mod.gutters.link.title")}
    >
      <View testID="link-sheet" style={{ gap: space[2] }}>
        {client ? (
          // #4428 (crm review Ж3): the measurement is at another address of his — a new one right here; closed unsaved — this page again
          <AddressRows testID="link" places={placesOf(client)} now={m?.propertyId} onPick={(p) => toPlace(client, p)} onNew={() => addPlace(client)} />
        ) : (
          <>
            {/* #5511: the usual one first — the same client, another house of his */}
            {linked && own ? (
              <View testID="link-address">
                <ListRow title={t("mod.gutters.addr.change")} subtitle={own.name} left={<Icon name="property" />} onPress={() => (placesOf(own).length ? setPicked(own) : addPlace(own))} />
              </View>
            ) : null}
            {linked ? (
              <View testID="link-unlink">
                <ListRow title={t("mod.gutters.link.unlink")} left={<Icon name="unlink" />} onPress={() => { reset(); onClose(); toast.show(t("mod.gutters.link.unlinked"), relink(store, measurementId, null) ?? undefined); }} />
              </View>
            ) : null}
            <View testID="link-tabs">
              <Segmented full items={[{ key: "leads", label: t("mod.gutters.link.leads") }, { key: "clients", label: t("mod.gutters.link.clients") }]} value={tab} onChange={setTab} />
            </View>
            <View testID="link-search">
              <TextField type="search" value={q} onChangeText={setQ} label={t("mod.gutters.link.search")} placeholder={t("mod.gutters.link.search")} icon="search" />
            </View>
            {tab === "leads" ? (
              <>
                <View testID="link-new" style={{ gap: space[2] }}>
                  <T v="caption" tone="mut">{t("mod.gutters.link.new")}</T>
                  <View testID="link-new-phone"><TextField type="phone" value={phone} onChangeText={setPhone} label={t("mod.gutters.link.newPhone")} placeholder="(555) 555-0100" hint={oneOfHint(t("form.oneOf.reach"), phone, email)} onBlurText={() => setLeft((x) => ({ ...x, phone: true }))} error={left.phone && reach.phoneBad ? t("form.req.phone") : undefined} action={{ icon: "copy", label: t("field.pastePhone"), onPress: paste, testID: "link-phone-paste" }} /></View>
                  <View testID="link-new-email"><TextField type="email" value={email} onChangeText={setEmail} label={t("co.email")} placeholder="client@example.com" onBlurText={() => setLeft((x) => ({ ...x, email: true }))} error={left.email && reach.emailBad ? t("sup.emailBad") : undefined} /></View>
                  <View testID="link-new-name"><TextField type="name" value={name} onChangeText={setName} label={t("mod.gutters.link.newName")} placeholder={t("mod.gutters.link.newName")} /></View>
                  <View testID="link-new-save"><Button label={t("mod.gutters.link.newSave")} disabled={!canAdd} onPress={newLead} /></View>
                </View>
                {leads.map((l) => (
                  <View key={l.id} testID={`link-lead-${l.id}`}>
                    <ListRow title={l.name} subtitle={l.address} left={<Icon name="inbox" />} onPress={() => done(relink(store, measurementId, { leadId: l.id }), l.name)} />
                  </View>
                ))}
                {!leads.length ? <NoneFound q={q} n={clientsN} other="inClients" onOther={() => setTab("clients")} testID="link-leads-none" /> : null}
              </>
            ) : (
              <>
                {/* #4428 (design review №9): what the search finds on «Заявки» stands over «＋ Новый клиент» — no client made twice */}
                {!clients.length ? <NoneFound q={q} n={leadsN} other="inLeads" onOther={() => setTab("leads")} testID="link-clients-none" /> : null}
                <View testID="link-client-new">
                  <ListRow title={q.trim() ? t("pick.newClientQ", { q: q.trim() }) : t("clients.new")} left={<Icon name="users" />} onPress={newClient} />
                </View>
                {clients.map((x) => (
                  <View key={x.c.id} testID={`link-client-${x.c.id}`}>
                    <ListRow
                      title={x.c.name}
                      // #4428: no address — what to do and the way there (rule 33): add it here (#4503: the tech too)
                      subtitle={x.places.length ? x.places.map(propertyTitle).filter(Boolean).join(" · ") || t("lead.noAddress") : t("mod.gutters.link.noPlace")}
                      lines={x.places.length ? undefined : 2}
                      left={<Icon name="user" />}
                      onPress={onClientRow(x)}
                    />
                  </View>
                ))}
              </>
            )}
          </>
        )}
      </View>
    </Sheet>
    <PropertySheet
      value={newPlace}
      onSaved={placeDone}
      onClose={() => setNewPlace(null)}
      onExited={() => {
        // closed without saving: back to this sheet, on the clients, the search as it was
        if (!placeSaved.current && away) {
          setAddFor(null);
          setAway(false);
        }
      }}
    />
    </>
  );
}

/**
 * Nothing found here (#4428, DS §13 «Ничего не нашлось по …»): when the other tab has it, «Найдено в … · N» switches to it — the
 * same `Empty` with a secondary button as the lists' «Найдено во „Все“»; no search — «Никого не нашли».
 */
function NoneFound({ q, n, other, onOther, testID }: { q: string; n: number; other: "inLeads" | "inClients"; onOther: () => void; testID: string }) {
  const { t } = useI18n();
  if (!q.trim()) return <View testID={testID}><T tone="mut">{t("mod.gutters.link.none")}</T></View>;
  const action = n > 0 ? <View testID={`${testID}-other`}><Button label={t(`mod.gutters.link.${other}`, { n })} variant="secondary" onPress={onOther} /></View> : undefined;
  return <Empty icon="search" title={t("empty.search", { q: q.trim() })} testID={testID} action={action} />;
}
