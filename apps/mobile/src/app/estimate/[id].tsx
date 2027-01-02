import { useEffect, useRef, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { DraftScreen } from "@/features/estimate/DraftScreen";
import { estimateScreen } from "@/features/estimate/estimateScreen";
import { whenNoLayer } from "@/ui/openLayers";
import { EstimateObject } from "@/features/EstimateCard";
import { SignedCopyHost } from "@/features/SignedCopy";
import { Empty, Screen } from "@/ui/surfaces";
import { canSeeEstimate } from "@/features/access";
import { NotFound } from "@/ui/emptyStates";

/** how often the draft's screen, its estimate sent or signed meanwhile, looks whether anything typed still waits on it */
const TURN_MS = 250;

/** An estimate: a draft — its editor, the one screen of it (#5571, features/estimate/DraftScreen); any other, and a draft this person may not change — «Смета — просмотр» (Object template): send by link (SMS/email), client view, PDF, on-site signature, deposit → job (features/EstimateCard `EstimateObject`). */
export default function EstimateScreen() {
  const { id, send } = useLocalSearchParams<{ id: string; send?: string }>();
  const { db, role, mode } = useStore();
  const { t } = useI18n();
  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const live = db.estimates.find((x) => x.id === id);
  const kind = live ? estimateScreen(live, { role, me: db.me }) : "view";
  // sent or signed (here or on another phone): the screen becomes the view once nothing typed waits on it and no window is open — never under the hands
  const [stays, setStays] = useState(false);
  const free = useRef<() => boolean>(() => true);
  useEffect(() => {
    if (kind === "editor") return setStays(true);
    if (!stays) return;
    let stop = () => {};
    const timer = setInterval(() => {
      if (!free.current()) return;
      stop();
      stop = whenNoLayer(() => free.current() && setStays(false));
    }, TURN_MS);
    return () => {
      clearInterval(timer);
      stop();
    };
  }, [kind, stays]);
  // deleted on another phone while something typed here is not saved: the editor stays and asks (a copy, or let it go)
  const last = useRef(live);
  if (live) last.current = live;
  const e = live ?? (stays ? last.current : undefined);
  if (!e)
    return (
      <Screen title={t("est.detail")} back={back}>
        <NotFound testID="estimate-not-found" title={t("est.notFound")} listLabel={t("empty.toEstimates")} onList={() => router.replace("/estimates")} />
      </Screen>
    );
  // not the tech's (#868): no access, as the server would answer
  if (live && !canSeeEstimate(db, { role, mode, me: db.me }, e.id))
    return (
      <Screen title={t("est.detail")} back={back}>
        <Empty icon="invoice" title={t("mny.noAccess")} testID="no-access" />
      </Screen>
    );
  // DS §12.11 #2350: the Object template — the header with the status and the sum once, the icons, ONE next step under them
  return (
    <SignedCopyHost key={e.id}>
      {kind === "editor" || stays ? <DraftScreen e={e} openSend={send === "1"} back={back} free={free} /> : <EstimateObject e={e} openSend={send === "1"} back={back} />}
    </SignedCopyHost>
  );
}
