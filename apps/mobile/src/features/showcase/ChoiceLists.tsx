import { space } from "@octo/design-tokens";
import { useState } from "react";
import { View } from "react-native";
import { localUndo } from "@/data/undo";
import { useI18n } from "@/i18n";
import { ActionList, type ActionItem } from "@/ui/actionList";
import { Button } from "@/ui/controls";
import { ChoiceList } from "@/ui/choiceList";
import { Sheet } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { Card, SectionTitle } from "@/ui/surfaces";
import { SECTIONS } from "./registry";

type Who = "nobody" | "ivan" | "emily" | "carlos";
type How = "verbal" | "here" | "link";

/**
 * «Окна выбора» (DS §9в, #3388; founder «да» 02.12.2026 — #3429): ChoiceRow, ChoiceList and ActionList live — on the card and in a
 * sheet. ChoiceList: the thin check `ink` on the right, no fill. ActionList: an action done at once has no «›» (closes, toast
 * «Вернуть»); «›» only on a row that opens the next step (a page of the same sheet); the dangerous one is last, its own group, red.
 */
export function ChoiceListsSection() {
  const { t } = useI18n();
  const s = SECTIONS.find((x) => x.id === "choice-windows")!;
  const [who, setWho] = useState<Who>("ivan");
  const [how, setHow] = useState<How | null>(null);
  const [sent, setSent] = useState(false);
  const [step, setStep] = useState<string | null>(null);
  const [whoOpen, setWhoOpen] = useState(false);
  const [actOpen, setActOpen] = useState(false);
  const [page, setPage] = useState<null | "approved" | "declined">(null);
  const [why, setWhy] = useState<"price" | "other" | "later" | null>(null);
  const people = [
    { key: "nobody" as const, title: t("ds.cw.nobody") },
    { key: "ivan" as const, title: "Ivan Sokolov", subtitle: t("ds.cw.visits", { n: 2 }), avatar: "IS" },
    { key: "emily" as const, title: "Emily Park", subtitle: t("ds.cw.visits", { n: 0 }), avatar: "EP" },
    { key: "carlos" as const, title: "Carlos Ruiz", subtitle: t("ds.cw.visits", { n: 1 }), avatar: "CR" },
  ];
  const hows = [
    { key: "verbal" as const, title: t("ds.cw.howVerbal"), icon: "message" as const },
    { key: "here" as const, title: t("ds.cw.howHere"), icon: "signature" as const },
    { key: "link" as const, title: t("ds.cw.howLink"), icon: "link" as const },
  ];
  /** the status of an estimate (mockup b of #3388): the same rows on the card and in the sheet */
  const actions = (openStep: (key: string) => void): ActionItem[] => [
    {
      key: "sent",
      title: t("ds.cw.markSent"),
      icon: "send",
      done: t("ds.cw.markedSent"),
      onPress: () => {
        setSent(true);
        return localUndo(() => setSent(false));
      },
    },
    { key: "approved", title: t("ds.cw.approved"), icon: "signature", next: true, onPress: () => openStep("approved") },
    { key: "copy", title: t("ds.cw.copyLink"), icon: "link", group: 1, dim: t("ds.cw.needNet"), onPress: () => undefined },
    { key: "declined", title: t("ds.cw.declined"), icon: "close", danger: true, next: true, onPress: () => openStep("declined") },
  ];
  const whys = [
    { key: "price" as const, title: t("ds.cw.whyPrice") },
    { key: "other" as const, title: t("ds.cw.whyOther") },
    { key: "later" as const, title: t("ds.cw.whyLater") },
  ];
  const stepName = (k: string | null) => (k === "approved" ? t("ds.cw.approved") : k === "declined" ? t("ds.cw.declined") : "—");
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
      <Card>
        <T v="heading">{t("ds.cw.actTitle")}</T>
        <T v="caption" tone="mut">{t("ds.cw.actHint")}</T>
        <T v="caption" tone="mut">{t(sent ? "ds.cw.nowSent" : "ds.cw.nowDraft")}</T>
        <ActionList testID="showcase-action-list" label={t("ds.cw.actLabel")} items={actions(setStep)} />
        <View testID="showcase-action-list-step">
          <T v="caption">{t("ds.cw.step", { name: stepName(step) })}</T>
        </View>
        <Button testID="showcase-action-list-open" variant="secondary" label={t("ds.cw.openSheet")} onPress={() => setActOpen(true)} />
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
        title={page ? stepName(page) : t("ds.cw.actLabel")}
        onBack={page ? () => setPage(null) : undefined}
      >
        {page === "approved" ? (
          <ChoiceList testID="showcase-action-sheet-how" label={t("ds.cw.howLabel")} items={hows} value={how} onChange={setHow} />
        ) : page === "declined" ? (
          <ChoiceList testID="showcase-action-sheet-why" label={t("ds.cw.whyLabel")} items={whys} value={why} onChange={setWhy} />
        ) : (
          <ActionList testID="showcase-action-sheet" label={t("ds.cw.actLabel")} items={actions((k) => setPage(k === "approved" ? "approved" : "declined"))} />
        )}
      </Sheet>
    </View>
  );
}
