/**
 * Шаблон «Просмотр» (DS §12.3): полный экран только для чтения поверх того, откуда открыт, — «Как увидит клиент» (#5146).
 * Шапка — название, строка под ним и «×» справа (`SheetHead`), одна колонка формы; главного шага, «⋯», крошек и нижней панели нет.
 * «×», Esc и системное «Назад» закрывают. Не `Screen`: тот живёт по адресу экрана под ним (крошки, «назад» по истории).
 */
import type { ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { layout, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { FullscreenOverlay } from "../overlays";
import { Background } from "../surfaces";
import { SheetHead } from "./screenHeader";

export function ViewScreen({ visible, title, sub, onClose, testID, children }: { visible: boolean; title: string; sub?: string; onClose: () => void; testID: string; children: ReactNode }) {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const column = { width: "100%" as const, maxWidth: layout.formMax, alignSelf: "center" as const };
  return (
    <FullscreenOverlay visible={visible} onClose={onClose}>
      <Background />
      <View testID={testID} style={{ flex: 1, paddingTop: insets.top }}>
        <View style={[column, { paddingHorizontal: space[4], paddingVertical: space[2] }]}>
          <SheetHead title={title} sub={sub} onClose={onClose} closeLabel={t("common.close")} />
        </View>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: space[4], paddingTop: space[2], paddingBottom: insets.bottom + space[6] }}>
          <View style={[column, { gap: space[3] }]}>{children}</View>
        </ScrollView>
      </View>
    </FullscreenOverlay>
  );
}
