/**
 * «Настройки Gutters → Дополнительно» (#4463): the rare ones, usually never touched — corners, the expansion joint, the hanger at the
 * ends, the pipe's margin, the offcuts, touch-up paint, the use of rivets and sealant a joint (a sheet), sealant and solder, the fasteners.
 */
import { useState } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { ANCHORS, WOOD_SCREWS } from "@octo/estimating-engine";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { Stepper } from "@/ui/controls";
import { Sheet } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { SelectField } from "@/ui/selectField";
import { Card, SectionTitle } from "@/ui/surfaces";
import { CORNER_METHODS, JOINT_KINDS, RULE_NUMS, USE_NUMS } from "../settings";
import { a, ANCHOR_KEY, FieldWarn, k, SCREW_KEY, SettingsPage, Step, Switch, useGutterSettings, v2, Warned } from "./useGutterSettings";

export default function MoreSettingsPage() {
  const s = useGutterSettings();
  const { t, rules, use, setRule, put } = s;
  const [joints, setJoints] = useState(false);
  return (
    <SettingsPage s={s} title={t(v2("row.more"))} part="more">
      <SectionTitle title={t(v2("corners"))} />
      <Card>
        <Warned at="gset-rule-corner">
          <SelectField label={t(k("r.corner"))} testID="gset-rule-corner" items={CORNER_METHODS.map((m) => ({ key: m, label: t(a(`cm.${m}`)) }))} value={rules.corner} onChange={(m) => setRule("corner", m)} />
        </Warned>
        <Step id="gset-rule-cutCornerOutIn" label={t(k("r.cutCornerOutIn"))} unit={t(k("in"))} value={rules.cutCornerOutIn} range={RULE_NUMS.cutCornerOutIn} onChange={(v) => setRule("cutCornerOutIn", v)} />
        <Step id="gset-rule-cutCornerIn" label={t(k("r.cutCornerIn"))} unit={t(k("in"))} value={rules.cutCornerIn} range={RULE_NUMS.cutCornerIn} onChange={(v) => setRule("cutCornerIn", v)} />
      </Card>

      <SectionTitle title={t(v2("expansion"))} />
      <Card>
        <Step id="gset-rule-expansionFt" label={t(k("r.expansionFt"))} unit={t(k("ft"))} value={rules.expansionFt} range={RULE_NUMS.expansionFt} onChange={(v) => setRule("expansionFt", v)} />
        <Switch id="gset-rule-expansionPart" label={t(k("r.expansionPart"))} value={rules.expansionPart} onChange={(v) => setRule("expansionPart", v)} />
      </Card>

      <SectionTitle title={t(v2("parts"))} />
      <Card>
        <Switch id="gset-rule-hangerExtra" label={t(v2("hangerExtra"))} value={rules.hangerExtra} onChange={(v) => setRule("hangerExtra", v)} />
        <Step id="gset-rule-dsExtensionIn" label={t(v2("dsExtension"))} unit={t(k("in"))} value={rules.dsExtensionIn} range={RULE_NUMS.dsExtensionIn} onChange={(v) => setRule("dsExtensionIn", v)} />
        <Switch id="gset-rule-dsShareOffcuts" label={t(k("r.dsShareOffcuts"))} value={rules.dsShareOffcuts} onChange={(v) => setRule("dsShareOffcuts", v)} />
        <Switch id="gset-use-paint" label={t(k("u.paint"))} value={use.touchUpPaint} onChange={(v) => put("gset-use-paint", ["use", "touchUpPaint"], v)} />
      </Card>

      <ListGroup testID="gset-use">
        <GroupRow testID="gset-joints" title={t(v2("joints"))} subtitle={t(v2("jointsHint"))} subtitleLines={2} chevron onPress={() => setJoints(true)} />
      </ListGroup>

      <SectionTitle title={t(v2("sealant"))} />
      <Card>
        <Step id="gset-use-pointsPerTube" label={t(k("u.pointsPerTube"))} value={use.pointsPerTube} range={USE_NUMS.pointsPerTube} onChange={(v) => put("gset-use-pointsPerTube", ["use", "pointsPerTube"], v)} />
        <Step id="gset-use-solder" label={t(k("u.solder"))} value={use.solderPointsPerLb} range={USE_NUMS.solderPointsPerLb} onChange={(v) => put("gset-use-solder", ["use", "solderPointsPerLb"], v)} />
        <Switch id="gset-use-sealantColor" label={t(k("u.sealantColor"))} caption={use.sealantByColor ? t(k("u.rebindHint")) : undefined} value={use.sealantByColor} onChange={(v) => put("gset-use-sealantColor", ["use", "sealantByColor"], v)} />
      </Card>

      {/* spec П18.15: the supplier's fasteners — sizes only, never a brand; defaults «проверить» */}
      <SectionTitle title={t(v2("fasteners"))} />
      <Card>
        <Warned at="gset-use-woodScrew">
          <SelectField label={t(k("u.woodScrew"))} testID="gset-use-woodScrew" items={WOOD_SCREWS.map((x) => ({ key: x, label: t(k(`u.screw.${SCREW_KEY[x]}`)) }))} value={use.woodScrew} onChange={(x) => put("gset-use-woodScrew", ["use", "woodScrew"], x)} />
        </Warned>
        <Switch id="gset-use-washer" label={t(k("u.washer"))} value={use.washer} onChange={(v) => put("gset-use-washer", ["use", "washer"], v)} />
        <Warned at="gset-use-anchor">
          <SelectField label={t(k("u.anchor"))} testID="gset-use-anchor" items={ANCHORS.map((x) => ({ key: x, label: t(k(`u.anchor.${ANCHOR_KEY[x]}`)) }))} value={use.anchor} onChange={(x) => put("gset-use-anchor", ["use", "anchor"], x)} />
        </Warned>
        <T v="caption" tone="mut">{t(k("u.fastenersHint"))}</T>
      </Card>

      <Sheet visible={joints} onClose={() => setJoints(false)} title={t(v2("joints"))} height="large">
        <View style={{ gap: space[3] }} testID="gset-joints-sheet">
          <T v="caption" tone="mut">{t(k("useHint"))}</T>
          {JOINT_KINDS.map((j) => (
            <View key={j} style={{ gap: space[1] }} testID={`gset-joint-${j}`}>
              <T v="caption" tone="mut" w="semibold">{t(k(`j.${j}`))}</T>
              <Stepper label={t(k("u.rivets"))} value={use.joints[j].rivets} min={USE_NUMS.rivets.min} max={USE_NUMS.rivets.max} onChange={(v) => put(`gset-joint-${j}`, ["use", "joints", j, "rivets"], v)} />
              <Stepper label={t(k("u.sealant"))} value={use.joints[j].sealant} min={USE_NUMS.sealant.min} max={USE_NUMS.sealant.max} onChange={(v) => put(`gset-joint-${j}`, ["use", "joints", j, "sealant"], v)} />
              <FieldWarn at={`gset-joint-${j}`} />
            </View>
          ))}
        </View>
      </Sheet>
    </SettingsPage>
  );
}
