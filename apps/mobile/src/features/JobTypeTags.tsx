/**
 * «Тип работы» and «Метки» on a job (docs/specs/17-job.md §11.1, 3b-2): rows of the details card; the office and the
 * owner change them in a sheet (choices as rows / chips, rule 12). Server: jobs.job_type_id, set_job_tags.
 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { DB, Job } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { tagLabel } from "@/features/clients";
import { Button } from "@/ui/controls";
import { OptionRows } from "@/ui/optionRow";
import { Sheet, useToast } from "@/ui/overlays";
import { ListRow, RowView } from "@/ui/surfaces";
import { GroupRow } from "@/ui/groupedList";
import type { ReactNode } from "react";
import { SheetFooter } from "@/ui/sheetFooter";

export function jobTypeName(db: Pick<DB, "jobTypes">, id: string | undefined, t: (k: DictKey) => string): string | undefined {
  const jt = (db.jobTypes ?? []).find((x) => x.id === id);
  if (!jt) return undefined;
  return jt.name ?? (jt.seedKey ? t(`job3.jt.${jt.seedKey}` as DictKey) : undefined);
}

/** «Без типа» in the list of types */
const NONE = "__none";

/** the pickers of «Тип работы» and «Метки»: one at a time, open by `sheet`. Apart from the rows so that a screen whose rows stand in a
 *  sheet can close that sheet first (#5105, DS Б1: no sheet over a sheet) */
export function JobPickSheets({ job, sheet, onClose, onExited }: { job: Job; sheet: "type" | "tags" | null; onClose: () => void; onExited?: () => void }) {
  const store = useStore();
  const { db } = store;
  const { t } = useI18n();
  const toast = useToast();
  const [sel, setSel] = useState<string[]>(job.tagIds ?? []);
  useEffect(() => {
    if (sheet === "tags") setSel(job.tagIds ?? []);
    // the marks as they stand when the sheet opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet]);
  const types = (db.jobTypes ?? []).filter((x) => !x.archivedAt || x.id === job.jobTypeId).sort((a, b) => a.position - b.position);
  const tags = db.tags.filter((x) => x.active || (job.tagIds ?? []).includes(x.id)).sort((a, b) => a.position - b.position);
  const queued = (msg: string) => (store.online ? msg : t("offline.queued"));
  const pickType = (id: string | null) => {
    onClose();
    if ((id ?? undefined) === job.jobTypeId) return;
    toast.show(queued(t("job5.type.saved")), store.setJobType(job.id, id));
  };
  const saveTags = () => {
    onClose();
    toast.show(queued(t("job5.tags.saved")), store.setJobTags(job.id, sel));
  };
  return (
    <>
      <Sheet visible={sheet === "type"} onClose={onClose} onExited={onExited} title={t("job5.type.pick")}>
        {/* the sheet's one question — rows, a tap picks and closes, `CheckMark` at the chosen (spec 56 §3 row 5) */}
        <OptionRows<string>
          testID="job-type-options"
          label={t("job5.type.pick")}
          items={[...types.map((x) => ({ key: x.id, title: jobTypeName(db, x.id, t) ?? "" })), { key: NONE, title: t("job3.noType") }]}
          value={job.jobTypeId ?? NONE}
          onChange={(k) => pickType(k === NONE ? null : k)}
        />
      </Sheet>
      <Sheet visible={sheet === "tags"} onClose={onClose} onExited={onExited} title={t("job5.tags")} dirty={sel.slice().sort().join() !== (job.tagIds ?? []).slice().sort().join()} onSave={saveTags}>
        <View style={{ gap: space[3] }}>
          {/* several marks — rows with a check (spec 56 §3 row 7), not chips */}
          <OptionRows<string> multiple testID="job-tags-options" label={t("job5.tags")} items={tags.map((x) => ({ key: x.id, title: tagLabel(x, t) }))} value={sel} onChange={setSel} />
          <SheetFooter>
            <RowView>
              <Button label={t("ue.save")} full onPress={saveTags} />
            </RowView>
          </SheetFooter>
        </View>
      </Sheet>
    </>
  );
}

/**
 * `group` (#4259, design review PR2): the two rows as `GroupRow`s handed to the caller, who puts them in its one `ListGroup` with the
 * other facts («Команда · Тип работы · Метки · Направление» of the job's «⌄»). `onPick` — the caller opens `JobPickSheets` itself.
 */
export function JobTypeTags({ job, canEdit, group, onPick }: { job: Job; canEdit: boolean; group?: (type: ReactNode, tags: ReactNode) => ReactNode; onPick?: (k: "type" | "tags") => void }) {
  const { db } = useStore();
  const { t } = useI18n();
  const [sheet, setSheet] = useState<"type" | "tags" | null>(null);
  const tagNames = (job.tagIds ?? []).map((id) => db.tags.find((x) => x.id === id)).filter(Boolean).map((x) => tagLabel(x!, t));
  const open = onPick ?? setSheet;
  const row = (label: string, value: string, onPress: (() => void) | undefined, testID: string) =>
    group ? <GroupRow key={testID} compact testID={testID} title={label} subtitle={value} chevron={!!onPress} onPress={onPress} /> : <ListRow title={label} subtitle={value} onPress={onPress} />;
  const typeRow = row(t("job3.type"), jobTypeName(db, job.jobTypeId, t) ?? t("job3.noType"), canEdit ? () => open("type") : undefined, "job-type");
  const tagsRow = row(t("job5.tags"), tagNames.join(", ") || t("job5.tags.none"), canEdit ? () => open("tags") : undefined, "job-tags");
  return (
    <>
      {group ? group(typeRow, tagsRow) : (
        <>
          {typeRow}
          {tagsRow}
        </>
      )}
      {onPick ? null : <JobPickSheets job={job} sheet={sheet} onClose={() => setSheet(null)} />}
    </>
  );
}
