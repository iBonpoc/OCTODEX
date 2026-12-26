import { useRef, useState, type ReactNode } from "react";
import { View } from "react-native";
import { component, space, type StatusName } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { ActionList, type ActionItem } from "./actionList";
import { actionPress } from "./actionListRule";
import { useFontScale } from "./fontScale";
import { Menu, Sheet, useToast, type MenuItem } from "./overlays";
import { T } from "./primitives";
import { StatusPill } from "./statusPill";
import { statusMenuRows, statusMenuWay } from "./statusMenuRule";

/** one transition of the status: a verb («Отметить: на связи», «Закрыть лид») — the `ActionList` item (DS §9в.3) */
export type StatusMenuItem = ActionItem & { icon: NonNullable<ActionItem["icon"]> };

/**
 * `StatusMenu` — the status «светится» (an icon and a word in the status tone, rule 2) and changes from a menu at its badge (DS §9
 * А10, Б0 row 9; #3441, #3388; founder «да» 02.12.2026 — #3429). The badge has «⌄» when there are transitions for this status and
 * role; without them it is the plain badge and does not press. The menu: on top the current status and since when; the items are
 * VERBS without checks; an item done at once changes the status, closes the menu and gives the toast «… · Вернуть» 5 s; an item
 * that opens the next step (a sheet with the reason, a date) has «›»; the dangerous ones last, red. More than 6 items or the big
 * system text — the same items in a sheet as `ActionList`. The main next step is never here — it is the `ActionBar` button.
 * The rules — `statusMenuRule.ts`.
 */
export function StatusMenu({
  status,
  label,
  draft,
  since,
  items,
  title,
  testID,
  trigger,
}: {
  status: StatusName;
  /** the status's word («Новый») */
  label: string;
  /** grey «draft» — the dashed ring (DS §3.3) */
  draft?: boolean;
  /** since when, quietly beside the status in the menu («с Nov 28») */
  since?: string;
  /** the transitions allowed for this status and role; none — the badge does not press */
  items: StatusMenuItem[];
  /** what the menu is («Статус лида») — the screen reader names the badge and the list with it */
  title: string;
  testID?: string;
  /** another look of the badge (the object's header: `HeadStatus` in the kind line). `open` — none without transitions; the trigger
   *  carries its own testID, the wrapper takes none */
  trigger?: (b: { open?: () => void; expanded: boolean; a11y: string }) => ReactNode;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const scale = useFontScale();
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [sheet, setSheet] = useState(false);
  const way = statusMenuWay({ items: items.length, fontScale: scale });
  const hintWords = (h: string, it: StatusMenuItem) => (h === "next" ? t("ui.choice.hintNext") : h === "screen" ? t("ui.choice.hintScreen") : (it.risk ?? t("ui.choice.hintDanger")));
  const rows = statusMenuRows(items);
  const menu: MenuItem<string>[] = rows.map((r) => {
    const it = items.find((x) => x.key === r.key)!;
    return {
      key: r.key,
      label: r.label,
      icon: it.icon,
      destructive: r.destructive, ownAsk: true, // the status menu runs its own way: «Вернуть» or the step's own sheet
      next: r.next,
      dim: r.dim,
      group: r.group,
      hint: r.hints.map((h) => hintWords(h, it)).join(". ") || undefined,
      testID: testID ? `${testID}-${r.key}` : undefined,
    };
  });
  // a press in the menu: the menu has closed by itself; the rest is the ActionList's way (a pale one says why; a step opens; an action runs + toast)
  const pick = (key: string) => {
    const it = items.find((x) => x.key === key);
    if (!it) return;
    const plan = actionPress(it);
    if (!plan.run) {
      if (plan.why) toast.show(plan.why, undefined, { tone: "bad" });
      return;
    }
    const undo = it.onPress();
    if (plan.toast && it.done) toast.show(it.done, undo || undefined);
  };
  const head = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space[2], flexWrap: "wrap" }} testID={testID ? `${testID}-head` : undefined}>
      {/* #5381: the pill's own padding is taken back — the current status starts where the items' words start */}
      <View style={{ marginLeft: -component.statusPill.padL }}>
        <StatusPill status={status} label={label} draft={draft} />
      </View>
      {since ? (
        <T v="caption" tone="mut">
          {since}
        </T>
      ) : null}
    </View>
  );
  const open = () =>
    way === "sheet" ? setSheet(true) : ref.current?.measureInWindow((x: number, y: number, w: number, h: number) => setAnchor({ x, y, w, h }));
  const expanded = !!anchor || sheet;
  const a11y = t("ui.status.change", { what: title, name: label });
  return (
    <View testID={trigger ? undefined : testID} style={{ alignSelf: "flex-start", maxWidth: "100%" }}>
      <View ref={ref} collapsable={false}>
        {trigger ? trigger({ open: way === "none" ? undefined : open, expanded, a11y }) : (
        <StatusPill
          testID={testID ? `${testID}-badge` : undefined}
          status={status}
          label={label}
          draft={draft}
          menu={way !== "none"}
          expanded={expanded}
          onPress={way === "none" ? undefined : open}
          a11y={a11y}
        />
        )}
      </View>
      {way === "menu" ? (
        <Menu visible={!!anchor} anchor={anchor} items={menu} onSelect={pick} onClose={() => setAnchor(null)} header={head} a11yLabel={title} />
      ) : way === "sheet" ? (
        <Sheet visible={sheet} onClose={() => setSheet(false)} title={title}>
          <View style={{ gap: space[3] }}>
            {head}
            <ActionList testID={testID ? `${testID}-sheet` : undefined} label={title} items={items} />
          </View>
        </Sheet>
      ) : null}
    </View>
  );
}
