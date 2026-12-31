import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { ActionList } from "@/ui/actionList";
import { Button } from "@/ui/controls";
import { Sheet } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { SheetFooter } from "@/ui/sheetFooter";

export type PhotoSourceKind = "camera" | "library";

/** #5473 (DS А12): where the photo comes from, on the phone — «Снять фото» / «Выбрать из галереи». */
export function PhotoSourceSheet({ visible, onClose, onDismiss, onPick }: { visible: boolean; onClose: () => void; /** the sheet's Modal is gone (iOS) */ onDismiss?: () => void; onPick: (kind: PhotoSourceKind) => void }) {
  const { t } = useI18n();
  return (
    <Sheet visible={visible} onClose={onClose} onDismiss={onDismiss} title={t("visit.addPhoto")}>
      <ActionList
        label={t("visit.addPhoto")}
        testID="photo-source"
        items={[
          { key: "camera", title: t("c5473.camera"), icon: "camera", next: true, screen: true, onPress: () => onPick("camera") },
          { key: "library", title: t("c5473.library"), icon: "image", next: true, screen: true, onPress: () => onPick("library") },
        ]}
      />
    </Sheet>
  );
}

/** #5473: the gallery gave nothing for what was picked (one bad photo fails the whole pick) — said, with the way out: one by one. */
export function PhotoFailedSheet({ visible, onClose, onDismiss, onOne }: { visible: boolean; onClose: () => void; onDismiss?: () => void; onOne: () => void }) {
  const { t } = useI18n();
  return (
    <Sheet visible={visible} onClose={onClose} onDismiss={onDismiss} title={t("c5473.failTitle")}>
      <View testID="photo-failed" style={{ gap: space[4] }}>
        <T v="body" tone="mut">
          {t("c5473.failText")}
        </T>
        <SheetFooter>
          <Button label={t("c5473.one")} icon="image" full testID="photo-failed-one" onPress={onOne} />
        </SheetFooter>
      </View>
    </Sheet>
  );
}
