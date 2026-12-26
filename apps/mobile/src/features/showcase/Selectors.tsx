import { useState } from "react";
import { View } from "react-native";
import { useI18n, type DictKey } from "@/i18n";
import { Button, IconButton, ReadOnly, Segmented, Stepper, TextField, ViewSwitch } from "@/ui/controls";
import { component, space } from "@octo/design-tokens";
import { useRequiredForm } from "@/ui/requiredForm";
import { SelectField } from "@/ui/selectField";
import { PickerSheet } from "@/ui/pickerSheet";
import { ColorField } from "@/ui/colorField";
import { T } from "@/ui/primitives";
import { Card, FieldGroup, SectionTitle } from "@/ui/surfaces";
import { SECTIONS } from "./registry";
import { StatusNote } from "@/ui/statusNote";
import { ViewTabs } from "@/ui/viewTabs";
import { ScrollFadeRow } from "@/ui/scrollFade";
import { useTheme } from "@/theme/ThemeProvider";

const UNITS = ["ft", "in", "yd", "m", "cm", "mm"] as const;
/** DS §9б: short words → the menu at the field; long names → the list («›»); a colour → the colour field (demo palette — data, not tokens) */
const SHORT: DictKey[] = ["ds.pick.none", "ds.pick.s1", "ds.pick.s2", "ds.pick.s3", "ds.pick.s4"];
const LONGN: DictKey[] = ["ds.pick.l1", "ds.pick.l2", "ds.pick.l3", "ds.pick.l4", "ds.pick.l5"];
const PALETTE: { key: string; label: string; hex?: string }[] = [
  { key: "white", label: "High Gloss White", hex: "#F7F7F4" },
  { key: "black", label: "Black", hex: "#1B1B1B" },
  { key: "clay", label: "Natural Clay", hex: "#B5A488" },
  { key: "royal", label: "Royal Brown", hex: "#4A3226" },
  { key: "green", label: "Grecian Green", hex: "#4F6B52" },
];
/** the sample row of keys: twelve different drawings (rule 32), wider than a phone row */
const FADE_KEYS = ["home", "inbox", "phone", "mail", "camera", "calendar", "pin", "note", "user", "settings", "search", "star"] as const;
const TWENTY = Array.from({ length: 20 }, (_, i) => `n${i + 1}`);
/** DS А2 (#3429, «да» 02.12.2026): 2–6 — the menu at the field; 7 and more — the same items as a list sheet (А3) */
const MANY = ["a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8", "a9", "a10", "a11", "a12"] as const;
type Unit = (typeof UNITS)[number];
/** a client's eight tabs, with the counts of what waits (DS §9 А1п; the client card, #1343) */
const VTABS: [string, DictKey, number?][] = [
  ["overview", "client.tab.overview"],
  ["estimates", "cl6.tab.estimates", 2],
  ["invoices", "cl6.tab.invoices", 1],
  ["jobs", "cl6.tab.jobs", 1],
  ["tasks", "client.tab.tasks", 1],
  ["notes", "cl6.tab.notes"],
  ["files", "client.tab.files"],
  ["history", "client.tab.history"],
];
type VTab = string;

/** Selectors (DS §9): one of 2–6 in a form row — SelectField with the menu at the row; 7 and more — a list sheet (А2). */
export function SelectorsSection() {
  const { t } = useI18n();
  const s = SECTIONS.find((x) => x.id === "selectors")!;
  const [unit, setUnit] = useState<Unit | null>("ft");
  const [ownUnit, setOwnUnit] = useState<string>("ea");
  const [none, setNone] = useState<Unit | null>(null);
  const [err, setErr] = useState<Unit | null>(null);
  const [long, setLong] = useState<(typeof MANY)[number] | null>(null);
  const [tenth, setTenth] = useState<(typeof MANY)[number] | null>("a10");
  const [twenty, setTwenty] = useState<string | null>(null);
  const items = UNITS.map((u) => ({ key: u, label: u }));
  const [few, setFew] = useState<"a" | "b" | "c">("a");
  const [views, setViews] = useState<"threads" | "calls">("threads");
  const [one, setOne] = useState<Unit | null>("ft");
  const [short, setShort] = useState<string | null>("ds.pick.s1");
  const [longPick, setLongPick] = useState<string | null>(null);
  const [color, setColor] = useState<string | null>("white");
  const [vtab, setVtab] = useState<VTab>("overview");
  const [angle, setAngle] = useState<string | null>("75");
  const [count, setCount] = useState(2);
  // a required field (DS §11 п.3–4): the button is always on; pressed with the field empty it shows the error under it
  const form = useRequiredForm();
  const [reqName, setReqName] = useState("");
  const [reqKind, setReqKind] = useState<"a" | "b" | null>(null);
  const [reqDone, setReqDone] = useState(false);
  const { c } = useTheme();
  const [pickOpen, setPickOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <View testID="showcase-selectors" style={{ gap: space[3] }}>
      <SectionTitle title={`${t(s.title)} · ${s.ds}`} />
      {/* DS §9 А1п (#1343): the row of view tabs of an object's screen — live: a press opens a tab, the row scrolls */}
      <Card>
        <T v="heading">{t("ds.vtabs.title")}</T>
        <T v="caption" tone="mut">{t("ds.vtabs.hint")}</T>
        <ViewTabs testID="showcase-vtabs" label={t("cl6.tabs")} value={vtab} onChange={setVtab} items={VTABS.map(([k, l, n]) => ({ key: k, label: t(l), count: n }))} />
        {/* #5105: `fit` — the five sections of a card, seen whole at 390 */}
        <ViewTabs testID="showcase-vtabs-fit" look="fit" label={t("cl6.tabs")} value={vtab} onChange={setVtab} items={([["overview", "client.tab.overview"], ["jobs", "proto.client.sec.work"], ["estimates", "cl6.tab.estimates"], ["invoices", "cl6.tab.invoices"], ["history", "c5105.history"]] as const).map(([k, l]) => ({ key: k as string, label: t(l) }))} />
        <View testID="showcase-vtabs-picked">
          <T v="caption">{t("ds.vtabs.picked", { name: t(VTABS.find(([k]) => k === vtab)![1]) })}</T>
        </View>
      </Card>
      {/* DS «ScrollFade» horizontal (#3080): a row of chips wider than its place fades at the edge with more past it */}
      <Card>
        <T v="heading">{t("ds.sfade.title")}</T>
        <T v="caption" tone="mut">{t("ds.sfade.hint")}</T>
        <ScrollFadeRow ground={c.surf} testID="showcase-sfade-row">
          {/* DS «Ряд вбок с затуханием»: keys with no chosen state (a choice of one value is Segmented or a menu, А1в) */}
          <View style={{ flexDirection: "row", gap: space[2] }}>
            {FADE_KEYS.map((k, i) => <IconButton key={k} icon={k} label={t("ds.sfade.key", { n: i + 1 })} onPress={() => {}} />)}
          </View>
        </ScrollFadeRow>
      </Card>
      {/* DS А3 «Выбор клиента» (#3247): the search pinned under the header, the actions over the list, «Недавние / Все», «недавний» */}
      <Card>
        <T v="heading">{t("ds.clientPick.title")}</T>
        <T v="caption" tone="mut">{t("ds.clientPick.hint")}</T>
        <View testID="showcase-client-pick-open" style={{ alignSelf: "flex-start" }}>
          <Button label={t("ds.clientPick.open")} variant="secondary" icon="users" onPress={() => setPickOpen(true)} />
        </View>
        {picked ? <T v="caption">{t("ds.vtabs.picked", { name: picked })}</T> : null}
        <PickerSheet<string>
          visible={pickOpen}
          title={t("ds.clientPick.sheet")}
          testID="showcase-client-pick"
          value={null}
          actions={[
            { key: "new", label: t("clients.new"), queryLabel: (q) => t("pick.newClientQ", { q }), icon: "users" },
            { key: "lead", label: t("pick.newLead"), icon: "user" },
            { key: "draft", label: t("pick.draft"), icon: "draft" },
          ]}
          onAction={(k, q) => setPicked(k === "new" && q ? t("pick.newClientQ", { q }) : k)}
          items={[
            { key: "dk", label: "David Kim", subtitle: `${t("pick.client")} · ${t("pick.recent")} · 4512 Ventura Canyon Ave`, recent: true, match: "(818) 555-0142" },
            { key: "la", label: "Linda Alvarez", subtitle: `${t("pick.lead")} · ${t("pick.recent")} · 2207 Ocean Park Blvd`, recent: true, match: "(310) 555-0110" },
            { key: "rc", label: "Robert Chen", subtitle: `${t("pick.client")} · 77 Elm Ave`, match: "Chen Roofing LLC (213) 555-0199" },
            { key: "sm", label: "Sarah Mitchell", subtitle: `${t("pick.client")} · 118 Pine St`, match: "(818) 555-0177" },
          ]}
          onSelect={(k) => setPicked(k)}
          onClose={() => setPickOpen(false)}
        />
      </Card>
      <Card>
        <T v="heading">{t("ds.select.title")}</T>
        <T v="caption" tone="mut">{t("ds.select.hint")}</T>
        <SelectField testID="showcase-select-chosen" label={t("ds.select.unit")} value={unit} items={items} onChange={setUnit} />
        <SelectField testID="showcase-select-empty" label={t("ds.select.unit")} value={none} items={items} onChange={setNone} />
        <SelectField testID="showcase-select-error" label={t("ds.select.unit")} value={err} items={items} onChange={setErr} error={err ? undefined : t("ds.select.error")} />
        <ReadOnly value>
          <SelectField testID="showcase-select-readonly" label={t("ds.select.readonly")} value="ft" items={items} onChange={() => {}} />
        </ReadOnly>
        {/* §9б.2 (#3780): «Своя…» — last, its own group after a line, with the pencil; 8 values — the sheet-list */}
        <SelectField testID="showcase-select-own" label={t("ds.select.own")} value={ownUnit} items={[...items.map((i) => ({ key: i.key as string, label: i.label })), { key: "__own__", label: t("est.row.unitOwn"), own: true }]} onChange={setOwnUnit} />
        {/* А2: seven and more — the sheet-list (`select.menuMaxItems` 6, #3635) */}
        <SelectField testID="showcase-select-long" label={t("ds.select.twelve")} value={long} items={MANY.map((m) => ({ key: m, label: m }))} onChange={setLong} />
        <SelectField testID="showcase-select-tenth" label={t("ds.select.tenth")} value={tenth} items={MANY.map((m) => ({ key: m, label: m }))} onChange={setTenth} />
        <SelectField testID="showcase-select-search" label={t("ds.select.twenty")} value={twenty} items={TWENTY.map((m) => ({ key: m, label: m }))} onChange={setTwenty} />
      </Card>
      {/* DS §9б (#2412, council 23.11.2026): one field, what opens is said by its arrow — ⌄ the menu at the field, › the list */}
      <Card>
        <T v="heading">{t("ds.pick.title")}</T>
        <T v="caption" tone="mut">{t("ds.pick.hint")}</T>
        <SelectField labelOnBorder testID="showcase-pick-short" label={t("ds.pick.short")} value={short} items={SHORT.map((k, n) => ({ key: k, label: t(k), top: n === 0 }))} onChange={setShort} />
        <SelectField labelOnBorder testID="showcase-pick-long" label={t("ds.pick.long")} value={longPick} items={LONGN.map((k) => ({ key: k, label: t(k), leading: { icon: "image" as const } }))} onChange={setLongPick} />
        <ColorField labelOnBorder testID="showcase-pick-color" label={t("ds.pick.color")} value={color} onChange={setColor} colors={[{ key: "later", label: t("ds.ch.tile.later"), top: true, mark: "clock" }, { key: "none", label: t("ds.pick.noPaint"), top: true, none: true }, ...PALETTE]} />
      </Card>
      <Card>
        <T v="heading">{t("ds.count.title")}</T>
        <T v="caption" tone="mut">{t("ds.count.hint")}</T>
        {/* a part's count row (a module's property windows, DS §12.14): the name on the left, the value in the field, the count — no word of its own */}
        <View testID="showcase-count-row" style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
          <View style={{ width: component.countRowLabelW }}><T v="body" w="semibold" numberOfLines={2}>{t("ds.count.name")}</T></View>
          <View style={{ flex: 1 }}><SelectField bare testID="showcase-count-angle" label={t("ds.count.name")} value={angle} items={["30", "45", "60", "75", "90"].map((a) => ({ key: a, label: `${a}°` }))} onChange={setAngle} /></View>
          <Stepper hideLabel compact label={t("ds.count.name")} value={count} min={0} max={12} onChange={setCount} />
        </View>
      </Card>
      <Card>
        <T v="heading">{t("ds.choice.title")}</T>
        <T v="caption" tone="mut">{t("ds.choice.hint")}</T>
        {/* А1: a view of a screen or a sheet, 2–3 — a segment; А2: a value of a form field — the field with a menu; А1в: chips never choose a value */}
        {/* А1: the views of a screen («Переписка · Звонки») — `ViewSwitch` in `Screen views` */}
        <ViewSwitch testID="showcase-view-switch" value={views} onChange={setViews} items={[{ key: "threads", label: t("more.msg.threads") }, { key: "calls", label: t("nav.calls") }]} />
        <View testID="showcase-choice-few" style={{ gap: space[1] }}>
          <T v="caption" tone="mut">{t("ds.choice.few")}</T>
          <Segmented full label={t("ds.choice.few")} value={few} onChange={setFew} items={[{ key: "a", label: t("ds.choice.a") }, { key: "b", label: t("ds.choice.b") }, { key: "c", label: t("ds.choice.c") }]} />
        </View>
        <View testID="showcase-choice-many">
          <SelectField label={t("ds.choice.many")} value={one} items={items} onChange={setOne} />
        </View>
      </Card>
      <FieldGroup title={t("ds.req.title")}>
        <T v="caption" tone="mut">{t("ds.req.hint")}</T>
        <View testID="showcase-required">
          <TextField type="name" value={reqName} onChangeText={(v) => { setReqName(v); setReqDone(false); }} placeholder={t("ds.req.name")} label={t("ds.req.name")} field={form.field("name")} testID="showcase-required-name" />
          {/* a required value is a field with a menu, not chips (А1в): its error stands under it, the scroll comes to it */}
          <SelectField labelOnBorder label={t("ds.req.kind")} value={reqKind} items={[{ key: "a" as const, label: t("ds.choice.a") }, { key: "b" as const, label: t("ds.choice.b") }]} onChange={setReqKind} field={form.field("kind")} />
          <Button
            label={t("ds.req.save")}
            testID="showcase-required-save"
            onPress={() =>
              form.submit(
                [
                  ...(reqName.trim() ? [] : [{ id: "name", text: t("ds.req.nameErr") }]),
                  ...(reqKind ? [] : [{ id: "kind", text: t("ds.req.kindErr") }]),
                ],
                () => setReqDone(true),
              )
            }
          />
          {reqDone ? <StatusNote tone="ok">{t("ds.req.ok")}</StatusNote> : null}
        </View>
      </FieldGroup>
    </View>
  );
}
