import { useMemo, useState } from "react";
import { itemFound, listNames } from "@/features/itemName";
import { usableItems } from "@/features/catalogMatch";
import { View } from "react-native";
import { space, component } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { CatalogItem, CatalogKind } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { catalogUnitPrice, kitPrice } from "./estimateDoc";
import { ChoiceChips, TextField } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { Sheet, SheetScroll } from "@/ui/overlays";
import { Divider, ListRow } from "@/ui/surfaces";
import { pickRows } from "@/features/clientPick";
import { PickerSheet, type PickerAction } from "@/ui/pickerSheet";
import { ActionRow } from "@/ui/multiValueField";

const KINDS: (CatalogKind | "all")[] = ["all", "service", "labor", "material", "kit"];
export const kindLabel = (k: CatalogKind | "all"): DictKey => (k === "all" ? "cat.all" : (`cat.kind.${k}` as DictKey));

export function itemPrice(it: CatalogItem, catalog: CatalogItem[]) {
  return it.kind === "kit" ? kitPrice(it, catalog) : catalogUnitPrice(it);
}

/** Search the company catalog; a kit adds all its lines. */
export function CatalogPicker({ visible, onClose, onPick, exclude }: { visible: boolean; onClose: () => void; onPick: (it: CatalogItem) => void; exclude?: CatalogKind[] }) {
  const { db } = useStore();
  const { t, money } = useI18n();
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<CatalogKind | "all">("all");
  const nameOf = useMemo(() => listNames(usableItems(db.catalog), t), [db.catalog, t]);
  const items = useMemo(
    () =>
      // #2227: a merged item (mergedInto) is never picked again
      usableItems(db.catalog)
        .filter((x) => !exclude?.includes(x.kind))
        .filter((x) => kind === "all" || x.kind === kind)
        .filter((x) => itemFound(x, q, t))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [db.catalog, q, kind, exclude, t],
  );
  return (
    <Sheet visible={visible} onClose={onClose} title={t("ue.fromCatalog")}>
      <View style={{ gap: space[3] }}>
        <TextField type="search" value={q} onChangeText={setQ} placeholder={t("ue.catalogSearch")} icon="search" />
        <ChoiceChips value={kind} onChange={setKind} items={KINDS.filter((k) => k === "all" || !exclude?.includes(k)).map((k) => ({ key: k, label: t(kindLabel(k)) }))} />
        <SheetScroll style={{ maxHeight: component.sheetListMax }} keyboardShouldPersistTaps="handled">
          {items.length === 0 ? (
            <T v="body" tone="mut">
              {t("cat.empty")}
            </T>
          ) : (
            items.map((it, i) => (
              <View key={it.id}>
                {i > 0 ? <Divider /> : null}
                <ListRow chevron={false}
                  title={nameOf(it)}
                  subtitle={`${t(kindLabel(it.kind))} · ${money(itemPrice(it, db.catalog))} / ${it.unit}`}
                  onPress={() => onPick(it)}
                />
              </View>
            ))
          )}
        </SheetScroll>
      </View>
    </Sheet>
  );
}

/**
 * Pick a client and one of their properties. `onNew` (#2887): «⊕ Новый клиент» the first row over the list (as «New Contact» in
 * iOS; ActionRow, DS §9 А14а) — the client is made without leaving the estimate.
 */
/**
 * The one client picker (#3247, founder 01.12 in #3247 — the new estimate's and «Новый замер»'s; DS А3 «Выбор клиента»): the search
 * open at once and pinned; under it the actions — «Новый клиент» (with a name typed that is nobody: «Новый клиент „Смит“»),
 * «Новый лид», «Без клиента — черновик» — each only when the caller takes it; then «Недавние» (today's visit's client first), then
 * «Все»; a row says «Клиент» / «Лид» and «недавний». The search reads the name, the address, the phone (from 3 digits), the company.
 */
export function ClientPicker({ visible, onClose, onPick, onPickBare, onPickClient, onNew, onExited, title, onPickLead, onNewLead, onDraft }: {
  visible: boolean;
  onClose: () => void;
  onPick?: (customerId: string, propertyId: string) => void;
  /** #5511: one row per client, his address is asked next by the owner (the addresses he has and «Новый адрес»); in place of `onPick` / `onPickBare` */
  onPickClient?: (customerId: string) => void;
  /** #5331: a client without a property — listed only where the owner asks for the address itself */
  onPickBare?: (customerId: string) => void;
  onNew?: (typed: string) => void;
  onExited?: () => void;
  title?: string;
  /** leads without a client in the list too (their row picks the lead) */
  onPickLead?: (leadId: string) => void;
  onNewLead?: (typed: string) => void;
  /** «Без клиента — черновик» (a measurement made now, linked later) */
  onDraft?: () => void;
}) {
  const { db } = useStore();
  const { t, tn } = useI18n();
  const each = !!onPickClient;
  const bare = !!onPickBare || each;
  const rows = useMemo(
    () => (visible ? pickRows(db, { leads: !!onPickLead, now: Date.now(), words: { client: t("pick.client"), lead: t("pick.lead"), recent: t("pick.recent"), ...(bare ? { noAddress: t("lead.noAddress") } : {}), ...(each ? { addresses: (n: number) => tn("c5105.addrN" as never, n, { n }) } : {}) } }) : []),
    [db, visible, onPickLead, bare, each, t, tn],
  );
  const actions: PickerAction[] = [
    ...(onNew ? [{ key: "new", label: t("clients.new"), queryLabel: (q: string) => t("pick.newClientQ", { q }), icon: "users" as const, testID: "est-client-new" }] : []),
    ...(onNewLead ? [{ key: "lead", label: t("pick.newLead"), icon: "user" as const, testID: "pick-new-lead" }] : []),
    ...(onDraft ? [{ key: "draft", label: t("pick.draft"), icon: "draft" as const, testID: "pick-draft" }] : []),
  ];
  return (
    <PickerSheet<string>
      visible={visible}
      title={title ?? t("est.for")}
      testID="est-client-pick"
      value={null}
      items={rows.map((r) => ({ key: r.key, label: r.label, subtitle: r.subtitle, match: r.match, recent: r.recent, foundBy: r.foundBy }))}
      actions={actions}
      onAction={(k, typed) => (k === "new" ? onNew?.(typed) : k === "lead" ? onNewLead?.(typed) : onDraft?.())}
      onSelect={(k) => {
        const r = rows.find((x) => x.key === k);
        if (r?.kind === "lead" && r.leadId) onPickLead?.(r.leadId);
        else if (r?.customerId && onPickClient) onPickClient(r.customerId);
        else if (r?.customerId && r.propertyId) onPick?.(r.customerId, r.propertyId);
        else if (r?.customerId) onPickBare?.(r.customerId);
      }}
      onClose={onClose}
      onExited={onExited}
    />
  );
}
