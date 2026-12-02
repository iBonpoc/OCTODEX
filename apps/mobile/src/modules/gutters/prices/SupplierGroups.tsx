/**
 * «Поставщики по группам» on «Gutters → Цены и прайс» (docs/specs/51-gutters-estimate-purchase-docs.md §14, #3321).
 * One row per group of parts («›», DS §7.5): the core's supplier picker (SupplierPicker, with «Новый поставщик» and «Без
 * поставщика»); the choice is written into `supplierId` of the group's items in one step with «Вернуть» (rule 5) — the core then
 * makes one purchase order per supplier. An item with its own other supplier is not moved silently: the group says how many,
 * with «Поставить и им» (С3). The owner and the admin also keep the choice in the module's settings, for the items made later (С4).
 * Who sees suppliers (owner, admin, office) sees the block.
 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { Supplier } from "@/data/types";
import { SupplierPicker } from "@/features/SupplierParts";
import { supplierOf } from "@/features/suppliers";
import { useI18n, type DictKey } from "@/i18n";
import { Banner } from "@/ui/banner";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { useToast } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import type { PriceRow } from "../prices";
import { groupItems, groupSupplier, ownSupplier, readSuppliers, SUPPLIER_GROUPS, supplierWrites, withSupplier, type SupplierGroup } from "./suppliers";

const k = (s: string) => `mod.gutters.sup.${s}` as DictKey;

export function SupplierGroups({ rows, raw }: { rows: readonly PriceRow[]; raw: unknown }) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const catalog = store.db.catalog;
  const chosen = useMemo(() => readSuppliers(raw), [raw]);
  const items = useMemo(() => groupItems(catalog, rows), [catalog, rows]);
  const [open, setOpen] = useState<SupplierGroup | null>(null);

  const now = (g: SupplierGroup) => groupSupplier(items.get(g) ?? [], chosen[g]);
  const apply = (g: SupplierGroup, s: Supplier | null, all = false) => {
    const was = now(g);
    const { write } = supplierWrites(items.get(g) ?? [], s, { was, all });
    // the module's settings keep the choice for the items made later — the owner's and the admin's (server: module_save_settings)
    const keep = store.role === "director" && (chosen[g] ?? null) !== (s?.id ?? null) ? store.saveModuleSettings("gutters", withSupplier(raw, g, s?.id ?? null)) : null;
    if (!write.length && !keep) return;
    const undo = store.undoTogether([...(keep ? [keep] : []), ...(write.length ? [store.saveCatalogItems(write)] : [])]);
    const group = t(k(`g.${g}`));
    // a group with no items yet: only its new items will get it (С4)
    const said = s ? t(k(write.length ? "set" : "setNew"), { group, name: s.name, n: write.length }) : t(k("cleared"), { group, n: write.length });
    toast.show(store.online ? said : t("offline.queued"), undo);
  };

  return (
    <View style={{ gap: space[2] }} testID="gpr-sup">
      <T v="heading">{t(k("title"))}</T>
      <T v="caption" tone="mut">{t(k("hint"))}</T>
      <ListGroup>
        {SUPPLIER_GROUPS.map((g) => {
          const id = now(g);
          const own = ownSupplier(items.get(g) ?? [], id).length;
          const name = supplierOf(store.db, id)?.name;
          return (
            <GroupRow
              key={g}
              compact
              chevron
              testID={`gpr-sup-${g}`}
              title={t(k(`g.${g}`))}
              subtitle={[name ?? t(k("none")), ...(own ? [t(k("ownN"), { n: own })] : [])].join(" · ")}
              onPress={() => setOpen(g)}
            />
          );
        })}
      </ListGroup>
      {SUPPLIER_GROUPS.map((g) => {
        const id = now(g);
        const own = ownSupplier(items.get(g) ?? [], id);
        const s = supplierOf(store.db, id);
        return own.length && s ? (
          <Banner
            key={g}
            tone="info"
            testID={`gpr-sup-own-${g}`}
            title={t(k("ownBanner"), { group: t(k(`g.${g}`)), n: own.length, name: s.name })}
            action={{ label: t(k("setAll")), onPress: () => apply(g, s, true) }}
          />
        ) : null;
      })}
      <SupplierPicker
        visible={!!open}
        onClose={() => setOpen(null)}
        onPick={(s) => {
          const g = open;
          setOpen(null);
          if (g) apply(g, s);
        }}
        onNew={() => {
          setOpen(null);
          router.push("/suppliers/new");
        }}
      />
    </View>
  );
}
