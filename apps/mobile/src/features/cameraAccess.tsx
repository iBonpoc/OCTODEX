import { useMemo, useSyncExternalStore } from "react";
import { Linking, Platform, View } from "react-native";
import { motion, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { menuPick } from "@/ui/menuPick";
import { ButtonPair } from "@/ui/pairs";
import { Sheet } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { SheetFooter } from "@/ui/sheetFooter";

/**
 * #4186 (DS А12 «Разрешения», З26): no access to the camera — one sheet for the whole app, «Нужен доступ к камере» (one sentence)
 * + «Открыть настройки» + «Выбрать из фото»; never the library silently. `askCameraAccess()` opens it and tells what was chosen:
 * «library» — choose from the photos; null — closed or gone to the settings (the photo is taken again after).
 * The host stands once at the root (as `CompanySheetHost`).
 */
export type CameraAccessAnswer = "library" | null;

let open = false;
let pending: ((a: CameraAccessAnswer) => void) | null = null;
const listeners = new Set<() => void>();
const setOpen = (v: boolean) => {
  open = v;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

export function askCameraAccess(): Promise<CameraAccessAnswer> {
  pending?.(null);
  return new Promise((resolve) => {
    pending = resolve;
    setOpen(true);
  });
}

function answer(a: CameraAccessAnswer) {
  const p = pending;
  pending = null;
  setOpen(false);
  p?.(a);
}

export function CameraAccessHost() {
  const { t } = useI18n();
  const visible = useSyncExternalStore(subscribe, () => open, () => false);
  // #5473: the gallery opens only once this sheet's Modal is gone (iOS)
  const picker = useMemo(
    () =>
      menuPick<"library">({
        close: () => setOpen(false),
        select: answer,
        waitsForDismiss: Platform.OS === "ios",
        nextFrame: (f) => requestAnimationFrame(f),
        later: (f, ms) => {
          const id = setTimeout(f, ms);
          return () => clearTimeout(id);
        },
        waitMs: motion.durSlow + motion.durFast,
      }),
    [],
  );
  return (
    <Sheet visible={visible} onClose={() => answer(null)} onDismiss={picker.dismissed} title={t("cam4186.title")}>
      <View testID="camera-access" style={{ gap: space[4] }}>
        <T v="body" tone="mut">
          {t("cam4186.text")}
        </T>
        <SheetFooter>
          <ButtonPair
            main={{ label: t("cam4186.settings"), icon: "settings", onPress: () => (answer(null), void Linking.openSettings().catch(() => undefined)) }}
            second={{ label: t("cam4186.library"), icon: "image", variant: "secondary", onPress: () => picker.pick("library") }}
            ids={{ main: "camera-access-settings", second: "camera-access-library" }}
          />
        </SheetFooter>
      </View>
    </Sheet>
  );
}
