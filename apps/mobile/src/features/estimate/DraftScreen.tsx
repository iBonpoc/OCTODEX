/**
 * #5571 (spec 93 §4, the founder 01.01.2027: one screen of a draft): the draft's screen is its editor with everything the view had — the send, the PDF, the signature on
 * site, the template, the link, the client, the facts. Each reads the estimate, so the edits on the screen are saved first (`saved`). The view of a draft
 * stays for who may not change it (`estimateScreen`).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Linking, View } from "react-native";
import { router, useLocalSearchParams, useRoute, type Href } from "expo-router";
import { space } from "@octo/design-tokens";
import type { Estimate } from "@/data/types";
import { canServe } from "@/features/clients";
import { mailtoHref } from "@/features/contactLinks";
import { clientWaitsForChange, draftWentOut, sentOnceAt } from "@/features/estimateStatus";
import { hasRelatedRows } from "@/features/relatedRows";
import { ObjectFold } from "@/features/objectFold/ObjectFold";
import { ServiceCategoryRow, ServiceCategorySheet } from "@/features/ServiceCategoryPicker";
import { useTrash } from "@/features/useTrash";
import { DrawingPagePick } from "@/features/estimate/DrawingPagePick";
import { EstimateBuilderScreen, type DraftHome } from "@/features/estimate/EstimateBuilder";
import { EstimateHere, type HereAt } from "@/features/estimate/here";
import { ModuleNoteCard } from "@/features/estimate/card/ModuleNoteCard";
import { SignNow } from "@/features/estimate/sign/SignNow";
import { EstimateTabsRow, useEstimateTabs } from "@/features/estimate/tabs/useEstimateTabs";
import { useEstimateActions, type EstAction } from "@/features/estimate/useEstimateActions";
import { useI18n } from "@/i18n";
import { draftOpen, holdsEdits } from "@/nav/openDrafts";
import { Banner } from "@/ui/banner";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { Sheet } from "@/ui/overlays";

export function DraftScreen(p: { e: Estimate; openSend?: boolean; back: () => void; free: DraftHome["free"] }) {
  const open = useRef<(at: HereAt) => void>(() => {});
  const here = useMemo(() => ({ id: p.e.id, open: (at: HereAt) => open.current(at) }), [p.e.id]);
  return (
    <EstimateHere.Provider value={here}>
      <Draft {...p} openHere={open} />
    </EstimateHere.Provider>
  );
}

function Draft({ e, openSend, back, free, openHere }: { e: Estimate; openSend?: boolean; back: () => void; free: DraftHome["free"]; openHere: DraftHome["openHere"] }) {
  // (the send opens once the edits are saved: `sendAtOpen`)
  const { store, db, t, toast, day, q, maySend, sendOpen, setSendOpen, customer, notes, actions, act, sheets } = useEstimateActions(e);
  const routeKey = useRoute().key;
  useEffect(() => draftOpen(e.id), [e.id]);
  useEffect(() => () => holdsEdits(routeKey, false), [routeKey]);
  // what runs after a save reads the estimate as it is then
  const actNow = useRef(act);
  actNow.current = act;
  const [signing, setSigning] = useState(false);
  const [facts, setFacts] = useState(false);
  const [pickDir, setPickDir] = useState(false);
  const trash = useTrash("estimate", e.id, {
    after: back,
    testID: "est-act-delete",
    way: (block) => (block === "sentOnce" && actions.some((x) => x.key === "revoke") ? { text: `${t("c5432.why.sent")} ${t("c5432.why.sentDo")}`, go: { label: t("est.revoke.button"), onPress: () => act("revoke") } } : {}),
  });
  // the editor says when nothing typed waits; while the client signs, the screen does not change under the phone in his hands
  const typed = useRef<() => boolean>(() => true);
  const rest = useRef<() => void>(() => {});
  const { tab, items, onTab, body } = useEstimateTabs(e);
  free.current = () => !signing && !facts && !pickDir && typed.current();
  // the same draft asked for again, at another line or variant (`sameDraft`): this screen goes there
  const at = useLocalSearchParams<{ line?: string; option?: string }>();
  const shown = useRef(`${at.line}|${at.option}`);
  useEffect(() => {
    const now = `${at.line}|${at.option}`;
    if (shown.current === now) return;
    shown.current = now;
    if (at.line || at.option) openHere.current({ line: at.line, option: at.option });
  }, [at.line, at.option, openHere]);
  const mail = mailtoHref(customer?.email);
  const hasFacts = db.serviceCategories.length > 0 || !!e.validUntil || hasRelatedRows(db, { type: "estimate", id: e.id }, store.role, ["estimate"]);
  const home: DraftHome = {
    canSend: maySend,
    noSend: !canServe(db, e.customerId) ? t("client.noServiceHint") : undefined,
    sendAtOpen: openSend,
    openSend: () => {
      // asked once: the same address later asks again
      if (openSend) router.setParams({ send: undefined });
      setSendOpen(true);
    },
    first: [
      ...actions.filter((x) => x.key === "pdf").map(({ key, label, icon, testID }) => ({ key, label, icon, testID })),
      { key: "sign", label: t("as5571.signNow"), icon: "signature", testID: "est-act-sign" },
    ],
    tabs: items.length ? <EstimateTabsRow tab={tab} items={items} onTab={(k) => { rest.current(); onTab(k); }} /> : undefined,
    other: body,
    rest,
    sending: sendOpen,
    closeSend: () => setSendOpen(false),
    // «Как видит клиент» is the editor's own item: what stands on the screen, not the link
    more: [
      ...actions.filter((x) => x.key === "template").map(({ key, label, icon, testID }) => ({ key, label, icon, testID })),
      ...(mail ? [{ key: "mailClient", label: t("cl6.writeMail"), icon: "mail" as const, testID: "est-client-mail" }] : []),
      ...actions.filter((x) => x.key === "revoke").map(({ key, label, icon, destructive, undoable, testID }) => ({ key, label, icon, destructive, undoable, testID })),
      ...trash.items,
    ],
    onMore: (k, saved, tried) => {
      if (k === "mailClient") return void (mail && Linking.openURL(mail).catch(() => undefined));
      // thrown away whatever stands in the way of a save (no line left, a wrong number)
      if (k === "trash") {
        tried();
        return trash.run();
      }
      saved(() => (k === "sign" ? setSigning(true) : actNow.current(k as EstAction)));
    },
    reason: clientWaitsForChange(e, store.queue) ? t("c5381.clientSees") : draftWentOut(e) ? t("proto.est.reason.sentOn", { date: day(sentOnceAt(e)!) }) : undefined, // never sent: «Черновик» in the header says it
    above: (saved) => (
      <>
        {hasFacts ? (
          <ListGroup>
            <GroupRow compact testID="est-facts-open" lead={{ icon: "link" }} title={t("c5105.estSheet")} chevron onPress={() => saved(() => setFacts(true))} />
          </ListGroup>
        ) : null}
        {/* #5314: what is not chosen, in the module's words; what stops the send has its button as the screen's main step */}
        {notes.filter((n) => n.hold).map((n) => (
          <Banner key={`${n.module}-${n.id}`} tone={n.hold!.stops ? "warn" : "info"} testID={`module-${n.module}-${n.id}`} title={t(n.hold!.titleKey, { what: n.hold!.what(t) })} hint={t(n.hintKey)} action={n.hold!.stops && maySend ? undefined : { label: t(n.labelKey), onPress: () => saved(() => router.push(n.hold!.href as Href)) }} />
        ))}
        {notes.filter((n) => !n.hold).map((n) => (
          <ModuleNoteCard key={`${n.module}-${n.id}`} n={n} first={saved} />
        ))}
        <DrawingPagePick e={e} first={saved} />
      </>
    ),
    openHere,
    onHeld: (held) => holdsEdits(routeKey, held),
    free: typed,
  };
  return (
    <>
      <EstimateBuilderScreen home={home} />
      {sheets}
      <SignNow e={e} visible={signing} onClose={() => setSigning(false)} />
      <Sheet visible={facts} onClose={() => setFacts(false)} title={t("c5105.estSheet")}>
        <View style={{ gap: space[3] }}>
          <ObjectFold
            testID="est-fold"
            people={[]}
            name={customer?.name ?? ""}
            places={[]}
            related={{ of: { type: "estimate", id: e.id }, hide: ["estimate"] }}
            factsHead={false}
            facts={
              db.serviceCategories.length || e.validUntil ? (
                <ListGroup>
                  {db.serviceCategories.length ? <ServiceCategoryRow group value={e.serviceCategoryId} onChange={(cid) => toast.show(q(t("dir.changed")), store.setEstimateCategory(e.id, cid))} onOpen={() => { setFacts(false); setPickDir(true); }} /> : null}
                  {e.validUntil ? <GroupRow testID="est-fold-valid" lead={{ icon: "calendar" }} title={day(e.validUntil)} subtitle={t("card.fact.valid")} /> : null}
                </ListGroup>
              ) : undefined
            }
          />
        </View>
      </Sheet>
      <ServiceCategorySheet value={e.serviceCategoryId} visible={pickDir} onChange={(cid) => toast.show(q(t("dir.changed")), store.setEstimateCategory(e.id, cid))} onClose={() => setPickDir(false)} />
      {trash.sheet}
    </>
  );
}
