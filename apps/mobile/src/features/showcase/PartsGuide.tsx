/** DS §8.14 «Шаг с картинкой» (#5582): the parts of a set-up on another site, as the Thumbtack screen uses them */
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { CHECK_MARKS, PICTURES } from "@/features/thumbtackPictures";
import { GuideNote, GuidePicture, GuideStep, LinkRow, strong, WaitNote } from "@/ui/guideStep";
import { useToast } from "@/ui/overlays";
import { T } from "@/ui/primitives";

/** an invented link: no real key ever stands in a sample */
const SAMPLE = "https://example.com/functions/v1/lead-intake/sample-link-not-a-key";

export function PartsGuide() {
  const { t } = useI18n();
  const toast = useToast();
  const p = PICTURES.checks;
  return (
    <View testID="showcase-guide" style={{ gap: space[3] }}>
      <GuideStep n={1} title={t("tt.s1")}>
        <LinkRow label={t("tt.yourLink")} value={SAMPLE} tail={9} copyLabel={t("tt.copy")} onCopy={() => toast.show(t("tt.copied"))} />
        <T>{strong(t("tt.paste"))}</T>
      </GuideStep>
      <GuideStep n={3} title={t("tt.s3")}>
        <GuidePicture source={p.source} ratio={p.ratio} rings={p.rings} marks={CHECK_MARKS.map((m) => ({ ...m, label: t(m.yes ? "tt.mark" : "tt.noMark") }))} alt={t("tt.alt.checks")} onPress={() => toast.show(t("tt.pictureOnly"))} />
      </GuideStep>
      <GuideStep skip title={t("tt.skip")}>
        <LinkRow label={t("tt.yourLink")} value={SAMPLE} tail={9} copyLabel={t("tt.copy")} copyText onCopy={() => toast.show(t("tt.copied"))} />
      </GuideStep>
      <WaitNote label={t("tt.waiting")} />
      <GuideNote tone="warn" title={t("tt.unreadableTitle")} text={t("tt.unreadable")} />
      <GuideNote bare center tone="warn" text={t("tt.late")} />
    </View>
  );
}
