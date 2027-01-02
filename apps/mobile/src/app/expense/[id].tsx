import { useRef, useState } from "react";
import { ObjectScreen } from "@/ui/templates";
import { View } from "react-native";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useStore } from "@/data/store";
import type { Expense, ExpenseCategory, Photo } from "@/data/types";
import { NO_UNDO } from "@/data/undo";
import { canEditExpense, expenseChanges, expenseEditJobs, expenseExit, expenseHolds } from "@/features/expenseEdit";
import { expenseAmountCents } from "@/features/expenseAmount";
import { PhotoStrip } from "@/features/PhotoStrip";
import { expenseVendors } from "@/features/suppliers";
import { memberName } from "@/features/team";
import { useHelp } from "@/features/help/useHelp";
import { useI18n } from "@/i18n";
import { TextField } from "@/ui/controls";
import { NotFound } from "@/ui/emptyStates";
import { formatCents } from "@/ui/numberInput";
import { useToast } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { useRequiredForm } from "@/ui/requiredForm";
import { SelectField } from "@/ui/selectField";
import { FieldGroup, Screen } from "@/ui/surfaces";
import { useTrash } from "@/features/useTrash";
import { EditorScreen } from "@/ui/templates";
import { requiredIds } from "@/features/requiredFields";

const CATS: ExpenseCategory[] = ["materials", "fuel", "dump", "tools", "other"];
/** «Общий расход» and «Другое место…» in their lists (never the id of a job, never a store's name) */
const NONE = "none";
const OWN = "__own__";

/**
 * One expense, opened to look at its receipt or to correct it (#2009): the sum, the place, the kind, the job. Only for who may
 * correct it (features/expenseEdit): for the others there is no such screen, as for an expense that is gone.
 */
export default function ExpenseScreen() {
  const { id, jobId } = useLocalSearchParams<{ id: string; jobId?: string }>();
  const { t } = useI18n();
  const { db, role } = useStore();
  const help = useHelp("expense");
  const x = db.expenses.find((e) => e.id === id);
  const exit = expenseExit(role, db, jobId ?? x?.jobId);
  const back = () => (router.canGoBack() ? router.back() : router.replace(exit.href as Href));
  if (!x || !canEditExpense(role, db, x))
    return (
      <Screen title={t("exp.one")} back={back} help={help}>
        <NotFound testID="expense-not-found" title={t("exp.notFound")} listLabel={t(exit.label)} onList={() => router.replace(exit.href as Href)} />
      </Screen>
    );
  return <ExpenseForm key={x.id} x={x} back={back} />;
}

function ExpenseForm({ x, back }: { x: Expense; back: () => void }) {
  const { t, money, day } = useI18n();
  const store = useStore();
  const { db, role } = store;
  // «Сохранить» and «Удалить» leave without «Сохранить изменения?» (leaveGuard)
  const leave = useRef<(() => void) | null>(null);
  const go = () => {
    leave.current?.();
    back();
  };
  const trash = useTrash("expense", x.id, { after: go, testID: "expense-act-delete" }); // #5432
  const help = useHelp("expense");
  const toast = useToast();
  const form = useRequiredForm(requiredIds("expense/[id].tsx"));
  // what the person saw: the server takes the edit only over it (another phone's change meanwhile is never written over)
  const opened = useRef({ amountCents: x.amountCents, vendor: x.vendor, category: x.category, jobId: x.jobId }).current;
  const openedText = useRef(formatCents(x.amountCents)).current;
  const [amount, setAmount] = useState(openedText);
  const [vendor, setVendor] = useState(x.vendor);
  const [ownVendor, setOwnVendor] = useState(false);
  const [category, setCategory] = useState(x.category);
  const [jobId, setJobId] = useState(x.jobId);
  // two quick taps are one save: the second would take the toast's «Вернуть» away
  const saved = useRef(false);

  // an untouched sum stays as it is, also one the field cannot read back (a supplier's credit is below zero)
  const cents = amount === openedText ? opened.amountCents : expenseAmountCents(amount);
  const amountOk = amount === openedText || cents > 0;
  const { edit, was } = expenseChanges(opened, { amountCents: cents, vendor: vendor.trim() === opened.vendor.trim() ? opened.vendor : vendor.trim(), category, jobId });

  const vendors = expenseVendors(db);
  const places = opened.vendor.trim() && !vendors.includes(opened.vendor.trim()) ? [opened.vendor.trim(), ...vendors] : vendors;
  const jobs = expenseEditJobs(db, role, opened.jobId, t("exp.jobHidden"));
  const receipt: Photo[] = x.receiptUri || x.receiptFileId
    ? [{ id: x.receiptFileId ?? x.id, kind: "after", ...(x.receiptUri ? { uri: x.receiptUri } : {}), ...(x.receiptFailed ? { upload: { failed: x.receiptFailed, at: x.at } } : {}), ...(x.receiptPrep ? { prep: x.receiptPrep } : {}) }]
    : [];

  const missing = [
    ...(amountOk ? [] : [{ id: "amount", text: t("form.req.amount") }]),
    // «Другое место…» left empty is not «no place»: the old one would be lost without a word
    ...(ownVendor && !vendor.trim() ? [{ id: "vendor", text: t("exp.vendorOwnNeed") }] : []),
  ];
  const save = () =>
    form.submit(missing, () => {
      if (saved.current) return;
      saved.current = true;
      if (Object.keys(edit).length) {
        const undo = store.updateExpense(x.id, edit, was);
        // #5079: the chosen job became another person's deal while the form was open — not saved, said so, the form stays
        if (undo === NO_UNDO && !expenseHolds(x, edit)) {
          saved.current = false;
          toast.show(t("exp.foreignEditRefused"), undefined, { tone: "bad" });
          return;
        }
        toast.show(store.online ? t("exp.edited", { amount: money(cents) }) : t("offline.queued"), undo);
      }
      go();
    });

  return (
    <ObjectScreen<never> testID="expense-screen" {...({ mockSave: true } as any)} help={help} back={back} statusLine
      header={{ testID: "exp-head", title: vendor || t("exp.one"), record: `${t("exp.one")} · ${money(Math.round(Number(amount) * 100) || 0)}`, labels: { expand: t("ds.proto.expand"), collapse: t("ds.proto.collapse"), more: (n: number) => t("ds.proto.moreN", { n }) } }}
      sections={[]} section={undefined as never} onSection={() => {}} sectionsLabel="" more={trash.items} onMore={trash.run}>
      {receipt.length ? <PhotoStrip photos={receipt} title={t("exp.receipt")} onPrepare={() => store.preparePhotoAgain({ expenseId: x.id })} /> : null}
      <FieldGroup under={!receipt.length}>
        <TextField type="money" value={amount} onChangeText={setAmount} label={t("exp.amount")} float field={form.field("amount")} />
        <SelectField<string>
          testID="expense-vendor"
          labelOnBorder
          label={t("exp.vendor")}
          value={ownVendor ? OWN : vendor.trim() || null}
          items={[...places.map((v) => ({ key: v, label: v })), { key: OWN, label: t("exp.vendorOwn"), own: true }]}
          onChange={(v) => {
            setOwnVendor(v === OWN);
            setVendor(v === OWN ? "" : v);
          }}
        />
        {ownVendor ? <TextField type="company" value={vendor} onChangeText={setVendor} label={t("exp.vendorOwnLabel")} float field={form.field("vendor")} /> : null}
        <SelectField<ExpenseCategory> testID="expense-category" labelOnBorder label={t("exp.category")} value={category} onChange={setCategory} items={CATS.map((k) => ({ key: k, label: t(`exp.cat.${k}`) }))} />
        <SelectField<string>
          testID="expense-job"
          // over the field: the number and the title of a job take its whole width
          labelOnBorder
          label={t("exp.job")}
          value={jobId ?? NONE}
          onChange={(v) => setJobId(v === NONE ? null : v)}
          items={[{ key: NONE, label: t("exp.noJob"), top: true }, ...jobs]}
        />
        {/* in the content, not the header's state line: that one is only on a phone */}
        <View>
          {receipt.length ? null : <View testID="expense-no-receipt"><T v="caption" tone="mut">{t("card.tag.noReceipt")}</T></View>}
          <View testID="expense-by"><T v="caption" tone="mut">{t("exp.by", { who: [memberName(db, x.memberId, t), day(x.at)].filter(Boolean).join(" · ") })}</T></View>
          {x.updatedAt ? <View testID="expense-changed-by"><T v="caption" tone="mut">{t("exp.changedBy", { who: [memberName(db, x.updatedBy, t), day(x.updatedAt)].filter(Boolean).join(" · ") })}</T></View> : null}
        </View>
      </FieldGroup>
    </ObjectScreen>
  );
}
