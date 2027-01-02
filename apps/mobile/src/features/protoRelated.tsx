/** proto, never merged (#5151): the row under the name — only what has no tab; the person is a row, not a button */
import { View } from "react-native";
import { router, type Href } from "expo-router";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { useModulePress } from "@/modules/ModulePlaces";
import { placeActions, type ModuleAction } from "@/modules/registry";
import { jobOfEstimate } from "@/data/jobs";
import { Button } from "@/ui/controls";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { initialsOf } from "@/features/invoice/moneySummary";

export interface ProtoItem { key: string; label: string; onPress: () => void }

export function ProtoRow({ items }: { items: ProtoItem[] }) {
  if (!items.length) return null;
  return (
    <View testID="proto-related" style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
      {items.map((i) => <Button key={i.key} label={i.label} size="phone" variant="outline" onPress={i.onPress} />)}
    </View>
  );
}

/** the person (or the address) of the record: a press opens the client */
export function ProtoPerson({ customerId, propertyId, named }: { customerId?: string; propertyId?: string; named?: boolean }) {
  const { db } = useStore();
  const c = db.customers.find((x) => x.id === customerId);
  const p = db.properties.find((x) => x.id === propertyId);
  if (!c) return null;
  const town = p?.city.split(",")[0];
  return (
    <ListGroup>
      <GroupRow
        testID="proto-person"
        compact
        chevron
        lead={named ? { initials: initialsOf(c.name) } : { icon: "property" }}
        title={named || !p ? c.name : p.address}
        subtitle={named ? [p?.address, town].filter(Boolean).join(", ") : town}
        onPress={() => router.push(`/client/${c.id}` as Href)}
      />
    </ListGroup>
  );
}

/** order: measurement → (lead) → estimate → job → invoice → the document */
export function ProtoRelated({ measure, before = [], after = [] }: { measure?: (ModuleAction & { module: string })[]; before?: ProtoItem[]; after?: ProtoItem[] }) {
  const mods = (measure ?? []).filter((a) => a.opens);
  const { press, ui } = useModulePress(mods);
  const items = [...mods.slice(0, 1).map((a) => ({ key: "measure", label: "Замер", onPress: () => press(a) })), ...before, ...after];
  return items.length ? <><ProtoRow items={items} />{ui}</> : null;
}

/** the estimate's row: measurement of the same house, lead, job, invoice, PDF */
export function ProtoEstimateRow({ estimateId, onPdf }: { estimateId: string; onPdf?: () => void }) {
  const { db, role } = useStore();
  const e = db.estimates.find((x) => x.id === estimateId);
  if (!e) return null;
  const measure = placeActions("property", db.company, { role, propertyId: e.propertyId, leadIds: e.leadId ? [e.leadId] : [] }, undefined, db.moduleData);
  const job = jobOfEstimate(db, e.id);
  const inv = job ? db.invoices.find((i) => i.jobId === job.id) : undefined;
  return (
    <ProtoRelated
      measure={measure}
      before={[
        ...(e.leadId ? [{ key: "lead", label: "Лид", onPress: () => router.push(`/lead/${e.leadId}` as Href) }] : []),
        ...(job ? [{ key: "job", label: "Работа", onPress: () => router.push(`/job/${job.id}` as Href) }] : []),
        ...(inv ? [{ key: "invoice", label: "Счёт", onPress: () => router.push(`/invoice/${inv.id}` as Href) }] : []),
      ]}
      after={onPdf ? [{ key: "pdf", label: "PDF", onPress: onPdf }] : []}
    />
  );
}
