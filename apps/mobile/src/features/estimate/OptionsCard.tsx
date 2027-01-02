import { useEffect, useRef, useState, type ComponentRef } from "react";
import { docMoney } from "./rowLine";
import { View } from "react-native";
import { component, rhythm, space } from "@octo/design-tokens";
import { priceGap, type CustomOption } from "@octo/estimating-engine";
import { useI18n, type DictKey } from "@/i18n";
import { Button, StatusChip, TextField } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { GroupRow } from "@/ui/groupedList";
import { HelpButton, Menu, Sheet, useToast, type MenuItem } from "@/ui/overlays";
import { Card, RowView } from "@/ui/surfaces";
import { MAX_OPTIONS, OPTION_NAME_MAX } from "@/features/estimateDoc";
import { gapMoney, twinOf } from "./compareOptions";
import { useScreenScroll } from "@/ui/requiredForm";
import { useReducedMotion } from "react-native-reanimated";
import { SheetFooter } from "@/ui/sheetFooter";

/** the five steps of «?» and the closing «Общее для всех» (DS §8.10) — the e2e reads them by these ids */
export const OPTION_HELP_STEPS = [1, 2, 3, 4, 5] as const;

type MoreKey = "recommend" | "rename" | "delete";

/**
 * «Варианты для клиента» (DS §8.10, decisions of 23.12 in #5146): the heading with «?» right after it, a card per option — its
 * name, sum and «⋯» (recommend, rename, delete), «★ Рекомендуем» and «на $X дороже Good» under the name, «Пока как Good» while a
 * copy says nothing of its own, the chosen one framed —
 * and «＋ Добавить вариант» last. One option — the screen draws no block (the way in is its «⋯»).
 * The screen owns the document; this block only says what was asked.
 */
export function OptionsCard(p: {
  options: CustomOption[];
  curId: string;
  /** each option's total, cents (the engine's, as the panel counts it) */
  totals: Record<string, number>;
  /** a signed estimate: the options are shown, not changed */
  locked?: boolean;
  /** «Экран для клиента»: the segments and the totals stay (the client compares), the owner's words and buttons go */
  clientScreen?: boolean;
  /** a variant was just added: the block scrolls into view (once per new number), then says so */
  reveal?: number;
  onRevealed?: () => void;
  /** ids of the lines with no price yet: no «дороже / дешевле» is counted while either side has one */
  unpriced?: ReadonlySet<string>;
  onPick: (id: string) => void;
  onCopy: () => void;
  onRecommend: (id: string, on: boolean) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const [help, setHelp] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  // whose menu it is — kept after it closes: the menu closes first and says what was picked a moment later (`menuPick`)
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const rowRefs = useRef(new Map<string, ComponentRef<typeof View>>());
  const scroll = useScreenScroll();
  const reduce = useReducedMotion();
  const block = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (!p.reveal) return;
    // a frame later: the new card and the row that closed are laid out
    const frame = requestAnimationFrame(() => {
      if (block.current) scroll?.scrollToNode(block.current, space[6], !reduce);
      p.onRevealed?.();
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.reveal]);
  const full = p.options.length >= MAX_OPTIONS;
  const first = p.options[0]!;
  const of = p.options.find((o) => o.id === menuFor) ?? first;

  const items: MenuItem<MoreKey>[] = [
    { key: "recommend", label: t(of.recommended ? "est.var.recommendOff" : "est.var.recommend", { name: of.name }), icon: "star", selected: !!of.recommended, testID: "est-var-act-recommend" },
    { key: "rename", label: t("est.var.rename", { name: of.name }), icon: "pencil", testID: "est-var-act-rename" },
    { key: "delete", label: t("est.var.delete", { name: of.name }), icon: "trash", destructive: true, undoable: true, testID: "est-var-act-delete" },
  ];
  const onMore = (k: MoreKey) => {
    // never another option: its own is gone (deleted meanwhile) — nothing is done
    if (of.id !== menuFor) return;
    const { id, name } = of;
    const on = !of.recommended;
    setMenu(null);
    if (k === "recommend") {
      p.onRecommend(id, on);
      if (on) toast.show(t("est.var.recommendedToast", { name }));
    } else if (k === "rename") setRenaming({ id, name });
    else p.onDelete(id);
  };
  // a name the client reads: not empty, not another option's (two «Good» side by side), at most OPTION_NAME_MAX characters
  const commitRename = () => {
    if (!renaming) return;
    const name = Array.from(renaming.name.trim()).slice(0, OPTION_NAME_MAX).join("").trim();
    if (!name) return;
    if (p.options.some((o) => o.id !== renaming.id && o.name.trim().toLowerCase() === name.toLowerCase())) return void toast.show(t("est.var.nameTaken", { name }), undefined, { tone: "bad" });
    p.onRename(renaming.id, name);
    setRenaming(null);
  };
  /** under the name: «★ Рекомендуем», then «на $90 дороже Good» — each a line of its own, only where it is true */
  const under = (o: CustomOption) => {
    const open = (x: CustomOption) => x.lines.some((l) => p.unpriced?.has(l.id));
    const gap = o.id === first.id || open(o) || open(first) ? null : priceGap(p.totals[o.id] ?? 0, p.totals[first.id] ?? 0);
    const lines = [
      ...(o.recommended ? [{ text: t("est.var.recommended"), icon: "star" as const, wrap: true, testID: `est-var-rec-${o.id}` }] : []),
      ...(gap ? [{ text: t(gap.dearer ? "est5146.var.dearer" : "est5146.var.cheaper", { sum: gapMoney(gap.cents), name: first.name }), wrap: true, testID: `est-var-gap-${o.id}` }] : []),
    ];
    return lines.length ? lines : undefined;
  };
  /** an untouched copy (the client would have nothing to choose): said in its card while the estimate can be changed */
  const twin = (o: CustomOption) => (p.locked || p.clientScreen ? undefined : twinOf(p.options, o, p.totals));

  return (
    <View ref={block} collapsable={false} testID="est-variants" style={{ marginTop: space[3], gap: rhythm.headGap }}>
      <RowView>
        <View testID="est-var-title" style={{ flexShrink: 1 }}>
          <T v="heading">{t("est.var.title")}</T>
        </View>
        {/* DS Б7: «?» right after the words it explains */}
        <HelpButton title={t("est.var.help")} onPress={() => setHelp(true)} testID="est-var-help" />
      </RowView>
      <View style={{ gap: rhythm.cardGap }}>
        {p.options.map((o) => {
          const copyOf = twin(o);
          return (
            <View
              key={o.id}
              testID={`est-var-row-${o.id}`}
              collapsable={false}
              ref={(el) => {
                if (el) rowRefs.current.set(o.id, el);
                else rowRefs.current.delete(o.id);
              }}
            >
              <Card record selected={o.id === p.curId} style={{ padding: 0, gap: 0 }}>
                <GroupRow
                  title={o.name || "—"}
                  value={docMoney(p.totals[o.id] ?? 0)}
                  lines={under(o)}
                  whole
                  onPress={() => p.onPick(o.id)}
                  testID={`est-var-total-${o.id}`}
                  current={o.id === p.curId}
                  actions={
                    p.locked || p.clientScreen
                      ? []
                      : [{ icon: "more", a11y: t("est.var.menu", { name: o.name }), testID: `est-var-more-${o.id}`, onPress: () => rowRefs.current.get(o.id)?.measureInWindow((x: number, y: number, w: number, h: number) => { setMenuFor(o.id); setMenu({ x: x + w, y, w: 0, h }); }) }]
                  }
                />
                {copyOf ? (
                  <View testID={`est-var-same-${o.id}`} style={{ paddingHorizontal: space[4], paddingBottom: space[3] }}>
                  {/* the record's status, as a line's «Нет себестоимости» — the way out is the list of lines under the cards */}
                  <StatusChip status="warn" label={t("est5146.var.same", { name: copyOf.name })} />
                </View>
              ) : null}
              </Card>
            </View>
          );
        })}
      </View>
      {p.locked || p.clientScreen ? null : (
        <View testID="est-var-copy" style={{ alignSelf: "flex-start", opacity: full ? component.dimOpacity : 1 }}>
          {/* three already: pale, does not copy; a press says why (DS §8.10) */}
          <Button label={t("est.var.add")} icon="plus" variant="ghost" accessibilityLabel={full ? `${t("est.var.add")}. ${t("est.var.max")}` : undefined} onPress={full ? () => toast.show(t("est.var.max"), undefined, { tone: "bad" }) : p.onCopy} />
        </View>
      )}
      <Menu visible={!!menu} anchor={menu} items={items} title={t("est.var.menu", { name: of.name })} onSelect={onMore} onClose={() => setMenu(null)} />
      <Sheet visible={help} onClose={() => setHelp(false)} title={t("est.var.help")}>
        <View testID="est-var-help-sheet" style={{ gap: space[3] }}>
          {OPTION_HELP_STEPS.map((n) => (
            <View key={n} testID={`est-var-step-${n}`} style={{ gap: space[1] }}>
              <T v="body" w="semibold">
                {t(`est.var.step${n}` as DictKey)}
              </T>
              <T v="caption" tone="mut">
                {t(`est.var.step${n}Text` as DictKey)}
              </T>
            </View>
          ))}
          <View testID="est-var-common" style={{ gap: space[1] }}>
            <T v="body" w="semibold">
              {t("est.var.common")}
            </T>
            <T v="caption" tone="mut">
              {t("est.var.commonText")}
            </T>
          </View>
          <SheetFooter>
            <Button label={t("common.gotIt")} full onPress={() => setHelp(false)} />
          </SheetFooter>
        </View>
      </Sheet>
      <Sheet visible={renaming !== null} onClose={() => setRenaming(null)} title={t("est.var.renameTitle")} dirty={!!renaming && renaming.name !== p.options.find((o) => o.id === renaming.id)?.name} onSave={renaming?.name.trim() ? commitRename : undefined}>
        <View testID="est-var-rename" style={{ gap: space[3] }}>
          <TextField type="title" required value={renaming?.name ?? ""} onChangeText={(name) => setRenaming((r) => (r ? { ...r, name } : r))} placeholder={t("est.var.renameTitle")} label={t("est.var.renameTitle")} float />
          <SheetFooter>
            <View testID="est-var-rename-done">
              <Button label={t("ue.doneLine")} full disabled={!renaming?.name.trim()} onPress={commitRename} />
            </View>
          </SheetFooter>
        </View>
      </Sheet>
    </View>
  );
}
