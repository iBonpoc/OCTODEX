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
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { ConfirmDialog, type ConfirmAsk } from "@/ui/confirmDialog";
import { useToast } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { groupItems, groupSupplier, ownSupplier, readSuppliers, SUPPLIER_GROUPS, supplierWrites, withSupplier, type SupplierGroup } from "./suppliers";

const k = (s: string) => `mod.gutters.sup.${s}` as DictKey;

export function SupplierGroups({ raw }: { raw: unknown }) {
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
  const [ask, setAsk] = useState<{ g: SupplierGroup; s: Supplier; own: number } | null>(null);
  const picked = useRef<{ g: SupplierGroup; s: Supplier | null } | null>(null);
  /** one write at a time: a second tap before the page redraws writes nothing and never puts an empty «Вернуть» in place of the
   *  first one's (rule 5; code review №5 of 51-4а, as `made` on the page) */
  const busy = useRef(false);
  useEffect(() => {
    busy.current = false;
  }, [catalog, raw]);

  const now = (g: SupplierGroup) => groupSupplier(items.get(g) ?? [], chosen[g]);
  const name = (g: SupplierGroup) => t(k(`g.${g}`));
  /** whose they are now: «ABC Supply, VGS» (each once) */
  const ownNames = (g: SupplierGroup, s: Supplier) => [...new Set(supplierWrites(items.get(g) ?? [], s, { was: now(g) }).own.map((it) => supplierOf(store.db, it.supplierId)?.name ?? it.vendor ?? ""))].filter(Boolean).join(", ");
  const apply = (g: SupplierGroup, s: Supplier | null, all = false) => {
    if (busy.current || !can) return;
    const was = now(g);
    const { write } = supplierWrites(items.get(g) ?? [], s, { was, all });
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
          if (x.s && own) setAsk({ g: x.g, s: x.s, own });
          else apply(x.g, x.s);
        }}
        onNew={() => {
          setPickFor(null);
          router.push("/suppliers/new");
        }}
      />
      <ConfirmDialog
        ask={ask ? ({
          title: tn("mod.gutters.sup.askOwn", ask.own, { name: ask.s.name }),
          text: t(k("askOwnHint"), { names: ownNames(ask.g, ask.s), group: name(ask.g), name: ask.s.name }),
          actions: [
            { key: "all", label: t(k("askAll")), tone: "primary", testID: "gpr-sup-ask-all" },
            { key: "rest", label: t(k("askRest")), testID: "gpr-sup-ask-rest" },
            { key: "cancel", label: t("common.cancel"), tone: "cancel" },
          ],
          testID: "gpr-sup-ask",
        } satisfies ConfirmAsk) : null}
        onPick={(key) => {
          const a = ask;
          setAsk(null);
          if (a && key === "all") apply(a.g, a.s, true);
          else if (a && key === "rest") apply(a.g, a.s);
        }}
      />
    </View>
  );
}
