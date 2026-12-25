/**
 * Client-facing estimate body (shared by the client page and on-site signing):
 * option cards (when > 1, with "Recommended"), lines by group, add-on switches, totals with tax line and deposit.
 */
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { component, space } from "@octo/design-tokens";
import { activeLines, ppmToPctText, taxRatePpm, type CustomOption } from "@octo/estimating-engine";
import type { EstimateDoc } from "@/data/types";
import { NO_MONEY } from "@/features/foreignDeal";
import { useI18n, type DictKey } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { isFeetUnit, optionTotals, shownQtyUnit, withAddons } from "./estimateDoc";
import { totalShown } from "./estimate/noPrice";
import { clientRows, type ClientRow } from "./clientLayout";
import { lineDetails, lineTitleParts, totalsShown } from "./estimate/lineCard";
import { DocBlock, DocPagesView } from "./DocPagesView";
import { useOuterNest } from "@/ui/nestedRadius";
import { Button, StatusChip, Toggle } from "@/ui/controls";
import { addonsOn, carryAddons, compareOptions, includedNames, type LineChange } from "./estimate/compareOptions";
import { T } from "@/ui/primitives";
import { Card, RowView, SectionTitle } from "@/ui/surfaces";
import { GroupHead, GroupRow, ListGroup } from "@/ui/groupedList";
import { FoldFact, FoldRow } from "@/ui/foldRow";

export function EstimateView({
  doc,
  optionId,
  onOption,
  addonIds,
  onAddons,
  readOnly,
  terms,
  totalLabel,
  noPriceMarks,
  openMarks,
  noMoney,
}: {
  doc: EstimateDoc;
  optionId: string;
  onOption?: (id: string) => void;
  addonIds: string[];
  onAddons?: (ids: string[]) => void;
  readOnly?: boolean;
  /** #1304: the «Terms & conditions» the client reads (termsForClient: the estimate's own, or the company's default for an
   *  older estimate) — shown here, above the signature that follows the view; "" / absent — no block */
  terms?: string;
  /** #3880: the word of the big total — «Estimate total» on the client's page once the job has change orders, so the
   *  estimate's total is not read as the job's (the parts below end with «Estimate + change orders»); default «Total» */
  totalLabel?: string;
  /** #4134: the office's own view of a draft — the ids of the lines without a price (`noPriceIds` of the stored document:
   *  `clientDoc` drops the marks): such a line says «Без цены» (not $0.00, DS §12 #3072) and the total «Без цены» / «без цены: N —
   *  не в сумме» (DS §8). Never on the client's page: such an estimate never reaches the client (П23.9) */
  noPriceMarks?: ReadonlySet<string>;
  /** #5314: of them — the ones that wait for a choice of the client: «Не выбрано», not «Нет цены» */
  openMarks?: ReadonlySet<string>;
  /** #4986 PR-3: another person's deal of a salesman — its sums are not his: every sum reads «—» (never $0), a line its quantity */
  noMoney?: boolean;
}) {
  const { t, money: money0 } = useI18n();
  const money = (cents: number) => (noMoney ? NO_MONEY : money0(cents));
  const { c } = useTheme();
  // #5105 (est1/est2, DS §8.3а): inside a block's card («Документ клиенту») the document lies on that card — no second card round a
  // line, the totals or the notes; on the ground (the client's page `/p/`) every part keeps its own card
  const inBlock = useOuterNest() !== null;
  const Title = inBlock ? GroupHead : SectionTitle;
  const base = doc.options.find((o) => o.id === optionId) ?? doc.options[0]!;
  const option: CustomOption = withAddons(base, addonIds);
  const tot = optionTotals(doc, option);
  const act = activeLines(option.lines);
  const rows = clientRows(option, doc.settings, t, "all");
  const s = doc.settings;
  const many = doc.options.length > 1;
  const counted = act.filter((l) => !l.optional || l.selected);
  const shown = noPriceMarks?.size ? totalShown({ totalCents: tot.total, noPrice: counted.filter((l) => noPriceMarks.has(l.id)).length, lines: counted.length }) : null;
  const noPriceLine = (l: (typeof act)[number]) => !!noPriceMarks?.has(l.id);

  /** why a variant has no sum to show: the same rule as the big total — a price that waits or is not there is never «$0.00» (#5314) */
  const noSum = (o: CustomOption): string | null => {
    if (openMarks?.size) return t("est.open.total");
    const ls = activeLines(o.lines).filter((l) => !l.optional || l.selected);
    return noPriceMarks?.size && ls.length && ls.every((l) => noPriceMarks.has(l.id)) ? t("est.np.total") : null;
  };
  const once = totalsShown(rows, tot);
  /** a variant in a few words: its first lines' names */
  const optionWords = (o: CustomOption) => activeLines(o.lines).filter((l) => !l.optional).map((l) => l.name).slice(0, 4).join(" · ");
  const [openId, setOpenId] = useState<string | null>(null);
  // #5146 Б1 (the picture b1-good-better): on the client's page each variant says what it has — the first one its lines, the others what
  // differs from the first and by how much — and has its own button; the add-ons already chosen go along (compareOptions)
  const first = doc.options[0]!;
  /** a variant's total with the add-ons it would have if the client went to it now; a signed or read-only page — as signed */
  const addonsFor = (o: CustomOption) => (o.id === base.id ? addonIds : readOnly ? [] : addonsOn(addonIds, base, o));
  const variantTotal = (o: CustomOption) => optionTotals(doc, withAddons(o, addonsFor(o))).total;
  /** the variant's price as every place of its card says it: the sum, or the words of what is not chosen or not priced yet (#5314) */
  const variantText = (o: CustomOption) => noSum(withAddons(o, addonsFor(o))) ?? money(variantTotal(o));
  /** a line with no price of its own to read: its choice waits, or nobody has priced it */
  const unpriced = (l: (typeof act)[number]) => !!openMarks?.has(l.id) || !!noPriceMarks?.has(l.id);
  const choose = (o: CustomOption) => {
    onAddons?.(carryAddons(addonIds, base, o));
    onOption?.(o.id);
  };
  const price = (l: (typeof act)[number]) => `${money(l.unitPriceCents)}${isFeetUnit(l.unit) ? `/${l.unit}` : ""}`;
  /** «5 instead of 4»; pieces are counted bare, feet and the rest keep their unit */
  const count = (l: (typeof act)[number]) => (!l.unit || l.unit === "ea" ? String(l.quantity) : shownQtyUnit(l.quantity, l.unit));
  const changeText = (x: LineChange) => {
    const parts = [
      x.qty ? t("b1.instead", { to: count(x.qty.to), from: count(x.qty.from) }) : "",
      x.price && !noMoney && !unpriced(x.price.to) && !unpriced(x.price.from) ? t("b1.instead", { to: price(x.price.to), from: price(x.price.from) }) : "",
      x.details ?? "",
    ].filter(Boolean);
    return parts.length ? `${x.name}: ${parts.join(", ")}` : x.name;
  };
  const bullets = (items: string[], head?: string) =>
    items.length ? (
      <View style={{ gap: space[1] }}>
        {head ? (
          <T v="caption" tone="mut">
            {head}
          </T>
        ) : null}
        {items.map((x, i) => (
          <T key={i} v="body">
            {`• ${x}`}
          </T>
        ))}
      </View>
    ) : null;
  const optionCard = (o: CustomOption) => {
    const sel = o.id === base.id;
    const d = o.id === first.id ? null : compareOptions(first, o);
    // signed or read-only: the difference is of the variants themselves — the chosen add-ons of one side only would inflate it
    const plain = (v: CustomOption) => (readOnly ? optionTotals(doc, withAddons(v, [])).total : variantTotal(v));
    const more = plain(o) - plain(first);
    // the add-ons counted in this card's price are named in it, marked «optional»
    const extras = activeLines(o.lines)
      .filter((l) => l.optional && addonsFor(o).includes(l.id))
      .map((l) => lineTitleParts(l.name).title);
    return (
      <View key={o.id} testID={`est-client-option-${o.id}`}>
        <Card selected={sel}>
          <RowView style={{ justifyContent: "space-between" }}>
            <T v="heading" style={{ flex: 1 }}>
              {o.name}
            </T>
            {o.recommended ? <StatusChip status="ok" label={t("ue.recommended")} /> : null}
          </RowView>
          {noMoney ? null : (
            <T v="title" tabular>
              {variantText(o)}
            </T>
          )}
          {/* #5314: «дороже / дешевле на» needs both sums — none while a choice waits */}
          {d && !noMoney && !noSum(withAddons(o, addonsFor(o))) && !noSum(withAddons(first, addonsFor(first))) ? (
            <T v="body" w="semibold">
              {more === 0 ? t("b1.samePrice", { name: first.name }) : t(more > 0 ? "b1.more" : "b1.less", { sum: money(Math.abs(more)), name: first.name })}
            </T>
          ) : null}
          {d ? (
            <>
              {bullets(d.added, t("b1.added"))}
              {bullets(d.removed, t("b1.onlyIn", { name: first.name }))}
              {bullets(d.changed.map(changeText), t("b1.changed"))}
              {bullets(extras, t("b1.optionalIncluded"))}
            </>
          ) : (
            <>
              {bullets(includedNames(o))}
              {bullets(extras, t("b1.optionalIncluded"))}
            </>
          )}
          {sel ? (
            // a state, not a button: the tick and the word, as high as the button it stands in place of
            <View testID={readOnly || !onOption ? undefined : `est-client-choose-${o.id}`} style={{ minHeight: component.mainBar, justifyContent: "center", marginLeft: -component.chip.px }}>
              <StatusChip status="ok" label={t(readOnly || !onOption ? "est.chosen" : "b1.selected")} />
            </View>
          ) : !readOnly && onOption ? (
            <Button testID={`est-client-choose-${o.id}`} variant="secondary" size="bar" full label={t("b1.choose", { name: o.name })} accessibilityLabel={[t("b1.choose", { name: o.name }), noMoney ? "" : variantText(o)].filter(Boolean).join(", ")} onPress={() => choose(o)} />
          ) : null}
        </Card>
      </View>
    );
  };
  const lineCard = (r: Extract<ClientRow, { type: "line" }>) => {
    const l = act[r.i]!;
    const np = noPriceLine(l);
    const { title } = lineTitleParts(l.name);
    const details = lineDetails(l.name, l.description);
    // a length in feet as on the drawing — «40′ 5″ × $12.00/ft» (#1733)
    const wait = !!openMarks?.has(l.id); // #5314: the length alone — no «× $0.00/ft», and no price to unfold
    const qty = np || wait || noMoney ? shownQtyUnit(l.quantity, l.unit) : `${shownQtyUnit(l.quantity, l.unit)} × ${money(l.unitPriceCents)}${isFeetUnit(l.unit) ? `/${l.unit}` : ""}`;
    const sum = wait ? t("est.open.line") : np ? t("est.np.line") : l.optional && !l.selected ? `+ ${money(tot.lineTotals[r.i] ?? 0)}` : money(tot.lineTotals[r.i] ?? 0);
    const open = openId === l.id;
    const aside = l.optional ? (
      readOnly || !onAddons ? (
        l.selected ? <StatusChip status="ok" label={t("est.chosen")} /> : null
      ) : (
        <Toggle label={l.name} on={!!l.selected} onChange={(on) => onAddons(on ? [...addonIds, l.id] : addonIds.filter((x) => x !== l.id))} />
      )
    ) : null;
    return (
      <FoldRow
        key={l.id}
        testID={`est-client-line-${l.id}`}
        title={title}
        qty={qty}
        qtyNote={l.optional ? t("portal.addons") : undefined}
        detail={details}
        whole={!inBlock}
        figure={noMoney ? undefined : sum}
        figureMark={np}
        figureTestID={np ? `est-client-line-${l.id}-noprice` : undefined}
        quiet={!!l.optional && !l.selected}
        open={open}
        onToggle={() => setOpenId(open ? null : l.id)}
        hint={t(open ? "estc.close" : "estc.open")}
        aside={aside}
      >
        {details ? <FoldFact label={t("estc.details")} value={details} testID={`est-client-line-${l.id}-details`} /> : null}
        <FoldFact numeric label={t("estc.qty")} value={shownQtyUnit(l.quantity, l.unit)} />
        {np || wait || noMoney ? null : <FoldFact numeric label={t("estc.price")} value={`${money(l.unitPriceCents)}${isFeetUnit(l.unit) ? `/${l.unit}` : ""}`} />}
      </FoldRow>
    );
  };
  // the rows in blocks: a title (a kind's or a section's) and its line cards; a subtotal — a fact card
  const blocks: ReactNode[] = [];
  let cards: ReactNode[] = [];
  let depth = 0;
  const flush = () => {
    if (!cards.length) return;
    blocks.push(
      <View key={`b${blocks.length}`} style={{ paddingLeft: depth ? space[4] : 0 }}>
        <ListGroup separate flush={inBlock}>{cards}</ListGroup>
      </View>,
    );
    cards = [];
  };
  rows.forEach((r, k) => {
    if (r.type === "line") {
      cards.push(lineCard(r));
      return;
    }
    flush();
    depth = r.type === "section" ? r.depth : 0;
    if (r.type === "group") {
      blocks.push(
        <View key={`g${r.group}`}>
          <GroupHead sub={many && !inBlock} title={t(`ue.group.${r.group}` as DictKey)} />
        </View>,
      );
    } else if (r.type === "section" || r.type === "other") {
      blocks.push(
        <View key={r.type === "section" ? `s${r.id}` : "other"} testID={r.type === "section" ? `est-client-section-${r.id}` : "est-client-other"} style={{ paddingLeft: r.type === "section" && r.depth ? space[4] : 0 }}>
          <GroupHead sub={many && !inBlock} title={r.title} />
        </View>,
      );
    } else if (r.type === "subtotal" && once.subtotals && !noMoney && !openMarks?.size) {
      blocks.push(
        <DocBlock key={`t${k}`} flush={inBlock}>
          <View testID={`est-client-subtotal-${r.id}`}>
            <Line small={inBlock} label={t("est.client.subtotal", { title: r.title })} v={money(r.cents)} />
          </View>
        </DocBlock>,
      );
    }
  });
  flush();

  return (
    <View style={{ gap: inBlock ? space[2] : space[3] }}>
      {many ? (
        <>
          <Title title={t("portal.choose")} />
          {/* #5105 (DS §8.3а): inside a block the variants are rows under hairlines, the chosen one by the thin check — no card in a card */}
          {inBlock ? (
            <ListGroup flush>
              {doc.options.map((o) => {
                const sel = o.id === base.id;
                return (
                  <GroupRow
                    key={o.id}
                    testID={`est-client-option-${o.id}`}
                    title={o.name}
                    subtitle={optionWords(o)}
                    value={noMoney ? undefined : variantText(o)}
                    extraStatus={o.recommended ? { status: "ok", label: t("ue.recommended") } : undefined}
                    selected={sel}
                    whole
                    onPress={readOnly || !onOption ? undefined : () => choose(o)}
                  />
                );
              })}
            </ListGroup>
          ) : doc.options.map((o) => optionCard(o))}
        </>
      ) : null}

      {many ? inBlock ? <T v="heading">{option.name}</T> : <SectionTitle title={t("b1.whatsIn", { name: option.name })} /> : null}
      {/* #4495 (founder 16.12: «каша, не читается… каждая позиция — отдельная карточка», «понятно, что можно нажимать и они раскрываются»):
          each line its own card (rule 12, ListGroup separate) that opens in place, one at a time (FoldRow, DS §8.3а); a section's or a
          kind's title over its cards; a section's subtotal a fact card of its own — only when it is not the whole sum (lineCard.ts) */}
      {blocks}
      {/* no sums to add up: no empty «Total —» (#5146) */}
      {noMoney ? null : (
        <DocBlock flush={inBlock}>
          {openMarks?.size || shown?.kind === "noPrice" || !once.sum ? null : <Line small={inBlock} label={t("ue.subtotal")} v={money(tot.subtotal)} />}
          {tot.discount && !openMarks?.size ? <Line small={inBlock} label={t("ue.discount")} v={`−${money(tot.discount)}`} /> : null}
          {tot.tax && !openMarks?.size ? <Line small={inBlock} label={t("ue.taxLine", { rate: ppmToPctText(taxRatePpm(s.tax)) })} v={money(tot.tax)} /> : null}
          <RowView style={{ justifyContent: "space-between" }}>
            <T v={inBlock ? "heading" : "title"}>{totalLabel ?? t("ue.total")}</T>
            <View testID="est-client-total">
              {openMarks?.size || shown?.kind === "noPrice" ? (
                <T v="title" tone="mut">
                  {t(openMarks?.size ? "est.open.total" : "est.np.total")}
                </T>
              ) : (
                <T v={inBlock ? "title" : "display"} tabular>
                  {money(tot.total)}
                </T>
              )}
            </View>
          </RowView>
          {shown?.kind === "sum" && shown.noPrice > 0 && !openMarks?.size ? (
            <View testID="est-client-total-noprice" style={{ alignItems: "flex-end" }}>
              <T v="caption" tone="mut">
                {t("est.np.part", { n: shown.noPrice })}
              </T>
            </View>
          ) : null}
          {tot.deposit && !openMarks?.size ? <Line small={inBlock} label={t("portal.depositDue")} v={money(tot.deposit)} /> : null}
        </DocBlock>
      )}
      {/* #1304: Notes and Terms under their headings, in the body font — the client reads them before signing */}
      {typeof doc.note === "string" && doc.note.trim() ? (
        <View testID="estimate-notes" style={{ gap: space[2] }}>
          <Title title={t("est.doc.notes")} />
          <DocBlock flush={inBlock}>
            <T v="body">{doc.note}</T>
          </DocBlock>
        </View>
      ) : null}
      {terms?.trim() ? (
        <View testID="estimate-terms" style={{ gap: space[2] }}>
          <Title title={t("est.doc.terms")} />
          <DocBlock flush={inBlock}>
            <T v="body">{terms}</T>
          </DocBlock>
        </View>
      ) : null}
      <DocPagesView pages={doc.pages} />
    </View>
  );
}

/** #5146 Б1: «You're signing: Better», under it «Total» and «Deposit due» as in the totals — by the signature and after it (only when
 *  there was a choice); the sums are the engine's, as the total above; after the signature — the stored ones */
export function ChosenVariant({ doc, optionId, addonIds, totalCents, depositCents, signed, totalLabel, testID }: { /** #3880: «Estimate total» where the job has change orders beside it */ totalLabel?: string; doc: EstimateDoc; optionId: string; addonIds: string[]; totalCents?: number; depositCents?: number; signed?: boolean; testID: string }) {
  const { t, money } = useI18n();
  const o = doc.options.find((x) => x.id === optionId);
  if (!o || doc.options.length < 2) return null;
  const tot = optionTotals(doc, withAddons(o, addonIds));
  const deposit = depositCents ?? tot.deposit;
  return (
    <View testID={testID} style={{ gap: space[1] }}>
      <T v="body" w="semibold">
        {t(signed ? "b1.signed" : "b1.signing", { name: o.name })}
      </T>
      <Line label={totalLabel ?? t("ue.total")} v={money(totalCents ?? tot.total)} />
      {deposit > 0 ? <Line label={t("portal.depositDue")} v={money(deposit)} /> : null}
    </View>
  );
}

function Line({ label, v, small }: { label: string; v: string; /** in a block's card (est1): a total's part is a quiet small line */ small?: boolean }) {
  return (
    <RowView style={{ justifyContent: "space-between" }}>
      <T v={small ? "caption" : "body"} tone="mut">
        {label}
      </T>
      <T v={small ? "caption" : "body"} tabular>
        {v}
      </T>
    </RowView>
  );
}
