import { View } from "react-native";
import { space } from "@octo/design-tokens";
import type { GuardedUndo } from "@/data/undo";
import { useI18n } from "@/i18n";
import { actionGroups, actionPress, actionSubtitle } from "./actionListRule";
import { ChoiceGroup } from "./choiceList";
import { ChoiceRow } from "./choiceRow";
import { choiceHints, choiceLeadSlot } from "./choiceRowRule";
import { useSheetClose, useToast } from "./overlays";
import type { IconKey } from "./primitives";

export interface ActionItem {
  key: string;
  title: string;
  subtitle?: string;
  icon?: IconKey;
  avatar?: string;
  /** the current value `mut` before «›» («Кто · Sarah Mitchell ›») */
  value?: string;
  /** opens the next step: «›», no toast. A page of the same sheet — the sheet stays */
  next?: boolean;
  /** with `next`: the step is a separate screen (the signature, the canvas) — the sheet closes first, then the screen opens (Б1) */
  screen?: boolean;
  /** red, last, its own group; what happens next — by DS Б3а (a toast «Вернуть» or a sheet with the reason) */
  danger?: boolean;
  /** the risk in words for the screen reader («Смета уйдёт в отказ, ссылка клиента перестанет работать»); default — «Опасное действие» */
  risk?: string;
  /** the group (default 0); groups stand in the order of their first row */
  group?: number;
  /** pale: the reason shows as the subtitle up front, and the press says it again («Нужна сеть», «Только директор») */
  dim?: string;
  /** the toast after an action done at once («Смета отмечена отправленной»); with the undo the action returns — «Вернуть» 5 s */
  done?: string;
  onPress: () => GuardedUndo | void;
}

/**
 * `ActionList` — DO something now (DS §9в, §10 Б1 «Шторка действий»; #3388, #3402, founder «да» 02.12.2026 — #3429): icon + word
 * (+ subtitle) in group cards. A press of an action done at once runs it, closes the sheet and shows the toast «<done> · Вернуть» 5 s
 * (rule 5) — no «›», no check. Only a row that opens the next step (`next`: a page of the sheet or a separate screen) has «›».
 * Dangerous actions — the last group of their own, red word with its icon. A pale row (`dim`) shows its reason and says it.
 * The list is a `group` with its label (the screen reader names it); «›» and danger rows carry a hint. The rules — `actionListRule.ts`.
 */
export function ActionList({ label, items, testID }: { label: string; items: ActionItem[]; testID?: string }) {
  const { t } = useI18n();
  const close = useSheetClose();
  const toast = useToast();
  const groups = actionGroups(items);
  const slot = choiceLeadSlot(items.map((i) => (i.avatar ? { avatar: i.avatar } : i.icon ? { icon: i.icon } : undefined)));
  const press = (it: ActionItem) => {
    const plan = actionPress(it);
    if (!plan.run) {
      if (plan.why) toast.show(plan.why, undefined, { tone: "bad" });
      return;
    }
    const undo = it.onPress();
    if (plan.close) close?.();
    if (plan.toast && it.done) toast.show(it.done, undo || undefined);
  };
  const hintOf = (it: ActionItem) =>
    choiceHints({ kind: "action", next: it.next, screen: it.screen, danger: it.danger })
      .map((h) => (h === "next" ? t("ui.choice.hintNext") : h === "screen" ? t("ui.choice.hintScreen") : (it.risk ?? t("ui.choice.hintDanger"))))
      .join(". ") || undefined;
  return (
    <View testID={testID} {...({ role: "group" } as object)} accessibilityLabel={label} style={{ gap: space[4] }}>
      {groups.map((g, gi) => (
        <ChoiceGroup key={gi} leadSlot={slot} testID={testID ? `${testID}-group-${gi}` : undefined}>
          {g.map((it) => (
            <ChoiceRow
              key={it.key}
              kind="action"
              testID={testID ? `${testID}-${it.key}` : undefined}
              title={it.title}
              subtitle={actionSubtitle(it)}
              lead={it.avatar ? { avatar: it.avatar } : it.icon ? { icon: it.icon } : undefined}
              leadSlot={slot}
              value={it.value}
              next={it.next}
              danger={it.danger}
              dim={!!it.dim}
              hint={hintOf(it)}
              onPress={() => press(it)}
            />
          ))}
        </ChoiceGroup>
      ))}
    </View>
  );
}
