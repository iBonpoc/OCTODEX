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
import { phoneKey } from "@/features/leads";
import { propertyHead, propertyTitle } from "@/features/properties";
import { Button, Segmented, TextField } from "@/ui/controls";
import { formatPhoneUS } from "@/ui/inputFormat";
import { Icon, T } from "@/ui/primitives";
import { Sheet, useToast } from "@/ui/overlays";
import { ListRow } from "@/ui/surfaces";
import { linkChoices, relink, undoAll } from "../data";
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
export function LinkSheet({ visible, onClose, measurementId, onLinked, start = "leads" }: { visible: boolean; onClose: () => void; measurementId: string; onLinked?: (undo: GuardedUndo | null, who: string) => void; /** #4364 PR-В: «Выбрать клиента» opens on the clients */ start?: Tab }) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>(start);
  const [q, setQ] = useState("");
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [client, setClient] = useState<{ c: Customer; places: Property[] } | null>(null);
  const { leads, clients } = linkChoices(store.db, q);
  // the call the contractor is on: the number pasted by an icon inside the field (DS §11 п.18, #1453; as «Новый лид»)
  const paste = async () => {
    const s = await Clipboard.getStringAsync().catch(() => "");
    if (s) setPhone(formatPhoneUS(s));
  };
  const reset = () => {
    setTab(start);
    setClient(null);
    setQ("");
    setPhone("");
    setName("");
  };
  const done = (undo: GuardedUndo | null, who: string) => {
    reset();
    onClose();
    if (onLinked) onLinked(undo, who);
    else toast.show(t("mod.gutters.link.done", { who }), undo ?? undefined);
  };
  const toPlace = (c: Customer, p: Property) => done(relink(store, measurementId, { propertyId: p.id }), `${c.name} · ${propertyTitle(p)}`);
  const close = () => {
    reset();
    onClose();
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, measurementId]);
  /** «＋ Новый клиент» (#4364, as in the estimate's client sheet #2887): the form over this screen with what was typed in the search */
  const newClient = () => {
    const typed = q.trim();
    asked.current = true;
    close();
    router.push(`/client/edit?for=${encodeURIComponent(linkHandoffKey(measurementId))}${typed ? `&name=${encodeURIComponent(typed)}` : ""}`);
  };
  // not for the tech: no client form for him (as the estimate's sheet)
  const mayNewClient = store.role !== "tech";
  // a new lead by its phone (founder: «создать новый лид — можно ввести телефон»); the name is the phone if none
  const phoneOk = phoneKey(phone).length === 10;
  const newLead = () => {
    const source = store.db.sources.find((s) => s.active)?.id ?? "";
    const who = name.trim() || phone.trim();
    const r = store.addLead({ name: who, phone: phone.trim(), city: "", sourceId: source, message: "", service: undefined });
    const linked = relink(store, measurementId, { leadId: r.id });
    // the lead and the measurement's link to it: both or neither (#1244, DS §15.2)
    done(undoAll(store, [r.undo, linked]), who);
  };
  return (
    <Sheet visible={visible} onClose={close} title={t(start === "clients" ? "mod.gutters.view.pickTitle" : "mod.gutters.link.title")}>
      <View testID="link-sheet" style={{ gap: space[2] }}>
        {client ? (
          <View testID="link-places">
            <T v="caption" tone="mut">{t("mod.gutters.link.pickPlace", { name: client.c.name })}</T>
            {client.places.map((p) => (
              <View key={p.id} testID={`link-place-${p.id}`}>
                <ListRow {...propertyHead(p)} left={<Icon name="property" />} onPress={() => toPlace(client.c, p)} />
              </View>
            ))}
          </View>
        ) : (
          <>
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
                  <View testID="link-new-phone"><TextField type="phone" value={phone} onChangeText={setPhone} label={t("mod.gutters.link.newPhone")} placeholder="(555) 555-0100" action={{ icon: "copy", label: t("field.pastePhone"), onPress: paste, testID: "link-phone-paste" }} /></View>
                  <View testID="link-new-name"><TextField type="name" value={name} onChangeText={setName} label={t("mod.gutters.link.newName")} placeholder={t("mod.gutters.link.newName")} /></View>
                  <View testID="link-new-save"><Button label={t("mod.gutters.link.newSave")} size="sm" disabled={!phoneOk} onPress={newLead} /></View>
                </View>
                {leads.map((l) => (
                  <View key={l.id} testID={`link-lead-${l.id}`}>
                    <ListRow title={l.name} subtitle={l.address} left={<Icon name="inbox" />} onPress={() => done(relink(store, measurementId, { leadId: l.id }), l.name)} />
                  </View>
                ))}
                {!leads.length ? <T tone="mut">{t("mod.gutters.link.none")}</T> : null}
              </>
            ) : (
              <>
                {mayNewClient ? (
                  <View testID="link-client-new">
                    <ListRow title={q.trim() ? t("pick.newClientQ", { q: q.trim() }) : t("clients.new")} left={<Icon name="users" />} onPress={newClient} />
                  </View>
                ) : null}
                {clients.map((x) => (
                  <View key={x.c.id} testID={`link-client-${x.c.id}`}>
                    <ListRow
                      title={x.c.name}
                      subtitle={x.places.length ? x.places.map(propertyTitle).join(" · ") : t("mod.gutters.link.noPlace")}
                      left={<Icon name="user" />}
                      onPress={x.places.length === 1 ? () => toPlace(x.c, x.places[0]!) : x.places.length > 1 ? () => setClient(x) : undefined}
                    />
                  </View>
                ))}
                {!clients.length ? <T tone="mut">{t("mod.gutters.link.none")}</T> : null}
              </>
            )}
          </>
        )}
      </View>
    </Sheet>
  );
}
