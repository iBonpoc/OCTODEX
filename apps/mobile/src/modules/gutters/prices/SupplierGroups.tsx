/**
 * «Поставщики по группам» on «Gutters → Цены и прайс» (docs/specs/51-gutters-estimate-purchase-docs.md §14, #3321).
 * One row per group of parts («›», DS §7.5) → the group's sheet: its supplier («›» — the core's SupplierPicker, with «Новый
 * поставщик» and «Без поставщика») and, when some items have their own other supplier, those items by name with «Поставить и им»
 * (С3 — never moved silently). The choice is written into `supplierId` of the group's items and into the module's settings (for the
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
import { Button } from "@/ui/controls";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { Sheet, useToast } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { ListRow } from "@/ui/surfaces";
import { groupItems, groupSupplier, ownSupplier, readSuppliers, SUPPLIER_GROUPS, supplierWrites, withSupplier, type SupplierGroup } from "./suppliers";

const k = (s: string) => `mod.gutters.sup.${s}` as DictKey;

export function SupplierGroups({ raw }: { raw: unknown }) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const catalog = store.db.catalog;
  // the module's settings are the owner's and the admin's (server: module_save_settings) — the office reads the groups
  const can = store.role === "director";
  const chosen = useMemo(() => readSuppliers(raw), [raw]);
  const items = useMemo(() => groupItems(catalog), [catalog]);
  const [open, setOpen] = useState<SupplierGroup | null>(null);
  const [pickFor, setPickFor] = useState<SupplierGroup | null>(null);
  /** the group sheet → the picker: the picker opens once the sheet has left (never two sheets at once, #743) */
  const next = useRef<SupplierGroup | null>(null);
  /** one write at a time: a second tap before the page redraws writes nothing and never puts an empty «Вернуть» in place of the
   *  first one's (rule 5; code review №5 of 51-4а, as `made` on the page) */
  const busy = useRef(false);
  useEffect(() => {
    busy.current = false;
  }, [catalog, raw]);

  const now = (g: SupplierGroup) => groupSupplier(items.get(g) ?? [], chosen[g]);
  const name = (g: SupplierGroup) => t(k(`g.${g}`));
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
  const sheetG = open;
  const sheetSup = sheetG ? supplierOf(store.db, now(sheetG)) : undefined;
  const sheetOwn = sheetG ? ownSupplier(items.get(sheetG) ?? [], now(sheetG)) : [];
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
              onPress={can ? () => setOpen(g) : undefined}
            />
          );
        })}
      </ListGroup>
      <Sheet
        visible={!!open}
        onClose={() => setOpen(null)}
        onExited={() => {
          const g = next.current;
          next.current = null;
          if (g) setPickFor(g);
        }}
        title={sheetG ? name(sheetG) : ""}
      >
        {sheetG ? (
          <View style={{ gap: space[3] }} testID="gpr-sup-sheet">
            <View testID="gpr-sup-pick">
              <ListRow
                title={t(k("supplier"))}
                subtitle={sheetSup?.name ?? t("sup.none")}
                onPress={() => {
                  next.current = sheetG;
                  setOpen(null);
                }}
              />
            </View>
            {sheetOwn.length && sheetSup ? (
              <View style={{ gap: space[2] }} testID="gpr-sup-own">
                <T v="caption" tone="mut">{t(k("ownHint"), { n: sheetOwn.length, name: sheetSup.name })}</T>
                {sheetOwn.map((it) => (
                  <View key={it.id} testID={`gpr-sup-own-${it.id}`}>
                    <ListRow title={it.name} subtitle={supplierOf(store.db, it.supplierId)?.name ?? it.vendor ?? ""} />
                  </View>
                ))}
                <View testID="gpr-sup-all">
                  <Button
                    label={t(k("setAll"), { n: sheetOwn.length })}
                    variant="secondary"
                    full
                    onPress={() => {
                      setOpen(null);
                      apply(sheetG, sheetSup, true);
                    }}
                  />
                </View>
              </View>
            ) : null}
          </View>
        ) : null}
      </Sheet>
      <SupplierPicker
        visible={!!pickFor}
        onClose={() => setPickFor(null)}
        onPick={(s) => {
          const g = pickFor;
          setPickFor(null);
          if (g) apply(g, s);
        }}
        onNew={() => {
          setPickFor(null);
          router.push("/suppliers/new");
        }}
      />
    </View>
  );
}
