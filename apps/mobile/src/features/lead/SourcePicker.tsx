import { Anchored, type FieldBinding } from "@/ui/requiredForm";
import { useState } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { SOURCE_KINDS, type Source, type SourceKind } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { Labeled } from "@/features/fields";
import { sourceGroups, sourceInUse, sourceOf } from "@/features/leads";
import { Button, IconButton, StatusChip, TextField } from "@/ui/controls";
import { CheckMark } from "@/ui/checkMark";
import { chosenBleed } from "@/ui/fill";
import { useTheme } from "@/theme/ThemeProvider";
import { SelectField } from "@/ui/selectField";
import { Icon, T } from "@/ui/primitives";
import { Sheet, useToast } from "@/ui/overlays";
import { Divider, ListRow, RowView } from "@/ui/surfaces";
import { StatusNote } from "@/ui/statusNote";
import { SheetFooter } from "@/ui/sheetFooter";

export const sourceKindLabel = (k: SourceKind): DictKey => `src.kind.${k}` as DictKey;

/** Field that shows the chosen source; tap opens the picker. */
export function SourceField({ value, onChange, label, field, testID }: { value: string; onChange: (id: string) => void; label?: string; field?: FieldBinding; testID?: string }) {
  const { db } = useStore();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const s = sourceOf(db, value);
  // #4740 (founder 19.12 #4729 «всё в единой дизайн-системе»): the field as the client's — «Источник · Google ›» in a frame
  // (`SelectField` + the company's list in the sheet, spec 56 §3а.5), not a caption over a bare row
  const body = (
    <View testID={testID}>
      <SelectField
        testID={testID ? `${testID}-field` : undefined}
        label={label ?? t("lead.source")}
        value={s ? value : null}
        items={s ? [{ key: value, label: s.name }] : []}
        // the label says what is chosen; «· необязательно» leaves no room for «Выберите источник» (RU) — one word
        onChange={onChange}
        onOpen={() => setOpen(true)}
        expanded={open}
        opens="list"
      />
      <SourceSheet visible={open} value={value} onClose={() => setOpen(false)} onPick={(id) => { onChange(id); field?.clear(); setOpen(false); }} />
    </View>
  );
  return field ? <Anchored field={field}>{body}</Anchored> : body;
}

/**
 * The company's own list of sources, grouped: marketplaces, ads, people, own channels.
 * "+ New source" creates an entity in the CRM; "edit" renames / hides it. A source with leads is hidden, never deleted.
 */
export function SourceSheet({ visible, value, onClose, onPick, pickOnly }: {
  visible: boolean;
  value?: string;
  onClose: () => void;
  onPick: (id: string) => void;
  /** #4503: only choose — no «＋ Новый источник», no edit (the tech: lead_sources_insert/update are the office's; #4516) */
  pickOnly?: boolean;
}) {
  const { db } = useStore();
  const { t } = useI18n();
  const { c } = useTheme();
  const [edit, setEdit] = useState<(Omit<Source, "id"> & { id?: string }) | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  /** #5671: what is written over `edit`. Held here, not in the form: the sheet unmounts its body while it asks, and «Продолжить правку» must find it */
  const [draft, setDraft] = useState<Partial<Source>>({});
  const dirty = !!edit && (["name", "kind", "phone", "email", "note"] as const).some((k) => k in draft && (draft[k] ?? "") !== (edit[k] ?? ""));
  const leaveForm = () => {
    setEdit(null);
    setDraft({});
  };
  const groups = sourceGroups(db, value);
  const hidden = db.sources.filter((s) => !s.active && s.id !== value);
  const row = (s: Source) => (
    <View key={s.id} style={chosenBleed(c, s.id === value)}>
    <ListRow
      title={s.name}
      subtitle={[s.kind === "person" ? s.phone : undefined, !s.active ? t("src.hidden") : undefined].filter(Boolean).join(" · ") || undefined}
      left={<Icon name={s.kind === "person" ? "user" : s.kind === "ads" ? "chart" : s.kind === "own" ? "home" : "star"} />}
      // the chosen one: the frame and the CheckMark on the right (DS §9 «Выделение выбранного», #5562), the pencil after it
      right={
        <RowView gap={space[2]}>
          {s.id === value ? <CheckMark testID={`src-check-${s.id}`} /> : null}
          {!pickOnly ? <IconButton icon="pencil" label={t("src.edit", { name: s.name })} onPress={() => setEdit(s)} /> : null}
        </RowView>
      }
      selected={s.id === value}
      chevron={false}
      onPress={() => onPick(s.id)}
    />
    </View>
  );
  return (
    <Sheet visible={visible} onClose={() => { leaveForm(); onClose(); }} dirty={dirty} title={edit ? (edit.id ? t("src.editTitle") : t("src.new")) : t("lead.source")}>
      {edit ? (
        <SourceForm d={{ ...edit, ...draft }} set={(p) => setDraft((x) => ({ ...x, ...p }))} onDone={(id) => { leaveForm(); if (id) onPick(id); }} />
      ) : (
        <View style={{ gap: space[3] }}>
          {!pickOnly ? <Button label={t("src.new")} icon="plus" variant="secondary" full onPress={() => setEdit({ name: "", kind: "person", active: true })} /> : null}
          {groups.map((g) => (
            <View key={g.kind} style={{ gap: space[1] }}>
              <T v="micro" tone="mut" w="semibold">
                {t(sourceKindLabel(g.kind))}
              </T>
              <View>
                {g.items.map((s, i) => (
                  <View key={s.id}>
                    {i > 0 ? <Divider /> : null}
                    {row(s)}
                  </View>
                ))}
              </View>
            </View>
          ))}
          {hidden.length ? (
            <View style={{ gap: space[1] }}>
              <Button label={`${t("src.hiddenList")} · ${hidden.length}`} icon={showHidden ? "chevronDown" : "chevronRight"} variant="ghost" onPress={() => setShowHidden(!showHidden)} />
              {showHidden ? hidden.map((s, i) => <View key={s.id}>{i > 0 ? <Divider /> : null}{row(s)}</View>) : null}
            </View>
          ) : null}
        </View>
      )}
    </Sheet>
  );
}

function SourceForm({ d, set, onDone }: { d: Omit<Source, "id"> & { id?: string }; set: (p: Partial<Source>) => void; onDone: (id?: string) => void }) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const taken = store.db.sources.some((s) => s.id !== d.id && s.name.trim().toLowerCase() === d.name.trim().toLowerCase());
  const ok = d.name.trim().length >= 2 && !taken;
  const used = d.id ? sourceInUse(store.db, d.id) : false;
  const save = (patch: Partial<Source> = {}) => {
    const r = store.saveSource({ ...d, ...patch, name: d.name.trim() });
    toast.show(store.online ? t("co.saved") : t("offline.queued"), r.undo);
    onDone(patch.active === false ? undefined : r.id);
  };
  return (
    <View style={{ gap: space[3] }}>
      <Labeled label={t("src.name")}>
        <TextField type="company" value={d.name} onChangeText={(v) => set({ name: v })} required placeholder={t("src.namePh")} />
      </Labeled>
      {taken ? (
        <StatusNote tone="warn">{t("src.taken")}</StatusNote>
      ) : null}
      {/* «Тип · По рекомендации ⌄» — a value of the form (DS §9 А2, spec 56 §3б) */}
      <SelectField<SourceKind> testID="src-kind" label={t("src.kind")} value={d.kind} onChange={(k) => set({ kind: k })} items={SOURCE_KINDS.map((k) => ({ key: k, label: t(sourceKindLabel(k)) }))} />
      {d.kind === "person" ? (
        <>
          <Labeled label={t("co.phone")}>
            <TextField type="phone" value={d.phone ?? ""} onChangeText={(v) => set({ phone: v })} placeholder="(555) 555-0100" icon="phone" />
          </Labeled>
          <Labeled label={t("co.email")}>
            <TextField type="email" value={d.email ?? ""} onChangeText={(v) => set({ email: v })} placeholder="name@example.com" icon="mail" />
          </Labeled>
        </>
      ) : null}
      <Labeled label={t("src.note")}>
        <TextField type="text" value={d.note ?? ""} onChangeText={(v) => set({ note: v })} placeholder={t("src.notePh")} />
      </Labeled>
      <SheetFooter>
        <Button label={t("ue.save")} full disabled={!ok} onPress={() => save()} />
      </SheetFooter>
      {d.id ? (
        <RowView style={{ justifyContent: "space-between" }}>
          <StatusChip status="neutral" label={used ? t("src.usedHint") : t("src.unusedHint")} soft />
          <Button
            label={d.active ? t("src.hide") : t("src.show")}
            icon={d.active ? "close" : "check"}
            variant="ghost"
            size="sm"
            onPress={() => save({ active: !d.active })}
          />
        </RowView>
      ) : null}
      <Button label={t("common.cancel")} variant="ghost" full onPress={() => onDone()} />
    </View>
  );
}
