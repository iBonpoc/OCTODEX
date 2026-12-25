import { useEffect, useRef, useState } from "react";
import { Platform, View, ScrollView, type ScrollViewInstance, type ViewStyle } from "react-native";
import { usePathname } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { component, radius, size, space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { useAuth } from "@/cloud/auth";
import { openCompanies, useCanSwitch } from "@/features/CompanySwitcher";
import { roleLabelKey } from "@/features/team";
import { useI18n } from "@/i18n";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { Avatar } from "@/ui/controls";
import { selectedFrame } from "@/ui/fill";
import { BrandMark } from "@/ui/brand";
import { QueueLine } from "@/ui/queueLine";
import { router } from "expo-router";
import { Icon, Press, T, type IconKey } from "@/ui/primitives";
import { useFontScale } from "@/ui/fontScale";
import { useScrollFade } from "@/ui/scrollFade";
import { meIsSub, menuGroups, sectionHref, type SectionId } from "./sections";
import { moduleTabs } from "@/modules/registry";
import { GROUP_TITLE, useMenuCurrent, useNavMenu } from "./NavMenu";
import { jumpToSection } from "./sectionJump";
import { isAppPath, sideNavWidth } from "./shell";
import { longestWord, RAIL_LABEL_LINES, railLabelRoom, railLabelScale } from "./railLabel";
import { useTabBarHidden } from "./tabBarHide";

export { isAppPath };

/**
 * Side menu on 820 and 1280 (docs/specs/13 §2.5, 13а §8): a rail of icons with labels, always on screen.
 * ☰ on top: 1280 — opens the full menu that pushes the content (remembered per person); 820 — the full menu over it.
 * The phone has the bottom tabs and ☰ in the header instead.
 */
export function SideNav() {
  const { t } = useI18n();
  const { c } = useTheme();
  const { device, wide } = useDevice();
  const insets = useSafeAreaInsets();
  const store = useStore();
  const { db, role, mode, companyName } = store;
  const auth = useAuth();
  const menu = useNavMenu();
  const current = useMenuCurrent();
  const path = usePathname();
  const canSwitch = useCanSwitch();
  // a screen that needs the whole screen (useHideTabBar: the signature pad, a module's full-screen screens — a drawing canvas, #1426)
  const hidden = useTabBarHidden();
  // the rail scrolls when the window is short: the edge with more past it fades (DS §5.3 п.7 «видно, что листается», the rule of Б1; #3578)
  const scrollRef = useRef<ScrollViewInstance>(null);
  const fade = useScrollFade(scrollRef, c.page);
  if (!wide || hidden || !isAppPath(path)) return null;
  const open = device === "desktop" && menu.sideOpen;
  const me = db.members.find((m) => m.id === db.me);
  const who = mode === "cloud" ? (companyName ?? "") : t(roleLabelKey(role, me));
  const go = (id: SectionId) => jumpToSection(sectionHref(id, role));
  const mods = moduleTabs(db.company, role);
  const modNow = mods.find((m) => path === m.href || path.startsWith(`${m.href}/`));
  const toggle = device === "desktop" ? menu.toggleSide : menu.open;
  return (
    <View
      testID="side-nav"
      role="navigation"
      aria-label={t("nav.menu")}
      // the notch in landscape (docs/specs/32): the menu runs to the edge, its places keep clear of it
      style={{ width: sideNavWidth(device, menu.sideOpen, insets.left), borderRightWidth: component.hairline, borderRightColor: c.bd, backgroundColor: c.page, paddingTop: insets.top + space[3], paddingBottom: insets.bottom + space[3], paddingLeft: insets.left }}
    >
      <View style={{ flex: 1, position: "relative" }}>
      <ScrollView
        ref={scrollRef}
        testID="side-scroll"
        onLayout={fade.onLayout}
        onContentSizeChange={fade.onContentSizeChange}
        onScroll={fade.onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingHorizontal: space[2], gap: space[1], alignItems: open ? "stretch" : "center" }}>
        {/* GoRix on top (DS §18.2): the mark, no word; it opens «О приложении». The menu's «＋» is yellow — the dot is ink */}
        <Press onPress={() => router.push("/settings/profile")} visibleHeight={size.iconLg} accessibilityRole="button" accessibilityLabel={t("brand.side.about")} testID="side-brand">
          <View style={{ minHeight: size.hitMin, justifyContent: "center", paddingHorizontal: space[2] }}>
            <BrandMark size={size.iconLg} screenHasPrimary />
          </View>
        </Press>
        <Item
          icon="menu"
          label={t(open ? "nav.collapse" : "nav.expand")}
          open={open}
          onPress={toggle}
          hideLabel
          testID="side-toggle"
          expanded={device === "desktop" ? open : undefined}
        />
        <Item icon="plus" label={t("nav.create")} open={open} onPress={menu.create} accent />
        {menuGroups(role, true, meIsSub(db)).map((g) => (
          <View key={g.group} style={{ gap: space[1], alignItems: open ? "stretch" : "center", alignSelf: "stretch" }}>
            {g.group !== "top" ? <View style={{ height: component.hairline, backgroundColor: c.bd, marginVertical: space[1], marginHorizontal: space[1] }} /> : null}
            {open && GROUP_TITLE[g.group] ? (
              <T v="caption" w="semibold" tone="mut" style={{ paddingHorizontal: space[2] }}>
                {t(GROUP_TITLE[g.group]!)}
              </T>
            ) : null}
            {g.items.map((s) => (
              <Item key={s.id} icon={s.icon} label={t(s.label)} open={open} selected={!modNow && s.id === current} onPress={() => go(s.id)} testID={`side-${s.id}`} />
            ))}
            {/* the usable modules' sections (place «tab», founder 09.11 «Замеры»): with the work */}
            {g.group === "work"
              ? mods.map((m) => (
                  <Item key={m.tabId} icon={m.icon} label={t(m.labelKey)} open={open} selected={modNow?.tabId === m.tabId} onPress={() => jumpToSection(m.href)} testID={`side-${m.tabId}`} />
                ))
              : null}
          </View>
        ))}
      </ScrollView>
      {fade.overlay}
      </View>
      {/* spec 42 S34: two or more companies — «Компании» over the profile */}
      {canSwitch ? (
        <View style={{ paddingHorizontal: space[2], alignItems: open ? "stretch" : "center" }}>
          <Item icon="home2" label={companyName ?? t("people.switch.title")} open={open} onPress={openCompanies} hideLabel={!open} testID="side-company-switch" />
        </View>
      ) : null}
      {/* #5362: what has not reached the server — the sync line of 820/1280 */}
      <View style={{ paddingHorizontal: open ? space[2] : 0 }}>
        <QueueLine place={open ? "row" : "rail"} />
      </View>
      {/* profile → «Профиль и настройки» (spec 87) */}
      <Press
        testID="side-profile"
        onPress={() => jumpToSection("/settings/profile")}
        visibleHeight={size.hitMin}
        accessibilityRole="button"
        accessibilityLabel={`${me?.name ?? auth.email ?? ""} · ${who}`}
        style={{ flexDirection: "row", alignItems: "center", justifyContent: open ? "flex-start" : "center", gap: space[2], minHeight: size.hitMin, marginHorizontal: space[2], paddingHorizontal: open ? space[2] : 0, borderRadius: radius.pill }}
      >
        <Avatar initials={me?.initials ?? "··"} s={component.avatar.sm} />
        {open ? (
          <View style={{ flex: 1 }}>
            <T v="caption" w="semibold" numberOfLines={1}>
              {me?.name ?? auth.email ?? ""}
            </T>
            <T v="micro" tone="mut" numberOfLines={1}>
              {who}
            </T>
          </View>
        ) : null}
      </Press>
    </View>
  );
}

/** One place: icon over a short label (rail) or icon + label in a row (open menu). 44 tall, the same frame as a tab. */
function Item({
  icon,
  label,
  open,
  onPress,
  selected,
  accent,
  hideLabel,
  testID,
  expanded,
}: {
  icon: IconKey;
  label: string;
  open: boolean;
  onPress: () => void;
  selected?: boolean;
  accent?: boolean;
  hideLabel?: boolean;
  testID?: string;
  expanded?: boolean;
}) {
  const { c } = useTheme();
  const showLabel = open || !hideLabel;
  return (
    <Press
      testID={testID}
      onPress={onPress}
      visibleHeight={size.hitMin}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!selected, ...(expanded !== undefined ? { expanded } : {}) }}
      aria-current={selected ? "page" : undefined}
      aria-expanded={expanded}
      containerStyle={{ alignSelf: "stretch" }}
      style={{
        flexDirection: open ? "row" : "column",
        alignItems: "center",
        gap: open ? space[3] : 2,
        minHeight: size.hitMin,
        paddingVertical: open ? 0 : space[1],
        paddingHorizontal: open ? space[2] : 0,
        borderRadius: open ? radius.pill : radius.inner,
        ...(selected ? selectedFrame(c) : { borderWidth: component.hairline, borderColor: c.page }),
      }}
    >
      <View
        style={{
          width: component.button.md,
          height: component.button.md,
          borderRadius: radius.pill,
          alignItems: "center",
          justifyContent: "center",
          // «＋ Создать» stands out by its round plate, not by yellow: it is on every screen, the yellow is only the main action and
          // «Главная»'s «＋» (DS §3.1 п.3, §5.3, #1395)
          backgroundColor: accent ? c.surf2 : undefined,
          borderWidth: accent ? component.hairline : 0,
          borderColor: c.bd,
        }}
      >
        <Icon name={icon} s={size.iconMd} color={c.ink} />
      </View>
      {showLabel ? (
        open ? (
          <T v="body" w={selected || accent ? "semibold" : "medium"} numberOfLines={1} style={{ flex: 1 }}>
            {label}
          </T>
        ) : (
          <RailLabel label={label} w={selected || accent ? "semibold" : "medium"} />
        )
      ) : null}
    </Press>
  );
}

/** the web: an unseen copy stays out of the page's text (innerText, copy-paste) — `visibility: hidden` keeps its size */
const HIDDEN_COPY = (Platform.OS === "web" ? { visibility: "hidden" } : null) as ViewStyle | null;

/**
 * The rail's caption (#3011): two lines between words, centred; the longest word measured once, and when it is wider than the cell the
 * caption is drawn smaller from its top centre (`railLabelScale`, down to `font.fitMinScale`) — a word is never broken, never «…»
 */
function RailLabel({ label, w }: { label: string; w: "semibold" | "medium" }) {
  const [word, setWord] = useState(0);
  const [h, setH] = useState(0);
  const fontScale = useFontScale();
  const longest = longestWord(label);
  useEffect(() => setWord(0), [longest, fontScale]);
  const s = railLabelScale(word);
  return (
    <View style={{ width: railLabelRoom, height: h ? h * s : undefined, overflow: "hidden", alignItems: "center" }}>
      {/* the longest word in one line, unseen: its width decides the scale */}
      <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={[{ position: "absolute", top: 0, left: 0, width: railLabelRoom * 20, opacity: 0, alignItems: "flex-start" }, HIDDEN_COPY]}>
        <View onLayout={(e) => setWord(Math.ceil(e.nativeEvent.layout.width) + 1)}>
          <T v="micro" w={w} numberOfLines={1}>
            {longest}
          </T>
        </View>
      </View>
      <View onLayout={(e) => setH(e.nativeEvent.layout.height)} style={{ width: railLabelRoom / s, transform: [{ scale: s }], transformOrigin: "top center" }}>
        <T v="micro" w={w} numberOfLines={RAIL_LABEL_LINES} center>
          {label}
        </T>
      </View>
    </View>
  );
}
