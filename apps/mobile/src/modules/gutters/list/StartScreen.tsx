/**
 * «Замер желобов» from a client's card (spec 33 П24 А3, #697): a measurement is always an address's. One address →
 * straight to its measurement (the newest one's card, else a new one on the canvas); several → pick the address (a row each, its own frame — rule 12, #3519 В1); none →
 * the client's card is where an address is added.
 */
import { useEffect } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { moduleHref, pickLine, pickTitle } from "@/modules/registry";
import { Button } from "@/ui/controls";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { T } from "@/ui/primitives";
import { Card, Screen } from "@/ui/surfaces";
import { useDayWord } from "@/features/useDayWord";
import { clientStart, gutterData } from "../data";
import { clientPick } from "../measurements";

export default function StartScreen() {
  const { db } = useStore();
  const { t } = useI18n();
  const dayWord = useDayWord();
  const params = useLocalSearchParams<{ customer?: string }>();
  const customerId = typeof params.customer === "string" ? params.customer : "";
  const c = db.customers.find((x) => x.id === customerId);
  const to = clientStart({ draw: moduleHref("gutters", "draw"), view: moduleHref("gutters", "view") }, db, customerId);
  const pick = to.kind === "pick" ? clientPick(gutterData(db), to) : null;
  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));
  // one address: no question — straight on (replace: «назад» from the canvas comes back to the client)
  useEffect(() => {
    if (to.kind === "go") router.replace(to.href as Href);
  }, [to.kind, to.kind === "go" ? to.href : ""]);
  return (
    <Screen title={t("mod.gutters.measure")} help={{ body: t("mod.gutters.help.start"), to: { href: moduleHref("gutters", "list") as Href, label: t("mod.gutters.view.toList") } }} subtitle={c?.name} back={back}>
      {pick ? (
        <>
          <T v="body" tone="mut">{t(pick.titleKey)}</T>
          <ListGroup separate testID="start-places">
            {pick.items.map((p) => (
              <GroupRow key={p.id} testID={`start-place-${p.id}`} title={pickTitle(p, t)} subtitle={pickLine(p, pick.atKey, t, dayWord)} lead={{ icon: "property" }} chevron onPress={() => router.replace(p.href as Href)} />
            ))}
          </ListGroup>
        </>
      ) : to.kind === "none" ? (
        <Card style={{ gap: space[3] }}>
          <View testID="start-no-place"><T>{t("mod.gutters.start.noPlace")}</T></View>
          <Button label={t("mod.gutters.start.toClient")} variant="secondary" onPress={() => (c ? router.replace(`/client/${c.id}` as Href) : back())} />
        </Card>
      ) : null}
    </Screen>
  );
}
