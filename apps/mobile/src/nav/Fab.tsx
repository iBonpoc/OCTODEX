import { LOOK } from "@/ui/formLook";
import { ActionList } from "@/ui/actionList";
import { NEST_OUTERS } from "@/ui/nestedRadiusPairs";
import { useState } from "react";
import { View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { madeHere } from "@/features/photoUri";
import { prepPicked } from "@/data/photoShrink";
import { router, type Href } from "expo-router";
import { component, nestedRadius, radius, size, space, z } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { canStartExpense, expenseJobOptions, myVisitsToday } from "@/features/expenseJobs";
import { photoStageOf } from "@/features/checklist";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { HeaderButton } from "@/ui/headerIcon";
import { Icon, Press, T } from "@/ui/primitives";
import { Sheet, useToast } from "@/ui/overlays";
import { fabItems, LIST_FABS, meIsSub, type FabCtx, type FabItem, type FabSet } from "./sections";
import type { DictKey } from "@/i18n/ru";
import { placeActions } from "@/modules/registry";

/**
 * «＋» of a screen (docs/specs/13 v2 §2.4, §2.5; 13а §9). The set comes from sections.ts (FAB_SETS) by screen and role.
 * Every width: a round «＋» in the screen's header (no floating «＋», DS §5.3, §12.11);
 * «＋ Создать» in the side menu opens the home set. One item = the button does it at once; more = a sheet.
 * Replaces the old QuickActions.
 */
export interface FabProps {
  set: FabSet;
  ctx?: FabCtx;
  /** actions only the screen can do (Plan: «Записать в план» opens its own sheet) */
  on?: Partial<Record<NonNullable<FabItem["act"]>, () => void>>;
}

/** the items this screen offers this role, with the actions the screen did not wire left out */
export function useFabItems({ set, ctx, on }: FabProps): FabItem[] {
  const { role, db } = useStore();
  // a subcontractor's expense goes only to a job of his today (Р-8a): without one, no «Расход» in the «＋»
  const subNoJob = meIsSub(db) && !canStartExpense(expenseJobOptions(db, myVisitsToday(db), true));
  const all = fabItems(set, role, ctx).filter((it) => (!it.act || it.act === "photo" || !!on?.[it.act]) && !(subNoJob && it.id === "expense"));
  // «Работа без сметы» is always the last line, after a module's items too (main-path spec §2.2 п.4)
  const core = all.filter((it) => it.id !== "job");
  const tail = all.filter((it) => it.id === "job");
  if (set !== "home") return [...core, ...tail];
  // the home «＋»: what the company's usable modules add («Замерить здесь», docs/specs/33 П15.2); none — as before
  const mods = placeActions("home", db.company, { role }, undefined, db.moduleData).map((a): FabItem => ({ id: `module.${a.module}.${a.id}`, label: a.labelKey, icon: a.icon, href: a.href }));
  return [...core, ...mods, ...tail];
}

function useRun({ ctx, on }: Pick<FabProps, "ctx" | "on">) {
  const { t } = useI18n();
  const { db, addPhoto } = useStore();
  const toast = useToast();
  const takePhoto = async (visitId: string) => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 }).catch(() => null);
    if (!res || res.canceled) return;
    const v = db.visits.find((x) => x.id === visitId);
    if (!v) return;
    const kind = photoStageOf(v); // #4185: one rule with the visit screen and the job card — at work «во время»
    // made anew before it is kept and queued (#642); not made yet — kept here as «preparing», the original never sent (#1558)
    const got = await prepPicked(res);
    if (!got) return;
    madeHere("uri" in got ? got.uri : got.preparing.uri);
    toast.show(t("uri" in got ? "toast.photo" : "photoUp.prep.toast"), addPhoto(v.id, kind, got));
  };
  return (it: FabItem) => {
    if (it.href) router.push(it.href as Href);
    else if (it.act === "photo" && ctx?.visitId) void takePhoto(ctx.visitId);
    else if (it.act) on?.[it.act]?.();
  };
}

/** the sheet with the set's items (also «＋ Создать» in ☰: set "home") */
export function FabSheet({ visible, onClose, ...p }: FabProps & { visible: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const { c } = useTheme();
  const items = useFabItems(p);
  const run = useRun(p);
  return (
    <Sheet visible={visible} onClose={onClose} title={t("quick.title")}>
      {LOOK ? (
        <ActionList label={t("quick.title")} items={items.map((a) => ({ key: a.id, testID: `fab-${a.id}`, title: t(a.label), subtitle: a.hint ? t(a.hint) : undefined, icon: a.icon, screen: true, next: true, onPress: () => { run(a); } }))} />
      ) : <View style={{ gap: space[2] }}>
        {items.map((a) => (
          <Press
            key={a.id}
            testID={`fab-${a.id}`}
            onPress={() => {
              onClose();
              run(a);
            }}
            accessibilityRole="button"
            accessibilityLabel={t(a.label)}
            style={{ flexDirection: "row", alignItems: "center", gap: space[3], minHeight: size.rowMax, paddingHorizontal: space[3], borderRadius: nestedRadius(NEST_OUTERS.sheet.r, NEST_OUTERS.sheet.pad), backgroundColor: c.in, borderWidth: component.hairline, borderColor: c.bd }}
          >
            <View style={{ width: component.dockBtn, height: component.dockBtn, borderRadius: radius.pill, backgroundColor: c.surf2, alignItems: "center", justifyContent: "center" }}>
              <Icon name={a.icon} s={size.iconMd} color={c.ink} />
            </View>
            <View style={{ flex: 1 }}>
              <T v="body" w="semibold">
                {t(a.label)}
              </T>
              {a.hint ? (
                <T v="caption" tone="mut">
                  {t(a.hint)}
                </T>
              ) : null}
            </View>
          </Press>
        ))}
      </View>}
    </Sheet>
  );
}

/** the «＋» button: `float` = phone, bottom-right; `header` = 820/1280, in the screen's header. Nothing to offer — no button. */
/** `right`: the screen's right edge — the notch in landscape (docs/specs/32) */
export function Fab({ placement, bottom = 0, right = space[4], ...p }: FabProps & { placement: "float" | "header"; bottom?: number; right?: number }) {
  const { t } = useI18n();
  const { c } = useTheme();
  const items = useFabItems(p);
  const run = useRun(p);
  const [open, setOpen] = useState(false);
  if (!items.length) return null;
  const one = items.length === 1 ? items[0]! : undefined;
  // a list's button names its object: «＋ Клиент», not «Создать» (DS §12.2, #1395); «Главная» keeps its own words
  // DS §12.13 «Шапка» (#2841, ревью design/crm): the «＋» has no word — its label is the action («Новый клиент»), not the object alone
  const label = LIST_FABS.includes(p.set) ? t(`fab.a11y.${p.set}` as DictKey) : one ? t(one.label) : t("nav.create");
  const press = () => (one ? run(one) : setOpen(true));
  const sheet = one ? null : <FabSheet {...p} visible={open} onClose={() => setOpen(false)} />;
  if (placement === "header") {
    // the founder 21.11 (#2350): «＋» in the header is an ICON — a tonal circle `header.circle` 40 (zone 44), never the filled accent:
    // one filled accent on a screen, and it is the screen's main step, not «make a new one». Its words are the VoiceOver label.
    return (
      <>
        {/* the one header's circle 40 (design/gorix-ds/GORIX-DS.md §12.12 «Единая шапка»): «＋» looks as every other control of the row */}
        <HeaderButton testID="fab-header" icon="plus" label={label} onPress={press} popup={!one} />
        {sheet}
      </>
    );
  }
  return (
    <>
      <View pointerEvents="box-none" style={{ position: "absolute", right, bottom, zIndex: z.fab }}>
        <Press
          testID="fab"
          onPress={press}
          visibleHeight={component.fab}
          accessibilityRole="button"
          accessibilityLabel={label}
          aria-haspopup={one ? undefined : "dialog"}
          style={{ width: component.fab, height: component.fab, borderRadius: radius.pill, backgroundColor: c.acc, alignItems: "center", justifyContent: "center" }}
        >
          <Icon name="plus" s={size.iconMd} color={c.onAcc} />
        </Press>
      </View>
      {sheet}
    </>
  );
}
