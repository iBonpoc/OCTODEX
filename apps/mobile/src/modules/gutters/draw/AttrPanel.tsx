/**
 * The attribute panel of the canvas (docs/specs/33-gutters-screens.md П21.8 M5c): what the picked run or downspout
 * is made of. One component: on 390 it sits in the core's Sheet, on 820/1280 it is the column on the right of the
 * canvas. Every choice is one edit of the drawing at once (the canvas's «Назад» takes it back, saved 1 s later) —
 * no «Save» button, like the storey. The length: the length window's body (`LengthBody.tsx`, #3913) — a length by hand → confidence `taped`.
 * A colour is its name with its sample in the one colour field (DS §9б.6, rule 2 3rd exception). The lists are what the company installs and its palette (settings, M7b);
 * an element's own value the company no longer offers stays as one more chip «нет в списке» (spec 33 П22.2 №7).
 */
import { FieldRow } from "@/ui/pairs";
import { ButtonPair } from "@/ui/pairs";
import { sizeText } from "../sizeText";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { component, space } from "@octo/design-tokens";
import type { DictKey } from "@/i18n";
import { useI18n } from "@/i18n";
import { StatusChip, Stepper, TextField } from "@/ui/controls";
import { Collapsible } from "@/ui/collapsible";
import type { PickerItem } from "@/ui/pickerSheet";
import { SelectField } from "@/ui/selectField";
import { outletKey, outletOptions, outletPatch } from "./outletPick";
import { ColorField } from "@/ui/colorField";
import { ToggleRow } from "@/ui/toggleRow";
import { OptionTiles } from "@/ui/optionTile";
import { T, type IconKey } from "@/ui/primitives";
import { HelpButton, useSheetClose, type SheetHelp } from "@/ui/overlays";
import { goesUp, guardScope, oldScope, partStart, type GuardScope, type OldScope } from "../canvas/workScope";
import { ListRow, RowView } from "@/ui/surfaces";
import { ActionRow } from "@/ui/multiValueField";
import { COLORS, ELBOW_STYLES, PROFILE_ICON, SIZES_BY_PROFILE, DS_SIZES, DS_HEADS, DS_KINDS, dsKindPatch, dsKindsFor, DS_CHAIN, dsChosen, dsKindOf, dsKindOfDs, type DsKindKey, smallerSizes, boughtElbowCounts, siteBends, dsStoryPatch, type ElbowRules, dsStoryShown, OFFSETS_IN, hangerKitsFor, MILL_ONLY, MOUNTS, withCurrent, DS_STRAPS, strapOf, type DsAttrs, type RunAttrs } from "../canvas/attrs";
import { dsOpen, runOpen } from "../canvas/undecided";
import { BOTTOM_HAS_LEN, bottomLenFt, bottomPicked, MODULE_CHOICES, type Choices } from "../settings";
import { colorChoices, isBare } from "./colorChoices";
import { dsMoreSet, dsRareShown } from "./attrShown";
import { holdForOwnBad, markOwnBad } from "./ownBad";
import { dsOwnFt } from "./dsOwnFt";
import { readOwnDsSize, readOwnRunSize } from "../canvas/ownSize";
import { ColumnLength } from "./LengthBody";
import { DENOM, fmtLen, type LenFormat, type LenUnit } from "../canvas/format";
import { storyOf } from "../canvas/scene";
import { FACADES, facadeKey, isFacade, type Facade } from "./facade";
import { dsLengthLine } from "../canvas/dsLength";
import { resolveGutterRules, type GutterProfile, type GutterRulesOverride } from "@octo/estimating-engine";
import { ELBOW_ANGLES, offsetRest, offsetRow, offsetsPatch, offsetStylesOf, rectElbowAngle, rectElbowPatch, roundElbow, roundElbowPatch, roundElbowRest, type OffsetStyle } from "../canvas/fittingRows";
import { drawnLengthIn, guardInches, runLengthIn, type CornerChoice, type DrawnDownspout, type DrawnRun, type FoundCorner } from "../geometry";

const k = (s: string) => `mod.gutters.attr.${s}` as DictKey;
const inch = (s: string) => `${s}″`;
const dsSize = sizeText; // one format everywhere (#1916)
/** «3,810 mm · 12′ 6″»: the company's format, and feet and inches beside it when the format is another */
const lineLenText = (inches: number, fmt: LenFormat) => (fmt === "ftin" ? fmtLen(inches, "ftin") : `${fmtLen(inches, fmt)} · ${fmtLen(inches, "ftin")}`);
const elbow = (s: string) => (/^\d+$/.test(s) ? `${s}°` : s);

/** a colour: the module's own words are translated; the company's palette names are its supplier's words (data) */
export function useColorLabel() {
  const { t } = useI18n();
  return (c: string) => ((COLORS as readonly string[]).includes(c) ? t(k(`c.${c}`)) : c);
}

/**
 * One value of the window (DS §9б, #2412 круг 4.3): the label over the field (one window — one kind of field), «⌄» opens
 * the menu at the field, «›» the list — the parts of the supplier's chart, whose long names are told apart by sight
 * (`list`). «Ничего» and the like — `top`, their own group first. An element's own value the company no longer offers
 * stays, marked by a word (not by colour, rule 2).
 */
function Choice<K extends string>({ label, testID, items, value, onChange, offered, list, placeholder }: { label: string; testID: string; items: PickerItem<K>[]; value: K | undefined; onChange: (v: K) => void; offered?: readonly string[]; list?: boolean; /** #5314: not chosen — no value, these words in its place */ placeholder?: string }) {
  const { t } = useI18n();
  const off = (it: PickerItem<K>) => (offered && !it.top && !offered.includes(it.key) ? { ...it, label: `${it.label} · ${t(k("notOffered"))}` } : it);
  return <SelectField labelOnBorder list={list} label={label} testID={testID} items={items.map(off)} value={value} placeholder={placeholder} onChange={onChange} />;
}

/**
 * #4419: the side of the house this gutter hangs on — the sheet names its part by it (draw/facade.ts). «Не указана» first, a word
 * (DS §9б.5); one gutter only — a contour often turns a corner of the house (design + crm review #4419). Saved at once, as the storey.
 */
function FacadePick({ a, set }: { a: RunAttrs; set: (p: Partial<RunAttrs>) => void }) {
  const { t } = useI18n();
  const items: PickerItem<Facade | "none">[] = [{ key: "none", label: t("mod.gutters.side.none"), top: true }, ...FACADES.map((f) => ({ key: f, label: t(facadeKey(f)) }))];
  return <Choice label={t("mod.gutters.side.label")} testID="attr-facade" items={items} value={isFacade(a.facade) ? a.facade : "none"} onChange={(v) => set({ facade: v === "none" ? undefined : v })} />;
}

/** the window's title in the side column, «?» right after it (DS Б7); on the phone both are the sheet's head */
function WinTitle({ title, help }: { title: string; help?: SheetHelp }) {
  return (
    <RowView style={{ alignItems: "center", gap: space[2] }}>
      <View testID="attr-title" style={{ flexShrink: 1 }}><T v="heading" w="semibold">{title}</T></View>
      {help ? <HelpButton title={title} text={typeof help.body === "string" ? help.body : undefined} to={help.to} testID="attr-help" /> : null}
    </RowView>
  );
}

/**
 * «Демонтаж» and «Guard» of a gutter (#5550, the founder 30.12.2026: «нажимаешь — и появляется селектор»): two fields of the window's one kind, under them in words what
 * the answer does. A gutter comes off whole («от угла до угла»); a guard may lie on a part of it — then its feet are asked.
 */
function OldAndGuard({ run, runs, began, onOld, onGuard, fmt }: { run: DrawnRun; runs: readonly DrawnRun[]; /** this gutter before the window's first edit */ began: DrawnRun; onOld: (to: OldScope) => void; onGuard: (to: GuardScope, inches?: number) => void; fmt: LenFormat }) {
  const { t } = useI18n();
  const old = oldScope(run), guard = guardScope(run), up = runs.filter(goesUp), len = fmtLen(runLengthIn(run), fmt);
  const others = (on: (r: DrawnRun) => boolean) => up.filter((r) => r.id !== run.id && on(r)).length;
  const oldElse = others((r) => oldScope(r) !== "none"), guardElse = others((r) => guardScope(r) !== "none");
  // the window began with «Весь дом»: the rest of the house loses it; answered in this window — the rest gets back what it had (canvas/workScope.ts)
  const wasOld = oldScope(began) === "all", wasGuard = guardScope(began) === "all";
  const oldKey = old === "run" && wasOld ? "left" : old === "all" && !wasOld ? "now" : old === "none" && oldElse ? "else" : old;
  const guardKey = (guard === "run" || guard === "part") && wasGuard ? "left" : guard === "all" && !wasGuard ? "now" : guard === "none" && guardElse ? "else" : guard;
  const name = (s: GuardScope) => t(`mod.gutters.tg.${s}`);
  const items = <K extends GuardScope>(keys: readonly K[]) => keys.map((key) => ({ key, label: name(key), top: key === "none" }));
  return (
    <View testID="attr-work" style={{ gap: space[2] }}>
      <FieldRow>
        <Choice label={t("mod.gutters.tg.old")} testID="attr-tearoff" items={items(["none", "run", "all"] as const)} value={old} onChange={onOld} />
        <Choice label={t("mod.gutters.tg.guard")} testID="attr-guard" items={items(["none", "run", "part", "all"] as const)} value={guard} onChange={(to) => onGuard(to)} />
      </FieldRow>
      <View style={{ gap: space[1] }}>
        <View testID="attr-tearoff-hint"><T v="caption" tone="mut">{t(`mod.gutters.tg.oldHint.${oldKey}`, { n: old === "none" ? oldElse : up.length })}</T></View>
        <View testID="attr-guard-hint"><T v="caption" tone="mut">{t(`mod.gutters.tg.guardHint.${guardKey}`, { n: guard === "none" ? guardElse : up.length, len, part: fmtLen(guardInches(run) ?? 0, fmt) })}</T></View>
      </View>
      {guard === "part" ? <GuardLen key={run.id} run={run} onGuard={onGuard} /> : null}
    </View>
  );
}

/** the feet of a guard on a part of the gutter, «из 30′»: read at once; more than the gutter or none goes in nowhere, said when the field is left (#3090 п.7) */
function GuardLen({ run, onGuard }: { run: DrawnRun; onGuard: (to: GuardScope, inches?: number) => void }) {
  const { t } = useI18n();
  const max = runLengthIn(run), ft = (x: number) => String(Math.round((x / 12) * 10) / 10);
  const [min] = useState(() => Math.min(12, max, guardInches(run) || 12)); // from a foot — an older drawing's shorter one stays good
  const [text, setText] = useState(ft(guardInches(run) ?? partStart(run)));
  const [bad, setBad] = useState(false);
  const read = (v: string) => { const n = Math.round(Number(v.replace(",", ".")) * 12); return v.trim() && Number.isFinite(n) && n >= Math.floor(min) && n <= Math.ceil(max) ? Math.min(n, max) : null; };
  useOwnBad("attr-guard-len", read(text) === null, () => setBad(true));
  return (
    <View style={{ gap: space[1] }}>
      <View testID="attr-guard-len">
        <TextField type="number" required value={text} suffix={t("mod.gutters.tg.partOf", { len: ft(max) })} label={t("mod.gutters.tg.partLen")} onChangeText={(v) => { setText(v); const n = read(v); if (n !== null) { setBad(false); onGuard("part", n); } }} onBlurText={() => setBad(read(text) === null)} />
      </View>
      {bad ? <View testID="attr-guard-len-bad"><StatusChip status="warn" label={t("mod.gutters.tg.partBad", { from: ft(min), to: ft(max) })} soft /></View> : null}
    </View>
  );
}

/** «Демонтаж» of a downspout (#5550): the old one comes off with the old gutter; «Нет» keeps it — by hand, so it stays when more is put on the gutter */
function DsOld({ ds, run, onOld }: { ds: DrawnDownspout; run?: RunAttrs; onOld?: (yes: boolean) => void }) {
  const { t } = useI18n();
  if (!onOld || ds.install === false || run?.install === false) return null;
  const on = !!ds.tearOff, off = !!run?.tearOff;
  return (
    <View style={{ gap: space[1] }}>
      <Choice label={t("mod.gutters.tg.old")} testID="attr-ds-tearoff" items={[{ key: "no" as const, label: t("mod.gutters.tg.none"), top: true }, { key: "yes" as const, label: t("mod.gutters.tg.yes") }]} value={on ? "yes" : "no"} onChange={(v) => onOld(v === "yes")} />
      <View testID="attr-ds-tearoff-hint"><T v="caption" tone="mut">{t(`mod.gutters.tg.dsHint.${on ? "yes" : "no"}${off ? "With" : ""}`)}</T></View>
    </View>
  );
}

/** what left and right are counted from (design review #4419 №1: «Gutter end · L / R» of the same window is another thing) */
function FacadeHint() {
  const { t } = useI18n();
  return <View testID="attr-facade-hint"><T v="caption" tone="mut">{t("mod.gutters.side.hint")}</T></View>;
}

/**
 * A value picked by sight (founder 27.11, #2980 / #2986: «должен быть не селектор, это должны быть иконки»): the label over a
 * row of tiles, an icon over the name each (DS §9 А2б, the places of the list). The tiles are `<testID>-<key>`.
 */
/** a «Свой» field whose text is no value tells the window: «Сохранить» then holds it and shows the warning (#3090, `ownBad.ts`) */
function useOwnBad(id: string, isBad: boolean, reveal: () => void) {
  useEffect(() => {
    markOwnBad(id, isBad ? reveal : null);
    return () => markOwnBad(id, null);
  }, [id, isBad]); // eslint-disable-line react-hooks/exhaustive-deps -- reveal only sets a flag
}

function Tiles<K extends string>({ label, testID, items, more, moreLabel, value, onChange }: { label: string; testID: string; items: { key: K; label: string; icon: React.ComponentProps<typeof OptionTiles>["items"][number]["icon"] }[]; /** a second row of the same choice (DS §А2б, #495 а) */ more?: { key: K; label: string; icon: React.ComponentProps<typeof OptionTiles>["items"][number]["icon"] }[]; /** the words over it (долги #4607) */ moreLabel?: string; value: K | null; onChange: (v: K) => void }) {
  return (
    <View style={{ gap: space[1] }}>
      <T v="caption" tone="mut" numberOfLines={1}>{label}</T>
      <OptionTiles picture label={label} testID={testID} items={items} {...(more?.length ? { more, ...(moreLabel ? { moreLabel } : {}) } : {})} value={value} onChange={onChange} />
    </View>
  );
}

/** the gutter's profile. #5538: four stand in the row; a fifth — a drawn gutter's own «Euro», offered to no one — takes a row of its own
 *  under them (DS §А2б, the second row), so «Traditional Box» is never broken inside a word */
function ProfileTiles({ items, value, onChange }: { items: readonly GutterProfile[]; value: GutterProfile | null; onChange: (v: GutterProfile) => void }) {
  const { t } = useI18n();
  const tiles = items.map((p) => ({ key: p, label: t(k(`p.${p}`)), icon: PROFILE_ICON[p] }));
  return <Tiles label={t(k("profile"))} testID="attr-profile" items={tiles.slice(0, 4)} more={tiles.slice(4)} value={value} onChange={onChange} />;
}

/**
 * The colour (founder 09.11): one choice — «Без покраски» is one of them (no separate painted / bare buttons: a colour
 * picked is painted). A downspout also has «Как у gutter» — its gutter's colour, the default, and it follows the gutter.
 * Copper and zinc are bare only. «Как у gutter» and «Без покраски» — their own group first (DS §9б.6).
 */
function ColorPick<A extends { material: string; finish?: "mill" | "painted"; color?: string }>({ a, set, ch, run, own }: { /** #5314: new downspouts — a colour of their own was picked (else «Как у gutter»); a drawn one: by its colour */ own?: boolean; a: A; set: (p: Partial<A>) => void; ch: Choices; run?: { finish?: "mill" | "painted"; color?: string; material: string } }) {
  const { t } = useI18n();
  const colorLabel = useColorLabel();
  if (MILL_ONLY.has(a.material)) return null;
  // one colour field for a gutter and a downspout (DS §9б.6, founder 23.11 05:25 «цвет — тот же селектор, что у gutter»)
  const { value: same, colors } = colorChoices(a, ch.palette, { asRun: (c) => t(k("colorAsRun"), { c }), mill: t(k("f.mill")), notOffered: t(k("notOffered")), color: colorLabel }, run);
  // #5314: not chosen — the working colour is not shown as the choice
  const open = runOpen(a as { tbd?: string }).includes("color");
  const value = own && same === "@run" ? (isBare(a) ? "@mill" : a.color!) : same;
  return (
    <ColorField labelOnBorder label={t(k("color"))} testID="attr-color" colors={colors} value={open ? null : value} placeholder={t("mod.gutters.open.sheetTitle")} onChange={(v) => {
      if (v === "@run" && run) set({ ...(own === undefined ? {} : { chosen: "@run" }), ...((run.finish ?? (run.color ? "painted" : "mill")) === "mill" ? { finish: "mill" } : { finish: "painted", color: run.color }) } as unknown as Partial<A>);
      else if (v === "@mill") set({ finish: "mill" } as Partial<A>);
      else set({ finish: "painted", color: v } as Partial<A>);
    }} />
  );
}

/** material → gauge, shared by runs and downspouts (the colour is its own field) */
function Stock<A extends { material: string; gauge?: string }>({ a, set, ch }: { a: A; set: (p: Partial<A>) => void; ch: Choices }) {
  const { t } = useI18n();
  const materials = withCurrent(ch.offer.materials, a.material);
  const gauges = withCurrent(ch.offer.gauges[a.material] ?? [], a.gauge);
  return (
    <FieldRow>
      <Choice label={t(k("material"))} testID="attr-material" offered={ch.offer.materials} items={materials.map((m) => ({ key: m, label: t(k(`m.${m}`)) }))} value={a.material} onChange={(material) => set({ material } as Partial<A>)} />
      {gauges.length ? <Choice label={t(k("gauge"))} testID="attr-gauge" offered={ch.offer.gauges[a.material]} items={gauges.map((g) => ({ key: g, label: g }))} value={a.gauge ?? gauges[0]!} onChange={(gauge) => set({ gauge } as Partial<A>)} /> : null}
    </FieldRow>
  );
}

/** a corner of the picked run and how it is made (M7c): stored on the run, else the company's default */
export interface RunCorner { found: FoundCorner; method: CornerChoice["method"]; own: boolean; /** the company's method */ def: CornerChoice["method"] }

/** spec 72 §4 (#3300): the way a corner is made, in the corner's own window (one place for a property) — «Как у компании» or its own */
export function CornerMethodPick({ c, onCorner }: { c: RunCorner; onCorner: (f: FoundCorner, m: CornerChoice["method"] | null) => void }) {
  const { t } = useI18n();
  return (
    <Choice
      testID="corner-method"
      label={t(k("cornerMethod"))}
      items={[{ key: "default" as const, label: t(k("cmDefault"), { m: t(k(`cm.${c.def}`)) }), top: true }, ...(["cut", "strip", "prefab"] as const).map((m) => ({ key: m, label: t(k(`cm.${m}`)) }))]}
      value={c.own ? c.method : "default"}
      onChange={(m) => onCorner(c.found, m === "default" ? null : m)}
    />
  );
}


/**
 * «Ещё» (П20.9, DS `Collapsible`): what is changed seldom; open by itself when `open0` (a rare field is set), shut again
 * for the next element. The wrapper says which it is — `attr-more` shut, `attr-more-open` open (the e2e read it).
 */
function More({ open0, id, label, children }: { open0: boolean; id: string; label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(open0);
  useEffect(() => setOpen(open0), [id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View testID={open ? "attr-more-open" : "attr-more"}>
      <Collapsible title={label} open={open} onToggle={setOpen} testID="attr-more-toggle">
        <View style={{ gap: space[4] }}>{children}</View>
      </Collapsible>
    </View>
  );
}

/**
 * The gutter's window (#2412 круг 4.3): the length; Размер · Этаж in one row, the colour on its own line (its whole name, design-review G1 PR2); the profile; «Ещё» — the hanger
 * (a list: the parts of the chart), material, gauge, the roof edge, the corners. The same on 390 (the sheet) and in the
 * side column.
 */
export function RunAttrsView({
  run, onAttrs, onLength, ch = MODULE_CHOICES, forNew, title, lenUnit, onLenUnit, onKind, no, ends, onFlip, scope, fix, runs, began, onOld, onGuard, help, photoLen,
}: { /** the gutter's length when the one by hand is taken off (LengthBody.tsx) */ photoLen?: number; /** #5550: the drawing's gutters — how many more have it; the answers of «Демонтаж» and «Guard» */ runs?: readonly DrawnRun[]; began?: DrawnRun; onOld?: (to: OldScope) => void; onGuard?: (to: GuardScope, inches?: number) => void; /** «?» beside the column's title */ help?: SheetHelp; /** #5546: the line short of water's way out — «Поставить downspout» / «Передвинуть downspout», done at once by the owner */ fix?: { label: string; icon: IconKey; onPress: () => void }; /** #5546: «Повернуть лицевую сторону» — done at once by the owner (the window closes, the toast «Вернуть») */ onFlip?: () => void; /** #4793 (founder 20.12): «Только этот gutter, не весь чертёж» — under the line of which gutter it is, one block */ scope?: string; /** #4100: the rows «Gutter end · L/R ›» of the free ends (draw/endRows.ts); their press closes this window first on the phone */ ends?: { end: 0 | 1; label: string; onPress: () => void }[]; /** #4159: the gutter's number (canvas/partNo.ts) — said in the line under the title, «Gutter № 2 · 23′ 11″» */ no?: number; /** #4154 (founder 10.12): a drawn line — the profile and size are not in sight; «Сменить вид ›» opens their page (`RunKindPage`) */ onKind?: () => void; /** #3919, #3913: the unit picked on this canvas — the length here and in the length window share it */ lenUnit?: LenUnit | null; onLenUnit?: (u: LenUnit) => void; /** spec 72 (#3300): the window's title in the side column (820/1280); on the phone it is the sheet's head — then none here */ title?: string; run: DrawnRun; onAttrs: (p: Partial<RunAttrs>) => void; onLength: (lengthIn: number | null) => void; ch?: Choices; /** «Новые желоба» of this drawing (#1563 PR B): no length, story, corners — the same rows otherwise */ forNew?: boolean; }) {
  const { t } = useI18n();
  const a = run.attrs;
  const profiles = withCurrent(ch.offer.profiles, a.profile);
  const sizes = withCurrent(ch.offer.sizes[a.profile] ?? [], a.size);
  const kits = withCurrent(hangerKitsFor(a.profile, ch), a.hanger);
  return (
    <>
      {/* «Новые gutter»: its title, the line under it and «Как в настройках компании» are the owner's (DrawScreen) */}
      {title ? <WinTitle title={title} help={help} /> : null}
      {/* the length of the line in the company's format (and in feet when it is another): the window's title no longer carries it (v43: «линия · 3,810 мм · 12′ 6″») */}
      {forNew ? null : (
        <View style={{ gap: space[1] }}>
          <View testID="attr-line-len"><T v="caption" tone="mut">{t(no && isFacade(a.facade) ? "mod.gutters.side.lineNo" : no ? k("lineNo") : k("lineLen"), { n: no ?? 0, side: isFacade(a.facade) ? t(facadeKey(a.facade)) : "", len: lineLenText(run.lengthIn ?? drawnLengthIn(run), ch.lenFormat) })}</T></View>
          {scope ? <View testID="attr-only-this"><T v="caption" tone="mut">{scope}</T></View> : null}
        </View>
      )}
      {forNew ? null : <ColumnLength run={run} photoLen={photoLen} onLength={onLength} fmt={ch.lenFormat} unit={lenUnit} onUnit={onLenUnit} />}
      {fix ? <ActionRow testID="attr-ds-load" icon={fix.icon} label={fix.label} onPress={fix.onPress} /> : null}
      {/* the profile by its cross-section (#2986): tiles, the names of the supplier's chart; first —
          the sizes offered follow it, and under «Размер» it fell under the window's buttons (crm + design review #3007) */}
      {onKind && !forNew ? (
        <>
          {/* #4154 (founder 10.12: «я должен разворачивать свойства, если я хочу заменить тип гаттерса… одного»): the kind is the
              window's title (#4155); what is changed on site comes first — the storey, the colour; the kind — a page behind «Сменить вид ›» */}
          {/* #5550: what comes off and the guard — first: on 390 their words are seen without a scroll */}
          {runs && onOld && onGuard && goesUp(run) ? <OldAndGuard run={run} runs={runs} began={began ?? run} onOld={onOld} onGuard={onGuard} fmt={ch.lenFormat} /> : null}
          {/* #4419: the storey and the side of the house — a pair, the window keeps its height (design review #4419 №6) */}
          <FieldRow>
            <Choice label={t(k("story"))} testID="attr-story" items={(["1", "2", "3", "4"] as const).map((n) => ({ key: n, label: t(k("storyMenu"), { n }) }))} value={String(storyOf(a.story)) as "1"} onChange={(n) => onAttrs({ story: Number(n) })} />
            <FacadePick a={a} set={onAttrs} />
          </FieldRow>
          <FacadeHint />
          {MILL_ONLY.has(a.material) ? null : <ColorPick a={a} set={onAttrs} ch={ch} />}
          <View testID="attr-kind-open"><ListRow title={t("mod.gutters.win.kindOpen")} chevron onPress={onKind} /></View>
          {/* #4100: «Gutter end · L/R ›» — the transitions of the window, beside «Сменить вид ›» (design review #4100 №1), one group */}
          {ends?.length ? (
            <View testID="attr-ends">
              {ends.map((e) => (
                <View key={e.end} testID={`attr-end-${e.end}`}><ListRow title={e.label} chevron onPress={e.onPress} /></View>
              ))}
            </View>
          ) : null}
          {/* an action, not a page — no «›», the same words and icon as in the End Cap's window (DS §19а п.2) */}
          {onFlip ? <ActionRow testID="attr-face-flip" icon="repeat" label={t("mod.gutters.end.face")} hint={t("mod.gutters.win.faceHint")} onPress={onFlip} /> : null}
        </>
      ) : (
      <>
      <ProfileTiles items={profiles} value={runOpen(a).includes("profile") ? null : a.profile} onChange={(profile) => onAttrs({ profile })} />
      <FieldRow>
        <SizePick key={`${run.id}.${a.profile}`} testID="attr-size" offered={ch.offer.sizes[a.profile]} sizes={sizes} known={SIZES_BY_PROFILE[a.profile]} label={inch} open={runOpen(a).includes("size")} value={a.size} read={readOwnRunSize} hint="9″" onSize={(size) => onAttrs({ size })} />
        {/* «Для новых»: no storey — the colour takes its place, two short fields in one row (founder 27.11, #3015) */}
        {forNew ? (MILL_ONLY.has(a.material) ? null : <ColorPick a={a} set={onAttrs} ch={ch} />) : <Choice label={t(k("story"))} testID="attr-story" items={(["1", "2", "3", "4"] as const).map((n) => ({ key: n, label: t(k("storyMenu"), { n }) }))} value={String(storyOf(a.story)) as "1"} onChange={(n) => onAttrs({ story: Number(n) })} />}
      </FieldRow>
      {/* the colour on a line of its own: in a row of three its name was cut to «Бе…» (design-review G1 PR2 №1, rule 2 — a sample always
          beside its whole name) */}
      {forNew || MILL_ONLY.has(a.material) ? null : <ColorPick a={a} set={onAttrs} ch={ch} />}
      </>
      )}
      <More open0={false} id={run.id} label={t(k("moreRun"))}>
        {/* G2 (#2412): the hangers of the chart by name (NAMES-41) need the model's new kits — the list shows the kits there are */}
        <Choice list label={t(k("hanger"))} testID="attr-hanger" offered={hangerKitsFor(a.profile, ch)} items={kits.map((id) => ({ key: id, label: t(k(`k.${id}`)), leading: { icon: "channel" as const } }))} value={a.hanger} onChange={(hanger) => onAttrs({ hanger })} />
        <Stock a={a} set={onAttrs} ch={ch} />
        <Choice label={t(k("mount"))} testID="attr-mount" items={MOUNTS.map((m) => ({ key: m, label: t(k(`mt.${m}`)) }))} value={a.mount ?? "fascia"} onChange={(mount) => onAttrs({ mount })} />
      </More>
    </>
  );
}

/**
 * One fitting row (v43 PR C): «Elbow A · 75° ⌄ · − n +» — the field (its label is the part, its value the angle or the length) and
 * the count. At 0 the value picked waits in the row (nothing to write it on) and goes in with the first «+».
 */
function CountRow({ label, testID, valueTestID, items, value, onValue, qty, onQty, max }: { label: string; testID: string; valueTestID: string; items: PickerItem<string>[]; value: string; onValue: (v: string) => void; qty: number; onQty: (n: number) => void; max: number }) {
  return (
    <RowView style={{ gap: space[2], alignItems: "center" }}>
      <View style={{ width: component.countRowLabelW }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><T v="body" w="semibold" numberOfLines={2}>{label}</T></View>
      <View style={{ flex: 1 }}><SelectField bare label={label} testID={valueTestID} items={items} value={value} onChange={onValue} /></View>
      <View testID={testID}><Stepper hideLabel compact label={label} value={qty} min={0} max={max} onChange={onQty} /></View>
    </RowView>
  );
}

/** the angles of a row: the menu's, and the one the drawing has when it is another */
const angleItems = (cur: string): PickerItem<string>[] => withCurrent(ELBOW_ANGLES.map(String), cur).map((a) => ({ key: a, label: elbow(a) }));

/** a rect elbow A / B: the count and the angle */
function RectElbow({ ds, style, onAttrs, rules }: { ds: DrawnDownspout; style: string; onAttrs: (p: Partial<DsAttrs>) => void; rules: ElbowRules }) {
  const { t } = useI18n();
  const qty = boughtElbowCounts(ds, rules)[style] ?? 0;
  const own = rectElbowAngle(ds, style);
  const [pend, setPend] = useState(own); // the angle picked at 0 waits for the first «+»
  useEffect(() => { if (qty > 0) setPend(own); }, [qty, own]); // what is written is what waits when the count comes back to 0
  const angle = qty > 0 ? own : pend;
  return (
    <CountRow
      label={t(k("elbowRow"), { s: style })} testID={`attr-elbow-${style}`} valueTestID={`attr-elbow-${style}-angle`}
      items={angleItems(String(angle))} value={String(angle)}
      onValue={(v) => (qty > 0 ? onAttrs(rectElbowPatch(ds, style, qty, Number(v), rules)) : setPend(Number(v)))}
      qty={qty} onQty={(n) => onAttrs(rectElbowPatch(ds, style, n, angle, rules))} max={12}
    />
  );
}

/** a round downspout's one elbow row: the angle is its style */
function RoundElbow({ ds, onAttrs, rules }: { ds: DrawnDownspout; onAttrs: (p: Partial<DsAttrs>) => void; rules: ElbowRules }) {
  const { t } = useI18n();
  const cur = roundElbow(ds, rules);
  const [pend, setPend] = useState(cur.style);
  useEffect(() => { if (cur.qty > 0) setPend(cur.style); }, [cur.qty, cur.style]);
  const style = cur.qty > 0 ? cur.style : pend;
  const rest = roundElbowRest(ds, rules);
  return (
    <>
      <CountRow
        label={t(k("elbowRowRound"))} testID="attr-elbow-round" valueTestID="attr-elbow-round-angle"
        items={angleItems(style)} value={style}
        onValue={(v) => (cur.qty > 0 ? onAttrs(roundElbowPatch(ds, { style: v }, rules)) : setPend(v))}
        qty={cur.qty} onQty={(n) => onAttrs(roundElbowPatch(ds, { style, qty: n }, rules))} max={12}
      />
      {/* an old drawing may carry other angles: the row does not rewrite them, it says them (rule 16) */}
      {rest.length ? <View testID="attr-elbow-rest"><T v="caption" tone="mut">{t(k("fittingRest"), { list: rest.map((e) => `${elbow(e.style)} × ${e.qty}`).join(", ") })}</T></View> : null}
    </>
  );
}

/** elbows (founder 08.11, v43): a row for every style of the shape — rect «Elbow A», «Elbow B» with an angle each, round one row */
function Elbows({ ds, onAttrs, rules }: { ds: DrawnDownspout; onAttrs: (p: Partial<DsAttrs>) => void; rules: ElbowRules }) {
  const { t } = useI18n();
  const bends = siteBends(ds, rules);
  return (
    <View testID="attr-elbow-qty" style={{ gap: space[2] }}>
      {ds.shape === "round" ? <RoundElbow ds={ds} onAttrs={onAttrs} rules={rules} /> : ELBOW_STYLES.rect.map((style) => <RectElbow key={style} ds={ds} style={style} onAttrs={onAttrs} rules={rules} />)}
      {/* no elbow bought: what the estimate counts instead — the same words as on the canvas */}
      {bends > 0 ? <View testID="attr-ds-bends"><T v="caption" tone="mut">{t("mod.gutters.view.dsBends", { n: bends })}</T></View> : null}
    </View>
  );
}

/**
 * The kind of the downspout (#929): one menu of four — shape and style; one pick sets both, the size follows the shape
 * (changeDs). A kind whose style the company does not install shows only when it is the one in hand.
 */
function DsKindPick({ ds, onAttrs, ch, chain }: { ds: DrawnDownspout; onAttrs: (p: Partial<DsAttrs>) => void; ch: Choices; /** #495 а PR-2: the fifth tile «Rain Chain» — a drawn downspout only (the next ones stay pipes) */ chain?: boolean }) {
  const { t } = useI18n();
  const cur = dsKindOfDs(ds);
  const pipe = dsKindOf(ds.shape, ds.dsStyle);
  const shown = dsKindsFor(ch.offer.dsStyles, pipe);
  const items = shown.map((x) => ({ key: x.key as DsKindKey, label: t(k(`kind.${x.key}`)), icon: x.icon }));
  // DS §А2б (design-review 17.12): not a fifth tile in the row — «Corrugated» would not fit; the chain's own row under the pipes
  const more = chain || ds.chain ? [{ key: DS_CHAIN.key as DsKindKey, label: t(k("kind.chain")), icon: DS_CHAIN.icon }] : [];
  return (
    <Tiles
      label={t(k("dsKind"))}
      testID="attr-ds-kind"
      items={items}
      more={more}
      moreLabel={t("mod.gutters.chain.moreLabel")}
      value={!ds.chain && dsOpen(ds).includes("kind") ? null : cur.key}
      // a chain keeps the pipe stored under it (back to a pipe — the one it was, П49 С6); an outlet only becomes a chain whole
      onChange={(key) => {
        if (key === DS_CHAIN.key) { onAttrs({ chain: true, outletOnly: undefined, splashGuard: undefined }); return; }
        const x = DS_KINDS.find((d) => d.key === key)!;
        onAttrs(dsKindPatch(x));
      }}
    />
  );
}

/** #495 а PR-2 (founder #4583 «А», П49 С3): a rain chain's window — its storey and length only (empty — storey × storey height, as the
 *  estimate counts it); no elbows, offsets, bottom, top, size, colour or wall: a chain has none. Its kind — the tiles or «Сменить вид ›» */
function ChainView({ ds, onAttrs, ch, run, title, onRun, onKind, onOutlet, rulesOver, help, onOld }: { help?: SheetHelp; onOld?: (yes: boolean) => void; ds: DrawnDownspout; onAttrs: (p: Partial<DsAttrs>) => void; ch: Choices; run?: DrawnRun["attrs"]; title?: string; onRun?: string; onKind?: () => void; /** долги #4607: «Убрать downspout, оставить outlet» — as on a pipe (#4160) */ onOutlet?: () => void; rulesOver?: GutterRulesOverride }) {
  const { t } = useI18n();
  const runStory = storyOf(run?.story);
  const ln = dsLengthLine({ ...ds, bottom: { kind: "none" } }, runStory, rulesOver);
  return (
    <>
      {title ? <WinTitle title={title} help={help} /> : null}
      {onRun ? <View testID="attr-ds-on"><T v="caption" tone="mut">{onRun}</T></View> : null}
      <View testID="attr-chain-hint"><T v="caption" tone="mut">{t("mod.gutters.chain.hint")}</T></View>
      <FieldRow>
        <Choice label={t(k("story"))} testID="attr-ds-story" items={(["1", "2", "3", "4"] as const).map((n) => ({ key: n, label: t(k("storyMenu"), { n }) }))} value={String(dsStoryShown(ds, runStory)) as "1"} onChange={(n) => onAttrs(dsStoryPatch(runStory, Number(n)))} />
        <DsLength key={ds.id} ds={ds} onAttrs={onAttrs} auto={t(k("heightAutoFt"), { ft: ln.ft })} label={t("mod.gutters.chain.len")} />
      </FieldRow>
      <DsOld ds={ds} run={run} onOld={onOld} />
      {onKind ? <View testID="attr-ds-kind-open"><ListRow title={t("mod.gutters.win.kindOpen")} chevron onPress={onKind} /></View> : <DsKindPick ds={ds} onAttrs={onAttrs} ch={ch} chain />}
      {/* as a pipe's (#4160): the same place, icon and testID, done at once, «Вернуть» 5 s brings the chain back; its words say what goes
          away — the chain (design-review долги #4607) */}
      {onOutlet ? <ActionRow testID="attr-outlet-make" icon="outlet" label={t("mod.gutters.chain.make")} onPress={onOutlet} /> : null}
    </>
  );
}

/**
 * The downspout's window (#2412 круг 4.3): Вид · Размер in one row; elbows, offsets; Низ (a menu, «Ничего» first) and
 * Верх (a list); its own height under «Размер · Этаж» (#3090); «Ещё» — the colour, material, wall and its hook, the rare parts. G2 (#2412): its own
 * storey, Elbow / Offset A·B with an angle, the heads of the chart, the hooks by shape.
 */
/**
 * «Вид gutter» (#4154, founder 10.12; design-review 11.12): the page behind «Сменить вид ›» of a drawn line — the profile by its
 * cross-section and the size together (the sizes follow the profile), «only this line», and that a new profile takes its usual size and
 * hanger (`changeRun`). Its edits are the window's draft: «‹ Назад» keeps them, «Сохранить» of the window writes them.
 */
export function RunKindPage({ run, onAttrs, ch = MODULE_CHOICES }: { run: DrawnRun; onAttrs: (p: Partial<RunAttrs>) => void; ch?: Choices }) {
  const { t } = useI18n();
  const a = run.attrs;
  const profiles = withCurrent(ch.offer.profiles, a.profile);
  const sizes = withCurrent(ch.offer.sizes[a.profile] ?? [], a.size);
  return (
    <View testID="attr-kind-page" style={{ gap: space[4] }}>
      <T v="caption" tone="mut">{t("mod.gutters.win.kindHint")}</T>
      <ProfileTiles items={profiles} value={runOpen(a).includes("profile") ? null : a.profile} onChange={(profile) => onAttrs({ profile })} />
      <SizePick key={`${run.id}.${a.profile}`} testID="attr-size" offered={ch.offer.sizes[a.profile]} sizes={sizes} known={SIZES_BY_PROFILE[a.profile]} label={inch} open={runOpen(a).includes("size")} value={a.size} read={readOwnRunSize} hint="9″" onSize={(size) => onAttrs({ size })} />
    </View>
  );
}

export function DsAttrsView({ ds, onAttrs, ch = MODULE_CHOICES, run, forNew, title, rulesOver, onMore, onKind, onRun, onOutlet, nowhere, below, scope, help, onOld }: { /** #5550: the answer of «Демонтаж» */ onOld?: (yes: boolean) => void; /** «?» beside the column's title */ help?: SheetHelp; /** #4793: «Только этот downspout, не весь чертёж» under the line of where it stands */ scope?: string; /** #4197 PR-2b: an outlet only — the number of the gutter below its water falls on («Splash guard на нижнем gutter»; none — no row) */ below?: number; /** #4197 PR-2a: an outlet only with no gutter under it (`water.ts` `runBelow`) — its words say the water has nowhere to go */ nowhere?: boolean; /** #4160 (founder 10.12: «как мне удалить даунспот, а аутлет оставить?»): the action under «Сменить вид ›» — «Убрать downspout, оставить outlet» on a downspout, «Поставить downspout» on an outlet only; done at once (it saves the window, closes it, the toast «Вернуть» 5 s) */ onOutlet?: () => void; /** #4159 (founder 10.12: «должно быть понятно, к какому гаттерсу этот даунспот относится»): the line under the title — «Gutter № 2 · K-Style 5″ · 23′ 11″», its gutter as the canvas says it */ onRun?: string; /** #4158: a drawn downspout — its kind and size are a page behind «Сменить вид ›» (`DsKindPage`), as a gutter's (#4154) */ onKind?: () => void; /** spec 72 §4 (#3300): right after it is set down — the height only and «Ещё свойства ›» (this unfolds the rest) */ onMore?: () => void; /** the company's rules (settings): the length line counts by them, as the estimate does */ rulesOver?: GutterRulesOverride; /** spec 72 (#3300): the window's title in the side column; on the phone the sheet's head */ title?: string; ds: DrawnDownspout & Pick<DsAttrs, "chosen">; onAttrs: (p: Partial<DsAttrs>) => void; ch?: Choices; /** its gutter: «Как у gutter» */ run?: DrawnRun["attrs"]; /** «Новые водостоки» of this drawing (#1563 PR B): the same rows, its own title */ forNew?: boolean }) {
  const { t } = useI18n();
  const sizes = withCurrent(ch.offer.dsSizes[ds.shape], ds.size);
  // #5149: from the 1st storey there is no lower roof — not offered (one drawn so before still says what it is)
  const offered = forNew || dsStoryShown(ds, storyOf(run?.story)) > 1 ? ch.offer.bottoms : ch.offer.bottoms.filter((b) => b !== "lower_roof");
  const bottoms = withCurrent(offered, ds.bottom.kind);
  const head = ds.head ?? (ds.funnel ? "funnel" : "none");
  const runStory = storyOf(run?.story);
  const ln = dsLengthLine(ds, runStory, rulesOver);
  // #1974, #2664: the rows say the company's defaults (its bends, its round elbow and offset), as the estimate counts
  const elbowRules = useMemo(() => resolveGutterRules(rulesOver), [rulesOver]);
  const strap = strapOf(ds, elbowRules);
  // the height by the storey is said in the empty field («По этажу: 10»), not on a line of its own under it (review #3090: two «высоты» in a row);
  // the line stays only where something has to be done — a pipe «onto the lower roof» from the 1st storey (`noRoof`)
  const auto = forNew ? t(k("heightAuto")) : t(k("heightAutoFt"), { ft: ln.ft });
  // #4160: an outlet only (no pipe, the water goes into the gutter below) — what is left of a downspout: its kind and size (the outlet's),
  // «Поставить downspout» with what it is now, the outlet screen under «Ещё»; no elbows, offsets, storey, height, bottom, top, colour
  if (ds.outletOnly && !forNew) return (
    <>
      {title ? <WinTitle title={title} help={help} /> : null}
      {onRun ? <View testID="attr-ds-on"><T v="caption" tone="mut">{onRun}</T></View> : null}
      {onKind ? <View testID="attr-ds-kind-open"><ListRow title={t("mod.gutters.win.kindOpen")} chevron onPress={onKind} /></View> : null}
      {onOutlet ? (
        <View testID="attr-outlet-pipe">
          {/* design-review #4160: the words under the row's words, not under its icon — the row's own `hint` (#3995, DS §7.5);
              #4197 PR-2a: no gutter below — the words say so (the same as «Проверка чертежа»), not «вода уходит в нижний gutter» */}
          <ActionRow testID="attr-outlet-unmake" icon="downspout" label={t("mod.gutters.outlet.unmake")} onPress={onOutlet}
            hint={t(nowhere ? "mod.gutters.check.outlet_nowhereWin" : "mod.gutters.outlet.unmakeHint")} hintTestID={nowhere ? "attr-outlet-nowhere" : "attr-outlet-hint"} />
        </View>
      ) : null}
      {/* #4197 PR-2b (stage 0 design- / crm-review): on sight, off by default; under it the gutter it goes on; no gutter below — no row */}
      {below !== undefined ? (
        <View testID="attr-outlet-splash-row">
          <ToggleRow testID="attr-outlet-splash" value={!!ds.splashGuard} onChange={(v) => onAttrs({ splashGuard: v || undefined })} label={t("mod.gutters.outlet.splash")} />
          <View testID="attr-outlet-splash-on"><T v="caption" tone="mut">{t("mod.gutters.outlet.splashOn", { n: below })}</T></View>
        </View>
      ) : null}
      <More open0={!!ds.outletScreen || !!ds.outlet} id={ds.id} label={t(k("moreDs"))}>
        <OutletPick ds={ds} onAttrs={onAttrs} />
        <ToggleRow testID="attr-outlet-screen" value={!!ds.outletScreen} onChange={(v) => onAttrs({ outletScreen: v || undefined })} label={t(k("outletScreen"))} />
      </More>
    </>
  );
  if (ds.chain && !forNew) return <ChainView help={help} onOld={onOld} ds={ds} onAttrs={onAttrs} ch={ch} run={run} title={title} onRun={onRun} onKind={onKind} onOutlet={onOutlet} rulesOver={rulesOver} />;
  return (
    <>
      {title ? <WinTitle title={title} help={help} /> : null}
      {(onRun || scope) && !forNew ? (
        <View style={{ gap: space[1] }}>
          {onRun ? <View testID="attr-ds-on"><T v="caption" tone="mut">{onRun}</T></View> : null}
          {scope ? <View testID="attr-only-this"><T v="caption" tone="mut">{scope}</T></View> : null}
        </View>
      ) : null}
      {onMore ? (
        <>
          <DsLength key={ds.id} ds={ds} onAttrs={onAttrs} auto={auto} />
          {ln.orderFt > 0 ? <View testID="attr-ds-order"><T v="caption" tone="mut">{t(k("dsOrder"), { ft: ln.orderFt })}</T></View> : null}
          {!ln.noRoof ? null : <View testID="attr-ds-length-line"><StatusChip status="warn" label={t(k("dsLenRoof"))} soft /></View>}
          <View testID="attr-ds-more"><ListRow title={t("mod.gutters.win.more")} chevron onPress={onMore} /></View>
        </>
      ) : (
      <>
      {/* #4158 (founder 10.12: «в первую очередь меняем elbow или offset… потом этаж… внизу extension — сколько feet… а внизу уже вид»;
          design- and crm-review 11.12): what is changed on site first — the elbows and offsets; then the storey and its own height in one
          row; the bottom and the top; the bottom's length; the kind last — on a drawn one a page behind «Сменить вид ›» */}
      <Elbows ds={ds} onAttrs={onAttrs} rules={elbowRules} />
      <Offsets ds={ds} onAttrs={onAttrs} rules={elbowRules} />
      {forNew ? <FieldRow><DsLength key={ds.id} ds={ds} onAttrs={onAttrs} auto={auto} /></FieldRow> : (
        <>
          <FieldRow>
            {/* its own storey (G2 #2465): the length of the pipe follows it; written only when it differs from the gutter's (rule 16) */}
            <Choice label={t(k("story"))} testID="attr-ds-story" items={(["1", "2", "3", "4"] as const).map((n) => ({ key: n, label: t(k("storyMenu"), { n }) }))} value={String(dsStoryShown(ds, runStory)) as "1"} onChange={(n) => onAttrs(dsStoryPatch(runStory, Number(n)))} />
            {/* its own height in sight (#3090 п.4): empty, it says the height by the storey */}
            <DsLength key={ds.id} ds={ds} onAttrs={onAttrs} auto={auto} />
          </FieldRow>
          {ln.orderFt > 0 ? <View testID="attr-ds-order"><T v="caption" tone="mut">{t(k("dsOrder"), { ft: ln.orderFt })}</T></View> : null}
          {!ln.noRoof ? null : <View testID="attr-ds-length-line"><StatusChip status="warn" label={t(k("dsLenRoof"))} soft /></View>}
        </>
      )}
      {/* Низ · Верх: two short menus in one row (#3015) */}
      <FieldRow>
      <Choice label={t(k("bottom"))} testID="attr-bottom" offered={offered} items={bottoms.map((b) => ({ key: b, label: t(k(`b.${b}`)), top: b === "none" }))} value={ds.bottom.kind} onChange={(kind) => onAttrs({ bottom: bottomPicked(ds.bottom, kind, ch.ds.bottomLenFt) })} />
      <Choice label={t(k("head"))} testID="attr-head" items={DS_HEADS.map((h) => ({ key: h, label: t(k(`h.${h}`)), top: h === "none" }))} value={head} onChange={(h) => onAttrs({ head: h === "none" ? undefined : h, funnel: undefined })} />
      </FieldRow>
      {/* #5445: what holds it to the wall — by the piece in the estimate; one made of the coil is not in the supplier's order. An old drawing's other
          kit stays named */}
      {forNew ? null : <Choice label={t("mod.gutters.c17.strap")} testID="attr-strap" items={withCurrent<string>(DS_STRAPS, strap).map((x) => ({ key: x, label: strapWord(t, x) }))} value={strap} onChange={(wall) => onAttrs({ wall })} />}
      {/* #5457: a drain's length is asked only while an older estimate counts it by the foot (its finding leads here) */}
      {BOTTOM_HAS_LEN.has(ds.bottom.kind) || (ds.bottom.kind === "drain" && rulesOver?.counts17 === false) ? <FieldRow><BottomLen key={`${ds.id}.${ds.bottom.kind}`} ds={ds} onAttrs={onAttrs} /></FieldRow> : null}
      {forNew ? null : <DsOld ds={ds} run={run} onOld={onOld} />}
      {onKind && !forNew ? (
        <>
          <View testID="attr-ds-kind-open"><ListRow title={t("mod.gutters.win.kindOpen")} chevron onPress={onKind} /></View>
          {/* #4160: an action, not a page — no «›» (DS §19а п.2: the part's actions are `ActionRow`, each with its icon) */}
          {onOutlet ? <ActionRow testID="attr-outlet-make" icon="outlet" label={t("mod.gutters.outlet.make")} onPress={onOutlet} /> : null}
        </>
      ) : (
        <>
          <DsKindPick ds={ds} onAttrs={onAttrs} ch={ch} chain={!forNew} />
          {/* «Для новых»: no storey — the colour takes its place, two short fields in one row (#3015) */}
          <FieldRow>
            <DsSize ds={ds} onAttrs={onAttrs} ch={ch} />
            {forNew && !MILL_ONLY.has(ds.material) ? <ColorPick a={ds} set={onAttrs} ch={ch} run={run} own={forNew ? dsChosen(ds, "color") : undefined} /> : null}
          </FieldRow>
        </>
      )}
      <More open0={dsMoreSet(ds, run)} id={ds.id} label={t(k("moreDs"))}>
        {forNew || MILL_ONLY.has(ds.material) ? null : <ColorPick a={ds} set={onAttrs} ch={ch} run={run} />}
        <Stock a={ds} set={onAttrs} ch={ch} />
        {/* #535: the outlet on choice — not for the new ones' defaults (each downspout's own, under its gutter) */}
        {forNew ? null : <OutletPick ds={ds} onAttrs={onAttrs} />}
        <DsRare key={`rare-${ds.id}`} ds={ds} onAttrs={onAttrs} />
        {/* #4463 (founder 16.12: «стена для даунспот — не надо»): no wall on the drawing — nor in the settings since #5445 */}
      </More>
      </>
      )}
    </>
  );
}

/**
 * The size field with «Свой» last (founder 27.11, #2981): a size of its own is typed under the field — whole inches, read at once
 * (a good one goes in — the window's draft, kept by «Сохранить»; anything else goes in nowhere and is said when the field is left,
 * not at every key: review #3007, #3090 п.7). Its part is not in the price list: the estimate line says
 * «нет цены» (answer in #2981). A size of its own already set is one of the field's values, the field open on it.
 */
function SizePick({ testID, sizes, known, open, value, offered, label, read, onSize, hint }: { testID: string; sizes: string[]; /** the module's sizes: any other is one of its own */ known: readonly string[]; /** #5314: not chosen — `value` is only the working one */ open?: boolean; value: string; offered?: readonly string[]; label: (s: string) => string; read: (text: string) => string | null; onSize: (s: string) => void; hint: string }) {
  const { t } = useI18n();
  const std = known.includes(value);
  const [ownOpen, setOwnOpen] = useState(!std);
  const [own, setOwn] = useState(std ? "" : value);
  const [bad, setBad] = useState(false);
  useOwnBad(`${testID}-own`, ownOpen && read(own) === null, () => setBad(true));
  return (
    <View style={{ gap: space[2] }}>
      <Choice
        label={t(k("size"))} testID={testID} offered={offered}
        items={[...sizes.filter((x) => std || x !== value).map((x) => ({ key: x, label: label(x) })), { key: "@own", label: t(k("sizeOwn")) }]}
        value={ownOpen ? "@own" : open ? undefined : value}
        placeholder={t("mod.gutters.open.sheetTitle")}
        onChange={(v) => {
          if (v === "@own") return setOwnOpen(true);
          setOwnOpen(false);
          setBad(false);
          onSize(v);
        }}
      />
      {ownOpen ? (
        <View style={{ gap: space[1] }}>
          <View testID={`${testID}-own`}>
            {/* #5229: an empty own size holds «Сохранить» (ownBad) — the «*» after the caption over the field */}
            <View>
              <TextField type="text" required value={own} placeholder={hint} label={t(k("sizeOwnLabel"))} onChangeText={(v) => { setOwn(v); const s = read(v); if (s !== null) { setBad(false); onSize(s); } }} onBlurText={() => setBad(read(own) === null)} />
            </View>
          </View>
          {bad && own.trim() !== "" ? <View testID={`${testID}-own-bad`}><StatusChip status="warn" label={t(k("badOwnSize"), { hint })} soft /></View> : null}
        </View>
      ) : null}
    </View>
  );
}

/**
 * The downspout's own height (#1276; founder 27.11, #2985: «что такое длина, я не понимаю. И зачем для этого селектор»): a number
 * of feet, empty — by the storey (the line above says which). It was a menu of 16 lengths named «Длина». Read at once: a good
 * number (1–100 ft) goes in, anything else goes in nowhere and is said when the field is left (#3090 п.7); emptied — back to the storey.
 */
/** the size of a downspout, «Свой» last (#2981); the sizes follow the shape */
function DsSize({ ds, onAttrs, ch }: { ds: DrawnDownspout; onAttrs: (p: Partial<DsAttrs>) => void; ch: Choices }) {
  const sizes = withCurrent(ch.offer.dsSizes[ds.shape], ds.size);
  return <SizePick key={`${ds.id}.${ds.shape}`} testID="attr-ds-size" offered={ch.offer.dsSizes[ds.shape]} sizes={sizes} known={DS_SIZES[ds.shape]} label={dsSize} open={dsOpen(ds).includes("size")} value={ds.size} read={(v) => readOwnDsSize(ds.shape, v)} hint={ds.shape === "round" ? "5″" : "3x5"} onSize={(size) => onAttrs({ size })} />;
}

/** «Длина extension / flex extension / drain, ft» (#4158, founder 10.12: «когда я выбираю внизу extension, то оно должно спросить, сколько feet»):
 *  under «Низ» when the bottom has a length; whole inches in the drawing (the engine counts a drain by it; #4191: an extension and a
 *  flex extension are one piece — their length is the crew's: the crew's PDF and the review say it, #4218) */
function BottomLen({ ds, onAttrs }: { ds: DrawnDownspout; onAttrs: (p: Partial<DsAttrs>) => void }) {
  const { t } = useI18n();
  const ft0 = ds.bottom.lengthIn ? Math.round((ds.bottom.lengthIn / 12) * 2) / 2 : null;
  const [text, setText] = useState(ft0 === null ? "" : String(ft0));
  const [bad, setBad] = useState(false);
  useOwnBad("attr-bottom-len", bottomLenFt(text) === "bad", () => setBad(true));
  const label = t(k("bottomLen"), { b: t(k(`b.${ds.bottom.kind}`)) });
  return (
    <View style={{ gap: space[1] }}>
      <View testID="attr-bottom-len" style={{ gap: space[1] }}>
        <TextField
          type="number" value={text} suffix="ft" label={label}
          onChangeText={(v) => {
            setText(v);
            const n = bottomLenFt(v);
            if (n === "bad") return;
            setBad(false);
            const { lengthIn: _l, ...rest } = ds.bottom;
            onAttrs({ bottom: n === null ? rest : { ...rest, lengthIn: Math.round(n * 12) } });
          }}
          onBlurText={() => setBad(bottomLenFt(text) === "bad")}
        />
      </View>
      {bad ? <View testID="attr-bottom-len-bad"><StatusChip status="warn" label={t(k("badBottomLen"))} soft /></View> : null}
    </View>
  );
}

/**
 * «Вид downspout» (#4158, as «Вид gutter» #4154; design-review 11.12): the page behind «Сменить вид ›» of a drawn downspout — the kind
 * by its tiles and the size (the sizes follow the shape), «only this downspout». Its edits are the window's draft.
 */
export function DsKindPage({ ds, onAttrs, ch = MODULE_CHOICES }: { ds: DrawnDownspout; onAttrs: (p: Partial<DsAttrs>) => void; ch?: Choices }) {
  const { t } = useI18n();
  return (
    <View testID="attr-ds-kind-page" style={{ gap: space[4] }}>
      {/* долги #4607: on a chain «another kind takes its usual size» is half of it — the pipe stored under it comes back with its own (П49 С6) */}
      <View testID="attr-ds-kind-hint"><T v="caption" tone="mut">{t(ds.chain ? "mod.gutters.chain.kindHint" : "mod.gutters.win.kindHintDs")}</T></View>
      <DsKindPick ds={ds} onAttrs={onAttrs} ch={ch} chain />
      {/* #495 а PR-2: a chain has no size — what it is instead, in words */}
      {ds.chain ? <View testID="attr-chain-hint"><T v="caption" tone="mut">{t("mod.gutters.chain.hint")}</T></View> : <FieldRow><DsSize ds={ds} onAttrs={onAttrs} ch={ch} /></FieldRow>}
    </View>
  );
}

function DsLength({ ds, onAttrs, auto, label }: { ds: DrawnDownspout; onAttrs: (p: Partial<DsAttrs>) => void; /** what the empty field says: the height by the storey («По этажу: 10») */ auto: string; /** #495 а PR-2: a chain's «Длина» (design-review 17.12) — else «Своя высота» */ label?: string }) {
  const { t } = useI18n();
  const name = label ?? t(k("dsLength"));
  const [text, setText] = useState(ds.heightIn ? String(Math.round((ds.heightIn / 12) * 2) / 2) : "");
  const [bad, setBad] = useState(false);
  useOwnBad("attr-ds-length", dsOwnFt(text) === "bad", () => setBad(true));
  return (
    <View style={{ gap: space[1] }}>
      <View testID="attr-ds-length" style={{ gap: space[1] }}>
        <TextField
          type="number" value={text} suffix="ft" label={name} float
          // an empty height is the storey's own — said under the field (the example inside a field with a label never shows)
          hint={text ? undefined : auto}
          onChangeText={(v) => {
            setText(v);
            const n = dsOwnFt(v);
            if (n !== "bad") { setBad(false); onAttrs({ heightIn: n === null ? undefined : n * 12 }); }
          }}
          onBlurText={() => setBad(dsOwnFt(text) === "bad")}
        />
      </View>
      {bad ? <View testID="attr-ds-length-bad"><StatusChip status="warn" label={t(k("badDsOwn"))} soft /></View> : null}
    </View>
  );
}

/** what holds a downspout: made of the coil, or as the price list names the bought one; an old drawing's other kit by its own word */
const strapWord = (t: ReturnType<typeof useI18n>["t"], kit: string) =>
  kit === "ds_strap_made" ? t("mod.gutters.c17.strap.made") : (DS_STRAPS as readonly string[]).includes(kit) ? t(`mod.gutters.pr.p.${kit}` as DictKey) : t(k(`wk.${kit}`));

/** a typed offset length: up to 24″, to 1/16″; null — no length */
const offsetOwnIn = (v: string): number | null => { const n = Math.round(Number(v) * DENOM) / DENOM; return v.trim() !== "" && n > 0 && n <= 24 ? n : null; };

/** an offset row A / B (v43): the count and the length — 1″ · 2″ · 4″ or its own (a custom part; the engine marks lengths it does not stock) */
function OffsetRow({ ds, style, onAttrs, rules }: { ds: DrawnDownspout; style: OffsetStyle; onAttrs: (p: Partial<DsAttrs>) => void; rules: ElbowRules }) {
  const { t } = useI18n();
  const row = offsetRow(ds, style, rules);
  const std = (OFFSETS_IN as readonly number[]).includes(row.lengthIn);
  const [pend, setPend] = useState(row.lengthIn); // the length picked at 0 waits for the first «+»
  useEffect(() => { if (row.qty > 0) setPend(row.lengthIn); }, [row.qty, row.lengthIn]);
  const [own, setOwn] = useState(std ? "" : String(row.lengthIn));
  const [ownOpen, setOwnOpen] = useState(!std);
  const [ownBad, setOwnBad] = useState(false);
  useOwnBad(`attr-offset${style === "A" ? "" : `-${style}`}-own`, ownOpen && offsetOwnIn(own) === null, () => setOwnBad(true));
  const rest = offsetRest(ds, style, rules); // the other lengths of an old drawing: not rewritten (rule 16)
  const len = row.qty > 0 ? row.lengthIn : pend;
  const put = (lengthIn: number) => (row.qty > 0 ? onAttrs(offsetsPatch(ds, style, { lengthIn }, rules)) : setPend(lengthIn));
  const sfx = style === "A" ? "" : `-${style}`; // the A row (the only one of a round downspout) keeps the ids it always had
  const label = ds.shape === "round" ? t(k("offsetRowRound")) : t(k("offsetRow"), { s: style });
  return (
    <View style={{ gap: space[2] }}>
      <CountRow
        label={label} testID={`attr-offset${sfx}-qty`} valueTestID={`attr-offset${sfx}-len`}
        items={[...OFFSETS_IN.map((n) => ({ key: String(n), label: inch(String(n)) })), { key: "own", label: t(k("offsetOwn")) }]}
        value={ownOpen ? "own" : String(len)}
        onValue={(v) => {
          if (v === "own") return setOwnOpen(true);
          setOwnOpen(false);
          put(Number(v));
        }}
        qty={row.qty} onQty={(qty) => onAttrs(offsetsPatch(ds, style, { qty, lengthIn: len }, rules))} max={8}
      />
      {ownOpen ? (
        <View style={{ gap: space[1] }}>
          <View testID={`attr-offset${sfx}-own`}>
            {/* read at once, like the gutter's length: a good number (up to 24″, 1/16″) goes in; anything else goes in nowhere, said when the field is left (#3090 п.7) */}
            <TextField type="number" required value={own} suffix={t(k("in"))} onChangeText={(v) => { setOwn(v); const n = offsetOwnIn(v); if (n !== null) { setOwnBad(false); put(n); } }} onBlurText={() => setOwnBad(offsetOwnIn(own) === null)} label={t(k("offsetOwn"))} />
          </View>
          {ownBad ? <View testID={`attr-offset${sfx}-own-bad`}><StatusChip status="warn" label={t(k("badOffset"))} soft /></View> : null}
        </View>
      ) : null}
      {rest.length ? <View testID={`attr-offset${sfx}-rest`}><T v="caption" tone="mut">{t(k("fittingRest"), { list: rest.map((o) => `${inch(String(o.lengthIn))} × ${o.qty}`).join(", ") })}</T></View> : null}
    </View>
  );
}

/** Offsets (founder 09.11, v43): a rect downspout has «Offset A» and «Offset B» rows, a round one a single «Offset» row */
function Offsets({ ds, onAttrs, rules }: { ds: DrawnDownspout; onAttrs: (p: Partial<DsAttrs>) => void; rules: ElbowRules }) {
  return (
    <View testID="attr-offsets" style={{ gap: space[2] }}>
      {offsetStylesOf(ds.shape).map((style) => <OffsetRow key={style} ds={ds} style={style} onAttrs={onAttrs} rules={rules} />)}
    </View>
  );
}

/**
 * The rare parts of a downspout behind «Ещё» (M7c): what is not on the supplier's chart is shown only while an old
 * drawing has it set (NAMES-41: no Reducer, no outlet screen on the chart) — the data stays, the window does not offer
 * it (`attrShown.ts`: the diverter — a square corrugated downspout, the outlet screen — a round one). A row the window
 * opened with stays until it closes. «Ещё» opens by itself when something under it is set (`dsMoreSet`).
 */

/** #535 (spec 33-gutters-parts П18.16): the outlet cut in the gutter — the pipe's own (nothing stored) or a round one of the supplier's list */
function OutletPick({ ds, onAttrs }: { ds: DrawnDownspout; onAttrs: (p: Partial<DsAttrs>) => void }) {
  const { t } = useI18n();
  const items = outletOptions(ds).map((key) => ({ key, label: key ? t(k("outletRound"), { size: dsSize(key.split(":")[1]!) }) : t(k("outletPipe"), { size: dsSize(ds.size) }), top: !key }));
  return <Choice label={t("mod.gutters.pr.p.outlet")} testID="attr-outlet" items={items} value={outletKey(ds.outlet)} onChange={(key) => onAttrs(outletPatch(ds, key))} />;
}

function DsRare({ ds, onAttrs }: { ds: DrawnDownspout; onAttrs: (p: Partial<DsAttrs>) => void }) {
  const { t } = useI18n();
  const to = ds.reducers?.[0]?.to ?? "";
  // a reducer set before the size changed stays named (review G1)
  const smaller = withCurrent(smallerSizes(ds.shape, ds.size), to || undefined);
  const [at] = useState(ds); // the downspout as the window opened (DsRare is keyed by its id)
  const shown = dsRareShown(ds, at);
  return (
    <>
      {shown.reducer ? <Choice label={t(k("reducer"))} testID="attr-reducer" items={[{ key: "", label: t(k("reducerNone")), top: true }, ...smaller.map((s) => ({ key: s, label: dsSize(s) }))]} value={to} onChange={(to) => onAttrs({ reducers: to ? [{ to, qty: 1 }] : undefined })} /> : null}
      {shown.diverter ? <ToggleRow testID="attr-diverter" value={!!ds.diverter} onChange={(v) => onAttrs({ diverter: v || undefined })} label={t(k("diverter"))} /> : null}
      {shown.outletScreen ? <ToggleRow testID="attr-outlet-screen" value={!!ds.outletScreen} onChange={(v) => onAttrs({ outletScreen: v || undefined })} label={t(k("outletScreen"))} /> : null}
    </>
  );
}

/**
 * The panel's body. In the side column (820/1280) it scrolls on its own. In the sheet (390) it does not (#745): the
 * sheet scrolls it — a list of its own inside the sheet's list took the finger, and a swipe down past the middle never
 * closed the downspout's or the gutter's sheet (the sheet's swipe runs only beside its own scroll, overlays.tsx).
 */
export function AttrBody({ children, inSheet }: { children: React.ReactNode; inSheet?: boolean }) {
  if (inSheet)
    return (
      <View style={{ gap: space[4], paddingBottom: space[4] }} testID="attr-panel">
        {children}
      </View>
    );
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space[4], paddingBottom: space[4] }} testID="attr-panel">
      {children}
    </ScrollView>
  );
}

/**
 * «Закрыть | Сохранить» at the bottom of a gutter's / downspout's window (DS §7.3, Б1 table; founder 16.11, #1857; mock v43): one row,
 * half the width each, 44 visible (`Button size="bar"`, as the action bar). In the sheet (390) the head keeps its ✕ too (#3890: both on purpose —
 * ✕ the shared sheet head, «Закрыть» under the thumb; one way out, one question); «Закрыть» goes the sheet's own
 * way out — with unsaved edits it asks «Сохранить изменения?» first (`useSheetClose`); in the side column (820/1280) — `onClose`.
 */
export function WinButtons({ onClose, onSave, dirty = true }: { onClose: () => void; onSave: () => void; /** an edit in the window: without one «Сохранить» stays in its place, dimmed and not pressable (#3830 п.2) */ dirty?: boolean }) {
  const { t } = useI18n();
  const sheetClose = useSheetClose();
  // the shared pair (DS §7.3/§7.4, #3666): «Закрыть» on the left, «Сохранить» — the main — on the right; one look in every window
  return (
    <ButtonPair
      testID="attr-win-buttons"
      ids={{ second: "attr-win-close", main: "attr-win-save" }}
      second={{ label: t(k("close")), variant: "secondary", size: "bar", onPress: sheetClose ?? onClose }}
      // nothing changed yet: «Сохранить» is dimmed in its place (the row never jumps), «Закрыть» is the next step (#3830 п.2, both reviewers 09.12)
      main={{ label: t(k("save")), size: "bar", idle: !dirty, onPress: () => { if (!holdForOwnBad()) onSave(); } }}
    />
  );
}
