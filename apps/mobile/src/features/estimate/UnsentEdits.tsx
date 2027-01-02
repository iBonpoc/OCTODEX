/** #5381: «Есть неотправленные правки · Продолжить» on the estimate's and the lead's card (the rule — unsentRule.ts) */
import { useCallback, useEffect, useState } from "react";
import { router, useFocusEffect, type Href } from "expo-router";
import { useAuth } from "@/cloud/auth";
import { useStore } from "@/data/store";
import type { Estimate } from "@/data/types";
import { draftsKey, onDraftsWritten, readDrafts, type EstimateDraft } from "@/features/estimateDraft";
import { isForeign } from "@/features/foreignDeal";
import { officeEstimate } from "@/features/techPrices";
import { companyToday } from "@/features/zone";
import { useI18n } from "@/i18n";
import { Banner } from "@/ui/banner";
import { StatusNote } from "@/ui/statusNote";
import { estimateEditHref } from "./estimateScreen";
import { UNSENT_HINT, unsentEdits } from "./unsentRule";

const NONE: EstimateDraft[] = [];

/** the person's drafts as they are on the phone: read when the screen is shown and each time an editor has closed — never written from here */
function useDraftsOnPhone(): EstimateDraft[] {
  const { mode } = useStore();
  const auth = useAuth();
  const key = draftsKey(mode === "cloud", auth.company?.companyId, auth.userId);
  const [got, setGot] = useState<{ key: string; list: EstimateDraft[] } | null>(null);
  const read = useCallback(() => {
    let on = true;
    if (key) void readDrafts(key).then((list) => on && setGot({ key, list }));
    return () => {
      on = false;
    };
  }, [key]);
  useFocusEffect(read);
  useEffect(() => onDraftsWritten(read), [read]);
  // another company's list is never shown while this one's is read
  return got && got.key === key ? got.list : NONE;
}

/** `list` — the estimates of this card (a lead may have several: the one edited last is said, by its number). `quiet` — the screen has its banner already (DS Б9) */
export function UnsentEdits({ list, named, quiet }: { list: readonly Estimate[]; named?: boolean; quiet?: boolean }) {
  const { db, role } = useStore();
  const { t } = useI18n();
  const drafts = useDraftsOnPhone();
  const now = Date.now();
  const today = companyToday();
  const found = list
    .filter((e) => !!e.doc && !isForeign(e) && !officeEstimate(e, { role, me: db.me }))
    .flatMap((e) => {
      const u = unsentEdits(drafts, e, now, today);
      return u ? [{ e, ...u }] : [];
    })
    .sort((a, b) => b.at.localeCompare(a.at))[0];
  if (!found) return null;
  const { e, kind } = found;
  const title = [named ? e.number || e.title : undefined, t("uns5381.title")].filter(Boolean).join(" · ");
  const go = () => router.push(estimateEditHref(e) as Href);
  if (quiet)
    return (
      <StatusNote tone="warn" testID="est-unsent" action={{ label: t("uns5381.continue"), onPress: go, testID: "est-unsent-action" }}>
        {`${title}. ${t(UNSENT_HINT[kind])}`}
      </StatusNote>
    );
  return <Banner tone="warn" testID="est-unsent" title={title} hint={t(UNSENT_HINT[kind])} action={{ label: t("uns5381.continue"), onPress: go }} />;
}
