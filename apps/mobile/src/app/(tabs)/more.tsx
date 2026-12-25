import { Fragment } from "react";
import { View } from "react-native";
import { component, size, space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { useAuth } from "@/cloud/auth";
import { roleLabelKey } from "@/features/team";
import { useI18n, type DictKey } from "@/i18n";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { GROUP_TITLE } from "@/nav/NavMenu";
import { openSection } from "@/nav/go";
import { meIsSub, menuGroups, moreHref, sectionHref, type Section, type SectionId } from "@/nav/sections";
import { moreCounts } from "@/features/moreCounts";
import { useHelp } from "@/features/help/useHelp";
import { useTick } from "@/features/sheets";
import { Avatar, StatusChip } from "@/ui/controls";
import { Icon, Press, T } from "@/ui/primitives";
import { Card, Divider, Screen } from "@/ui/surfaces";
import { useQueueLine } from "@/ui/queueLine";
import { waitingWords } from "@/ui/queueLineRules";
import { moduleTabs } from "@/modules/registry";
import { VersionLine } from "@/features/version";

/** the director's «Команда · Настройки компании» get their own group «Компания» (spec 25); sections.ts is not changed */
const COMPANY: ReadonlySet<SectionId> = new Set<SectionId>(["team", "company"]);

/**
 * «Ещё» — the fifth tab (founder 06.11, variant Б; docs/specs/13 v2 §2.3). Founder 07.11 «очень некрасивое меню» →
 * spec 25: grouped ROWS like iOS «Настройки» (as the «Наряд» prototype and rule 12: choice menus are rows), not tiles.
 * Row = icon · word · counter · chevron, 44 high. Counters from moreCounts (the same numbers as «Требует внимания»).
 * «Онлайн · всё сохранено» is quiet (no colour); what has not reached the server is said by the sync line (#5362).
 * On 820/1280 the same list in one column (component.menuListMax), like the side menu.
 */
export default function More() {
  const { t } = useI18n();
  const { c } = useTheme();
  const help = useHelp("more");
  const { wide } = useDevice();
  useTick();
  const { db, role, mode, companyName, queue, syncError } = useStore();
  const say = useQueueLine();
  const waits = waitingWords(queue)?.map((w) => t(w.key, { n: w.n })).join(" · ");
  const auth = useAuth();
  const me = db.members.find((m) => m.id === db.me);
  const who = mode === "cloud" ? (companyName ?? "") : t(roleLabelKey(role, me));
  const counts = moreCounts(db, role, undefined, undefined, mode);
  // on 820/1280 the side menu has the tabs too; here only what is not a tab
  const groups: { key: string; title?: DictKey; items: Section[] }[] = menuGroups(role, false, meIsSub(db), moduleTabs(db.company, role).length > 0)
    .flatMap((g) =>
      g.group === "bottom"
        ? [
            { key: "company", title: "fix.more.groupCompany" as DictKey, items: g.items.filter((s) => COMPANY.has(s.id)) },
            { key: "bottom", title: undefined, items: g.items.filter((s) => !COMPANY.has(s.id)) },
          ]
        : [{ key: g.group as string, title: GROUP_TITLE[g.group], items: g.items }],
    )
    .filter((g) => g.items.length > 0);

  const row = (s: Section) => {
    const n = counts[s.id];
    const count = n ? t(n.label, { n: n.n }) : undefined;
    return (
      <Press
        testID={`more-${s.id}`}
        onPress={() => openSection(moreHref(s.id, role))}
        visibleHeight={size.rowMin}
        accessibilityRole="button"
        // the name is exactly the word (e2e and VoiceOver find rows by it); the counter is the hint
        accessibilityLabel={t(s.label)}
        accessibilityHint={count}
        style={{ flexDirection: "row", alignItems: "center", gap: space[3], minHeight: size.rowMin, paddingHorizontal: space[4] }}
      >
        <View style={{ width: component.avatar.sm, alignItems: "center" }}>
          <Icon name={s.icon} s={size.iconMd} color={c.ink} />
        </View>
        <T v="body" style={{ flex: 1 }} numberOfLines={1}>
          {t(s.label)}
        </T>
        {n && count ? (
          n.bad ? (
            // #3780 пачка 5: StatusChip keeps `alignSelf: flex-start` (a column puts it on the left); in this row it is centred, not on the divider
            <View testID={`more-${s.id}-overdue`} style={{ alignSelf: "center" }}>
              <StatusChip status="bad" label={count} soft />
            </View>
          ) : (
            <T v="caption" tone="mut" tabular>
              {count}
            </T>
          )
        ) : null}
        <Icon name="chevronRight" s={size.iconSm} color={c.mut} />
      </Press>
    );
  };

  return (
    // #3233: the connection is said once — in the profile card, not a second time under the title
    <Screen title={t("nav.more")} help={help}>
      <View testID="more-screen" style={{ gap: space[4], width: "100%", maxWidth: wide ? component.menuListMax : undefined }}>
        {/* profile and the connection status (13 §2.3, like Jobber) */}
        <Card>
          <Press
            testID="more-profile"
            // spec 87 §3: the profile card opens «Профиль и настройки», the one screen of both
            onPress={() => openSection("/settings/profile")}
            visibleHeight={size.rowMax}
            accessibilityRole="button"
            accessibilityLabel={`${me?.name ?? auth.email ?? ""} · ${who}`}
            style={{ flexDirection: "row", alignItems: "center", gap: space[3], minHeight: size.rowMax }}
          >
            <Avatar initials={me?.initials ?? "··"} />
            <View style={{ flex: 1, gap: space[1] }}>
              <T v="body" w="semibold" numberOfLines={1}>
                {me?.name ?? auth.email ?? t("settings.title")}
              </T>
              <T v="caption" tone="mut" numberOfLines={1}>
                {who}
              </T>
              {/* spec 87 §2, #5230: the card says where it leads — the theme and the language live there */}
              <T v="caption" tone="mut" numberOfLines={1}>
                {t("nav.profile")}
              </T>
            </View>
            <Icon name="chevronRight" s={size.iconSm} color={c.mut} />
          </Press>
          {/* #5362: what has not reached the server is said by the sync line alone; here — only «all is well», quiet (rule 2), or that
              the server's data did not come */}
          {!say && syncError ? (
            <View testID="more-sync" style={{ marginTop: space[2] }}>
              <StatusChip status="bad" label={t("account.syncErr.network")} soft />
            </View>
          ) : !say && !queue.length ? (
            <View testID="more-sync" style={{ marginTop: space[2] }}>
              <View testID="more-sync-ok" style={{ flexDirection: "row", alignItems: "center", gap: space[1] }} accessible accessibilityLabel={t("nav.more.online")}>
                <Icon name="check" s={size.iconSm} color={c.mut} />
                <T v="caption" tone="mut">
                  {t("nav.more.online")}
                </T>
              </View>
            </View>
          ) : null}
          {/* the same words as «Профиль»'s row, which opens the list */}
          {waits ? (
            <View testID="more-waiting" style={{ flexDirection: "row", alignItems: "center", gap: space[1], marginTop: space[2] }} accessible accessibilityLabel={waits}>
              <Icon name="send" s={size.iconSm} color={c.mut} />
              <T v="caption" tone="mut" style={{ flexShrink: 1 }}>
                {waits}
              </T>
            </View>
          ) : null}
        </Card>
        {groups.map((g) => (
          <View key={g.key} testID={`more-group-${g.key}`} style={{ gap: space[1] }}>
            {g.title ? (
              <View accessibilityRole="header" style={{ paddingHorizontal: space[4] }}>
                <T v="caption" w="semibold" tone="mut">
                  {t(g.title)}
                </T>
              </View>
            ) : null}
            <Card style={{ paddingHorizontal: 0, paddingVertical: space[1], gap: 0 }}>
              {g.items.map((s, i) => (
                <Fragment key={s.id}>
                  {i > 0 ? (
                    <View style={{ marginLeft: space[4] + component.avatar.sm + space[3] }}>
                      <Divider />
                    </View>
                  ) : null}
                  {row(s)}
                </Fragment>
              ))}
            </Card>
          </View>
        ))}
        {/* the version line lives here, at the bottom of the avatar's menu (design/gorix-ds/GORIX-DS.md §12.12 «Где строка версии и «Демо»», rule 11) */}
        <VersionLine testID="more-version" />
      </View>
    </Screen>
  );
}
