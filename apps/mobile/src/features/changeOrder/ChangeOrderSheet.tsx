/**
 * «Доп. работы» of a job (#3131 В3а; spec 82 §7, spec 75 §5): one sheet, built of the shared parts only (rule 29) — the lines are
 * the estimate's `LineRow`, «Из каталога» / «Новая позиция» are `ActionRow`s, the catalog is a page of this sheet (DS Б1: a nested
 * step is a page, never a second sheet), «Согласие клиента» is `ChoiceList`, the signature is the shared `SignaturePad`,
 * the main step is `MainStep` in the sheet's footer. Taps from the job: ＋ → Доп. работы → a catalog row → «Добавить · +$X» = 4
 * («Клиент согласился» is the default). The tech sees no sums (spec 82 §7).
 */
import { itemFound, listNames } from "@/features/itemName";
import { companyForPortal } from "@/cloud/portal";
import { NextInvoiceCredit } from "@/features/payments/NextInvoiceCredit";
import { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { router, type Href } from "expo-router";
import { space } from "@octo/design-tokens";
import type { CustomLine } from "@octo/estimating-engine";
import { useStore, type GuardedUndo } from "@/data/store";
import type { ID } from "@/data/types";
import { I18nOverride, useI18n, type DictKey } from "@/i18n";
import { tFor } from "@/i18n/translate";
import { docLanguageFor } from "@/data/people";
import { usableItems } from "@/features/catalogMatch";
import { linesFromCatalog, newLine } from "@/features/estimateDoc";
import { itemPrice, kindLabel } from "@/features/estimatePickers";
import { rowFigures } from "@/features/estimateRows";
import { LineRow, rowFieldId, type RowApi } from "@/features/estimate/LineRow";
import { changeOrderCount, changeOrderTax } from "@/data/changeOrders";
import { ChoiceList } from "@/ui/choiceList";
import { IconButton, TextField } from "@/ui/controls";
import { haptics } from "@/ui/haptics";
import { MainStep } from "@/ui/mainStep";
import { NumberField } from "@/ui/numberField";
import { ActionRow } from "@/ui/multiValueField";
import { Sheet, useToast } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { Anchored, useRequiredForm, type Problem } from "@/ui/requiredForm";
import { Card, Divider, FieldGroup, ListRow, RowView, SectionTitle } from "@/ui/surfaces";
import {
  addLabel,
  overRemoveLimit,
  removeLimitCents,
  sheetReady,
  sheetWays,
  toChangeOrderLine,
  type ChangeOrderWay,
  newInvoiceCents,
  overWholeJob,
} from "./changeOrderSheetRule";
import { ChangeOrderSign } from "./ChangeOrderSign";
import { SignedChangeForm } from "./SignedChangeForm";
import { doneText, qtyText, signedHelp, wayStep, wayText } from "./signedChangeWords";
import { linkMade } from "./linkIdle";
import { boughtAlready, type SignedChangeDoc } from "./signedChange";
import { jobMaterialRows } from "@/features/jobMaterials";
import { modulePurchaseLines } from "@/modules/registry";
import type { ConsentShown } from "@/data/esign";

/** #5522: a change of the signed work made in a module's drawing — the lines are ready, a person puts only what is kept for the materials */
export interface ReadyChange {
  /** «Убрать D3» */
  title: string;
  /** the same in the client's language (rule 7): what the document says is changed — on the client's page, the PDF and in the job */
  reason: string;
  /** the document; null — it cannot be counted on this phone. A stable function (`useCallback`): it counts the drawing twice */
  doc: (keepCents: number) => (SignedChangeDoc & { id: ID; drifted: boolean }) | null;
  /** the client agreed, or the link went to him */
  onDone: (how: "agreed" | "sent", changeOrderId: ID) => void;
}

export function ChangeOrderSheet({
  jobId,
  visible,
  onClose,
  clientName,
  customerId,
  showMoney,
  onCreditNote,
  made,
}: {
  made?: ReadyChange;
  jobId: ID;
  visible: boolean;
  onClose: () => void;
  /** «Клиент согласился» names who said yes: the job's client (only text, no field — «Одна ДС» №4) */
  clientName: string;
  /** the job's client: the text under the signature is in their language (rule 7) */
  customerId?: ID;
  /** who sees the sums: the tech does not (spec 82 §7) */
  showMoney: boolean;
  /** #3867 (crm review п.1): a minus approved past what is billed — the job opens the credit note's choice once the toast is gone */
  onCreditNote?: (changeOrderId: ID) => void;
}) {
  const store = useStore();
  const { db } = store;
  const { t, money } = useI18n();
  const toast = useToast();
  const form = useRequiredForm();
  const [lines, setLines] = useState<CustomLine[]>([]);
  // #3854 «Убрать из работ»: the lines that take work away (their price goes with a minus)
  const [minus, setMinus] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  // a new item opens on its name (as the estimate); a catalog line comes folded (Одна ДС №4, 02.12)
  const [fresh, setFresh] = useState<string | null>(null);
  const [page, setPage] = useState<"form" | "catalog" | "sign">("form");
  // #5522: over the signed work the client's «yes» is never chosen beforehand
  const start: ChangeOrderWay | null = made ? null : "manual";
  const [way, setWay] = useState<ChangeOrderWay | null>(start);
  const [q, setQ] = useState("");

  // #5065: the number fields of the lines that hold a text which is not the number («12x»): the line keeps the number from before, so the
  // sheet's button, a fold of the line and a step to the catalog lead to the field first — nothing goes on a number the person typed over
  const badNums = useRef(new Set<string>());
  const wrongNumbers = (): Problem[] =>
    lines.flatMap((l) =>
      ([["qty", "est.row.needQty"], ["price", "est.row.needPrice"]] as const)
        .filter(([f]) => badNums.current.has(rowFieldId(l.id, f)))
        .map(([f, key]) => ({ id: rowFieldId(l.id, f), text: t(key) })),
    );
  const bad = (id: ID, f: "name" | "qty" | "price" | "cost", on: boolean) => {
    const k = rowFieldId(id, f);
    if (on) badNums.current.add(k);
    else badNums.current.delete(k);
  };
  // #5065: one press — one change order: a second tap before the sheet goes finds the press taken (as «Принять оплату»)
  const taken = useRef(false);
  useEffect(() => {
    if (visible) taken.current = false;
  }, [visible]);
  const settled = (go: () => void) => {
    const w = wrongNumbers();
    if (w.length) form.submit(w, () => {});
    else go();
  };

  const tax = changeOrderTax(db, jobId);
  const [keep, setKeep] = useState(0);
  const badKeep = useRef(false);
  const makeDoc = made?.doc;
  const doc = useMemo(() => (makeDoc && visible ? makeDoc(keep) : null), [makeDoc, visible, keep]);
  const bought = useMemo(() => (doc && doc.amountCents < 0 ? boughtAlready(jobMaterialRows(db, jobId, modulePurchaseLines(db, jobId)), doc.lines) : []), [doc, db, jobId]);
  const signedMoney = (cents: number) => `${cents < 0 ? "−" : cents > 0 ? "+" : ""}${money(Math.abs(cents))}`;
  const coLines = made ? (doc?.lines ?? []) : lines.map((l) =>
    toChangeOrderLine(l, showMoney, minus.has(l.id)),
  );
  const { amountCents } = changeOrderCount(coLines, tax);
  const ready = made ? !!doc?.ready : sheetReady(lines);
  // #3866 (spec 82 §14.3 Ф4, Ф5; rule 5 — no countdown): the yes makes a new invoice that goes to the client at once — said
  // over the step before the tap («что будет», MainAction.note); the tech sees no sums — the words without one
  const newInvoice = ready && way && way !== "link" ? newInvoiceCents(db, jobId, amountCents) : null;
  const newInvoiceNote = newInvoice === null ? undefined : showMoney ? t("chg.newInvoice", { amount: money(newInvoice) }) : t("chg.newInvoiceNoSum");
  // #3867 (spec 82 §15.7): a minus past what is not billed and unpaid is no longer refused — the rest is a credit note, said
  // over the step before the tap (who sees sums: «Сверх выставленного $X — кредит-нота…»; the tech: «Офис вернёт или зачтёт
  // разницу»). Only a minus larger than the whole job is refused (the server's below_billed) — said under the lines, as before
  const limit = removeLimitCents(db, jobId);
  const credit = ready && way && overRemoveLimit(amountCents, limit) ? -amountCents - limit : 0;
  const wholeJob = db.jobs.find((j) => j.id === jobId);
  const jobCents = wholeJob?.amountCents ?? 0;
  const over = overWholeJob(wholeJob, amountCents);
  const creditNote = credit > 0 && !over ? (showMoney ? t("chg.creditNote", { amount: money(credit) }) : t("chg.creditNoteNoSum")) : undefined;
  // DS §11 п.3: the main button is always on — pressed with no line it says so under «Из каталога», scrolls there, vibrates
  const linesField = form.field("chg-lines");
  const keepField = form.field("chg-keep");
  const needText = made ? (doc ? t("chg.sig.needPrice") : t("chg.sig.unknown")) : t("chg.needLine");
  // the limit is said on the lines themselves (their frame, the error under them), not on «Из каталога» (design review)
  const limitField = form.field("chg-limit");
  const problems = !ready
    ? [{ id: "chg-lines", text: needText }]
    : doc && (badKeep.current || keep > doc.keepMaxCents)
      ? [{ id: "chg-keep", text: t("chg.sig.keepMax", { max: money(doc.keepMaxCents) }) }]
    : over
      ? [
          {
            id: "chg-limit",
            text: showMoney ? t("chg.removeAboveJob", { max: money(jobCents) }) : t("chg.removeAboveJobNoSum"),
          },
        ]
      : [];

  const catalog = useMemo(
    () =>
      usableItems(db.catalog)
        .filter((x) => itemFound(x, q, t))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [db.catalog, q, t],
  );
  const nameOf = useMemo(() => listNames(usableItems(db.catalog), t), [db.catalog, t]);

  const reset = () => {
    setLines([]);
    setMinus(new Set());
    setKeep(0);
    setOpen(null);
    setPage("form");
    setWay(start);
    setQ("");
  };
  const close = () => {
    reset();
    onClose();
  };

  const api: RowApi = {
    open: (id) => settled(() => setOpen((cur) => (cur === id ? null : id))),
    close: () => settled(() => setOpen(null)),
    change: (id, patch) =>
      setLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l))),
    action: (id, a) =>
      a === "delete"
        ? (setLines((ls) => ls.filter((l) => l.id !== id)),
          setMinus((m) => new Set([...m].filter((x) => x !== id))))
        : undefined,
    bad,
    openInCatalog: () => {},
  };

  /** false — refused, nothing is left behind: the next press may try again */
  const add = (svg?: string, shown?: ConsentShown) => {
    if (!ready || !way || taken.current) return;
    taken.current = true;
    if (!put(svg, shown)) taken.current = false;
  };
  const refused = (key: DictKey) => {
    toast.show(t(key), undefined, { tone: "bad" });
    return false;
  };
  const put = (svg?: string, shown?: ConsentShown): boolean => {
    if (!way) return false;
    const saved = store.saveChangeOrder({ ...(doc ? { id: doc.id } : {}), jobId, lines: coLines, ...(made ? { reason: made.reason } : {}) });
    if (!saved.ok) return refused(`chg.err.${saved.reason}`);
    if (way === "link") return sendLink(saved.id, saved.undo);
    const ok = store.approveChangeOrder(saved.id, way, svg, shown);
    if (!ok.ok) {
      // the client's yes cannot be kept (below what is billed, the job closed): the draft just saved goes too — no draft
      // left behind with no way to it, and the next «Добавить» makes no second one (crm review п.1)
      store.deleteChangeOrder(saved.id);
      return refused(`chg.err.${ok.reason}`);
    }
    haptics.success();
    // «Вернуть» takes back the whole of it: the approval and the change order itself (rule 5)
    toast.show(
      store.online ? (made ? doneText(t, made.title, signedMoney(amountCents)) : t("chg.added")) : t("offline.queued"),
      store.undoTogether([saved.undo, ok.undo]),
    );
    if (credit > 0 && showMoney) onCreditNote?.(saved.id);
    made?.onDone("agreed", saved.id);
    close();
    // #5330: signed here — the card, where «Send the client a copy» stands by the signature (not the technician: no link for him;
    // not over the credit note's choice, which the job opens)
    if (way === "on_site" && store.role !== "tech" && !(credit > 0 && showMoney)) router.push(`/change-order/${saved.id}`);
    return true;
  };

  // #3853 (spec 82 §14.2 Р3): «Отправить ссылку клиенту» — the draft is sent (status «Отправлены»), the client answers on
  // their page; the card opens, where «⋯ → Скопировать ссылку» gives the link (#3768). «Вернуть» takes back the send and the
  // change order together (rule 5) — no draft left behind; a refused send takes the draft just saved away, as a refused «yes»
  const sendLink = (id: ID, savedUndo: GuardedUndo): boolean => {
    const r = store.sendChangeOrder(id);
    if (!r.ok) {
      store.deleteChangeOrder(id);
      return refused(`chg.err.${r.reason}`);
    }
    haptics.success();
    // #5522: a link is not a letter: it is «sent» once the person sends it — the card opens with the ways to
    void linkMade(id);
    toast.show(store.online ? t("chg.link.ready") : t("offline.queued"), store.undoTogether([savedUndo, r.undo]));
    made?.onDone("sent", id);
    close();
    router.push(`/change-order/${id}?send=1`);
    return true;
  };

  const footer =
    page === "form" && (made || way !== "on_site") ? (
      <MainStep
        placement="bar"
        main={{
          // #3853: the link way — «Отправить клиенту»; a minus in all — «Убрать · −$X», never «Добавить · −$X» (design review #3854)
          label: addLabel(
            made ? wayStep(t, way) : way === "link" ? t("chg.sendMenu") : amountCents < 0 ? t("chg.removeAdd") : t("chg.add"),
            amountCents,
            showMoney,
            money,
          ),
          disabled: ready && !way,
          onPress: () => form.submit([...wrongNumbers(), ...problems], () => (made && way === "on_site" ? setPage("sign") : add())),
          reason: ready ? (way ? (newInvoiceNote ?? creditNote) : t("chg.sig.choose")) : needText,
          note: ready && (newInvoiceNote || creditNote) ? true : undefined,
          testID: "chg-add",
        }}
      />
    ) : undefined;

  const signing = (
    <View testID="chg-sign" style={{ gap: space[3] }}>
      {/* #5522: a page of its own — what the client signs, in their words */}
      {made ? <T v="heading">{made.reason}</T> : null}
      {made ? coLines.map((l) => <T key={l.id} v="body">{l.made?.role === "part" ? `${l.name} — ${qtyText(tFor(docLanguageFor(db, { customerId })), l)}` : l.name}</T>) : null}
      {/* #3744 (founder: «Да показывать сумму»): the client signs a sum they see — «Итого +$X» over the pad, in THEIR
          language; the tech sees it here only, at the client's signature (nowhere else in the sheet) */}
      <View testID="chg-sign-total">
        <RowView style={{ justifyContent: "space-between" }}>
          <T v="heading">
            {tFor(docLanguageFor(db, { customerId }))("chg.total")}
          </T>
          <T v="title" tabular>
            {`${amountCents < 0 ? "−" : "+"}${money(Math.abs(amountCents))}`}
          </T>
        </RowView>
      </View>
      {/* #3866: the client signs here — what follows is said to them, in THEIR language (rule 7, #3646) */}
      {newInvoice !== null ? (
        <View testID="chg-new-invoice">
          <T v="caption" tone="mut">
            {tFor(docLanguageFor(db, { customerId }))("chg.newInvoiceClient", { amount: money(newInvoice) })}
          </T>
        </View>
      ) : null}
      {/* #3867: the client signs a minus past what they paid — told in THEIR language what is owed back to them */}
      {creditNote ? (
        <View testID="chg-credit-note">
          <T v="caption" tone="mut">
            {tFor(docLanguageFor(db, { customerId }))("chg.creditNoteClient", { amount: money(credit) })}
          </T>
        </View>
      ) : null}
      {/* the client signs in THEIR language (rule 7, #3646); another line, sum or client — the consent and the stroke start over */}
      <I18nOverride lang={docLanguageFor(db, { customerId })}>
        <ChangeOrderSign company={companyForPortal(store.db, store.companyName ?? "").name} key={JSON.stringify([customerId, amountCents, coLines])} testID="chg-consent" onSign={(svg, shown) => form.submit([...wrongNumbers(), ...problems], () => add(svg, shown))} />
      </I18nOverride>
    </View>
  );

  return (
    <Sheet
      visible={visible}
      onClose={close}
      title={page === "catalog" ? t("ue.fromCatalog") : page === "sign" ? tFor(docLanguageFor(db, { customerId }))("chg.signTitle") : t("chg.title")}
      height="large"
      help={page !== "form" ? undefined : made
        ? { body: signedHelp(t, made.title, amountCents, money), ...(wholeJob?.estimateId ? { to: { href: `/estimate/${wholeJob.estimateId}` as Href, label: t("chg.sig.help.to") } } : {}) }
        : { body: t(showMoney ? "c5280.sheet.changeOrder" : "c5280.tech.changeSheet") }}
      dirty={lines.length > 0 || keep > 0}
      onBack={page !== "form" ? () => setPage("form") : undefined}
      footer={footer}
    >
      {page === "catalog" ? (
        <View testID="chg-catalog" style={{ gap: space[3] }}>
          <TextField
            type="search"
            value={q}
            onChangeText={setQ}
            placeholder={t("ue.catalogSearch")}
            icon="search"
          />
          <Card>
            {catalog.length === 0 ? (
              <T v="body" tone="mut">
                {t("cat.empty")}
              </T>
            ) : (
              catalog.map((it, i) => (
                <View key={it.id} testID={`chg-cat-${it.id}`}>
                  {i > 0 ? <Divider /> : null}
                  <ListRow
                    chevron={false}
                    title={nameOf(it)}
                    subtitle={
                      showMoney
                        ? `${t(kindLabel(it.kind))} · ${money(itemPrice(it, db.catalog))} / ${it.unit}`
                        : t(kindLabel(it.kind))
                    }
                    onPress={() => {
                      // a change order keeps no hidden line: what is added is what the client signs
                      const got = linesFromCatalog(it, db.catalog).map(({ clientVisible: _hidden, ...l }) => l);
                      setLines((ls) => [...ls, ...got]);
                      setOpen(null);
                      linesField.clear();
                      setQ("");
                      setPage("form");
                    }}
                  />
                </View>
              ))
            )}
          </Card>
        </View>
      ) : page === "sign" ? (
        signing
      ) : (
        <View testID="chg-sheet" style={{ gap: space[3] }}>
          {lines.length ? (
            <Anchored field={limitField}>
              <View testID="chg-lines" style={{ gap: space[2] }}>
                {lines.map((l) =>
                  showMoney ? (
                    <LineRow
                      key={l.id}
                      line={l}
                      open={open === l.id}
                      // «Убрать из работ»: the line's sum with a minus, as it counts (#3854)
                      total={
                        minus.has(l.id)
                          ? -rowFigures(l, true).total
                          : rowFigures(l, true).total
                      }
                      minus={minus.has(l.id)}
                      costsVisible={false}
                      form={form}
                      api={api}
                      autoFocus={fresh === l.id ? "name" : "qty"}
                    />
                  ) : (
                    // the tech (spec 82 §7: no sums): the line's name and its quantity only — no price, no sum
                    // DS §11 п.17 (#1411, #4120): the field straight on the sheet's glass — the line's name is its group's title
                    <View key={l.id} testID={`chg-line-${l.id}`}>
                      <FieldGroup
                        under
                        title={l.name}
                        right={
                          // a wrong pick goes as on the office's LineRow: the trash of the line (design review)
                          <IconButton
                            icon="trash"
                            label={t("job5.lines.remove")}
                            onPress={() => api.action(l.id, "delete")}
                            testID={`chg-line-del-${l.id}`}
                          />
                        }
                      >
                        <NumberField
                          kind="qty"
                          label={t("chg.qty")}
                          unit={l.unit}
                          qty={String(l.quantity)}
                          onChange={(quantity) =>
                            api.change(l.id, { quantity })
                          }
                          onBad={(on) => bad(l.id, "qty", on)}
                          field={form.field(rowFieldId(l.id, "qty"))}
                          testID={`chg-qty-${l.id}`}
                        />
                      </FieldGroup>
                    </View>
                  ),
                )}
              </View>
            </Anchored>
          ) : null}
          {made ? (
            <Anchored field={linesField}>
              {doc ? <SignedChangeForm title={made.title} doc={doc} drifted={doc.drifted} bought={bought} keep={keep} onKeep={setKeep} onPutKeep={() => form.focus("chg-keep")} onBadKeep={(on) => { badKeep.current = on; }} keepField={keepField} /> : null}
            </Anchored>
          ) : <Anchored field={linesField}>
            <Card>
              <ActionRow
                testID="chg-from-catalog"
                icon="catalog"
                label={t("ue.fromCatalog")}
                onPress={() => settled(() => setPage("catalog"))}
              />
              {showMoney ? <Divider /> : null}
              {/* a new item needs a price: the tech, who sees no sums, takes lines from the catalog only */}
              {showMoney ? (
                <ActionRow
                  testID="chg-new-line"
                  icon="plusCircle"
                  label={t("chg.newLine")}
                  onPress={() => settled(() => {
                    const l = newLine("service", { name: "", quantity: "1" });
                    setLines((ls) => [...ls, l]);
                    setFresh(l.id);
                    setOpen(l.id);
                    linesField.clear();
                  })}
                />
              ) : null}
              {showMoney ? <Divider /> : null}
              {/* #3854: less work than signed — a line with a minus (its price as it is, the sheet gives the sign); the tech,
                  who sees no sums, does not price it */}
              {showMoney ? (
                <ActionRow
                  testID="chg-remove-line"
                  icon="minusCircle"
                  label={t("chg.removeLine")}
                  onPress={() => settled(() => {
                    const l = newLine("service", { name: "", quantity: "1" });
                    setLines((ls) => [...ls, l]);
                    setMinus((m) => new Set([...m, l.id]));
                    setFresh(l.id);
                    setOpen(l.id);
                    linesField.clear();
                  })}
                />
              ) : null}
            </Card>
          </Anchored>}
          <SectionTitle title={t("chg.how")} />
          <ChoiceList<ChangeOrderWay>
            testID="chg-way"
            label={t("chg.how")}
            value={way}
            onChange={setWay}
            items={sheetWays(showMoney).map((key) =>
              key === "manual"
                ? { key, title: t("chg.way.manual"), subtitle: made ? wayText(t, key) : clientName || undefined, icon: "userCheck" as const }
                : key === "on_site"
                  ? { key, title: t("chg.way.onSite"), subtitle: made ? wayText(t, key) : undefined, icon: "signature" as const }
                  : { key, title: t("chg.way.link"), subtitle: made ? wayText(t, key) : t("chg.way.linkSub"), icon: "send" as const },
            )}
          />
          {/* #5161: the yes makes a new invoice — what comes off it by itself; not over the client's signature (the client holds the phone) */}
          {way === "manual" && newInvoice !== null && showMoney ? <NextInvoiceCredit jobId={jobId} amountCents={newInvoice} inForm testID="next-credit-co" /> : null}
          {way === "on_site" && !made ? signing : null}
        </View>
      )}
    </Sheet>
  );
}
