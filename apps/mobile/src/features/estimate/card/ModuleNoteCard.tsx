/** C5b: a module's word on the estimate, with its way out. Moved out of features/EstimateCard.tsx as it was (#5571, spec 93 §3). */
import { useRef } from "react";
import { View } from "react-native";
import { useEstimateGo } from "@/features/estimate/here";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { pressNote, type ModuleEstimateStore, type ModuleNote } from "@/modules/registry";
import { Button, StatusChip } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { useToast } from "@/ui/overlays";
import { Card } from "@/ui/surfaces";

/** C5b: a module's word on the estimate — warn, icon + word (rule 2), the module's way out (e.g. «Обновить из замера») */
export function ModuleNoteCard({ n, readOnly, first }: { n: ModuleNote & { module: string }; /** not this person's to change (#5146): the word without its button */ readOnly?: boolean; /** #5571: on the editor — its edits are saved before the module writes into the estimate */ first?: (then: () => void) => void }) {
  const { t } = useI18n();
  const store = useStore();
  const toast = useToast();
  const go = useEstimateGo();
  // #537: a module's way out in place (`run`, one press + «Вернуть») or its address (`action`)
  const btn = readOnly ? undefined : (n.run ?? n.action);
  const press = () => {
    // the estimate as it is NOW: the save just before may have taken this very word off the screen — then no newer render of it comes, and the one it
    // was pressed on holds the estimate without that save
    const r = pressNote(n, { ...store, db: store.dbNow() } as unknown as ModuleEstimateStore);
    if (!r) return;
    if ("go" in r) go(r.go);
    else toast.show(t(r.say), r.undo);
  };
  // what was pressed runs after the save, with the store of then
  const pressNow = useRef(press);
  pressNow.current = press;
  return (
    <Card status="warn">
      <View testID={`module-${n.module}-${n.id}`} style={{ gap: space[2] }}>
        <View style={{ flexDirection: "row" }}>
          <StatusChip status="warn" label={t(n.labelKey, n.params)} />
        </View>
        <T v="caption" tone="mut">
          {t(n.hintKey, n.params)}
        </T>
        {btn ? (
          <View testID={`module-${n.module}-${btn.id}`} style={{ flexDirection: "row" }}>
            <Button label={t(btn.labelKey)} icon={btn.icon} variant="secondary" onPress={() => (first ? first(() => pressNow.current()) : press())} />
          </View>
        ) : null}
      </View>
    </Card>
  );
}
