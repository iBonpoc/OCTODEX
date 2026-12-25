/**
 * «Настройки Gutters → Смета и закупка» (#4463): «Закупка» — seamless from the coil, the waste on each gutter (#1355), the downspout's
 * piece, how the joints are fastened (#4334), the splash guard from the coil or bought (#4305); «В смете клиенту» — the joints'
 * fasteners (#4334), the wall's screws and anchors (#4335), the «Materials» list in the estimate and the invoice (#4338).
 */
import { HelpTitle } from "@/features/CompanyMarkupField";
import { T } from "@/ui/primitives";
import { SelectField } from "@/ui/selectField";
import { Card, SectionTitle } from "@/ui/surfaces";
import { RULE_NUMS, STICK_FT, USE_NUMS } from "../settings";
import { k, SettingsPage, Step, Switch, useGutterSettings, v2, Warned } from "./useGutterSettings";

export default function EstimateSettingsPage() {
  const s = useGutterSettings();
  const { t, rules, use, setRule, put, lastWaste } = s;
  return (
    <SettingsPage s={s} title={t(v2("row.estimate"))} part="estimate">
      <HelpTitle title={t(v2("grpBuy"))} help={t("mod.gutters.help.waste")} testID="gset-buy-help" />
      <Card>
        <Switch id="gset-rule-seamless" label={t(v2("seamless"))} value={rules.seamless} onChange={(v) => setRule("seamless", v)} />
        {/* waste (#1355, founder 14.11: «10 фит запас на каждый вид желоба; значение можно менять»): a switch («без запаса» = 0) and the feet under it while it is on */}
        <Switch id="gset-rule-wasteOn" label={t(k("r.wasteOn"))} value={rules.wasteFt > 0} onChange={(v) => setRule("wasteFt", v ? lastWaste.current : 0)}>
          <Step id="gset-rule-wasteFt" label={t(k("r.wasteFt"))} unit={t(k("ft"))} value={rules.wasteFt} range={{ min: 1, max: RULE_NUMS.wasteFt.max, step: RULE_NUMS.wasteFt.step }} onChange={(v) => setRule("wasteFt", v)} />
          <T v="caption" tone="mut">{t(k("r.wasteFtHint"))}</T>
        </Switch>
        {rules.wasteFt > 0 ? null : <T v="caption" tone="mut">{t(k("r.wasteOff"))}</T>}
        <Warned at="gset-rule-dsStickFt">
          <SelectField label={t(k("r.dsStickFt"))} testID="gset-rule-dsStickFt" items={STICK_FT.map((n) => ({ key: String(n), label: `${n} ${t(k("ft"))}` }))} value={String(rules.dsStickFt)} onChange={(v) => setRule("dsStickFt", Number(v))} />
        </Warned>
        <Warned at="gset-use-dsJoin">
          <SelectField label={t(k("u.dsJoin"))} testID="gset-use-dsJoin" items={(["rivet", "screw"] as const).map((x) => ({ key: x, label: t(k(`u.join.${x}`)) }))} value={use.dsJoin} onChange={(x) => put("gset-use-dsJoin", ["use", "dsJoin"], x)} />
        </Warned>
        {/* #4334 (the founder 13.12): on screws — how many a downspout takes */}
        {use.dsJoin === "screw" ? (
          <Step id="gset-use-dsScrewsPerDs" label={t(k("u.dsScrewsPerDs"))} value={use.dsScrewsPerDs} range={USE_NUMS.dsScrewsPerDs} onChange={(v) => put("gset-use-dsScrewsPerDs", ["use", "dsScrewsPerDs"], v)} />
        ) : null}
        {/* #4305 (founder 13.12: «splash guard делаем из катушки — 2,5 фута на штуку; кто-то покупает готовый»): only the supplier's order
            changes — the client's estimate has the splash guard as a piece with its price either way */}
        <Warned at="gset-rule-splashCoil">
          <SelectField label={t(k("splash"))} testID="gset-rule-splashCoil" items={[{ key: "1", label: t(k("splashCoil")) }, { key: "0", label: t(k("splashBought")) }]} value={rules.splashCoil ? "1" : "0"} onChange={(v) => setRule("splashCoil", v === "1")} />
        </Warned>
        {rules.splashCoil ? (
          <Step id="gset-rule-splashCoilIn" label={t(k("splashIn"))} unit={t(k("in"))} value={rules.splashCoilIn} range={RULE_NUMS.splashCoilIn} onChange={(v) => setRule("splashCoilIn", v)} />
        ) : null}
        <T v="caption" tone="mut">{t(k("splashHint"))}</T>
      </Card>

      <SectionTitle title={t(v2("grpClient"))} />
      <Card>
        <Switch id="gset-use-joinInEstimate" label={t(k("u.joinInEstimate"))} value={use.joinInEstimate} onChange={(v) => put("gset-use-joinInEstimate", ["use", "joinInEstimate"], v)} />
        {/* #4335 (the founder 13.12: «шурупы тоже в смету, клиент пусть видит») */}
        <Switch id="gset-use-wallInEstimate" label={t(k("u.wallInEstimate"))} value={use.wallInEstimate} onChange={(v) => put("gset-use-wallInEstimate", ["use", "wallInEstimate"], v)} />
        {/* #4338 (the founder 13.12): the «Materials» appendix, on by default */}
        <Switch id="gset-use-appendixEstimate" label={t("mod.gutters.docAppx.set.estimate")} value={use.appendixEstimate} onChange={(v) => put("gset-use-appendixEstimate", ["use", "appendixEstimate"], v)} />
        <Switch id="gset-use-appendixInvoice" label={t("mod.gutters.docAppx.set.invoice")} value={use.appendixInvoice} onChange={(v) => put("gset-use-appendixInvoice", ["use", "appendixInvoice"], v)} />
        <T v="caption" tone="mut">{t("mod.gutters.docAppx.set.hint")}</T>
      </Card>
    </SettingsPage>
  );
}
