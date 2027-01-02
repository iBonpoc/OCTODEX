import { Fragment, type ReactNode } from "react";
import { ScrollView } from "react-native";
import { router } from "expo-router";
import { useStore } from "@/data/store";
import { useI18n, type DictKey } from "@/i18n";
import { relatedOf, type RelatedKind, type RelatedOf } from "@/features/related";
import { Button } from "@/ui/controls";
import { T, type IconKey } from "@/ui/primitives";
import { RowView } from "@/ui/surfaces";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { relatedModuleRows } from "@/features/relatedRows";
import { useModulePress } from "@/modules/ModulePlaces";

const WORD: Record<RelatedKind, DictKey> = {
  lead: "job3.rel.lead",
  customer: "job3.rel.customer",
  property: "job3.rel.property",
  estimate: "job3.rel.estimate",
  job: "job3.rel.job",
  invoice: "job3.rel.invoice",
};
/** the client and the property are known by their icon and name — the word is only for the screen reader (founder 16.11, #1844) */
const NAMED: RelatedKind[] = ["customer", "property"];
const ICON: Record<RelatedKind, IconKey> = { lead: "inbox", customer: "user", property: "property", estimate: "invoice", job: "wrench", invoice: "dollar" };

/** #4259: the order of «Связано» in an object's «⌄» — the chain client → lead → estimate → job → invoice (the place by its client) */
export const RELATED_ORDER: RelatedKind[] = ["customer", "property", "lead", "estimate", "job", "invoice"];

/** the links as rows of a card of the screen's own (the estimate's «Замер и направление», #5571) and what a press of a module's row opens (outside the card) */
export function useRelatedRows({ of, hide = [], ordered }: { of: RelatedOf; hide?: RelatedKind[]; ordered?: boolean }): { rows: ReactNode[]; ui: ReactNode } {
  const { db, role } = useStore();
  const { t } = useI18n();
  const all = relatedOf(db, of, role).filter((l) => !hide.includes(l.kind));
  const links = ordered ? [...all].sort((a, b) => RELATED_ORDER.indexOf(a.kind) - RELATED_ORDER.indexOf(b.kind)) : all;
  const mods = relatedModuleRows(db, of, role);
  const { press, ui } = useModulePress(mods);
  const at = links.reduce((n, l, i) => (BEFORE_ESTIMATE.has(l.kind) ? i + 1 : n), 0);
  const row = (l: (typeof links)[number]) => <GroupRow key={l.kind} testID={`related-${l.kind}`} title={t(WORD[l.kind])} subtitle={l.text || undefined} lead={{ icon: ICON[l.kind] }} onPress={() => router.push(l.href as never)} />;
  return { rows: [...links.slice(0, at).map(row), ...mods.map((a) => <GroupRow key={`${a.module}-${a.id}`} testID={`related-module-${a.module}-${a.id}`} title={t(a.labelKey)} lead={{ icon: a.icon }} onPress={() => press(a)} />), ...links.slice(at).map(row)], ui };
}

/** the chain before the estimate: a module's rows stand right after the last of these */
const BEFORE_ESTIMATE = new Set<RelatedKind>(["customer", "property", "lead"]);

/**
 * «Связано» (13 §2.7): a group «Связано» of rows «Работа JOB-0012 ›», «Smith ›», «12 Oak St ›», and the one thing it lacks, if the
 * screen names it (`action`). Rows, not chip-buttons: DS §7.5 and rule 12 (founder 27.11.2026, #3064: no column or canvas of
 * buttons; founder 21.11, #2350: «не делать полотна с кнопками»). `line` — the quiet form under a block (a visit's notes): small words with their
 * icons, «·» between them, no plates; `hide` — what the screen already shows (its header names the client and the address:
 * «одна и та же информация на экране — один раз»). Nothing to show → nothing.
 */
export function RelatedBlock({
  of,
  action,
  line,
  hide = [],
  ordered,
}: {
  of: RelatedOf;
  /** #4259 (DS §12.13.0 «Что в «⌄»»): the one order client → property → lead → estimate → job → invoice (the object's «⌄») */
  ordered?: boolean;
  action?: { label: string; onPress: () => void; testID: string };
  line?: boolean;
  hide?: RelatedKind[];
}) {
  const { db, role } = useStore();
  const { t } = useI18n();
  const all = relatedOf(db, of, role).filter((l) => !hide.includes(l.kind));
  const links = ordered ? [...all].sort((a, b) => RELATED_ORDER.indexOf(a.kind) - RELATED_ORDER.indexOf(b.kind)) : all;
  // #4435 (DS §12.2а п.7): the measurement is in the chain lead → measurement → estimate; the core knows no trade — a module's
  // place `estimate` names it (its word and icon), the same action as the estimate's row
  const mods = relatedModuleRows(db, of, role);
  const { press, ui } = useModulePress(mods);
  if (!links.length && !mods.length && !action) return null;
  const parts = links.map((l) => {
    const label = [t(WORD[l.kind]), l.text].filter(Boolean).join(" ");
    return { l, label, shown: NAMED.includes(l.kind) && l.text ? l.text : label, go: () => router.push(l.href as never) };
  });
  // where the module's rows stand: right after the last of client · address · lead (the chain before the estimate)
  const modsAt = parts.reduce((n, p, i) => (BEFORE_ESTIMATE.has(p.l.kind) ? i + 1 : n), 0);
  const modRows = mods.map((a) => (
    <GroupRow key={`${a.module}-${a.id}`} testID={`related-module-${a.module}-${a.id}`} title={t(a.labelKey)} lead={{ icon: a.icon }} chevron onPress={() => press(a)} />
  ));
  // DS §7.5 / rule 12 (#3065): the parents are rows «›» of one group «Связано», not a line of chip-buttons
  if (!line)
    return (
      <>
      <ListGroup title={t("job3.rel.title")} testID="related-line">
        {/* the module's rows after the lead (or the client · address), before the estimate's job and invoice — one flat list: every
            child of ListGroup is a row of its own */}
        {[
          ...parts.slice(0, modsAt).map(({ l, shown, go }) => <GroupRow key={l.kind} testID={`related-${l.kind}`} title={shown} lead={{ icon: ICON[l.kind] }} chevron onPress={go} />),
          ...modRows,
          ...parts.slice(modsAt).map(({ l, shown, go }) => <GroupRow key={l.kind} testID={`related-${l.kind}`} title={shown} lead={{ icon: ICON[l.kind] }} chevron onPress={go} />),
        ]}
        {/* what is missing here, named in reach of the thumb (#1664) */}
        {action ? <GroupRow key="action" testID={action.testID} title={action.label} lead={{ icon: "plus" }} chevron onPress={action.onPress} /> : null}
      </ListGroup>
      {/* the choice sheet of a module's row — outside the group: every child of ListGroup is drawn as a row (code review) */}
      {ui}
      </>
    );
  // the quiet line under a block (a visit's notes): small words with their icons, «·» between them, no plates (no module's rows here)
  if (!links.length && !action) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} testID="related-line">
      <RowView style={{ flexWrap: "nowrap", alignItems: "center" }}>
        {parts.map(({ l, label, shown, go }, i) => (
          <Fragment key={l.kind}>
            {i > 0 ? (
              <T v="caption" tone="mut">
                ·
              </T>
            ) : null}
            <Button testID={`related-${l.kind}`} label={shown} icon={ICON[l.kind]} size="sm" variant="ghost" accessibilityLabel={`${t("job3.rel.title")}: ${label}`} onPress={go} />
          </Fragment>
        ))}
        {action ? <Button testID={action.testID} label={`${action.label} ›`} icon="plus" size="sm" variant="ghost" onPress={action.onPress} /> : null}
      </RowView>
    </ScrollView>
  );
}
