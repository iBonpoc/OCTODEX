import { useI18n } from "@/i18n";
import { ActionList } from "@/ui/actionList";
import { Sheet } from "@/ui/overlays";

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
