/**
 * «Поставщики по группам» on «Gutters → Цены и прайс» (docs/specs/51-gutters-estimate-purchase-docs.md §14, #3321).
 * One row per group of parts («›», DS §7.5) → at once the core's SupplierPicker (with «Новый поставщик» and «Без поставщика»; #4798,
 * founder 19.12: «Или это просто лишний шаг?» — the group's sheet with one row «Поставщик ›» is gone). When some items of the group have
 * their own other supplier, ONE question after the pick: «Поставить всем» / «Только остальным» (С3 — never moved silently). The choice is written into `supplierId` of the group's items and into the module's settings (for the
 * items made later, С4) in one step with «Вернуть» (rule 5) — the core then makes one purchase order per supplier.
 * The owner and the admin change it (the module's settings are theirs on the server); the office sees the groups, read only.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { Supplier } from "@/data/types";
import { SupplierPicker } from "@/features/SupplierParts";
import { supplierOf, type TaxAnswer } from "@/features/suppliers";
import { useI18n, type DictKey } from "@/i18n";
import { formatBps } from "@/ui/numberInput";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { Sheet, useToast } from "@/ui/overlays";
import { Button } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { groupItems, groupSupplier, ownSupplier, readSuppliers, SUPPLIER_GROUPS, supplierTaxPlan, supplierWrites, withSupplier, type PriceMove, type SupplierGroup } from "./suppliers";

const k = (s: string) => `mod.gutters.sup.${s}` as DictKey;

export function SupplierGroups({ raw }: { raw: unknown }) {
  const store = useStore();
  const { t, tn, money } = useI18n();
  const toast = useToast();
  const catalog = store.db.catalog;
  // the module's settings are the owner's and the admin's (server: module_save_settings) — the office reads the groups
  const can = store.role === "director";
  const chosen = useMemo(() => readSuppliers(raw), [raw]);
  const items = useMemo(() => groupItems(catalog), [catalog]);
  const [pickFor, setPickFor] = useState<SupplierGroup | null>(null);
  /** С3: the pick waits for the question when some items have their own supplier (asked once the picker has left — never two at once, #743) */
  const [ask, setAsk] = useState<{ g: SupplierGroup; s: Supplier; own: number; same: boolean } | null>(null);
  const picked = useRef<{ g: SupplierGroup; s: Supplier | null } | null>(null);
  /** the row chosen in the question — written once its sheet has left (one sheet at a time, #743) */
  const chosenAsk = useRef<{ g: SupplierGroup; s: Supplier; all: boolean } | null>(null);
  /** #5157: the supplier's tax would change the client's prices — the prices «now → after» and a choice, before anything is written */
  const [tax, setTax] = useState<{ g: SupplierGroup; s: Supplier; all: boolean; ask: PriceMove[]; other: PriceMove[] } | null>(null);
  const chosenTax = useRef<{ g: SupplierGroup; s: Supplier; all: boolean; answer: TaxAnswer; said: string } | null>(null);
  /** «и ещё N» pressed: every price is shown */
  const [allMoves, setAllMoves] = useState(false);
  /** one write at a time: a second tap before the page redraws writes nothing and never puts an empty «Вернуть» in place of the
   *  first one's (rule 5; code review №5 of 51-4а, as `made` on the page) */
  const busy = useRef(false);
  useEffect(() => {
    busy.current = false;
  }, [catalog, raw]);

  const now = (g: SupplierGroup) => groupSupplier(items.get(g) ?? [], chosen[g]);
  const name = (g: SupplierGroup) => t(k(`g.${g}`));
  /** which they are, by name, and whose (crm-review #4798: the sheet listed them) — three at most, then «и ещё N» */
  const ownLines = (g: SupplierGroup, s: Supplier) => {
    const { own, held } = supplierWrites(items.get(g) ?? [], s, { was: now(g) });
    const lines = own.slice(0, 3).map((it) => `${it.name} — ${supplierOf(store.db, it.supplierId)?.name ?? it.vendor ?? ""}`);
    return [...lines, ...(own.length > 3 ? [t(k("askMore"), { n: own.length - 3 })] : []), ...(held.length ? [t(k("held"), { names: held.slice(0, 3).map((it) => it.name).join(", ") + (held.length > 3 ? ` ${t(k("askMore"), { n: held.length - 3 })}` : "") })] : [])].join("\n");
  };
  /** what the question says: the same words or it is asked again */
  const saidOf = (x: { ask: PriceMove[]; other: PriceMove[] }) => JSON.stringify([x.ask, x.other].map((m) => m.map((y) => [y.it.id, y.it.costCents, y.from, y.to])));
  /** the prices first when the supplier's tax changes them; else written at once. `answered` — written only for the prices that were shown: the
   *  price list may have come anew while the question was open (as the core's `asked`, #1904 №2) */
  const pick = (g: SupplierGroup, s: Supplier | null, all = false, answered?: { answer: TaxAnswer; said: string }) => {
    if (s && can) {
      const plan = supplierTaxPlan(items.get(g) ?? [], s, { was: now(g), all });
      if ((plan.ask.length || plan.other.length) && answered?.said !== saidOf(plan)) {
        setAllMoves(false);
        return setTax({ g, s, all, ...plan });
      }
    }
    apply(g, s, all, answered?.answer);
  };
  const answerTax = (answer: TaxAnswer) => {
    if (!tax) return;
    chosenTax.current = { g: tax.g, s: tax.s, all: tax.all, answer, said: saidOf(tax) };
    setTax(null);
  };
  /** «name: $1.40 → $1.54», each whole (a long name wraps, a sum is never cut); three, then «и ещё N» shows the rest */
  const moveLines = (xs: readonly PriceMove[]) => (
    <View style={{ gap: space[1] }}>
      {(allMoves ? xs : xs.slice(0, 3)).map((x) => <T key={x.it.id} v="body" tabular>{t(k("tax.line"), { name: x.it.name, from: money(x.from), to: money(x.to) })}</T>)}
      {!allMoves && xs.length > 3 ? <View testID="gpr-sup-tax-more"><Button label={t(k("askMore"), { n: xs.length - 3 })} variant="ghost" onPress={() => setAllMoves(true)} /></View> : null}
    </View>
  );
  const apply = (g: SupplierGroup, s: Supplier | null, all = false, answer?: TaxAnswer) => {
    if (busy.current || !can) return;
    const was = now(g);
    const { write } = supplierWrites(items.get(g) ?? [], s, { was, all, answer });
    const keep = (chosen[g] ?? null) !== (s?.id ?? null) ? store.saveModuleSettings("gutters", withSupplier(raw, g, s?.id ?? null)) : null;
    if (!write.length && !keep) return;
    busy.current = true;
    const undo = store.undoTogether([...(keep ? [keep] : []), ...(write.length ? [store.saveCatalogItems(write)] : [])]);
    // a group with no items yet: only its new items will get it (С4); nothing to take off — said without a number
    const said = s ? t(k(write.length ? "set" : "setNew"), { group: name(g), name: s.name, n: write.length }) : t(k(write.length ? "cleared" : "clearedNone"), { group: name(g), n: write.length });
    toast.show(store.online ? said : t("offline.queued"), undo);
  };

  const done = SUPPLIER_GROUPS.filter((g) => now(g)).length;
  return (
    <View style={{ gap: space[2] }} testID="gpr-sup">
      <T v="heading">{t(k("title"))}</T>
      <T v="caption" tone="mut">{t(can ? k("hint") : k("hintRo"))}</T>
      <ListGroup title={t(k("doneN"), { n: done, all: SUPPLIER_GROUPS.length })}>
        {SUPPLIER_GROUPS.map((g) => {
          const id = now(g);
          const own = ownSupplier(items.get(g) ?? [], id).length;
          return (
            <GroupRow
              key={g}
              compact
              chevron={can}
              testID={`gpr-sup-${g}`}
              title={name(g)}
              subtitle={[supplierOf(store.db, id)?.name ?? t("sup.none"), ...(own ? [t(k("ownN"), { n: own })] : [])].join(" · ")}
              onPress={can ? () => setPickFor(g) : undefined}
            />
          );
        })}
      </ListGroup>
      <SupplierPicker
        visible={!!pickFor}
        onClose={() => setPickFor(null)}
        onPick={(s) => {
          const g = pickFor;
          setPickFor(null);
          if (g) picked.current = { g, s };
        }}
        onExited={() => {
          const x = picked.current;
          picked.current = null;
          if (!x) return;
          // С3: items with their own other supplier are never moved silently — one question, only when there are such
          const own = x.s ? supplierWrites(items.get(x.g) ?? [], x.s, { was: now(x.g) }).own.length : 0;
          if (x.s && own) setAsk({ g: x.g, s: x.s, own, same: x.s.id === now(x.g) });
          else pick(x.g, x.s);
        }}
        onNew={() => {
          setPickFor(null);
          router.push("/suppliers/new");
        }}
      />
      {/* С3 (#4798): items with their own supplier — a choice in a sheet (DS Б0: a choice, not a confirmation; Б3 is for the irreversible —
          design-review), its rows neutral; «✕» / the swipe is «Отмена»; the choice writes with «Вернуть» (rule 5) */}
      <Sheet visible={!!ask} onClose={() => setAsk(null)} onExited={() => { const x = chosenAsk.current; chosenAsk.current = null; if (x) pick(x.g, x.s, x.all); }} title={ask ? tn("mod.gutters.sup.askOwn", ask.own, { name: ask.s.name }) : ""}>
        {ask ? (
          <View testID="gpr-sup-ask" style={{ gap: space[3] }}>
            <T v="caption" tone="mut">{ownLines(ask.g, ask.s)}</T>
            <ListGroup>
              <GroupRow
                testID="gpr-sup-ask-all"
                title={ask.same ? t(k("askThem"), { n: ask.own }) : t(k("askAll"))}
                onPress={() => { chosenAsk.current = { g: ask.g, s: ask.s, all: true }; setAsk(null); }}
              />
              {ask.same ? null : (
                <GroupRow
                  testID="gpr-sup-ask-rest"
                  title={t(k("askRest"))}
                  subtitle={t(k("askRestHint"), { group: name(ask.g), name: ask.s.name })}
                  onPress={() => { chosenAsk.current = { g: ask.g, s: ask.s, all: false }; setAsk(null); }}
                />
              )}
            </ListGroup>
          </View>
        ) : null}
      </Sheet>
      {/* #5157: the core's question of one item (#1835, SupplierTaxAsk) for a whole group — the same two answers and words, with the prices «now →
          after»; no default, «✕» sets no supplier. Only another tax on them now (nothing to ask) — one row that sets it */}
      <Sheet visible={!!tax} onClose={() => setTax(null)} onExited={() => { const x = chosenTax.current; chosenTax.current = null; if (x) pick(x.g, x.s, x.all, x); }} title={tax ? t("sup.taxAsk.title", { name: tax.s.name }) : ""}>
        {tax ? (
          <View testID="gpr-sup-tax" style={{ gap: space[3] }}>
            {tax.other.length ? (
              <View testID="gpr-sup-tax-other" style={{ gap: space[2] }}>
                <T v="body">{tn("mod.gutters.sup.tax.other", tax.other.length, { pct: `${formatBps(tax.s.taxBps ?? 0)}%` })}</T>
                {moveLines(tax.other)}
              </View>
            ) : null}
            {tax.ask.length ? (
              <>
                <T v="body">{tn("mod.gutters.sup.tax.q", tax.ask.length, { pct: `${formatBps(tax.s.taxBps ?? 0)}%` })}</T>
                <View style={{ gap: space[2] }}>
                  <T v="caption" tone="mut">{t(k("tax.if"))}</T>
                  {moveLines(tax.ask)}
                </View>
                <ListGroup>
                  <GroupRow testID="gpr-sup-tax-with" title={t("sup.taxAsk.with")} subtitle={tn("mod.gutters.sup.tax.withHint", tax.ask.length)} subtitleLines={2} onPress={() => answerTax("withTax")} />
                  <GroupRow testID="gpr-sup-tax-without" title={t("sup.taxAsk.without")} subtitle={t(k("tax.withoutHint"))} subtitleLines={2} onPress={() => answerTax("withoutTax")} />
                </ListGroup>
              </>
            ) : (
              <View testID="gpr-sup-tax-set">
                <Button label={t(k("tax.set"))} full onPress={() => answerTax("withoutTax")} />
              </View>
            )}
            <T v="caption" tone="mut">{t("sup.taxAsk.close")}</T>
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}
