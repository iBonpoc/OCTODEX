/**
 * The window of one material of a job (docs/specs/90 §3.1, §3.2, #5318 PR 90-2): «Заказать» · «Со склада» (our own, a number) · «Не
 * заказывать», the number to order under it, «Сохранить». The same window from the list and from a draft's line. An earlier order that
 * does not say how much is in it is asked about here; a colour not chosen leads to where it is chosen.
 */
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { component, space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { Job } from "@/data/types";
import { useI18n } from "@/i18n";
import { QtyField, useWrongNumbers } from "@/features/fields";
import { materialForm, openChoice, rowName, rowNoColor, type RowChoice } from "@/features/jobMaterialsView";
import type { JobMaterialRow } from "@/features/jobMaterials";
import { Banner } from "@/ui/banner";
import { ChoiceList } from "@/ui/choiceList";
import { Button } from "@/ui/controls";
import { FieldError, useRequiredForm } from "@/ui/requiredForm";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { Sheet } from "@/ui/overlays";
import { useDraftToast } from "@/features/useDraftToast";
import { ButtonPair } from "@/ui/pairs";
import { T } from "@/ui/primitives";
import { Divider, RowView } from "@/ui/surfaces";

/** `rowKey` — null: closed. `readOnly` — a finished job or a need that cannot be told: seen, not changed */
export function JobMaterialSheet({ job, rows, rowKey, onClose, readOnly }: { job: Job; rows: JobMaterialRow[]; rowKey: string | null; onClose: () => void; readOnly?: boolean }) {
  // the last material stays while the sheet goes out
  const [held, setHeld] = useState(rowKey);
  if (rowKey && rowKey !== held) setHeld(rowKey);
  const row = rows.find((r) => r.key === held);
  return row ? <MaterialForm key={row.key} job={job} row={row} visible={!!rowKey} onClose={onClose} readOnly={readOnly} /> : null;
}

function MaterialForm({ job, row, visible, onClose, readOnly }: { job: Job; row: JobMaterialRow; visible: boolean; onClose: () => void; readOnly?: boolean }) {
  const store = useStore();
  const { db } = store;
  const { t } = useI18n();
  const toast = useDraftToast();
  const savedChoice = openChoice(row);
  const savedOwn = row.decision?.ownQty && Number(row.decision.ownQty) > 0 ? row.decision.ownQty : "";
  const [choice, setChoice] = useState<RowChoice>(savedChoice);
  const [own, setOwn] = useState(savedOwn);
  const [touched, setTouched] = useState(false);
  const [earlier, setEarlier] = useState("");
  const [asked, setAsked] = useState<string | null>(null);
  // opened again: as it is kept now
  useEffect(() => {
    if (!visible) return;
    setChoice(savedChoice);
    setOwn(savedOwn);
    setTouched(false);
    setEarlier("");
    setAsked(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);
  const form = useRequiredForm();
  const wrong = useWrongNumbers<"own" | "earlier">();
  const to = useRef<string | null>(null);
  const go = (href: string) => {
    to.current = href;
    onClose();
  };
  const exited = () => {
    const href = to.current;
    to.current = null;
    if (href) router.push(href as never);
  };
  const unit = row.item.unit;
  const what = { catalogItemId: row.item.id, ...(row.variant ? { variant: row.variant } : {}) };
  const over = choice === "own" && Number(own) > Number(row.need);
  const now = materialForm(row, choice, own, touched);
  const dirty = visible && !readOnly && now.dirty;
  const refused = (reason: string) =>
    toast.show(t(reason === "too_many" ? "stock90.tooMany" : reason === "bad_quantity" ? "stock90.onlyNeed" : reason === "not_needed" ? "stock90.notNeeded" : "stock90.cannot", { n: row.need, unit }), undefined, "keep");
  const save = () => {
    const problems = wrong.wrong.own ? [{ id: "own", text: t("num.bad.qty") }] : over ? [{ id: "own", text: t("stock90.onlyNeed", { n: row.need, unit }) }] : [];
    form.submit(problems, () => {
      if (!dirty) {
        onClose();
        return;
      }
      const r = store.setJobMaterial(job.id, what, choice === "skip" ? { skipped: true } : { ownQty: choice === "own" && own ? own : "0" });
      if (!r.ok) {
        refused(r.reason);
        return;
      }
      toast.show(t(choice === "skip" ? "stock90.toastSkip" : choice === "own" ? "stock90.toastOwn" : "stock90.toastOrder", { name: rowName(row) }), r.undo);
      onClose();
    });
  };
  const answer = (qty: string) => {
    const r = store.answerEarlierOrders(job.id, what, qty);
    if (!r.ok) {
      setAsked(r.reason);
      refused(r.reason);
      return;
    }
    toast.show(t("stock90.answered"), r.undo);
    onClose();
  };
  const orderIds = [...new Set([...row.inOrders.map((o) => o.orderId), ...row.draftIds, ...row.checkOrderIds])];
  const orderRow = (id: string) => {
    const o = (db.purchaseOrders ?? []).find((x) => x.id === id);
    if (!o) return null;
    const qty = row.inOrders.filter((x) => x.orderId === id).reduce((a, x) => a + Number(x.qty), 0);
    // a number comes from the server: an order not there yet is told in words
    const text = row.checkOrderIds.includes(id)
      ? o.number ? t("stock90.checkIn", { po: o.number }) : t("stock90.checkShort")
      : o.status === "draft"
        ? t("stock90.openDraft")
        : o.number ? t("stock90.inOrderQty", { po: o.number, qty: `${qty} ${unit}` }) : t("stock90.orderedNoNum", { qty: `${qty} ${unit}` });
    return <GroupRow key={id} testID={`mat-po-${id}`} title={text} subtitle={o.status === "draft" ? (db.suppliers ?? []).find((s) => s.id === o.supplierId)?.name ?? t("po.noSupplier") : undefined} chevron onPress={() => go(`/purchase-order/${id}`)} />;
  };
  const ready = row.ready;
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      onExited={exited}
      title={rowName(row)}
      dirty={dirty}
      onSave={save}
      footer={readOnly ? undefined : (
        <View style={{ gap: space[2] }}>
          {ready ? (
            <RowView style={{ justifyContent: "space-between" }}>
              <T v="heading">{t("stock90.toOrder")}</T>
              <View testID="mat-order">
                <T v="title" tabular>{`${now.order} ${unit}`}</T>
              </View>
            </RowView>
          ) : null}
          <View testID="mat-save">
            <Button label={t("ue.save")} icon="check" full onPress={save} />
          </View>
        </View>
      )}
    >
      <View style={{ gap: space[3] }} testID="mat-sheet">
        <View testID="mat-need"><T v="body" tone="mut">{t("stock90.need", { qty: `${row.need} ${unit}` })}</T></View>
        {rowNoColor(row) ? (
          <Banner
            tone="warn"
            testID="mat-no-color"
            title={t("stock90.noColor")}
            hint={t(job.estimateId ? "stock90.noColorHint" : "stock90.noColorHintJob")}
            action={job.estimateId ? { label: t("stock90.openEstimate"), onPress: () => go(`/estimate/${job.estimateId}`) } : { label: t("stock90.openJob"), onPress: () => go(`/job/${job.id}`) }}
          />
        ) : null}
        {!ready ? (
          <View style={{ gap: space[2] }} testID="mat-earlier">
            {/* a question, not a trouble: its answers are the field and the two buttons right below */}
            <Banner tone="info" title={t("stock90.checkTitle")} hint={t("stock90.checkHint")} />
            {asked === "too_many" ? <FieldError text={t("stock90.tooMany")} testID="mat-too-many" /> : null}
            {!readOnly ? (
              <>
                <RowView style={{ justifyContent: "space-between" }}>
                  <T v="body" style={{ flex: 1 }}>{t("stock90.earlierQty")}</T>
                  <View style={{ width: component.qtyFieldW }} testID="mat-earlier-qty">
                    <QtyField optional qty={earlier} a11yLabel={t("stock90.earlierQty")} onBad={wrong.on("earlier")} place={form.field("earlier")} onChange={setEarlier} />
                  </View>
                  <T v="caption" tone="mut">{unit}</T>
                </RowView>
                <ButtonPair
                  ids={{ main: "mat-earlier-count", second: "mat-earlier-skip" }}
                  main={{ label: t("stock90.count"), variant: "secondary", onPress: () => form.submit(wrong.wrong.earlier || !earlier ? [{ id: "earlier", text: t("num.bad.qty") }] : [], () => answer(earlier)) }}
                  second={{ label: t("stock90.dontCount"), variant: "ghost", onPress: () => answer("0") }}
                />
              </>
            ) : null}
          </View>
        ) : null}
        {!readOnly ? (
          <ChoiceList
            testID="mat-choice"
            label={t("stock90.whatToDo")}
            value={choice}
            onChange={(k) => {
              setTouched(true);
              setChoice(k);
            }}
            items={[
              { key: "order", title: t("stock90.choice.order") },
              { key: "own", title: t("stock90.choice.own"), subtitle: t("stock90.choice.ownSub") },
              { key: "skip", title: t("stock90.choice.skip"), subtitle: t("stock90.choice.skipHint") },
            ]}
          />
        ) : null}
        {!readOnly && choice === "own" ? (
          <View style={{ gap: space[1] }}>
            <RowView>
              <View style={{ flex: 1 }}>
                <T v="body">{t("stock90.ownQty")}</T>
                <T v="caption" tone="mut">{t("stock90.ownHint")}</T>
              </View>
              <View style={{ width: component.qtyFieldW }} testID="mat-own">
                <QtyField optional qty={own} a11yLabel={t("stock90.ownQty")} onBad={wrong.on("own")} place={form.field("own")} onChange={setOwn} />
              </View>
              <T v="caption" tone="mut">{unit}</T>
            </RowView>
            {over ? <FieldError text={t("stock90.onlyNeed", { n: row.need, unit })} testID="mat-own-over" /> : null}
          </View>
        ) : null}
        {orderIds.length ? (
          <>
            <Divider />
            <ListGroup>{orderIds.map(orderRow)}</ListGroup>
          </>
        ) : null}
      </View>
    </Sheet>
  );
}
