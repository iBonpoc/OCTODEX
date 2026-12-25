/**
 * #4463 (founder 16.12, «да» v2): what the root «Настройки Gutters» and its six pages share — the company's settings read once, one
 * change saved at once (company_modules.settings through the core's queue, offline too — rule 6) with «Отменить» 5 s (rule 5), a
 * refusal said under its own field (the toast keeps its undo, review #372 №5), the module's state (off / past the trial — read-only
 * with «Подключить»; the office — read-only, whom to ask). Each page is a `Screen` with «‹» back to the root and a form of card groups
 * (DS §12.3 «Настройки»: the root — rows-summaries «›», a section — a form).
 */
import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { View } from "react-native";
import { router, type Href } from "expo-router";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { useI18n, type DictKey } from "@/i18n";
import { moduleDef, moduleHref, moduleState, moduleUsable } from "@/modules/registry";
import { Banner } from "@/ui/banner";
import { Button, ReadOnly, StatusChip, Stepper } from "@/ui/controls";
import { OptionRows } from "@/ui/optionRow";
import { T } from "@/ui/primitives";
import { ToggleRow } from "@/ui/toggleRow";
import { Sheet, useToast } from "@/ui/overlays";
import { Screen } from "@/ui/surfaces";
import { useColorLabel } from "../draw/AttrPanel";
import { sizeText } from "../sizeText";
import { BOTTOM_HAS_LEN, choicesFor, notSavedKey, readRules, readUse, RULE_NUMS, setPath, settingsFit, toggleOffer, WASTE_ON_FT, type OfferGroup } from "../settings";

export const a = (s: string) => `mod.gutters.attr.${s}` as DictKey;
export const k = (s: string) => `mod.gutters.set.${s}` as DictKey;
export const v2 = (s: string) => `mod.gutters.set.v2.${s}` as DictKey;
export const inch = (s: string | number) => `${s}″`;

/** the refusal or note said under one field (by its testID): the last choice, too large, being read again */
const WarnCtx = createContext<{ at: string; text: string } | null>(null);
export function FieldWarn({ at }: { at: string }) {
  const warn = useContext(WarnCtx);
  return warn?.at === at ? (
    <View testID={`${at}-warn`}>
      <StatusChip status="warn" label={warn.text} soft />
    </View>
  ) : null;
}
/** a field with its note under it (the testID is the field's own) */
export function Warned({ at, children }: { at: string; children: ReactNode }) {
  return (
    <View style={{ gap: space[1] }}>
      {children}
      <FieldWarn at={at} />
    </View>
  );
}

/** a switch row of a settings group (DS А5, `ToggleRow variant="row"`) under its id; what it turns on stands under it while on */
export function Switch({ id, label, caption, value, onChange, children }: { id: string; label: string; caption?: string; value: boolean; onChange: (v: boolean) => void; children?: ReactNode }) {
  return (
    <View testID={id}>
      <ToggleRow variant="row" label={label} caption={caption} value={value} onChange={onChange}>
        {children}
      </ToggleRow>
      <FieldWarn at={id} />
    </View>
  );
}
/** a number of a settings group: − n + with its unit, its note under it */
export function Step({ id, label, unit, value, range, onChange }: { id: string; label: string; unit?: string; value: number; range: { min: number; max: number; step?: number }; onChange: (v: number) => void }) {
  return (
    <View testID={id}>
      <Stepper label={label} unit={unit} value={value} min={range.min} max={range.max} step={range.step ?? 1} onChange={onChange} />
      <FieldWarn at={id} />
    </View>
  );
}

export function useGutterSettings() {
  const store = useStore();
  const { t, tn } = useI18n();
  const toast = useToast();
  const colorLabel = useColorLabel();
  const cm = store.db.company?.modules?.gutters;
  const raw = cm?.settings;
  const ch = useMemo(() => choicesFor(raw), [raw]);
  const rules = useMemo(() => readRules(raw), [raw]);
  const use = useMemo(() => readUse(raw), [raw]);
  const access = moduleState(cm).access;
  const active = moduleUsable(access);
  const director = store.role === "director";
  const ro = !director || !active;
  const [warn, setWarn] = useState<{ at: string; text: string } | null>(null);
  /** one change: the stored settings with it, saved at once; too large or the module off → nothing saved, said why */
  const save = (next: Record<string, unknown>, at: string): boolean => {
    if (!settingsFit(next)) {
      setWarn({ at, text: t(k("tooLarge")) });
      return false;
    }
    setWarn(null);
    const undo = store.saveModuleSettings("gutters", next);
    if (undo) toast.show(store.online ? t(k("saved")) : t("offline.queued"), undo);
    // not saved while the module is read again after someone else's change (core #374) — said under the field, not silently
    else setWarn({ at, text: t(k(notSavedKey(moduleState(store.db.company?.modules?.gutters).access))) });
    return !!undo;
  };
  /** one field of a default or a rule: only that field is written (review #372 №2) */
  const put = (at: string, path: string[], value: unknown) => void save(setPath(raw, path, value), at);
  const setRun = (key: string, v: unknown) => put(`gset-run-${key}`, ["run", key], v);
  // the field's testID: «gset-ds-style» for dsStyle (the others are «gset-ds-<key>»)
  const setDs = (key: string, v: unknown) => put(`gset-ds-${key === "dsStyle" ? "style" : key}`, ["ds", key], v);
  // the feet the company had before «без запаса»: switching it on again brings them back (in this visit; the stored value is 0 meanwhile)
  const lastWaste = useRef<number>(WASTE_ON_FT);
  if (rules.wasteFt > 0) lastWaste.current = rules.wasteFt;
  const setRule = (key: string, v: unknown): void => {
    // rule 16, step 1: write the old field too, so a phone with the old app does not buy differently: «без запаса» is the old `wastePct: 0`; on again — the old default 10 %
    if (key === "wasteFt") {
      const old = (raw as { rules?: { wastePct?: unknown } } | undefined)?.rules?.wastePct;
      const next = setPath(raw, ["rules", "wasteFt"], v);
      save(v === 0 ? setPath(next, ["rules", "wastePct"], 0) : old === 0 ? setPath(next, ["rules", "wastePct"], 10) : next, "gset-rule-wasteFt");
      return;
    }
    return put(`gset-rule-${key}`, ["rules", key], v);
  };
  return { store, t, tn, raw, ch, rules, use, ro, active, director, warn, setWarn, save, put, setRun, setDs, setRule, lastWaste, colorLabel };
}
export type GutterSettings = ReturnType<typeof useGutterSettings>;

/** the summaries under the root's rows: what is chosen now, one line each (never a constant) */
export function summaries(s: GutterSettings) {
  const { t, tn, ch, rules, use, colorLabel } = s;
  const stock = (x: { material: string; gauge?: string; finish: string; color?: string }) =>
    [[t(a(`m.${x.material}`)), x.gauge].filter(Boolean).join(" "), x.finish === "painted" && x.color ? colorLabel(x.color) : t(a(`f.${x.finish}`))];
  const gutter = [`${t(a(`p.${ch.run.profile}`))} ${inch(ch.run.size)}`, ...stock(ch.run)].join(" · ");
  const bottom = ch.ds.bottom === "none" ? t(a("b.none")) : [t(a(`b.${ch.ds.bottom}`)), BOTTOM_HAS_LEN.has(ch.ds.bottom) ? `${ch.ds.bottomLenFt} ft` : ""].filter(Boolean).join(" ");
  const dsColor = ch.ds.finish === "painted" && ch.ds.color ? colorLabel(ch.ds.color) : t(a(`f.${ch.ds.finish}`));
  const downspout = [sizeText(ch.ds.size), dsColor, bottom].join(" · ");
  // the half-round family's kit only when the company installs half round or euro (code review №5)
  const round = ch.offer.profiles.some((p) => p === "half_round" || p === "euro");
  const square = ch.offer.profiles.some((p) => p !== "half_round" && p !== "euro");
  const defaults = [...new Set([...(square ? [ch.hangerUsual.k] : []), ...(round ? [ch.hangerUsual.half_round] : [])])];
  // #4463 «не взято» №1: the count of the hangers the company works with in words («21 крепление»), not a bare «+21»
  const hangers = [defaults.map((id) => t(a(`k.${id}`))).join(", "), tn("mod.gutters.set.v2.nKits", ch.offer.hangers.length)].filter(Boolean).join(" · ");
  const measure = t(v2(rules.dsAuto ? "sumAuto" : "sumHand"), { n: rules.runPerDsFt });
  const estimate = [rules.wasteFt > 0 ? t(v2("sumWaste"), { n: rules.wasteFt }) : t(v2("sumNoWaste")), use.appendixEstimate ? t(v2("sumAppx")) : ""].filter(Boolean).join(" · ");
  const more = [t(a(`cm.${rules.corner}`)), t(v2("sumExp"), { n: rules.expansionFt }), t(k(`u.anchor.${ANCHOR_KEY[use.anchor]}`))].join(" · ");
  return { gutter, downspout, hangers, measure, estimate, more };
}

/** one checklist of «what we install» in an `OfferSheet`: its rows, what is on, and when it is shown (the sizes of a profile that is on) */
export interface OfferList {
  /** the list's testID; each row — `<id>-<key>`, its refusal — `<id>-warn` */
  id: string;
  label: string;
  group: OfferGroup;
  sub: string | null;
  items: { key: string; title: string }[];
  value: string[];
  /** the values this list is about (the hangers: one family) */
  known?: readonly string[];
  /** shown while the draft says so (the sizes of a profile switched off go away) */
  shownIf?: (draft: Record<string, string[]>) => boolean;
}

/**
 * Several values on or off (DS А4, Б1): checklists in a sheet, the picks kept in the sheet until «Готово» — then one save with one
 * «Отменить» toast, seen once the sheet is gone (a toast under a sheet could not be pressed). The last value of a list stays: said
 * under that list at once (spec П22.2 №8). Closing with picks not applied asks first (`dirty`).
 */
export function OfferSheet({ s, visible, onClose, title, testID, intro, lists }: { s: GutterSettings; visible: boolean; onClose: () => void; title: string; testID: string; intro?: string; lists: OfferList[] }) {
  const { t, raw, save, ro } = s;
  const start = () => Object.fromEntries(lists.map((l) => [l.id, l.value]));
  const [draft, setDraft] = useState<Record<string, string[]>>(start);
  const [refused, setRefused] = useState<string | null>(null);
  const [was, setWas] = useState(false);
  // the sheet opens with what is saved now
  if (visible !== was) {
    setWas(visible);
    if (visible) {
      setDraft(start());
      setRefused(null);
    }
  }
  const dirty = lists.some((l) => (draft[l.id] ?? l.value).slice().sort().join() !== l.value.slice().sort().join());
  const pick = (l: OfferList, next: string[]) => {
    const known = l.known ?? l.items.map((i) => i.key);
    if (!known.some((x) => next.includes(x))) return setRefused(l.id);
    setRefused(null);
    setDraft((d) => ({ ...d, [l.id]: next }));
  };
  const apply = () => {
    let next: Record<string, unknown> | null = raw as Record<string, unknown>;
    let at = lists[0]!.id;
    for (const l of lists) {
      const now = draft[l.id] ?? l.value;
      // what comes on first, then what goes off: a list is never empty on the way (toggleOffer refuses the last one)
      for (const x of [...now.filter((v) => !l.value.includes(v)), ...l.value.filter((v) => !now.includes(v))]) {
        const after: Record<string, unknown> | null = next ? toggleOffer(next, l.group, l.sub, x, l.known) : null;
        if (after) {
          next = after;
          at = l.id;
        }
      }
    }
    if (!dirty || !next) return onClose();
    if (save(next, at)) onClose();
  };
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={title}
      height="large"
      dirty={dirty && !ro}
      onSave={apply}
      footer={ro ? undefined : (
        <View testID={`${testID}-done`}>
          <Button label={t(v2("done"))} icon="check" variant="secondary" full onPress={apply} />
        </View>
      )}
    >
      <View style={{ gap: space[3] }} testID={testID}>
        {intro ? <T v="caption" tone="mut">{intro}</T> : null}
        {lists.filter((l) => !l.shownIf || l.shownIf(draft)).map((l) => (
          <View key={l.id} style={{ gap: space[1] }}>
            <T v="caption" tone="mut" w="semibold">{l.label}</T>
            <OptionRows<string> multiple testID={l.id} label={l.label} items={l.items} value={draft[l.id] ?? l.value} onChange={(next) => pick(l, next)} />
            {refused === l.id ? (
              <View testID={`${l.id}-warn`}>
                <StatusChip status="warn" label={t(k("keepOne"))} soft />
              </View>
            ) : null}
            <FieldWarn at={l.id} />
          </View>
        ))}
      </View>
    </Sheet>
  );
}

/** i18n keys of the fastener choices (a value has dots and slashes) */
export const SCREW_KEY = { "10x1": "s10x1", "10x1.5": "s10x15", "10x2": "s10x2" } as const;
export const ANCHOR_KEY = { masonry: "any", plastic: "plastic", "3/16x7/8": "a316", "1/4x1": "a14" } as const;

/** what every page holds: the refusal notes, the module's state as one banner (DS Б9, §15.3; #1426), the form read-only while the module is
 *  off or the person is not the director */
export function SettingsBody({ s, testID, children }: { s: GutterSettings; testID: string; children: ReactNode }) {
  const { t, active, director, ro, warn } = s;
  return (
    <WarnCtx.Provider value={warn}>
      <View style={{ gap: space[4] }} testID={testID}>
        {!active ? (
          <Banner
            tone="warn"
            testID="gset-locked"
            title={t(k("locked"))}
            hint={t(k("lockedHint"))}
            action={director ? { label: t("mod.gutters.draw.connect"), onPress: () => router.push("/company/modules/gutters") } : undefined}
          />
        ) : !director ? (
          <Banner tone="info" testID="gset-ro" title={t(k("askOwner"))} />
        ) : null}
        <ReadOnly value={ro}>{children}</ReadOnly>
      </View>
    </WarnCtx.Provider>
  );
}

/** one page behind a root row: «‹ Настройки Gutters», its title, a form of card groups (DS §12.3) */
export function SettingsPage({ s, title, part, children }: { s: GutterSettings; title: string; part: string; children: ReactNode }) {
  const back = () => (router.canGoBack() ? router.back() : router.replace(moduleHref("gutters", "settings") as never));
  // «?» (#5280, DS Б7) — «Связано» as on the root: the prices for whoever the module lets there, else the settings root
  const prices = moduleDef("gutters")?.places?.settings?.({ role: s.store.role }, s.store.db.moduleData?.gutters).find((x) => x.id === "prices");
  const link = prices
    ? { href: prices.href as Href, label: s.t("mod.gutters.help.toPrices") }
    : { href: moduleHref("gutters", "settings") as Href, label: s.t("mod.gutters.help.toSettings") };
  return (
    <Screen title={title} help={{ body: s.t("mod.gutters.help.settingsPage"), to: link }} back={back} subtitle={s.t(k("title"))} form>
      <SettingsBody s={s} testID={`gset-page-${part}`}>
        {children}
      </SettingsBody>
    </Screen>
  );
}
