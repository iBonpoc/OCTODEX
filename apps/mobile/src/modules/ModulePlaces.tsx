/**
 * A module's place in a core screen (docs/specs/33-gutters-module.md П15.2): the rows «›» the company's usable modules add
 * here. No module switched on (or the trial over — founder О2) → nothing, the screen is as before. Home is «＋»
 * (nav/Fab.tsx), estimate and job get their place with their first content (C4b, C8).
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { View } from "react-native";
import { router, type Href } from "expo-router";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { Button } from "@/ui/controls";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { Sheet } from "@/ui/overlays";
import { ButtonPair } from "@/ui/pairs";
import { T, type IconKey } from "@/ui/primitives";
import { ListRow } from "@/ui/surfaces";
import { useDayWord } from "@/features/useDayWord";
import { pickLine, placeActions, type ModuleAction, type ModulePlace, type PlaceCtx } from "./registry";
import { placeTrade } from "./placeTrade";

/**
 * #3247: what pressing a module's action does — go (`href`), a choice sheet first (`pick`, #2271: one transition), or a line instead
 * of going (`noteKey`). Used by the rows of a place and by a core icon that stands for one action (the client's «Замер»).
 */
export function useModulePress(actions: readonly (ModuleAction & { module: string })[]): { press: (a: ModuleAction & { module: string }) => void; ui: ReactNode } {
  const { t } = useI18n();
  const dayWord = useDayWord();
  // #2271: the action whose choice sheet is open, the line said instead of a transition, the href to go to once the sheet is gone
  const [picking, setPicking] = useState<(ModuleAction & { module: string }) | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const goAfter = useRef<string | null>(null);
  const noted = actions.find((a) => `${a.module}-${a.id}` === note);
  // the line belongs to the press that asked for it: once that action goes somewhere (an address added) it is gone for good
  useEffect(() => {
    if (note && !noted?.noteKey) setNote(null);
  }, [note, noted?.noteKey]);
  const press = (a: ModuleAction & { module: string }) => {
    if (a.noteKey) return setNote(`${a.module}-${a.id}`);
    setNote(null);
    // a choice left from a sheet that was reopened while leaving (its exit never came) never goes off later
    goAfter.current = null;
    if (a.pick) return setPicking(a);
    router.push(a.href as Href);
  };
  const ui = (
    <>
      {noted?.noteKey ? (
        <View testID={`module-${noted.module}-${noted.id}-note`}>
          <T v="caption" tone="mut">{t(noted.noteKey)}</T>
        </View>
      ) : null}
      {/* one transition: a row closes the sheet, the screen opens once it is gone (a push under a leaving sheet jumps on iPhone) */}
      <Sheet
        visible={!!picking}
        title={picking?.pick ? t(picking.pick.titleKey) : undefined}
        onClose={() => setPicking(null)}
        onExited={() => {
          const href = goAfter.current;
          goAfter.current = null;
          if (href) router.push(href as Href);
        }}
      >
        {picking?.pick?.items.map((it) => (
          <View key={it.id} testID={`module-${picking.module}-${picking.id}-pick-${it.id}`}>
            <ListRow title={it.title} subtitle={pickLine(it, picking.pick?.atKey, t, dayWord)} lines={2} onPress={() => { goAfter.current = it.href; setPicking(null); }} />
          </View>
        ))}
      </Sheet>
    </>
  );
  return { press, ui };
}

/**
 * #5173 (DS §12.2а): the papers of a job in one line under its title — «Наряд» (`paper`) and the one a module adds beside it («Лист для
 * бригады»): the same place, button and order on the job and on its visit. Two of them are equal halves from edge to edge of the cards
 * under them, on every width (founder 25.12); one alone keeps its size beside the words.
 */
export function ModuleAsides({ place, ctx, paper }: { place: "job" | "visit"; ctx: Omit<PlaceCtx, "role">; paper: { label: string; icon: IconKey; onPress: () => void; testID: string } }) {
  const { db, role } = useStore();
  const { t } = useI18n();
  // one paper at most: a pair is two (DS §7.3)
  const a = placeActions(place, db.company, { ...ctx, role, ...(place === "visit" ? { trade: placeTrade(db, ctx) } : {}) }, undefined, db.moduleData).find((x) => x.aside);
  if (!a) return <Button {...paper} size="phone" variant="secondary" />;
  return (
    <View style={{ width: "100%" }}>
      <ButtonPair testID={`papers-${place}`} keepRow fill equal main={{ ...paper, variant: "secondary" }} second={{ testID: `module-${a.module}-${a.id}`, label: t(a.labelKey), icon: a.icon, onPress: () => router.push(a.href as Href) }} />
    </View>
  );
}

export function ModulePlaces({ place, ctx }: { place: Exclude<ModulePlace, "home">; ctx: Omit<PlaceCtx, "role"> }) {
  const { db, role } = useStore();
  const { t } = useI18n();
  // #3405: a lead's or a visit's direction — a module of another direction adds nothing here
  // #5173: a paper of the job stands beside «Наряд» (ModuleAsides), not among the rows
  const actions = placeActions(place, db.company, { ...ctx, role, trade: placeTrade(db, ctx) }, undefined, db.moduleData).filter((a) => !a.aside);
  const { press, ui } = useModulePress(actions);
  if (!actions.length) return null;
  return (
    <View style={{ gap: space[2] }}>
      {/* DS §7.5 (#3064, #3065 п.11): a module's places are rows «›» of one group, as «Компания → Модули», not a row of buttons */}
      <ListGroup testID={`module-place-${place}`}>
        {actions.map((a) => (
          <View key={`${a.module}-${a.id}`} testID={`module-${a.module}-${a.id}`}>
            <GroupRow title={t(a.labelKey)} lead={{ icon: a.icon }} chevron onPress={() => press(a)} />
          </View>
        ))}
      </ListGroup>
      {ui}
    </View>
  );
}
