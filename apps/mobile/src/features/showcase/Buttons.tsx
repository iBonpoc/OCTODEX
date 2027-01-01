import { socialButtons } from "@/cloud/socialAuth";
import { SocialButtons } from "@/features/SocialButtons";
import { useState } from "react";
import { useSharedValue } from "react-native-reanimated";
import { Platform, View } from "react-native";
import { component, motion, size, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { Fab } from "@/nav/Fab";
import { ActionBar, CardBar } from "@/ui/actionBar";
import { ButtonPair, ButtonRow } from "@/ui/pairs";
import { PlateStat, SummaryPlate } from "@/ui/summaryPlate";
import { Toolbar, ToolButton, type ToolbarFold } from "@/ui/toolbar";
import { Button, IconButton, StatusChip } from "@/ui/controls";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { ActionRow } from "@/ui/multiValueField";
import { Icon, Press, T } from "@/ui/primitives";
import { DEFAULT_TAX, computeAllOptional, computeCustomOption, type CustomOption, type CustomSettings } from "@octo/estimating-engine";
import { TotalsBreakdown } from "@/features/estimate/TotalsBreakdown";
import { ownProfit } from "@/features/estimate/ownProfit";
import { totalsRows } from "@/features/estimate/totalsRows";

import { Card, RowView, SectionTitle } from "@/ui/surfaces";
import { UnsavedAskSheet } from "@/ui/unsavedAskSheet";
import { SECTIONS } from "./registry";

// a sample estimate for «Итого ˅» (тестовые цены, rule 9): a line, an add-on, a 10 % discount and deposit
const SAMPLE: CustomOption = {
  id: "showcase",
  name: "Good",
  lines: [
    { id: "s1", name: "Install railing (тестовые)", group: "labor", quantity: "1", unit: "ea", unitPriceCents: 100000, unitCostCents: 60000 },
    { id: "s2", name: "Extended warranty (тестовые)", group: "service", quantity: "1", unit: "ea", unitPriceCents: 50000, unitCostCents: 20000, optional: true },
  ],
};
const SAMPLE_SETTINGS: CustomSettings = { discount: { kind: "pct", value: "0.1" }, tax: DEFAULT_TAX, deposit: { kind: "pct", bps: 1000 } };

/**
 * Buttons (DS §7): every kind and every state, each one pressable — the counter says it was pressed. Sizes are the live
 * tokens: the label under a sample names the token and its number.
 */
export function ButtonsSection() {
  const { t } = useI18n();
  const s = SECTIONS.find((x) => x.id === "buttons")!;
  const [n, setN] = useState(0);
  const [active, setActive] = useState(false);
  // `iconTurn` (#4101): a compass — the icon turned live; a press turns it 36° and back
  const turn = useSharedValue(Math.PI / 5);
  const [barOpen, setBarOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const { money } = useI18n();
  // #4661 PR-3 (DS §7.4): a press whose work goes — a send that answers in 1.5 s
  const work = () => new Promise<void>((res) => setTimeout(() => { press(); res(); }, 1500));
  const sampleTotals = computeCustomOption(SAMPLE, SAMPLE_SETTINGS);
  const rows = totalsRows({ totals: sampleTotals, allOptional: computeAllOptional(SAMPLE, SAMPLE_SETTINGS) });
  const own = ownProfit({ option: SAMPLE, settings: SAMPLE_SETTINGS, show: true, title: (s) => s.title ?? "", loose: "" });
  const press = () => setN((x) => x + 1);
  const b = component.button;
  const { c } = useTheme();
  const sample = (id: string, caption: string, node: React.ReactNode) => (
    <View key={id} testID={`showcase-btn-${id}`} style={{ gap: space[1] }}>
      {node}
      <T v="caption" tone="mut">
        {caption}
      </T>
    </View>
  );
  return (
    <View testID="showcase-buttons" style={{ gap: space[3] }}>
      <SectionTitle title={`${t(s.title)} · ${s.ds}`} />
      <Card>
        <View testID="showcase-btn-counter">
          <T v="heading">{t("ds.btn.pressed", { n })}</T>
        </View>
        <T v="caption" tone="mut">{t("ds.btn.hint", { scale: motion.pressScale, hit: size.hitMin })}</T>
      </Card>
      {/* #4750 (DS §19а): the canvas' plate and toolbar, as the canvas draws them */}
      <Card>
        <SectionTitle title={t("ds.cv.title")} />
        <View testID="showcase-btn-plate" style={{ gap: space[2] }}>
          <T v="caption" tone="mut">{t("ds.cv.plate")}</T>
          <SummaryPlate label="86′ · 30′" onPress={press} alert={{ text: t("ds.cv.check", { n: 2 }), onPress: press }}>
            <PlateStat icon="xsK" text="line 86′" color={c.drawing.story[0]} />
            <PlateStat icon="downspout" text="drop 30′" color={c.drawing.part.ds} />
          </SummaryPlate>
          <T v="caption" tone="mut">{t("ds.cv.plateNoDs")}</T>
          <SummaryPlate label="86′" onPress={press} then={{ children: <View style={{ flexDirection: "row", alignItems: "center", gap: space[1] }}><Icon name="plus" s={size.iconSm} color={c.ink} /><Icon name="downspout" s={size.iconSm} color={c.ink} /></View>, onPress: press, label: t("ds.cv.putDs") }} alert={{ text: t("ds.cv.check", { n: 2 }), onPress: press }}>
            <PlateStat icon="xsK" text="line 86′" color={c.drawing.story[0]} />
          </SummaryPlate>
          <T v="caption" tone="mut">{t("ds.cv.plateOk")}</T>
          <SummaryPlate label="86′ · 30′" onPress={press}>
            {[56, 30].map((n, j) => <PlateStat key={n} text={`line ${n}′`} color={c.drawing.story[j]!} />)}
            <PlateStat icon="downspout" text="drop 30′" color={c.drawing.part.ds} />
          </SummaryPlate>
        </View>
        <View testID="showcase-btn-toolbar" style={{ gap: space[2] }}>
          <T v="caption" tone="mut">{t("ds.cv.tools")}</T>
          <FoldingToolbar />
        </View>
        <View testID="showcase-btn-shrink" style={{ gap: space[2] }}>
          <T v="caption" tone="mut">{t("ds.cv.shrink")}</T>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space[2], maxWidth: "60%" }}>
            <Button label={t("ds.cv.long")} variant="secondary" shrink onPress={press} />
            <IconButton icon="camera" label="Photo" badge={{ n: 3 }} onPress={press} />
          </View>
        </View>
      </Card>
      <Card>
        {/* #5523: over a drawing — who and where in two small lines, the link in the same place, and the saved mark in the button's own width */}
        <View testID="showcase-btn-over" style={{ gap: space[2] }}>
          <T v="caption" tone="mut">{t("ds.cv.over")}</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space[2] }}>
            <Button label="Kevin Brooks" lines="1420 Oak St" variant="over" onPress={press} />
            <Button label={t("mod.gutters.draw.toLead")} lines={t("mod.gutters.draw.toLead2")} variant="outline" onPress={press} />
          </View>
        </View>
      </Card>
      <Card>
        <View testID="showcase-btn-saved" style={{ gap: space[2] }}>
          <T v="caption" tone="mut">{t("ds.cv.saved")}</T>
          <Button label={t("mod.gutters.view.done")} size="bar" saved={t("mod.gutters.draw.savedDone")} />
        </View>
      </Card>
      {/* #4661 PR-3: the button that works (DS §7.4) and the one question about unsaved work (DS Б1) */}
      <Card>
        <View testID="showcase-btn-busy" style={{ gap: space[2] }}>
          <T v="heading">{t("ds.btn.busy")}</T>
          <T v="caption" tone="mut">{t("ds.btn.busyHint")}</T>
          <Button testID="showcase-btn-busy-ok" label={t("ds.btn.busyOk")} full waits onPress={work} />
        </View>
      </Card>
      <Card>
        <View testID="showcase-btn-ask-card" style={{ gap: space[2] }}>
          <T v="heading">{t("ds.btn.askTitle")}</T>
          <T v="caption" tone="mut">{t("ds.btn.askHint")}</T>
          <Button testID="showcase-btn-ask" label={t("ds.btn.ask")} variant="secondary" full onPress={() => setAskOpen(true)} />
        </View>
      </Card>
      <UnsavedAskSheet
        visible={askOpen}
        text={t("unsaved.screenText")}
        onSave={() => setAskOpen(false)}
        onDiscard={() => setAskOpen(false)}
        onKeep={() => setAskOpen(false)}
      />
      <Card>
        <View testID="showcase-btn-actionbar" style={{ gap: space[2] }}>
          <T v="heading">{t("ds.btn.bar")}</T>
          <T v="caption" tone="mut">{t("ds.btn.barHint")}</T>
          <ActionBar
            summary={
              // «Итого ˅» (DS §8.9, #1362): live — the engine counts a sample estimate (тестовые цены)
              <View style={{ gap: space[1] }}>
                {barOpen ? <TotalsBreakdown client={rows.filter((r) => r.key !== "total")} own={own} testID="showcase-bar-breakdown" /> : null}
                <Press onPress={() => setBarOpen((o) => !o)} visibleHeight={size.hitMin} accessibilityRole="button" accessibilityState={{ expanded: barOpen }} {...({ "aria-expanded": barOpen } as object)} testID="showcase-bar-total">
                  <RowView style={{ justifyContent: "space-between", minHeight: size.hitMin }}>
                    <T v="body" tone="mut">{t("ue.total")}</T>
                    <RowView gap={space[1]}>
                      <T v="body" w="semibold" tabular>{money(sampleTotals.total)}</T>
                      <Icon name={barOpen ? "chevronUp" : "chevronDown"} s={size.iconSm} />
                    </RowView>
                  </RowView>
                </Press>
              </View>
            }
            second={<Button label={t("ds.btn.secondary")} size="bar" variant="secondary" full onPress={press} />}
            main={<Button label={t("ds.btn.primary")} size="bar" full onPress={press} />}
          />
          <T v="caption" tone="mut">{t("ds.btn.barOne")}</T>
          <ActionBar main={<Button label={t("ds.btn.primary")} size="bar" full onPress={press} />} />
        </View>
      </Card>
      {/* CardBar (#4692): the object card's bar — the hint, Call · Text · Route and the one yellow main step on the rest; without a main step the
          side buttons alone */}
      <Card>
        <View style={{ gap: space[2] }}>
          <CardBar
            testID="showcase-cardbar"
            hint={{ strong: t("inbox.waiting", { m: "4 min" }), text: t("ds.btn.primary"), tone: "warn", icon: "clock" }}
            side={[
              { icon: "phone", label: t("client.call"), onPress: press, testID: "showcase-cardbar-call" },
              { icon: "text", label: t("nav.comms.sms"), onPress: press, testID: "showcase-cardbar-text" },
              { icon: "directions", label: t("client.route"), onPress: press, testID: "showcase-cardbar-route" },
            ]}
            main={{ label: t("ds.btn.primary"), onPress: press, testID: "showcase-cardbar-main" }}
          />
          <CardBar
            testID="showcase-cardbar-nomain"
            side={[
              { icon: "phone", label: t("client.call"), onPress: press },
              { icon: "text", label: t("nav.comms.sms"), onPress: press },
              { icon: "directions", label: t("client.route"), onPress: press },
            ]}
          />
        </View>
      </Card>
      {/* ButtonPair (#2350): two short labels — a row of halves; a label that does not fit its half — the column, the main one first */}
      <Card>
        <ButtonPair testID="showcase-btn-pair" main={{ label: t("ds.btn.primary"), icon: "check", onPress: press }} second={{ label: t("ds.btn.secondary"), variant: "secondary", onPress: press }} />
        <ButtonPair testID="showcase-btn-pair-long" main={{ label: t("ds.btn.pairLong"), onPress: press }} second={{ label: t("ds.btn.ghost"), variant: "ghost", onPress: press }} />
        {/* keepRow (#5372): never a column — a long label takes two lines in its half */}
        <ButtonPair keepRow testID="showcase-btn-pair-kept" main={{ label: t("ds.btn.pairLong"), onPress: press }} second={{ label: t("ds.btn.secondary"), variant: "secondary", onPress: press }} />
        {/* first (#5374): a third way of one choice — always one row of equal shares */}
        <ButtonPair keepRow fill testID="showcase-btn-pair-three" first={{ label: t("r5374.call"), icon: "phone", variant: "secondary", onPress: press }} second={{ label: t("r5374.email"), icon: "mail", variant: "secondary", onPress: press }} main={{ label: t("r5374.sms"), icon: "sms", onPress: press }} />
      </Card>
      {/* ButtonRow (#4892): four quiet ways to add in ONE row — the words alone on a phone, with icons from 480 */}
      <Card>
        <T v="caption" tone="mut">{t("ds.btn.row")}</T>
        <ButtonRow
          testID="showcase-btn-row"
          items={[
            { id: "showcase-btn-row-new", props: { label: t("ds.btn.rowNew"), icon: "plus", variant: "secondary", onPress: press } },
            { props: { label: t("cat.title"), icon: "catalog", variant: "secondary", onPress: press } },
            { props: { label: t("est2.add.section"), icon: "sections", variant: "secondary", onPress: press } },
            { props: { label: t("px3.est.template"), icon: "template", variant: "secondary", onPress: press } },
          ]}
        />
      </Card>
      {/* §7.5 (#3064, founder 27.11): no column of buttons — the wrong example on purpose (a listed exception of the guard), then the right one */}
      <Card>
        <View testID="showcase-btn-column" style={{ gap: space[3] }}>
          <T v="heading">{t("ds.btn.col")}</T>
          <StatusChip status="bad" label={t("ds.btn.colWrong")} soft />
          <View style={{ gap: space[2] }}>
            <Button label={t("ds.btn.colA")} icon="sliders" variant="secondary" onPress={press} />
            <Button label={t("ds.btn.colB")} icon="box" variant="secondary" onPress={press} />
            <Button label={t("ds.btn.colC")} icon="note" variant="secondary" onPress={press} />
            <Button label={t("ds.btn.colMain")} icon="check" onPress={press} />
          </View>
          <StatusChip status="ok" label={t("ds.btn.colRight")} soft />
          <Button label={t("ds.btn.colMain")} icon="check" onPress={press} />
          <ListGroup title={t("ds.btn.colGroup")}>
            <GroupRow title={t("ds.btn.colA")} lead={{ icon: "sliders" }} chevron onPress={press} />
            <GroupRow title={t("ds.btn.colB")} lead={{ icon: "box" }} chevron onPress={press} />
            <GroupRow title={t("ds.btn.colC")} lead={{ icon: "note" }} chevron onPress={press} />
          </ListGroup>
          {/* the rare dangerous action — the last row of its own group, a red word (ActionRow inGroup) */}
          {/* #5146: a row that leads on — «›», one look with the switch row above it */}
          <ActionRow next label={t("est.row.openInCatalog")} onPress={press} />
          <ListGroup>
            <View testID="showcase-btn-column-danger">
              <ActionRow inGroup tone="acc" icon="plus" label={t("chg.ov.add")} onPress={press} />
              <ActionRow inGroup tone="bad" label={t("mod.disable")} onPress={press} />
            </View>
          </ListGroup>
        </View>
      </Card>
      <Card>
        <T v="heading">{t("ds.btn.kinds")}</T>
        {sample("primary", t("ds.btn.primaryNote"), <Button label={t("ds.btn.primary")} onPress={press} />)}
        {sample("secondary", t("ds.btn.secondaryNote"), <Button label={t("ds.btn.secondary")} variant="secondary" onPress={press} />)}
        {sample("outline", t("ds.btn.outlineNote"), <Button label={t("ds.btn.outline")} variant="outline" onPress={press} />)}
        {sample("ghost", t("ds.btn.ghostNote"), <Button label={t("ds.btn.ghost")} variant="ghost" onPress={press} />)}
        {sample("ghost-acc", t("ds.btn.ghostAccNote"), <Button label={t("job5.lines.add")} icon="plus" size="sm" variant="ghost" tone="acc" onPress={press} />)}
        {sample("danger", t("ds.btn.dangerNote"), <Button label={t("ds.btn.danger")} variant="danger" onPress={press} />)}
        {sample("icon", t("ds.btn.iconNote", { n: b.glyph }), <Button label={t("ds.btn.withIcon")} icon="plus" variant="secondary" onPress={press} />)}
      </Card>
      <Card>
        <T v="heading">{t("ds.btn.sizes")}</T>
        {sample("size-phone", t("ds.btn.sizeNote", { name: "component.button.phone", h: b.phone, hit: b.hit }), <Button label={t("ds.btn.phone")} size="phone" variant="secondary" onPress={press} />)}
        {sample("size-md", t("ds.btn.sizeNote", { name: "component.button.md", h: b.md, hit: b.hit }), <Button label={t("ds.btn.md")} size="md" variant="secondary" onPress={press} />)}
        {sample("size-sm", t("ds.btn.sizeNote", { name: "component.button.sm", h: b.sm, hit: b.hit }), <Button label={t("ds.btn.sm")} size="sm" variant="secondary" onPress={press} />)}
      </Card>
      <Card>
        <T v="heading">{t("ds.btn.states")}</T>
        {sample("state-normal", t("ds.btn.normalNote"), <Button label={t("ds.btn.normal")} onPress={press} />)}
        {sample("state-disabled", t("ds.btn.disabledNote"), <Button label={t("ds.btn.disabled")} disabled onPress={press} />)}
        <T v="caption" tone="mut">{t("ds.btn.waitingNote")}</T>
      </Card>
      <Card>
        <T v="heading">{t("ds.btn.round")}</T>
        <RowView>
          <View testID="showcase-btn-iconbutton" style={{ gap: space[1] }}>
            <IconButton icon="phone" label={t("ds.btn.iconButton")} onPress={press} />
            <T v="caption" tone="mut">{`component.roundButton.header ${component.roundButton.header}`}</T>
          </View>
          <View testID="showcase-btn-iconbutton-active" style={{ gap: space[1], flex: 1 }}>
            <IconButton icon="star" label={t("ds.btn.iconButtonActive")} active={active} onPress={() => { setActive((v) => !v); press(); }} />
            <T v="caption" tone="mut">{t("ds.btn.toggle")}</T>
          </View>
          <View testID="showcase-btn-iconturn" style={{ gap: space[1], flex: 1 }}>
            <IconButton icon="compass" iconTurn={turn} label={t("ds.btn.iconTurn")} onPress={() => { turn.value = turn.value ? 0 : Math.PI / 5; press(); }} />
            <T v="caption" tone="mut">{t("ds.btn.iconTurnNote")}</T>
          </View>
        </RowView>
        {sample("fab", t("ds.btn.fabNote", { h: component.header.circle }), <Fab placement="header" set="home" />)}
        {/* #1822 (DS §8.0): the sign-in screen's buttons, live — Apple's own button only where Apple draws it (iPhone / iPad) */}
        {sample("social", t("c1822.dsNote"), <SocialButtons apple={socialButtons({ os: Platform.OS, appleAvailable: Platform.OS === "ios", googleWindow: true }).apple} google busy={false} onPress={press} />)}
      </Card>
    </View>
  );
}

/** the toolbar as it works (#5559): a press on the tool in use or on the floor folds the row out in place of the neighbours, the plate keeps its size; the words go to the plate above */
function FoldingToolbar() {
  const { t } = useI18n();
  const { c } = useTheme();
  const [tool, setTool] = useState<"look" | "line">("line");
  const [kind, setKind] = useState(0);
  const [floor, setFloor] = useState(0);
  const [open, setOpen] = useState<"line" | "floor" | null>(null);
  const close = () => setOpen(null);
  const pic = ["pencil", "ruler", "compass"] as const;
  const kinds = pic.map((icon, n) => ({ key: `k${n}`, icon, word: `Kind ${n + 1}`, selected: kind === n, onPress: () => { setKind(n); close(); } }));
  const floors = [0, 1, 2, 3].map((n) => ({ key: `f${n}`, word: `Fl ${n + 1}`, bar: c.drawing.story[n]!, selected: floor === n, onPress: () => { setFloor(n); close(); } }));
  const fold: ToolbarFold | null = !open ? null
    : open === "floor" ? { at: "floor", head: { icon: "close", label: t("common.close"), onPress: close }, options: floors, onClose: close }
    : { at: "line", head: { icon: "sliders", word: t("ds.cv.foldSet"), label: t("ds.cv.foldSet"), onPress: close }, options: kinds, onClose: close };
  return (
    <View style={{ gap: space[2], alignItems: "flex-start" }}>
      <SummaryPlate label="86′" say={fold ? (open === "floor" ? `Fl ${floor + 1}` : `Line: Kind ${kind + 1}`) : undefined} alert={{ text: t("ds.cv.check", { n: 2 }), onPress: close }}>
        <PlateStat icon="xsK" text="line 86′" color={c.drawing.story[0]} />
      </SummaryPlate>
      <Toolbar
        testID="showcase-fold"
        fold={fold}
        cells={[
          { id: "look", icon: "eye", label: "Look", selected: tool === "look", onPress: () => setTool("look") },
          { id: "line", icon: pic[kind], label: "Line", say: "Line", selected: tool === "line", opens: tool === "line", onPress: () => (tool === "line" ? setOpen("line") : setTool("line")) },
          { id: "floor", body: `Fl ${floor + 1}`, bar: c.drawing.story[floor], label: `Floor ${floor + 1}`, opens: true, onPress: () => setOpen("floor") },
          { id: "undo", icon: "undo", label: "Undo", onPress: close },
          { id: "redo", icon: "redo", label: "Redo", disabled: true, off: true, onPress: close },
          { id: "bin", icon: "trash", label: "Delete", disabled: true, off: true, onPress: close },
        ]}
        end={<View style={{ minHeight: size.hitMin, justifyContent: "center" }}><Icon name="grip" s={size.iconMd} color={c.ink} /></View>}
      />
      {/* one cell alone, with its word */}
      <ToolButton icon="eye" label="Look" word selected={false} onPress={close} />
    </View>
  );
}
