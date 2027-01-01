/** C5: what holds a send, a signature or the PDF of an estimate — by kind, with the ways out. Moved out of features/EstimateCard.tsx as it was (#5571, spec 93 §3). */
import { View } from "react-native";
import { router } from "expo-router";
import { useEstimateGo } from "@/features/estimate/here";
import { space } from "@octo/design-tokens";
import type { Estimate } from "@/data/types";
import { useI18n, type DictKey } from "@/i18n";
import { issueCount, SEND_ISSUE_KINDS, type SendIssues } from "@/features/estimateDoc";
import { beforeSend } from "@/features/sendEstimate";
import { type ModuleNote } from "@/modules/registry";
import { Button, StatusChip } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { ButtonPair } from "@/ui/pairs";
import { Divider } from "@/ui/surfaces";

const NO_ISSUES: SendIssues = { open: [], noPrice: [], testPrice: [], gone: [] };
/** what the check shows: the lines' issues (C5), else the modules' words until «Всё равно» (C5b, spec 33 П23.11) */
export function linesOrNotes(check: ReturnType<typeof beforeSend>, notes: readonly ModuleNote[], force: boolean): { issues: SendIssues; canForce: boolean } | null {
  if (!check.ok) return check.reason === "lines" ? check : null;
  return notes.length && !force ? { issues: NO_ISSUES, canForce: true } : null;
}

const CHECK_WORD = { open: "est.open.line", noPrice: "ue.src.noPrice", testPrice: "ue.check.samplePrices", gone: "ue.src.gone" } as const;

/** C5: what stops a send — by kind, icon + word + count and the lines' names (rule 2); a way out in one tap. */
/** the option a line is in, when there is more than one (a blank name → its number) */
export const optionNameOf = (doc: Estimate["doc"]) => (id: string) => {
  const opts = doc?.options ?? [];
  if (opts.length < 2) return "";
  const i = opts.findIndex((o) => o.id === id);
  return opts[i]?.name.trim() || `#${i + 1}`;
};

/** #5314: the way to what is not chosen, straight from the check: the module's own window */
export const chooseOf = (notes: readonly ModuleNote[], close?: () => void) => {
  const h = notes.find((n) => n.hold)?.hold;
  return h ? () => { close?.(); router.push(h.href as never); } : undefined;
};
export function SendCheck({ id, issues, canForce, onChoose, optionName, onEdit, onLeave, onForce, notes = [], forceLabel = "ue.check.force", titles = ["ue.check.review", "ue.check.blocked"] }: { id: "send-check" | "sign-check" | "pdf-check"; issues: SendIssues; canForce: boolean; /** #5314: «Выбрать материалы» */ onChoose?: () => void; optionName: (id: string) => string; onEdit?: () => void; /** #5555: a note's own way out is another screen: the sheet the check is in closes first */ onLeave?: () => void; onForce: () => void; notes?: readonly ModuleNote[]; forceLabel?: DictKey; titles?: [DictKey, DictKey] }) {
  const { t } = useI18n();
  const go = useEstimateGo();
  // #5314: only a choice is missing — the choice is the way out, not a price typed into the estimate
  const pick = issues.open.length > 0 && onChoose;
  const onlyOpen = !!pick && issueCount(issues) === issues.open.length;
  return (
    <View testID={id} style={{ gap: space[2] }}>
      <View testID={`${id}-${canForce ? "review" : "blocked"}`}>
        <T v="heading">{t(canForce ? titles[0] : titles[1])}</T>
      </View>
      {SEND_ISSUE_KINDS.filter((k) => issues[k].length).map((k) => (
        <View key={k} testID={`${id}-${k}`} style={{ gap: space[1] }}>
          <View style={{ flexDirection: "row" }}>
            <StatusChip status={k === "noPrice" || k === "open" ? "bad" : "warn"} label={`${t(CHECK_WORD[k])} · ${issues[k].length}`} />
          </View>
          <T v="caption" tone="mut">
            {issues[k].map((l) => (optionName(l.optionId) ? `${l.name} (${optionName(l.optionId)})` : l.name)).join(", ")}
          </T>
        </View>
      ))}
      {notes.map((n) => (
        <View key={`${"module" in n ? String(n.module) : ""}-${n.id}`} testID={`${id}-module`} style={{ gap: space[1] }}>
          <View style={{ flexDirection: "row" }}>
            <StatusChip status="warn" label={t(n.labelKey, n.params)} />
          </View>
          <T v="caption" tone="mut">
            {t(n.hintKey, n.params)}
          </T>
          {n.inCheck && n.action && onEdit ? (
            <View testID={`${id}-${n.action.id}`} style={{ flexDirection: "row" }}>
              <Button label={t(n.action.labelKey)} icon={n.action.icon} variant="secondary" size="sm" onPress={() => { onLeave?.(); go(n.action!.href); }} />
            </View>
          ) : null}
        </View>
      ))}
      <T v="caption" tone="mut">
        {t(onlyOpen ? "est.open.send" : !canForce ? "ue.check.noPriceHint" : issueCount(issues) > 0 ? "ue.check.forceHint" : "ue.check.moduleHint")}
      </T>
      {/* two ways on from the check — in one row, never one under another (the founder; DS §7.3 `ButtonPair keepRow`: long words wrap inside) */}
      {(() => {
        const edit = pick || onEdit ? { label: t(pick ? "est.open.chooseAll" : "ue.check.edit"), icon: pick ? undefined : ("pencil" as const), variant: "secondary" as const, onPress: pick || onEdit! } : null;
        const force = canForce ? { label: t(forceLabel), icon: forceLabel === "ue.check.force" ? ("send" as const) : ("invoice" as const), variant: "secondary" as const, onPress: onForce! } : null;
        const main = edit ?? force;
        return main ? <ButtonPair main={main} second={edit ? force : null} equal keepRow ids={{ main: `${id}-${edit ? (pick ? "choose" : "edit") : "force"}`, second: `${id}-force` }} /> : null;
      })()}
      <Divider />
    </View>
  );
}
