import { FieldsSection } from "@/features/showcase/Fields";
import { View } from "react-native";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { useI18n } from "@/i18n";
import { T } from "@/ui/primitives";
import { Screen, SectionTitle } from "@/ui/surfaces";
import { canSeeShowcase } from "@/features/showcase/access";
import { useDevMode } from "@/features/devMode";
import { PageNotFound } from "@/ui/emptyStates";
import { SCREENS } from "@/features/showcase/registry";
import { TokenSections } from "@/features/showcase/Tokens";
import { ShowcaseThemeButton } from "@/features/showcase/ThemeSwitch";
import { WindowsSection } from "@/features/showcase/Windows";
import { SelectorsSection } from "@/features/showcase/Selectors";
import { ArcPickerSection } from "@/features/showcase/ArcPicker";
import { ButtonsSection } from "@/features/showcase/Buttons";
import { NoticesSection } from "@/features/showcase/Notices";
import { HapticsSection } from "@/features/showcase/Haptics";
import { RowsSection } from "@/features/showcase/Rows";
import { BrandSection } from "@/features/showcase/Brand";
import { IconsSection } from "@/features/showcase/Icons";
import { ChoiceSection } from "@/features/showcase/Choice";
import { ChecklistSection } from "@/features/showcase/Checklist";
import { ChoiceListsSection } from "@/features/showcase/ChoiceLists";
import { PartsObject } from "@/features/showcase/PartsObject";
import { PartsLists } from "@/features/showcase/PartsLists";
import { PartsVisual } from "@/features/showcase/PartsVisual";
import { PartsGuide } from "@/features/showcase/PartsGuide";

/** One section of the showcase on its own screen (#1150). The id is the registry's `SCREENS[].id`. */
export default function DesignSystemSection() {
  const { t } = useI18n();
  const dev = useDevMode();
  const { section } = useLocalSearchParams<{ section: string }>();
  // only for developers (#3379): without the developer mode — «Страницы нет», as an unknown address
  if (!dev.ready) return null;
  if (!canSeeShowcase(dev.on))
    return (
      <Screen title={t("empty.page")}>
        <PageNotFound titled={false} />
      </Screen>
    );
  const s = SCREENS.find((x) => x.id === section);
  if (!s) return <Redirect href="/settings/design-system" />;
  const back = () => (router.canGoBack() ? router.back() : router.replace("/settings/design-system"));
  return (
    // #2745: the theme in the header — one tap at any place of the page; «‹» goes back to the same place of the list
    <Screen title={t(s.title)} back={back} right={<ShowcaseThemeButton />}>
      <View testID={`showcase-screen-${s.id}`} style={{ gap: 0 }}>
        <T v="caption" tone="mut">{`${t("ds.rule", { ds: s.ds })} · ${t(s.where)}`}</T>
      </View>
      {s.id === "base" ? <TokenSections screen="base" /> : null}
      {s.id === "spacing" ? <TokenSections screen="spacing" /> : null}
      {s.id === "motion" ? <TokenSections screen="motion" /> : null}
      {s.id === "buttons" ? <ButtonsSection /> : null}
      {s.id === "selectors" ? <SelectorsSection /> : null}
      {s.id === "selectors" ? <ArcPickerSection /> : null}
      {s.id === "windows" ? <WindowsSection /> : null}
      {s.id === "notices" ? <NoticesSection /> : null}
      {s.id === "haptics" ? <HapticsSection /> : null}
      {s.id === "rows" ? <RowsSection /> : null}
      {s.id === "fields" ? <FieldsSection /> : null}
      {s.id === "choice" ? <ChoiceSection /> : null}
      {s.id === "choice" ? <ChecklistSection /> : null}
      {s.id === "choice" ? <ChoiceListsSection /> : null}
      {s.id === "brand" ? <BrandSection /> : null}
      {s.id === "icons" ? <IconsSection /> : null}
      {s.id === "parts" ? (
        <View style={{ gap: 0 }}>
          <SectionTitle title={t("ds.sec.protoObject")} />
          <PartsObject />
          <SectionTitle title={t("ds.sec.protoLists")} />
          <PartsLists />
          <SectionTitle title={t("ds.sec.visual")} />
          <PartsVisual />
          <SectionTitle title={t("ds.sec.guide")} />
          <PartsGuide />
        </View>
      ) : null}
    </Screen>
  );
}
