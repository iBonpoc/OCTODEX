import { View } from "react-native";
import { size } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { Icon } from "@/ui/primitives";
import { Divider, ListRow } from "@/ui/surfaces";
import { checkForUpdate, updatesSupported, useUpdateState } from "./appUpdate";
import { rowState, updateView } from "./updateRules";
import { useApplyUpdate } from "./useApplyUpdate";

/** Settings → «О приложении»: «Версия · Проверить обновление» (a phone build and the web, #3227); a press looks now, or applies a ready update */
export function UpdateRow() {
  const { t } = useI18n();
  const { c } = useTheme();
  const st = useUpdateState();
  if (!updatesSupported()) return null;
  const view = updateView({ supported: true, downloaded: st.downloaded, needsBuild: st.needsBuild });
  const apply = useApplyUpdate();
  const state = rowState({ checking: st.checking, view, checkedOnce: st.checkedOnce });
  const subtitle = { checking: t("upd.row.checking"), latest: t("upd.row.latest"), ready: t("upd.row.ready"), needsBuild: t("upd.needsBuild.title"), unknown: t("upd.row.unknown") }[state];
  return (
    <View testID="update-row">
      <Divider />
      <ListRow
        left={<Icon name="sync" s={size.iconMd} color={c.mut} />}
        chevron={false}
        title={t("upd.row.title")}
        subtitle={subtitle}
        onPress={() => (state === "ready" ? apply() : void checkForUpdate("manual"))}
      />
    </View>
  );
}
