/**
 * ObjectFold — the one «⌄» panel of every object screen (#4259, DS §12.13.0 «Что в «⌄»»; rule `./rule.ts`). Groups of the one list
 * (`ListGroup` + `GroupRow`, as the client's panel — the pattern for all): Контакты · Адреса · Связано · Сведения. Nothing of its own.
 * testIDs: `<testID>`, `<testID>-people|places|links|facts`, `<testID>-phone-<i>` (+`-call`, `-sms`), `<testID>-mail`,
 * `<testID>-person-<id>`, `<testID>-place-<id>` (+`-route`), `<testID>-mail-send`. #4283: no icon on the left of the phones, the mail
 * and the places (the phone's kind is the line under it, the action is the circle on the right — never the same picture twice);
 * initials only for another person; the hairlines start at the text (`inset` 16), not past an icon that is gone, «Связано» — `related-line`, `related-<kind>`.
 */
import { useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Platform, View } from "react-native";
import { space } from "@octo/design-tokens";
import type { Person } from "@/data/types";
import { useStore } from "@/data/store";
import { RelatedBlock } from "@/features/RelatedBlock";
import type { RelatedKind, RelatedOf } from "@/features/related";
import { hasRelatedRows } from "@/features/relatedRows";
import { useI18n, type DictKey } from "@/i18n";
import { GroupHead, GroupRow, ListGroup } from "@/ui/groupedList";
import { openContact } from "@/ui/listCard";
import { Menu } from "@/ui/overlays";
import { contactActions, type ContactAction, type OS } from "@/ui/listCardLayout";
import { foldGroups, foldPeople } from "./rule";

const PHONE_KEY: Record<string, DictKey> = { mobile: "phone.mobile", home: "phone.home", work: "phone.work", other: "phone.other" };
const initials = (n: string) => n.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join("").toUpperCase();

/** `addr` empty — «no address yet»: no route circle; the row is there to be pressed (`onPlace`) */
export type FoldPlace = { id: string; title: string; sub?: string; addr: string };

export function ObjectFold({
  people,
  name,
  places = [],
  related,
  facts,
  factsHead = true,
  onContact,
  onMail,
  peopleTitle,
  placesTitle,
  onAdd,
  plainPeople,
  onPlace,
  onEditPeople,
  testID,
}: {
  /** #5105 (the lead): a press on a phone, the mail or a person opens the people's sheet */
  onEditPeople?: () => void;
  /** #5105 (the lead): a press on an address opens it for editing */
  onPlace?: (id: string) => void;
  /** #5105 (the job): «Контакты · 2», «Адрес» in place of the common words */
  peopleTitle?: string;
  placesTitle?: string;
  /** #5105 (DS §12.2а): another person without the initials' circle — the number stays whole */
  plainPeople?: boolean;
  /** #5105: «＋ Добавить» — a phone, a mail or a person of the client, by the client card's own form */
  onAdd?: (what: "phone" | "email" | "person") => void;
  /** the client's (or the lead's) people — `peopleOf` / `leadPeopleOf` */
  people: Person[];
  /** the name to say when a person has none */
  name: string;
  places?: FoldPlace[];
  /** «Связано»: client → lead → estimate → job → invoice (`RelatedBlock`, its testIDs `related-<kind>`); `hide` — the object itself */
  related?: { of: RelatedOf; hide?: RelatedKind[] };
  /** the kind's facts — whole groups of the screen (`ListGroup` of rows, or its card: «Действует до», «Тип работы · Метки»…) */
  facts?: ReactNode;
  /** `false` — the window is called «Сведения» itself: no second one inside (#5571) */
  factsHead?: boolean;
  /** the screen writes the contact down (a job: the call's outcome on that person, the SMS to that person) — else the phone's own
   *  app; `personId` — whose row was pressed (its own number is `a.value`); the mail and the route always open the phone's own app */
  onContact?: (a: ContactAction, personId?: string) => void;
  /** the screen writes the mail down (a lead: «написал» moves its turn) — else the phone's own mail app; `url` — the mailto */
  onMail?: (url: string) => void;
  testID: string;
}) {
  const { t } = useI18n();
  const { db, role } = useStore();
  // #4450: the modules' rows count too — an estimate without a lead and a job still shows its «Чертёж» in «Связано»
  const hasLinks = !!related && hasRelatedRows(db, related.of, role, related.hide);
  const os = Platform.OS as OS;
  const p = foldPeople(people, name);
  const open = (a: ContactAction | undefined, personId?: string) => a && (onContact && (a.kind === "call" || a.kind === "sms") ? onContact(a, personId) : openContact(a));
  const ways = (phone: string) => contactActions({ phone }, os);
  const addRef = useRef<ComponentRef<typeof View>>(null);
  const [addAt, setAddAt] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const groups = foldGroups({ people: p.phones.length > 0 || !!p.email || p.others.length > 0 || !!onAdd, places: places.length > 0, links: hasLinks, facts: !!facts });
  if (!groups.length) return null;
  return (
    <View testID={testID} style={{ gap: space[3] }}>
      {onAdd ? (
        <Menu<"phone" | "email" | "person">
          visible={!!addAt}
          anchor={addAt}
          title={t("c5105.add")}
          items={[
            { key: "phone", label: t("co.phone"), icon: "phone" },
            { key: "email", label: t("co.email"), icon: "mail" },
            { key: "person", label: t("c5105.person"), icon: "users" },
          ]}
          onSelect={onAdd}
          onClose={() => setAddAt(null)}
        />
      ) : null}
      {groups.includes("people") ? (
        <ListGroup title={peopleTitle ?? t("proto.client.contacts")} testID={`${testID}-people`} inset={space[4]}>
          {p.phones.map((ph, i) => {
            const w = ways(ph.number);
            return (
              <GroupRow
                key={ph.key}
                testID={`${testID}-phone-${i}`}
                title={ph.number}
                subtitle={t(PHONE_KEY[ph.label] ?? "phone.other")}
                onPress={onEditPeople}
                actions={[
                  { icon: "phone", a11y: `${t("client.call")} ${ph.who}: ${ph.number}`, testID: `${testID}-phone-${i}-call`, onPress: () => open(w.find((a) => a.kind === "call"), ph.personId) },
                  ...(ph.sms ? [{ icon: "sms" as const, a11y: `${t("cc.sms")} ${ph.who}: ${ph.number}`, testID: `${testID}-phone-${i}-sms`, onPress: () => open(w.find((a) => a.kind === "sms"), ph.personId) }] : []),
                ]}
              />
            );
          })}
          {p.email ? (
            <GroupRow
              testID={`${testID}-mail`}
              title={p.email}
              subtitle={t("co.email")}
              onPress={onEditPeople}
              // #4283 (design review): the mail as the client's panel — its circle on the right, the same action as the phones'
              actions={[{ icon: "mail", a11y: `${t("cl6.writeMail")}: ${p.email}`, testID: `${testID}-mail-send`, onPress: () => { const m = contactActions({ email: p.email }, os).find((a) => a.kind === "email"); if (m && onMail) onMail(m.url); else open(m); } }]}
            />
          ) : null}
          {p.others.map((o) => {
            const ph = o.phones[0];
            return (
              <GroupRow
                key={o.key}
                testID={`${testID}-person-${o.key}`}
                lead={plainPeople ? undefined : { initials: initials(o.name) }}
                title={o.name}
                subtitle={[t(`person.role.${o.role}` as DictKey), ph?.number].filter(Boolean).join(" · ")}
                onPress={onEditPeople}
                subtitleLines={2}
                // #4283 (design review): another person's mobile gets the SMS circle too — as in the client's panel
                actions={ph ? [
                  { icon: "phone", a11y: `${t("client.call")} ${o.name}: ${ph.number}`, testID: `${testID}-person-${o.key}-call`, onPress: () => open(ways(ph.number).find((a) => a.kind === "call"), ph.personId) },
                  ...(ph.sms ? [{ icon: "sms" as const, a11y: `${t("cc.sms")} ${o.name}: ${ph.number}`, testID: `${testID}-person-${o.key}-sms`, onPress: () => open(ways(ph.number).find((a) => a.kind === "sms"), ph.personId) }] : []),
                ] : []}
              />
            );
          })}
          {onAdd ? (
            <View ref={addRef} collapsable={false}>
              <GroupRow compact testID={`${testID}-add`} lead={{ icon: "plus" }} title={t("c5105.add")} onPress={() => addRef.current?.measureInWindow((x: number, y: number, w: number, h: number) => setAddAt({ x, y, w, h }))} />
            </View>
          ) : null}
        </ListGroup>
      ) : null}
      {groups.includes("places") ? (
        <ListGroup title={placesTitle ?? t("proto.client.addresses")} testID={`${testID}-places`} inset={space[4]}>
          {places.map((pl) => (
            <GroupRow
              key={pl.id}
              testID={`${testID}-place-${pl.id}`}
              title={pl.title}
              subtitle={pl.sub}
              subtitleLines={2}
              onPress={onPlace ? () => onPlace(pl.id) : undefined}
              actions={!pl.addr ? [] : [{ icon: "route", a11y: `${t("client.route")}: ${pl.addr}`, testID: `${testID}-place-${pl.id}-route`, onPress: () => open(contactActions({ addr: pl.addr }, os).find((a) => a.kind === "map")) }]}
            />
          ))}
        </ListGroup>
      ) : null}
      {groups.includes("links") && related ? <RelatedBlock of={related.of} hide={related.hide} ordered /> : null}
      {groups.includes("facts") ? (
        // the kind's facts come whole from the screen (a group of rows, or a card of its own rows — the job's type, tags, direction)
        <View testID={`${testID}-facts`} style={{ gap: space[2] }}>
          {factsHead ? <GroupHead title={t("proto.client.facts")} /> : null}
          {facts}
        </View>
      ) : null}
    </View>
  );
}
