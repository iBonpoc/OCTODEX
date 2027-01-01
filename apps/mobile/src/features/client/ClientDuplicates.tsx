import { useEffect, useMemo, useState } from "react";
import { useHeldSheet } from "@/ui/heldSheet";
import { router } from "expo-router";
import { statusIcon } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { Customer } from "@/data/types";
import { canMarkNotDuplicate, canMergeClients, canSeeClientDups, defaultKeep, duplicatesOf, mergeSummary, type ClientDup } from "@/features/clientDuplicates";
import { statusOf } from "@/features/clients";
import { useI18n, type DictKey } from "@/i18n";
import { Button } from "@/ui/controls";
import { OptionRows } from "@/ui/optionRow";
import { ButtonPair } from "@/ui/pairs";
import { T } from "@/ui/primitives";
import { Sheet, useToast } from "@/ui/overlays";
import { CardGrid, ListCard } from "@/ui/listCard";
import { SheetFooter } from "@/ui/sheetFooter";
import { ActionRow } from "@/ui/multiValueField";

/**
 * «Возможный дубль» on the client card (docs/specs/04 §13): every other live client with the same phone, email or address —
 * related objects, compact cards (rule 12). Tap → the sheet: which card stays, what moves, «Слить» (owner / admin) after
 * a confirmation, «Не дубль» (the office), «Открыть». The office's only: a tech sees nothing here.
 */
export function ClientDupCards({ c }: { c: Customer }) {
  const { db, role } = useStore();
  const { t } = useI18n();
  const [open, setOpen] = useState<ClientDup | null>(null);
  const held = useHeldSheet(open); // the sheet goes out before it is unmounted (#1163)
  const dups = useMemo(() => (canSeeClientDups(role) ? duplicatesOf(db, c.id) : []), [role, db.customers, db.properties, c.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!dups.length) return null;
  return (
    <>
      <CardGrid>
        {dups.map((d) => (
          <ListCard
            key={d.customer.id}
            density="compact"
            testID={`client-dup-${d.customer.id}`}
            lead={{ kind: "icon", icon: statusIcon.warn, tone: "warn" }}
            title={t("clientDup.title", { name: d.customer.name })}
            when={[d.reasons.map((r) => t(`clientDup.why.${r}` as DictKey)).join(", "), d.customer.number].filter(Boolean).join(" · ")}
            edge="warn"
            onPress={() => setOpen(d)}
          />
        ))}
      </CardGrid>
      {held.value ? <MergeSheet key={held.opening} here={c} other={held.value.customer} visible={held.visible} onExited={held.onExited} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function MergeSheet({ here, other, onClose, visible, onExited }: { here: Customer; other: Customer; onClose: () => void; visible: boolean; onExited: () => void }) {
  const store = useStore();
  const { db, role } = store;
  const { t } = useI18n();
  const toast = useToast();
  const [keep, setKeep] = useState(() => defaultKeep(db, here.id, other.id));
  const [asking, setAsking] = useState(false);
  useEffect(() => setAsking(false), [keep]);
  const kept = keep === here.id ? here : other;
  const drop = keep === here.id ? other : here;
  const s = mergeSummary(db, drop.id);
  // only what is there: «людей 1, объектов 1», not a row of zeros
  const what = (Object.keys(s) as (keyof typeof s)[])
    .filter((k) => s[k] > 0)
    .map((k) => t(`clientDup.n.${k}` as DictKey, { n: s[k] }))
    .join(", ");
  const dns = statusOf(here) === "do_not_service" || statusOf(other) === "do_not_service";
  const merge = () => {
    const undo = store.mergeCustomers(kept.id, drop.id);
    onClose();
    // the card on screen went into the other: show the one that stays
    if (drop.id === here.id) router.replace(`/client/${kept.id}`);
    toast.show(t("clientDup.done", { name: kept.name }), undo);
  };
  const notDup = () => {
    const undo = store.markNotDuplicate(here.id, other.id);
    onClose();
    toast.show(t("clientDup.notDupDone", { name: other.name }), undo);
  };
  return (
    <Sheet visible={visible} onExited={onExited} onClose={onClose} title={t("clientDup.sheetTitle")}>
      <T v="caption" tone="mut">
        {t("clientDup.keep")}
      </T>
      {/* which card stays — rows with a check (DS §9 А2а), the number under the name */}
      <OptionRows<string> testID="client-dup-keep" label={t("clientDup.keep")} value={keep} onChange={setKeep} items={[here, other].map((x) => ({ key: x.id, title: x.name, subtitle: x.number }))} />
      <T v="body">{t("clientDup.moves", { name: kept.name, what: what || t("clientDup.n.none") })}</T>
      <T v="caption" tone="mut">
        {t("clientDup.fill")}
      </T>
      {!!here.taxExempt !== !!other.taxExempt ? (
        <T v="caption" tone="mut">
          {t("clientDup.taxExempt")}
        </T>
      ) : null}
      {dns ? (
        <T v="caption" tone="mut">
          {t("clientDup.noService")}
        </T>
      ) : null}
      {asking ? (
        <>
          <T v="body">{t("clientDup.confirm", { name: drop.name })}</T>
          {/* #3647, DS §7.3/§7.4: a confirm pair of a sheet — `ButtonPair`: «Отмена» on the left, the danger on the right (column — on top) */}
          <SheetFooter>
            <ButtonPair main={{ label: t("clientDup.confirmYes"), variant: "danger", onPress: merge }} second={{ label: t("common.cancel"), variant: "secondary", onPress: () => setAsking(false) }} />
          </SheetFooter>
        </>
      ) : (
        <>
          {/* #3780 пачка 5 (DS §7.3): the decision is ONE pair — «Не дубль» (second) on the left, «Слить» (main) on the right; who may
              not merge reads why. «Открыть …» is a way to look, not a decision: a quiet button under the pair. ✕ of the sheet closes. */}
          {/* a third way is a row above the pair, never a third button (DS §7.3) */}
          <ActionRow
            label={t("clientDup.open", { name: other.name })}
            icon="user"
            onPress={() => {
              onClose();
              router.push(`/client/${other.id}`);
            }}
          />
          {(() => {
            const merge = canMergeClients(role) ? { label: t("clientDup.merge"), onPress: () => setAsking(true) } : null;
            const not = canMarkNotDuplicate(role) ? { label: t("clientDup.notDup"), variant: "secondary" as const, onPress: notDup } : null;
            const main = merge ?? not;
            return main ? <SheetFooter><ButtonPair main={main} second={merge ? not : null} /></SheetFooter> : null;
          })()}
          {canMergeClients(role) ? null : (
            <T v="caption" tone="mut">
              {t("clientDup.onlyOwner")}
            </T>
          )}
        </>
      )}
    </Sheet>
  );
}
