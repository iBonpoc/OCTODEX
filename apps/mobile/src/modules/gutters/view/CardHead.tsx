/**
 * The head of the measurement's card (spec 33 П25.3 Б1, PR-H2): whom it is for and where, its state (the same word as
 * on «Замеры», П25.4) and how it was measured; a press on «whom» → «Привязать к другому» / «Отвязать (в черновики)»
 * (the same functions as the canvas's «⋯»); «⋯» → «Точность замера», «Дублировать», «Удалить» (a signed estimate on it —
 * the item is there, the press says why not). The module not active (S0b): the card only looks — no «⋯», no relink.
 */
import { joinAddress } from "@/features/addressLine";
import { useRef, useState, type ElementRef } from "react";
import { View } from "react-native";
import { router, type Href } from "expo-router";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { DB } from "@/data/types";
import { useI18n } from "@/i18n";
import { uid } from "@/features/estimateDoc";
import { estimateView } from "@/features/estimateStatus";
import { moduleActive, moduleHref } from "@/modules/registry";
import { IconButton, StatusChip } from "@/ui/controls";
import { Icon, Press, T } from "@/ui/primitives";
import { Menu, Sheet, useToast } from "@/ui/overlays";
import { RowView } from "@/ui/surfaces";
import type { MeasurementRow } from "../canvas/model";
import { duplicateMeasurement, KEY, relink } from "../data";
import { deleteBlock, estimatesOn, otherEstimates, removeMeasurementDetached } from "../estimateLink";
import type { ModuleEstimateStore } from "@/modules/registry";
import { DeleteMeasurementSheet, NO_ESTIMATES } from "./DeleteMeasurementSheet";
import { measurementState } from "../measurements";
import { LinkSheet } from "../draw/LinkSheet";

type Anchor = { x: number; y: number; w: number; h: number };
type MoreKey = "dup" | "crew" | "delete";
type WhoKey = "address" | "relink" | "unlink";

/** #5511: the measurement is of a client — another address of his can be picked («Сменить адрес»); a lead without a client has one, its own */
const hasClient = (db: Pick<DB, "properties" | "leads">, m: MeasurementRow) =>
  db.properties.some((p) => p.id === m.propertyId) || db.leads.some((l) => l.id === m.leadId && !!l.customerId);

/**
 * What the measurement's card can do (#2995: one place for the card's own head on the 1280 panel and the object screen's «⋯»): relink /
 * unlink, the crew's documents, duplicate, delete (a signed estimate on it — the item is there, the press says why not), and the sheets
 * these open. The module not active (S0b): only the crew's documents.
 */
export function useMeasurementActions(m: MeasurementRow, onGone: () => void, onCrewDocs?: () => void) {
  const store = useStore();
  const deleter = { role: store.role, me: store.db.me };
  const { t } = useI18n();
  const toast = useToast();
  const db = store.db;
  const canSave = moduleActive(db.company, KEY);
  const linked = !!m.leadId || !!m.propertyId;
  const ofClient = hasClient(db, m);
  /** «Привязать к другому» or «Сменить адрес» (#5511): the same sheet, opened on the addresses of its client */
  const [linkOpen, setLinkOpen] = useState<"link" | "places" | null>(null);
  const [askDelete, setAskDelete] = useState<ReturnType<typeof estimatesOn> | null>(null);
  /** one deletion at a time: a second press writes nothing and never puts an empty «Отменить» over the first one's (rule 5) */
  const deleting = useRef(false);
  const doDelete = () => {
    setAskDelete(null);
    if (deleting.current) return;
    // asked again at the press: signed meanwhile (the client on /p/) or not this person's to change — never deleted
    const block = deleteBlock(store.db, m.id, deleter);
    if (block) return toast.show(t(block === "signed" ? "mod.gutters.draw.deleteSigned" : "mod.gutters.del.notYours"), undefined, { tone: "bad" });
    deleting.current = true;
    const undo = removeMeasurementDetached(store as unknown as ModuleEstimateStore, m.id, deleter);
    if (!undo) {
      deleting.current = false;
      return toast.show(t("mod.gutters.est.off"), undefined, { tone: "bad" });
    }
    onGone();
    toast.show(t("mod.gutters.draw.mDeleted"), undo);
  };
  const onAction = (k: string) => {
    if (k === "address") return setLinkOpen("places");
    if (k === "relink") return setLinkOpen("link");
    if (k === "unlink") return toast.show(t("mod.gutters.link.unlinked"), relink(store, m.id, null) ?? undefined);
    if (k === "crew") return onCrewDocs?.();
    if (k === "dup") {
      const r = duplicateMeasurement(store, m.id, uid);
      if (!r) return toast.show(t("mod.gutters.est.off"), undefined, { tone: "bad" });
      toast.show(t("mod.gutters.card.copied"), r.undo);
      router.push(`${moduleHref("gutters", "view")}?m=${encodeURIComponent(r.id)}` as Href);
      return;
    }
    if (k !== "delete") return;
    const block = deleteBlock(db, m.id, deleter);
    if (block) return toast.show(t(block === "signed" ? "mod.gutters.draw.deleteSigned" : "mod.gutters.del.notYours"), undefined, { tone: "bad" });
    // an open estimate stands on it: asked first (#2013), the question holds what it said while it goes out; none — at once
    const on = estimatesOn(db, m.id);
    if (on.drafts.length || on.sent.length) return setAskDelete(on);
    doDelete();
  };
  const whoItems = canSave && linked ? [
    ...(ofClient ? [{ key: "address", label: t("mod.gutters.addr.change"), testID: "view-more-address" }] : []),
    { key: "relink", label: t("mod.gutters.link.relink"), testID: "view-more-relink" },
    { key: "unlink", label: t("mod.gutters.link.unlink"), testID: "view-more-unlink" },
  ] : [];
  const moreItems = [
    ...(onCrewDocs ? [{ key: "crew", label: t("mod.gutters.card.crewDocs"), testID: "view-more-crew" }] : []),
    // the module not active (S0b): the card only looks — the crew's documents, no copy, no delete
    ...(canSave ? [
      { key: "dup", label: t("mod.gutters.card.duplicate") },
      { key: "delete", label: t("mod.gutters.draw.mDelete"), destructive: true, testID: "view-more-delete" },
    ] : []),
  ];
  const sheets = (
    <>
      <LinkSheet visible={!!linkOpen} places={linkOpen === "places"} onClose={() => setLinkOpen(null)} measurementId={m.id} />
      <DeleteMeasurementSheet visible={!!askDelete} on={askDelete ?? NO_ESTIMATES} onDelete={doDelete} onClose={() => setAskDelete(null)} />
    </>
  );
  return { canSave, linked, whoItems, moreItems, onAction, sheets, openLink: () => setLinkOpen("link") };
}

export function CardHead({ m, drawn, onGone, onCrewDocs }: { m: MeasurementRow; drawn: boolean; /** the card's measurement was deleted: leave it */ onGone: () => void; /** «Документы бригады» (#2989): the cut and the shop drawings, off the card */ onCrewDocs?: () => void }) {
  const store = useStore();
  const deleter = { role: store.role, me: store.db.me };
  const { t } = useI18n();
  const toast = useToast();
  const db = store.db;
  const canSave = moduleActive(db.company, KEY);
  const lead = m.leadId ? db.leads.find((l) => l.id === m.leadId) : undefined;
  const prop = m.propertyId ? db.properties.find((p) => p.id === m.propertyId) : undefined;
  const client = prop ? db.customers.find((c) => c.id === prop.customerId) : undefined;
  const linked = !!lead || !!prop;
  const who = client?.name ?? (lead ? t("mod.gutters.list.lead", { name: lead.name }) : t("mod.gutters.list.noClient"));
  const where = prop ? joinAddress(prop.address, prop.city) : lead?.address;
  const v = measurementState(db, m, drawn);
  const est = v.estimate ? estimateView(v.estimate) : null;

  const whoRef = useRef<ElementRef<typeof View>>(null);
  const moreRef = useRef<ElementRef<typeof View>>(null);
  const [whoAt, setWhoAt] = useState<Anchor | null>(null);
  const [moreAt, setMoreAt] = useState<Anchor | null>(null);
  /** «Привязать к другому» or «Сменить адрес» (#5511): the same sheet, opened on the addresses of its client */
  const [linkOpen, setLinkOpen] = useState<"link" | "places" | null>(null);
  const at = (r: { current: ElementRef<typeof View> | null }, set: (a: Anchor) => void) => r.current?.measureInWindow((x: number, y: number, w: number, h: number) => set({ x, y, w, h }));

  const onWho = (k: WhoKey) => {
    if (k === "address") setLinkOpen("places");
    else if (k === "relink") setLinkOpen("link");
    else toast.show(t("mod.gutters.link.unlinked"), relink(store, m.id, null) ?? undefined);
  };
  const onMore = (k: MoreKey) => {
    if (k === "crew") return onCrewDocs?.();
    if (k === "dup") {
      const r = duplicateMeasurement(store, m.id, uid);
      if (!r) return toast.show(t("mod.gutters.est.off"), undefined, { tone: "bad" });
      toast.show(t("mod.gutters.card.copied"), r.undo);
      router.push(`${moduleHref("gutters", "view")}?m=${encodeURIComponent(r.id)}` as Href);
      return;
    }
    const block = deleteBlock(db, m.id, deleter);
    if (block) return toast.show(t(block === "signed" ? "mod.gutters.draw.deleteSigned" : "mod.gutters.del.notYours"), undefined, { tone: "bad" });
    // an open estimate stands on it: asked first (#2013), the question holds what it said while it goes out; none — at once
    const on = estimatesOn(db, m.id);
    if (on.drafts.length || on.sent.length) return setAskDelete(on);
    doDelete();
  };
  const [askDelete, setAskDelete] = useState<ReturnType<typeof estimatesOn> | null>(null);
  /** one deletion at a time: a second press writes nothing and never puts an empty «Отменить» over the first one's (rule 5) */
  const deleting = useRef(false);
  const doDelete = () => {
    setAskDelete(null);
    if (deleting.current) return;
    // asked again at the press: signed meanwhile (the client on /p/) or not this person's to change — never deleted
    const block = deleteBlock(store.db, m.id, deleter);
    if (block) return toast.show(t(block === "signed" ? "mod.gutters.draw.deleteSigned" : "mod.gutters.del.notYours"), undefined, { tone: "bad" });
    deleting.current = true;
    const undo = removeMeasurementDetached(store as unknown as ModuleEstimateStore, m.id, deleter);
    if (!undo) {
      deleting.current = false;
      return toast.show(t("mod.gutters.est.off"), undefined, { tone: "bad" });
    }
    onGone();
    toast.show(t("mod.gutters.draw.mDeleted"), undo);
  };

  const stateChip =
    v.state === "signed" ? <StatusChip status="ok" label={t("mod.gutters.list.s.signed")} />
    : est ? <StatusChip status={est.s} draft={est.d} label={t(est.l)} />
    // #4677: the job's estimate not from this measurement — no word (it argued with the EST on screen)
    : v.state !== "unlinked" && otherEstimates(db, m).length ? null
    : <StatusChip status="neutral" draft={v.state === "unlinked"} label={t(v.state === "unlinked" ? "mod.gutters.list.draft" : "mod.gutters.list.s.noEstimate")} />;

  const whoText = (
    <View style={{ flexShrink: 1, gap: space[1] }}>
      <RowView gap={space[1]}>
        <T v="heading" w="semibold" numberOfLines={2} tone={linked ? undefined : "mut"} style={{ flexShrink: 1 }}>
          {who}
        </T>
        {linked && canSave ? <Icon name="chevronDown" /> : null}
      </RowView>
      {where ? (
        <T v="body" tone="mut" numberOfLines={2}>
          {where}
        </T>
      ) : null}
    </View>
  );

  return (
    <View testID="view-head" style={{ gap: space[2] }}>
      <RowView style={{ justifyContent: "space-between", alignItems: "flex-start", gap: space[2] }}>
        {linked && canSave ? (
          <View ref={whoRef} collapsable={false} testID="view-who" style={{ flexShrink: 1 }}>
            <Press onPress={() => at(whoRef, setWhoAt)} accessibilityRole="button" accessibilityLabel={`${who}. ${t("mod.gutters.card.whoHint")}`}>
              {whoText}
            </Press>
          </View>
        ) : (
          <View testID="view-who" style={{ flexShrink: 1 }}>{whoText}</View>
        )}
        {canSave || onCrewDocs ? (
          <View ref={moreRef} collapsable={false} testID="view-more">
            <IconButton icon="more" label={t("mod.gutters.card.more")} onPress={() => at(moreRef, setMoreAt)} />
          </View>
        ) : null}
      </RowView>
      <RowView gap={space[2]} style={{ flexWrap: "wrap" }}>
        {stateChip ? <View testID="view-state">{stateChip}</View> : null}
        {v.changed ? (
          <View testID="view-changed">
            <StatusChip status="warn" label={t(v.state === "signed" ? "mod.gutters.list.s.changedSigned" : "mod.gutters.list.s.changed")} />
          </View>
        ) : null}
        {v.engineChanged ? (
          <View testID={v.state === "signed" ? "view-engine-signed" : "view-engine-changed"}>
            <StatusChip status="warn" label={t(v.state === "signed" ? "mod.gutters.list.s.engineSigned" : "mod.gutters.list.s.engine")} />
          </View>
        ) : null}
      </RowView>

      <Menu
        visible={!!whoAt}
        anchor={whoAt}
        items={[
          ...(hasClient(db, m) ? [{ key: "address" as const, label: t("mod.gutters.addr.change"), testID: "view-more-address" }] : []),
          { key: "relink" as const, label: t("mod.gutters.link.relink") },
          { key: "unlink" as const, label: t("mod.gutters.link.unlink") },
        ]}
        onSelect={onWho}
        onClose={() => setWhoAt(null)}
      />
      <Menu
        visible={!!moreAt}
        anchor={moreAt}
        items={[
          ...(onCrewDocs ? [{ key: "crew" as const, label: t("mod.gutters.card.crewDocs"), testID: "view-more-crew" }] : []),
          // the module not active (S0b): the card only looks — the crew's documents, no copy, no delete
          ...(canSave ? [
            { key: "dup" as const, label: t("mod.gutters.card.duplicate") },
            { key: "delete" as const, label: t("mod.gutters.draw.mDelete"), destructive: true, testID: "view-more-delete" },
          ] : []),
        ]}
        onSelect={onMore}
        onClose={() => setMoreAt(null)}
      />
      <LinkSheet visible={!!linkOpen} places={linkOpen === "places"} onClose={() => setLinkOpen(null)} measurementId={m.id} />
      <DeleteMeasurementSheet visible={!!askDelete} on={askDelete ?? NO_ESTIMATES} onDelete={doDelete} onClose={() => setAskDelete(null)} />
    </View>
  );
}
