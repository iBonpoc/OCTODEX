/**
 * «Просмотр замера» (founder 09.11, #698 #699 #700 #707; spec 33 П20.25): after «Готово» on the canvas — the drawing whole
 * (only to look at), what it is made of (gutters, corners, downspouts, parts), the total (sample prices carry no mark, rule 9), the
 * «примерно — промерьте» note (only here and in the PDF), the estimates of this measurement and one main action by its
 * state: link it → make the estimate → open it / move the drawing's changes into it. «Править чертёж» goes back to the
 * canvas. Reads the store only (offline: the same). A technician sees the drawing and the list, never money (the
 * total, the estimates, the estimate action — canSeeClientMoney).
 */
import { APP_NAME } from "@/config/product";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { computeGutterParts, DEFAULT_GUTTER_RULES, type PartQty } from "@octo/estimating-engine";
import { layout, motion, radius, space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { useDevice } from "@/theme/ThemeProvider";
import { useI18n, type DictKey } from "@/i18n";
import { moneyWholeText, tFor } from "@/i18n/translate";
import { canSeeClientMoney } from "@/features/clients";
import { EstimateListCard } from "@/features/listCards";
import { moduleActive, moduleHref, moduleState } from "@/modules/registry";
import { Button, IconButton, StatusChip } from "@/ui/controls";
import { Banner } from "@/ui/banner";
import { Collapsible } from "@/ui/collapsible";
import { shownHints } from "../canvas/checks";
import { hintText } from "../draw/ChecksSheet";
import { Icon, T, type IconKey } from "@/ui/primitives";
import { Sheet, useToast, useToastShown } from "@/ui/overlays";
import { Card, CardList, Empty, ListRow, Screen } from "@/ui/surfaces";
import { NotFound } from "@/ui/emptyStates";
import { blueprint } from "./blueprint";
import { DocSheet } from "@/features/DocPagesView";
import { gutterDocLang } from "../docLang";
import { docWho } from "../docWho";
import { fmtLen } from "../canvas/format";
import { drawnNow } from "../canvas/readDrawing";
import { anyOpen, countable, openOf } from "../canvas/undecided";
import { openList, quietAutoUpdate, recountedText } from "../openText";
import { gutterData, KEY, measurementOf, undoAll } from "../data";
import type { GuardedUndo } from "@/data/undo";
import { autoEstimate as autoEstimateNow, clientLangOf, estimateAction, estimateOfMeasurement, estimateTarget, leadToAsk, countsIn, otherEstimates } from "../estimateLink";
import { addToLabel, autoStepDecide, autoStepStart, joinedSaid, type AutoStepState } from "./autoStep";
import { estimateHref } from "./exitStep";
import { estimateFromDrawing } from "./estimateInput";
import { draftWentOut, estimateView } from "@/features/estimateStatus";
import { measurementState } from "../measurements";
import { estimateRow } from "@/features/recordRows";
import { estimateSum } from "@/features/estimate/sumText";
import { useRowWords } from "@/features/client/ClientSections";
import { CardHead } from "./CardHead";
import { MeasurementObject } from "./MeasurementObject";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { ButtonPair } from "@/ui/pairs";
import { NowCard } from "@/ui/nowCard";
import { MeasurePhotos } from "../draw/Photos";
import { toMeasurement } from "../geometry";
import type { CatalogItem } from "@/data/types";
import { linesFromParts, measurementTotal } from "../estimate";
import { noPriceBanner } from "./noPriceBanner";
import { totalShown } from "./totalShown";
import { findPriced, laborRows, makeItems, matchKey, missingItems, partName, pricedWork, priceFromOtherDegree } from "../prices";
import { rowsOfParts } from "../priceRows";
import { madeSummary, madeText, seriesAfterMake, sampleItems, samplesKept, seriesNext, supplierForParts, withSamplesKept, withSuppliers, type QuickAt } from "../prices/makeMissing";
import { QuickPriceSheet, type QuickSeries } from "@/features/QuickPriceSheet";
import { quickSheetKey } from "@/features/quickPrice";
import { useHeldSheet } from "@/ui/heldSheet";
import { withAfter } from "@/data/undo";
import { readLenFormat, readRules, toRulesOverride } from "../settings";
import { estimateRules } from "../estimateVersion";
import { LinkSheet } from "../draw/LinkSheet";
import { useLeadMatch } from "@/features/lead/useLeadMatch";
import type { LeadClientAnswer } from "@/features/leads";
import { measureSpec } from "./spec";
import { houseCards } from "./houseRows";
import { FoldFact, FoldRow } from "@/ui/foldRow";
import { drawingPdfHtml, drawingPdfName } from "./drawingPdf";
import { shopFileName, shopHtml, shopJob, shopPagePt, shopSheets } from "./shop";
import { openShopPdf, saveShopPdf } from "./shop/savePdf";
import { companyForPortal } from "@/cloud/portal";
import { docDay } from "@/features/docPdf";
import { openPdfPreview, saveEstimatePdf } from "@/features/estimatePdf";

/** the drawing's box: as tall as three quarters of its width */

/**
 * «Просмотр замера» on its own route (390, 820, «⤢ Открыть»): the screen around the body. On 1280 «Замеры» shows the
 * same body in its ListPanel (spec 33 П25.3 А).
 */
export default function ViewScreen() {
  const store = useStore();
  const { t } = useI18n();
  const params = useLocalSearchParams<{ m?: string; estimate?: string; from?: string; crew?: string }>();
  const mid = typeof params.m === "string" ? params.m : "";
  const m = mid ? measurementOf(gutterData(store.db), mid)?.m : undefined;
  const lead = m?.leadId ? store.db.leads.find((l) => l.id === m.leadId) : undefined;
  const addr = m?.propertyId ? store.db.properties.find((p) => p.id === m.propertyId) : undefined;
  const back = () => (router.canGoBack() ? router.back() : router.replace(moduleHref("gutters", "list") as Href));
  // #2995 (the open cards' one frame, ObjectScreen): a found measurement is an object screen of its own; «not found» stays a plain screen
  if (m) return <MeasurementView key={mid} mid={mid} estimate={params.estimate === "1"} from={params.from} crew={params.crew === "1"} onGone={back} route={{ back }} />;
  return (
    <Screen title={t("mod.gutters.view.title")} subtitle={lead?.name ?? addr?.address} back={back} help={{ body: t("mod.gutters.view.helpGone"), to: { href: moduleHref("gutters", "list") as Href, label: t("mod.gutters.view.toList") } }}>
      <MeasurementView key={mid} mid={mid} estimate={params.estimate === "1"} from={params.from} onGone={back} />
    </Screen>
  );
}

/**
 * The body of «Просмотр замера»: the screen above and the 1280 panel of «Замеры». `estimate` — «Смета из замера» /
 * «Обновить из замера» came with estimate=1: asked once (a press writes); `from` — "draw": «Править чертёж» goes back to that canvas.
 */
/** the sections of the measurement's own screen (spec 67 §8.9 п.3) */
export type MSection = "overview" | "files" | "history";

/** a link made in the sheet, said by the card (review K1 #3186 №3) */
type LinkDone = { undo: GuardedUndo | null; who: string };

export function MeasurementView({ mid, estimate: autoEstimate, from, crew, onGone, panel, route }: { mid: string; estimate?: boolean; from?: string; /** #3247: opened from a job — «Документы бригады» at once (the drawing, the cut G-1, the shop drawings G-2) */ crew?: boolean; /** the measurement was deleted from its card */ onGone: () => void; /** in the 1280 panel beside «Замеры»: one column */ panel?: boolean; /** its own screen (#2995): the object frame — the name, the row of actions, the one step, «⋯» */ route?: { back: () => void } }) {
  const store = useStore();
  const { device } = useDevice();
  const rowWords = useRowWords();
  const cols = device !== "phone" && !panel;
  /** its own screen (#2995): the head, the step and the actions are the object frame's, not the body's */
  const obj = !!route;
  /** a block of this section: the panel and the old card show every block, the object screen only its section's */
  const on = (k: MSection) => !obj || section === k;
  const { t, tn, money, day, lang } = useI18n();
  const toast = useToast();
  const g = gutterData(store.db);
  const found = mid ? measurementOf(g, mid) : null;
  const m = found?.m ?? null;
  const elements = found?.elements;
  const drawing = useMemo(() => drawnNow(m, elements ?? []), [m, elements]);
  const settings = store.db.company?.modules?.gutters?.settings;
  // #1092: the company's format of lengths — the sheet, the lists, the parts and the PDFs follow it
  const fmt = readLenFormat((settings as { lenFormat?: unknown } | undefined)?.lenFormat);
  // #5149: a sent or signed estimate — counted by its version here, on the crew's sheet and in the order
  const { estimates: allEstimates, company: ownCompany } = store.db;
  const rules = useMemo(
    () => ({ over: (mid ? estimateRules({ estimates: allEstimates, company: ownCompany }, mid) : undefined) ?? toRulesOverride(settings), corner: readRules(settings).corner }),
    [settings, mid, allEstimates, ownCompany],
  );
  // spec 79 (#3449): the drawing's checks, as the canvas counts them
  const hints = useMemo(() => shownHints(drawing, readRules(settings).runPerDsFt, rules.over), [drawing, settings, rules]);
  const measured = useMemo(() => (drawing.runs.length ? toMeasurement(drawing, { method: rules.corner }) : undefined), [drawing, rules]);
  const parts = useMemo<PartQty[]>(() => (measured ? countable(computeGutterParts(measured, rules.over).parts) : []), [measured, rules]);
  const spec = useMemo(() => measureSpec(drawing, parts, { rules: rules.over, ...(measured ? { m: measured } : {}) }), [drawing, parts, rules, measured]);
  const preview = useMemo(() => (parts.length ? measurementTotal(parts, store.db.catalog) : null), [parts, store.db.catalog]); // #4133: the estimate's own lines, never sample rates
  const money$ = canSeeClientMoney(store.role);
  const priceBanner = noPriceBanner(store.role, preview?.noPrice ?? 0); // #3459
  const shown = preview ? totalShown(preview) : null; // #4143
  const action = m ? estimateAction(store.db, m, drawing.runs.length > 0) : ({ kind: "none" } as const);
  const estimates = m ? store.db.estimates.filter((e) => e.doc?.options?.some((o) => o.lines.some((l) => countsIn(l, m.id)))) : [];
  const [linkOpen, setLinkOpen] = useState(false);
  // the paper menu of «Рабочие чертежи» (#1349): its button's place. Hooks stand above the «not found» return below —
  // a measurement that goes (deleted, a copy undone) must not change their count
  // «Подробно» (П25.3 Б7): what the drawing is made of — folded; the sheet, the action and the documents come first
  /** #4331: the drawing folded by default; open for the visit (a phone keeps it while the screen is there) */
  const [drawingOpen, setDrawingOpen] = useState(false);
  /** #4500: the one card of «Что на доме» open (DS §8.3а: one at a time) */
  const [houseOpen, setHouseOpen] = useState<string | null>(null);
  /** «⋯ → Документы бригады» (#2989) */
  const [crewDocs, setCrewDocs] = useState(!!crew);
  /** its own screen (#3028, spec 67 §8.9 п.3): the sections «Обзор · Фото · Сметы · История» */
  const [section, setSection] = useState<MSection>("overview");

  // «Править чертёж»: back to the canvas it came from; from a lead or an estimate — the canvas opens
  /** spec 79 §5.2: the canvas with its checks open (from the canvas itself — back to it: its plate says «Проверить») */
  const showChecks = () => {
    if (!m) return;
    if (from === "draw" && router.canGoBack()) router.back();
    else router.push(`${moduleHref("gutters", "draw")}?m=${encodeURIComponent(m.id)}&checks=1` as Href);
  };
  const edit = () => {
    if (!m) return;
    if (from === "draw" && router.canGoBack()) router.back();
    else router.push(`${moduleHref("gutters", "draw")}?m=${encodeURIComponent(m.id)}` as Href);
  };

  /** one press at a time; the screen is left after a made estimate (a second press would make a second one) */
  const busy = useRef(false);
  // #5358: the editor is pushed OVER this screen, it stays mounted — on the way back the one-press guard lets go (without it
  // «Открыть смету» was dead); while the screen is in front it holds, so a double press makes no second estimate
  useFocusEffect(useCallback(() => {
    busy.current = false;
  }, []));
  /** where it is, on the drawing sheet's title block (the screen's and the estimate's page): the job's address (the object's,
   *  else the lead's own), else the name, else «Черновик · без адреса» — in the sheet's language (#2159, code review) */
  const placeText = (tt: (k: DictKey) => string) => {
    if (!m) return undefined;
    const d = docWho(store.db, m, tt("mod.gutters.pdf.draft"));
    return d.address ?? d.who;
  };
  /** `silent` (#3027, spec 70 §4.1 А): the step that runs by itself — after «Готово» or a link the person stays on the card, a toast says
   *  what was done with «Вернуть»; where the person may not make an estimate (a tech, «notHere») — nothing, no false toast */
  const doEstimate = (silent = false, link?: LinkDone) => {
    if (!m || busy.current) return;
    if (action.kind === "open") return silent ? undefined : router.push(estimateHref(store.db, action.estimateId) as Href);
    busy.current = true;
    // #4841: the lead gets its client with this estimate — «Тот же клиент / Новый клиент» first, when it is not sure
    const lead = leadToAsk(store.db, m);
    if (!lead) return writeEstimate(silent, link);
    void match.ask(lead).then((r) => {
      if (r.go) return writeRef.current(silent, link, r.answer);
      busy.current = false;
      if (link && !r.said) sayLinked(link);
    });
  };
  const match = useLeadMatch();
  const writeEstimate = (silent: boolean, link?: LinkDone, answer?: LeadClientAnswer) => {
    if (!m) return;
    // #4472: one way to make it — the canvas's way out makes it the same (estimateInput.ts)
    const r = estimateFromDrawing(store, m, elements ?? [], undefined, answer);
    if (!r.ok) {
      busy.current = false;
      if (link) return sayLinked(link);
      if (silent) return;
      toast.show(t(r.reason === "noClient" ? "mod.gutters.est.noClient" : r.reason === "signed" ? "mod.gutters.est.signed" : r.reason === "notHere" ? "est.tech.notHere" : "mod.gutters.est.off"), undefined, { tone: "bad" });
      return;
    }
    const n = store.db.estimates.find((e) => e.id === r.estimateId)?.number;
    const said = recountedText(t, r.recounted) ?? (r.joined ? joinedSaid(t, n) : t(r.updated ? "mod.gutters.est.updated" : silent ? "mod.gutters.est.madeAuto" : "mod.gutters.est.made"));
    // review K1 #3186 №3: right after a link — one toast, one «Вернуть»: the estimate first, then the link and the new lead
    const quiet = silent && quietAutoUpdate(r);
    if (link) toast.show([t("mod.gutters.link.done", { who: link.who }), quiet ? "" : said].filter(Boolean).join(" · "), undoAll(store, [...(link.undo ? [link.undo] : []), r.undo]));
    else if (!quiet) toast.show(said, r.undo);
    if (silent) {
      busy.current = false;
      return;
    }
    router.push(estimateHref(store.db, r.estimateId) as Href);
  };
  // the answer comes later: the write runs with the store of then, not of the press
  const writeRef = useRef(writeEstimate);
  writeRef.current = writeEstimate;
  // «Смета из замера» (the lead) and «Обновить из замера» (the estimate's note) come here with estimate=1. Opening a link never writes:
  // an estimate to open is opened (nothing changes); one to make or update is ASKED — the person presses (the question on top)
  // #3027 (founder 26.11, #3047 А, #3048 А): the estimate comes BY ITSELF — after «Готово» on the canvas (from=draw) and when a draft gets its
  // lead or client here (a link): a new one, into the job's open one (a sent one too: «Изменена после отправки»), or its own draft
  // brought up to the drawing. Its own sent or signed one is never changed by itself (the step asks). Once per arrival / per link.
  // the link just made in the sheet (review K1 #3186 №3): said here, with the estimate if one comes by itself
  const linkDone = useRef<LinkDone | null>(null);
  const sayLinked = (l: LinkDone) => toast.show(t("mod.gutters.link.done", { who: l.who }), l.undo ?? undefined);
  const who = m ? m.leadId ?? m.propertyId ?? null : null;
  const [ask, setAsk] = useState(false);
  const autoAt = useRef<AutoStepState>(autoStepStart(who, from === "draw"));
  useEffect(() => {
    const link = linkDone.current;
    linkDone.current = null;
    if (!m) return;
    // review K1 #3186 №1: by itself only for who may see and make the estimate (a tech: nothing, no toast); #3673: the 1280 panel —
    // for a link made in it (its own «Привязать»), never twice with the card's screen over it (autoStep.ts)
    const { next, act } = autoStepDecide(autoAt.current, { who, money: money$, panel: !!panel, ownLink: !!link });
    autoAt.current = next;
    if (act === "step" && autoEstimateNow(store.db, m, drawing.runs.length > 0)) doEstimate(true, link ?? undefined);
    else if (link) sayLinked(link);
  });
  const auto = useRef(!!autoEstimate);
  useEffect(() => {
    if (!auto.current || !m || !money$) return;
    auto.current = false;
    if (action.kind === "open") doEstimate();
    else if (action.kind === "make" || action.kind === "update") setAsk(true);
  });

  // «чертёж как на бумаге» (founder 10.11, #739): a drawing sheet, not the canvas — the same one the PDFs carry
  const [w, setW] = useState(0);
  const sheet = useMemo(() => {
    if (!drawing.runs.length || !w) return null;
    const company = companyForPortal(store.db, store.companyName ?? APP_NAME);
    return blueprint(drawing, t, {
      company: company.name,
      address: placeText(t),
      date: docDay(new Date().toISOString(), company.timezone),
      rough: m?.accuracy !== "tape",
      fmt,
      rules: rules.over,
    }, w);
  }, [drawing, t, m, store.db, store.companyName, w, fmt, rules]);

  /** a word of the dictionary, or the value itself when the company named it its own way (a colour of its own) */
  const word = (key: string, raw: string) => {
    const v = t(key as DictKey);
    return v === key ? raw : v;
  };

  // DS §13 «Не найдено» (#1426): the one screen for every object — the words and the way back to the list (the panel: closes)
  if (!m) {
    const toList = () => (panel ? onGone() : router.replace(moduleHref("gutters", "list") as Href));
    return (
      <View testID="view-not-found" style={{ gap: space[4] }}>
        {/* #3583 (audit #3565, choice Б): the module is off (the demo site until «Подключить») — the shared Banner (DS Б9) ALONE: a «not
            found · maybe deleted» under it would give a second, wrong reason (design-review #3633); past the trial — its own title;
            «Подключить» only to the director (the others cannot) */}
        {moduleActive(store.db.company, KEY) ? (
          <NotFound title={t("mod.gutters.view.notFound")} listLabel={t("mod.gutters.view.toList")} onList={toList} />
        ) : (
          <Banner
            tone="warn"
            testID="view-locked"
            title={t(moduleState(store.db.company?.modules?.[KEY]).access === "expired" ? "mod.st.expired" : "mod.gutters.set.locked")}
            hint={t(store.role === "director" ? "mod.gutters.view.lockedHint" : "mod.gutters.notOnHintStaff")}
            action={store.role === "director" ? { label: t("mod.gutters.draw.connect"), onPress: () => router.push("/company/modules/gutters") } : undefined}
          />
        )}
      </View>
    );
  }
  const rough = m.accuracy !== "tape";
  // «Чертёж в PDF» (#509): the client's — no prices, in the client's language; the crew's — the cut, in the app's
  // the client's document: their estimate when there is one (its PDF carries the drawing's page, P4b) — only to those
  // who see the client's money; else the drawing without prices
  const clientEst = money$ ? estimateOfMeasurement(store.db, m.id) : undefined;
  /** #2990: whom the measurement is linked to now (the client's address wins over the lead, as in the head) and an estimate they have without it */
  const linkedTo = (() => {
    const prop = m.propertyId ? store.db.properties.find((x) => x.id === m.propertyId) : undefined;
    const cl = prop ? store.db.customers.find((c) => c.id === prop.customerId) : undefined;
    if (cl) return { kind: "client" as const, name: cl.name, href: `/client/${cl.id}` };
    const ld = m.leadId ? store.db.leads.find((l) => l.id === m.leadId) : undefined;
    return ld ? { kind: "lead" as const, name: ld.name, href: `/lead/${ld.id}` } : null;
  })();
  const other = otherEstimates(store.db, m)[0];
  /** the panel's (1280, `!obj`) one main button by the state (#699): «Привязать…», else the estimate's step — beside it only «Править чертёж» (#3065) */
  const panelMain: { props: { label: string; icon: "user" | "chevronRight" | "plus"; onPress: () => void }; id: string } | null =
    obj || !money$ ? null
    : action.kind === "needLead" ? { props: { label: t("mod.gutters.view.link"), icon: "user", onPress: () => setLinkOpen(true) }, id: "view-action-link" }
    : action.kind === "make" || action.kind === "update" || action.kind === "open"
      ? {
          props: {
            label: t(action.kind === "make" ? "mod.gutters.est.make" : action.kind === "update" ? "mod.gutters.est.update" : "mod.gutters.est.open"),
            icon: action.kind === "open" ? "chevronRight" : "plus",
            onPress: () => doEstimate(),
          },
          id: `view-action-${action.kind === "open" && action.signed ? "signed" : action.kind}`,
        }
      : null;
  const clientLang = clientLangOf(store.db, m);
  // #4331: «Что на доме» — gutters by kind (the length along the wall, how many), downspouts by kind, the corners; #4500: a card each
  const house = houseCards(t, tn, spec, fmt);
  /** «Открыть» — look first (#2157), «Отправить» — the file to send at once (a phone) */
  const pdf = (kind: "client" | "crew", how: "open" | "send" = "open") => {
    const company = companyForPortal(store.db, store.companyName ?? APP_NAME);
    // the client's drawing — the client's language; the crew's cut OPENED here — this app's language (#3524), SENT — the company's
    // document language: who reads it is not known (rule 7; review #3599)
    const docLang = gutterDocLang(store.db, m, kind, lang, how);
    const tt = tFor(docLang);
    // whose and where — or «Черновик · без адреса» (#2159), in the document's language
    const dw = docWho(store.db, m, tt("mod.gutters.pdf.draft"));
    // #5149: the client's paper says what their estimate says — a draft not updated yet too
    const over = kind === "client" && measured ? estimateRules(store.db, m.id, true) : undefined;
    const html = drawingPdfHtml({
      kind,
      drawing,
      spec: over && measured ? measureSpec(drawing, countable(computeGutterParts(measured, over).parts), { rules: over, m: measured }) : spec,
      t: tt,
      opts: { lang: docLang },
      company,
      who: dw.who,
      address: dw.address,
      rough,
      date: docDay(new Date().toISOString(), company.timezone),
      fmt,
      rules: over ?? rules.over,
    });
    (how === "open" ? openPdfPreview : saveEstimatePdf)(html, drawingPdfName(kind, tt, dw.who)).catch(() => toast.show(t("err.pdfSave"), undefined, { tone: "bad" }));
  };

  // «Заказ материалов» (MO-1, #1349): the supplier's order on Letter, in English (spec 36 №19); the quantities are the estimate's
  // (`parts`). The detailed shop drawings G-1/G-2 are gone from the app (the founder 02.12, #3526: «старые подробные чертежи не надо…
  // для бригады не нужны»; 22.11, #2416): «Чертёж» is the one drawing for everyone.
  const order = (how: "open" | "send" = "open") => {
    const company = companyForPortal(store.db, store.companyName ?? APP_NAME);
    // the supplier's order — en (spec 36 №19)
    const tt = tFor(gutterDocLang(store.db, m, "supplier"));
    // whose and where on every sheet — or «Черновик · без адреса» (#2159), in the sheet's language
    const dw = docWho(store.db, m, tt("mod.gutters.pdf.draft"));
    const r = readRules(settings);
    const set = shopSheets(drawing, {
      t: tt,
      job: shopJob(company, { client: dw.who, address: dw.address, date: docDay(new Date().toISOString(), company.timezone) }),
      rules: { hangerSpacingIn: r.hangerSpacingIn, hangerStepIn: r.hangerStepIn, hangerExtra: r.hangerExtra, wasteFt: rules.over.wasteFt ?? r.wasteFt, dsStickFt: (rules.over.dsStickIn ?? DEFAULT_GUTTER_RULES.dsStickIn) / 12, storyFt: r.storyFt, corner: r.corner, engine: rules.over },
      parts,
      fmt,
    });
    if (set.orderProblems.length) toast.show(t("mod.gutters.shop.problems", { n: set.orderProblems.length }));
    (how === "open" ? openShopPdf : saveShopPdf)(shopHtml(set.order, shopFileName(tt, "order", dw.who), "letter"), shopFileName(tt, "order", dw.who), shopPagePt(set.order, "letter")).catch(() => toast.show(t("err.pdfSave"), undefined, { tone: "bad" }));
  };

  // #4143 (variant B — design-reviewer, lead of shift 33): lines with no price — one banner at the top, right under «Сейчас» and before the
  // sections (DS Б9), not in the total's card under the drawing (unseen on the first screen). Those who change prices — warn with «Открыть
  // цены» (only while the module is on); the technician — info, «Цены ставит офис». One banner at a time: after the estimate question and
  // the drawing's checks (#3459)
  // #4373: the parts of THIS drawing that have no item in the price list at all — «Создать» makes them (sample or founder's price, rule 9)
  // right here, one «Вернуть»; what is left without a price (a sample $0) goes on to «Цены». Who changes prices, module on, only.
  // #4791 (crm-review): the drawing's LABOUR too (install by storey…) — made here as the price list makes it (`laborRows`), so one press leaves
  // nothing that must be priced elsewhere
  const laborHere = useMemo(() => { const own = new Set(pricedWork(parts, store.db.catalog).filter((x) => x.kind === "labor").map((x) => matchKey(x))); return laborRows().filter((r) => own.has(r.key)); }, [parts, store.db.catalog]);
  const missingHere = useMemo(
    () => (priceBanner?.tone === "warn" && parts.length ? missingItems(store.db.company?.id ?? "demo", [...laborHere, ...rowsOfParts(parts)], store.db.catalog, (p) => partName(t, p, fmt), supplierForParts(settings, store.db.catalog)) : []),
    [priceBanner, parts, laborHere, store.db.catalog, store.db.company?.id, settings, t, fmt], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const madeHere = useRef(false);
  const afterMake = useRef(false);
  const toastShown = useToastShown();
  const seriesTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** #4364: after «Создать позиции» the banner there («Назначить цены» or the samples') — its buttons `toastArmMs` later: the second tap
   *  of a double one opens no price and leaves not for «Цены» */
  const [armed, setArmed] = useState(true);
  useEffect(() => {
    if (armed) return;
    const id = setTimeout(() => setArmed(true), motion.toastArmMs);
    return () => clearTimeout(id);
  }, [armed]);
  /** the price sheet of a sample, held while it goes out (DS Б1) */
  /** #4766: which item's price sheet is open, and whether as one of the series of samples (one state: a row opened later is never «in the series») */
  const [quickAt, setQuickAt] = useState<QuickAt | null>(null);
  const quickId = quickAt?.id ?? null;
  const setQuickId = (id: string | null) => setQuickAt(id ? { id, series: false } : null);
  const quick = useHeldSheet(quickId ? store.db.catalog.find((x) => x.id === quickId) ?? null : null);
  const makeHere = () => {
    if (madeHere.current || !missingHere.length) return;
    madeHere.current = true;
    const items = withSuppliers(store.db, missingHere);
    const undo = makeItems(store, items);
    setArmed(false);
    // #4364: how many, which prices, and where they are now (the founder 13.12: «непонятно, что произошло»)
    const made = madeSummary(items);
    // #4934 п.10: the price sheet that opens once the toast is gone is said beforehand — only when it will open (with or without the
    // network: the items are made at once, the series opens either way — code-review); then short, one line on 390 (shift 67): the
    // sheet itself goes through what is left
    const then = seriesAfterMake(made, toPrice.length);
    const said = then ? t(store.online ? "mod.gutters.view.madeThen" : "mod.gutters.view.madeThenOffline", { n: made.n }) : madeText(t, made, "prices", store.online);
    toast.show(said, withAfter(undo, () => { madeHere.current = false; afterMake.current = false; }));
    afterMake.current = true; // #4791: the prices are set right here, one by one — the series opens once the new items are in the list
  };
  useEffect(() => {
    madeHere.current = false;
  }, [missingHere]);
  const asking = ask && (action.kind === "make" || action.kind === "update");
  // #4460 (founder 16.12, #4411: «Пусть поставщик с этим разбирается. Поставщик знает, для какого гаттерса какой нужен койл»): no banner
  // of the coil's blank width — the supplier picks it; one banner at a time (DS Б9): the estimate question → the checks → no price → samples
  // #4364 PR-В (crm review of PR-Б №3): the parts of THIS drawing priced by a sample — the estimate would go on example prices; who
  // changes prices sets them here (DS §13.2: the price sheet right here), or keeps them («Оставить так» — the same `samplesOk` as «Цены и прайс»).
  // The least urgent: after no price. Its buttons come `toastArmMs` after «Создать позиции» (the banner takes its place)
  const canPrice = store.role !== "tech" && moduleActive(store.db.company, KEY);
  const samples = useMemo(() => {
    if (!canPrice || !parts.length) return [];
    const kept = samplesKept(settings);
    const cat = store.db.catalog;
    return sampleItems([...laborHere, ...rowsOfParts(parts)], (p) => (priceFromOtherDegree(cat, p) ? undefined : findPriced(cat, p).it)).filter((it) => !kept.has(it.id));
  }, [canPrice, parts, laborHere, settings, store.db.catalog]);
  // #4791: what the series sets — the items of THIS drawing whose estimate line has no price (a $0 sample, a broken price), then the samples;
  // once each, in the estimate's order
  const toPrice = useMemo(() => {
    if (!canPrice || !parts.length) return samples;
    const cat = store.db.catalog;
    const out = new Map<string, CatalogItem>();
    for (const l of linesFromParts(parts, cat, () => "", () => "")) {
      const it = l.source?.noPrice && l.catalogItemId ? cat.find((x) => x.id === l.catalogItemId) : undefined;
      if (it && it.kind !== "kit" && !out.has(it.id)) out.set(it.id, it);
    }
    for (const it of samples) if (!out.has(it.id)) out.set(it.id, it);
    return [...out.values()];
  }, [canPrice, parts, store.db.catalog, samples]);
  const setSample = () => {
    afterMake.current = false; // pressed by hand before the toast went: the series opens now, not once more later
    const it = toPrice[0];
    if (!it) return;
    if (it.kind === "kit") return router.push(`/catalog/${it.id}` as Href);
    setQuickAt({ id: it.id, series: true });
  };
  /** #4766: «Сохранить» on an untouched sample in the series — kept as it is (the same `samplesOk` as «Оставить так»), its whole price group */
  /** #4766: «Сохранить» on an untouched sample in the series — kept as it is (the same `samplesOk` as «Оставить так»), its whole price group */
  const keepIds = (ids: string[]) => {
    const undo = store.saveModuleSettings("gutters", withSamplesKept(settings, ids));
    if (undo) toast.show(store.online ? t("mod.gutters.pr.samplesOkDone") : t("offline.queued"), undo);
  };
  const series: QuickSeries | undefined = quickAt?.series
    ? {
        items: toPrice,
        onKeep: keepIds,
        onNext: (n) => {
          const step = seriesNext(n);
          setQuickAt(step.at);
          if (step.route) router.push(step.route as Href);
        },
      }
    : undefined;
  const keepSamples = () => {
    const base = settings && typeof settings === "object" ? (settings as Record<string, unknown>) : {};
    const undo = store.saveModuleSettings("gutters", { ...base, samplesOk: [...new Set([...samplesKept(settings), ...samples.map((it) => it.id)])] });
    if (undo) toast.show(store.online ? t("mod.gutters.pr.samplesOkDone") : t("offline.queued"), undo);
  };
  // #4791 (founder 19.12: «Назначить цены много раз дублируется и ведут в одно место»; decision of shift 59): ONE banner about prices (DS Б9) and
  // ONE button — «Поставить цены (N)»: the items this drawing has none of are made (supplier's price or a sample, rule 9) and the price sheet
  // opens one by one over THIS drawing's items only (`QuickPriceSheet` series, #4766) — never the whole price list. Only samples left (all
  // priced) — the same words and series (design-review: one action, one word), «Оставить так» keeps them; the drawing's labour is made too. The technician — info, no button: the office sets prices
  useEffect(() => {
    // once the made items are in the list (nothing missing any more) AND the toast «Создано … · Вернуть» is gone (rule 5: «Вернуть» is never
    // under the sheet — design-/crm-review #4925): the series of what is left to price; «Вернуть» drops the flag, nothing opens
    if (!afterMake.current || missingHere.length || toastShown) return;
    afterMake.current = false;
    if (!toPrice.length) return;
    // after `toastArmMs`, as the banner's buttons come back (a ref, not the effect's cleanup: the flag is spent)
    seriesTimer.current = setTimeout(() => { seriesTimer.current = null; setSample(); }, motion.toastArmMs);
  }, [toPrice, missingHere, toastShown]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (seriesTimer.current) clearTimeout(seriesTimer.current); }, []);
  const noPriceN = preview?.noPrice ?? 0;
  // #5314: what the client has not chosen comes before the prices — a part of them waits for it (DS Б9: one banner)
  const openNow = openOf(drawing);
  const openTop = anyOpen(openNow) ? (
    <Banner
      tone="info"
      testID="view-open"
      title={t("mod.gutters.open.title", { what: openList(t, openNow) })}
      action={moduleActive(store.db.company, KEY) ? { label: t("mod.gutters.open.choose"), onPress: () => router.push(`/module/gutters/draw?m=${encodeURIComponent(m.id)}&choose=1&from=doc` as Href) } : undefined}
    />
  ) : null;
  const priceTop = asking || hints.length ? null
    : openTop ? openTop
    : priceBanner?.tone === "info" ? <Banner tone="info" testID="view-noprice" title={t("mod.gutters.view.noPriceTitle", { n: noPriceN })} hint={t("mod.gutters.view.noPriceTech")} />
    : priceBanner || samples.length ? (
      <Banner
        tone="warn"
        testID={priceBanner ? "view-noprice" : "view-samples"}
        title={priceBanner ? t("mod.gutters.view.noPriceTitle", { n: noPriceN }) : tn("mod.gutters.pr.samples", samples.length)}
        // the hint says where the prices are set: made here / here one by one / in the price list (the labour has no item to set here)
        hint={priceBanner ? t(missingHere.length && canPrice ? (seriesAfterMake(madeSummary(missingHere), toPrice.length) ? "mod.gutters.pr.makeNHint" : "mod.gutters.pr.makeNHintAll") : toPrice.length ? "mod.gutters.view.setPricesHint" : "mod.gutters.view.noPriceHint") : tn("mod.gutters.pr.samplesHint", samples.length)}
        action={!canPrice || !armed ? undefined
          : missingHere.length ? { label: t("mod.gutters.view.setPricesN", { n: noPriceN }), onPress: makeHere }
          : toPrice.length ? { label: t("mod.gutters.view.setPricesN", { n: priceBanner ? noPriceN : toPrice.length }), onPress: setSample }
          // nothing of this drawing's ITEMS to set here — the labour (install) has no item to price one by one: the price list, where its rates are
          : { label: t("mod.gutters.view.setPricesN", { n: noPriceN }), onPress: () => router.push("/module/gutters/prices" as Href) }}
        dismiss={!priceBanner && canPrice && armed ? { label: t("mod.gutters.check.ok"), onPress: keepSamples } : undefined}
      />
    ) : null;
  // #4795: why there is no estimate yet — the first that holds it (no drawing → no client → prices → the step itself)
  const estNoneWhy = !drawing.runs.length ? t("mod.gutters.view.estNoneDraw")
    : !money$ ? t("mod.gutters.view.estNoneTech")
    : action.kind === "needLead" ? t("mod.gutters.view.estNoneLead")
    : preview?.open ? t("est.open.sum")
    : preview?.noPrice && canPrice ? t("mod.gutters.view.estNonePrice", { n: preview.noPrice })
    : t("mod.gutters.view.estNoneMake");
  const content = (
    <>
      <View testID="view-screen" style={{ gap: space[4] }}>
        {obj ? null : <CardHead m={m} drawn={drawing.runs.length > 0} onGone={onGone} onCrewDocs={drawing.runs.length ? () => setCrewDocs(true) : undefined} />}
        {/* 820 / 1280 on its own page: two columns — the sheet and the action on the left, the documents, the photos and
            the rest on the right (П25.3 Б); a phone and the 1280 panel — one column, the same order */}
        <View style={cols ? { flexDirection: "row", alignItems: "flex-start", gap: space[4] } : { gap: space[4] }}>
        <View style={{ gap: space[4], ...(cols ? { flex: 1, minWidth: 0 } : {}), ...(obj && section !== "overview" ? { display: "none" as const } : {}) }}>
        {on("overview") ? (<>
        {/* came by a link to make / update the estimate: the question on top, above the content (DS Б9) — a press writes */}
        {ask && (action.kind === "make" || action.kind === "update") ? (
          <Banner
            tone="info"
            testID="view-estimate-ask"
            title={t(action.kind === "make" ? "mod.gutters.view.askMake" : "mod.gutters.view.askUpdate")}
            hint={action.kind === "update" ? t("mod.gutters.est.keeps") : undefined}
            action={{ label: t(action.kind === "make" ? "mod.gutters.est.make" : "mod.gutters.est.update"), onPress: () => { setAsk(false); doEstimate(); } }}
            onClose={() => setAsk(false)}
          />
        ) : null}
        {/* spec 79 §5.2 (#3449): the drawing's checks before the estimate — one line, never holding it; one banner at a time (DS Б9) */}
        {!(ask && (action.kind === "make" || action.kind === "update")) && hints.length ? (
          // «Показать» (design review 79-2 №4): the canvas with «Проверка чертежа» open, not a bare canvas; one finding — said here already
          <Banner tone="warn" testID="view-checks" title={t("mod.gutters.check.viewRow", { n: hints.length })} hint={hints.length === 1 ? hintText(t, hints[0]!, drawing, fmt).title : undefined} action={moduleActive(store.db.company, KEY) ? { label: t("mod.gutters.check.show"), onPress: showChecks } : undefined} />
        ) : null}
        {/* #4143: the 1280 panel has no «Сейчас» — the price banner leads the body there (on its own screen it is under «Сейчас») */}
        {!obj ? priceTop : null}
        {/* #4331 (founder 13.12, #4308 А1: «если у позиции нет цены — предупреждение и решение, что с ними делать»): what the estimate
            will be, first — a whole sum by the company's prices; lines without a price — no sum (it would mislead), «Назначить цены» */}
        {obj && money$ && estimates.length ? (
          <ListGroup separate testID="view-estimates">
            {estimates.map((e) => (
              <GroupRow key={e.id} testID={`view-estimate-${e.id}`} {...estimateRow(e, estimateSum(e, moneyWholeText, t), { status: estimateView(e).s, label: t(estimateView(e).l) }, rowWords)} subtitle={undefined} onPress={() => router.push(`/estimate/${e.id}` as Href)} />
            ))}
          </ListGroup>
        ) : null}
        {money$ && preview && !(obj && estimates.length) ? (
          <Card style={{ gap: space[1] }}>
            <View testID="view-total" style={{ gap: space[1] }}>
              <T v="caption" tone="mut">{obj ? (samples.length ? "Выйдет по ценам-образцам" : "Выйдет по вашим ценам") : t(samples.length ? "mod.gutters.view.sumBySamples" : "mod.gutters.view.sumByPrices")}</T>
              {preview.open ? (
                <View testID="view-total-open"><T v="body">{t("est.open.sum")}</T></View>
              ) : shown!.kind === "sum" && !shown!.noPrice ? (
                <T v="title" w="bold" tabular>{moneyWholeText(shown!.cents)}</T>
              ) : (
                <View testID="view-total-noprice" style={{ gap: space[1] }}>
                  {/* the count is the banner's under «Сейчас» (DS Б9: one signal); here — why there is no sum */}
                  <T v="body">{t(store.role === "tech" ? "mod.gutters.view.noPriceTech" : "mod.gutters.view.sumNoPriceHint")}</T>
                </View>
              )}
            </View>
            {/* #4791: no button here — the prices are the banner's under «Сейчас» (one place, one button); this card only says why there is no sum */}
          </Card>
        ) : null}
        {!drawing.runs.length ? (
          <View testID="view-empty"><T tone="mut">{t("mod.gutters.view.empty")}</T></View>
        ) : null}

        {/* the main action by the state (#699) and «Править чертёж» — one main and one secondary in a row; where to go next — rows «›»
            (#3065, founder #3064: «никаких столбиков кнопок») */}
        {obj ? null : <View style={{ gap: space[2] }}>
          {/* what comes next once it is linked (#2990): whose it is now, an estimate they already have without this drawing */}
          {!obj && linkedTo ? (
            <View testID="view-next" style={{ gap: space[1] }}>
              <T v="body" w="semibold">{t(linkedTo.kind === "lead" ? "mod.gutters.card.atLead" : "mod.gutters.card.atClient", { name: linkedTo.name })}</T>
              {money$ && other && action.kind === "make" ? (
                <View testID="view-next-other"><T v="caption" tone="mut">{t("mod.gutters.card.otherEst", { n: other.number ?? "", state: t(estimateView(other).l) })}</T></View>
              ) : null}
            </View>
          ) : null}
          {/* one main and «Править чертёж» — the pair of DS §7.5 (side by side, or full width one under the other when they do not fit);
              on its own card the step and the pencil stand in «Сейчас» (#3182, #3183) — here «Править чертёж» only without a step */}
          {panelMain ? (
            <ButtonPair main={panelMain.props} second={{ label: t("mod.gutters.view.edit"), icon: "pencil", onPress: edit }} ids={{ main: panelMain.id, second: "view-edit" }} />
          ) : !obj ? (
            <View testID="view-edit" style={{ alignItems: "flex-start" }}><Button label={t("mod.gutters.view.edit")} icon="pencil" variant="secondary" onPress={edit} /></View>
          ) : null}
          {!obj && action.kind === "update" ? (
            <View testID="view-stale"><T v="caption" tone="mut">{t("mod.gutters.view.stale")}</T></View>
          ) : null}
          {!obj && ((money$ && other && action.kind === "make") || linkedTo) ? (
            <ListGroup testID="view-go">
              {money$ && other && action.kind === "make" ? (
                <GroupRow testID="view-open-other" title={t("mod.gutters.card.openEst", { n: other.number ?? "" })} lead={{ icon: "invoice" }} chevron onPress={() => router.push(`/estimate/${other.id}` as Href)} />
              ) : null}
              {linkedTo ? (
                <GroupRow testID="view-open-who" title={t(linkedTo.kind === "lead" ? "mod.gutters.card.openLead" : "mod.gutters.card.openClient")} subtitle={linkedTo.name} lead={{ icon: linkedTo.kind === "lead" ? "inbox" : "user" }} chevron onPress={() => router.push(linkedTo.href as Href)} />
              ) : null}
            </ListGroup>
          ) : null}
        </View>}
        </>) : null}
        </View>
        <View style={{ gap: space[4], ...(cols ? { flex: 1, minWidth: 0 } : {}) }}>

        {/* «Документы» (#2989, founder 27.11: «должен быть просто чертёж и заказ материалов отдельно»; 25.11: «есть смета, к ней
            прикреплён чертёж, и к ней заказ поставщику», spec 67 §8.9 п.4): two rows — «Чертёж» (no prices, the client's language) and
            «Заказ материалов» (the supplier's, always EN; not for those who do not see the money). With an estimate they are its
            attachments: the estimate first, «Прикреплено к смете …». The crew's cut and the shop drawings — «⋯ → Документы бригады»
            until the job's card has them (#2729) */}
        {/* #4795 (founder 19.12: «Открыл сметы там её нет»): the tab with no estimate says why (DS §13.2, rule 33) — the step itself is «Сейчас»
            on this same screen, never a second button here (rule 34) */}
        {on("files") && drawing.runs.length ? (
          <View testID="view-docs">
          <ListGroup separate title={t("mod.gutters.card.docs")}>
            <GroupRow testID="view-pdf-client" lead={{ icon: "ruler" }} title="Чертёж для клиента" subtitle={`PDF · без цен · ${clientLang.toUpperCase()}`} chevron onPress={() => pdf("client")} />
            {money$ ? <GroupRow testID="view-pdf-shop-order" lead={{ icon: "box" }} title={t("mod.gutters.shop.docOrder")} subtitle="PDF · поставщику · EN" chevron onPress={() => order()} /> : null}
            <GroupRow testID="view-pdf-crew" lead={{ icon: "crew" }} title="Раскрой для бригады" subtitle={`PDF · деталей: ${spec.parts.length}`} chevron onPress={() => pdf("crew")} />
          </ListGroup>
          </View>
        ) : null}

        {on("files") ? (
        <View testID="view-photos">
          <MeasurePhotos framed measurementId={m.id} testID="view-photo-strip" readOnly={!moduleActive(store.db.company, KEY)} />
        </View>
        ) : null}
        {/* «История» (#3028): what happened to the drawing and its estimates, newest first */}
        {obj && section === "history" ? (
          <View testID="view-history">
            <ListGroup separate>
              {[
                ...(m.updatedAt ? [{ key: "drawn", icon: "pencil" as const, title: "Чертёж изменён", at: m.updatedAt }] : []),
                ...estimates.flatMap((e) => [
                  ...(e.sentAt ? [{ key: `${e.id}-sent`, icon: "send" as const, title: `Смета ${e.number ?? ""} отправлена`, at: e.sentAt }] : []),
                  ...(e.approvedAt ? [{ key: `${e.id}-ok`, icon: "signature" as const, title: `Смета ${e.number ?? ""} подписана`, at: e.approvedAt }] : []),
                ]),
              ].sort((a, b) => b.at.localeCompare(a.at)).map((x) => (
                <GroupRow key={x.key} compact lead={{ icon: x.icon }} title={x.title} subtitle={x.at ? day(x.at) : undefined} testID={`view-hist-${x.key}`} />
              ))}
            </ListGroup>
          </View>
        ) : null}

        {/* the drawing — folded to one line (#4331, founder: «предпросмотр в развёрнутом виде, должен сворачиваться»); open — the sheet
            whole, to look at only: no gestures, nothing to tap. #4925 (review): above «Что на доме» — the drawing first, then what is on it (DS §8.14) */}
        {obj && on("overview") && drawing.runs.length ? (
          <ListGroup separate>
            <FoldRow testID="view-drawing-fold" title={t("mod.gutters.view.drawingFold")} qty={drawing.runs.some((r) => r.byPhoto) ? "Длины по фото, примерно" : undefined} open={drawingOpen} onToggle={() => setDrawingOpen((o) => !o)}>
              <View testID="view-drawing" pointerEvents="none" onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}>{sheet ? <DocSheet sheet={sheet} testID="view-svg" /> : null}</View>
            </FoldRow>
          </ListGroup>
        ) : null}
        {!obj && drawing.runs.length ? (
          <View style={{ gap: space[1] }}>
            <Collapsible testID="view-drawing-fold" title={t("mod.gutters.view.drawingFold")} open={drawingOpen} onToggle={setDrawingOpen}>
              {/* the sheet is built for the width it gets (measured once open) */}
              <View testID="view-drawing" pointerEvents="none" onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}>
                {sheet ? <DocSheet sheet={sheet} testID="view-svg" /> : null}
              </View>
            </Collapsible>
            {/* #3557: a length read off a photo is not a measured one — said at the drawing; gone once every one is entered by hand */}
            {drawing.runs.some((r) => r.byPhoto) ? <View testID="view-by-photo"><T v="caption" tone="mut">{t("mod.gutters.plan.ruler.about")}</T></View> : null}
          </View>
        ) : null}

        {/* #4331 (founder 13.12, #4308: «Подробно — не понимаю», «по лицевой / по стене не нужны»): what is on the house — a few rows,
            one length each; the cut (along the wall / the face, the corners) is the crew's, in their sheet; the full list of materials —
            in the documents (the estimate, the order; founder: «полный список материалов должен быть в смете, в инвойсе, в заказе») */}
        {on("overview") && house.length ? (
          <View testID="view-house" style={{ gap: space[2], ...(cols ? { maxWidth: layout.formMax } : {}) }}>
            <T v="heading" w="semibold">{t("mod.gutters.view.house")}</T>
            {/* #4500 (founder 16.12: «такими же карточками… в замере»; DS §8.3а): each kind its own card (rule 12), opens in place — each
                piece of it; one open at a time */}
            <ListGroup separate>
              {house.map((r) =>
                // #4925: a row that says all under its name (the corners by kind, the ends and adapters) does not open — no chevron
                !r.facts.length ? (
                  <GroupRow key={r.key} testID={`view-house-${r.key}`} title={r.title} subtitle={r.qty} subtitleLines={2} value={r.figure} />
                ) : (
                <FoldRow
                  key={r.key}
                  testID={`view-house-${r.key}`}
                  title={r.title}
                  qty={r.qty}
                  figure={r.figure}
                  open={houseOpen === r.key}
                  onToggle={() => setHouseOpen((o) => (o === r.key ? null : r.key))}
                  hint={t(houseOpen === r.key ? "mod.gutters.view.houseShut" : "mod.gutters.view.houseOpen")}
                >
                  {r.facts.map((f, i) => (
                    <FoldFact key={i} label={f.label} value={f.value} numeric testID={`view-house-${r.key}-${i}`} />
                  ))}
                </FoldRow>
                ),
              )}
            </ListGroup>
          </View>
        ) : null}

        {/* the estimates of this measurement (#707): compact cards */}
        {!obj && money$ && estimates.length ? (
          <View testID="view-estimates" style={{ gap: space[2] }}>
            <T v="heading" w="semibold">{t("mod.gutters.view.estimates")}</T>
            <CardList>
              {estimates.map((e) => (
                <EstimateListCard key={e.id} e={e} density="compact" />
              ))}
            </CardList>
          </View>
        ) : null}
        </View>
        </View>
      </View>
      <QuickPriceSheet key={quickSheetKey(quick.opening, quick.value)} item={quick.value} visible={quick.visible} onExited={quick.onExited} onClose={() => setQuickAt(null)} series={series} />
      {match.sheet}
      <LinkSheet visible={linkOpen} onClose={() => setLinkOpen(false)} measurementId={m.id} start="clients" onLinked={(undo, w) => { linkDone.current = { undo, who: w }; }} />
      {/* «Документы бригады» (#2989): the cut, off the card — kept until the job's card has it (#2729); the shop drawings G-1/G-2 are gone (#3526) */}
      <Sheet visible={crewDocs} onClose={() => setCrewDocs(false)} title={t("mod.gutters.card.crewDocs")}>
        <View testID="view-crew-docs" style={{ gap: space[1] }}>
          <T v="caption" tone="mut">{t("mod.gutters.card.crewDocsHint")}</T>
          <DocRow id="crew" title={t("mod.gutters.card.docCrew")} sub={t("mod.gutters.card.docCrewSub", { n: spec.parts.length })} openTestID="view-pdf-crew" onOpen={() => pdf("crew")} onSend={() => pdf("crew", "send")} />
        </View>
      </Sheet>
    </>
  );
  if (!obj || !route) return content;
  // #3027: the job's open estimate the step puts this drawing into — «Добавить в EST-0006» (not a second estimate)
  const tg = action.kind === "make" ? estimateTarget(store.db, m) : null;
  const joinTo = tg?.kind === "join" ? tg.estimate : null;
  // #2995: the one step by the state (#699) — under the name and its row of actions; a second one («Открыть EST-…») goes into «⋯»
  const main = !money$ ? undefined
    : action.kind === "needLead" ? { label: t("mod.gutters.view.link"), onPress: () => setLinkOpen(true), testID: "view-action-link" }
    : action.kind === "make" || action.kind === "update" || action.kind === "open"
      ? { label: joinTo ? addToLabel(t, joinTo.number) : t(action.kind === "make" ? "mod.gutters.est.make" : action.kind === "update" ? "mod.gutters.est.update" : "mod.gutters.est.open"), onPress: () => doEstimate(), testID: `view-action-${action.kind === "open" && action.signed ? "signed" : action.kind}` }
      : undefined;
  // founder 29.11 (#3182): «Править чертёж» in one row with the step («Открыть смету»); another estimate of the lead — in «⋯».
  // design-reviewer 29.11 (#3183): the round pencil 40 at the end of the pair (`ButtonPair icon`, DS §7.4) — the row holds on 390 in
  // every language and state; a word beside the step put it in a column («Править чертёж» 163 > the half 159, «Edit the drawing» 211)
  const pencil = { icon: "pencil" as const, a11y: t("mod.gutters.view.edit"), onPress: edit, testID: "view-edit" };
  const extra = money$ && other && action.kind === "make" ? { label: t("mod.gutters.card.openEst", { n: other.number ?? "" }), onPress: () => router.push(`/estimate/${other.id}` as Href), testID: "view-open-other" } : undefined;
  // «Сейчас» (#3028, as the lead's and the client's cards): why this step, the one button, a second one beside it
  const reason =
    action.kind === "needLead" ? t(main ? "mod.gutters.now.needLead" : "mod.gutters.now.needLeadTech")
    : action.kind === "make" ? (other ? t("mod.gutters.card.otherEst", { n: other.number ?? "", state: t(estimateView(other).l) }) : t("mod.gutters.now.make"))
    : action.kind === "update" ? t("mod.gutters.now.update")
    : action.kind === "open" ? t(action.signed ? "mod.gutters.now.signed" : "mod.gutters.now.open")
    : t("mod.gutters.view.empty");
  void reason; void pencil;
  const mine = action.kind === "open" ? clientEst : undefined;
  const ready = mine?.status === "draft" ? mine : undefined;
  const again = !!ready && draftWentOut(ready);
  const sign = mine?.status === "awaiting_countersign" ? mine : undefined;
  const after = mine?.status === "approved" && measurementState(store.db, m, drawing.runs.length > 0).changed ? mine : undefined;
  const afterJob = after ? store.db.jobs.find((j) => j.estimateId === after.id) : undefined;
  const step = !drawing.runs.length ? { label: "Начертить", onPress: edit, testID: "view-edit-main"}
    : !money$ ? undefined
    : action.kind === "needLead" ? { label: "Выбрать клиента", onPress: () => setLinkOpen(true), testID: "view-action-link", hint: "Без клиента сметы не сделать", tone: "info" as const }
    : action.kind === "make" ? { label: joinTo ? addToLabel(t, joinTo.number) : "Сделать смету", onPress: () => doEstimate(), testID: "view-action-make", hint: other ? `${other.number ?? "Смета"} — без этого чертежа` : "Чертёж готов", tone: "info" as const }
    : action.kind === "update" ? { label: "Обновить смету", onPress: () => doEstimate(), testID: "view-action-update", hint: "Чертёж изменён после сметы", tone: "warn" as const }
    : sign ? { label: "Подписать", onPress: () => router.push(`/estimate/${sign.id}` as Href), testID: "view-action-sign", hint: "Клиент подписал, ждёт вас", tone: "info" as const }
    : afterJob ? { label: "Изменить заказ", onPress: () => router.push(`/job/${afterJob.id}` as Href), testID: "view-action-change", hint: "Чертёж изменён после подписи", tone: "warn" as const }
    : ready ? { label: again ? "Отправить изменения" : "Отправить смету", onPress: () => router.push(`/estimate/${ready.id}?send=1` as Href), testID: "view-action-send", hint: hints.length ? "Сначала проверьте чертёж" : again ? "У клиента старая смета" : "Смета ещё не отправлена", tone: hints.length ? "warn" as const : "info" as const }
    : undefined;
  void main;
  const now = priceTop;
  const sections = [
    { key: "overview" as const, label: t("mod.gutters.sec.overview") },
    { key: "files" as const, label: "Файлы" },
    { key: "history" as const, label: t("mod.gutters.sec.history") },
  ];
  return (
    <MeasurementObject m={m} drawn={drawing.runs.length > 0} back={route.back} onGone={onGone} onEdit={edit} onCrewDocs={drawing.runs.length ? () => setCrewDocs(true) : undefined} now={now} step={step} extra={extra} sections={sections} section={section} onSection={setSection}>
      {content}
    </MeasurementObject>
  );
}

/** a row of «Документы»: who reads it, what it is (rule 12: rows of one object inside its card) */
/** `onSend` — «Отправить» before the «›», on a phone only (#2157); the whole row opens the document (on the web the print preview already saves it) */
function DocRow({ id, title, sub, openTestID, onOpen, onSend, icon = "invoice" }: { id: string; title: string; sub: string; openTestID: string; onOpen: () => void; onSend?: () => void; /** what the document is (#2989, Н6: not «$» on every row) */ icon?: IconKey }) {
  const { t } = useI18n();
  const send = onSend && Platform.OS !== "web";
  // #4865 (founder 19.12): the whole row opens the document («›» at the end, no «Открыть»); «Отправить» (phone only) is an icon before the «›»
  return (
    <View testID={`view-doc-${id}`}>
      <View testID={openTestID}>
        <ListRow
          title={title}
          subtitle={sub}
          left={<Icon name={icon} />}
          onPress={onOpen}
          right={send ? <View testID={`${openTestID}-send`}><IconButton icon="send" label={`${t("mod.gutters.card.send")}: ${title}`} onPress={onSend} /></View> : undefined}
        />
      </View>
    </View>
  );
}

