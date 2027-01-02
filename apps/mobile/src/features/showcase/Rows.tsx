import { HiddenMark } from "@/ui/dashedFrame";
import { useState } from "react";
import { useToast } from "@/ui/overlays";
import { Platform, View } from "react-native";
import { radius, size, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { useI18n, type DictKey } from "@/i18n";
import type { CustomLine } from "@octo/estimating-engine";
import { SwipeRow } from "@/features/estimate/SwipeRow";
import { finePointer } from "@/ui/pointer";
import { swipeOn } from "@/ui/swipeRowLogic";
import { LineRow, type RowApi } from "@/features/estimate/LineRow";
import type { RowView as RowLook } from "@/features/estimate/rowView";
import { noPriceMark } from "@/features/estimateDoc";
import { applyPatch, rowFigures, setHidden } from "@/features/estimateRows";
import { useRequiredForm } from "@/ui/requiredForm";
import { Segmented } from "@/ui/controls";
import { SortableList } from "@/features/SortableList";
import { moveLine, sameLayout, viewRows } from "@/features/sectionLayout";
import { ButtonPair } from "@/ui/pairs";
import { PickerSheet } from "@/ui/pickerSheet";
import { Button } from "@/ui/controls";
import { ModeRow } from "@/ui/modeRow";
import { RatePctField } from "@/features/fields";
import { PhotoStrip } from "@/features/PhotoStrip";
import { haptics } from "@/ui/haptics";
import { fillStyle } from "@/ui/fill";
import { Press, T } from "@/ui/primitives";
import { Card, RowView, SectionTitle } from "@/ui/surfaces";
import { SECTIONS } from "./registry";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { OBJECT_ICON, OBJECT_WORD, objectTitle } from "@/features/objectRow";

/** the samples of the estimate editor (DS §8.3–8.5, §8.10–8.13, Б13, §14.6): what is shown now, what comes with its component */
const PLANNED: { id: string; title: DictKey; hint: DictKey }[] = [
  { id: "section", title: "ds.rows.section", hint: "ds.rows.sectionHint" },
  { id: "variants", title: "ds.rows.variants", hint: "ds.rows.variantsHint" },
  { id: "firstHint", title: "ds.rows.firstHint", hint: "ds.rows.firstHintHint" },
  { id: "notes", title: "ds.rows.notes", hint: "ds.rows.notesHint" },
  { id: "fromTemplate", title: "ds.rows.fromTemplate", hint: "ds.rows.fromTemplateHint" },
  { id: "required", title: "ds.rows.required", hint: "ds.rows.requiredHint" },
  { id: "catalog", title: "ds.rows.catalog", hint: "ds.rows.catalogHint" },
];

const demoLines = (): CustomLine[] => [1, 2, 3, 4].map((n) => ({ id: `demo${n}`, name: String(n), group: "service", quantity: "1", unit: "ea", unitPriceCents: 0 }));

/** «Заливка» (DS «Выделение выбранного», #1306): the chosen one is a raised neutral fill with a small shadow — never `acc`, never a status colour */
function FillSample() {
  const { t } = useI18n();
  const { c } = useTheme();
  const [sel, setSel] = useState("brief");
  const items = [
    { key: "brief", label: t("ds.rows.fillA") },
    { key: "full", label: t("ds.rows.fillB") },
    { key: "sections", label: t("ds.rows.fillC") },
  ];
  return (
    <Card>
      <View testID="showcase-rows-fill" style={{ gap: space[2] }}>
        <T v="heading">{t("ds.rows.fill")}</T>
        <T v="caption" tone="mut">{t("ds.rows.fillHint")}</T>
        <RowView>
          {items.map((it) => {
            const on = sel === it.key;
            return (
              <Press
                key={it.key}
                testID={`showcase-fill-${it.key}`}
                onPress={() => setSel(it.key)}
                visibleHeight={size.controlLg}
                accessibilityRole="radio"
                accessibilityState={{ selected: on, checked: on }}
                // web: a radio is read by aria-checked
                {...({ "aria-checked": on } as object)}
                accessibilityLabel={it.label}
                style={[
                  { minHeight: size.controlLg, paddingHorizontal: space[4], borderRadius: radius.filter, alignItems: "center", justifyContent: "center" },
                  on ? fillStyle(c) : null,
                ]}
              >
                <T v="body" w={on ? "semibold" : "medium"} tone={on ? "ink" : "mut"}>
                  {it.label}
                </T>
              </Press>
            );
          })}
        </RowView>
        {/* a chosen card or day: the same frame, no check (#4890) */}
        <View testID="showcase-fill-card" style={[{ minHeight: size.hitMin, justifyContent: "center", paddingHorizontal: space[4], borderRadius: radius.inner }, fillStyle(c)]}>
          <T v="body" w="semibold">{t("ds.rows.fillCard")}</T>
        </View>
        <HiddenMark testID="showcase-hidden-mark" label={t("est.row.hidden")} />
        <View testID="showcase-fill-chosen">
          <T v="caption">{t("ds.rows.fillChosen", { name: items.find((x) => x.key === sel)!.label })}</T>
        </View>
      </View>
    </Card>
  );
}

/** the estimate line live (DS §8.3, #1307 «а»): «Кратко / Подробно», the trash, a tap opens it in place (one open),
 *  the open row's numbers in one row and «Сумма · прибыль · %», a hidden line in its dashed frame (DashedFrame) with «Скрыто от клиента» and «расход» (tests prices) */
function LineSample() {
  const { t } = useI18n();
  const toast = useToast();
  const form = useRequiredForm();
  const [look, setLook] = useState<RowLook>("brief");
  const [open, setOpen] = useState<string | null>(null);
  const [lines, setLines] = useState<CustomLine[]>(() => [
    { id: "ds-l1", name: t("ds.rows.lineA"), description: t("ds.rows.lineADesc"), group: "material", quantity: "86", unit: "LF", unitPriceCents: 1200, unitCostCents: 540 },
    { id: "ds-l2", name: t("ds.rows.lineB"), group: "service", quantity: "2", unit: "hr", unitPriceCents: 0, unitCostCents: 14000, clientVisible: false },
    // #4403, #5146, #5571: a line whose price was forgotten, with no cost either — «Нет цены · Нет себестоимости» in one line, no frame (DS §8.3)
    { id: "ds-l3", name: t("ds.rows.lineC"), group: "material", quantity: "12", unit: "ea", unitPriceCents: 0, source: noPriceMark() },
  ]);
  const api: RowApi = {
    open: (id) => setOpen((cur) => (cur === id ? null : id)),
    close: () => setOpen(null),
    change: (id, patch) => setLines((ls) => ls.map((l) => (l.id === id ? applyPatch(l, patch) : l))),
    action: (id, a) => {
      if (a === "delete") return setLines((ls) => ls.filter((l) => l.id !== id));
      if (a !== "hide" && a !== "show") return;
      const next = setHidden(lines, id, a);
      if (next === "needZero") return void toast.show(t("est.row.hideNeedZero"), undefined, { tone: "bad" });
      setLines(next);
    },
    bad: () => {},
    openInCatalog: () => {},
  };
  return (
    <Card>
      <View testID="showcase-rows-line" style={{ gap: space[2] }}>
        <T v="heading">{t("ds.rows.row")}</T>
        <T v="caption" tone="mut">{t("ds.rows.rowHint")}</T>
        <Segmented<RowLook> full value={look} onChange={setLook} items={[{ key: "brief", label: t("est2.view.brief") }, { key: "full", label: t("est2.view.full") }]} />
        {lines.map((l) => (
          <LineRow key={l.id} line={l} open={open === l.id} total={rowFigures(l, true).total} costsVisible form={form} api={api} view={look} />
        ))}
      </View>
    </Card>
  );
}

/** the swipe of an estimate row (DS Б13): under a finger — swipe it; with a mouse its actions are in the row's menu */
function SwipeSample() {
  const { t } = useI18n();
  const { c } = useTheme();
  const [last, setLast] = useState<string | null>(null);
  return (
    <Card>
      <View testID="showcase-rows-swipe" style={{ gap: space[1] }}>
        <T v="heading">{t("ds.rows.swipe")}</T>
        <T v="caption" tone="mut">{swipeOn(Platform.OS, finePointer()) ? t("ds.rows.swipeHint") : t("ds.rows.swipeWeb")}</T>
        <SwipeRow
          left={[{ key: "hide", label: t("est.row.hide"), icon: "eye", full: true, testID: "showcase-swipe-hide" }]}
          right={[
            { key: "replace", label: t("est.row.replaceShort"), icon: "refresh", testID: "showcase-swipe-replace" },
            { key: "delete", label: t("est.row.delete"), icon: "trash", tone: "bad", testID: "showcase-swipe-delete" },
          ]}
          onAct={setLast}
        >
          <View style={{ minHeight: size.rowMax, justifyContent: "center" }}>
            <T v="body" w="semibold">{t("ds.rows.swipeRow")}</T>
            <T v="caption" tone="mut">120 LF × $8.50</T>
          </View>
        </SwipeRow>
        {/* the row of a swiped list is opaque: its tone is the card's (`surfSolid` = `surf` over `bg`); the caption says what it is and where it is seen (#3571) */}
        <RowView>
          <Card style={{ flex: 1 }}>
            <T v="caption">{t("ds.rows.swipeToneCard")}</T>
          </Card>
          <View testID="showcase-swipe-solid" style={{ flex: 1, backgroundColor: c.surfSolid, borderRadius: radius.card, padding: space[3] }}>
            <T v="caption">{t("ds.rows.swipeToneSolid")}</T>
          </View>
        </RowView>
        <T v="caption" tone="mut">{t("ds.rows.swipeToneHint")}</T>
        <View testID="showcase-swipe-last">
          <T v="caption">{last ? t("ds.hap.last", { name: last }) : t("ds.hap.none")}</T>
        </View>
      </View>
    </Card>
  );
}

/** the tax of the estimate (DS §8.7, §8.7а): one totals row «% · Выкл.» with the rate by hand, the company's rate put at once (#5154); under it
 *  the row of a tax-exempt client — read only, says why (nothing is saved) */
function TaxSample() {
  const { t } = useI18n();
  const [mode, setMode] = useState<"pct" | "off">("pct");
  const [ppm, setPpm] = useState(88750);
  const modes = [{ key: "pct" as const, label: "%" }, { key: "off" as const, label: t("ue.off") }];
  return (
    <Card>
      <View testID="showcase-rows-tax" style={{ gap: space[2] }}>
        <T v="heading">{t("ds.rows.tax")}</T>
        <T v="caption" tone="mut">{t("ds.rows.taxHint")}</T>
        <ModeRow
          title={t("ue.tax")}
          modes={modes}
          mode={mode}
          off="off"
          onMode={setMode}
          field={<RatePctField unit a11yLabel={t("ue.taxRate")} ppm={ppm} onChange={setPpm} />}
          sum={mode === "off" ? "—" : t("ds.rows.taxSum")}
        />
        <ModeRow title={t("ue.tax")} modes={modes} mode="off" off="off" onMode={() => {}} sum="—" locked note={<T v="caption" tone="mut">{t("ue.taxExemptClient")}</T>} />
      </View>
    </Card>
  );
}

/** a small list to drag: the real SortableList on four sample rows (nothing is saved) */
function LiveDrag() {
  const { t } = useI18n();
  const [lines, setLines] = useState(demoLines);
  // #4590 (DS §8.2а): the quiet «＋ Позиция · Каталог» at the group's end adds a sample row right there
  const rows = viewRows({ lines, sections: [] }, new Set(), true);
  const add = () => setLines((ls) => [...ls, { ...demoLines()[0]!, id: `demo${ls.length + 1}-${Date.now()}`, name: String(ls.length + 1) }]);
  return (
    <Card>
      <View testID="showcase-rows-live" style={{ gap: space[1] }}>
        <T v="heading">{t("ds.rows.live")}</T>
        <T v="caption" tone="mut">{t("ds.rows.liveHint")}</T>
        <SortableList
          rows={rows}
          onDrop={(d) => {
            if (d.kind !== "line") return "same";
            const r = moveLine({ lines, sections: [] }, d.id, d.to);
            if (!r.ok || sameLayout({ lines, sections: [] }, r.option)) return "same";
            setLines(r.option.lines);
            return "moved";
          }}
          renderRow={(r) =>
            r.type === "line" ? (
              <View style={{ minHeight: space[8], justifyContent: "center" }}><T v="body">{`${t("ds.rows.liveItem")} ${r.line.name}`}</T></View>
            ) : r.type === "add" ? (
              <View testID="showcase-rows-add">
                <ButtonPair main={{ label: t("est.row.addShort"), icon: "plus", variant: "ghost", onPress: add }} second={{ label: t("cat.title"), icon: "catalog", variant: "ghost", onPress: add }} equal />
              </View>
            ) : null
          }
        />
      </View>
    </Card>
  );
}

/** #4590 PR-2 (DS А3 «Несколько объектов»): the real PickerSheet in its `many` mode on sample things (nothing is added) */
function ManyPick() {
  const { t, money } = useI18n();
  const [open, setOpen] = useState(false);
  const [got, setGot] = useState<string[]>([]);
  const items = ["Paint roller", "Outlet cover", "Light switch", "Drywall screws"].map((label, i) => ({ key: `s${i}`, label, subtitle: `${money(1200)} / ea` }));
  return (
    <Card>
      <View testID="showcase-rows-many" style={{ gap: space[2] }}>
        <Button label={t("e4590.dsMany")} icon="catalog" variant="secondary" onPress={() => setOpen(true)} />
        {got.length ? <T v="caption" tone="mut">{got.map((k) => items.find((x) => x.key === k)?.label).join(", ")}</T> : null}
        <PickerSheet<string>
          visible={open}
          title={t("e4590.dsMany")}
          items={items}
          value={null}
          onSelect={() => {}}
          onClose={() => setOpen(false)}
          many={{ label: (n) => t("e4590.addN", { n }), onApply: setGot, start: t("e4590.pickMany"), hint: t("e4590.manyHint") }}
          testID="showcase-many-picker"
        />
      </View>
    </Card>
  );
}

/** Estimate rows and lists (DS §8.3): the drag feel is live; the rest are named here and come with their components. */
export function RowsSection() {
  const { t, day, moneyWhole } = useI18n();
  const s = SECTIONS.find((x) => x.id === "rows")!;
  const [last, setLast] = useState<string | null>(null);
  const feel = (id: "light" | "medium" | "selection", label: DictKey) => (
    <View key={id} testID={`showcase-rows-feel-${id}`}>
      <Button
        label={`${t("ds.hap.feel")}: ${t(label)}`}
        variant="secondary"
        onPress={() => {
          haptics[id]();
          setLast(t(label));
        }}
      />
    </View>
  );
  return (
    <View testID="showcase-rows" style={{ gap: space[3] }}>
      <SectionTitle title={`${t(s.title)} · ${s.ds}`} />
      <Card>
        <T v="heading">{t("ds.rows.drag")}</T>
        <T v="caption" tone="mut">{Platform.OS === "web" ? t("ds.hap.web") : t("ds.rows.dragHint")}</T>
        {feel("light", "ds.rows.dragLight")}
        {feel("medium", "ds.rows.dragMedium")}
        {feel("selection", "ds.rows.dragBorder")}
        <View testID="showcase-rows-last">
          <T v="caption">{last ? t("ds.hap.last", { name: last }) : t("ds.hap.none")}</T>
        </View>
        <T v="caption" tone="mut">{t("ds.rows.dragNone")}</T>
      </Card>
      <Card>
        <View testID="showcase-rows-photoTile" style={{ gap: space[1] }}>
          <T v="heading">{t("ds.rows.photoTile")}</T>
          <T v="caption" tone="mut">{t("ds.rows.photoTileHint")}</T>
          <PhotoStrip photos={[]} onAdd={() => {}} />
        </View>
      </Card>
      <Card>
        {/* #3076: the same thumbnails wrapped into rows — the client's «Фото и файлы» (DS §8.6а) */}
        <View testID="showcase-rows-photoGrid" style={{ gap: space[1] }}>
          <T v="heading">{t("c3076.ds.grid")}</T>
          <T v="caption" tone="mut">{t("c3076.ds.gridHint")}</T>
          <PhotoStrip grid photos={["g1", "g2", "g3", "g4", "g5", "g6"].map((id, i) => ({ id, kind: i < 3 ? "before" : "after" }))} />
        </View>
      </Card>
      {/* DS §6.1а (#4045; #4694 — only the passive plates now): the nested corners live — a cell in the card rounds 16 − 16 → 4 (the floor), what lies in the cell → 4 */}
      <Card>
        <View testID="showcase-rows-nest" style={{ gap: space[2] }}>
          <T v="heading">{t("c4045.ds.nest")}</T>
          <T v="caption" tone="mut">{t("c4045.ds.nestHint")}</T>
          <Card inner>
            <T v="body" w="semibold">{t("c4045.ds.nestInner")}</T>
            <Card inner>
              <T v="caption">{t("c4045.ds.nestDeep")}</T>
            </Card>
          </Card>
        </View>
      </Card>
      {/* DS §12.18 (#4317, founder 13.12: «крупно тип и номер»): a row of an object says what it is — its kind's icon, «Тип номер» the title */}
      <Card>
        <View testID="showcase-rows-objectRow" style={{ gap: space[2] }}>
          <T v="heading">{t("row4317.ds.title")}</T>
          <T v="caption" tone="mut">{t("row4317.ds.hint")}</T>
          <ListGroup separate>
            <GroupRow lead={{ icon: OBJECT_ICON.visit }} title={objectTitle("visit", t(OBJECT_WORD.visit), day(new Date().toISOString()))} subtitle={`${t("row4317.ds.sample")} · 1:30–3:30 PM · Alex`} status={{ status: "info", label: t("st.scheduled") }} />
            <GroupRow lead={{ icon: OBJECT_ICON.job }} title={objectTitle("job", t(OBJECT_WORD.job), "JOB-0002")} subtitle={`${t("row4317.ds.sample")} · ${t("st.scheduled")}`} value={moneyWhole(68000)} />
            <GroupRow lead={{ icon: OBJECT_ICON.estimate }} title={objectTitle("estimate", t(OBJECT_WORD.estimate), "EST-0004")} subtitle={t("row4317.ds.sample")} status={{ status: "ok", label: t(OBJECT_WORD.estimate) }} />
            <GroupRow lead={{ icon: OBJECT_ICON.invoice }} title={objectTitle("invoice", t(OBJECT_WORD.invoice), "INV-0101")} subtitle={t("row4317.ds.sample")} value={moneyWhole(68000)} />
          </ListGroup>
        </View>
      </Card>
      <TaxSample />
      <LineSample />
      <SwipeSample />
      <FillSample />
      <LiveDrag />
      <ManyPick />
      {PLANNED.map((p) => (
        <Card key={p.id}>
          <View testID={`showcase-rows-${p.id}`} style={{ gap: space[1] }}>
            <T v="heading">{t(p.title)}</T>
            <T v="caption" tone="mut">{t(p.hint)}</T>
            <View testID={`showcase-rows-${p.id}-soon`}>
              <T v="caption">{t("ds.rows.soon")}</T>
            </View>
          </View>
        </Card>
      ))}
    </View>
  );
}
