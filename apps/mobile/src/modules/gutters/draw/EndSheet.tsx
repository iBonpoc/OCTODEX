/**
 * The end cap's window (#1273; spec 72 §4.4). The same make as every part's window — its title in the sheet's head («End Cap · L»),
 * «Закрыть | Сохранить» below (the owner's, a draft: DS §7.3).
 * #3443 (founder 02.12, #3429: «End Cap с другой стороны я бы поднял вверх… что поменяется лицо, с какой стороны будет лицо Гаттерса…
 * включить-выключить End Cap я бы сделал типа как удалить»):
 * - on top — the side of the gutter's face: a row that flips the face of the whole line; the caps follow it (L ↔ R). A draft edit,
 *   kept by «Сохранить».
 * - below, its own group — «Удалить End Cap», a dangerous action (red, last; DS §9в.3): done at once, the window closes, the toast
 *   «Вернуть» 5 s (rule 5). An end without a cap — «Поставить End Cap» in its place, done at once too.
 * The rows are `ChoiceRow` actions (DS §9в) and not `ActionList`: the owner closes the window itself after the action, as the corner's
 * «Разъединить» — the sheet's own close would ask «Сохранить изменения?» over a draft the action has just saved.
 * «С выпуском» (an overhang) waits for the object of it (#1247): it is not shown, not broken.
 */
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { ChoiceGroup } from "@/ui/choiceList";
import { ChoiceRow } from "@/ui/choiceRow";
import { choiceLeadSlot } from "@/ui/choiceRowRule";
import type { IconKey } from "@/ui/primitives";
import { capAfterFlip, endCapAction } from "./endCapAction";

const ICON: Record<"flip" | "remove" | "put", IconKey> = { flip: "repeat", remove: "trash", put: "endCap" };

export function EndSheet({ capOff, side, onCap, onFlip, fix }: {
  /** #5546: the gutter's line is short of a way out for its water — done at once by the owner */
  fix?: { label: string; icon: IconKey; onPress: () => void };
  capOff: boolean;
  /** THIS end's cap side now, as the title («End Cap · L»): the face's row says where it goes after the flip */
  side: "L" | "R";
  /** done at once by the owner: the window closes, the toast «Вернуть» */
  onCap: (off: boolean) => void;
  /** a draft edit of the window */
  onFlip: () => void;
}) {
  const { t } = useI18n();
  const act = endCapAction(capOff);
  const slot = choiceLeadSlot([{ icon: ICON.flip }, { icon: ICON[act] }]);
  const other = capAfterFlip(side);
  return (
    <View testID="end-sheet" style={{ gap: space[4] }}>
      <ChoiceGroup leadSlot={slot} testID="end-face">
        {fix ? <ChoiceRow kind="action" testID="end-ds-load" title={fix.label} lead={{ icon: fix.icon }} leadSlot={slot} onPress={fix.onPress} /> : null}
        <ChoiceRow
          kind="action"
          testID="end-flip"
          title={t("mod.gutters.end.face")}
          subtitle={t("mod.gutters.end.faceSub", { s: other })}
          lead={{ icon: ICON.flip }}
          leadSlot={slot}
          onPress={onFlip}
        />
      </ChoiceGroup>
      <ChoiceGroup leadSlot={slot} testID="end-cap">
        {act === "remove" ? (
          <ChoiceRow
            kind="action"
            danger
            testID="end-cap-off"
            title={t("mod.gutters.end.remove")}
            subtitle={t("mod.gutters.end.removeSub")}
            lead={{ icon: ICON.remove }}
            leadSlot={slot}
            hint={t("mod.gutters.end.removeRisk")}
            onPress={() => onCap(true)}
          />
        ) : (
          <ChoiceRow
            kind="action"
            testID="end-cap-on"
            title={t("mod.gutters.end.put")}
            subtitle={t("mod.gutters.end.putSub")}
            lead={{ icon: ICON.put }}
            leadSlot={slot}
            onPress={() => onCap(false)}
          />
        )}
      </ChoiceGroup>
    </View>
  );
}
