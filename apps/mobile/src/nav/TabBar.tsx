import { useMemo, useState } from "react";
import { router, useGlobalSearchParams, usePathname, useRootNavigationState, useSegments, type Href } from "expo-router";
import { View, useWindowDimensions } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { component, radius, size, space, spaceHalf, themes } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { useI18n, type DictKey } from "@/i18n";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { Icon, Press, T } from "@/ui/primitives";
import { UnsavedAskSheet } from "@/ui/unsavedAskSheet";
import { useNavInsets } from "@/ui/surfaces";
import { useKeyboardHeight } from "@/ui/keyboard";
import { QueueLine } from "@/ui/queueLine";
import { appStackRoutes, formsAbove, litSection, moduleTabUnder, showsTabBar, stepsToForm, tabLeave, tabRouteKey, tabUnder } from "./tabBarRule";
import { setNavState } from "./go";
import { emitTabReselect, reselectAction } from "./tabReselect";
import { useTabBarHidden } from "./tabBarHide";
import { useAuth } from "@/cloud/auth";
import { gateFreePath } from "@/features/legal";
import { activeSection } from "./hierarchy";
import { meIsSub, sectionHref, tabOf, tabs, type SectionId } from "./sections";
import { moduleTabs } from "@/modules/registry";
import { buildAttention } from "@/features/attention";
import { badgeText } from "@/ui/headerIconRules";

/**
 * Phone: a bar across the bottom (56 + the safe area, DS §12.12 «Панель вкладок»), the 5 tabs of docs/specs/13 §2.1 — the same
 * for every role. Tablet/desktop: none — the side menu (SideNav, 13 §2.5) takes its place.
 * The active tab: the icon 22 and the word 12 in `accText`, no fill (v2; the floating glass pill with a yellow fill is gone).
 * DS §12.11: Главная · План · Клиенты · Деньги · Лиды; a section of «Ещё» (the avatar) lights none.
 */
export function TabBar() {
  const store = useStore();
  const pathname = usePathname();
  const params = useGlobalSearchParams();
  const segments = useSegments();
  const { wide } = useDevice();
  const signing = useTabBarHidden();
  const { session, legal } = useAuth();
  const { t } = useI18n();
  const root = useRootNavigationState();
  // goTo (a plain function, no hooks) reads the stack from here: the shell always renders the bar, at every width
  setNavState(root);
  const [ask, setAsk] = useState<Href | null>(null);
  // the lit tab is the one the card was opened from (audit 12 §1); a search lights none (tabBarRule litSection)
  const own = litSection(tabRouteKey(segments.join("/")), activeSection(pathname, params, store.db, store.role), tabUnder(root));
  // DS §12.11: the money lists light «Деньги», a lead lights «Лиды»; a section of «Ещё» (the avatar) lights no tab;
  // with a module's tab «План» is not a tab (#1487): the Plan opened from «Ещё» lights none
  const sec = tabOf(own, store.role, moduleTabs(store.db.company, store.role).length > 0, meIsSub(store.db));
  // every phone screen but forms, the signature, sign-in, /p and the legal texts (docs/specs/28)
  // a module's own screens hide the bar (the canvas needs the whole screen) — but not the one that is a tab of its own
  // («Замеры», place «tab»)
  const modTab = moduleTabs(store.db.company, store.role).some((m) => pathname === m.href);
  if (wide || signing || !(showsTabBar(segments.join("/")) || modTab)) return null;
  // help and the documents before the consent is given (the gate is open over them): the app is closed — no bar
  if (session && (legal === "first" || legal === "changed") && gateFreePath(pathname)) return null;
  // a tab from a card: back down to the tabs (dismissTo — navigate would push a second copy of the tabs, review #274),
  // then the tab; on the tabs themselves — just the tab. «On the tabs» = the top of the stack is the tabs, not «nothing to
  // dismiss»: after a card opened by a link ([card, (tabs)]) or the old role change ([(tabs), settings, (tabs)]) dismissTo did
  // nothing (e2e 134)
  const leave = (href: Href) => {
    if (tabLeave(appStackRoutes(root)) === "dismissTo") router.dismissTo(href);
    else router.navigate(href);
  };
  const go = (id: SectionId) => goHref(sectionHref(id, store.role) as Href);
  const goHref = (href: Href) => {
    // a form lies under this card (a new lead → «already a client» → the client): never drop it silently (rule 5)
    const forms = formsAbove(appStackRoutes(root));
    if (forms.length) setAsk(href);
    else leave(href);
  };
  // DS §7.3 (З35): the lit tab pressed again — on its root the page goes to its top; from a card — the usual way back to the root
  const again = (id: string, href: Href) => {
    const how = reselectAction({ pressed: id, current: id, path: pathname, params, href: href as string });
    if (how !== "top" || !emitTabReselect()) goHref(href);
  };
  return (
    <>
      {/* #4679: a card opened from a module's tab lights that tab (by the source), not «Главная» under the stack */}
      <NavPill current={sec} modUnder={moduleTabUnder(root, moduleTabs(store.db.company, store.role))} onGo={go} onGoHref={goHref} onAgain={again} path={pathname} />
      {/* #4661 PR-3: the one question about unsaved work (DS Б1); the form lies under this card — it is saved only there: «Вернуться к форме» */}
      <UnsavedAskSheet
        visible={!!ask}
        text={t("unsaved.formBelowText")}
        onKeep={() => setAsk(null)}
        // the form is saved only on itself: the safe answer is the way to it (rule 33 — the button goes where it is fixed)
        onToForm={() => {
          setAsk(null);
          const n = stepsToForm(appStackRoutes(root));
          if (n > 0) router.dismiss(n);
        }}
        onDiscard={() => {
          const href = ask;
          setAsk(null);
          if (href) leave(href);
        }}
      />
    </>
  );
}

function NavPill({
  current: sectionNow,
  modUnder,
  onGo,
  onGoHref,
  onAgain,
  path,
}: {
  current: SectionId | undefined;
  /** #4679: the module's tab the card was opened from */
  modUnder?: string;
  onGo: (id: SectionId) => void;
  onGoHref: (href: Href) => void;
  /** the lit tab pressed again (DS §7.3, З35) */
  onAgain: (id: string, href: Href) => void;
  path: string;
}) {
  const { role, db } = useStore();
  const { t } = useI18n();
  const { c, name } = useTheme();
  // правило 2, исключение 4 («красное число… пусть будет красное»): кружок «Лиды» всегда красный темы — «Повышение контраста» его не меняет
  const leadsRed = themes[name].status.bad.text;
  const { wide } = useDevice();
  const nav = useNavInsets();
  const { width } = useWindowDimensions();
  /** on a phone the bar would sit on top of the keyboard and cover the field: hide it while typing */
  const kb = useKeyboardHeight();
  // the core's tabs; a usable module's section (place «tab», founder 09.11 «Замеры») takes the place of «План», which goes
  // to «Ещё» — five tabs, not six (founder 16.11, #1487; DS §5.3)
  // DS §12.11 (BUILD-PLAN §2 п.2): a module's own tab stands where «План» was — only with the module on
  const mods = moduleTabs(db.company, role);
  const core = tabs(role, mods.length > 0, meIsSub(db));
  type Item = { id: string; label: string; icon: (typeof core)[number]["icon"]; href: Href; onPress: () => void };
  const coreItem = (s: (typeof core)[number]): Item => ({ id: s.id as string, label: s.label as string, icon: s.icon, href: sectionHref(s.id, role) as Href, onPress: () => onGo(s.id) });
  const modItems: Item[] = mods.map((m) => ({ id: m.tabId, label: m.labelKey as string, icon: m.icon, href: m.href as Href, onPress: () => onGoHref(m.href as Href) }));
  const items: Item[] = core.flatMap((s, i) => (i === 1 && modItems.length ? [...modItems, coreItem(s)] : [coreItem(s)]));
  // #2363 q78 (founder 21.11: «А, красное»): the count of leads with no answer on the «Лиды» tab — the same count as the Home tile
  // «Лиды без ответа»; the tab says it with its icon AND word, VoiceOver hears «Лиды, 2 без ответа»
  const leadsN = useMemo(() => buildAttention(db, role).filter((x) => x.kind === "lead").length, [db, role]);
  const modNow = mods.find((m) => path === m.href || path.startsWith(`${m.href}/`));
  const current: string | undefined = modNow ? modNow.tabId : (modUnder ?? sectionNow);

  // 820/1280: the side menu instead; phone: hidden while typing
  if (wide || kb > 0) return null;

  const fade = component.tabBar.fade;
  return (
    // DS §12.12 «Панель вкладок»: a bar across the width, 56 + the bottom zone, on the `tab` ground that the content fades into
    // from the top; the icon 22 over the word 12; the active tab — the icon and the word in `accText`, NO fill under it
    <View
      pointerEvents="box-none"
      style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingTop: fade, paddingLeft: nav.left, paddingRight: nav.right }}
    >
      <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}>
        <Svg width={width} height={fade}>
          <Defs>
            <LinearGradient id="tab-fade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={c.tab} stopOpacity={0} />
              <Stop offset="1" stopColor={c.tab} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width={width} height={fade} fill="url(#tab-fade)" />
        </Svg>
        <View style={{ flex: 1, backgroundColor: c.tab }} />
      </View>
      {/* #2214: «Ждёт отправки · N» — a thin line of the bar itself, over the tabs, only while something waits or there is no network */}
      <QueueLine docked />
      <View key={`${role}-${wide}`} testID="tab-bar" role="tablist" style={{ flexDirection: "row", alignItems: "stretch", height: size.tabbarH, marginBottom: nav.tabBottom }}>
        {items.map((it) => {
          const sel = it.id === current;
          const tone = sel ? c.accText : c.mut;
          return (
            <Press
              key={it.id}
              testID={`tab-${it.id}`}
              onPress={sel ? () => onAgain(it.id, it.href) : it.onPress}
              accessibilityRole="tab"
              accessibilityState={{ selected: sel }}
              aria-selected={sel}
              accessibilityLabel={t(it.label as DictKey)}
              // the tab's name stays «Лиды»; the count is its value — VoiceOver reads «Лиды, 2 без ответа»
              accessibilityValue={it.id === "leads" && leadsN ? { text: t("r1.tab.leadsWaiting", { n: leadsN }) } : undefined}
              containerStyle={{ flex: 1 }}
              style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: spaceHalf.hair }}
            >
              <View>
                <Icon name={it.icon} s={component.tabBar.icon} color={tone} active={sel} />
                {it.id === "leads" && badgeText(leadsN) ? (
                  <View
                    testID="leads-badge"
                    pointerEvents="none"
                    style={{ position: "absolute", top: -space[1], left: component.tabBar.icon - space[2], minWidth: component.tabBar.badge, height: component.tabBar.badge, paddingHorizontal: spaceHalf.tight, borderRadius: radius.pill, backgroundColor: leadsRed, alignItems: "center", justifyContent: "center" }}
                  >
                    <T v="micro" w="bold" tabular style={{ color: c.bg, fontSize: component.tabBar.badgeText, lineHeight: component.tabBar.badge }}>
                      {badgeText(leadsN)}
                    </T>
                  </View>
                ) : null}
              </View>
              <T v="micro" style={{ color: tone }} numberOfLines={1} capped>
                {t(it.label as DictKey)}
              </T>
            </Press>
          );
        })}
      </View>
    </View>
  );
}
