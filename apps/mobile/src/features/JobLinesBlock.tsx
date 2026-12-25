/**
 * «Позиции» of a job made without an estimate (docs/specs/17-job.md §11.1, 3b-2): the lines as rows of one card (details
 * of one object, rule 12), the totals by the engine, the job's tax, the CA written-contract warning (no button: an
 * estimate approved later would make a second job). Owner / admin / office / sales change them; the technician only
 * reads (server: app.is_staff). A change below what is invoiced is refused here and on the server (db T69).
 */
import { cashOr, foreignJob } from "@/features/foreignDeal";
import { hidesPrices } from "@/features/techPrices";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { component, space } from "@octo/design-tokens";
import { dec, roundCents } from "@octo/estimating-engine";
import { useStore } from "@/data/store";
import { uid } from "@/features/estimateDoc";
import type { Job, JobLineItem, Role } from "@/data/types";
import { useI18n } from "@/i18n";
import { jobClientExempt, jobPricesHidden, lineChangeRefusal, linesEditable, linesOf, nextLinePosition, jobRateText, jobTaxShown, percentToRate, rateOnSwitch, shownLineQty, totalOf, withJobLine, withJobTax, withoutJobLine, type LineRefusal } from "@/features/jobLines";
import { Button, StatusChip, TextField } from "@/ui/controls";
import { ButtonPair } from "@/ui/pairs";
import { ToggleRow } from "@/ui/toggleRow";
import { T } from "@/ui/primitives";
import { Sheet, useToast } from "@/ui/overlays";
import { Divider, Card, ListRow, RowView, SectionTitle } from "@/ui/surfaces";
import { whenLate, type GuardedUndo } from "@/data/undo";
import { canEditJobMoney } from "@/features/billRights";
import { useUnsavedForm } from "@/ui/templates/useUnsavedForm";

/** who changes the type and tags of a job: the server's app.is_staff (owner, admin, office, sales); its lines and tax — canEditJobMoney (#2075) */
export const canEditJobLines = (role: Role) => role !== "tech";

/** "12.50" / "$1,200" → cents through the engine (rule 8); null when it is not a number */
function dollarsToCents(s: string): number | null {
  const clean = s.replace(/[^0-9.]/g, "");
  if (!clean || !/^\d*\.?\d*$/.test(clean) || clean === ".") return null;
  return roundCents(dec(clean).mul(100));
}
const centsToDollars = (c: number) => (c / 100).toFixed(2);

type Draft = { id: string; isNew: boolean; name: string; quantity: string; price: string; taxable: boolean; position: number };
const sameDraft = (a: Draft, b: Draft) => a.name === b.name && a.quantity === b.quantity && a.price === b.price && a.taxable === b.taxable;

const REFUSAL_KEY: Record<LineRefusal, "job5.lines.err.estimate" | "job5.lines.err.done" | "job5.lines.err.below"> = {
  estimate: "job5.lines.err.estimate",
  done: "job5.lines.err.done",
  belowInvoiced: "job5.lines.err.below",
};

export function JobLinesBlock({ job }: { job: Job }) {
  const store = useStore();
  const { db } = store;
  const { t, money: money0 } = useI18n();
  // #4986 PR-3: another person's deal of a salesman — «—» for every sum, no change of a line
  const foreign = foreignJob(db, job.id);
  const money = (cents: number) => cashOr(foreign, cents, money0);
  // #5146: the technician — what to do and how much of it, no price of a line
  // (by the role, or by the lines: the server gave them without prices — a person made office before the first reload)
  const hidden = jobPricesHidden(db, job.id);
  const noPrice = foreign || hidden || hidesPrices(store.role);
  const toast = useToast();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [orig, setOrig] = useState<Draft | null>(null);
  // #1219: the rate with up to four decimals (8.875 %), as the job keeps it (ppm, else the basis points)
  const [rate, setRate] = useState(jobRateText(job));
  // a rate that came from the server (another phone, a sync) shows here too
  useEffect(() => setRate(jobRateText(job)), [job.taxRateBps, job.taxRatePpm]);
  // #5358: a tax rate typed and not saved is asked before «Обновить»
  const saveRate = useRef<() => void>(() => {});
  const unsaved = useUnsavedForm({ dirty: !job.estimateId && !!job.taxEnabled && rate !== jobRateText(job), save: () => saveRate.current() });
  if (job.estimateId) return null;
  const lines = linesOf(db, job.id);
  const editable = !foreign && !hidden && linesEditable(job) && canEditJobMoney(store.role);
  const exempt = jobClientExempt(db, job);
  const totals = totalOf(lines, job);
  // «Отменить» may be refused (an invoice went out meanwhile): then say why, nothing changes
  const done = (msg: string, undo: GuardedUndo) => toast.show(store.online ? msg : t("offline.queued"), whenLate(undo, () => toast.show(t("job5.lines.err.undo"))));
  const refuse = (after: typeof db): boolean => {
    const r = lineChangeRefusal(db, after, job.id);
    if (r) toast.show(t(REFUSAL_KEY[r]));
    return !!r;
  };

  const open = (l?: JobLineItem) => {
    const d: Draft = l
      ? { id: l.id, isNew: false, name: l.name, quantity: l.quantity, price: centsToDollars(l.unitPriceCents), taxable: l.taxable, position: l.position }
      : { id: uid(), isNew: true, name: "", quantity: "1", price: "", taxable: true, position: nextLinePosition(db, job.id) };
    setOrig(d);
    setDraft(d);
  };
  const qtyOk = !!draft && /^\d*\.?\d+$/.test(draft.quantity.trim()) && dec(draft.quantity.trim()).gt(0);
  const priceCents = draft ? dollarsToCents(draft.price) : null;
  const ready = !!draft && draft.name.trim().length > 0 && qtyOk && priceCents !== null;
  const save = () => {
    if (!draft || !ready) return;
    const line: Omit<JobLineItem, "totalCents"> = {
      id: draft.id, jobId: job.id, position: draft.position, name: draft.name.trim(), quantity: draft.quantity.trim(), unitPriceCents: priceCents!, taxable: draft.taxable,
    };
    // refused: the sheet closes, the toast says why (the line stays as it was)
    if (refuse(withJobLine(db, line))) return setDraft(null);
    done(t("job5.lines.saved"), store.saveJobLine(line, draft.isNew));
    setDraft(null);
  };
  const remove = () => {
    if (!draft || draft.isNew) return setDraft(null);
    if (refuse(withoutJobLine(db, draft.id))) return setDraft(null);
    done(t("job5.lines.removed"), store.removeJobLine(draft.id));
    setDraft(null);
  };
  /** the switch (`typed` absent) or the rate field's «Сохранить» — a typed 0 % stays 0 % */
  const setTax = (taxEnabled: boolean, typed?: string) => {
    // switched off: the rate stays as the job has it; on with no rate yet — the standard one (#5147)
    const parsed = taxEnabled ? (typed === undefined ? rateOnSwitch(job, db.company) : percentToRate(typed)) : { taxRateBps: job.taxRateBps ?? 0, ...(job.taxRatePpm !== undefined ? { taxRatePpm: job.taxRatePpm } : {}) };
    if (parsed === null) return toast.show(t("job5.lines.err.rate"));
    const set = { taxEnabled, ...parsed };
    if (refuse(withJobTax(db, job.id, set))) return;
    // what was typed and not saved goes: the field shows the rate that counts
    setRate(jobRateText(set));
    done(t("job5.lines.taxSaved"), store.setJobTax(job.id, set));
  };
  saveRate.current = () => setTax(true, rate);

  // #5154: the company does not charge sales tax and this job has none of its own — no switch
  const taxRow = jobTaxShown(job, db.company);

  return (
    <View style={{ gap: space[2] }}>
      <SectionTitle title={t("job5.lines.title")} right={editable ? <Button testID="job-lines-add" label={t("job5.lines.add")} icon="plus" size="sm" variant="ghost" tone="acc" onPress={() => open()} /> : undefined} />
      {lines.length ? (
        <Card>
          {lines.map((l) => (
            <View key={l.id} testID={`job-line-${l.id}`}>
              <ListRow
                title={l.name}
                subtitle={`${shownLineQty(l.quantity)}${noPrice ? "" : ` × ${money(l.unitPriceCents)}`}${l.taxable || !taxRow || (noPrice && !foreign) ? "" : ` · ${t("job5.lines.noTax")}`}`}
                right={noPrice ? undefined : <T v="body" tabular>{money(l.totalCents)}</T>}
                onPress={editable ? () => open(l) : undefined}
                minHeight={component.rowCompact}
              />
            </View>
          ))}
          {/* #5105: the technician reads the lines, never the job's totals */}
          {noPrice ? null : (<>
          <Divider />
          <RowView style={{ justifyContent: "space-between" }}>
            <T v="body" tone="mut">{t("job5.lines.subtotal")}</T>
            <T v="body" tabular>{money(totals.subtotal)}</T>
          </RowView>
          {job.taxEnabled ? (
            <View testID="job-tax-line">
              <RowView style={{ justifyContent: "space-between" }}>
                <T v="body" tone="mut">{t("job5.lines.tax", { rate: jobRateText(job) })}</T>
                <T v="body" tabular>{money(totals.tax)}</T>
              </RowView>
            </View>
          ) : null}
          <View testID="job-lines-total">
            <RowView style={{ justifyContent: "space-between" }}>
              <T v="heading">{t("job5.lines.total")}</T>
              <T v="title" tabular>{money(totals.total)}</T>
            </RowView>
          </View>
          </>)}
        </Card>
      ) : (
        <T v="caption" tone="mut">{t(hidesPrices(store.role) ? "techPrice.noLines" : "job5.lines.empty")}</T>
      )}
      {editable && lines.length && exempt && !job.taxEnabled && taxRow ? (
        <T v="caption" tone="mut">{t("job5.lines.exempt")}</T>
      ) : null}
      {editable && lines.length && taxRow && (!exempt || job.taxEnabled) ? (
        <Card>
          <View testID="job-tax-toggle">
            {/* on / off of one property — a row with its switch (spec 56 §3 row 2) */}
            <ToggleRow variant="row" label={t("job5.lines.taxToggle")} value={!!job.taxEnabled} onChange={(on) => setTax(on)} />
          </View>
          {job.taxEnabled ? (
            <RowView>
              {unsaved.sheet}
              <View testID="job-tax-rate" style={{ flex: 1 }}>
                <TextField type="percent" value={rate} onChangeText={setRate} placeholder={t("job5.lines.rate")} />
              </View>
              <View testID="job-tax-save">
                <Button label={t("job5.lines.rateSave")} size="sm" variant="secondary" onPress={() => setTax(true, rate)} />
              </View>
            </RowView>
          ) : null}
        </Card>
      ) : null}

      <Sheet visible={!!draft} onClose={() => setDraft(null)} title={draft?.isNew ? t("job5.lines.add") : t("job5.lines.edit")} dirty={!!draft && !!orig && !sameDraft(draft, orig)} onSave={ready ? save : undefined}>
        {draft ? (
          <View style={{ gap: space[3] }}>
            <TextField type="text" value={draft.name} onChangeText={(name) => setDraft({ ...draft, name })} placeholder={t("job5.lines.name")} />
            <RowView>
              <View style={{ flex: 1 }}>
                <TextField type="number" value={draft.quantity} onChangeText={(quantity) => setDraft({ ...draft, quantity })} placeholder={t("job5.lines.qty")} />
              </View>
              <View style={{ flex: 1 }}>
                <TextField type="money" value={draft.price} onChangeText={(price) => setDraft({ ...draft, price })} placeholder={t("job5.lines.price")} icon="dollar" />
              </View>
            </RowView>
            {taxRow ? <ToggleRow testID="job-line-taxable" label={t("job5.lines.taxable")} value={draft.taxable} onChange={(taxable) => setDraft({ ...draft, taxable })} /> : null}
            <ButtonPair
              main={{ label: t("ue.save"), icon: "check", disabled: !ready, onPress: save }}
              second={!draft.isNew ? { label: t("job5.lines.remove"), icon: "trash", variant: "ghost", onPress: remove } : null}
            />
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}

