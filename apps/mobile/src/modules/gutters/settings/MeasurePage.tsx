/**
 * «Настройки Gutters → Замер» (#4463): how the drawing helps — it puts the downspouts by itself (one per so many feet of gutter, so far
 * from the end), the storey's height, the question of a new drawing, and the one format of every length (#1092).
 */
import { View } from "react-native";
import { Card } from "@/ui/surfaces";
import { T } from "@/ui/primitives";
import { SelectField } from "@/ui/selectField";
import { fmtLen, LEN_FORMATS } from "../canvas/format";
import { RULE_NUMS } from "../settings";
import { k, SettingsPage, Step, Switch, useGutterSettings, v2, Warned } from "./useGutterSettings";

/** the sample under the choice: 73′ 2 1/2″ */
const LEN_SAMPLE_IN = 73 * 12 + 2.5;

export default function MeasureSettingsPage() {
  const s = useGutterSettings();
  const { t, ch, rules, setRule, put } = s;
  return (
    <SettingsPage s={s} title={t(v2("row.measure"))} part="measure">
      <Card>
        <Switch id="gset-rule-dsAuto" label={t(k("r.dsAuto"))} value={rules.dsAuto} onChange={(v) => setRule("dsAuto", v)} />
        <Step id="gset-rule-runPerDsFt" label={t(k("r.runPerDsFt"))} unit={t(k("ft"))} value={rules.runPerDsFt} range={RULE_NUMS.runPerDsFt} onChange={(v) => setRule("runPerDsFt", v)} />
        <Step id="gset-rule-dsEdgeIn" label={t(k("r.dsEdgeIn"))} unit={t(k("in"))} value={rules.dsEdgeIn} range={RULE_NUMS.dsEdgeIn} onChange={(v) => setRule("dsEdgeIn", v)} />
        <Step id="gset-rule-storyFt" label={t(k("r.storyFt"))} unit={t(k("ft"))} value={rules.storyFt} range={RULE_NUMS.storyFt} onChange={(v) => setRule("storyFt", v)} />
        <Switch id="gset-rule-askNew" label={t(k("r.askNew"))} value={rules.askNew} onChange={(v) => setRule("askNew", v)} />
      </Card>
      <Card>
        {/* #1092: one format for every length — the drawing, the review, the documents, the parts */}
        <Warned at="gset-len-format">
          <SelectField label={t(k("lenFormat"))} testID="gset-len-format" items={LEN_FORMATS.map((f) => ({ key: f, label: t(k(`lenf.${f}`)) }))} value={ch.lenFormat} onChange={(f) => put("gset-len-format", ["lenFormat"], f)} />
        </Warned>
        <View testID="gset-len-sample"><T v="caption" tone="mut">{t(k("lenSample"), { len: fmtLen(LEN_SAMPLE_IN, ch.lenFormat) })}</T></View>
      </Card>
    </SettingsPage>
  );
}
