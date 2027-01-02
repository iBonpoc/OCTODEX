/**
 * Direction of the business (docs/specs/11-trade.md): a row with a picker sheet for a lead / job / estimate,
 * and the company's list editor in settings. Picker menus are rows (rule 12), the list itself is cards.
 */
import { Fragment, useEffect, useState } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { ID, ServiceCategory } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { TRADES } from "@/features/companySetup";
import { activeCategories, categoryLabel, choosable, nameTaken } from "@/features/serviceCategories";
import { Button, ChoiceChips, TextField } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { Sheet, useToast } from "@/ui/overlays";
import { Card, Divider, Empty, FieldGroup, ListRow, RowView, SectionTitle } from "@/ui/surfaces";
import { CardGrid, ListCard } from "@/ui/listCard";
import { StatusNote } from "@/ui/statusNote";
import { OptionRows } from "@/ui/optionRow";
import { SelectField } from "@/ui/selectField";
import { GroupRow } from "@/ui/groupedList";
import { SheetFooter } from "@/ui/sheetFooter";

/** «Без направления» in the list */
const NONE = "__none";

/** "Direction: Plumbing ›" — hidden while the company has no directions; read-only when the only one is already set */
export function ServiceCategoryRow({
  value,
  onChange,
  readOnly,
  bare,
  group,
  lead,
  onOpen,
}: {
  value?: ID;
  onChange: (id: ID | undefined) => void;
  readOnly?: boolean;
  /** a field of a form: the row straight on the background, no card (DS §11 п.17, #1411); a record's card keeps its card */
  bare?: boolean;
  /** #4259 (design review PR2): a `GroupRow` of the caller's `ListGroup` (the job's «⌄» «Сведения») — no card of its own */
  group?: boolean;
  /** with its icon, as the rows beside it (the estimate's «Замер и направление», #5571) */
  lead?: boolean;
  /** #5105: the caller opens `ServiceCategorySheet` itself (its rows stand in a sheet that must close first) */
  onOpen?: () => void;
}) {
  const { db } = useStore();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const list = db.serviceCategories;
  if (!list.length) return null;
  const press = onOpen ?? (() => setOpen(true));
  const cur = list.find((c) => c.id === value);
  const options = choosable(list, value);
  const fixed = readOnly || (options.length === 1 && options[0].id === value);
  const label = cur ? categoryLabel(cur, t) : t("dir.none");
  const Box = bare ? View : group ? Fragment : Card;
  return (
    <Box>
      {bare ? (
        // #3985 (design review #3970): in a form the direction is a field among fields — the menu field in its frame, «›» opens the
        // list below (DS §9б.2 `opens="list"`); a record's card keeps its row
        <SelectField<string>
          testID="dir-field"
          label={t("dir.title")}
          items={[{ key: (value as string) ?? NONE, label }]}
          value={(value as string) ?? NONE}
          onChange={() => {}}
          onOpen={press}
          expanded={open}
          opens="list"
          disabled={fixed}
        />
      ) : group ? (
        <GroupRow compact testID="dir-row" lead={lead ? { icon: "tag" } : undefined} title={t("dir.title")} subtitle={label} chevron={!fixed && !lead} onPress={fixed ? undefined : press} />
      ) : (
        <ListRow title={t("dir.title")} subtitle={label} onPress={fixed ? undefined : press} />
      )}
      {onOpen ? null : <ServiceCategorySheet value={value} visible={open} onChange={onChange} onClose={() => setOpen(false)} />}
    </Box>
  );
}

/** the picker of «Направление»: a tap picks and closes (spec 56 §3 row 5) */
export function ServiceCategorySheet({ value, visible, onChange, onClose, onExited }: { value?: ID; visible: boolean; onChange: (id: ID | undefined) => void; onClose: () => void; onExited?: () => void }) {
  const { db } = useStore();
  const { t } = useI18n();
  const options = choosable(db.serviceCategories, value);
  return (
    <Sheet visible={visible} onClose={onClose} onExited={onExited} title={t("dir.title")}>
      <OptionRows<string>
        testID="dir-options"
        label={t("dir.title")}
        items={[...options.map((c) => ({ key: c.id as string, title: categoryLabel(c, t), subtitle: c.archivedAt ? t("dir.archived") : undefined })), { key: NONE, title: t("dir.none") }]}
        value={value ?? NONE}
        onChange={(k) => {
          onChange(k === NONE ? undefined : k);
          onClose();
        }}
      />
    </Sheet>
  );
}

/** Settings → Directions of work: add a preset or an own one, rename, reorder, archive / bring back. Owner and admin. */
export function ServiceCategoryEditor() {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const list = store.db.serviceCategories;
  const active = activeCategories(list);
  const archived = list.filter((c) => c.archivedAt);
  const [editing, setEditing] = useState<ServiceCategory | null>(null);
  const [own, setOwn] = useState("");
  const freePresets = TRADES.filter((k) => !active.some((c) => c.seedKey === k));
  const label = (c: ServiceCategory) => categoryLabel(c, t);
  const ownTaken = !!own.trim() && nameTaken(list, own, undefined, t);
  return (
    <>
      {active.length ? (
        // Settings → directions: a list of the company's objects (not a picker in a sheet) — compact cards (06 «Серия B», B4)
        <CardGrid>
          {active.map((c) => (
            <ListCard key={c.id} density="compact" testID={`dir-${c.id}`} lead={{ kind: "icon", icon: "toolbox" }} title={label(c)} when={c.seedKey && !c.name ? t("dir.preset") : t("dir.own")} onPress={() => setEditing(c)} />
          ))}
        </CardGrid>
      ) : (
        <Empty icon="wrench" title={t("dir.empty")} />
      )}
      {freePresets.length ? (
        <Card>
          <SectionTitle title={t("dir.addPreset")} />
          <ChoiceChips<string>
            value=""
            onChange={(k) => toast.show(t("dir.added"), store.saveServiceCategory({ seedKey: k }).undo)}
            items={freePresets.map((k) => ({ key: k, label: t(`trade.${k}` as DictKey) }))}
          />
        </Card>
      ) : null}
      <FieldGroup title={t("dir.addOwn")}>
        {/* the field takes the whole column, the button stands under it (#1427: in one row the placeholder was cut, the button overlapped) */}
        <TextField type="title" value={own} onChangeText={setOwn} label={t("dir.ownLabel")} placeholder={t("dir.ownPlaceholder")} testID="dir-own" />
        <Button
          label={t("dir.add")}
          icon="plus"
          testID="dir-add"
          variant="secondary"
          disabled={!own.trim() || ownTaken}
          onPress={() => {
            toast.show(t("dir.added"), store.saveServiceCategory({ name: own.trim() }).undo);
            setOwn("");
          }}
        />
        {ownTaken ? (
          <StatusNote tone="warn">{t("dir.taken")}</StatusNote>
        ) : null}
        <T v="caption" tone="mut">
          {t("co.tradesNote")}
        </T>
      </FieldGroup>
      {archived.length ? (
        <>
          <SectionTitle title={t("dir.archivedList")} />
          <CardGrid>
            {archived.map((c) => {
              // a card's action cannot be greyed out: when the name is taken again, no «Вернуть» and the card says why
              const blocked = nameTaken(list, label(c), c.id, t) || (!!c.seedKey && active.some((x) => x.seedKey === c.seedKey));
              return (
                <ListCard
                  key={c.id}
                  density="compact"
                  testID={`dir-archived-${c.id}`}
                  lead={{ kind: "icon", icon: "toolbox" }}
                  title={label(c)}
                  when={blocked ? `${t("dir.archived")} · ${t("dir.taken")}` : t("dir.archived")}
                  action={blocked ? undefined : { label: t("dir.restore"), onPress: () => toast.show(t("dir.restored"), store.saveServiceCategory({ id: c.id, archivedAt: undefined }).undo) }}
                />
              );
            })}
          </CardGrid>
        </>
      ) : null}
      <EditSheet c={editing} active={active} onClose={() => setEditing(null)} />
    </>
  );
}

function EditSheet({ c, active, onClose }: { c: ServiceCategory | null; active: ServiceCategory[]; onClose: () => void }) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const [name, setName] = useState("");
  useEffect(() => setName(c ? categoryLabel(c, t) : ""), [c, t]);
  if (!c) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;
  const original = categoryLabel(c, t);
  const dirty = name.trim() !== original;
  const taken = dirty && nameTaken(store.db.serviceCategories, name, c.id, t);
  const i = active.findIndex((x) => x.id === c.id);
  const swap = (j: number) => {
    const other = active[j];
    store.saveServiceCategory({ id: other.id, position: c.position });
    toast.show(t("dir.moved"), store.saveServiceCategory({ id: c.id, position: other.position }).undo);
    onClose();
  };
  const save = () => {
    toast.show(t("dir.renamed"), store.saveServiceCategory({ id: c.id, name: name.trim() }).undo);
    onClose();
  };
  return (
    <Sheet visible={!!c} onClose={onClose} title={original} dirty={dirty} onSave={save}>
      <TextField type="title" required value={name} onChangeText={setName} label={t("dir.ownLabel")} placeholder={t("dir.ownPlaceholder")} />
      {taken ? (
        <StatusNote tone="warn">{t("dir.taken")}</StatusNote>
      ) : null}
      <T v="caption" tone="mut">
        {t("dir.renameHint")}
      </T>
      <SheetFooter>
        <Button label={t("dir.save")} full idle={!dirty} disabled={!name.trim() || taken} onPress={save} />
      </SheetFooter>
      <RowView style={{ gap: space[2] }}>
        <Button label={t("dir.up")} variant="secondary" disabled={i <= 0} onPress={() => swap(i - 1)} />
        <Button label={t("dir.down")} variant="secondary" disabled={i < 0 || i >= active.length - 1} onPress={() => swap(i + 1)} />
      </RowView>
      <Button
        label={t("dir.archive")}
        variant="ghost"
        full
        onPress={() => {
          toast.show(t("dir.archivedDone"), store.saveServiceCategory({ id: c.id, archivedAt: new Date().toISOString() }).undo);
          onClose();
        }}
      />
    </Sheet>
  );
}
