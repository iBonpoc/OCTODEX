import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { canOpen } from "@/nav/roles";
import { resolveHelp, type HelpId, type ScreenHelp } from "./helpRegistry";

/** «?» экрана по id реестра (#890): текст на языке приложения (+ ссылка, если она есть в записи и роль может её открыть) — `<Screen help={useHelp("jobs")}>` */
export function useHelp(id: HelpId): ScreenHelp {
  const { t } = useI18n();
  const { role } = useStore();
  return resolveHelp(id, t, undefined, (href) => canOpen(role, href), role === "tech");
}
