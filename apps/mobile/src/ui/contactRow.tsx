import { Platform } from "react-native";
import { font } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { useFontScale } from "./fontScale";
import { GroupRow, ListGroup } from "./groupedList";
import { openContact } from "./listCard";
import type { Contact, ContactAction, OS } from "./listCardLayout";
import type { IconAction } from "./templates/types";
import { contactPress, contactRowActions, contactStreet, type ContactRowKind } from "./contactRowRule";

/**
 * ContactRow — part 3 of the one head of every object screen (DS §12.13, #4015): the person as one row in its own card — initials,
 * the name (or the phone, when the name is already the screen's big title) and a quiet line (the address), «›» — the tap opens the
 * person (client / lead); on the right the ways to reach them as round icons 36 with the zone 44, in the one order call · SMS · route
 * (`contactRowActions`). Replaces «Open client ›» and the loose call/SMS circles. Built from `ListGroup` + `GroupRow`: nothing of its own.
 * testIDs: `<testID>` (the row), `<testID>-call`, `-sms`, `-map`, `-add-phone`.
 */
export function ContactRow({
  title,
  subtitle,
  city,
  initials,
  contact,
  kind,
  route,
  mail,
  onOpen,
  link,
  onAddPhone,
  onContact,
  testID,
}: {
  title: string;
  subtitle?: string;
  /** the town stays after the street (#5571: a draft of an estimate, the only place of its address); else the street alone (#4141) */
  city?: boolean;
  initials?: string;
  contact: Contact;
  kind: ContactRowKind;
  /** #4259: the route circle stands whenever there is an address; `false` — a screen with no place */
  route?: boolean;
  /** #4259 PR6: no phone — the mail circle stands (the lead) */
  mail?: boolean;
  /** the row opens the person */
  onOpen?: () => void;
  /** the row says where its press goes («Карточка клиента», the estimate, #5571) */
  link?: string;
  /** a person with no phone: the quiet «Добавить телефон» circle */
  onAddPhone?: () => void;
  /** the screen writes the contact down and opens it itself (a job: the call's outcome, the SMS sheet); without it — the phone's own app */
  onContact?: (a: ContactAction) => void;
  testID: string;
}) {
  const { t } = useI18n();
  const fontScale = useFontScale();
  const { actions, addPhone } = contactRowActions(contact, Platform.OS as OS, { kind, route, mail });
  const word = { call: t("client.call"), sms: t("cc.sms"), map: t("client.route"), email: t("cl6.writeMail") } as const;
  const icons: IconAction[] = actions.map((a) => ({
    icon: a.kind === "map" ? "route" : a.icon,
    a11y: `${word[a.kind]}: ${a.value}`,
    onPress: () => contactPress(a, openContact, onContact),
    testID: `${testID}-${a.kind}`,
  }));
  if (addPhone && onAddPhone) icons.unshift({ icon: "phone", a11y: t("cw4.addPhone"), onPress: onAddPhone, testID: `${testID}-add-phone` });
  return (
    <ListGroup>
      <GroupRow
        testID={testID}
        title={title}
        subtitle={city ? subtitle : contactStreet(subtitle)}
        // #4141: the street is never cut — a long one (or a job's row beside three circles at 1280) takes a second line, never a third;
        // the name stays one line: 3 lines at most (DS §8 «имя 1 + подзаголовок 2»)
        subtitleLines={2}
        // #4639 (DS §4.3 «имена не обрезаются»): big system text — the name takes a second line, the circles leave it too little
        nameWhole={fontScale >= font.fitLinesLargeFrom}
        lead={initials ? { initials } : { icon: "user" }}
        onPress={onOpen}
        chevron={!!onOpen && !icons.length}
        actions={icons}
        lines={link && onOpen ? [{ text: link, link: true }] : undefined}
      />
    </ListGroup>
  );
}
