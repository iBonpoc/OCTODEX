import { FormBottom, LOOK, RowCard } from "@/ui/formLook";
import { useHelp } from "@/features/help/useHelp";
import { useRequiredForm } from "@/ui/requiredForm";
import { useRef, useState } from "react";
import { Image, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { radius, space, component } from "@octo/design-tokens";
import { expenseAmountCents } from "@/features/expenseAmount";
import { useStore } from "@/data/store";
import { NO_UNDO } from "@/data/undo";
import { canStartExpense, expenseJobAsked, expenseJobDefault, expenseJobOptions, myVisitsToday } from "@/features/expenseJobs";
import { meIsSub } from "@/nav/sections";
import type { ExpenseCategory } from "@/data/types";
import { useI18n } from "@/i18n";
import { Button, ChoiceChips, TextField } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { useToast } from "@/ui/overlays";
import { StatusNote } from "@/ui/statusNote";
import { Empty, FieldGroup, Screen } from "@/ui/surfaces";
import { expenseVendors } from "@/features/suppliers";
import { prepPicked, type PickedPhoto } from "@/data/photoShrink";
import { requiredIds } from "@/features/requiredFields";

const CATS: ExpenseCategory[] = ["materials", "fuel", "dump", "tools", "other"];

/** Receipt → expense, linked to a job so job profit is real. AI reading of the receipt comes in wave 6. */
export default function NewExpense() {
  const { t, money } = useI18n();
  const help = useHelp("expenseNew");
  const { db, addExpense, online } = useStore();
  const toast = useToast();
  const [amount, setAmount] = useState("");
  // #3231: the company's suppliers and its past stores; nothing picked for the person — a wrong store is worse than none
  const VENDORS = expenseVendors(db);
  const [vendor, setVendor] = useState("");
  const [category, setCategory] = useState<ExpenseCategory>("materials");
  const todays = myVisitsToday(db);
  // a subcontractor: only a job of his today, never «Общий расход» (Р-8a: the server refuses it)
  const asked = expenseJobAsked(db, expenseJobOptions(db, todays, meIsSub(db)), useLocalSearchParams<{ jobId?: string }>().jobId, meIsSub(db));
  const opts = asked.options;
  const [jobId, setJobId] = useState<string>(asked.jobId ?? (asked.refused !== undefined ? "" : expenseJobDefault(opts, todays)));
  const can = canStartExpense(opts);
  // #1558: the receipt made anew, or (not made yet) its original kept on this phone only — «preparing»
  const [picked, setPicked] = useState<PickedPhoto | undefined>();
  const photo = picked ? ("uri" in picked ? picked.uri : picked.preparing.uri) : undefined;
  // money through the engine, the app's one money parser (rule 8, #1537; features/expenseAmount)
  const cents = expenseAmountCents(amount);
  const ok = cents > 0;
  const form = useRequiredForm(requiredIds("expense/new.tsx"));
  // two quick taps are one expense (as on the expense's own screen)
  const saved = useRef(false);
  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const pick = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 }).catch(() => null);
    // the receipt made smaller before it is kept (#642)
    const got = await prepPicked(res);
    if (got) setPicked(got);
  };
  const jobs = [
    ...(opts.allowNone ? [{ key: "none", label: t("exp.noJob") }] : []),
    // the job by its number and title, not the client's name (#1427 053)
    ...opts.jobs,
  ];
  // a subcontractor without a job today: nothing to fill in — why, and the way back
  if (!can)
    return (
      <Screen title={t("exp.title")} back={back}>
        <Empty icon="wallet" title={t("exp.subNoJob")} hint={t("exp.subNoJobHint")} action={<Button label={t("common.back")} variant="secondary" onPress={back} />} testID="expense-sub-no-job" />
      </Screen>
    );
  const saveButton = (
      <Button
        label={t("exp.save")}
        icon={LOOK ? undefined : "check"}
        size={LOOK ? "bar" : undefined}
        full
        testID="expense-save"
        onPress={() =>
          form.submit(ok ? [] : [{ id: "amount", text: t("form.req.amount") }], () => {
          // #5208: nothing chosen after a refused job — the cost goes nowhere by itself
          if (!jobId) return toast.show(t("c5105.expPick"), undefined, { tone: "bad" });
          if (saved.current) return;
          const undo = addExpense({ jobId: jobId === "none" ? null : jobId, vendor, category, amountCents: cents }, picked);
          // #5079: the job became another person's deal while the form was open — not recorded, said so, what was entered stays.
          // «Общий расход» is not put there by itself: the next tap would record another job's cost as the company's
          if (undo === NO_UNDO) {
            toast.show(t("exp.foreignRefused"), undefined, { tone: "bad" });
            return;
          }
          saved.current = true;
          toast.show(online ? t("exp.saved", { amount: money(cents) }) : t("offline.queued"), undo);
          back();
          })
        }
      />
  );
  return (
    <Screen footerFlush={!!LOOK} footer={LOOK ? <FormBottom>{saveButton}</FormBottom> : undefined} form title={t("exp.title")} help={help} back={back}>
      {/* the fields straight on the background, no card around them (DS §11 п.17, #1411) */}
      <FieldGroup>
        {LOOK === "A" ? (
          <>
            <Button label={t("exp.photo")} icon="camera" variant="secondary" full onPress={pick} testID="expense-photo" />
            {photo ? <Image source={{ uri: photo }} style={{ width: "100%", height: component.mediaH, borderRadius: radius.inner }} resizeMode="cover" /> : null}
            <T v="caption" tone="mut">{t("exp.aiNote")}</T>
            <TextField type="money" headline value={amount} onChangeText={setAmount} label={t("exp.amount")} prefix="$" field={form.field("amount")} />
            <RowCard>
              {VENDORS.length ? <ChoiceChips label={t("exp.vendor")} testID="expense-vendor" value={vendor} onChange={setVendor} items={VENDORS.map((v) => ({ key: v, label: v }))} /> : null}
              <ChoiceChips<ExpenseCategory> label={t("exp.category")} testID="expense-category" value={category} onChange={setCategory} items={CATS.map((c) => ({ key: c, label: t(`exp.cat.${c}`) }))} />
              <ChoiceChips label="Работа" testID="expense-job" value={jobId} onChange={setJobId} items={jobs} />
            </RowCard>
          </>
        ) : (<>
        <Button label={t("exp.photo")} icon="camera" variant="secondary" full={!!LOOK} onPress={pick} testID="expense-photo" />
        {photo ? <Image source={{ uri: photo }} style={{ width: "100%", height: component.mediaH, borderRadius: radius.inner }} resizeMode="cover" /> : null}
        <T v="caption" tone="mut">
          {t("exp.aiNote")}
        </T>
        <TextField type="money" value={amount} onChangeText={setAmount} placeholder={t("exp.amount")} label={t("exp.amount")} float icon="dollar" field={form.field("amount")} />
        {VENDORS.length ? <ChoiceChips label={t("exp.vendor")} testID="expense-vendor" value={vendor} onChange={setVendor} items={VENDORS.map((v) => ({ key: v, label: v }))} /> : null}
        <ChoiceChips<ExpenseCategory> label={t("exp.category")} testID="expense-category" value={category} onChange={setCategory} items={CATS.map((c) => ({ key: c, label: t(`exp.cat.${c}`) }))} />
        <ChoiceChips label={t("exp.job")} testID="expense-job" value={jobId} onChange={setJobId} items={jobs} />
        </>)}
        {asked.refused !== undefined && !asked.foreign ? (
          <View testID="expense-job-refused">
            <StatusNote tone="info">{t("c5105.expRefused", { job: asked.refused || t("c5105.expThisJob") })}</StatusNote>
          </View>
        ) : null}
        {/* #5079: his visit's job is another person's deal — why it is not in the list and who records its expense */}
        {opts.foreignHidden || asked.foreign ? (
          <View testID="expense-job-foreign">
            <T v="caption" tone="mut">
              {t("exp.foreignHidden")}
            </T>
          </View>
        ) : null}
      </FieldGroup>
      {LOOK ? null : saveButton}
    </Screen>
  );
}
