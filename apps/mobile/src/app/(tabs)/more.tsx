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
import { showsSyncLine } from "@/data/syncLink";
import { moreCounts } from "@/features/moreCounts";
import { useTick } from "@/features/sheets";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { Icon, T } from "@/ui/primitives";
import { Screen, SyncBadge } from "@/ui/surfaces";
import { moduleTabs } from "@/modules/registry";
import { VersionLine } from "@/features/version";

/** the director's «Команда · Настройки компании» get their own group «Компания» (spec 25); sections.ts is not changed */
const COMPANY: ReadonlySet<SectionId> = new Set<SectionId>(["team", "company"]);

/**
 * «Ещё» — the fifth tab (founder 06.11, variant Б; docs/specs/13 v2 §2.3). Founder 07.11 «очень некрасивое меню» →
 * spec 25: grouped ROWS like iOS «Настройки» (as the «Наряд» prototype and rule 12: choice menus are rows), not tiles.
 * Row = the shared GroupRow in a ListGroup (#5151): icon · word · counter · chevron. Counters from moreCounts (the same numbers as «Требует внимания»).
 * «Онлайн · всё сохранено» is quiet (no colour); colour only when there is something to say (SyncBadge).
 * On 820/1280 the same list in one column (component.menuListMax), like the side menu.
 */
export default function More() {
  const { t } = useI18n();
  const { c } = useTheme();
  const { wide } = useDevice();
  useTick();
  const { db, role, mode, companyName, online, queue, notSavedOnDevice } = useStore();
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
      <GroupRow
        key={s.id}
        compact
        testID={`more-${s.id}`}
        title={t(s.label)}
        lead={{ icon: s.icon }}
        // a quiet counter is a mark on the right; only «Просрочено» is a status (icon + word, rule 2)
        value={n?.bad ? undefined : count}
        valueMark
        status={n?.bad && count ? { status: "bad", label: count } : undefined}
        chevron
        onPress={() => openSection(moreHref(s.id, role))}
      />
    );
  };

  return (
    // #3233: the connection is said once — in the profile card, not a second time under the title
    <Screen title={t("nav.more")} sync={false}>
      <View testID="more-screen" style={{ gap: space[4], width: "100%", maxWidth: wide ? component.menuListMax : undefined }}>
        {/* profile and the connection status (13 §2.3, like Jobber) */}
        <ListGroup>
          <GroupRow
            testID="more-profile"
            // spec 26: the profile card opens «Профиль и аккаунт»; «Настройки приложения» is its own row below
            onPress={() => openSection("/settings/profile")}
            lead={{ initials: me?.initials ?? "··" }}
            title={me?.name ?? auth.email ?? t("settings.title")}
            subtitle={who}
            chevron
          />
          <View testID="more-sync" style={{ paddingHorizontal: space[4], paddingVertical: space[2] }}>
            {showsSyncLine(online, queue.length, notSavedOnDevice) ? (
              <SyncBadge />
            ) : (
              // all is well — quiet, no colour (rule 2: colour is for a status that asks for something)
              <View testID="more-sync-ok" style={{ flexDirection: "row", alignItems: "center", gap: space[1] }} accessible accessibilityLabel={t("nav.more.online")}>
                <Icon name="check" s={size.iconSm} color={c.mut} />
                <T v="caption" tone="mut">
                  {t("nav.more.online")}
                </T>
              </View>
            )}
          </View>
        </ListGroup>
        {groups.map((g) => (
          <ListGroup key={g.key} testID={`more-group-${g.key}`} title={g.title ? t(g.title) : undefined}>
            {g.items.map(row)}
          </ListGroup>
        ))}
        {/* the version line lives here, at the bottom of the avatar's menu (design/gorix-ds/GORIX-DS.md §12.12 «Где строка версии и «Демо»», rule 11) */}
        <VersionLine testID="more-version" />
      </View>
    </Screen>
  );
}
