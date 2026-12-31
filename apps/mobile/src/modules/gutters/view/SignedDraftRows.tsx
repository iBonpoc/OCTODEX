/**
 * #5522: «Убрать D3 · не согласовано ›» in the job — an edit of the signed drawing left as a draft on this phone. A press opens the drawing it is of. Nothing is
 * left to do (agreed meanwhile, the drawing is as before) — no row.
 */
import { useCallback, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import { useAuth } from "@/cloud/auth";
import { useStore } from "@/data/store";
import type { ID } from "@/data/types";
import { useI18n } from "@/i18n";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { moduleHref } from "../../registry";
import { draftsOfJob, editsKey, loadEdits, type SignedDraft } from "../signedEdit";

export default function SignedDraftRows({ jobId }: { jobId: ID }) {
  const store = useStore();
  const auth = useAuth();
  const { t } = useI18n();
  const [edits, setEdits] = useState<SignedDraft[]>([]);
  const key = editsKey(store.mode === "cloud", auth.company?.companyId, auth.userId);
  useFocusEffect(useCallback(() => {
    let live = true;
    if (key) void loadEdits(key).then((list) => { if (live) setEdits(list); });
    else setEdits([]);
    return () => { live = false; };
  }, [key]));
  const rows = draftsOfJob(store.db, jobId, edits, t);
  if (!rows.length) return null;
  return (
    <ListGroup separate testID="job-gutter-drafts">
      {rows.map((r) => (
        <GroupRow key={r.measurementId} testID={`job-gutter-draft-${r.measurementId}`} lead={{ icon: "ruler" }} title={r.what} status={{ status: "warn", label: t("chg.sig.draft") }} subtitle={t("chg.sig.drafts")} wrap chevron onPress={() => router.push(`${moduleHref("gutters", "draw")}?m=${encodeURIComponent(r.measurementId)}` as never)} />
      ))}
    </ListGroup>
  );
}
