import { space } from "@octo/design-tokens";
import { useState } from "react";
import { View } from "react-native";
import { localUndo } from "@/data/undo";
import { useI18n } from "@/i18n";
import { ActionList, type ActionItem } from "@/ui/actionList";
import { Button, StatusChip } from "@/ui/controls";
import { ChoiceList } from "@/ui/choiceList";
import { Sheet } from "@/ui/overlays";
import { PeopleField, type PersonItem } from "@/ui/peopleField";
import { StatusMenu, type StatusMenuItem } from "@/ui/statusMenu";
import { T } from "@/ui/primitives";
import { Card, RowView, SectionTitle } from "@/ui/surfaces";
import { PhotoPicture } from "@/features/PhotoPageView";
import type { PhotoSheet } from "@/features/photoPage";
import { SECTIONS } from "./registry";

/** every mark of the client's page with a drawing (DS §19.2а), and a hollow one — what he may add himself */
const HOUSE: PhotoSheet = {
  w: 358, h: 220,
  items: [
    { t: "line", x1: 60, y1: 50, x2: 230, y2: 50, sw: 5, edge: 0.75, ink: "story2", look: "core" },
    { t: "line", x1: 230, y1: 50, x2: 230, y2: 140, sw: 5, edge: 0.75, ink: "story2", look: "core" },
    { t: "line", x1: 60, y1: 170, x2: 300, y2: 170, sw: 5, edge: 0.75, ink: "story1", look: "plain", opt: true },
    { t: "dot", x: 230, y: 50, r: 6, ink: "corner" },
    { t: "box", x: 60, y: 50, r: 6, ink: "downspout" },
    { t: "word", x: 120, y: 58, w: 40, h: 18, s: "32′", fs: 12, ink: "story2" },
    { t: "word", x: 30, y: 28, w: 28, h: 18, s: "D1", fs: 12, ink: "downspout", full: true },
    { t: "word", x: 160, y: 178, w: 40, h: 18, s: "46′", fs: 12, ink: "story1" },
  ],
};

type Who = "nobody" | "ivan" | "emily" | "carlos";

/** a team of 20 for the search demo (#3440): first names and last names to find by a part, the initials, the words' starts */
const BIG_TEAM = [
  "Ivan Sokolov", "Emily Park", "Carlos Ruiz", "José Álvarez", "Ana Torres", "Mike Chen", "Sarah Mitchell", "David Kim", "Laura Gómez", "Tom Baker",
  "Nina Petrova", "Alex Romero", "Grace Lee", "Omar Haddad", "Kate Wilson", "Luis Ortega", "Ben Carter", "Mia Russo", "Sam Patel", "Olga Ivanova",
];
const LONG_NAME = "Alexandria Montgomery-Rodríguez";
const slug = (name: string) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");

/** the lead's status in the demo (#3441): what the badge shows and what its menu offers (DS А10 table, «Лид new / replied») */
type LeadSt = "new" | "replied";

/**
 * «Окна выбора» (DS §9в, #3388; founder «да» 02.12.2026 — #3429): ChoiceRow, ChoiceList and ActionList live — on the card and in a
 * sheet. ChoiceList: the thin check `ink` on the right, no fill. ActionList: an action done at once has no «›» (closes, toast
 * «Вернуть»); «›» only on a row that opens the next step (a page of the same sheet, or a separate screen); the dangerous one is last,
 * its own group, red; a pale row shows its reason up front.
 */
export function ChoiceListsSection() {
  const { t } = useI18n();
  const s = SECTIONS.find((x) => x.id === "choice-windows")!;
  const [who, setWho] = useState<Who>("ivan");
  const [drawingPage, setDrawingPage] = useState<"none" | "scheme">("scheme");
  const [sent, setSent] = useState(false);
  const [step, setStep] = useState<string | null>(null);
  const [whoOpen, setWhoOpen] = useState(false);
  const [actOpen, setActOpen] = useState(false);
  const [page, setPage] = useState<null | "approved" | "declined">(null);
  const [why, setWhy] = useState<"price" | "other" | "later" | null>(null);
  const [small, setSmall] = useState<string | null>("ivan-sokolov");
  const [big, setBig] = useState<string | null>(null);
  const [crew, setCrew] = useState<string[]>(["ivan-sokolov"]);
  const [whose, setWhose] = useState<string | null>(null);
  const [lead, setLead] = useState<LeadSt>("new");
  const [leadStep, setLeadStep] = useState<string | null>(null);
  const team = (names: string[]): PersonItem<string>[] => names.map((name, i) => ({ key: slug(name), name, subtitle: t("ds.cw.visits", { n: i % 3 }) }));
  // a long name too: in the field it gives way with «…», never pushes the arrow out (#3539 review)
  const smallTeam = team([...BIG_TEAM.slice(0, 3), LONG_NAME]);
  const bigTeam = team(BIG_TEAM);
  /** the lead's transitions (DS А10): «на связи» only from «Новый»; the main step «Записать на оценку» is the ActionBar's, not here */
  const leadItems: StatusMenuItem[] = [
    ...(lead === "new"
      ? [
          {
            key: "replied",
            title: t("ds.cw.markReplied"),
            icon: "chat" as const,
            done: t("ds.cw.statusDone", { name: t("ds.cw.ldReplied") }),
            onPress: () => {
              setLead("replied");
              return localUndo(() => setLead("new"));
            },
          },
        ]
      : []),
    { key: "client", title: t("ds.cw.makeClient"), icon: "userCheck", next: true, onPress: () => setLeadStep(t("ds.cw.makeClient")) },
    { key: "snooze", title: t("ds.cw.snooze"), icon: "clock", next: true, onPress: () => setLeadStep(t("ds.cw.snooze")) },
    { key: "close", title: t("ds.cw.closeLead"), icon: "close", next: true, onPress: () => setLeadStep(t("ds.cw.closeLead")) },
  ];
  const people = [
    // mockup G of #3388: «Не назначать» first, its icon at the avatar's size
    { key: "nobody" as const, title: t("ds.cw.nobody"), icon: "minusCircle" as const, iconLarge: true },
    { key: "ivan" as const, title: "Ivan Sokolov", subtitle: t("ds.cw.visits", { n: 2 }), avatar: "IS" },
    { key: "emily" as const, title: "Emily Park", subtitle: t("ds.cw.visits", { n: 0 }), avatar: "EP" },
    { key: "carlos" as const, title: "Carlos Ruiz", subtitle: t("ds.cw.visits", { n: 1 }), avatar: "CR" },
  ];
  /** the status of an estimate (mockup B of #3388): the same rows on the card and in the sheet */
  const actions = (openStep: (key: string) => void): ActionItem[] => [
    {
      key: "sent",
      title: t("ds.cw.markSent"),
      subtitle: t("ds.cw.markSentSub"),
      icon: "send",
      done: t("ds.cw.markedSent"),
      onPress: () => {
        setSent(true);
        return localUndo(() => setSent(false));
      },
    },
    { key: "approved", title: t("ds.cw.approved"), icon: "userCheck", next: true, onPress: () => openStep("approved") },
    { key: "copy", title: t("ds.cw.copyLink"), icon: "link", group: 1, dim: t("ds.cw.needNet"), onPress: () => undefined },
    { key: "declined", title: t("ds.cw.declined"), icon: "bad", danger: true, next: true, risk: t("ds.cw.declinedRisk"), onPress: () => openStep("declined") },
  ];
  /** «Как клиент согласился» (mockup C / D): done at once — no «›»; the signature is a separate screen — «›», the sheet closes first */
  const hows: ActionItem[] = [
    { key: "verbal", title: t("ds.cw.howVerbal"), icon: "message", done: t("ds.cw.verbalDone"), onPress: () => localUndo(() => undefined) },
    { key: "here", title: t("ds.cw.howHere"), icon: "signature", next: true, screen: true, onPress: () => setStep("signature") },
    { key: "link", title: t("ds.cw.howLink"), icon: "link", done: t("ds.cw.linkDone"), onPress: () => undefined },
  ];
  const whys = [
    { key: "price" as const, title: t("ds.cw.whyPrice") },
    { key: "other" as const, title: t("ds.cw.whyOther") },
    { key: "later" as const, title: t("ds.cw.whyLater") },
  ];
  const stepName = (k: string | null) =>
    k === "approved" ? t("ds.cw.approved") : k === "declined" ? t("ds.cw.declined") : k === "signature" ? t("ds.cw.signature") : "—";
  // «Сейчас · ◌ Черновик» (mockup B): the status as its icon + word, under the title
  const now = (id: string) => (
    <View testID={id}>
    <RowView gap={space[2]}>
      <T v="caption" tone="mut">{t("ds.cw.now")}</T>
      {sent ? <StatusChip status="info" soft label={t("ds.cw.stSent")} /> : <StatusChip status="neutral" soft draft label={t("ds.cw.stDraft")} />}
    </RowView>
    </View>
  );
  return (
    <View testID="showcase-choice-windows" style={{ gap: space[3] }}>
      <SectionTitle title={`${t(s.title)} · ${s.ds}`} />
      <Card>
        <T v="heading">{t("ds.cw.listTitle")}</T>
        <T v="caption" tone="mut">{t("ds.cw.listHint")}</T>
        <ChoiceList testID="showcase-choice-list" label={t("ds.cw.whoLabel")} items={people} value={who} onChange={setWho} />
        <View testID="showcase-choice-list-picked">
          <T v="caption">{t("ds.cw.picked", { name: people.find((p) => p.key === who)?.title ?? "—" })}</T>
        </View>
        <Button testID="showcase-choice-list-open" variant="secondary" label={t("ds.cw.openSheet")} onPress={() => setWhoOpen(true)} />
      </Card>
      {/* #5555 (DS §19.2а): a choice of how a thing looks — the picture of what is chosen stands under the list */}
      <View testID="showcase-choice-drawing"><Card>
        <T v="heading">{t("dp5576.title")}</T>
        <ChoiceList testID="showcase-choice-drawing-list" label={t("dp5576.title")} items={(["none", "scheme"] as const).map((k) => ({ key: k, title: t(`dp5576.${k}`), subtitle: t(`dp5576.${k}Sub`) }))} value={drawingPage} onChange={setDrawingPage} />
        {drawingPage === "scheme" ? <PhotoPicture small sheet={HOUSE} label={t("dp5576.scheme")} width={HOUSE.w} /> : null}
      </Card></View>
      <Card>
        <T v="heading">{t("ds.cw.actTitle")}</T>
        <T v="caption" tone="mut">{t("ds.cw.actHint")}</T>
        {now("showcase-action-list-now")}
        <ActionList testID="showcase-action-list" label={t("ds.cw.actLabel")} items={actions(setStep)} />
        <View testID="showcase-action-list-step">
          <T v="caption">{t("ds.cw.step", { name: stepName(step) })}</T>
        </View>
        <Button testID="showcase-action-list-open" variant="secondary" label={t("ds.cw.openSheet")} onPress={() => setActOpen(true)} />
      </Card>
      <Card>
        <T v="heading">{t("ds.cw.peopleTitle")}</T>
        <T v="caption" tone="mut">{t("ds.cw.peopleHint")}</T>
        <T v="caption" tone="mut">{t("ds.cw.crewSmall")}</T>
        <PeopleField testID="showcase-people-small" label={t("ds.cw.who")} people={smallTeam} none={t("ds.cw.nobody")} me="ivan-sokolov" value={small} onChange={setSmall} />
        <T v="caption" tone="mut">{t("ds.cw.crewBig")}</T>
        <PeopleField testID="showcase-people-big" label={t("ds.cw.whoLabel")} people={bigTeam} none={t("ds.cw.nobody")} me="ivan-sokolov" value={big} onChange={setBig} />
        <T v="caption" tone="mut">{t("ds.cw.crewMany")}</T>
        <PeopleField multiple testID="showcase-people-crew" label={t("ds.cw.crew")} people={bigTeam} me="ivan-sokolov" value={crew} onChange={setCrew} />
        {/* #3940: the «none» row is not always «Не назначать» — the event form's «Вся компания» (`noneIcon="users"`) */}
        <T v="caption" tone="mut">{t("ds.cw.whoAll")}</T>
        <PeopleField testID="showcase-people-all" label={t("ds.cw.who")} people={smallTeam} none={t("plan5.company")} noneIcon="users" value={whose} onChange={setWhose} />
      </Card>
      <Card>
        <T v="heading">{t("ds.cw.statusTitle")}</T>
        <T v="caption" tone="mut">{t("ds.cw.statusHint")}</T>
        <StatusMenu
          testID="showcase-status-menu"
          title={t("ds.cw.leadStatus")}
          status={lead === "new" ? "info" : "neutral"}
          label={lead === "new" ? t("ds.cw.ldNew") : t("ds.cw.ldReplied")}
          since={t("ds.cw.since", { date: "Nov 28" })}
          items={leadItems}
        />
        <View testID="showcase-status-step">
          <T v="caption">{t("ds.cw.step", { name: leadStep ?? "—" })}</T>
        </View>
        <T v="caption" tone="mut">{t("ds.cw.mainStep")}</T>
        <T v="caption" tone="mut">{t("ds.cw.offlineHint")}</T>
        <StatusMenu
          testID="showcase-status-offline"
          title={t("ds.cw.leadStatus")}
          status="info"
          label={t("ds.cw.ldNew")}
          since={t("ds.cw.since", { date: "Nov 28" })}
          items={leadItems.map((it) => (it.key === "client" ? { ...it, dim: t("ds.cw.needNet") } : it))}
        />
        <StatusMenu testID="showcase-status-won" title={t("ds.cw.leadStatus")} status="ok" label={t("ds.cw.ldWon")} items={[]} />
        <T v="caption" tone="mut">{t("ds.cw.wonHint")}</T>
      </Card>
      <Sheet visible={whoOpen} onClose={() => setWhoOpen(false)} title={t("ds.cw.whoLabel")}>
        <ChoiceList testID="showcase-choice-sheet" label={t("ds.cw.whoLabel")} items={people} value={who} onChange={setWho} closeOnPick />
      </Sheet>
      <Sheet
        visible={actOpen}
        onClose={() => {
          setActOpen(false);
          setPage(null);
        }}
        title={page === "approved" ? t("ds.cw.howLabel") : page === "declined" ? t("ds.cw.whyLabel") : t("ds.cw.actLabel")}
        onBack={page ? () => setPage(null) : undefined}
      >
        {page === "approved" ? (
          <ActionList testID="showcase-action-sheet-how" label={t("ds.cw.howLabel")} items={hows} />
        ) : page === "declined" ? (
          <ChoiceList testID="showcase-action-sheet-why" label={t("ds.cw.whyLabel")} items={whys} value={why} onChange={setWhy} />
        ) : (
          <View style={{ gap: space[3] }}>
            {now("showcase-action-sheet-now")}
            <ActionList testID="showcase-action-sheet" label={t("ds.cw.actLabel")} items={actions((k) => setPage(k === "approved" ? "approved" : "declined"))} />
          </View>
        )}
      </Sheet>
    </View>
  );
}
