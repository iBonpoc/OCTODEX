/**
 * /module/gutters/check — «Проверьте цены» (#5428) of a measurement (`m`) or of the module's price list (without it).
 */
import { useState } from "react";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { computeGutterParts } from "@octo/estimating-engine";
import { useStore } from "@/data/store";
import type { CatalogItem } from "@/data/types";
import { CheckPricesScreen } from "@/features/CheckPricesScreen";
import { useI18n } from "@/i18n";
import { moduleActive, moduleHref } from "@/modules/registry";
import { fromElements } from "../canvas/model";
import { gutterData, KEY, measurementOf } from "../data";
import { estimateRules } from "../estimateVersion";
import { toMeasurement } from "../geometry";
import { laborRows, makeItems, missingItems, partName } from "../prices";
import { priceRows } from "../priceRows";
import { readLenFormat, readRules, toRulesOverride } from "../settings";
import { drawingRows, openSamples, toCheck } from "./checkList";
import { workLabel } from "./workLabel";
import { supplierForParts, withSamplesKept, withSuppliers } from "./makeMissing";

export default function GutterCheckScreen() {
  const store = useStore();
  const { t } = useI18n();
  const { m: mid } = useLocalSearchParams<{ m?: string }>();
  const settings = store.db.company?.modules?.gutters?.settings;
  const back = () => (router.canGoBack() ? router.back() : router.replace((mid ? `${moduleHref("gutters", "view")}?m=${encodeURIComponent(mid)}` : moduleHref("gutters", "prices")) as Href));
  const [list] = useState<{ ids: string[]; drafts: CatalogItem[] }>(() => {
    const none = { ids: [], drafts: [] };
    if (store.role === "tech" || !moduleActive(store.db.company, KEY)) return none;
    const catalog = store.db.catalog;
    if (!mid) return { ids: openSamples(catalog, [...laborRows(), ...priceRows(store.db, settings)], settings).map((x) => x.id), drafts: [] };
    const found = measurementOf(gutterData(store.db), mid);
    if (!found) return none;
    const drawing = fromElements(found.elements);
    if (!drawing.runs.length) return none;
    // the parts as the measurement's own screen counts them
    const rules = estimateRules({ estimates: store.db.estimates, company: store.db.company }, mid) ?? toRulesOverride(settings);
    const parts = computeGutterParts(toMeasurement(drawing, { method: readRules(settings).corner }), rules).parts;
    const fmt = readLenFormat((settings as { lenFormat?: unknown } | undefined)?.lenFormat);
    return {
      ids: toCheck(catalog, parts, settings).map((x) => x.id),
      drafts: missingItems(store.db.company?.id ?? "demo", drawingRows(parts), catalog, (p) => partName(t, p, fmt), supplierForParts(settings, catalog)),
    };
  });
  return (
    <CheckPricesScreen
      ids={list.ids}
      drafts={list.drafts}
      make={(drafts) => makeItems(store, withSuppliers(store.db, drafts))}
      accept={(ids) => store.saveModuleSettings("gutters", withSamplesKept(settings, ids))}
      nameOf={(it) => workLabel(it, t)}
      back={back}
    />
  );
}
