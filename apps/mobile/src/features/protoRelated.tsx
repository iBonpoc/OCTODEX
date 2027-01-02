/** proto, never merged (#5151): the row of related records under the name — only what has no tab on this card */
import { View } from "react-native";
import { router, type Href } from "expo-router";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { relatedOf, type RelatedKind, type RelatedOf } from "@/features/related";
import { relatedModuleRows } from "@/features/relatedRows";
import { useModulePress } from "@/modules/ModulePlaces";
import type { ModuleAction } from "@/modules/registry";
import { Button } from "@/ui/controls";
import type { IconKey } from "@/ui/primitives";

const ICON: Partial<Record<RelatedKind, IconKey>> = { lead: "inbox", estimate: "invoice", job: "wrench" };
const WORD: Partial<Record<RelatedKind, string>> = { lead: "Лид", estimate: "Смета", job: "Работа" };

export interface ProtoItem { key: string; label: string; icon: IconKey; onPress: () => void }

export function ProtoRow({ items }: { items: ProtoItem[] }) {
  if (!items.length) return null;
  return (
    <View testID="proto-related" style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
      {items.map((i) => <Button key={i.key} label={i.label} size="phone" variant="outline" onPress={i.onPress} />)}
    </View>
  );
}

export function ProtoRelated({ of, kinds, modules }: { of?: RelatedOf; kinds?: RelatedKind[]; modules?: (ModuleAction & { module: string })[] }) {
  const { db, role } = useStore();
  const { t } = useI18n();
  const mods = modules ?? (of ? relatedModuleRows(db, of, role) : []);
  const { press, ui } = useModulePress(mods);
  const links = of ? relatedOf(db, of, role).filter((l) => kinds?.includes(l.kind)) : [];
  const items: ProtoItem[] = [
    ...links.map((l) => ({ key: l.kind, label: WORD[l.kind]!, icon: ICON[l.kind]!, onPress: () => router.push(l.href as Href) })),
    ...mods.map((a) => ({ key: a.id, label: t(a.labelKey), icon: a.icon, onPress: () => press(a) })),
  ];
  return items.length ? <><ProtoRow items={items} />{ui}</> : null;
}
