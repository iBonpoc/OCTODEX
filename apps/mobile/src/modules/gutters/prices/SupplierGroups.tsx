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
import { supplierOf } from "@/features/suppliers";
import { useI18n, type DictKey } from "@/i18n";
import { priceGroupOf } from "@/data/priceGroup";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { Sheet, useToast } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { StatusNote } from "@/ui/statusNote";
import { unevenGroup } from "./groups";
import { atListCost } from "../founderPrices";
import { catalogUnitPrice } from "@/features/estimateDoc";
import { formatBps } from "@/ui/numberInput";
import { groupItems, groupSupplier, ownSupplier, readSuppliers, SUPPLIER_GROUPS, supplierWrites, withSupplier, type SupplierGroup } from "./suppliers";

const k = (s: string) => `mod.gutters.sup.${s}` as DictKey;

export function SupplierGroups({ raw, onePrice, onOnePrice }: { raw: unknown; /** the price groups «Одна цена на все цвета» offers, and its sheet (#5182) */ onePrice: ReadonlySet<string>; onOnePrice: () => void }) {
  const store = useStore();
  const { t, tn } = useI18n();
  const toast = useToast();
  const catalog = store.db.catalog;
  // the module's settings are the owner's and the admin's (server: module_save_settings) — the office reads the groups
  const can = store.role === "director";
  const chosen = useMemo(() => readSuppliers(raw), [raw]);
  const items = useMemo(() => groupItems(catalog), [catalog]);
  const [pickFor, setPickFor] = useState<SupplierGroup | null>(null);
  /** С3: the pick waits for the question when some items have their own supplier (asked once the picker has left — never two at once, #743) */
  const [ask, setAsk] = useState<{ g: SupplierGroup; s: Supplier; own: number; same: boolean } | null>(null);
  /** #5182: the parts the last pick left because their colours have different prices — until they have one */
  const [left, setLeft] = useState<{ keys: string[]; costs: string[]; text: string } | null>(null);
  const picked = useRef<{ g: SupplierGroup; s: Supplier | null } | null>(null);
  /** #5146 А8: the group «Новый поставщик» was asked from */
  const newFor = useRef<typeof pickFor>(null);
  /** the row chosen in the question — written once its sheet has left (one sheet at a time, #743) */
  const chosenAsk = useRef<{ g: SupplierGroup; s: Supplier; all: boolean } | null>(null);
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
    const own = supplierWrites(items.get(g) ?? [], s, { was: now(g) }).own;
    const lines = own.slice(0, 3).map((it) => `${it.name} — ${supplierOf(store.db, it.supplierId)?.name ?? it.vendor ?? ""}`);
    return [...lines, ...(own.length > 3 ? [t(k("askMore"), { n: own.length - 3 })] : [])].join("\n");
  };
  const apply = (g: SupplierGroup, s: Supplier | null, all = false) => {
    if (busy.current || !can) return;
    const was = now(g);
    const { write, own, held, uneven, costs } = supplierWrites(items.get(g) ?? [], s, { was, all, onePrice });
    // #5157: one cost of several colours cannot keep the price of each — such parts stay, and it is said; #5182: their prices differ already — what to
    // do first, said alone (two lines of a toast on the phone cut anything after it), and over the list with the way there (rule 33)
    const other = held.length - uneven.length - costs.length;
    const whys = [
      ...(uneven.length ? [t(k("heldUneven"), { n: uneven.length })] : []),
      ...(costs.length ? [t(k("heldCosts"), { n: costs.length })] : []),
      ...(other ? [t(k("held"), { n: other })] : []),
    ];
    const kept = uneven.length && write.length ? t(k("setUneven"), { n: uneven.length, set: write.length }) : (whys[0] ?? "");
    setLeft(uneven.length || costs.length ? { keys: uneven.map((it) => priceGroupOf(it)!), costs: costs.map((it) => it.id), text: whys.join(". ") } : null);
    const keep = (chosen[g] ?? null) !== (s?.id ?? null) ? store.saveModuleSettings("gutters", withSupplier(raw, g, s?.id ?? null)) : null;
    if (!write.length && !keep) {
      if (kept) toast.show(kept);
      return;
    }
    busy.current = true;
    const undo = store.undoTogether([...(keep ? [keep] : []), ...(write.length ? [store.saveCatalogItems(write)] : [])]);
    // a group with no items yet: only its new items will get it (С4); every item has its own supplier (#5182) — the same, and why; nothing to
    // take off — said without a number
    // #5482: parts at the supplier's list price had no tax — it is on top now, the client's price went up with it: said
    const was0 = new Map((items.get(g) ?? []).map((it) => [it.id, catalogUnitPrice(it)]));
    const taxed = !!s?.taxBps && write.some((it) => atListCost(it) && catalogUnitPrice(it) > was0.get(it.id)!);
    const said = s && taxed ? t(k("setTaxed"), { group: name(g), name: s.name, n: write.length, pct: formatBps(s.taxBps!) }) : s ? t(k(write.length ? "set" : own.length && !held.length ? "setOwn" : "setNew"), { group: name(g), name: s.name, n: write.length }) : t(k(write.length ? "cleared" : "clearedNone"), { group: name(g), n: write.length });
    // the reason alone when there is one to act on; without the network «в очереди» goes first — the reason is over the list too
    const act = uneven.length || (costs.length && !write.length);
    toast.show(act && store.online ? kept : `${store.online ? said : t("offline.queued")}${kept ? `. ${kept}` : ""}`, undo);
  };

  // С3: items with their own other supplier are never moved silently — one question, only when there are such
  const take = (g: NonNullable<typeof pickFor>, x: Parameters<typeof apply>[1]) => {
    const own = x ? supplierWrites(items.get(g) ?? [], x, { was: now(g) }).own.length : 0;
    if (x && own) setAsk({ g, s: x, own, same: x.id === now(g) });
    else apply(g, x);
  };

  // what the last pick left is still to do: a price to choose, or a cost to make one in the part's card
  const toOne = !!left?.keys.some((x) => onePrice.has(x));
  const costOf = left?.costs.find((id) => {
    const g = priceGroupOf(catalog.find((x) => x.id === id));
    return !!g && unevenGroup(catalog.filter((x) => priceGroupOf(x) === g));
  });
  const done = SUPPLIER_GROUPS.filter((g) => now(g)).length;
  return (
    <View style={{ gap: space[2] }} testID="gpr-sup">
      <T v="heading">{t(k("title"))}</T>
      <T v="caption" tone="mut">{t(can ? k("hint") : k("hintRo"))}</T>
      {left && (toOne || costOf) ? (
        <StatusNote
          tone="warn"
          testID="gpr-sup-left"
          action={{ label: t("mod.gutters.pg.open"), onPress: toOne ? onOnePrice : () => router.push(`/catalog/${costOf!}`), testID: "gpr-sup-left-open" }}
        >
          {left.text}
        </StatusNote>
      ) : null}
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
          if (x) take(x.g, x.s);
        }}
        onCreated={(s) => {
          const g = newFor.current;
          newFor.current = null;
          if (g) take(g, s);
        }}
        onNew={() => {
          newFor.current = pickFor;
          setPickFor(null);
          router.push("/suppliers/new");
        }}
      />
      {/* С3 (#4798): items with their own supplier — a choice in a sheet (DS Б0: a choice, not a confirmation; Б3 is for the irreversible —
          design-review), its rows neutral; «✕» / the swipe is «Отмена»; the choice writes with «Вернуть» (rule 5) */}
      <Sheet visible={!!ask} onClose={() => setAsk(null)} onExited={() => { const x = chosenAsk.current; chosenAsk.current = null; if (x) apply(x.g, x.s, x.all); }} title={ask ? tn("mod.gutters.sup.askOwn", ask.own, { name: ask.s.name }) : ""}>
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
    </View>
  );
}
