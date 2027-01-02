/**
 * #5555 (DS §19.2б): «Чертёж для клиента» — how a draft shows the client the module's drawing: not at all, on white, over the photo of the house. One row of the estimate and its
 * sheet; a component of its own, it stands wherever the estimate's screen puts it (the screen gives the estimate and nothing else). Nothing to choose — nothing is drawn. The
 * picture under the choice is this estimate's own page, before it is saved. A sent or a signed estimate keeps what went out: no row there.
 */
import { useContext, useMemo, useState, type ReactNode } from "react";
import { View } from "react-native";
import type { Href } from "expo-router";
import { estimateEditHref } from "./estimateScreen";
import { EstimateHere, useEstimateGo } from "./here";
import { rhythm, space } from "@octo/design-tokens";
import { usePhotoUrls } from "@/cloud/photoUrl";
import { useStore } from "@/data/store";
import type { Estimate } from "@/data/types";
import { PhotoPicture, type CutPhoto } from "@/features/PhotoPageView";
import { useKeptPhotos } from "@/features/usePagePhotos";
import { liveUri } from "@/features/photoUri";
import { useI18n, type DictKey } from "@/i18n";
import { drawingPageChoice, estimateNotes, withModulePages } from "@/modules/registry";
import { ChoiceList } from "@/ui/choiceList";
import { Button, Segmented } from "@/ui/controls";
import { GroupHead, GroupRow, ListGroup } from "@/ui/groupedList";
import { Sheet, useToast } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { StatusNote } from "@/ui/statusNote";
import { DRAWING_PAGES, DRAWING_SOURCES, drawingSourceOf, hasPhoto, type DrawingPage, type DrawingSource } from "./drawingPage";

const word = (p: DrawingPage) => `dp5576.${p}` as DictKey;

/** the row for the estimate's «Документ клиента» and its sheet (outside the card: a card's child is a row); null — nothing to choose. `first` — on the editor its edits are saved before the page is changed (#5571) */
export function useDrawingPage(e: Estimate | undefined): { row: (first?: (then: () => void) => void) => ReactNode; sheet: ReactNode } | null {
  const { db } = useStore(), { t } = useI18n(), [open, setOpen] = useState(false);
  // (every change of the data draws this row again; the drawings are read only when they, the estimate or its house changed)
  const { moduleData, company, customers, properties, leads } = db;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const now = useMemo(() => (e?.status === "draft" && e.doc ? drawingPageChoice(db, e) : null), [e, moduleData, company, customers, properties, leads]);
  if (!e || !now) return null;
  return {
    row: (first) => <GroupRow key="drawing" testID="est-drawing-page" lead={{ icon: "ruler" }} title={t("dp5576.title")} subtitle={t(word(now.choice))} onPress={() => (first ? first(() => setOpen(true)) : setOpen(true))} />,
    sheet: <PickSheet e={e} now={now} visible={open} onClose={() => setOpen(false)} />,
  };
}

/** the same row by itself: the view of a draft one may not change */
export function DrawingPagePick({ e }: { e: Estimate }) {
  const page = useDrawingPage(e);
  return page ? (
    <>
      <ListGroup>{page.row()}</ListGroup>
      {page.sheet}
    </>
  ) : null;
}

function PickSheet({ e, now, visible, onClose }: { e: Estimate; now: NonNullable<ReturnType<typeof drawingPageChoice>>; visible: boolean; onClose: () => void }) {
  const store = useStore(), { db } = store, { t } = useI18n(), toast = useToast(), own = !!useContext(EstimateHere);
  const [pick, setPick] = useState<{ page?: DrawingPage; source?: DrawingSource }>({});
  const page = pick.page ?? now.choice, source = pick.source ?? drawingSourceOf(e.doc!, db.estimates);
  const changed = page !== now.choice || (page === "photo" && source !== drawingSourceOf(e.doc!, db.estimates)) || (page === "photo" && !!pick.source && e.doc!.drawingSource !== source);
  const close = () => { setPick({}); onClose(); };
  const doc = useMemo(() => ({ ...e.doc!, drawingPage: page, ...(page === "photo" ? { drawingSource: source } : {}) }), [e.doc, page, source]);
  const save = () => {
    if (changed) toast.show(t("dp5576.saved", { what: t(word(page)) }), store.saveEstimate({ id: e.id, customerId: e.customerId, propertyId: e.propertyId, title: e.title, doc, ...(e.leadId ? { leadId: e.leadId } : {}) }));
    close();
  };
  return (
    <Sheet visible={visible} onClose={close} title={t("dp5576.title")} help={{ body: t("dp5576.help"), /* on the draft's own screen the lines are right under this window (#5571) */ to: own ? undefined : { href: estimateEditHref(e) as Href, label: t("dp5576.toLines") } }} dirty={changed} onSave={save} footer={<View testID="est-drawing-page-done"><Button label={t("dp5576.done")} size="bar" full onPress={save} /></View>}>
      <View style={{ gap: rhythm.cardGap }}>
        <ChoiceList
          label={t("dp5576.title")}
          testID="est-drawing-page-pick"
          items={DRAWING_PAGES.filter((k) => k !== "photo" || now.fits).map((k) => ({ key: k, title: t(word(k)), subtitle: t(`dp5576.${k}Sub` as DictKey) }))}
          value={page}
          onChange={(k) => setPick((p) => ({ ...p, page: k }))}
        />
        {now.fits ? null : <T v="caption" tone="mut">{t("dp5576.noPhoto")}</T>}
        {page === "photo" ? (
          <View style={{ gap: rhythm.headGap }}>
            <GroupHead title={t("dp5576.source")} />
            <Segmented radio full label={t("dp5576.source")} testID="est-drawing-source" items={DRAWING_SOURCES.map((k) => ({ key: k, label: t(`dp5576.source.${k}` as DictKey) }))} value={source} onChange={(k) => setPick((p) => ({ ...p, source: k }))} />
            <T v="caption" tone="mut">{t(`dp5576.source.${source}Sub` as DictKey)}</T>
          </View>
        ) : null}
        {visible && page !== "none" ? <Preview e={e} doc={doc} now={now} onLeave={close} /> : null}
      </View>
    </Sheet>
  );
}

/** the page as the client will see it, its picture alone; the photo — the very cut of it, before its copy is made */
function Preview({ e, doc, now, onLeave }: { onLeave: () => void; e: Estimate; doc: NonNullable<Estimate["doc"]>; now: NonNullable<ReturnType<typeof drawingPageChoice>> }) {
  const { db } = useStore(), { t } = useI18n(), urlOf = usePhotoUrls(), go = useEstimateGo();
  useKeptPhotos();
  const { moduleData, company, customers, properties, leads } = db;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const pg = useMemo(() => withModulePages(db, { id: e.id, customerId: e.customerId, propertyId: e.propertyId, doc }).pages?.find((p) => p?.photo), [e.id, e.customerId, e.propertyId, doc, moduleData, company, customers, properties, leads]);
  if (!pg?.photo) {
    // why, and the way to the line — the module's own words, the same as before the send (rule 33)
    const why = estimateNotes(db, { ...e, doc }).find((n) => n.inCheck && n.action);
    return <StatusNote tone="warn" testID="est-drawing-page-none" action={why?.action && { label: t(why.action.labelKey), testID: "est-drawing-page-fix", onPress: () => { onLeave(); go(why.action!.href); } }}>{why ? t(why.hintKey, why.params) : t("dp5576.noPage")}</StatusNote>;
  }
  const cut = hasPhoto(pg) ? now.cut : null, f = cut && (db.files ?? []).find((x) => x.id === cut.from), uri = f && urlOf({ id: f.id, uri: liveUri(f.uri), inCloud: f.inCloud });
  const part: CutPhoto | undefined = cut && uri ? { uri, x: cut.px.x / cut.of.w, y: cut.px.y / cut.of.h, w: cut.px.w / cut.of.w, h: cut.px.h / cut.of.h } : undefined;
  return (
    <View testID="est-drawing-page-preview" style={{ gap: space[2] }}>
      <T v="caption" tone="mut">{t("dp5576.preview")}</T>
      <PhotoPicture small sheet={pg.photo.phone} cut={part} label={pg.title} width={pg.photo.phone.w} />
    </View>
  );
}
