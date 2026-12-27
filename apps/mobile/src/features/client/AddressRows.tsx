/**
 * «По какому адресу?» — the addresses of one client and «Новый адрес» (#5511, founder 26.12: a general contractor is one client and gives
 * ten addresses a month). One list for every place that asks it: the page of «Привязать» and the step of «Новый замер». «Новый адрес» stands
 * first, as the actions of the pickers do (DS А3): under a year of addresses nobody would find it. The newest address is on top; from
 * `select.searchFrom` of them — a search. The rows only choose: the sheet around them and the address form are the caller's.
 */
import { useState } from "react";
import { View } from "react-native";
import { component, space } from "@octo/design-tokens";
import type { Property } from "@/data/types";
import { propertyTitle, townOf } from "@/features/properties";
import { useI18n } from "@/i18n";
import { TextField } from "@/ui/controls";
import { pickMatches } from "@/ui/pickerMatch";
import { Icon, T } from "@/ui/primitives";
import { ListRow } from "@/ui/surfaces";

/** the newest first (the one the client called about today); the ones of before (no time) keep their order under them. Pure */
export const newestFirst = (places: readonly Property[]): Property[] =>
  [...places].sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));

export function AddressRows({ places, now, onPick, onNew, testID }: {
  places: readonly Property[];
  /** the address it is at now, or the lead's own — first and marked */
  now?: string | null;
  onPick: (p: Property) => void;
  onNew: () => void;
  /** testIDs: `<testID>-places`, `<testID>-place-<id>`, `<testID>-place-new`, `<testID>-place-search` */
  testID: string;
}) {
  const { t } = useI18n();
  const [q, setQ] = useState("");
  const found = [...newestFirst(places)].sort((a, b) => Number(b.id === now) - Number(a.id === now)).filter((p) => !q.trim() || pickMatches([propertyTitle(p), p.city, p.label, p.place?.zip].filter(Boolean).join(" "), q));
  return (
    <View testID={`${testID}-places`} style={{ gap: space[1] }}>
      <View testID={`${testID}-place-new`}>
        <ListRow title={t("job3.new.newAddress")} left={<Icon name="pin" />} chevron={false} onPress={onNew} />
      </View>
      {places.length >= component.select.searchFrom ? (
        <View testID={`${testID}-place-search`}>
          <TextField type="search" icon="search" value={q} onChangeText={setQ} label={t("ui.picker.search")} placeholder={t("ui.picker.search")} />
        </View>
      ) : null}
      {found.map((p) => (
        <View key={p.id} testID={`${testID}-place-${p.id}`}>
          <ListRow title={propertyTitle(p) || t("lead.noAddress")} subtitle={townOf(p)} left={<Icon name="property" />} chevron={false} lines={2} selected={now ? p.id === now : undefined} right={now === p.id ? <Icon name="check" /> : undefined} onPress={() => onPick(p)} />
        </View>
      ))}
      {q.trim() && !found.length ? <T v="body" tone="mut">{t("ui.picker.empty", { q: q.trim() })}</T> : null}
    </View>
  );
}
