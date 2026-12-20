import { useI18n } from "@/i18n";
import { resolveHelp, type HelpId, type ScreenHelp } from "./helpRegistry";

/** «?» экрана по id реестра (#890): текст на языке приложения (+ ссылка, если она есть в записи) — `<Screen help={useHelp("jobs")}>` */
export function useHelp(id: HelpId): ScreenHelp {
  const { t } = useI18n();
  return resolveHelp(id, t);
}
