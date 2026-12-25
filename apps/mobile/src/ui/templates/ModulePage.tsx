/**
 * Шаблон «Страница модуля» (#3247, founder 01.12: «заходишь в модули, там есть модуль… Ты в него заходишь, там настройки все,
 * включения»; spec 71 §4.4; DS GORIX-DS §12.3 «Страница модуля»). One page per add-on module: the head card (the module's own
 * mark, its name, one line of what it does, the status — icon + word), the one main step («Подключить» / «Возобновить» /
 * «Оплатить») or, switched on, the switch «Модуль включён»; a warn banner when the trial is over; the module's groups of rows «›»
 * (it gives them, the core knows no trade); «Отключить» — a red row of its own group at the bottom, asked in the middle (DS Б3,
 * rule 5). The template only lays out what it is given: no module, no store, no money here.
 */
import type { ComponentProps, ReactNode } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { StatusChip } from "../controls";
import { Banner } from "../banner";
import { GroupRow, ListGroup, type GroupRowProps } from "../groupedList";
import { ActionRow } from "../multiValueField";
import { Icon, T, type IconKey } from "../primitives";
import { Card, RowView, Screen } from "../surfaces";
import { ToggleRow } from "../toggleRow";
import { TemplateFrame } from "./parts";
import type { StatusName } from "@octo/design-tokens";

export interface ModulePageProps {
  /** the screen's title — the module's short name */
  title: string;
  back: () => void;
  /** «?» of the screen (DS Б7), as `Screen help` */
  help?: ComponentProps<typeof Screen>["help"];
  /** the line under the title: where the page belongs («Модули») */
  subtitle?: string;
  icon: IconKey;
  /** the head card: the module's full name and what it does */
  heading: string;
  hint: string;
  status: { status: StatusName; label: string };
  /** lines under the status (the price, «drafts open, nothing is saved») */
  notes?: string[];
  /** the trial is over: the warn banner over the card and its way out */
  banner?: { title: string; hint?: string; action?: { label: string; onPress: () => void } };
  /** the switch «Модуль включён» of a module that is on (the director's); off — no switch, the main step instead */
  toggle?: { label: string; caption?: string; value: boolean; onChange: (v: boolean) => void };
  /** the one main step of a module that is off or over («Подключить», «Оплатить»), drawn in the head card */
  main?: ReactNode;
  /** the module's groups (spec 71 §4.4: «Работа», «Настройки»): rows «›»; an empty group is not drawn (rule 12) */
  groups: { key: string; title?: string; rows: (GroupRowProps & { key: string })[] }[];
  /** «Отключить»: the red row of its own group at the bottom (the caller asks first — DS Б3) */
  disable?: { label: string; onPress: () => void };
  /** above the page: «Меняет директор», the read-only mark */
  top?: ReactNode;
  /** the showcase frame instead of the Screen */
  preview?: boolean;
  testID: string;
}

export function ModulePage(p: ModulePageProps) {
  const body = (
      <View testID={p.testID} style={{ gap: space[4] }}>
        {p.top}
        {p.banner ? <Banner tone="warn" testID={`${p.testID}-banner`} title={p.banner.title} hint={p.banner.hint} action={p.banner.action} /> : null}
        <Card>
          <RowView style={{ alignItems: "flex-start" }}>
            <Icon name={p.icon} />
            <View style={{ flex: 1, gap: space[1] }}>
              <T v="heading">{p.heading}</T>
              <T v="caption" tone="mut">{p.hint}</T>
            </View>
          </RowView>
          {/* DS Б9 «Место»: a card under the banner does not repeat its state as a chip (design-review #2166);
              a different state («Отключён» after the trial) keeps its chip */}
          {p.banner?.title === p.status.label ? null : (
            <View testID={`${p.testID}-status`}>
              <StatusChip status={p.status.status} label={p.status.label} />
            </View>
          )}
          {(p.notes ?? []).map((n) => (
            <T key={n} v="caption" tone="mut">{n}</T>
          ))}
          {p.toggle ? (
            <ToggleRow variant="row" testID={`${p.testID}-toggle`} label={p.toggle.label} caption={p.toggle.caption} value={p.toggle.value} onChange={p.toggle.onChange} />
          ) : null}
          {p.main}
        </Card>
        {p.groups.filter((g) => g.rows.length > 0).map((g) => (
          <ListGroup key={g.key} title={g.title} testID={`${p.testID}-group-${g.key}`}>
            {g.rows.map(({ key, ...row }) => (
              <GroupRow key={key} {...row} />
            ))}
          </ListGroup>
        ))}
        {p.disable ? (
          <ListGroup>
            <View testID={`${p.testID}-disable`}>
              <ActionRow inGroup tone="bad" label={p.disable.label} onPress={p.disable.onPress} />
            </View>
          </ListGroup>
        ) : null}
      </View>
  );
  if (p.preview)
    return (
      <TemplateFrame kind="object" title={p.title} sub={p.subtitle ? { line1: p.subtitle } : undefined} back={p.back} testID={`${p.testID}-frame`}>
        {body}
      </TemplateFrame>
    );
  return (
    <Screen title={p.title} help={p.help} back={p.back} subtitle={p.subtitle} form>
      {body}
    </Screen>
  );
}
