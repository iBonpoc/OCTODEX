/**
 * Шаблон «Просмотр» (DS §12.3): полный экран только для чтения поверх того, откуда открыт, — «Как увидит клиент» (#5146).
 * Шапка — название, строка под ним и «×» справа (`SheetHead`), одна колонка формы; главного шага, «⋯», крошек и нижней панели нет.
 * «×», Esc и системное «Назад» закрывают; «Назад» браузера и свайп тоже закрывают только просмотр — экран под ним остаётся. Не `Screen`: тот живёт по адресу экрана под ним (крошки, «назад» по истории).
 */
import type { ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useIsFocused, usePreventRemove } from "expo-router";
import { layout, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { FullscreenOverlay } from "../overlays";
import { Background, Card } from "../surfaces";
import { sheetTakesBack } from "../sheetBackHold";
import { SheetHead } from "./screenHeader";

export function ViewScreen({ visible, title, sub, onClose, testID, preview, children }: { /** not said in the showcase frame */ visible?: boolean; title: string; sub?: string; onClose: () => void; testID: string; /** the showcase frame instead of the full screen */ preview?: boolean; children: ReactNode }) {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  // the screen under the window is not removed while it is open: that «back» closes the window (the same hold as a form's, ./useLeaveGuard)
  const focused = useIsFocused();
  usePreventRemove(!!visible && focused && !preview, ({ data }) => {
    if (!sheetTakesBack(data.action)) onClose(); // #5674: a sheet with typed input over the window asks first
  });
  const column = { width: "100%" as const, maxWidth: layout.formMax, alignSelf: "center" as const };
  const head = <SheetHead title={title} sub={sub} onClose={onClose} closeLabel={t("common.close")} />;
  if (preview)
    return (
      <View testID={testID}>
        <Card>
          {head}
          {children}
        </Card>
      </View>
    );
  return (
    <FullscreenOverlay visible={!!visible} onClose={onClose}>
      <Background />
      <View testID={testID} style={{ flex: 1, paddingTop: insets.top }}>
        {/* the side padding outside the column, as under the scroll: from 820 the header stands on the cards' edges */}
        <View style={{ paddingHorizontal: space[4], paddingVertical: space[2] }}>
          <View style={column}>
            {head}
          </View>
        </View>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: space[4], paddingTop: space[2], paddingBottom: insets.bottom + space[6] }}>
          <View style={[column, { gap: space[3] }]}>{children}</View>
        </ScrollView>
      </View>
    </FullscreenOverlay>
  );
}
