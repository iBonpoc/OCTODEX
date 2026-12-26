import type { JobProfit } from "@octo/estimating-engine";
import { useI18n } from "@/i18n";
import { StatusNote } from "@/ui/statusNote";
import { missingWords } from "./profitWords";

/** «Не знаем себестоимость: …» (#5475) under a job's profit; nothing when every cost is known. `info`, no button:
 *  a signed estimate is locked with its costs, there is no place to write one yet (an expense does not clear it). With that place (#5474,
 *  the next step) it becomes `warn` with the way there (rule 33). */
export function CostUnknownNote({ p, testID }: { p: JobProfit; testID: string }) {
  const { t } = useI18n();
  const words = missingWords(p, t);
  return words ? (
    <StatusNote tone="info" testID={testID}>
      {words}
    </StatusNote>
  ) : null;
}
