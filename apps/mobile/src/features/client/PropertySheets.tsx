/**
 * Sheets of a property (wave C2, docs/specs/04 §7.3): address and kind, access (notes + gate code), people of the property.
 * Every save is a store mutation with "Undo" and works offline.
 */
import { useEffect, useState } from "react";
import * as Crypto from "expo-crypto";
import { useStore } from "@/data/store";
import { companyState } from "@/features/companySetup";
import { PROPERTY_KINDS, type Property, type PropertyKind } from "@/data/types";
import { peopleOf } from "@/data/people";
import { addressHeAlreadyHas } from "@/features/clientDuplicates";
import { canSaveProperty, canSeeGateCode, placeOf } from "@/features/properties";
import { Labeled } from "@/features/fields";
import { useI18n, type DictKey } from "@/i18n";
import { Button, TextField } from "@/ui/controls";
import { OptionRows } from "@/ui/optionRow";
import { SelectField } from "@/ui/selectField";
import { T } from "@/ui/primitives";
import { Sheet, useToast } from "@/ui/overlays";
import { RowView } from "@/ui/surfaces";
import { type GuardedUndo } from "@/data/undo";
import { SheetFooter } from "@/ui/sheetFooter";

/** a new property of this client, ready for the sheet */
export const newProperty = (customerId: string): Property => ({
  id: Crypto.randomUUID(),
  customerId,
  address: "",
  city: "",
  // the state is the company's, filled in by the sheet (#2065: no «CA» in the core)
  place: { city: "", state: "", zip: "" },
  stories: 1,
  contactIds: [],
});

export function PropertySheet({ value, onClose, onSaved, onHad, step, onExited }: {
  value: Property | null;
  onClose: () => void;
  /** #4428: the owner takes the saved address and its undo and says it itself (one toast, one «Вернуть» with what it does next —
   *  a module links its record to it); none — the sheet says «Сохранено» itself, as before */
  onSaved?: (p: Property, undo: GuardedUndo) => void;
  /** #5511: the client has this very address already — it is taken as it is, no second record of one house; the owner says so. None — saved as before */
  onHad?: (p: Property) => void;
  /** #5511: a step after a question about the address: «Новый адрес» and «‹» in place of «✕» (closing goes back to the question) */
  step?: boolean;
  /** #4428: the sheet has left the screen — the owner opens what was under it again (one sheet at a time) */
  onExited?: () => void;
}) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const [d, setD] = useState<Property | null>(value);
  const [d0, setD0] = useState<string>("");
  useEffect(() => {
    const pl = value ? placeOf(value) : undefined;
    // a new address starts in the company's state (#2065); a saved one keeps its own
    const v = value ? { ...value, place: pl && !pl.state ? { ...pl, state: companyState(store.db.company) } : pl } : null;
    setD(v);
    setD0(JSON.stringify(v));
  }, [value]);
  if (!value || !d) return <Sheet visible={false} onClose={onClose} onExited={onExited}>{null}</Sheet>;
  const set = (p: Partial<Property>) => setD((x) => (x ? { ...x, ...p } : x));
  const place = d.place ?? { city: "" };
  const setPlace = (p: Partial<NonNullable<Property["place"]>>) => set({ place: { ...place, ...p } });
  const exists = store.db.properties.some((p) => p.id === d.id);
  const ok = canSaveProperty(d);
  const save = () => {
    const had = onHad && !exists ? addressHeAlreadyHas(store.db.properties, d) : undefined;
    if (had) {
      onHad!(had);
      return onClose();
    }
    const undo = store.saveProperty(d);
    if (onSaved) onSaved(d, undo);
    else toast.show(t("prop.saved"), undo);
    onClose();
  };
  return (
    <Sheet visible={!!value} onClose={onClose} onExited={onExited} closeIsBack={step} title={exists ? t("prop.edit") : t(step ? "job3.new.newAddress" : "prop.new")} dirty={JSON.stringify(d) !== d0} onSave={ok ? save : undefined}>
      <Labeled label={t("prop.street")}>
        <TextField type="street" value={d.address} onChangeText={(v) => set({ address: v })} placeholder={t("prop.street")} icon="pin" required />
      </Labeled>
      <Labeled label={t("prop.unit")}>
        <TextField type="unit" value={d.unit ?? ""} onChangeText={(v) => set({ unit: v })} placeholder={t("prop.unit")} />
      </Labeled>
      <Labeled label={t("co.city")}>
        <TextField type="city" value={place.city} onChangeText={(v) => setPlace({ city: v })} placeholder={t("co.city")} />
      </Labeled>
      <RowView>
        <Labeled label={t("co.state")}>
          <TextField type="state" value={place.state ?? ""} onChangeText={(v) => setPlace({ state: v })} placeholder={companyState(store.db.company) || t("co.state")} />
        </Labeled>
        <Labeled label={t("lead.missing.zip")}>
          <TextField type="zip" value={place.zip ?? ""} onChangeText={(v) => setPlace({ zip: v })} placeholder="91103" />
        </Labeled>
      </RowView>
      <Labeled label={t("prop.label")}>
        <TextField type="text" value={d.label ?? ""} onChangeText={(v) => set({ label: v })} placeholder={t("prop.labelHint")} />
      </Labeled>
      {/* «Тип · Любой ⌄» — a value of the form, a row with a menu (DS §9 А2, spec 56 wave 4) */}
      <SelectField<PropertyKind | "any">
        testID="prop-kind"
        label={t("prop.kind")}
        value={d.kind ?? "any"}
        onChange={(v) => set({ kind: v === "any" ? undefined : v })}
        items={[{ key: "any", label: t("lead.any") }, ...PROPERTY_KINDS.map((k) => ({ key: k, label: t(`prop.kind.${k}` as DictKey) }))]}
      />
      <SheetFooter>
        <Button label={t("ue.save")} full disabled={!ok} onPress={save} />
      </SheetFooter>
    </Sheet>
  );
}

/** access notes (everyone who sees the property) and the gate code (office) */
export function AccessSheet({ value, onClose }: { value: Property | null; onClose: () => void }) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const [notes, setNotes] = useState("");
  const [gate, setGate] = useState("");
  // the code only by the same rule as the property's card (canSeeGateCode, server app.can_see_gate_code): a code loaded in
  // the visit window is not shown after it (sales, a tech) — the field is empty and only a new code is sent (Р-3)
  const known = value && canSeeGateCode(store.db, store.role, value.id) ? (value.gateCode ?? "") : "";
  useEffect(() => {
    setNotes(value?.accessNotes ?? "");
    setGate(known);
  }, [value, known]);
  if (!value) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;
  const dirty = notes !== (value.accessNotes ?? "") || gate !== known;
  const save = () => {
    const undos: GuardedUndo[] = [];
    if (notes !== (value.accessNotes ?? "")) undos.push(store.saveProperty({ ...value, accessNotes: notes }));
    if (gate !== known) undos.push(store.setGateCode(value.id, gate));
    toast.show(gate !== known ? t("prop.gateSaved") : t("prop.saved"), store.undoTogether(undos));
    onClose();
  };
  return (
    <Sheet visible={!!value} onClose={onClose} title={t("prop.access")} dirty={dirty} onSave={save}>
      <Labeled label={t("prop.accessNotes")}>
        <TextField type="note" value={notes} onChangeText={setNotes} placeholder={t("prop.accessNotesHint")} multiline />
      </Labeled>
      <Labeled label={t("prop.gate")}>
        <TextField type="code" value={gate} onChangeText={setGate} placeholder="#1234" />
      </Labeled>
      <T v="caption" tone="mut">
        {t("prop.gateHidden")}
      </T>
      <SheetFooter>
        <Button label={t("ue.save")} full idle={!dirty} onPress={save} />
      </SheetFooter>
    </Sheet>
  );
}

/** which of the client's people belong to this property (tenant, property manager) */
export function PropertyPeopleSheet({ value, onClose }: { value: Property | null; onClose: () => void }) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const [sel, setSel] = useState<string[]>([]);
  useEffect(() => setSel(value?.contactIds ?? []), [value]);
  if (!value) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;
  const c = store.db.customers.find((x) => x.id === value.customerId);
  const people = c ? peopleOf(c) : [];
  const dirty = JSON.stringify(sel) !== JSON.stringify(value.contactIds ?? []);
  const save = () => {
    toast.show(t("prop.saved"), store.saveProperty({ ...value, contactIds: sel }));
    onClose();
  };
  return (
    <Sheet visible={!!value} onClose={onClose} title={t("prop.people")} dirty={dirty} onSave={save}>
      <T v="caption" tone="mut">
        {t("prop.peopleHint")}
      </T>
      {/* which of them — rows with a check (DS §9 А4), the role under the name */}
      <OptionRows<string> multiple testID="prop-people-rows" label={t("prop.people")} value={sel} onChange={setSel} items={people.map((p) => ({ key: p.id, title: p.name || "—", subtitle: t(`person.role.${p.role}` as DictKey) }))} />
      <SheetFooter>
        <Button label={t("ue.save")} full idle={!dirty} onPress={save} />
      </SheetFooter>
    </Sheet>
  );
}
