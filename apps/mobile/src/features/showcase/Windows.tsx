import { useState } from "react";
import { useHeldSheet } from "@/ui/heldSheet";
import { View } from "react-native";
import { component, motion, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { Button } from "@/ui/controls";
import { HelpButton, Sheet, SheetScroll, useSheetClose, useToast } from "@/ui/overlays";
import { MoreButton } from "@/ui/templates/parts";
import { WhyNotSheet, type WhyNot } from "@/ui/whyNotSheet";
import { localUndo } from "@/data/undo";
import { ToggleRow } from "@/ui/toggleRow";
import { T } from "@/ui/primitives";
import { Card, ListRow, RowView, SectionTitle } from "@/ui/surfaces";
import { SECTIONS } from "./registry";
import { useConfirm } from "@/ui/confirmDialog";
import { leaveAsk } from "@/features/changeOrder/signedChangeWords";
import { askCameraAccess } from "@/features/cameraAccess";
import { PhotoSourceSheet } from "@/features/PhotoSourceSheet";
import { showDocument } from "@/ui/docViewStore";
import { docDay, docMoney, docPageLabel, esc } from "@/features/docPdf";
import { block, keyBlock, sheetPage } from "@/features/docSheet";
import { withDocFonts } from "@/features/docFonts";
import { tFor, type DocLang } from "@/i18n/translate";
import { companyToday } from "@/features/zone";
import { companyForPortal, type PortalData } from "@/cloud/portal";
import { useStore } from "@/data/store";
import { APP_NAME } from "@/config/product";

type Which = null | "fit" | "footer" | "closeSave" | "medium" | "large" | "pages" | "stuck" | "chainA" | "chainB" | "chainC" | "list" | "help" | "delete";

/** the third step of the chain: mounted by the owner's condition and recreated at each opening — the way a sheet is meant to be mounted */
function ChainSheetC({ visible, onExited, onClose }: { visible: boolean; onExited: () => void; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Sheet visible={visible} onExited={onExited} onClose={onClose} title={t("ds.sheet.chainC")}>
      <T v="body">{t("ds.sheet.chainBodyC")}</T>
    </Sheet>
  );
}

/** the content's own state (inside the sheet): it is kept while the help page is open — the content stays mounted under it */
function HelpSheetPick() {
  const { t } = useI18n();
  const [picked, setPicked] = useState(0);
  return (
    <View testID="showcase-help-sheet-picked" style={{ gap: space[1] }}>
      <Button testID="showcase-help-sheet-pick" label={t("ds.sheet.helpPick")} variant="secondary" onPress={() => setPicked((n) => n + 1)} />
      <T v="caption" tone="mut">{t("ds.sheet.helpPicked", { n: picked })}</T>
    </View>
  );
}

/** a document as every document is laid out (v7 `sheetPage`, DS §19.2б, #4914) — the view's sample: the demo company's header, the
 *  key block, a titled block; in the app's language (the view's own words follow the document's `lang`, Б11). A sample sum, no client. */
const sampleDoc = (company: PortalData["company"], lang: DocLang, title: string) => {
  const d = tFor(lang);
  const today = docDay(companyToday());
  return sheetPage({
    lang,
    kind: title,
    dateLine: d("doc.issued", { date: today }),
    company,
    pageLabel: docPageLabel(d),
    blocks: [
      keyBlock({ label: d("doc.amountDue"), fig: docMoney(96000), lines: `<div class="s">${esc(d("doc.dueBy", { date: today }))}</div>` }),
      block(d("doc.notes"), `<div class="txt">${esc(title)}</div>`),
    ],
  });
};

/** Windows (DS §10): the sheet in every height, with the pinned bottom bar and with a page inside. */
export function WindowsSection() {
  const { t, lang } = useI18n();
  const store = useStore();
  const [open, setOpen] = useState<Which>(null);
  const toast = useToast();
  const [whyNot, setWhyNot] = useState<WhyNot | null>(null);
  const [edited, setEdited] = useState(false); // «Закрыть | Сохранить»: the sheet has an unsaved edit
  const [page, setPage] = useState(1);
  const [item, setItem] = useState<string | null>(null); // the owner that empties its data when it closes
  const [asked, setAsked] = useState(0);
  const [selfOpen, setSelfOpen] = useState(false); // the owner closes it by itself, from outside (a timer, a result): the person's close that is under way must not ask after it
  const [selfAsked, setSelfAsked] = useState(0);
  const [photoSource, setPhotoSource] = useState(false); // #5473
  const [selfDone, setSelfDone] = useState(0);
  const chainC = useHeldSheet(open === "chainC" ? "c" : null); // a sheet mounted by the owner's condition: it goes out led, and starts fresh // how many times the stubborn sheet was asked to close
  const s = SECTIONS.find((x) => x.id === "windows")!;
  // DS Б3 (#2381): the question in the middle — «Показать» opens it; the answer is written under the button
  const [dialog, ask] = useConfirm();
  const [answer, setAnswer] = useState<string | null>(null);
  const close = () => {
    setOpen(null);
    setPage(1);
  };
  const long = Array.from({ length: 40 }, (_, i) => i + 1);
  const row = (id: Exclude<Which, null>, label: string, hint: string) => (
    <View key={id} testID={`showcase-sheet-${id}`} style={{ gap: space[1] }}>
      <Button label={label} variant="secondary" onPress={() => setOpen(id)} />
      <T v="caption" tone="mut">
        {hint}
      </T>
    </View>
  );
  return (
    <View testID="showcase-windows" style={{ gap: space[3] }}>
      <SectionTitle title={`${t(s.title)} · ${s.ds}`} />
      <Card>
        <View testID="showcase-confirm" style={{ gap: space[2] }}>
          <T v="body" w="semibold">{t("ds.confirm.title")}</T>
          <Button
            label={t("ds.confirm.show")}
            variant="secondary"
            onPress={async () => setAnswer(await ask({ title: t("ds.confirm.q"), text: t("ds.confirm.text"), actions: [{ key: "back", label: t("ds.confirm.back"), tone: "cancel", testID: "showcase-confirm-back" }, { key: "yes", label: t("ds.confirm.yes"), tone: "danger", testID: "showcase-confirm-yes" }] }))}
          />
          {/* #2657: the window of three — the step chosen on purpose (primary), another step, the way back (cancel); in a column */}
          <View testID="showcase-confirm3">
            <Button
              label={t("ds.confirm3.show")}
              variant="secondary"
              onPress={async () =>
                setAnswer(
                  await ask({
                    title: t("ds.confirm3.q"),
                    text: t("ds.confirm3.text"),
                    actions: [
                      { key: "copy", label: t("est.rej.choice.copy"), tone: "primary", testID: "showcase-confirm3-copy" },
                      { key: "reset", label: t("est.rej.choice.reset"), testID: "showcase-confirm3-reset" },
                      { key: "later", label: t("ds.confirm3.later"), tone: "cancel", testID: "showcase-confirm3-later" },
                    ],
                  }),
                )
              }
            />
          </View>
          {answer !== null ? <View testID="showcase-confirm-answer"><T v="caption" tone="mut">{answer}</T></View> : null}
        </View>
      </Card>
      <Card>
        {/* #5522: the way back is the «✕» and a tap beside the window — the two steps in one row */}
        <View testID="showcase-confirm2">
          <Button label={t("ds.confirm2.show")} variant="secondary" onPress={async () => setAnswer((await ask({ ...leaveAsk(t, t("chg.fab")), testID: "confirm-dialog" })) ?? t("sheet.keepEditing"))} />
        </View>
      </Card>
      {dialog}
      {/* «?» (DS Б7, #1843, #1853): right after its words; inside — what it is, then the way to where it is set or made.
          Rows of «?» one under another are 44 high (#4138): the «?» zone 44 then never reaches into the next row's */}
      <Card>
        <View testID="showcase-help" style={{ gap: space[2] }}>
        <View>
          <RowView style={{ gap: space[2], alignItems: "center", minHeight: component.button.hit }}>
            <T v="body" w="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{t("ds.help.setting")}</T>
            <HelpButton title={t("ds.help.setting")} text={t("ds.help.settingText")} to={{ href: "/company" }} testID="showcase-help-setting" />
          </RowView>
          <RowView style={{ gap: space[2], alignItems: "center", minHeight: component.button.hit }}>
            <T v="body" w="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{t("ds.help.object")}</T>
            <HelpButton title={t("ds.help.object")} text={t("ds.help.objectText")} to={{ href: "/purchase-orders?view=suppliers&from=more", label: t("ds.help.objectTo") }} testID="showcase-help-object" />
          </RowView>
          <RowView style={{ gap: space[2], alignItems: "center", minHeight: component.button.hit }}>
            <T v="body" w="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{t("ds.help.long")}</T>
            <HelpButton title={t("ds.help.long")} text={t("ds.help.longText")} testID="showcase-help-long" />
          </RowView>
          {/* #4124 «место → размер»: in a row of the header's round buttons «?» is the round button 40 (`place="header"`) */}
          <RowView style={{ gap: space[2], alignItems: "center", minHeight: component.button.hit }}>
            <T v="body" w="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{t("ds.help.setting")}</T>
            <HelpButton place="header" title={t("ds.help.setting")} text={t("ds.help.settingText")} to={{ href: "/company" }} testID="showcase-help-header" />
          </RowView>
        </View>
        <T v="caption" tone="mut">{t("ds.help.hint")}</T>
        </View>
      </Card>
      {/* #5432 (DS Б1, Б4, Б7): «Удалить» of «⋯» — may be, may not (the reason under the word); the sheet's «⋯» */}
      <Card>
        <View testID="showcase-delete" style={{ gap: space[2] }}>
          <RowView style={{ gap: space[2], alignItems: "center", minHeight: component.button.hit }}>
            <T v="heading" style={{ flexShrink: 1 }}>{t("c5432.ds.title")}</T>
            <HelpButton title={t("c5432.ds.title")} text={t("c5432.ds.help")} to={{ href: "/leads", label: t("c5432.f.lead") }} also={{ href: "/estimates", label: t("c5432.f.estimate") }} testID="showcase-delete-help" />
          </RowView>
          <Button testID="showcase-delete-open" label={t("c5432.ds.open")} variant="secondary" onPress={() => setOpen("delete")} />
        </View>
      </Card>
      <Sheet
        visible={open === "delete"}
        onClose={close}
        title={t("c5432.kind.task")}
        more={
          <MoreButton
            testID="showcase-delete-more"
            items={[
              { key: "no", label: t("c5432.delete"), icon: "trash", destructive: true, undoable: true, dim: true, note: t("c5432.note.estimate"), testID: "showcase-delete-no" },
              { key: "yes", label: t("c5432.delete"), icon: "trash", destructive: true, undoable: true, testID: "showcase-delete-yes" },
            ]}
            onMore={(k) => (setOpen(null), k === "yes" ? toast.show(t("c5432.gone.task"), localUndo(() => setOpen("delete"))) : setWhyNot({ title: t("c5432.cant"), text: t("c5432.why.estimate") }))}
          />
        }
      >
        <T v="body">{t("c5432.ds.body")}</T>
      </Sheet>
      <WhyNotSheet why={whyNot} onClose={() => setWhyNot(null)} />
      <Card>
        {row("fit", t("ds.sheet.fit"), t("ds.sheet.fitHint"))}
        {row("footer", t("ds.sheet.footer"), t("ds.sheet.footerHint"))}
        {row("closeSave", t("ds.sheet.closeSave"), t("ds.sheet.closeSaveHint"))}
        {row("medium", t("ds.sheet.medium"), t("ds.sheet.mediumHint"))}
        {row("large", t("ds.sheet.large"), t("ds.sheet.largeHint"))}
        {row("pages", t("ds.sheet.pages"), t("ds.sheet.pagesHint"))}
        {row("list", t("ds.sheet.list"), t("ds.sheet.listHint"))}
        {row("help", t("ds.sheet.help"), t("ds.sheet.helpHint"))}
        {row("stuck", t("ds.sheet.stuck"), t("ds.sheet.stuckHint"))}
        {row("chainA", t("ds.sheet.chain"), t("ds.sheet.chainHint"))}
        <View testID="showcase-sheet-self" style={{ gap: space[1] }}>
          <Button label={t("ds.sheet.self")} variant="secondary" onPress={() => setSelfOpen(true)} />
          <Button testID="showcase-self-close-outside" label={t("ds.sheet.selfOutside")} variant="ghost" onPress={() => setSelfOpen(false)} />
          <T v="caption" tone="mut">
            {t("ds.sheet.selfHint")}
          </T>
          <View testID="showcase-self-asked">
            <T v="caption">{t("ds.sheet.selfAsked", { n: selfAsked })}</T>
          </View>
        </View>
        <View testID="showcase-sheet-empties" style={{ gap: space[1] }}>
          <Button label={t("ds.sheet.empties")} variant="secondary" onPress={() => setItem(t("ds.sheet.emptiesTitle"))} />
          <T v="caption" tone="mut">
            {t("ds.sheet.emptiesHint")}
          </T>
        </View>
        {/* #4186 (DS А12 «Разрешения», З26): the one sheet for «no access to the camera» — as the phone shows it */}
        <View testID="showcase-camera-access">
          <Button label={t("cam4186.title")} icon="camera" variant="secondary" onPress={() => void askCameraAccess()} />
        </View>
        {/* #5473 (DS А12): the phone's sheet of a photo — the camera or the gallery */}
        <View testID="showcase-photo-source">
          <Button label={t("c5473.ds")} icon="image" variant="secondary" onPress={() => setPhotoSource(true)} />
          <PhotoSourceSheet visible={photoSource} onClose={() => setPhotoSource(false)} onPick={() => setPhotoSource(false)} />
        </View>
        {/* #4821 (DS Б11 «Просмотр документа»): a document on the web — the sheet first, «Печать / PDF» only by a press inside */}
        <View testID="showcase-doc-view">
          <Button label={t("ds.doc.view")} icon="doc" variant="secondary" onPress={() => void withDocFonts(sampleDoc(companyForPortal(store.db, store.companyName ?? APP_NAME), lang, t("ds.doc.sample"))).then((html) => showDocument({ html, title: t("ds.doc.sample") }))} />
        </View>
      </Card>
      <Card>
        <View testID="showcase-sheet-leave">
          <T v="caption" tone="mut">
            {t("ds.sheet.enter", { a: String(motion.alertScale).replace(".", t("ds.decimal")), m: String(motion.menuScale).replace(".", t("ds.decimal")) })}
          </T>
          <T v="caption" tone="mut">
            {t("ds.sheet.leave", { s: String(motion.durBase / 1000).replace(".", t("ds.decimal")) })}
          </T>
        </View>
      </Card>
      <Sheet visible={selfOpen} onClose={() => { setSelfAsked((n) => n + 1); setSelfOpen(false); }} title={t("ds.sheet.self")}>
        <View testID="showcase-self-body" style={{ gap: space[2] }}>
          <T v="body">{t("ds.sheet.selfBody")}</T>
          <Button testID="showcase-self-yes" label={t("ds.sheet.selfYes")} onPress={() => { setSelfDone((n) => n + 1); setSelfOpen(false); }} />
          <T v="caption">{t("ds.sheet.selfDone", { n: selfDone })}</T>
        </View>
      </Sheet>
      <Sheet visible={open === "chainA"} onClose={close} title={t("ds.sheet.chainA")}>
        <T v="body">{t("ds.sheet.chainBody")}</T>
        <View testID="showcase-chain-next">
          <Button label={t("ds.sheet.chainNext")} onPress={() => setOpen("chainB")} />
        </View>
        <View testID="showcase-chain-next-c">
          <Button label={t("ds.sheet.chainNextC")} variant="secondary" onPress={() => setOpen("chainC")} />
        </View>
      </Sheet>
      <Sheet visible={open === "chainB"} onClose={close} title={t("ds.sheet.chainB")}>
        <T v="body">{t("ds.sheet.chainBodyB")}</T>
      </Sheet>
      {chainC.value ? <ChainSheetC key={chainC.opening} visible={chainC.visible} onExited={chainC.onExited} onClose={close} /> : null}
      <Sheet visible={!!item} onClose={() => setItem(null)} title={item ?? ""}>
        {item ? (
          <>
            <T v="body">{t("ds.sheet.emptiesBody")}</T>
            <T v="body">{t("ds.sheet.emptiesBody2")}</T>
          </>
        ) : null}
      </Sheet>
      <Sheet visible={open === "stuck"} onClose={() => setAsked((n) => n + 1)} title={t("ds.sheet.stuck")}>
        <T v="body">{t("ds.sheet.stuckBody")}</T>
        <View testID="showcase-stuck-asked">
          <T v="caption" tone="mut">
            {t("ds.sheet.stuckAsked", { n: asked })}
          </T>
        </View>
        <View testID="showcase-stuck-done">
          <Button label={t("ds.sheet.stuckDone")} onPress={close} />
        </View>
      </Sheet>
      {/* DS §7.3 (#2412 PR3): «Закрыть | Сохранить» below, no ✕; «Закрыть» goes the sheet's own way out (useSheetClose) — with an edit it asks */}
      <Sheet
        visible={open === "closeSave"}
        // a title, so «✕» stands in the header as in a module's properties window on 390 (DS §7.3); on the question it is not there (Б1, #4034)
        title={t("ds.sheet.closeSave")}
        onClose={() => { setEdited(false); close(); }}
        dirty={edited}
        onSave={() => { setEdited(false); close(); }}
        footer={<CloseSaveRow dirty={edited} onSave={() => { setEdited(false); close(); }} />}
      >
        <T v="body">{t("ds.sheet.closeSaveBody")}</T>
        {/* #4120: «Сохранить» stays grey (`idle`) until an edit (DS §7.4) */}
        <ToggleRow testID="showcase-close-save-edit" value={edited} onChange={setEdited} label={t("ds.sheet.closeSaveEdit")} />
      </Sheet>
      <Sheet visible={open === "fit"} onClose={close} title={t("ds.sheet.fit")}>
        <T v="body">{t("ds.sheet.body")}</T>
        {/* DS §6.1 «L1 в шторке» (#4120): a card on the glass — surf, a hairline bd frame, no shadow (SheetGround) */}
        <View testID="showcase-sheet-card">
          <Card>
            <T v="body">{`${t("ds.sheet.line")} 1`}</T>
          </Card>
        </View>
      </Sheet>
      <Sheet
        visible={open === "footer"}
        onClose={close}
        title={t("ds.sheet.footer")}
        footer={<Button label={t("ds.sheet.save")} full onPress={close} />}
      >
        {long.map((n) => (
          <T key={n} v="body">{`${t("ds.sheet.line")} ${n}`}</T>
        ))}
      </Sheet>
      <Sheet
        visible={open === "medium"}
        onClose={close}
        title={t("ds.sheet.medium")}
        height="medium"
        footer={<Button label={t("ds.sheet.save")} full onPress={close} />}
      >
        <T v="body">{t("ds.sheet.body")}</T>
      </Sheet>
      {/* a long list in a sheet: the scroll bar stands in the sheet's side inset, not over the rows' arrows (#1339, DS Б1) */}
      <Sheet visible={open === "list"} onClose={close} title={t("ds.sheet.list")} height="large">
        <SheetScroll testID="showcase-sheet-list-scroll">
          {Array.from({ length: 24 }, (_, i) => (
            <ListRow key={i} title={`${t("ds.sheet.listRow")} ${i + 1}`} onPress={close} />
          ))}
        </SheetScroll>
      </Sheet>
      {/* «?» right after the title, the help is a page in the same sheet; a long body scrolls inside, the window keeps space[8] from the edges (DS Б1, Б7) */}
      <Sheet
        visible={open === "help"}
        onClose={close}
        title={t("ds.sheet.helpTitle")}
        help={{ body: t("ds.sheet.helpBody"), to: { href: "/catalog", label: t("ds.sheet.helpTo") } }}
        footer={<Button label={t("ds.sheet.save")} full onPress={close} />}
      >
        <HelpSheetPick />
        {long.map((n) => (
          <T key={n} v="body">{`${t("ds.sheet.line")} ${n}`}</T>
        ))}
      </Sheet>
      <Sheet visible={open === "large"} onClose={close} title={t("ds.sheet.large")} height="large" footer={<Button label={t("ds.sheet.save")} full onPress={close} />}>
        <T v="body">{t("ds.sheet.body")}</T>
      </Sheet>
      <Sheet
        visible={open === "pages"}
        onClose={close}
        title={page === 1 ? t("ds.sheet.pages") : t("ds.sheet.page2")}
        onBack={page === 2 ? () => setPage(1) : undefined}
        footer={page === 1 ? <Button label={t("ds.sheet.next")} full onPress={() => setPage(2)} /> : <Button label={t("ds.sheet.save")} full onPress={close} />}
      >
        <T v="body">{page === 1 ? t("ds.sheet.body") : t("ds.sheet.page2Body")}</T>
      </Sheet>
    </View>
  );
}

/** the row of a sheet with «Закрыть | Сохранить» (DS §7.3): «Закрыть» asks the sheet to close its own way (the question when `dirty`) */
function CloseSaveRow({ onSave, dirty }: { onSave: () => void; dirty: boolean }) {
  const { t } = useI18n();
  const sheetClose = useSheetClose();
  return (
    <View style={{ flexDirection: "row", gap: space[2] }}>
      <View style={{ flex: 1, minWidth: 0 }} testID="showcase-close-save-close">
        <Button label={t("ds.sheet.close")} variant="secondary" size="bar" full onPress={() => sheetClose?.()} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Button testID="showcase-close-save-save" label={t("ds.sheet.save")} size="bar" full idle={!dirty} onPress={onSave} />
      </View>
    </View>
  );
}
