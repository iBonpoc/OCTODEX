/**
 * Шаблон «Редактор» (BUILD-PLAN §1 поток Г, DS §12.3): Новый клиент, Смета, Выезд-форма.
 * Guarantees: «‹ назад» at the top left — with unsaved changes (`dirty`) it asks «Сохранить изменения?» first (rule 5, DS Б1);
 * so does every other «back» (the iOS swipe, the Android system «Назад», the browser's back — #2853, ./leaveGuard.ts);
 * «⋯» the last on the right; the fields (`children`: FieldGroup / FieldRow) in the form column; ONE main step — `save` is a single
 * slot, pinned at the bottom (MainStep "bar", DS §8.9, #3348: the hint over the button, the button 44 across the bar); where the screen
 * has no pinned bar (820/1280) the same bar stands after the fields. `save` has no `disabled`: the main button of a form is always
 * active (DS §11 п.3) — a press with a missing required field is the form's `useRequiredForm().submit`.
 * `preview` — the showcase frame instead of the Screen.
 */
import { space } from "@octo/design-tokens";
import { T } from "../primitives";
import { Button } from "../controls";
import { LOOK, FormBottom } from "../formLook";
import { useMemo, type ReactNode } from "react";
import { ColumnGapCtx, EDITOR_COLUMN_GAP } from "../inBlock";
import { View } from "react-native";
import { MainStep, type MainStepTotal } from "../mainStep";
import { Screen, useFooterShown } from "../surfaces";
import { MoreButton, TemplateFrame } from "./parts";
import { stepLeaves } from "./leaveGuard";
import { useLeaveGuard } from "./useLeaveGuard";
import { SECOND_KEY, moreItems, templateLayout } from "./templateRules";
import type { MainAction, MoreAction, TemplateHelp } from "./types";

export interface EditorScreenProps {
  /** прототип #5562: свой низ формы там, где кнопка стояла в теле */
  bottom?: import("react").ReactNode;
  title: string;
  /** the state line under the title in the header's one row («Черновик · сохранено 8:19»; «Демо» joins it as a word) */
  state?: string;
  /** #5318: the big head of an inner screen («‹», the large title, `state` as the line under it) — a list that is edited row by row
   *  («Материалы»), not a form that is closed */
  big?: boolean;
  /** THE main step: «Сохранить», «Отправить»; none — nothing is to be done now (#5318: «Материалы», all ordered) */
  save?: Omit<MainAction, "disabled">;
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
  /**
   * #5119: the save may ask something first and stay (a question over the form). Then the guard is not lifted by the press: the screen
   * calls `leave.current()` right before it goes. A form left without it still asks «Сохранить изменения?».
   */
  leave?: { current: (() => void) | null };
  /** a finger starts to scroll the page (passed to Screen: an open row of the estimate folds and keeps what is typed, DS §8.3) */
  onScrollBegin?: () => void;
  preview?: boolean;
  testID: string;
  /** the screen's «?» (DS Б7, #890): its entry of the help registry (features/help) */
  help?: TemplateHelp;
}

export function EditorScreen(p: EditorScreenProps) {
  const bar = useFooterShown();
  const noBar = p.preview ? false : !bar;
  // #2853: every «back» with edits asks first (./useLeaveGuard.tsx)
  // #4661 PR-3: the question's «Сохранить» is the screen's own main step — a missing field still shows why and the screen stays
  const { back, lift, sheet } = useLeaveGuard({ dirty: p.dirty, back: p.back, preview: p.preview, save: () => doSave() });
  if (p.leave) p.leave.current = lift;
  // a ready main step (a save) leaves the screen itself: the guard steps aside for it
  function doSave() {
    if (!p.save) return;
    if (!p.leave && stepLeaves(p.save)) lift();
    p.save.onPress();
  }
  const save: MainAction | undefined = p.save ? { ...p.save, onPress: doSave } : undefined;
  const layout = templateLayout("editor", { back: true, more: !!p.more?.length, main: p.save, second: p.second, total: p.total, summary: !!p.summary, noBar });
  const items = useMemo(() => moreItems(p.more, p.second, p.total, false, p.save?.reason), [p.more, p.second, p.total, p.save?.reason]);
  const onMore = (k: string) => (k === SECOND_KEY ? p.second?.onPress() : p.onMore?.(k));
  const secondShown = layout.bottom.includes("second") || layout.body.includes("second");
  const step = save ? <MainStep placement="bar" main={save} second={secondShown ? p.second : null} total={p.total} /> : null;
  const right = items.length ? <MoreButton items={items} onMore={onMore} testID={`${p.testID}-more`} /> : null;
  const body = (
    // #4358: the column tells a form block its gap — the block stands rhythm.blockGap under what is above it (DS §11 п.17)
    <ColumnGapCtx.Provider value={LOOK ? space[3] : EDITOR_COLUMN_GAP}>
    <View style={{ gap: LOOK ? space[3] : EDITOR_COLUMN_GAP }}>
      {p.children}
      {p.summary}
      {layout.body.includes("main") && !LOOK ? step : null}
    </View>
    </ColumnGapCtx.Provider>
  );
  return (
    <>
      {p.preview ? (
        <TemplateFrame testID={p.testID} kind="editor" title={p.title} state={p.state} back={back} right={right} bottom={layout.bottom.includes("main") ? step : null}>
          {body}
        </TemplateFrame>
      ) : (
        <Screen testID={p.testID} help={p.help} title={p.title} head={p.big ? undefined : { kind: "editor", state: p.state }} subtitle={p.big ? p.state : undefined} footerFlush={LOOK ? true : undefined} back={back} right={right} onScrollBegin={p.onScrollBegin} form footer={LOOK && (p.bottom || save) ? <FormBottom>{p.bottom ?? (<>{save!.reason ? <T v="caption" tone="mut">{save!.reason}</T> : null}<Button testID={save!.testID} label={save!.label} size="bar" full onPress={save!.onPress} /></>)}</FormBottom> : layout.bottom.includes("main") && step ? step : undefined}>
          {body}
        </Screen>
      )}
      {sheet}
    </>
  );
}
