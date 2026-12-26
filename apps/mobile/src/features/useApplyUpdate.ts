import { useI18n } from "@/i18n";
import { useToast } from "@/ui/overlays";
import { applyDownloadedUpdate } from "./appUpdate";

/** «Обновить» of the strip and of «О приложении»: without the network nothing reloads, and that is said (#5358) */
export function useApplyUpdate(): () => void {
  const { t } = useI18n();
  const toast = useToast();
  return () => void applyDownloadedUpdate().then((r) => r === "offline" && toast.show(t("upd.offline")));
}
