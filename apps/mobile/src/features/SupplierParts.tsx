/**
 * Suppliers on screens (docs/specs/36 §7): the picker sheet of a price-list item and the «История цен» block.
 * Only who sees suppliers and costs comes here (the screens decide; the server reads none for the others).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { component, space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { CostHistoryEntry, Supplier } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { catalogCost } from "@octo/estimating-engine";
import { useFocusEffect } from "expo-router";
import { createdSupplier, sortedSuppliers, supplierOf, suppliersOf } from "./suppliers";
import { TextField } from "@/ui/controls";
import { ButtonPair } from "@/ui/pairs";
import { T } from "@/ui/primitives";
import { Sheet, SheetScroll } from "@/ui/overlays";
import { Card, Divider, ListRow } from "@/ui/surfaces";
import { SheetFooter } from "@/ui/sheetFooter";

/** pick the main supplier of an item: active ones, «Новый поставщик», «Без поставщика» */
export function SupplierPicker({
  visible,
  onClose,
  onPick,
  onNew,
  onCreated,
  onCreatedGone,
  onExited,
}: {
  visible: boolean;
  onClose: () => void;
  /** the sheet has left (the next sheet opens then, never two at once) */
  onExited?: () => void;
  onPick: (s: Supplier | null) => void;
  onNew: () => void;
  /** #5146 А8: the supplier saved on the screen «Новый поставщик» opened from here — the caller picks it at once (the picker is closed
   *  by then, so no `onExited` follows) */
  onCreated: (s: Supplier) => void;
  /** that supplier's save was taken back («Вернуть» of its toast): the caller lets go of its id */
  onCreatedGone?: (id: string) => void;
}) {
  const { db } = useStore();
  const { t } = useI18n();
  const [q, setQ] = useState("");
  const asked = useRef(false);
  const made = useRef<string | null>(null);
  const latest = useRef({ db, onCreated, onCreatedGone });
  latest.current = { db, onCreated, onCreatedGone };
  useEffect(() => {
    const id = made.current;
    if (!id || (db.suppliers ?? []).some((x) => x.id === id)) return;
    made.current = null;
    latest.current.onCreatedGone?.(id);
  }, [db.suppliers]);
  // back from «Новый поставщик»: saved — picked; left without saving — nothing
  useFocusEffect(
    useCallback(() => {
      if (!asked.current) return;
      asked.current = false;
      const id = createdSupplier.take();
      const found = id ? suppliersOf(latest.current.db).find((x) => x.id === id) : undefined;
      if (!found) return;
      made.current = found.id;
      latest.current.onCreated(found);
    }, []),
  );
  const addNew = () => {
    createdSupplier.take();
    asked.current = true;
    onNew();
  };
  const list = useMemo(
    () => sortedSuppliers(suppliersOf(db).filter((x) => x.active)).filter((x) => !q.trim() || x.name.toLowerCase().includes(q.trim().toLowerCase())),
    [db, q],
  );
  return (
    <Sheet visible={visible} onClose={onClose} onExited={onExited} title={t("sup.pickTitle")}>
      <View style={{ gap: space[3] }}>
        <TextField type="search" value={q} onChangeText={setQ} placeholder={t("sup.search")} icon="search" />
        <SheetScroll style={{ maxHeight: component.sheetListMax }} keyboardShouldPersistTaps="handled">
          {list.map((s, i) => (
            <View key={s.id} testID={`sup-pick-${s.id}`}>
              {i > 0 ? <Divider /> : null}
              <ListRow chevron={false}
                title={s.name}
                subtitle={[s.phone, s.taxBps !== undefined ? t("sup.taxShort", { pct: (s.taxBps / 100).toString() }) : ""].filter(Boolean).join(" · ") || undefined}
                onPress={() => onPick(s)}
              />
            </View>
          ))}
          {list.length === 0 ? <T v="body" tone="mut">{t("sup.empty")}</T> : null}
        </SheetScroll>
        {/* #5146 А8 (founder 23.12: «чтобы было в одной строке»): «Без поставщика» and «Новый поставщик» side by side */}
        <SheetFooter>
          <ButtonPair
            fill
            main={{ label: t("sup.new"), variant: "secondary", full: true, onPress: addNew }}
            second={{ label: t("sup.none"), variant: "ghost", full: true, onPress: () => onPick(null) }}
            ids={{ main: "sup-pick-new", second: "sup-pick-none" }}
          />
        </SheetFooter>
      </View>
    </Sheet>
  );
}

const SOURCE: Record<string, DictKey> = {
  manual: "sup.src.manual", initial: "sup.src.initial", import_file: "sup.src.import_file",
  ai_scan: "sup.src.ai_scan", shelf_tag: "sup.src.shelf_tag", module: "sup.src.module", receipt: "sup.src.receipt",
};

/** «История цен»: the cost with the supplier's tax, when, from whom; newest first */
export function CostHistory({ entries, showItem, testID }: { entries: CostHistoryEntry[]; showItem?: boolean; testID?: string }) {
  const { db } = useStore();
  const { t, money, day } = useI18n();
  return (
    <Card>
      <View testID={testID}>
        <T v="heading">{t("sup.history")}</T>
      </View>
      {entries.length === 0 ? (
        <T v="caption" tone="mut">{t("sup.noHistory")}</T>
      ) : (
        entries.map((h, i) => {
          const item = showItem ? db.catalog.find((x) => x.id === h.itemId)?.name : undefined;
          const who = supplierOf(db, h.supplierId)?.name;
          // money only through the engine: the cost with the supplier's tax, as the item card shows it
          const cost = h.costCents === undefined ? "—" : money(catalogCost(h.costCents, h.vendorTaxBps ?? 0));
          return (
            <View key={h.id} style={{ gap: space[1] }} testID={`sup-hist-${i}`}>
              {i > 0 ? <Divider /> : null}
              <T v="body" tabular>{[day(h.at), cost, item].filter(Boolean).join(" · ")}</T>
              <T v="caption" tone="mut">
                {[who, h.vendorTaxBps !== undefined ? t("sup.taxShort", { pct: (h.vendorTaxBps / 100).toString() }) : "", t(SOURCE[h.source] ?? "sup.src.manual")].filter(Boolean).join(" · ")}
              </T>
            </View>
          );
        })
      )}
    </Card>
  );
}
