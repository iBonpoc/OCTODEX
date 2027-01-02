/**
 * #3076 «Фото и файлы» клиента: every photo of the client's visits as a grid, grouped by visit (the newest first, as the moments
 * of iOS «Фото»), and the client's other files as rows under them. A group's title is the day; its first row — the job, the time
 * and the tech, «›» — opens the visit, the grid is under it. A photo opens the same viewer as the visit's strip (PhotoStrip, read-only here: a visit's photos are added and deleted in the
 * visit; a photo without a visit — «Повторить» and «Удалить» here, #3161). The filter — «Объект» and «Работа» fields (DS А2) — shows only when there is more than one to choose from.
 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { space } from "@octo/design-tokens";
import type { Customer, FileKind } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { PhotoStrip } from "@/features/PhotoStrip";
import { visitWhen } from "@/features/schedule";
import { useClientFacts } from "@/features/client/ClientSections";
import { canAddClientPhoto, canRemoveClientPhoto, clientMediaOf, filterMedia, mediaChoices } from "@/features/client/clientMedia";
import { useStore } from "@/data/store";
import { useToast } from "@/ui/overlays";
import { GroupedList, GroupRow, ListGroup } from "@/ui/groupedList";
import { SelectField } from "@/ui/selectField";
import { Button } from "@/ui/controls";
import { usePhotoPick } from "@/features/usePhotoPick";
import { Empty } from "@/ui/surfaces";
import { memberName } from "@/features/team";
import type { IconKey } from "@/ui/primitives";

const ALL = "_all";
const KIND_ICON: Record<FileKind, IconKey> = { photo: "image", receipt: "receipt", signature: "signature", drawing: "ruler", document: "doc" };

export function ClientFiles({ c, embedded }: { c: Customer; embedded?: boolean }) {
  const f = useClientFacts(c);
  const { db, r, visits } = f;
  const { t, day, time } = useI18n();
  const store = useStore();
  const toast = useToast();
  // #3161: a photo without a visit has no visit to retry or delete it from — here. «Удалить» — canRemoveClientPhoto, photo by photo
  const { pick: addPhoto, sheet: addSheet } = usePhotoPick((uri, _small, batch) => {
    const undo = store.addClientFile(c.id, uri);
    if (!batch) toast.show(t("toast.photo"), undo);
    return undo;
  });
  const mayAdd = canAddClientPhoto(db, store.role, c.id);
  const retryLoose = (id: string) => toast.show(store.online ? t("photoUp.retried") : t("offline.queued"), store.retryClientFile(id));
  const removeLoose = (id: string) => toast.show(t("photo.deleted"), store.removeClientFile(id));
  const [propertyId, setProperty] = useState<string | null>(null);
  const [jobId, setJob] = useState<string | null>(null);
  const all = useMemo(() => clientMediaOf(db, visits, c.id, new Set(r.jobs.map((j) => j.id))), [db, visits, c.id, r.jobs]);
  const jobOf = (id?: string) => (id ? db.jobs.find((j) => j.id === id) : undefined);
  const shown = filterMedia(all, { propertyId, jobId }, (fi) => jobOf(fi.jobId));
  const choices = mediaChoices(all, r.properties, r.jobs, propertyId);

  if (!all.total) return <><Empty icon="image" title={t("c3076.empty")} hint={embedded ? undefined : t("c3076.emptyHint")} testID="client-files-empty" action={embedded && mayAdd ? <Button label="Фото" icon="plus" variant="outline" onPress={addPhoto} /> : undefined} />{addSheet}</>;

  return (
    <GroupedList testID="client-files">
      {addSheet}
      {embedded && mayAdd ? <ListGroup separate><GroupRow lead={{ icon: "plus" }} title="Фото" onPress={addPhoto} testID="client-files-add" /></ListGroup> : null}
      {choices.properties.length > 1 || choices.jobs.length > 1 ? (
        <ListGroup>
          {choices.properties.length > 1 ? (
            <SelectField<string>
              testID="client-files-property"
              label={t("c3076.property")}
              value={propertyId ?? ALL}
              items={[{ key: ALL, label: t("c3076.allProperties"), top: true }, ...choices.properties.map((p) => ({ key: p.id, label: p.address || p.city || t("lead.noAddress"), subtitle: p.address ? p.city : undefined }))]}
              onChange={(k) => {
                setProperty(k === ALL ? null : k);
                setJob(null);
              }}
            />
          ) : null}
          {choices.jobs.length > 1 ? (
            <SelectField<string>
              testID="client-files-job"
              label={t("c3076.job")}
              value={jobId ?? ALL}
              items={[{ key: ALL, label: t("c3076.allJobs"), top: true }, ...choices.jobs.map((j) => ({ key: j.id, label: j.title }))]}
              onChange={(k) => setJob(k === ALL ? null : k)}
            />
          ) : null}
        </ListGroup>
      ) : null}
      {!shown.total ? <Empty icon="image" title={t("c3076.emptyFilter")} testID="client-files-none" /> : null}
      {shown.loose.length ? (
        // #3085: the client's photos without a visit (sent by the client, added here with «＋»)
        <ListGroup title={t("c3076.loose")} testID="client-files-loose">
          <View style={{ padding: space[3] }}>
            <PhotoStrip
              grid
              title={t("c3076.k.photo")}
              // #4628 (хвост #1080): the file's own «is in the cloud» — a photo with no file there is not asked for its link (spec 86 §5)
              photos={shown.loose.map((fi) => ({ id: fi.id, kind: "before" as const, uri: fi.uri, inCloud: fi.inCloud, ...(fi.upload ? { upload: fi.upload } : {}) }))}
              onRetry={mayAdd ? retryLoose : undefined}
              onRemove={removeLoose}
              canRemove={(id) => {
                const fi = shown.loose.find((x) => x.id === id);
                return !!fi && canRemoveClientPhoto(db, store.role, c.id, fi);
              }}
            />
          </View>
        </ListGroup>
      ) : null}
      {shown.groups.map((g) => (
        <ListGroup key={g.visit.id} testID={`client-files-visit-${g.visit.id}`} title={day(g.visit.start)}>
          <GroupRow
            compact
            wrap
            testID={`client-files-open-${g.visit.id}`}
            lead={{ icon: "calendar" }}
            title={g.job?.title ?? t("c3076.visit")}
            subtitle={[visitWhen(g.visit, time, t("plan5.allDay"), false), memberName(db, g.visit.techId, t)].filter(Boolean).join(" · ")}
            chevron
            onPress={() => router.push(`/visit/${g.visit.id}`)}
          />
          <View style={{ padding: space[3] }}>
            <PhotoStrip grid photos={g.photos} caption={[g.job?.title, day(g.visit.start), memberName(db, g.visit.techId, t)].filter(Boolean).join(" · ")} />
          </View>
        </ListGroup>
      ))}
      {shown.files.length ? (
        <ListGroup title={t("c3076.files")} count={shown.files.length} testID="client-files-files">
          {shown.files.map((fi) => {
            const j = jobOf(fi.jobId);
            const href = fi.visitId ? `/visit/${fi.visitId}` : fi.jobId ? `/job/${fi.jobId}` : null;
            return (
              <GroupRow
                key={fi.id}
                testID={`client-file-${fi.id}`}
                lead={{ icon: KIND_ICON[fi.kind] }}
                title={t(`c3076.k.${fi.kind}` as DictKey)}
                subtitle={[day(fi.at), j?.title].filter(Boolean).join(" · ")}
                chevron={!!href}
                onPress={href ? () => router.push(href as never) : undefined}
              />
            );
          })}
        </ListGroup>
      ) : null}
    </GroupedList>
  );
}
