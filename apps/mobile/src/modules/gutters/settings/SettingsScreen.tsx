/**
 * «Компания → Модули → Gutters → Настройки» (docs/specs/33-gutters-settings.md П22, M7b): what the company installs,
 * its colour palette and the defaults of a new run and downspout — in plain words, each part with an explanation.
 * The director (owner / admin) changes them; the office sees them read-only and whom to ask. Every change is saved at
 * once (company_modules.settings through the core's queue, offline too — rule 6) with «Отменить» 5 s (rule 5).
 * The module switched off or past its trial: the page is read-only with «Подключить» (founder О2).
 * Colours are words, never swatches (rule 2).
 */
import { sizeText } from "../sizeText";
import { blankOf, pairKey, readBlank, type BlankPair } from "../coilBlank";
import { createContext, useContext, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { GUTTER_MOUNTS } from "@octo/estimating-engine";
import { component, radius, size as sizes, space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { useI18n, type DictKey } from "@/i18n";
import { moduleHref, moduleState, moduleUsable } from "@/modules/registry";
import { ANCHORS, SPIKE_LENGTHS, WOOD_SCREWS } from "@octo/estimating-engine";
import { Banner } from "@/ui/banner";
import { Button, ChoiceChips, IconButton, ReadOnly, StatusChip, Stepper, TextField, Toggle, useReadOnly } from "@/ui/controls";
import { Icon, Press, T } from "@/ui/primitives";
import { fillStyle } from "@/ui/fill";
import { useTheme } from "@/theme/ThemeProvider";
import { Sheet, useToast } from "@/ui/overlays";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { SelectField } from "@/ui/selectField";
import { Card, RowView, Screen } from "@/ui/surfaces";
import { DS_BOTTOMS, DS_SHAPES, DS_SIZES, DS_STYLES, GAUGES_BY_MATERIAL, MATERIALS, MILL_ONLY, PROFILES, SIZES_BY_PROFILE, WALL_KITS_BY_WALL, WALLS } from "../canvas/attrs";
import { fmtLen, LEN_FORMATS } from "../canvas/format";
import { useColorLabel } from "../draw/AttrPanel";
import {
  BOTTOM_LEN_FT, choicesFor, colorName, DEFAULT_OVERHANG_FT, notSavedKey, OVERHANG_FT, CORNER_METHODS, familyKits, GUARD_KINDS, guardChoices, JOINT_KINDS, SPIKE_SIZES, PALETTE_NAMES, MAX_PALETTE, MODULE_OFFER, PALETTES, readRules, readUse, RULE_NUMS, setPath, settingsFit, STICK_FT, toggleOffer, USE_NUMS,
  type Choices, type OfferGroup,
} from "../settings";

/** the sample under the choice: 73′ 2 1/2″ */
const LEN_SAMPLE_IN = 73 * 12 + 2.5;
const a = (s: string) => `mod.gutters.attr.${s}` as DictKey;
const k = (s: string) => `mod.gutters.set.${s}` as DictKey;
const inch = (s: string) => `${s}″`;
/** i18n keys of the fastener choices (a value has dots and slashes) */
const SCREW_KEY = { "10x1": "s10x1", "10x1.5": "s10x15", "10x2": "s10x2" } as const;
const ANCHOR_KEY = { masonry: "any", plastic: "plastic", "3/16x7/8": "a316", "1/4x1": "a14" } as const;
const dsSize = sizeText; // one format everywhere (#1916)

/** the refusal or note said under one field (by its testID): the last choice, too large, being read again */
const WarnCtx = createContext<{ at: string; text: string } | null>(null);
function FieldWarn({ at }: { at: string }) {
  const warn = useContext(WarnCtx);
  return warn?.at === at ? (
    <View testID={`${at}-warn`}>
      <StatusChip status="warn" label={warn.text} soft />
    </View>
  ) : null;
}
/** a choice that names its field (a segment or a dropdown) with the refusal said under it (#374: the save was refused, the pick rolled back) */
function ChoiceWarn<K extends string>(p: React.ComponentProps<typeof ChoiceChips<K>> & { testID: string }) {
  return (
    <View style={{ gap: space[2] }}>
      <ChoiceChips {...p} label={p.label} />
      <FieldWarn at={p.testID} />
    </View>
  );
}
/** a stepper with its note under it */
function Step({ testID, children }: { testID: string; children: React.ReactNode }) {
  return (
    <View testID={testID}>
      {children}
      <FieldWarn at={testID} />
    </View>
  );
}

function Part({ title, hint, children, testID }: { title: string; hint: string; children: React.ReactNode; testID: string }) {
  return (
    <View testID={testID}>
      <Card>
        <T v="heading">{title}</T>
        <T v="caption" tone="mut">{hint}</T>
        {children}
      </Card>
    </View>
  );
}
/** a switch with its words beside it (the core's Toggle carries the words for screen readers only) */
function Switch({ label, on, onChange, testID }: { label: string; on: boolean; onChange: (v: boolean) => void; testID: string }) {
  return (
    <View style={{ gap: space[1] }}>
      <RowView style={{ gap: space[3], justifyContent: "space-between" }}>
        <T v="body" style={{ flex: 1 }}>{label}</T>
        <View testID={testID}><Toggle on={on} onChange={onChange} label={label} /></View>
      </RowView>
      <FieldWarn at={testID} />
    </View>
  );
}

/** #4406: one pair's coil blank width — saved when the field is left; a blank field clears the company's width; a broken one is said */
function BlankField({ pair, own, label, onSave }: { pair: BlankPair; own: Record<string, string>; label: string; onSave: (w: string | undefined) => void }) {
  const { t } = useI18n();
  const now = blankOf(own, pair) ?? "";
  const [text, setText] = useState(now);
  const [bad, setBad] = useState(false);
  const seen = useRef(now);
  if (seen.current !== now) { seen.current = now; setText(now); }
  const id = `gset-blank-${pair.profile}-${pair.size}`;
  const leave = () => {
    const v = text.trim();
    if (v === now) return setBad(false);
    if (v === "") { setBad(false); return own[pairKey(pair)] !== undefined ? onSave(undefined) : undefined; }
    const w = readBlank(v);
    if (!w) return setBad(true);
    setBad(false);
    if (w !== now) onSave(w);
  };
  return (
    <View testID={id}>
      <TextField testID={`${id}-in`} float label={label} type="number" suffix={t("mod.gutters.blank.in")} value={text} onChangeText={(v) => { setBad(false); setText(v); }} onBlurText={leave} onSubmit={leave}
        placeholder={t("mod.gutters.blank.none")} error={bad ? t("mod.gutters.blank.bad") : undefined} />
      <FieldWarn at={id} />
    </View>
  );
}
function Field({ label, children, testID }: { label: string; children: React.ReactNode; testID: string }) {
  return (
    <View style={{ gap: space[2] }} testID={testID}>
      <T v="caption" tone="mut" w="semibold">{label}</T>
      {children}
      <FieldWarn at={testID} />
    </View>
  );
}

/**
 * Checkboxes as chips with an id each (`<testID>-<key>`): the look of the core's MultiChips — «Заливка» and `check` before the word (DS «Выделение
 * выбранного», #1306), never the accent (yellow is the main action's alone, rule 2).
 */
function MultiChips<K extends string>({ items, value, onToggle, testID }: { items: { key: K; label: string }[]; value: K[]; onToggle: (k: K) => void; testID: string }) {
  const ro = useReadOnly();
  const { c } = useTheme();
  const h = component.button.sm;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
      {items.map((it) => {
        const sel = value.includes(it.key);
        return (
          <Press
            key={it.key}
            onPress={() => onToggle(it.key)}
            testID={`${testID}-${it.key}`}
            disabled={ro}
            visibleHeight={h}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: sel, disabled: ro }}
            {...({ "aria-checked": sel } as object)}
            accessibilityLabel={it.label}
            style={{ height: h, paddingHorizontal: space[3], borderRadius: radius.pill, justifyContent: "center", ...(sel ? fillStyle(c) : { backgroundColor: "transparent" }), flexDirection: "row", alignItems: "center", gap: space[1], borderWidth: component.hairline, borderColor: sel ? "transparent" : c.bd }}
          >
            {sel ? <Icon name="check" s={sizes.iconSm} color={c.ink} /> : null}
            <T v="button" w={sel ? "semibold" : undefined} style={{ color: sel ? c.ink : c.mut }}>
              {it.label}
            </T>
          </Press>
        );
      })}
    </View>
  );
}

export default function GutterSettingsScreen() {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const colorLabel = useColorLabel();
  const cm = store.db.company?.modules?.gutters;
  const raw = cm?.settings;
  const ch: Choices = useMemo(() => choicesFor(raw), [raw]);
  const rules = useMemo(() => readRules(raw), [raw]);
  const use = useMemo(() => readUse(raw), [raw]);
  const [newColor, setNewColor] = useState("");
  /** the guard kind whose window is open («Защита и демонтаж», spec 73 §4.4) */
  const [guardOpen, setGuardOpen] = useState<string | null>(null);
  const offered = useMemo(() => guardChoices(raw), [raw]);
  const access = moduleState(cm).access;
  const active = moduleUsable(access);
  const director = store.role === "director";
  const ro = !director || !active;
  const back = () => (router.canGoBack() ? router.back() : router.replace("/company/modules/gutters"));

  /**
   * A refusal (the last choice, too large, a colour twice, the palette full) is said under its own field: a toast would
   * take the place of the «Сохранено · Отменить» toast and its undo (rule 5, review #372 №5).
   */
  const [warn, setWarn] = useState<{ at: string; text: string } | null>(null);
  /** one change: the stored settings with it, saved at once; too large or the module off → nothing saved, said why */
  const save = (next: Record<string, unknown>, at: string) => {
    if (!settingsFit(next)) return setWarn({ at, text: t(k("tooLarge")) });
    setWarn(null);
    const undo = store.saveModuleSettings("gutters", next);
    if (undo) toast.show(store.online ? t(k("saved")) : t("offline.queued"), undo);
    // not saved while the module is read again after someone else's change (core #374: null until re-read) — said under
    // the field, not silently (debt №7, spec П22.10 №6)
    else setWarn({ at, text: t(k(notSavedKey(moduleState(store.db.company?.modules?.gutters).access))) });
  };
  /** «what we install»: one value on or off; the last one of its list stays (spec П22.2 №8) */
  const toggle = (at: string, group: OfferGroup, sub: string | null, value: string, known?: readonly string[]) => {
    const next = toggleOffer(raw, group, sub, value, known);
    if (next) save(next, at);
    else setWarn({ at, text: t(k("keepOne")) });
  };
  /** one field of a default, a table cell, a rule: only that field is written (review #372 №2) */
  const put = (at: string, path: string[], value: unknown) => save(setPath(raw, path, value), at);
  const setRun = (key: string, v: unknown) => put(`gset-run-${key}`, ["run", key], v);
  // the field's testID: «gset-ds-style» for dsStyle (the others are «gset-ds-<key>»)
  const setDs = (key: string, v: unknown) => put(`gset-ds-${key === "dsStyle" ? "style" : key}`, ["ds", key], v);
  const setPalette = (list: string[] | undefined) => put("gset-palette", ["palette"], list);
  /** which whole palette the list is now (#3065): a supplier's, the module's own (none set), else the company's own list (no value) */
  type PalKey = "berger" | "sp" | "module";
  const same = (a: readonly string[] | undefined, b: readonly string[]) => !!a && a.length === b.length && a.every((x, i) => x === b[i]);
  const settingsPalette = Array.isArray((raw as { palette?: unknown } | undefined)?.palette) ? ((raw as { palette: string[] }).palette) : undefined;
  const palNow: PalKey | null = settingsPalette === undefined ? "module" : same(settingsPalette, PALETTES.berger) ? "berger" : same(settingsPalette, PALETTES.servicePartners) ? "sp" : null;
  const setRule = (key: string, v: unknown) => {
    // rule 16, step 1: write the old field too, so a phone with the old app does not buy differently: «без запаса» is the old `wastePct: 0`; on again — the old default 10 %
    if (key === "wasteFt") {
      const old = (raw as { rules?: { wastePct?: unknown } } | undefined)?.rules?.wastePct;
      const next = setPath(raw, ["rules", "wasteFt"], v);
      return save(v === 0 ? setPath(next, ["rules", "wastePct"], 0) : old === 0 ? setPath(next, ["rules", "wastePct"], 10) : next, "gset-rule-wasteFt");
    }
    return put(`gset-rule-${key}`, ["rules", key], v);
  };
  /** a number rule as a stepper: its unit, range and step (spec П4) */
  // the feet the company had before «без запаса»: switching it on again brings them back (in this visit; the stored value is 0 meanwhile)
  const lastWaste = useRef<number>(RULE_NUMS.wasteFt.def);
  if (rules.wasteFt > 0) lastWaste.current = rules.wasteFt;
  const num = (key: keyof typeof RULE_NUMS, unit: string, label: string) => {
    const r = RULE_NUMS[key];
    return (
      <Step testID={`gset-rule-${key}`}>
        <Stepper label={label} unit={unit} value={rules[key]} min={r.min} max={r.max} step={r.step} onChange={(v) => setRule(key, v)} />
      </Step>
    );
  };
  const addColor = () => {
    const n = colorName(newColor);
    if (!n) return;
    if (ch.palette.some((c) => c.toLowerCase() === n.toLowerCase())) return setWarn({ at: "gset-palette", text: t(k("colorTaken")) });
    if (ch.palette.length >= MAX_PALETTE) return setWarn({ at: "gset-palette", text: t(k("paletteFull"), { n: MAX_PALETTE }) });
    setPalette([...ch.palette, n]);
    setNewColor("");
  };

  const offer = ch.offer;
  const runProfile = ch.run.profile;
  const runGauges = offer.gauges[ch.run.material] ?? [];
  const dsGauges = offer.gauges[ch.ds.material] ?? [];

  // #3983 (#1828, #2125 п.9–10): the column 560 from 820 (DS «Экраны настроек на 820/1280»), what the screen is — under «?»
  return (
    <WarnCtx.Provider value={warn}>
    <Screen title={t(k("title"))} back={back} subtitle={t("mod.gutters.title")} help={t(k("intro"))} form>
      <View style={{ gap: space[4] }} testID="gset-screen">
        {/* the screen's state — one banner, not a chip (DS Б9, §15.3; #1426): «Подключить» is its one action */}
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

        {/* M7d (spec П22.10): prices live in the company's price list — their own page */}
        {/* #1919: the most frequent change first — a row that opens the price list (a row with «›», DS §12.2), not a card with a button */}
        {/* #3983 (#2125 п.12): a menu row of a ListGroup (DS §12.2), not a ListRow in a Card */}
        <ListGroup testID="gset-prices">
          <GroupRow title={t("mod.gutters.pr.title")} subtitle={t("mod.gutters.pr.fromSettings")} subtitleLines={2} lead={{ icon: "box" }} chevron onPress={() => router.push(moduleHref("gutters", "prices"))} />
        </ListGroup>

        <ReadOnly value={ro}>
          {/* #1919: what changes often first — what we install and the colours; the defaults of new parts; how parts are counted;
              set once — the length format and the house — last (as iOS Settings: frequent on top, the rare grouped below) */}
          <Part title={t(k("offer"))} hint={t(k("offerHint"))} testID="gset-offer">
            <Field label={t(k("profiles"))} testID="gset-profiles">
              <MultiChips items={PROFILES.map((p) => ({ key: p, label: t(a(`p.${p}`)) }))} value={offer.profiles} testID="gset-profiles" onToggle={(x) => toggle("gset-profiles", "profiles", null, x)} />
            </Field>
            {offer.profiles.map((p) => (
              <Field key={p} label={t(k("sizesOf"), { what: t(a(`p.${p}`)) })} testID={`gset-sizes-${p}`}>
                <MultiChips items={SIZES_BY_PROFILE[p].map((s) => ({ key: s, label: inch(s) }))} value={offer.sizes[p]} testID={`gset-sizes-${p}`} onToggle={(x) => toggle(`gset-sizes-${p}`, "sizes", p, x)} />
              </Field>
            ))}
            <Field label={t(k("materials"))} testID="gset-materials">
              <MultiChips items={MATERIALS.map((m) => ({ key: m, label: t(a(`m.${m}`)) }))} value={offer.materials} testID="gset-materials" onToggle={(x) => toggle("gset-materials", "materials", null, x)} />
            </Field>
            {offer.materials.filter((m) => (GAUGES_BY_MATERIAL[m] ?? []).length).map((m) => (
              <Field key={m} label={t(k("gaugesOf"), { what: t(a(`m.${m}`)) })} testID={`gset-gauges-${m}`}>
                <MultiChips items={(GAUGES_BY_MATERIAL[m] ?? []).map((g) => ({ key: g, label: g }))} value={offer.gauges[m] ?? []} testID={`gset-gauges-${m}`} onToggle={(x) => toggle(`gset-gauges-${m}`, "gauges", m, x)} />
              </Field>
            ))}
            {/* two families (spec П18.6): the half-round kits hang half round and euro, the rest K, fascia and box; each keeps one */}
            {(["k", "half_round"] as const).map((fam) => {
              const kits = familyKits(fam);
              return (
                <Field key={fam} label={t(k(fam === "k" ? "hangersK" : "hangersHR"))} testID={`gset-hangers-${fam}`}>
                  <MultiChips
                    items={kits.map((id) => ({ key: id, label: t(a(`k.${id}`)) }))}
                    value={offer.hangers.filter((id) => kits.includes(id))}
                    testID={`gset-hangers-${fam}`}
                    onToggle={(x) => toggle(`gset-hangers-${fam}`, "hangers", null, x, kits)}
                  />
                </Field>
              );
            })}
            {DS_SHAPES.map((sh) => (
              <Field key={sh} label={t(k("dsSizesOf"), { what: t(a(`sh.${sh}`)) })} testID={`gset-ds-${sh}`}>
                <MultiChips items={DS_SIZES[sh].map((s) => ({ key: s, label: dsSize(s) }))} value={offer.dsSizes[sh]} testID={`gset-ds-${sh}`} onToggle={(x) => toggle(`gset-ds-${sh}`, "dsSizes", sh, x)} />
              </Field>
            ))}
            <Field label={t(k("dsStyles"))} testID="gset-ds-styles">
              <MultiChips items={DS_STYLES.map((s) => ({ key: s, label: t(a(`st.${s}`)) }))} value={offer.dsStyles} testID="gset-ds-styles" onToggle={(x) => toggle("gset-ds-styles", "dsStyles", null, x)} />
            </Field>
            <Field label={t(k("bottoms"))} testID="gset-bottoms">
              <MultiChips items={DS_BOTTOMS.map((b) => ({ key: b, label: t(a(`b.${b}`)) }))} value={offer.bottoms} testID="gset-bottoms" onToggle={(x) => toggle("gset-bottoms", "bottoms", null, x)} />
            </Field>
            <Field label={t(k("wallKits"))} testID="gset-wall-kits">
              <MultiChips items={MODULE_OFFER.wallKits.map((id) => ({ key: id, label: t(a(`wk.${id}`)) }))} value={offer.wallKits} testID="gset-wall-kits" onToggle={(x) => toggle("gset-wall-kits", "wallKits", null, x)} />
            </Field>
          </Part>

          <Part title={t(k("palette"))} hint={t(k("paletteHint"))} testID="gset-palette">
            <View style={{ gap: space[1] }}>
              {ch.palette.map((c, i) => (
                <RowView key={`${c}-${i}`} style={{ justifyContent: "space-between" }}>
                  <View testID={`gset-color-${i}`} style={{ flex: 1 }}>
                    <T v="body">{colorLabel(c)}</T>
                  </View>
                  {ro || ch.palette.length < 2 ? null : (
                    <View testID={`gset-color-${i}-remove`}>
                      <IconButton icon="close" label={t(k("colorRemove"), { name: colorLabel(c) })} onPress={() => setPalette(ch.palette.filter((_, j) => j !== i))} />
                    </View>
                  )}
                </RowView>
              ))}
            </View>
            {ro ? null : (
              <>
                <RowView style={{ gap: space[2] }}>
                  <View style={{ flex: 1 }} testID="gset-color-new">
                    <TextField type="title" value={newColor} onChangeText={setNewColor} placeholder={t(k("colorNew"))} label={t(k("colorNew"))} onSubmit={addColor} />
                  </View>
                  <View testID="gset-color-add">
                    <Button label={t(k("colorAdd"))} size="sm" variant="secondary" onPress={addColor} />
                  </View>
                </RowView>
                <FieldWarn at="gset-palette" />
                {/* #3065 (founder #3064: «никаких столбиков кнопок»): the supplier's palette is one choice, not a row of three buttons */}
                <SelectField<PalKey>
                  label={t(k("palFrom"))}
                  testID="gset-palette-from"
                  value={palNow}
                  placeholder={t(k("palOwn"))}
                  items={[
                    { key: "berger", label: t(k("palOf"), { name: PALETTE_NAMES.berger, n: PALETTES.berger.length }) },
                    { key: "sp", label: t(k("palOf"), { name: PALETTE_NAMES.servicePartners, n: PALETTES.servicePartners.length }) },
                    { key: "module", label: t(k("palModule")) },
                  ]}
                  onChange={(x) => setPalette(x === "berger" ? [...PALETTES.berger] : x === "sp" ? [...PALETTES.servicePartners] : undefined)}
                />
                <T v="caption" tone="mut">{t(k("paletteFrom"))}</T>
              </>
            )}
          </Part>

          <Part title={t(k("defRun"))} hint={t(k("defRunHint"))} testID="gset-def-run">
            <ChoiceWarn label={t(a("profile"))} testID="gset-run-profile" items={offer.profiles.map((p) => ({ key: p, label: t(a(`p.${p}`)) }))} value={ch.run.profile} onChange={(profile) => setRun("profile", profile)} />
            <ChoiceWarn label={t(a("size"))} testID="gset-run-size" items={offer.sizes[runProfile].map((s) => ({ key: s, label: inch(s) }))} value={ch.run.size} onChange={(size) => setRun("size", size)} />
            <ChoiceWarn label={t(a("material"))} testID="gset-run-material" items={offer.materials.map((m) => ({ key: m, label: t(a(`m.${m}`)) }))} value={ch.run.material} onChange={(material) => setRun("material", material)} />
            {runGauges.length ? (
              <ChoiceWarn label={t(a("gauge"))} testID="gset-run-gauge" items={runGauges.map((g) => ({ key: g, label: g }))} value={ch.run.gauge ?? runGauges[0]!} onChange={(gauge) => setRun("gauge", gauge)} />
            ) : null}
            {MILL_ONLY.has(ch.run.material) ? null : (
              <Field label={t(a("finish"))} testID="gset-run-finish">
                <ChoiceChips items={(["painted", "mill"] as const).map((f) => ({ key: f, label: t(a(`f.${f}`)) }))} value={ch.run.finish} onChange={(finish) => setRun("finish", finish)} />
              </Field>
            )}
            {ch.run.finish === "painted" ? (
              <Field label={t(a("color"))} testID="gset-run-color">
                <ChoiceChips items={ch.palette.map((c) => ({ key: c, label: colorLabel(c) }))} value={ch.run.color ?? ch.palette[0]!} onChange={(color) => setRun("color", color)} />
              </Field>
            ) : null}
            <Field label={t(a("mount"))} testID="gset-run-mount">
              <ChoiceChips items={GUTTER_MOUNTS.map((m) => ({ key: m, label: t(a(`mt.${m}`)) }))} value={ch.run.mount} onChange={(mount) => setRun("mount", mount)} />
            </Field>
            <T v="caption" tone="mut">{t(k("byMountHint"), { what: t(a(`p.${runProfile}`)) })}</T>
            {GUTTER_MOUNTS.map((m) => {
              const kits = familyKits(runProfile, offer.hangers);
              return (
                <Field key={m} label={t(a(`mt.${m}`))} testID={`gset-mount-${m}`}>
                  <ChoiceChips
                    items={(kits.length ? kits : familyKits(runProfile)).map((id) => ({ key: id, label: t(a(`k.${id}`)) }))}
                    value={ch.hangerByMount[runProfile][m]}
                    onChange={(kit) => put(`gset-mount-${m}`, ["hangerByMount", runProfile, m], kit)}
                  />
                </Field>
              );
            })}
          </Part>

          <Part title={t(k("defDs"))} hint={t(k("defDsHint"))} testID="gset-def-ds">
            <ChoiceWarn label={t(a("shape"))} testID="gset-ds-shape" items={DS_SHAPES.map((s) => ({ key: s, label: t(a(`sh.${s}`)) }))} value={ch.ds.shape} onChange={(shape) => setDs("shape", shape)} />
            <ChoiceWarn label={t(a("size"))} testID="gset-ds-size" items={offer.dsSizes[ch.ds.shape].map((s) => ({ key: s, label: dsSize(s) }))} value={ch.ds.size} onChange={(size) => setDs("size", size)} />
            <ChoiceWarn label={t(a("dsStyle"))} testID="gset-ds-style" items={offer.dsStyles.map((s) => ({ key: s, label: t(a(`st.${s}`)) }))} value={ch.ds.dsStyle} onChange={(dsStyle) => setDs("dsStyle", dsStyle)} />
            <ChoiceWarn label={t(a("material"))} testID="gset-ds-material" items={offer.materials.map((m) => ({ key: m, label: t(a(`m.${m}`)) }))} value={ch.ds.material} onChange={(material) => setDs("material", material)} />
            {dsGauges.length ? (
              <ChoiceWarn label={t(a("gauge"))} testID="gset-ds-gauge" items={dsGauges.map((g) => ({ key: g, label: g }))} value={ch.ds.gauge ?? dsGauges[0]!} onChange={(gauge) => setDs("gauge", gauge)} />
            ) : null}
            {MILL_ONLY.has(ch.ds.material) ? null : (
              <Field label={t(a("finish"))} testID="gset-ds-finish">
                <ChoiceChips items={(["painted", "mill"] as const).map((f) => ({ key: f, label: t(a(`f.${f}`)) }))} value={ch.ds.finish} onChange={(finish) => setDs("finish", finish)} />
              </Field>
            )}
            {ch.ds.finish === "painted" ? (
              <Field label={t(a("color"))} testID="gset-ds-color">
                <ChoiceChips items={ch.palette.map((c) => ({ key: c, label: colorLabel(c) }))} value={ch.ds.color ?? ch.palette[0]!} onChange={(color) => setDs("color", color)} />
              </Field>
            ) : null}
            <Field label={t(a("bottom"))} testID="gset-ds-bottom">
              <ChoiceChips items={offer.bottoms.map((b) => ({ key: b, label: t(a(`b.${b}`)) }))} value={ch.ds.bottom} onChange={(bottom) => setDs("bottom", bottom)} />
            </Field>
            {/* #4158: the length a bottom with one takes when it is picked (written into the downspout, seen and changed there) */}
            <Step testID="gset-ds-bottomLen">
              <Stepper label={t(k("dsBottomLen"))} unit="ft" value={ch.ds.bottomLenFt} min={BOTTOM_LEN_FT.min} max={BOTTOM_LEN_FT.max} step={BOTTOM_LEN_FT.step} onChange={(v) => setDs("bottomLenFt", v)} />
            </Step>
            <Field label={t(a("wall"))} testID="gset-ds-wall">
              <ChoiceChips items={WALLS.map((w) => ({ key: w, label: t(a(`w.${w}`)) }))} value={ch.ds.wall} onChange={(wall) => setDs("wall", wall)} />
            </Field>
            <T v="caption" tone="mut">{t(k("byWallHint"), { what: t(a(`sh.${ch.ds.shape}`)) })}</T>
            {WALLS.map((w) => {
              const all = WALL_KITS_BY_WALL[ch.ds.shape][w];
              const kits = all.filter((id) => offer.wallKits.includes(id));
              return (
                <Field key={w} label={t(a(`w.${w}`))} testID={`gset-wall-${w}`}>
                  <ChoiceChips
                    items={(kits.length ? kits : all).map((id) => ({ key: id, label: t(a(`wk.${id}`)) }))}
                    value={ch.wallKitByWall[ch.ds.shape][w]}
                    onChange={(kit) => put(`gset-wall-${w}`, ["wallKitByWall", ch.ds.shape, w], kit)}
                  />
                </Field>
              );
            })}
          </Part>

          <Part title={t(k("rules"))} hint={t(k("rulesHint"))} testID="gset-rules">
            {num("storyFt", t(k("ft")), t(k("r.storyFt")))}
            {num("hangerSpacingIn", t(k("in")), t(k("r.hangerSpacingIn")))}
            <Switch testID="gset-rule-hangerExtra" on={rules.hangerExtra} onChange={(v) => setRule("hangerExtra", v)} label={t(k("r.hangerExtra"))} />
            {/* waste (#1355, founder 14.11: «10 фит запас на каждый вид желоба; значение можно менять»): a switch («без запаса» = 0) and the feet under it while it is on */}
            <Switch testID="gset-rule-wasteOn" on={rules.wasteFt > 0} onChange={(v) => setRule("wasteFt", v ? lastWaste.current : 0)} label={t(k("r.wasteOn"))} />
            {rules.wasteFt > 0 ? (
              <>
                <Step testID="gset-rule-wasteFt">
                  <Stepper label={t(k("r.wasteFt"))} unit={t(k("ft"))} value={rules.wasteFt} min={1} max={RULE_NUMS.wasteFt.max} step={RULE_NUMS.wasteFt.step} onChange={(v) => setRule("wasteFt", v)} />
                </Step>
                <T v="caption" tone="mut">{t(k("r.wasteFtHint"))}</T>
              </>
            ) : (
              <T v="caption" tone="mut">{t(k("r.wasteOff"))}</T>
            )}
            {num("cutCornerOutIn", t(k("in")), t(k("r.cutCornerOutIn")))}
            {num("cutCornerIn", t(k("in")), t(k("r.cutCornerIn")))}
            <Field label={t(k("r.corner"))} testID="gset-rule-corner">
              <ChoiceChips items={CORNER_METHODS.map((m) => ({ key: m, label: t(a(`cm.${m}`)) }))} value={rules.corner} onChange={(m) => setRule("corner", m)} />
            </Field>
            <Field label={t(k("r.seamless"))} testID="gset-rule-seamless">
              <ChoiceChips items={[{ key: "1", label: t(k("r.seamlessYes")) }, { key: "0", label: t(k("r.seamlessNo")) }]} value={rules.seamless ? "1" : "0"} onChange={(v) => setRule("seamless", v === "1")} />
            </Field>
            {/* #4406: the coil blank width of each offered profile × size (inches, the supplier's); empty — the engine says so on the
                measurement (rule 33) and the order has no width; the figures are the company's — none is guessed (#4411) */}
            {rules.seamless ? (
              <Field label={t(k("blank"))} testID="gset-blank">
                <T v="caption" tone="mut">{t(k("blankHint"))}</T>
                {offer.profiles.flatMap((p) => offer.sizes[p].map((sz) => (
                  <BlankField key={`${p}.${sz}`} pair={{ profile: p, size: sz }} own={rules.coilBlankIn} label={`${t(a(`p.${p}`))} ${inch(sz)}`}
                    onSave={(w) => put(`gset-blank-${p}-${sz}`, ["rules", "coilBlankIn", `${p}.${sz}`], w)} />
                )))}
              </Field>
            ) : null}
            {/* #4305 (founder 13.12: «splash guard делаем из катушки — 2,5 фута на штуку; кто-то покупает готовый»): only the supplier's order
                changes — the client's estimate has the splash guard as a piece with its price either way */}
            <Field label={t(k("splash"))} testID="gset-rule-splashCoil">
              <ChoiceChips items={[{ key: "1", label: t(k("splashCoil")) }, { key: "0", label: t(k("splashBought")) }]} value={rules.splashCoil ? "1" : "0"} onChange={(v) => setRule("splashCoil", v === "1")} />
            </Field>
            {rules.splashCoil ? num("splashCoilIn", t(k("in")), t(k("splashIn"))) : null}
            <T v="caption" tone="mut">{t(k("splashHint"))}</T>
            {num("runPerDsFt", t(k("ft")), t(k("r.runPerDsFt")))}
            {num("expansionFt", t(k("ft")), t(k("r.expansionFt")))}
            <Switch testID="gset-rule-expansionPart" on={rules.expansionPart} onChange={(v) => setRule("expansionPart", v)} label={t(k("r.expansionPart"))} />
            <Field label={t(k("r.dsStickFt"))} testID="gset-rule-dsStickFt">
              <ChoiceChips items={STICK_FT.map((n) => ({ key: String(n), label: `${n} ${t(k("ft"))}` }))} value={String(rules.dsStickFt)} onChange={(v) => setRule("dsStickFt", Number(v))} />
            </Field>
            <Switch testID="gset-rule-dsShareOffcuts" on={rules.dsShareOffcuts} onChange={(v) => setRule("dsShareOffcuts", v)} label={t(k("r.dsShareOffcuts"))} />
            {num("dsExtensionIn", t(k("in")), t(k("r.dsExtensionIn")))}
            <Switch testID="gset-rule-dsAuto" on={rules.dsAuto} onChange={(v) => setRule("dsAuto", v)} label={t(k("r.dsAuto"))} />
            <Switch testID="gset-rule-askNew" on={rules.askNew} onChange={(v) => setRule("askNew", v)} label={t(k("r.askNew"))} />
            {num("dsEdgeIn", t(k("in")), t(k("r.dsEdgeIn")))}
            <Field label={t(k("r.rainBasis"))} testID="gset-rule-rainBasis">
              <ChoiceChips items={(["smacna", "code"] as const).map((b) => ({ key: b, label: t(k(`r.rain.${b}`)) }))} value={rules.rainBasis} onChange={(b) => setRule("rainBasis", b)} />
              <T v="caption" tone="mut">{t(k("r.rainHint"))}</T>
            </Field>
          </Part>

          <Part title={t(k("use"))} hint={t(k("useHint"))} testID="gset-use">
            {JOINT_KINDS.map((j) => (
              <Field key={j} label={t(k(`j.${j}`))} testID={`gset-joint-${j}`}>
                <Stepper label={t(k("u.rivets"))} value={use.joints[j].rivets} min={USE_NUMS.rivets.min} max={USE_NUMS.rivets.max} onChange={(v) => put(`gset-joint-${j}`, ["use", "joints", j, "rivets"], v)} />
                <Stepper label={t(k("u.sealant"))} value={use.joints[j].sealant} min={USE_NUMS.sealant.min} max={USE_NUMS.sealant.max} onChange={(v) => put(`gset-joint-${j}`, ["use", "joints", j, "sealant"], v)} />
              </Field>
            ))}
            <Step testID="gset-use-pointsPerTube">
              <Stepper label={t(k("u.pointsPerTube"))} value={use.pointsPerTube} min={USE_NUMS.pointsPerTube.min} max={USE_NUMS.pointsPerTube.max} onChange={(v) => put("gset-use-pointsPerTube", ["use", "pointsPerTube"], v)} />
            </Step>
            <Step testID="gset-use-solder">
              <Stepper label={t(k("u.solder"))} value={use.solderPointsPerLb} min={USE_NUMS.solderPointsPerLb.min} max={USE_NUMS.solderPointsPerLb.max} onChange={(v) => put("gset-use-solder", ["use", "solderPointsPerLb"], v)} />
            </Step>
            <Switch testID="gset-use-paint" on={use.touchUpPaint} onChange={(v) => put("gset-use-paint", ["use", "touchUpPaint"], v)} label={t(k("u.paint"))} />
            <Field label={t(k("u.dsJoin"))} testID="gset-use-dsJoin">
              <ChoiceChips items={(["rivet", "screw"] as const).map((x) => ({ key: x, label: t(k(`u.join.${x}`)) }))} value={use.dsJoin} onChange={(x) => put("gset-use-dsJoin", ["use", "dsJoin"], x)} />
            </Field>
            {/* #4334 (the founder 13.12): on screws — how many a downspout takes; the joints' fasteners in the client's estimate */}
            {use.dsJoin === "screw" ? (
              <Step testID="gset-use-dsScrewsPerDs">
                <Stepper label={t(k("u.dsScrewsPerDs"))} value={use.dsScrewsPerDs} min={USE_NUMS.dsScrewsPerDs.min} max={USE_NUMS.dsScrewsPerDs.max} onChange={(v) => put("gset-use-dsScrewsPerDs", ["use", "dsScrewsPerDs"], v)} />
              </Step>
            ) : null}
            <Switch testID="gset-use-joinInEstimate" on={use.joinInEstimate} onChange={(v) => put("gset-use-joinInEstimate", ["use", "joinInEstimate"], v)} label={t(k("u.joinInEstimate"))} />
            <Switch testID="gset-use-sealantColor" on={use.sealantByColor} onChange={(v) => put("gset-use-sealantColor", ["use", "sealantByColor"], v)} label={t(k("u.sealantColor"))} />
            {use.sealantByColor ? <T v="caption" tone="mut">{t(k("u.rebindHint"))}</T> : null}
            {/* spec П18.15: the supplier's fasteners — sizes only, never a brand; defaults «проверить» */}
            <Field label={t(k("u.woodScrew"))} testID="gset-use-woodScrew">
              <ChoiceChips items={WOOD_SCREWS.map((x) => ({ key: x, label: t(k(`u.screw.${SCREW_KEY[x]}`)) }))} value={use.woodScrew} onChange={(x) => put("gset-use-woodScrew", ["use", "woodScrew"], x)} />
            </Field>
            <Switch testID="gset-use-washer" on={use.washer} onChange={(v) => put("gset-use-washer", ["use", "washer"], v)} label={t(k("u.washer"))} />
            <Field label={t(k("u.anchor"))} testID="gset-use-anchor">
              <ChoiceChips items={ANCHORS.map((x) => ({ key: x, label: t(k(`u.anchor.${ANCHOR_KEY[x]}`)) }))} value={use.anchor} onChange={(x) => put("gset-use-anchor", ["use", "anchor"], x)} />
            </Field>
            {/* #4335 (the founder 13.12: «шурупы тоже в смету, клиент пусть видит»): the downspout's wall screws and anchors in the estimate */}
            <Switch testID="gset-use-wallInEstimate" on={use.wallInEstimate} onChange={(v) => put("gset-use-wallInEstimate", ["use", "wallInEstimate"], v)} label={t(k("u.wallInEstimate"))} />
            {/* #4338 (the founder 13.12: the full list of materials in the estimate and the invoice): the «Materials» appendix, on by default */}
            <Switch testID="gset-use-appendixEstimate" on={use.appendixEstimate} onChange={(v) => put("gset-use-appendixEstimate", ["use", "appendixEstimate"], v)} label={t("mod.gutters.docAppx.set.estimate")} />
            <Switch testID="gset-use-appendixInvoice" on={use.appendixInvoice} onChange={(v) => put("gset-use-appendixInvoice", ["use", "appendixInvoice"], v)} label={t("mod.gutters.docAppx.set.invoice")} />
            <T v="caption" tone="mut">{t("mod.gutters.docAppx.set.hint")}</T>
            <Switch testID="gset-use-spikeBySize" on={use.spikeBySize} onChange={(v) => put("gset-use-spikeBySize", ["use", "spikeBySize"], v)} label={t(k("u.spikeBySize"))} />
            {use.spikeBySize && SPIKE_SIZES.map((sz) => (
              <Field key={sz} label={t(k("u.spike"), { size: inch(sz) })} testID={`gset-use-spike-${sz}`}>
                <ChoiceChips items={SPIKE_LENGTHS.map((x) => ({ key: x, label: inch(x) }))} value={use.spikeLenIn[sz]!} onChange={(x) => put(`gset-use-spike-${sz}`, ["use", "spikeLenIn", sz], x)} />
              </Field>
            ))}
            <T v="caption" tone="mut">{t(k("u.fastenersHint"))}</T>
          </Part>

          {/* spec 73 §4.4: guards and tear-off — the kinds as rows «›» (DS §7.5), each kind's window; the defaults of a new gutter */}
          <Part title={t(k("guards"))} hint={t(k("guardsHint"))} testID="gset-guards">
            <SelectField testID="gset-guards-new" label={t(k("g.forNew"))} value={use.guardNew}
              items={[{ key: "none", label: t(k("g.none")), top: true }, ...offered.map((g) => ({ key: g, label: t(k(`g.${g}`)) }))]}
              onChange={(g) => put("gset-guards-new", ["use", "guardNew"], g)} />
            <FieldWarn at="gset-guards-new" />
            <SelectField testID="gset-guards-work" label={t(k("g.workNew"))} value={use.workNew}
              items={(["new", "replace"] as const).map((w) => ({ key: w, label: t(k(`w.${w}`)) }))}
              onChange={(w) => put("gset-guards-work", ["use", "workNew"], w)} />
            <FieldWarn at="gset-guards-work" />
            <Switch testID="gset-guards-haul" on={use.haulLine} onChange={(v) => put("gset-guards-haul", ["use", "haulLine"], v)} label={t(k("g.haul"))} />
            {use.haulLine ? null : <T v="caption" tone="mut">{t(k("g.haulOff"))}</T>}
            <Switch testID="gset-guards-ask" on={use.askTearOff} onChange={(v) => put("gset-guards-ask", ["use", "askTearOff"], v)} label={t(k("g.ask"))} />
            <ListGroup>
              {GUARD_KINDS.map((g) => (
                <GroupRow key={g} compact chevron title={t(k(`g.${g}`))} testID={`gset-guard-${g}`}
                  subtitle={!offered.includes(g) ? t(k("g.offOne"))
                    : [use.guardScrews[g]! > 0 ? t(k("g.kindLine"), { piece: use.guardPieceFt[g]!, screws: use.guardScrews[g]! }) : t(k("g.kindLineNo"), { piece: use.guardPieceFt[g]! }), ...(use.guardNew === g ? [t(k("g.isNew"))] : [])].join(" · ")}
                  onPress={() => setGuardOpen(g)} />
              ))}
            </ListGroup>
          </Part>
          <Sheet visible={!!guardOpen} onClose={() => setGuardOpen(null)} title={guardOpen ? t(k(`g.${guardOpen}`)) : ""}>
            {guardOpen ? (
              <View style={{ gap: space[3] }} testID="gset-guard-sheet">
                <ReadOnly value={ro}>
                  <Switch testID="gset-guard-on" on={offered.includes(guardOpen)} label={t(k("g.on"))}
                    onChange={(v) => {
                      const off = v ? use.guardOff.filter((x) => x !== guardOpen) : [...use.guardOff, guardOpen];
                      if (!v && offered.length <= 1) return setWarn({ at: "gset-guard-on", text: t(k("keepOne")) });
                      put("gset-guard-on", ["use", "guardOff"], off);
                      // the kind new gutters get goes off: they get none from now on — said, not silently (crm review №1)
                      if (!v && use.guardNew === guardOpen) setWarn({ at: "gset-guard-on", text: t(k("g.newGoesNone")) });
                    }} />
                  <Step testID="gset-guard-piece">
                    <Stepper label={t(k("g.piece"))} unit={t(k("ft"))} value={use.guardPieceFt[guardOpen]!} min={USE_NUMS.guardPieceFt.min} max={USE_NUMS.guardPieceFt.max} onChange={(v) => put("gset-guard-piece", ["use", "guardPieceFt", guardOpen], v)} />
                  </Step>
                  <Step testID="gset-guard-screws">
                    <Stepper label={t(k("g.screws"))} value={use.guardScrews[guardOpen]!} min={USE_NUMS.guardScrews.min} max={USE_NUMS.guardScrews.max} onChange={(v) => put("gset-guard-screws", ["use", "guardScrews", guardOpen], v)} />
                  </Step>
                </ReadOnly>
              </View>
            ) : null}
          </Sheet>

          {/* #1092: one format for every length — the drawing, the review, the documents, the parts */}
          <Part title={t(k("len"))} hint={t(k("lenHint"))} testID="gset-len">
            <ChoiceWarn label={t(k("lenFormat"))} testID="gset-len-format" items={LEN_FORMATS.map((f) => ({ key: f, label: t(k(`lenf.${f}`)) }))} value={ch.lenFormat} onChange={(f) => put("gset-len-format", ["lenFormat"], f)} />
            <View testID="gset-len-sample"><T v="caption" tone="mut">{t(k("lenSample"), { len: fmtLen(LEN_SAMPLE_IN, ch.lenFormat) })}</T></View>
          </Part>

          {/* #932 (founder 11.11): where the roof's overhang is set */}
          <Part title={t(k("house"))} hint={t(k("houseHint"))} testID="gset-house">
            <ChoiceWarn label={t(k("roofOverhang"))} testID="gset-roof-overhang" items={OVERHANG_FT.map((n) => ({ key: String(n), label: fmtLen(n * 12, ch.lenFormat) }))} value={String(ch.roofOverhangFt)} onChange={(v) => put("gset-roof-overhang", ["roofOverhangFt"], Number(v))} />
            <T v="caption" tone="mut">{t(k("roofOverhangHint"), { def: fmtLen(DEFAULT_OVERHANG_FT * 12, ch.lenFormat) })}</T>
          </Part>
        </ReadOnly>
      </View>
    </Screen>
    </WarnCtx.Provider>
  );
}
