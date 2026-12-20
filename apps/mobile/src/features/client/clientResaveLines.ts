/**
 * #4601 часть C: the words of «Изменили на другом телефоне» on the card of a refused client edit — what the other phone changed
 * (clientConflict, src/data/rejectedClientEdit.ts), field by field («Имя: Sarah Mitchel → у вас Sarah Mitchell») or person by
 * person («Добавили: Tom Lee»). Pure, no react-native: test/clientResaveLines.test.ts.
 */
import { joinAddress } from "@/features/addressLine";
import type { DictKey } from "@/i18n";
import type { ClientConflict, ClientField } from "@/data/rejectedClientEdit";
import type { BillingAddress, DB } from "@/data/types";

export type Say = (k: DictKey, p?: Record<string, string | number>) => string;

const FIELD: Record<ClientField, DictKey> = {
  name: "client.rej.f.name",
  firstName: "client.rej.f.firstName",
  lastName: "client.rej.f.lastName",
  companyName: "client.rej.f.companyName",
  billing: "client.rej.f.billing",
  taxExempt: "client.rej.f.taxExempt",
  taxExemptNote: "client.rej.f.taxExemptNote",
  sourceId: "client.rej.f.source",
};

/** one value as words: empty — «пусто»; yes / no; an address on one line; a source by its name */
export function valueWords(field: ClientField, v: unknown, db: Pick<DB, "sources">, t: Say): string {
  if (v === undefined || v === null || v === "") return t("client.rej.empty");
  if (typeof v === "boolean") return t(v ? "client.rej.yes" : "client.rej.no");
  if (field === "sourceId") return db.sources.find((s) => s.id === v)?.name ?? String(v);
  if (field === "billing" && typeof v === "object") {
    const a = v as BillingAddress;
    return joinAddress(a.line1, a.line2, a.unit, a.city, [a.state, a.zip].filter(Boolean).join(" ")) ?? t("client.rej.empty");
  }
  return String(v);
}

/** the lines under «Изменили на другом телефоне:» — one per field or per kind of people change */
export function conflictLines(c: ClientConflict, db: Pick<DB, "sources">, t: Say): string[] {
  if (c.k === "fields")
    return c.changes.map((x) => t("client.rej.fieldLine", { field: t(FIELD[x.field]), theirs: valueWords(x.field, x.theirs, db, t), mine: valueWords(x.field, x.mine, db, t) }));
  const out: string[] = [];
  if (c.changes.added.length) out.push(t("client.rej.added", { names: c.changes.added.join(", ") }));
  if (c.changes.removed.length) out.push(t("client.rej.removed", { names: c.changes.removed.join(", ") }));
  if (c.changes.changed.length) out.push(t("client.rej.changed", { names: c.changes.changed.join(", ") }));
  // crm-review: «Сохранить мои» sends MY list whole — what they added or changed goes; said before the tap, not after it
  const lost = [...c.changes.added, ...c.changes.changed];
  if (lost.length) out.push(t("client.rej.willDrop", { names: lost.join(", ") }));
  return out;
}
