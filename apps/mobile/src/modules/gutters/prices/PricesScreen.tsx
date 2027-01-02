/**
 * «Компания → Модули → Gutters → Цены и прайс» (docs/specs/33-gutters-settings.md П22.10, M7d).
 * Labor prices (founder О4: labor on its own lines — install by storey, a downspout by storey, a cut corner, tear-off,
 * tile) and the parts of a job of the company's defaults, each found in the company's price list by its properties
 * (catalogMatch) — or «not in the price list» with «Создать» (a sample price, rule 9) and «Привязать» (an item of the list
 * without properties). «Создать позиции сразу» makes all the missing ones: sample prices, never twice (catalog.save
 * onlyNew, fixed ids). A price is changed in a sheet (spec 53 §6.3: the card, then «Сохранить» — QuickPriceSheet of the core,
 * cost and markup as in the core's item editor); the full editor (/catalog/<id>) is one tap further.
 * The director and the office (catalog rights, staff) change them; only while the module is active (founder О2).
 * Every object is a card (rule 12); the bind picker in a sheet lists rows.
 */
import { apartWords, listNames } from "@/features/itemName";
import { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { router, type Href } from "expo-router";
import { motion, space } from "@octo/design-tokens";
import type { PartQty } from "@octo/estimating-engine";
import { useStore } from "@/data/store";
import type { CatalogItem } from "@/data/types";
import { catalogUnitPrice } from "@/features/estimateDoc";
import { useI18n, type DictKey } from "@/i18n";
import { moduleState, moduleUsable } from "@/modules/registry";
import { Banner } from "@/ui/banner";
import { Button } from "@/ui/controls";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { useToast, Sheet } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { ListRow, Screen } from "@/ui/surfaces";
import { priceRows } from "../priceRows";
import { bindable, bindItem, findPriced, laborRows, makeItems, missingItems, ownStrap, partName, type PriceRow, priceFromOtherDegree } from "../prices";
import { founderSwaps, PRICE_LIST_DAY } from "../founderPrices";
import { formatDateUS } from "@/ui/inputFormat";
import { withAfter } from "@/data/undo";
import { QuickPriceSheet, type QuickSeries } from "@/features/QuickPriceSheet";
import { quickSheetKey } from "@/features/quickPrice";
import { useHeldSheet } from "@/ui/heldSheet";
import { seeCosts } from "@/features/access";
import { groupPriceOf, transitionGroups, transitionWrites } from "./groups";
import { TransitionSheet } from "./TransitionSheet";
import { SupplierGroups } from "./SupplierGroups";
import { madeSummary, madeText, sampleItems, samplesKept, seriesNext, supplierForParts, withSamplesKept, withSuppliers, type QuickAt } from "./makeMissing";
import { canSeeSuppliers, supplierOf } from "@/features/suppliers";

const k = (s: string) => `mod.gutters.pr.${s}` as DictKey;
export default function GutterPricesScreen() {
  const store = useStore();
  const { t, tn, money } = useI18n();
  const toast = useToast();
  const cm = store.db.company?.modules?.gutters;
  const raw = cm?.settings;
  const access = moduleState(cm).access;
  const active = moduleUsable(access);
  // the price list's writers (catalog_items: app.is_staff — owner, admin, office, sales; the core's /catalog: all but a tech)
  const staff = store.role !== "tech";
  const ro = !staff || !active;
  const catalog = store.db.catalog;
  const companyId = store.db.company?.id ?? "demo";
  const back = () => (router.canGoBack() ? router.back() : router.replace("/company/modules/gutters"));

  const labor = useMemo(() => laborRows(), []);
  // #4373: the sample job's parts AND the parts of the company's drawn measurements
  const parts = useMemo(() => priceRows(store.db, raw), [store.db.moduleData, raw]); // eslint-disable-line react-hooks/exhaustive-deps
  const [bindFor, setBindFor] = useState<PriceRow | null>(null);
  /** spec 53 §6.3 (53-1): the price of a found item in a sheet — two taps (a kit keeps the full editor) */
  /** #4766: which item's price sheet is open, and whether as one of the series of samples (one state: a row opened later is never «in the series») */
  const [quickAt, setQuickAt] = useState<QuickAt | null>(null);
  const quickId = quickAt?.id ?? null;
  const setQuickId = (id: string | null) => setQuickAt(id ? { id, series: false } : null);
  /** the item just made from a row's sheet: its «Цена» opens when that sheet has left (never two sheets at once — #743;
   *  founder 18.11, #2155: «она создалась и не спросила меня цену») */
  const priceNext = useRef<string | null>(null);
  // held while the sheet goes out (DS Б1, #1163); an item deleted meanwhile (another phone) — the sheet goes out
  const quick = useHeldSheet(quickId ? catalog.find((x) => x.id === quickId) ?? null : null);

  /** the item's name in the app's language at the moment it is made: company data from then on (the owner renames it) */
  const nameOf = (p: PartQty): string => partName(t, p);
  // spec 51 §14 С4 (#3321): a new item takes the supplier its group has (the module's choice, else the one all its items have)
  const supplierFor = useMemo(() => supplierForParts(raw, catalog), [raw, catalog]);
  const missing = useMemo(() => missingItems(companyId, [...labor, ...parts], catalog, nameOf, supplierFor), [companyId, labor, parts, catalog, t, supplierFor]); // eslint-disable-line react-hooks/exhaustive-deps

  /** ids made from this page and not taken back: a second press before the page redraws makes nothing and never puts
   *  an empty «Отменить» in place of the first one's (review M7d №2, rule 5) */
  const made = useRef(new Set<string>());
  /** #4364: the banner of the samples takes the place of «Создать» under the finger: its buttons come `toastArmMs` later (as the toast's
   *  «Вернуть»), so the second tap of a double one opens no price */
  const [armed, setArmed] = useState(true);
  useEffect(() => {
    if (armed) return;
    const id = setTimeout(() => setArmed(true), motion.toastArmMs);
    return () => clearTimeout(id);
  }, [armed]);
  const make = (items: CatalogItem[]) => {
    const fresh = withSuppliers(store.db, items.filter((it) => !made.current.has(it.id)));
    if (!fresh.length) return;
    fresh.forEach((it) => made.current.add(it.id));
    setArmed(false);
    // #4376: the materials made take the company's markup (one «Вернуть» with the making)
    const undo = makeItems(store, fresh);
    // too late (false): the items stay made — a second press must not make them again (#1244)
    // #4364: how many, which prices and where they are now — the banner that asked is gone (DS §13.2)
    toast.show(madeText(t, madeSummary(fresh), "list", store.online), withAfter(undo, () => fresh.forEach((it) => made.current.delete(it.id))));
  };
  // #4364: the rows priced by a sample — «Поставить цены» opens the first one's price (the next press, the next one); «Оставить так» keeps
  // them as they are (module settings `samplesOk`; a new sample asks again)
  const samples = useMemo(() => {
    const kept = samplesKept(raw);
    const found = (p: PartQty) => (priceFromOtherDegree(catalog, p) ? undefined : findPriced(catalog, p).it);
    return sampleItems([...labor, ...parts], found).filter((it) => !kept.has(it.id));
  }, [labor, parts, catalog, raw]);
  const setSample = () => {
    const it = samples[0];
    if (!it) return;
    if (it.kind === "kit") return router.push(`/catalog/${it.id}` as Href);
    setQuickAt({ id: it.id, series: true });
  };
  /** #4766: «Сохранить» on an untouched sample in the series — kept as it is (the same `samplesOk` as «Оставить так»), its whole price group */
  /** #4766: «Сохранить» on an untouched sample in the series — kept as it is (the same `samplesOk` as «Оставить так»), its whole price group */
  const keepIds = (ids: string[]) => {
    const undo = store.saveModuleSettings("gutters", withSamplesKept(raw, ids));
    if (undo) toast.show(store.online ? t(k("samplesOkDone")) : t("offline.queued"), undo);
  };
  const series: QuickSeries | undefined = quickAt?.series
    ? {
        items: samples,
        passUnpriced: true,
        onKeep: keepIds,
        onNext: (n) => {
          const step = seriesNext(n);
          setQuickAt(step.at);
          if (step.route) router.push(step.route as Href);
        },
      }
    : undefined;
  const keepSamples = () => {
    const base = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    const undo = store.saveModuleSettings("gutters", { ...base, samplesOk: [...new Set([...samplesKept(raw), ...samples.map((it) => it.id)])] });
    if (undo) toast.show(store.online ? t(k("samplesOkDone")) : t("offline.queued"), undo);
  };
  // «Одна цена на все цвета» (#1913 PR3): the company's coloured items gathered into price groups once; done by who sees our costs
  const groups = useMemo(() => (active ? transitionGroups(catalog, (it) => supplierOf(store.db, it.supplierId)?.taxBps) : []), [active, catalog, store.db]);
  const canGroup = staff && seeCosts(store.db, store.role, store.mode);
  const onePrice = useMemo(() => new Set(canGroup ? groups.map((g) => g.key) : []), [canGroup, groups]);
  const [pgOpen, setPgOpen] = useState(false);
  /** one «Сделать одну цену» at a time: a second press before the page redraws writes nothing and never puts an empty «Отменить»
   *  in place of the first one's (rule 5; review of PR3 №2, as `made` above) */
  const grouping = useRef(false);
  const doGroups = (choice: Record<string, number>) => {
    setPgOpen(false);
    if (grouping.current) return;
    grouping.current = true;
    const sees = seeCosts(store.db, store.role, store.mode);
    const undos = groups.flatMap((g) => {
      const c = choice[g.key] ?? g.suggested;
      // a group the database keeps already: its price first (the store's group write), then the others join it and take that price
      const head = g.insideId ? [store.saveGroupPrice(g.insideId, groupPriceOf(g, c, sees))] : [];
      return [...head, ...transitionWrites(g, c, sees).map((it) => store.saveCatalogItem(it))];
    });
    toast.show(store.online ? t("mod.gutters.pg.done", { n: groups.length }) : t("offline.queued"), withAfter(store.undoTogether(undos), () => { grouping.current = false; }));
  };
  // the page has redrawn with what was written (these groups are gone, or «Отменить» brought them back): the next press is a new one
  useEffect(() => {
    grouping.current = false;
  }, [groups]);
  // #4178: «Заменить образцы ценами прайса» — by who sees our costs (it writes them); one press, «Вернуть» takes all of it back (rule 5)
  const swaps = useMemo(() => founderSwaps(catalog, (it) => supplierOf(store.db, it.supplierId)?.taxBps), [catalog, store.db]);
  const swapping = useRef(false);
  const swap = () => {
    if (swapping.current || !swaps.n) return;
    swapping.current = true;
    const undos = [...(swaps.items.length ? [store.saveCatalogItems(swaps.items)] : []), ...swaps.groups.map((g) => store.saveGroupPrice(g.itemId, g.price))];
    toast.show(store.online ? t("mod.gutters.prices.swapDone", { n: swaps.n }) : t("offline.queued"), withAfter(store.undoTogether(undos), () => { swapping.current = false; }));
  };
  // the page has redrawn with what was written: the next press is a new one
  useEffect(() => {
    swapping.current = false;
  }, [swaps]);
  /** «✕» (an info banner, §15.3): not now — remembered for this price list; a newer list asks again */
  const hideSwap = () => store.saveModuleSettings("gutters", { ...(raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {}), swapHidden: PRICE_LIST_DAY });
  const bind = (it: CatalogItem, row: PriceRow) => {
    setBindFor(null);
    const undo = store.saveCatalogItem(bindItem(it, row.part));
    toast.show(store.online ? t(k("bound")) : t("offline.queued"), undo);
  };

  // #5457: two rows that read the same say what differs
  const apart = apartWords([...labor, ...parts].map((row) => {
    const it = ownStrap(catalog, row.part) ?? (priceFromOtherDegree(catalog, row.part) ? undefined : findPriced(catalog, row.part).it);
    return { key: row.key, name: it ? it.name : nameOf(row.part), item: it ?? ({ id: row.key, attributes: row.part.attrs } as unknown as CatalogItem) };
  }), t);

  /** «Монтаж водостока · эт 1»: the storey's number never wraps away from its word (design review #1426, 820) */
  const keep = (x: string) => x.replace(/ · /g, "\u00a0· ").replace(/ (\S+)$/, (all, last: string) => (/^(story|этаж|piso)$/.test(last) ? `\u00a0${last}` : all));
  // #3983 (#2600, #1828, #1498): each item its own row of a ListGroup (rule 12, as the core's price list `catalog`), «›» — it opens
  // the quick price (or the sheet that binds a missing one); one look on every width, the column `Screen form` from 820
  const card = (row: PriceRow) => {
    // a part priced only by another degree's elbow (§2.7) is shown missing here: the company prices its own
    // #2227: a coloured part is priced by the one item of every colour (findPriced), as its estimate line is
    // #5470: a strap of the coil — its own item, a sample too, though the band's price still serves it
    const it = ownStrap(catalog, row.part) ?? (priceFromOtherDegree(catalog, row.part) ? undefined : findPriced(catalog, row.part).it);
    const told = apart.get(row.key);
    const title = keep([it ? it.name : nameOf(row.part), told].filter(Boolean).join(" · "));
    const unit = row.part.unit;
    const lead = { icon: row.part.kind === "labor" ? ("wrench" as const) : ("box" as const) };
    if (it) {
      const open = ro ? undefined : () => (it.kind === "kit" ? router.push(`/catalog/${it.id}`) : setQuickId(it.id));
      // #5457: made with no price — said, never «$0.00 · in the list»
      const none = !!it.placeholder && catalogUnitPrice(it) === 0;
      return (
        <GroupRow
          key={row.key}
          testID={`gpr-${it.placeholder ? "test" : "found"}-${row.part.key}`}
          title={title}
          // #5457: the names are long («Downspout installation · 1st story») — never cut, the storey is the row's point (DS §8 «Сколько строк»)
          whole
          lead={lead}
          value={`${none ? "—" : money(catalogUnitPrice(it))} / ${unit}`}
          // #1873 (the founder 16.11: «Везде убираем… Нигде нет её. Надписи этой»): a sample price is a price like any other —
          // no mark; the testID keeps the state for the tests only
          status={none ? { status: "warn", label: t("est.np.line") } : { status: "ok", label: t(k("found")) }}
          chevron={!!open}
          onPress={open}
        />
      );
    }
    return (
      <GroupRow
        key={row.key}
        testID={`gpr-miss-${row.part.key}`}
        title={title}
        whole
        lead={lead}
        // «нет в прайсе» is said once, by the banner above with its number (#1426: 24 same chips were a wall); the row shows «—»
        value={`— / ${unit}`}
        // no «Создать» with a sample price on every row (#1426): one row is made from its own sheet (DS Б9)
        chevron={!ro}
        onPress={ro ? undefined : () => setBindFor(row)}
      />
    );
  };
  const list = (rows: PriceRow[]) => <ListGroup separate>{rows.map(card)}</ListGroup>;
  const binds = bindFor ? bindable(catalog, bindFor.part) : [];
  const bindName = listNames(binds, t);

  // #3983 (#2125 п.10, #2600): what the screen is — under «?» in the header (DS §12.2), not a paragraph before the list; the column 560
  return (
    <Screen title={t(k("title"))} back={back} subtitle={t("mod.gutters.title")} help={{ body: t(k("intro")), to: { href: "/catalog", label: t("helpscr.to.catalog") } }} form>
      <View style={{ gap: space[4] }} testID="gpr-screen">
        {/* the screen's state — ONE banner, the most urgent (DS Б9, §15.3; #1426): off → read only; not staff → ask; missing → the
            number and «Создать позиции сразу»; all there → said once, with the sample prices still to set */}
        {!active ? (
          <Banner
            tone="warn"
            testID="gpr-locked"
            title={t("mod.gutters.set.locked")}
            hint={t(k("lockedHint"))}
            action={store.role === "director" ? { label: t("mod.gutters.draw.connect"), onPress: () => router.push("/company/modules/gutters") } : undefined}
          />
        ) : !staff ? (
          <Banner tone="info" testID="gpr-ro" title={t(k("askOffice"))} />
        ) : missing.length ? (
          // the most urgent first (DS §15.3, design review of #1913 PR3): parts with no item (warn) before «one price» (info)
          // #4364 (the founder 13.12: «Что значит нет в прайсе?»): the company's own prices, said so — what is wrong, what we make, the button
          <Banner tone="warn" testID="gpr-missing-n" title={tn("mod.gutters.pr.noPrice", missing.length)} hint={t(k("makeHint"))} action={{ label: t(k("makeAll")), onPress: () => make(missing) }} />
        ) : canGroup && swaps.n && raw?.swapHidden !== PRICE_LIST_DAY ? (
          // #4178: the samples the founder's list prices — replaced in one go (cost from the list, the item's own markup kept)
          <Banner tone="info" testID="gpr-swap" title={t("mod.gutters.prices.swapN", { n: swaps.n })} hint={[t("mod.gutters.prices.swapHint", { date: formatDateUS(PRICE_LIST_DAY.slice(5, 7) + PRICE_LIST_DAY.slice(8) + PRICE_LIST_DAY.slice(0, 4)) }), ...(swaps.kept ? [t("mod.gutters.prices.swapKept", { n: swaps.kept })] : [])].join(" ")} action={{ label: t("mod.gutters.prices.swapDo"), onPress: swap }} onClose={hideSwap} />
        ) : groups.length && !canGroup ? (
          // the transition is the owner's or the office's (it moves prices with our costs): the others are told who does it
          <Banner tone="info" testID="gpr-pg-ask" title={t("mod.gutters.pg.askOwner")} />
        ) : groups.length ? (
          <Banner tone="info" testID="gpr-pg" title={t("mod.gutters.pg.banner", { n: groups.length })} hint={t("mod.gutters.pg.bannerHint")} action={{ label: t("mod.gutters.pg.open"), onPress: () => setPgOpen(true) }} />
        ) : samples.length ? (
          // #4364: what «Создать» left to set — the sample prices (after the swap and the one price: both set sample prices themselves); the button opens the first one's price, right here (DS §13.2)
          <Banner
            tone="warn"
            testID="gpr-samples"
            title={tn("mod.gutters.pr.samples", samples.length)}
            hint={tn("mod.gutters.pr.samplesHint", samples.length)}
            action={armed ? { label: t(samples.length === 1 ? k("samplesSetOne") : k("samplesSet")), onPress: setSample } : undefined}
            dismiss={armed ? { label: t("mod.gutters.check.ok"), onPress: keepSamples } : undefined}
          />
        ) : (
          // everything is in the price list (#1873: sample prices carry no mark)
          <Banner tone="ok" testID="gpr-all-found" title={t(k("allFound"))} />
        )}

        {/* spec 51 §14 (#3321): who supplies which group — above the prices: chosen before «Создать позиции сразу», the new items
            get it (С4; design and CRM review of 51-4а); seen by who sees suppliers (owner, admin, office), changed by the owner and admin */}
        {active && canSeeSuppliers(store.role) ? <SupplierGroups raw={raw} onePrice={onePrice} onOnePrice={() => setPgOpen(true)} /> : null}
        <View style={{ gap: space[2] }} testID="gpr-labor">
          <T v="heading">{t(k("labor"))}</T>
          <T v="caption" tone="mut">{t(k("laborHint"))}</T>
          {list(labor)}
        </View>
        <View style={{ gap: space[2] }} testID="gpr-parts">
          <T v="heading">{t(k("parts"))}</T>
          <T v="caption" tone="mut">{t(k("partsHint"))}</T>
          {list(parts)}
        </View>

      </View>

      <TransitionSheet visible={pgOpen && canGroup && groups.length > 0} groups={groups} onClose={() => setPgOpen(false)} onDone={doGroups} />
      <QuickPriceSheet key={quickSheetKey(quick.opening, quick.value)} item={quick.value} visible={quick.visible} onExited={quick.onExited} onClose={() => setQuickAt(null)} series={series} />
      <Sheet
        visible={!!bindFor}
        onClose={() => setBindFor(null)}
        onExited={() => {
          const id = priceNext.current;
          priceNext.current = null;
          if (id) setQuickId(id);
        }}
        title={bindFor ? nameOf(bindFor.part) : ""}
      >
        <View style={{ gap: space[3] }} testID="gpr-bind">
          <T v="caption" tone="mut">{t(k("bindHint"))}</T>
          {bindFor
            ? (() => {
                const own = missing.find((m) => findPriced([m], bindFor.part).it);
                return own ? (
                  <View testID="gpr-bind-make">
                    <Button
                      label={t(k("makeOne"))}
                      icon="plus"
                      variant="secondary"
                      onPress={() => {
                        setBindFor(null);
                        make([own]);
                        priceNext.current = own.id;
                      }}
                    />
                  </View>
                ) : (
                  <T v="caption" tone="mut">{t(k("madeBefore"))}</T>
                );
              })()
            : null}
          {binds.length ? (
            binds.map((it) => (
              <View key={it.id} testID={`gpr-bind-${it.id}`}>
                <ListRow title={bindName(it)} subtitle={`${money(catalogUnitPrice(it))} / ${it.unit}`} onPress={() => bindFor && bind(it, bindFor)} />
              </View>
            ))
          ) : (
            <T v="caption" tone="mut">{t(k("bindNone"))}</T>
          )}
        </View>
      </Sheet>
    </Screen>
  );
}
