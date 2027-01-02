import { memo, useEffect, useState } from "react";
import { View } from "react-native";
import { size, space } from "@octo/design-tokens";
import type { EstimateSection } from "@octo/estimating-engine";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { IconButton, TextField } from "@/ui/controls";
import { Menu, type MenuItem } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { useScreenScroll } from "@/ui/requiredForm";
import { RowView } from "@/ui/surfaces";
import { GroupHead } from "@/ui/groupedList";
import { useRef, type ComponentRef } from "react";

/**
 * The heading of a section of the estimate (DS §8.5): the title, the total on the right, «˅» to fold it, «⋯». Folded it reads
 * «Крыша · Позиций: 5 · $2,340.00». The title is renamed in place (a field in the heading). The screen owns what the actions do.
 */
export type SectionAction = "rename" | "addSub" | "up" | "down" | "delete";

export interface SectionApi {
  toggle: (id: string) => void;
  action: (id: string, a: SectionAction) => void;
  /** the new title of the section; empty — it stays as it was */
  rename: (id: string, title: string) => void;
}

export interface SectionHeaderProps {
  section: EstimateSection;
  depth: 0 | 1;
  /** the words shown: the person's title, a kind's name from the dictionary, or «Без названия» */
  title: string;
  /** none — nothing in it is sold: `spent` alone */
  total?: string;
  /** what its expenses cost, a minus: quiet, under the sum (#5571) */
  spent?: string;
  /** it has a place to go up / down to */
  up?: boolean;
  down?: boolean;
  lineCount: number;
  /** #2363: a group title over its card keeps a gap above it (not the first row) */
  gapAbove?: boolean;
  collapsed: boolean;
  renaming: boolean;
  /** a signed estimate: the heading can be folded, nothing else (no «⋯», no rename) */
  locked?: boolean;
  api: SectionApi;
}

function SectionHeaderView(p: SectionHeaderProps) {
  const { t } = useI18n();
  const { c } = useTheme();
  const s = p.section;
  const [anchor, setAnchor] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [draft, setDraft] = useState(s.title ?? "");
  const moreRef = useRef<ComponentRef<typeof View>>(null);
  const rootRef = useRef<ComponentRef<typeof View>>(null);
  const scroll = useScreenScroll();
  const [ready, setReady] = useState(false);
  // opening the rename: the draft is the title as it stands now (not as it was when the heading first drew), the heading is
  // brought into view FIRST and the field is made after (a field that takes the focus out of sight makes the browser scroll,
  // and the scroll closes the keyboard and the field — #1241)
  useEffect(() => {
    if (!p.renaming) return void setReady(false);
    setDraft(s.title ?? "");
    const node = rootRef.current;
    if (!node || !scroll) return void setReady(true);
    let live = true;
    scroll.scrollToNode(node, space[8], false, () => live && setReady(true));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.renaming]);
  const isModule = s.kind === "module";
  // #5571 (the founder 31.12: «сумма за материалы, потом 3 точки, потом 6 точек»): «Материалы / Работа / Другое» — the word and the sum, nothing else; what
  // can be done with the group is in its menu: a hold, a right click (the context-menu key too), the screen reader's actions
  const plain = !!s.kind && !isModule;
  const items: MenuItem<SectionAction>[] = [
    { key: "rename", label: t("est.sec.rename"), icon: "pencil", testID: `est-sec-act-rename-${s.id}` },
    ...(isModule ? [] : ([
      ...(p.depth === 0 ? [{ key: "addSub" as const, label: t("est.sec.addSub"), icon: "plus" as const, testID: `est-sec-act-addSub-${s.id}` }] : []),
      // #4590 (rule 34, DS §8.2а): adding a line here is the group's own «＋ Позиция · Каталог» row at its end — not again in «⋯»
    ] as MenuItem<SectionAction>[])),
    ...(plain && p.up ? [{ key: "up" as const, label: t("est.sec.moveUp"), icon: "chevronUp" as const, testID: `est-sec-act-up-${s.id}` }] : []),
    ...(plain && p.down ? [{ key: "down" as const, label: t("est.sec.moveDown"), icon: "chevronDown" as const, testID: `est-sec-act-down-${s.id}` }] : []),
    { key: "delete", label: t(plain ? "lk5571.delGroup" : "est.sec.delete"), icon: "trash", destructive: true, undoable: true, testID: `est-sec-act-delete-${s.id}` },
  ];
  const commit = () => p.api.rename(s.id, draft);
  const openMenu = () => rootRef.current?.measureInWindow((x: number, y: number, w: number, h: number) => setAnchor({ x, y, w, h }));
  const held = plain && !p.locked && !p.renaming;
  return (
    // #2363 (founder 21.11: «разделители групп некрасиво, непонятно»; both design reviews): a top section is the TITLE OVER its card —
    // no band: the chevron, the kind's icon, the word and «· N» on the left, «⋯», the group's sum on the right in the column of the lines' sums
    <View ref={rootRef} collapsable={false} testID={`est-section-${s.id}`} style={{ paddingLeft: p.depth === 1 ? space[4] : 0, paddingVertical: space[1] }} accessibilityRole="header" {...(held ? ({ onContextMenu: (e: { preventDefault: () => void }) => { e.preventDefault(); openMenu(); } } as object) : null)}>
      <RowView style={{ minHeight: size.rowMin }}>
        {p.renaming && ready ? (
          <View style={{ flex: 1, gap: space[1] }}>
            <TextField type="title" value={draft} onChangeText={setDraft} placeholder={t("est.sec.nameLabel")} label={t("est.sec.nameLabel")} float autoFocus selectOnFocus onSubmit={commit} onBlurText={commit} testID={`est-sec-name-${s.id}`} />
            <T v="caption" tone="mut">
              {t("est.sec.nameHint")}
            </T>
          </View>
        ) : (
          // #2387: the same title as every group of the app (GroupHead): «˅», the kind's icon, the word 17/700 and its CountPill;
          // the group's sum 17/700 on the right in the column of the lines' sums; «⋯» a quiet icon over the lines' trash
          <View style={{ flex: 1, minWidth: 0, paddingLeft: space[4], paddingRight: plain || p.locked ? space[4] : 0 }}>
            <GroupHead
              title={p.title}
              // founder 21.11 («двоечка наезжает на цифру»): the count only on a folded group (DS §8.5) — an open one shows its lines
              count={p.collapsed ? p.lineCount : undefined}
              value={p.total}
              valueNote={p.spent}
              fold={{ after: true, open: !p.collapsed, onToggle: () => p.api.toggle(s.id), label: held ? p.title : t("est.sec.toggle"), testID: `est-sec-toggle-${s.id}`, ...(held ? { onHold: openMenu, actions: items.map((x) => ({ name: x.key, label: x.label })), onAction: (k: string) => p.api.action(s.id, k as SectionAction) } : {}) }}
              actions={p.locked || plain ? null : (
                // in the column of the lines' trash: by the «⠿» at the right edge
                <View ref={moreRef} collapsable={false} testID={`est-sec-menu-${s.id}`} style={{ marginLeft: space[2], width: size.hitMin, alignItems: "center" }}>
                  <IconButton bare icon="more" label={t("est.sec.menu")} onPress={() => moreRef.current?.measureInWindow((x: number, y: number, w: number, h: number) => setAnchor({ x, y, w, h }))} />
                </View>
              )}
            />
          </View>
        )}
      </RowView>
      <Menu visible={!!anchor} anchor={anchor} items={items} onSelect={(a) => p.api.action(s.id, a)} onClose={() => setAnchor(null)} />
    </View>
  );
}

export const SectionHeader = memo(SectionHeaderView);

/**
 * #5146 А13 (founder 23.12: «должна быть возможность переименовать»): the quiet heading «Без раздела» with «⋯ → Назвать раздел»,
 * the title typed in place as a section's own. No «⋯» — a signed estimate, the limit of sections, only a module's lines in it.
 */
export function LooseHeader({ canName, total, spent, onName }: { canName: boolean; /** its figures, by the one rule of every group (`groupSum`) */ total?: string; spent?: string; onName: (title: string) => void }) {
  const { t } = useI18n();
  const [anchor, setAnchor] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [naming, setNaming] = useState(false);
  const [draft, setDraft] = useState("");
  const moreRef = useRef<ComponentRef<typeof View>>(null);
  const commit = () => {
    setNaming(false);
    onName(draft);
  };
  if (naming && canName)
    return (
      <View style={{ gap: space[1] }}>
        <TextField type="title" value={draft} onChangeText={setDraft} placeholder={t("est.sec.nameLabel")} label={t("est.sec.nameLabel")} float autoFocus onSubmit={commit} onBlurText={commit} testID="est-sec-name-loose" />
        <T v="caption" tone="mut">
          {t("est.sec.nameHint")}
        </T>
      </View>
    );
  return (
    <View style={{ paddingLeft: space[4], paddingRight: canName ? 0 : space[4], paddingVertical: space[1] }}>
      <GroupHead
        title={t("est.sec.loose")}
        value={total}
        valueNote={spent}
        actions={canName ? (
          <>
            <View ref={moreRef} collapsable={false} testID="est-sec-menu-loose" style={{ marginLeft: space[2], width: size.hitMin, alignItems: "center" }}>
              <IconButton bare icon="more" label={t("est.sec.menu")} onPress={() => moreRef.current?.measureInWindow((x: number, y: number, w: number, h: number) => setAnchor({ x, y, w, h }))} />
            </View>
            {/* the column of «⠿» (the loose lines are never carried as a whole): «⋯» stands under the sections' «⋯» */}
            <View style={{ width: size.hitMin }} />
          </>
        ) : null}
      />
      <Menu
        visible={!!anchor}
        anchor={anchor}
        items={[{ key: "name", label: t("est.sec.nameLoose"), icon: "pencil", testID: "est-sec-act-name-loose" }]}
        onSelect={() => {
          setDraft("");
          setNaming(true);
        }}
        onClose={() => setAnchor(null)}
      />
    </View>
  );
}
