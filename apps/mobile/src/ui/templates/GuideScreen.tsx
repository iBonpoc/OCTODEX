/**
 * Шаблон «Настройка по шагам» (DS §12.3, #5582): подключение к чужому сайту — «‹ назад», название и «?», одна колонка формы на
 * всех ширинах; одна главная кнопка закреплена внизу (ActionBar), над ней — строка о том, что сейчас происходит («Ждём
 * сигнал…», ссылка, когда копирование не вышло). Полей и «Сохранить» нет: уход ничего не теряет. `preview` — рамка витрины.
 */
import type { ComponentProps, ReactNode } from "react";
import { View } from "react-native";
import { layout } from "@octo/design-tokens";
import { ActionBar } from "../actionBar";
import { Button } from "../controls";
import { Screen } from "../surfaces";
import { TemplateFrame } from "./parts";

export interface GuideStepAction {
  label: string;
  onPress: () => void;
  testID: string;
  /** the step is a repeat («Скопировать и открыть ещё раз»): not the accent */
  secondary?: boolean;
  /** nothing to act on yet (the link is still being made) */
  disabled?: boolean;
  /** the line over the button */
  above?: ReactNode;
}

export interface GuideScreenProps {
  title: string;
  back: () => void;
  /** «?» of the screen (DS Б7), as `Screen help` */
  help?: ComponentProps<typeof Screen>["help"];
  /** none — nothing to do here now (the office, a connection that works) */
  action?: GuideStepAction | null;
  children: ReactNode;
  /** the showcase frame instead of the Screen */
  preview?: boolean;
  testID: string;
}

const column = { width: "100%", maxWidth: layout.formMax, alignSelf: "center" } as const;

export function GuideScreen(p: GuideScreenProps) {
  const a = p.action;
  const bar = a ? (
    <ActionBar
      testID={`${p.testID}-dock`}
      summary={a.above ? <View style={column}>{a.above}</View> : undefined}
      main={
        <View style={column}>
          <Button testID={a.testID} label={a.label} size="bar" full variant={a.secondary ? "secondary" : "primary"} disabled={a.disabled} onPress={a.onPress} />
        </View>
      }
    />
  ) : undefined;
  if (p.preview)
    return (
      <TemplateFrame kind="object" title={p.title} back={p.back} bottom={bar} testID={p.testID}>
        {p.children}
      </TemplateFrame>
    );
  return (
    <Screen title={p.title} help={p.help} back={p.back} form="center" footerWide footer={bar}>
      {p.children}
    </Screen>
  );
}
