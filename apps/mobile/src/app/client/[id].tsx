import { Redirect, router, useLocalSearchParams } from "expo-router";
import { useStore } from "@/data/store";
import { leadOfProspect, visibleClients } from "@/features/clients";
import { mergedTarget } from "@/features/clientDuplicates";
import { ClientObject } from "@/features/client/ClientCard";
import { clientSectionOf, type ClientSectionKey } from "@/features/client/nextStep";
import type { ReactNode } from "react";
import { useI18n } from "@/i18n";
import { Button } from "@/ui/controls";
import { LoadFailed } from "@/ui/emptyStates";
import { useFirstLoad } from "@/ui/firstLoad";
import { Arrive, Skeleton } from "@/ui/skeleton";
import { Empty, Screen } from "@/ui/surfaces";

/**
 * Клиент — шаблон «Объект» (DS §12.11, docs/design/client-card.html; the body — features/client/ClientCard `ClientObject`).
 * The open section is `/client/<id>?tab=<work|money|places|log>`; an old address of the 11 sections (`?tab=estimates`, `?s=notes`)
 * opens the section that holds it now (`clientSectionOf`).
 */
export default function ClientScreen() {
  const { id, s, tab } = useLocalSearchParams<{ id: string; s?: string; tab?: string }>();
  const { db, role } = useStore();
  const { t } = useI18n();
  const c = visibleClients(db, role).find((x) => x.id === id);
  const back = () => (router.canGoBack() ? router.back() : router.replace("/clients"));
  // #5132 (DS §13): the company is not read yet on this device — the same skeleton and error as «Главная», never «no client»
  const load = useFirstLoad();
  const wrap = (children: ReactNode) => (
    <Arrive fill phase={load.phase} say={t("brand.boot.loading")}>
      {children}
    </Arrive>
  );
  if (load.phase !== "content")
    return wrap(
      <Screen title={t("clients.title")} back={back}>
        {load.phase === "skeleton" ? <Skeleton shape="overview" label={t("brand.boot.loading")} testID="client-skeleton" /> : null}
        {load.phase === "failed" ? <LoadFailed onRetry={load.retry} testID="client-load-failed" /> : null}
      </Screen>,
    );
  // step 17 C3: an old link to a card merged into another — say where everything went (docs/specs/04 §13)
  const kept = !c ? mergedTarget(db, id) : undefined;
  if (!c && kept && visibleClients(db, role).some((x) => x.id === kept.id))
    return (
      <Screen title={t("clients.title")} back={back}>
        <Empty
          icon="user"
          title={t("clientDup.merged")}
          hint={t("clientDup.mergedHint", { name: kept.name })}
          action={<Button label={t("clientDup.open", { name: kept.name })} onPress={() => router.replace(`/client/${kept.id}`)} />}
        />
      </Screen>
    );
  if (!c)
    return (
      <Screen title={t("clients.title")} back={back}>
        <Empty icon="user" title={t("clients.empty")} />
      </Screen>
    );
  // #4841: a «prospect» is a person who is only a lead — their card is the lead's, not a client's
  const ofLead = leadOfProspect(db, c);
  if (ofLead) return <Redirect href={`/lead/${ofLead.id}`} />;
  const section = clientSectionOf(tab ?? s);
  // the choice goes to `?tab=` (an old `?s=` is read and dropped): «назад» leaves the client, not the section
  const onSection = (k: ClientSectionKey) => router.setParams({ tab: k === "overview" ? undefined : k, s: undefined });
  return wrap(<ClientObject key={c.id} c={c} section={section} onSection={onSection} back={back} />);
}
