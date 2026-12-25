/**
 * The attached pages of an estimate on screen (/p/, signing on site; spec 33 П24.7): each page folded to its title and a small
 * picture (#4022), opened in place — the drawing on white paper in both themes (it is a page of the document, as in the PDF), the
 * note, the table. Only what `clientPages`
 * passes is drawn; a text goes as a child of <Text> — never as markup.
 */
import type { ReactNode } from "react";
import { View } from "react-native";
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from "react-native-svg";
import { font, print as P, radius, space } from "@octo/design-tokens";
import { clientPages, diamondPath, fillOf, inkOf, type DocFill, type DocInk, type OwnPrim } from "./docPages";
import { useTheme } from "@/theme/ThemeProvider";
import { T } from "@/ui/primitives";
import { Card } from "@/ui/surfaces";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { useNestedRadius, useOuterNest } from "@/ui/nestedRadius";
import { Collapsible } from "@/ui/collapsible";

/** what the shapes are painted with: the white paper of a document, or the card of the screen (#5173) */
interface Paint { ink: (k: DocInk) => string; fill: (k: DocFill) => string }
const PAPER: Paint = { ink: inkOf, fill: fillOf };

function Prim({ p, paint = PAPER }: { p: OwnPrim; paint?: Paint }) {
  switch (p.t) {
    case "l":
      return (
        <Line
          x1={p.x1}
          y1={p.y1}
          x2={p.x2}
          y2={p.y2}
          stroke={paint.ink(p.ink)}
          strokeWidth={p.sw}
          strokeLinecap="round"
          {...(p.dash ? { strokeDasharray: [p.dash, p.dash] } : {})}
        />
      );
    case "c":
      return <Circle cx={p.cx} cy={p.cy} r={p.r} fill={paint.fill(p.fill)} stroke={paint.ink("ink")} strokeWidth={p.sw} />;
    case "d":
      return <Path d={diamondPath(p.cx, p.cy, p.r)} fill={paint.fill(p.fill)} stroke={paint.ink("ink")} strokeWidth={p.sw} />;
    case "r":
      return <Rect x={p.x} y={p.y} width={p.w} height={p.h} fill={paint.fill("paper")} />;
    case "x":
      return (
<SvgText x={p.x} y={p.y} fontSize={p.fs} fontFamily={font.families.regular} textAnchor={p.anchor ?? "middle"} fill={paint.ink("ink")}>
          {p.s}
        </SvgText>
      );
    case "b":
      return <Rect x={p.cx - p.w / 2} y={p.cy - p.h / 2} width={p.w} height={p.h} rx={p.r} fill={paint.fill(p.fill)} stroke={paint.ink("ink")} strokeWidth={p.sw} />;
    case "s":
      return (
        <SvgText x={p.x} y={p.y} fontSize={p.fs} fontFamily={font.families.bold} textAnchor={p.anchor ?? "middle"} fill={paint.fill(p.on === "ink" ? "paper" : "ink")}>
          {p.s}
        </SvgText>
      );
  }
}

/** #5173: the company's own sheet in the screen's colours (the ink on the card, both themes) — the crew's plan; as wide as its place */
export function OwnSheet({ sheet, label, testID }: { sheet: { w: number; h: number; items: readonly OwnPrim[] }; label: string; testID?: string }) {
  const { c } = useTheme();
  const paint: Paint = { ink: (k) => (k === "mut" ? c.mut : c.ink), fill: (k) => (k === "ink" ? c.ink : c.surf) };
  return (
    <View testID={testID} accessible accessibilityRole="image" accessibilityLabel={label}>
      <Svg viewBox={`0 0 ${sheet.w} ${sheet.h}`} width="100%" style={{ aspectRatio: sheet.w / sheet.h }}>
        {sheet.items.map((p, i) => (
          <Prim key={i} p={p} paint={paint} />
        ))}
      </Svg>
    </View>
  );
}

/** one sheet of shapes on white paper in both themes (a page's drawing; a module's own screen shows it too) — only what
 *  passes the rules is drawn */
export function DocSheet({ sheet, testID }: { sheet: { w: number; h: number; items: unknown[] }; testID?: string }) {
  const page = clientPages([{ id: "s", title: "", w: sheet.w, h: sheet.h, items: sheet.items }])[0];
  // #4098: the paper in a card rounds by the card's pair (6), on the ground by its own 8
  const r = useNestedRadius(radius.tip);
  if (!page) return null;
  return (
    <View testID={testID} style={{ backgroundColor: P.paper, borderRadius: r, overflow: "hidden" }}>
      <Svg viewBox={`0 0 ${page.w} ${page.h}`} width="100%" style={{ aspectRatio: page.w / page.h }}>
        {page.items.map((p, i) => (
          <Prim key={i} p={p} />
        ))}
      </Svg>
    </View>
  );
}

/** #5105 (DS §8.3а): a part of the document — its own card on the ground; inside a block's card — under a hairline at the block's
 *  edge (never a card in a card) */
export function DocBlock({ flush, children }: { flush: boolean; children: ReactNode }) {
  if (!flush) return <Card>{children}</Card>;
  return (
    <ListGroup flush>
      <View style={{ paddingVertical: space[2], gap: space[1] }}>{children}</View>
    </ListGroup>
  );
}

/** #4495 (founder 16.12: the «Materials» table in three narrow columns — «каша»): a table page as cards — a row of one cell is its group's
 *  title, every other row its own card (rule 12): the name (2 lines), under it the details, the quantity on the right; no wrapping card
 *  round them (design review #4495: no card in a card) */
function TablePage({ pg }: { pg: { id: string; title: string; rows?: string[][] } }) {
  const flush = useOuterNest() !== null;
  const groups: { title?: string; rows: string[][] }[] = [];
  for (const r of pg.rows ?? []) {
    if (r.length === 1) groups.push({ title: r[0], rows: [] });
    else {
      if (!groups.length) groups.push({ rows: [] });
      groups[groups.length - 1]!.rows.push(r);
    }
  }
  return (
    <View testID={`doc-page-${pg.id}`}>
      <Collapsible testID={`doc-page-${pg.id}-toggle`} title={pg.title}>
        <View style={{ gap: space[3] }}>
          {groups.map((g, i) => (
            <View key={i} style={{ gap: space[2] }}>
              {g.title ? (
                <T v="caption" w="semibold" tone="mut">
                  {g.title}
                </T>
              ) : null}
              <ListGroup separate flush={flush}>
                {g.rows.map((r, j) => (
                  <GroupRow key={j} title={r[0] ?? ""} subtitle={r.slice(1, -1).filter(Boolean).join(" · ") || undefined} value={r.length > 1 ? r[r.length - 1] : undefined} wrap />
                ))}
              </ListGroup>
            </View>
          ))}
        </View>
      </Collapsible>
    </View>
  );
}

export function DocPagesView({ pages: raw }: { pages: unknown }) {
  const flush = useOuterNest() !== null;
  const pages = clientPages(raw);
  if (!pages.length) return null;
  return (
    <View style={{ gap: space[3] }}>
      {pages.map((pg) => (pg.rows?.length && !pg.items.length ? <TablePage key={pg.id} pg={pg} /> : (
        <View key={pg.id} testID={`doc-page-${pg.id}`}>
          <DocBlock flush={flush}>
            {/* #4022 (founder 09.12: «не должны быть все страницы чертежа сразу видно… свернуты, и их можно было бы разворачивать»):
                a page is one folded row — its title and a small picture of the sheet; a tap opens it in place. Shut always, one page too
                (leader, shift 27). The PDF keeps every page open — paper is not tapped (`pagesHtml`). */}
            <Collapsible testID={`doc-page-${pg.id}-toggle`} title={pg.title} preview={pg.items.length ? <DocSheet sheet={pg} /> : undefined}>
            {pg.items.length ? <DocSheet sheet={pg} /> : null}
            {pg.note ? (
              <T v="body" w="semibold">
                {pg.note}
              </T>
            ) : null}
            </Collapsible>
          </DocBlock>
        </View>
      )))}
    </View>
  );
}
