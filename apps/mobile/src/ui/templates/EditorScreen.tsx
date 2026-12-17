/**
 * Шаблон «Редактор» (BUILD-PLAN §1 поток Г, DS §12.3): Новый клиент, Смета, Выезд-форма.
 * Guarantees: «‹ назад» at the top left — with unsaved changes (`dirty`) it asks «Выйти без сохранения?» first (rule 5);
 * so does every other «back» (the iOS swipe, the Android system «Назад», the browser's back — #2853, ./leaveGuard.ts);
 * «⋯» the last on the right; the fields (`children`: FieldGroup / FieldRow) in the form column; ONE main step — `save` is a single
 * slot, pinned at the bottom (MainStep "bar", DS §8.9, #3348: the hint over the button, the button 44 across the bar); where the screen
 * has no pinned bar (820/1280) the same bar stands after the fields. `save` has no `disabled`: the main button of a form is always
 * active (DS §11 п.3) — a press with a missing required field is the form's `useRequiredForm().submit`.
 * `preview` — the showcase frame instead of the Screen.
 */
import { useMemo, useState, type ReactNode } from "react";
import { ColumnGapCtx, EDITOR_COLUMN_GAP } from "../inBlock";
import { View } from "react-native";
import { useIsFocused, usePreventRemove } from "expo-router";
import { useI18n } from "@/i18n";
import { MainStep, type MainStepTotal } from "../mainStep";
import { Screen, useFooterShown } from "../surfaces";
import { ConfirmSheet, MoreButton, TemplateFrame } from "./parts";
import { guardOn, leaveNow, stepLeaves } from "./leaveGuard";
import { SECOND_KEY, moreItems, templateLayout } from "./templateRules";
import type { MainAction, MoreAction } from "./types";

export interface EditorScreenProps {
  title: string;
  /** the state line under the title in the header's one row («Черновик · сохранено 8:19»; «Демо» joins it as a word) */
  state?: string;
  /** THE main step: «Сохранить», «Отправить» */
  save: Omit<MainAction, "disabled">;
  second?: MainAction;
  total?: MainStepTotal;
  /** what stands after the fields: totals of an estimate, a note */
  summary?: ReactNode;
  children: ReactNode;
  more?: MoreAction;
  onMore?: (key: string) => void;
  /** unsaved changes: «назад» asks first */
  dirty: boolean;
  back: () => void;
  /** a finger starts to scroll the page (passed to Screen: an open row of the estimate folds and keeps what is typed, DS §8.3) */
  onScrollBegin?: () => void;
  preview?: boolean;
  testID: string;
}

export function EditorScreen(p: EditorScreenProps) {
  const { t } = useI18n();
  const bar = useFooterShown();
  const noBar = p.preview ? false : !bar;
  const [leave, setLeave] = useState(false);
  // #2853: a «back» that is not the header's (a swipe, the system or browser back) is held while there are edits — the same question;
  // `held` goes on with it after «Выйти»
  const [held, setHeld] = useState<(() => void) | null>(null);
  const focused = useIsFocused();
  const lift = usePreventRemove(guardOn(p.dirty, focused, !!p.preview), ({ repeat }) => {
    setHeld(() => repeat);
    setLeave(true);
  });
  // a ready main step (a save) leaves the screen itself: the guard steps aside for it
  const save: MainAction = { ...p.save, onPress: () => {
    if (stepLeaves(p.save)) lift();
    p.save.onPress();
  } };
  const layout = templateLayout("editor", { back: true, more: !!p.more?.length, main: p.save, second: p.second, total: p.total, summary: !!p.summary, noBar });
  const items = useMemo(() => moreItems(p.more, p.second, p.total, false, p.save.reason), [p.more, p.second, p.total, p.save.reason]);
  const onMore = (k: string) => (k === SECOND_KEY ? p.second?.onPress() : p.onMore?.(k));
  const secondShown = layout.bottom.includes("second") || layout.body.includes("second");
  const step = <MainStep placement="bar" main={save} second={secondShown ? p.second : null} total={p.total} />;
  const back = () => (p.dirty ? setLeave(true) : p.back());
  const right = items.length ? <MoreButton items={items} onMore={onMore} testID={`${p.testID}-more`} /> : null;
  const body = (
    // #4358: the column tells a form block its gap — the block stands rhythm.blockGap under what is above it (DS §11 п.17)
    <ColumnGapCtx.Provider value={EDITOR_COLUMN_GAP}>
    <View style={{ gap: EDITOR_COLUMN_GAP }}>
      {p.children}
      {p.summary}
      {layout.body.includes("main") ? step : null}
    </View>
    </ColumnGapCtx.Provider>
  );
  const ask = leave ? { title: t("tpl.leaveTitle"), text: t("tpl.leaveText"), yes: t("tpl.leave"), onYes: () => leaveNow(held, lift, p.back) } : null;
  return (
    <>
      {p.preview ? (
        <TemplateFrame testID={p.testID} kind="editor" title={p.title} state={p.state} back={back} right={right} bottom={layout.bottom.includes("main") ? step : null}>
          {body}
        </TemplateFrame>
      ) : (
        <Screen testID={p.testID} title={p.title} head={{ kind: "editor", state: p.state }} back={back} right={right} onScrollBegin={p.onScrollBegin} form footer={layout.bottom.includes("main") ? step : undefined}>
          {body}
        </Screen>
      )}
      <ConfirmSheet
        ask={ask}
        onClose={() => {
          setLeave(false);
          setHeld(null);
        }}
      />
    </>
  );
}
