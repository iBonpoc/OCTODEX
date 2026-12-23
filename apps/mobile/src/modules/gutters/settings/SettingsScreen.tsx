/**
 * «Компания → Модули → Gutters → Настройки» — the root (#4463, founder 16.12 «да» v2; DS §12.3 «Настройки»: the root — rows-summaries
 * «›» by groups, a section — a form). Six rows, each says what is chosen now and opens one short page (`settings-<part>`); the price
 * list opens from the module's page (founder 16.12: no «Прайс» row here). No colours, no «край × крепление» / «стена × крепёж»
 * tables, no roof overhang, rain or guards (they did nothing, or the founder took them out).
 * The director (owner / admin) changes them; the office sees them read-only and whom to ask; the module off — read-only with «Подключить».
 */
import { router, type Href } from "expo-router";
import { moduleDef, moduleHref } from "@/modules/registry";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { Screen } from "@/ui/surfaces";
import { k, SettingsBody, summaries, useGutterSettings, v2 } from "./useGutterSettings";

export default function GutterSettingsScreen() {
  const s = useGutterSettings();
  const { t } = s;
  const sum = summaries(s);
  const back = () => (router.canGoBack() ? router.back() : router.replace("/company/modules/gutters"));
  const row = (part: string, icon: "xsK" | "downspout" | "hammer" | "measure" | "estimate" | "sliders", sub: string) => (
    <GroupRow
      testID={`gset-row-${part}`}
      title={t(v2(`row.${part}`))}
      subtitle={sub}
      lead={{ icon }}
      chevron
      onPress={() => router.push(moduleHref("gutters", `settings-${part}`) as never)}
    />
  );
  // #3983 (#1828, #2125 п.9–10): the column 560 from 820 (DS «Экраны настроек на 820/1280»), what the screen is — under «?»
  // #5151: «Связано» — the prices and price list, for whoever the module lets there (places.settings, one truth)
  const prices = moduleDef("gutters")?.places?.settings?.({ role: s.store.role }, s.store.db.moduleData?.gutters).find((a) => a.id === "prices");
  return (
    <Screen
      title={t(k("title"))}
      back={back}
      subtitle={t("mod.gutters.title")}
      help={prices ? { body: t(k("intro")), to: { href: prices.href as Href, label: t("mod.gutters.help.toPrices") } } : t(k("intro"))}
      form
    >
      <SettingsBody s={s} testID="gset-screen">
        <ListGroup title={t(v2("grpNew"))} testID="gset-grp-new">
          {row("gutter", "xsK", sum.gutter)}
          {row("downspout", "downspout", sum.downspout)}
          {/* the hangers' own picture — a new icon goes through the DS (icons.json, the showcase); `hammer` meanwhile */}
          {row("hangers", "hammer", sum.hangers)}
        </ListGroup>
        <ListGroup title={t(v2("grpWork"))} testID="gset-grp-work">
          {row("measure", "measure", sum.measure)}
          {row("estimate", "estimate", sum.estimate)}
        </ListGroup>
        <ListGroup title={t(v2("grpRare"))} testID="gset-grp-rare">
          {row("more", "sliders", sum.more)}
        </ListGroup>
      </SettingsBody>
    </Screen>
  );
}
