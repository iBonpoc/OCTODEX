/**
 * «Просмотр замера» (founder 09.11, #698 #699 #700 #707; spec 33 П20.25): after «Готово» on the canvas — the drawing whole
 * (only to look at), what it is made of (gutters, corners, downspouts, parts), the total (sample prices carry no mark, rule 9), the
 * «примерно — промерьте» note (only here and in the PDF), the estimates of this measurement and one main action by its
 * state: link it → make the estimate → open it / move the drawing's changes into it. «Править чертёж» goes back to the
 * canvas. Reads the store only (offline: the same). A technician sees the drawing and the list, never money (the
 * total, the estimates, the estimate action — canSeeClientMoney).
 */
import { APP_NAME } from "@/config/product";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Platform, View } from "react-native";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { computeGutterParts, type PartQty } from "@octo/estimating-engine";
import { component, drawingPrint as DP, layout, nestedRadius, radius, space } from "@octo/design-tokens";
import { NEST_OUTERS } from "@/ui/nestedRadiusPairs";
import { useStore } from "@/data/store";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { useI18n, type DictKey } from "@/i18n";
import { moneyWholeText, tFor } from "@/i18n/translate";
import { canSeeClientMoney } from "@/features/clients";
import { EstimateListCard } from "@/features/listCards";
import { moduleActive, moduleHref, moduleState } from "@/modules/registry";
import { Button, IconButton, StatusChip } from "@/ui/controls";
import { Banner } from "@/ui/banner";
import { shownHints } from "../canvas/checks";
import { hintText } from "../draw/ChecksSheet";
import { Icon, T, type IconKey } from "@/ui/primitives";
import { HelpButton, Sheet, useToast } from "@/ui/overlays";
import { Card, CardList, Divider, ListRow, RowView, Screen } from "@/ui/surfaces";
import { NotFound } from "@/ui/emptyStates";
import { blueprint, sheetPage } from "./blueprint";
import { DocSheet } from "@/features/DocPagesView";
import { gutterDocLang } from "../docLang";
import { docWho } from "../docWho";
import { fmtLen } from "../canvas/format";
import { fromElements } from "../canvas/model";
import { gutterData, KEY, measurementOf, undoAll } from "../data";
import type { GuardedUndo } from "@/data/undo";
import { autoEstimate as autoEstimateNow, clientLangOf, estimateAction, estimateOfMeasurement, estimateTarget, makeEstimate, ofMeasurement, otherEstimates, pageIdOf } from "../estimateLink";
import { addToLabel, autoStepDecide, autoStepStart, joinedSaid, type AutoStepState } from "./autoStep";
import { estimateView } from "@/features/estimateStatus";
import { CardHead } from "./CardHead";
import { MeasurementObject } from "./MeasurementObject";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { ButtonPair } from "@/ui/pairs";
import { NowCard } from "@/ui/nowCard";
import { MeasurePhotos } from "../draw/Photos";
import { toMeasurement } from "../geometry";
import { measurementTotal } from "../estimate";
import { noPriceBanner } from "./noPriceBanner";
import { totalShown } from "./totalShown";
import { dsLine, PART_WORDS, partName, partQty, partView, sizeText } from "../prices";
import { readLenFormat, readRules, toRulesOverride } from "../settings";
import { LinkSheet } from "../draw/LinkSheet";
import { bottomsText, dsNumbers, dsTotals, measureSpec, partGroups } from "./spec";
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
    <Screen title={t("mod.gutters.view.title")} subtitle={lead?.name ?? addr?.address} back={back} help={t("mod.gutters.view.help")}>
      <MeasurementView key={mid} mid={mid} estimate={params.estimate === "1"} from={params.from} onGone={back} />
    </Screen>
  );
}

/**
 * The body of «Просмотр замера»: the screen above and the 1280 panel of «Замеры». `estimate` — «Смета из замера» /
 * «Обновить из замера» came with estimate=1: asked once (a press writes); `from` — "draw": «Править чертёж» goes back to that canvas.
 */
/** the sections of the measurement's own screen (spec 67 §8.9 п.3) */
export type MSection = "overview" | "photos" | "estimates" | "history";

/** a link made in the sheet, said by the card (review K1 #3186 №3) */
type LinkDone = { undo: GuardedUndo | null; who: string };

export function MeasurementView({ mid, estimate: autoEstimate, from, crew, onGone, panel, route }: { mid: string; estimate?: boolean; from?: string; /** #3247: opened from a job — «Документы бригады» at once (the drawing, the cut G-1, the shop drawings G-2) */ crew?: boolean; /** the measurement was deleted from its card */ onGone: () => void; /** in the 1280 panel beside «Замеры»: one column */ panel?: boolean; /** its own screen (#2995): the object frame — the name, the row of actions, the one step, «⋯» */ route?: { back: () => void } }) {
  const store = useStore();
  const { device } = useDevice();
  const { c } = useTheme();
  const cols = device !== "phone" && !panel;
  /** its own screen (#2995): the head, the step and the actions are the object frame's, not the body's */
  const obj = !!route;
  /** a block of this section: the panel and the old card show every block, the object screen only its section's */
  const on = (k: MSection) => !obj || section === k;
  const { t, money, day, lang } = useI18n();
  const toast = useToast();
  const g = gutterData(store.db);
  const found = mid ? measurementOf(g, mid) : null;
  const m = found?.m ?? null;
  const elements = found?.elements;
  const drawing = useMemo(() => fromElements(elements ?? []), [elements]);
  const settings = store.db.company?.modules?.gutters?.settings;
  // #1092: the company's format of lengths — the sheet, the lists, the parts and the PDFs follow it
  const fmt = readLenFormat((settings as { lenFormat?: unknown } | undefined)?.lenFormat);
  const rules = useMemo(() => ({ over: toRulesOverride(settings), corner: readRules(settings).corner }), [settings]);
  // spec 79 (#3449): the drawing's checks, as the canvas counts them
  const hints = useMemo(() => shownHints(drawing, readRules(settings).runPerDsFt), [drawing, settings]);
  const measured = useMemo(() => (drawing.runs.length ? toMeasurement(drawing, { method: rules.corner }) : undefined), [drawing, rules]);
  const parts = useMemo<PartQty[]>(() => (measured ? computeGutterParts(measured, rules.over).parts : []), [measured, rules]);
  const spec = useMemo(() => measureSpec(drawing, parts, { rules: rules.over, ...(measured ? { m: measured } : {}) }), [drawing, parts, rules, measured]);
  const preview = useMemo(() => (parts.length ? measurementTotal(parts, store.db.catalog) : null), [parts, store.db.catalog]); // #4133: the estimate's own lines, never sample rates
  const money$ = canSeeClientMoney(store.role);
  const priceBanner = noPriceBanner(store.role, preview?.noPrice ?? 0); // #3459
  const shown = preview ? totalShown(preview) : null; // #4143
  const action = m ? estimateAction(store.db, m, drawing.runs.length > 0) : ({ kind: "none" } as const);
  const estimates = m ? store.db.estimates.filter((e) => e.doc?.options?.some((o) => o.lines.some((l) => ofMeasurement(l, m.id)))) : [];
  const [linkOpen, setLinkOpen] = useState(false);
  // the paper menu of «Рабочие чертежи» (#1349): its button's place. Hooks stand above the «not found» return below —
  // a measurement that goes (deleted, a copy undone) must not change their count
  // «Подробно» (П25.3 Б7): what the drawing is made of — folded; the sheet, the action and the documents come first
  const [details, setDetails] = useState(false);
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
    if (action.kind === "open") return silent ? undefined : router.push(`/estimate/${action.estimateId}` as Href);
    busy.current = true;
    const tc = tFor(clientLangOf(store.db, m));
    const companyTz = companyForPortal(store.db, store.companyName ?? APP_NAME).timezone;
    // the drawing as on paper (#739), in the client's language: the estimate's page on /p/ and in its PDF (S6g, #705)
    const company = companyForPortal(store.db, store.companyName ?? APP_NAME);
    const page = drawing.runs.length
      ? sheetPage(
          pageIdOf(m.id),
          tc("mod.gutters.pdf.title"),
          // one sheet for the phone (/p/) and the paper: built for the narrow one (pageW), the PDF scales it up
          blueprint(drawing, tc, { company: company.name, address: placeText(tc), date: docDay(new Date().toISOString(), company.timezone), rough: m.accuracy !== "tape", fmt }, DP.pageW),
        )
      : undefined;
    // #3027 (spec 70 §4.3): the measurement's own section in the estimate, in the client's language — «Gutters · по замеру 11/26»
    const section = tc("mod.gutters.est.section", { d: docDay(new Date().toISOString(), companyTz) });
    const r = makeEstimate(store, { m, elements: elements ?? [], parts, catalog: store.db.catalog, name: (p) => partName(tc, p, fmt), fallbackTitle: tc("mod.gutters.title"), section, who: { role: store.role, me: store.db.me }, ...(page ? { page } : {}) });
    if (!r.ok) {
      busy.current = false;
      if (link) return sayLinked(link);
      if (silent) return;
      toast.show(t(r.reason === "noClient" ? "mod.gutters.est.noClient" : r.reason === "signed" ? "mod.gutters.est.signed" : r.reason === "notHere" ? "est.tech.notHere" : "mod.gutters.est.off"));
      return;
    }
    const n = store.db.estimates.find((e) => e.id === r.estimateId)?.number;
    const said = r.joined ? joinedSaid(t, n) : t(r.updated ? "mod.gutters.est.updated" : silent ? "mod.gutters.est.madeAuto" : "mod.gutters.est.made");
    // review K1 #3186 №3: right after a link — one toast, one «Вернуть»: the estimate first, then the link and the new lead
    if (link) toast.show(`${t("mod.gutters.link.done", { who: link.who })} · ${said}`, undoAll(store, [...(link.undo ? [link.undo] : []), r.undo]));
    else toast.show(said, r.undo);
    if (silent) {
      busy.current = false;
      return;
    }
    router.push(`/estimate/new?id=${encodeURIComponent(r.estimateId)}` as Href);
  };
  // «Смета из замера» (the lead) and «Обновить из замера» (the estimate's note) come here with estimate=1. Opening a link never writes:
  // an estimate to open is opened (nothing changes); one to make or update is ASKED — the person presses (the question on top)
  // #3027 (founder 26.11, #3047 А, #3048 А): the estimate comes BY ITSELF — after «Готово» on the canvas (from=draw) and when a draft gets its
  // lead or client here (a link): a new one, into the job's open one (a sent one too: «Изменена после отправки»), or its own draft
  // brought up to the drawing. Its own sent or signed one is never changed by itself (the step asks). Once per arrival / per link.
  // the link just made in the sheet (review K1 #3186 №3): said here, with the estimate if one comes by itself
  const linkDone = useRef<LinkDone | null>(null);
  const sayLinked = (l: LinkDone) => toast.show(t("mod.gutters.link.done", { who: l.who }), l.undo ?? undefined);
  const who = m ? m.leadId ?? m.propertyId ?? null : null;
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
  const [ask, setAsk] = useState(false);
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
    }, w);
  }, [drawing, t, m, store.db, store.companyName, w, fmt]);

  /** a word of the dictionary, or the value itself when the company named it its own way (a colour of its own) */
  const word = (key: string, raw: string) => {
    const v = t(key as DictKey);
    return v === key ? raw : v;
  };
  const kindWord = (k: string) => t(k === "in" ? "mod.gutters.draw.cornerIn" : k === "out" ? "mod.gutters.draw.cornerOut" : "mod.gutters.draw.cornerBay");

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
  /** «Открыть» — look first (#2157), «Отправить» — the file to send at once (a phone) */
  const pdf = (kind: "client" | "crew", how: "open" | "send" = "open") => {
    const company = companyForPortal(store.db, store.companyName ?? APP_NAME);
    // the client's drawing — the client's language; the crew's cut OPENED here — this app's language (#3524), SENT — the company's
    // document language: who reads it is not known (rule 7; review #3599)
    const docLang = gutterDocLang(store.db, m, kind, lang, how);
    const tt = tFor(docLang);
    // whose and where — or «Черновик · без адреса» (#2159), in the document's language
    const dw = docWho(store.db, m, tt("mod.gutters.pdf.draft"));
    const html = drawingPdfHtml({
      kind,
      drawing,
      spec,
      t: tt,
      opts: { lang: docLang },
      company,
      who: dw.who,
      address: dw.address,
      rough,
      date: docDay(new Date().toISOString(), company.timezone),
      fmt,
    });
    (how === "open" ? openPdfPreview : saveEstimatePdf)(html, drawingPdfName(kind, tt, dw.who)).catch(() => toast.show(t("err.pdfSave")));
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
      rules: { hangerSpacingIn: r.hangerSpacingIn, hangerExtra: r.hangerExtra, wasteFt: r.wasteFt, dsStickFt: r.dsStickFt, storyFt: r.storyFt, corner: r.corner, engine: rules.over },
      parts,
      fmt,
    });
    if (set.orderProblems.length) toast.show(t("mod.gutters.shop.problems", { n: set.orderProblems.length }));
    (how === "open" ? openShopPdf : saveShopPdf)(shopHtml(set.order, shopFileName(tt, "order", dw.who), "letter"), shopFileName(tt, "order", dw.who), shopPagePt(set.order, "letter")).catch(() => toast.show(t("err.pdfSave")));
  };

  // #4143 (variant B — design-reviewer, lead of shift 33): lines with no price — one banner at the top, right under «Сейчас» and before the
  // sections (DS Б9), not in the total's card under the drawing (unseen on the first screen). Those who change prices — warn with «Открыть
  // цены» (only while the module is on); the technician — info, «Цены ставит офис». One banner at a time: after the estimate question and
  // the drawing's checks (#3459)
  const priceTop = priceBanner && !(ask && (action.kind === "make" || action.kind === "update")) && !hints.length ? (
    priceBanner.tone === "warn" ? (
      <Banner tone="warn" testID="view-noprice" title={t("mod.gutters.view.noPriceTitle", { n: preview!.noPrice })} hint={t("mod.gutters.view.noPriceHint")} action={moduleActive(store.db.company, KEY) ? { label: t("mod.gutters.pr.open"), onPress: () => router.push("/module/gutters/prices" as Href) } : undefined} />
    ) : (
      <Banner tone="info" testID="view-noprice" title={t("mod.gutters.view.noPriceTitle", { n: preview!.noPrice })} hint={t("mod.gutters.view.noPriceTech")} />
    )
  ) : null;
  const content = (
    <>
      <View testID="view-screen" style={{ gap: space[4] }}>
        {obj ? null : <CardHead m={m} drawn={drawing.runs.length > 0} onGone={onGone} onCrewDocs={drawing.runs.length ? () => setCrewDocs(true) : undefined} />}
        {/* 820 / 1280 on its own page: two columns — the sheet and the action on the left, the documents, the photos and
            the rest on the right (П25.3 Б); a phone and the 1280 panel — one column, the same order */}
        <View style={cols ? { flexDirection: "row", alignItems: "flex-start", gap: space[4] } : { gap: space[4] }}>
        <View style={{ gap: space[4], ...(cols ? { flex: 1, minWidth: 0 } : {}) }}>
        {on("overview") ? (<>
        {/* came by a link to make / update the estimate: the question on top, above the content (DS Б9) — a press writes */}
        {ask && (action.kind === "make" || action.kind === "update") ? (
          <Banner
            tone="info"
            testID="view-estimate-ask"
            title={t(action.kind === "make" ? "mod.gutters.view.askMake" : "mod.gutters.view.askUpdate")}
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
        {/* the drawing whole — to look at only: no gestures, nothing to tap */}
        <View testID="view-drawing" pointerEvents="none" onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}>
          {sheet ? <DocSheet sheet={sheet} testID="view-svg" /> : null}
        </View>
        {!drawing.runs.length ? (
          <View testID="view-empty"><T tone="mut">{t("mod.gutters.view.empty")}</T></View>
        ) : null}

        {/* the main action by the state (#699) and «Править чертёж» — one main and one secondary in a row; where to go next — rows «›»
            (#3065, founder #3064: «никаких столбиков кнопок») */}
        <View style={{ gap: space[2] }}>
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
          ) : !obj || !money$ || !["needLead", "make", "update", "open"].includes(action.kind) ? (
            <View testID="view-edit" style={{ alignItems: "flex-start" }}><Button label={t("mod.gutters.view.edit")} icon="pencil" variant="secondary" onPress={edit} /></View>
          ) : null}
          {action.kind === "update" ? (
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
        </View>
        </>) : null}
        </View>
        <View style={{ gap: space[4], ...(cols ? { flex: 1, minWidth: 0 } : {}) }}>

        {/* «Документы» (#2989, founder 27.11: «должен быть просто чертёж и заказ материалов отдельно»; 25.11: «есть смета, к ней
            прикреплён чертёж, и к ней заказ поставщику», spec 67 §8.9 п.4): two rows — «Чертёж» (no prices, the client's language) and
            «Заказ материалов» (the supplier's, always EN; not for those who do not see the money). With an estimate they are its
            attachments: the estimate first, «Прикреплено к смете …». The crew's cut and the shop drawings — «⋯ → Документы бригады»
            until the job's card has them (#2729) */}
        {on("estimates") && drawing.runs.length ? (
          <View testID="view-docs">
          <Card style={{ gap: space[1] }}>
            <T v="heading" w="semibold">{clientEst ? t("mod.gutters.card.attached", { n: clientEst.number ?? "" }) : t("mod.gutters.card.docs")}</T>
            {clientEst ? (
              <View testID="view-doc-estimate">
                <ListRow title={t("mod.gutters.card.estRow", { n: clientEst.number ?? "" })} left={<Icon name="invoice" />} chevron onPress={() => router.push(`/estimate/${clientEst.id}` as Href)} />
              </View>
            ) : null}
            <DocRow
              id="client"
              icon="pencil"
              title={t("mod.gutters.card.docDrawing")}
              sub={clientEst ? t("mod.gutters.card.docDrawingEst", { n: clientEst.number ?? "", lang: clientLang.toUpperCase() }) : t("mod.gutters.card.docDrawingSub", { lang: clientLang.toUpperCase() })}
              openTestID="view-pdf-client"
              onOpen={() => pdf("client")}
              onSend={() => pdf("client", "send")}
            />
            {money$ ? (
              <DocRow id="shop-order" icon="box" title={t("mod.gutters.shop.docOrder")} sub={t("mod.gutters.shop.docOrderSub")} openTestID="view-pdf-shop-order" onOpen={() => order()} onSend={() => order("send")} />
            ) : null}
          </Card>
          </View>
        ) : null}

        {on("photos") ? (
        <View testID="view-photos">
          <MeasurePhotos framed measurementId={m.id} testID="view-photo-strip" readOnly={!moduleActive(store.db.company, KEY)} />
        </View>
        ) : null}
        {/* «История» (#3028): what happened to the drawing and its estimates, newest first */}
        {obj && section === "history" ? (
          <View testID="view-history">
            <ListGroup>
              {[
                ...(m.updatedAt ? [{ key: "drawn", icon: "pencil" as const, title: t("mod.gutters.hist.drawn"), at: m.updatedAt }] : []),
                ...estimates.map((e) => ({ key: e.id, icon: "invoice" as const, title: t("mod.gutters.hist.est", { n: e.number ?? "", state: t(estimateView(e).l) }), at: e.sentAt ?? "" })),
              ].sort((a, b) => b.at.localeCompare(a.at)).map((x) => (
                <GroupRow key={x.key} compact lead={{ icon: x.icon }} title={x.title} subtitle={x.at ? day(x.at) : undefined} testID={`view-hist-${x.key}`} />
              ))}
            </ListGroup>
          </View>
        ) : null}

        {on("overview") && money$ && preview ? (
          <Card style={{ gap: space[1] }}>
            <View testID="view-total" style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: space[2] }}>
              <T v="caption" tone="mut">{t("mod.gutters.draw.moneyCaption")}</T>
              {/* #4143: no price at all — the quiet word, never $0.00 («free») or «—» («fold»); else the priced lines in whole dollars (rule 31) */}
              {shown!.kind === "noPrice" ? <T v="body" tone="mut">{t("mod.gutters.view.totalNoPrice")}</T> : <T v="heading" w="bold" tabular>{moneyWholeText(shown!.cents)}</T>}
            </View>
            {/* #4133: a line with no price is not in the sum — a bare sum would look like the whole estimate */}
            {shown!.kind === "sum" && shown!.noPrice ? <View testID="view-total-noprice"><T v="caption" tone="mut">{t("mod.gutters.view.totalPart", { n: shown!.noPrice })}</T></View> : null}
            {/* #3459 (design review): «Примерно… по прайсу компании» argued with the warning — not shown while lines have no price */}
            {preview.noPrice ? null : <T v="micro" tone="mut">{t("mod.gutters.draw.totalNote")}</T>}
          </Card>
        ) : null}

        {on("overview") && spec.runs.length ? (
          <View testID="view-details">
            <Button label={t(details ? "mod.gutters.card.detailsHide" : "mod.gutters.card.details")} icon={details ? "chevronRight" : "chevronDown"} variant="ghost" onPress={() => setDetails((x) => !x)} />
          </View>
        ) : null}

        {on("overview") && details && spec.runs.length ? (
          <Card style={{ gap: space[2] }}>
            <T v="heading" w="semibold">{t("mod.gutters.view.runs")}</T>
            {spec.runs.map((r) => (
              <View key={r.id} testID={`view-run-${r.n}`} style={{ gap: space[1] }}>
                <RowView style={{ justifyContent: "space-between", gap: space[2] }}>
                  <T v="body" w="semibold">{t("mod.gutters.view.runN", { n: r.n })}</T>
                  <T v="caption" tone="mut">{[spec.manyStories ? t("mod.gutters.story", { n: r.story }) : null, `${sizeText(r.size)} ${word(`mod.gutters.pr.prof.${r.profile}`, r.profile)}`, r.color ? word(`mod.gutters.attr.c.${r.color}`, r.color) : null].filter(Boolean).join(" · ")}</T>
                </RowView>
                <T v="body">{t("mod.gutters.view.runLine", { back: fmtLen(r.backIn, fmt), front: fmtLen(r.frontIn, fmt) })}</T>
              </View>
            ))}
          </Card>
        ) : null}

        {on("overview") && details && spec.corners.length ? (
          <Card style={{ gap: space[2] }}>
            <T v="heading" w="semibold">{t("mod.gutters.view.corners")}</T>
            {spec.corners.map((c) => (
              <View key={c.id} testID={`view-corner-${c.id}`} style={{ gap: space[1] }}>
                <T v="body" w="semibold">{t("mod.gutters.view.cornerTitle", { k: kindWord(c.kind), deg: c.angleDeg })}</T>
                {c.runs.map((x) => (
                  <T key={x.n} v="caption">{t("mod.gutters.view.cornerRun", { n: x.n, back: fmtLen(x.backIn, fmt), front: fmtLen(x.frontIn, fmt) })}</T>
                ))}
              </View>
            ))}
          </Card>
        ) : null}

        {on("overview") && details && (spec.ds.length || spec.outlets.length) ? (
          <Card style={{ gap: space[2], ...(cols ? { maxWidth: layout.formMax } : {}) }}>
            <T v="heading" w="semibold">{t("mod.gutters.view.ds")}</T>
            {/* #1800 (founder 16.11: «водостоки — общее количество»): one row per kind of downspout — the supplier's name,
                the total length on the right, how many; below, the elbows by style, the offsets and what is at the feet */}
            {dsTotals(spec.ds).map((g, i) => {
              const v = partView(t, { key: "ds", kind: "material", attrs: { shape: g.shape, size: g.size, ...(g.dsStyle ? { dsStyle: g.dsStyle } : {}), ...(g.material ? { material: g.material } : {}), ...(g.color ? { color: g.color } : {}) } }, fmt);
              const how = [
                dsLine(t, { shape: g.shape, ...(g.bent ? { bent: true } : {}), elbows: g.elbows, offsets: g.offsets }),
                ...bottomsText((kind) => (PART_WORDS.has(kind) ? t(`mod.gutters.pr.p.${kind}` as DictKey) : word(`mod.gutters.attr.b.${kind}`, kind)), g.bottoms, fmt),
              ].filter(Boolean).join(" · ");
              const n0 = g.ns[0]!;
              return (
                <View key={g.key} testID={`view-ds-${n0}`} style={{ gap: space[2] }}>
                  {i ? <Divider /> : null}
                  <PartLine
                    title={v.title}
                    props={[...v.props, `${dsNumbers(t, g.ns)} · ${partQty(t, { qty: String(g.ns.length), unit: "ea" }, fmt)}`]}
                    more={how ? <View testID={`view-ds-line-${n0}`}><T v="caption" tone="mut" numberOfLines={2}>{how}</T></View> : null}
                    qty={fmtLen(g.lengthIn, fmt)}
                    testID={`view-ds-${n0}`}
                  />
                </View>
              );
            })}
            {/* #4160: an outlet only — a row of its own: «O1 · Outlet 2×3 · Gutter № 1», and that there is no pipe (the crew's words) */}
            {spec.outlets.map((o, i) => (
              <View key={o.id} testID={`view-outlet-${o.n}`} style={{ gap: space[2] }}>
                {i || spec.ds.length ? <Divider /> : null}
                <PartLine
                  title={`${t("mod.gutters.outlet.no", { n: o.n })} · ${t("mod.gutters.outlet.what", { size: sizeText(o.size), run: o.run })}`}
                  props={[...(o.screen ? [t("mod.gutters.attr.outletScreen")] : []), ...(o.splashOn ? [t("mod.gutters.outlet.splashCrew", { n: o.splashOn })] : [])] /* #4228: the crew sees the splash guard under the outlet */}
                  more={<T v="caption" tone="mut" numberOfLines={2}>{t("mod.gutters.outlet.crew")}</T>}
                  qty=""
                />
              </View>
            ))}
          </Card>
        ) : null}

        {on("overview") && details && spec.parts.length ? (
          <Card style={{ gap: space[5], ...(cols ? { maxWidth: layout.formMax } : {}) }}>
            <View testID="view-parts"><RowView style={{ alignItems: "center", gap: space[2] }}>
              <T v="heading" w="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{t("mod.gutters.view.parts")}</T>
              {/* the list's «?», right after its title (DS Б7, #1843): what the list is, and what «для заказа» means (#1800) */}
              <HelpButton title={t("mod.gutters.view.parts")} text={t("mod.gutters.view.partsHelp")} to={{ href: "/module/gutters/prices" }} testID="view-parts-help" />
            </RowView></View>
            {/* DS §8.14 (#1766): three groups, a name in one line, the properties below, the quantity on its own column */}
            {partGroups(t, spec.parts, fmt).map((g) => (
              <View key={g.key} testID={`view-parts-${g.key}`} style={{ gap: space[2] }}>
                {/* a subgroup stands out (founder 16.11): its own band, the title as a section's, not a grey caption; its corner — by the card (DS §6.1а, #4045 п.52: 22 − 16 = 6) */}
                <RowView style={{ alignItems: "center", gap: space[2], backgroundColor: c.surf2, borderRadius: nestedRadius(NEST_OUTERS.card.r, NEST_OUTERS.card.pad), paddingHorizontal: space[2], paddingVertical: space[1] }}>
                  <T v="body" w="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{g.title}</T>
                  <HelpButton title={g.title} text={g.help} to={{ href: "/module/gutters/settings" }} testID={`view-parts-${g.key}-help`} />
                </RowView>
                {g.rows.map((r, i) => (
                  <View key={r.key} testID={`view-part-${r.key}`} style={{ gap: space[2] }}>
                    {i ? <Divider /> : null}
                    <PartLine title={r.title} props={r.props} qty={r.qty} testID={`view-part-${r.key}`} />
                  </View>
                ))}
              </View>
            ))}
          </Card>
        ) : null}

        {/* the estimates of this measurement (#707): compact cards */}
        {on("estimates") && money$ && estimates.length ? (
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
      <LinkSheet visible={linkOpen} onClose={() => setLinkOpen(false)} measurementId={m.id} onLinked={(undo, w) => { linkDone.current = { undo, who: w }; }} />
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
    action.kind === "needLead" ? t("mod.gutters.now.needLead")
    : action.kind === "make" ? (other ? t("mod.gutters.card.otherEst", { n: other.number ?? "", state: t(estimateView(other).l) }) : t("mod.gutters.now.make"))
    : action.kind === "update" ? t("mod.gutters.now.update")
    : action.kind === "open" ? t(action.signed ? "mod.gutters.now.signed" : "mod.gutters.now.open")
    : t("mod.gutters.view.empty");
  const nowCard = <NowCard testID="view-now" kicker={t("proto.client.now")} title={reason} main={main} icon={pencil} />;
  const now = priceTop ? <>{nowCard}{priceTop}</> : nowCard;
  const sections = [
    { key: "overview" as const, label: t("mod.gutters.sec.overview") },
    { key: "photos" as const, label: t("mod.gutters.sec.photos") },
    { key: "estimates" as const, label: t("mod.gutters.sec.estimates"), ...(estimates.length ? { count: estimates.length } : {}) },
    { key: "history" as const, label: t("mod.gutters.sec.history") },
  ];
  return (
    <MeasurementObject m={m} drawn={drawing.runs.length > 0} back={route.back} onGone={onGone} onEdit={edit} onCrewDocs={drawing.runs.length ? () => setCrewDocs(true) : undefined} now={now} extra={extra} sections={sections} section={section} onSection={setSection}>
      {content}
    </MeasurementObject>
  );
}

/** a row of «Документы»: who reads it, what it is, «Открыть» (rule 12: rows of one object inside its card) */
/** `onSend` — «Отправить» beside it, on a phone only (#2157:
 *  «Открыть» shows the document; on the web the print preview already saves it) */
function DocRow({ id, title, sub, openTestID, onOpen, onSend, icon = "invoice" }: { id: string; title: string; sub: string; openTestID: string; onOpen: () => void; onSend?: () => void; /** what the document is (#2989, Н6: not «$» on every row) */ icon?: IconKey }) {
  const { t } = useI18n();
  const send = onSend && Platform.OS !== "web";
  return (
    <View testID={`view-doc-${id}`}>
      <ListRow
        title={title}
        subtitle={sub}
        left={<Icon name={icon} />}
        right={
          <RowView style={{ gap: space[1] }}>
            {send ? <View testID={`${openTestID}-send`}><IconButton icon="send" label={`${t("mod.gutters.card.send")}: ${title}`} onPress={onSend} /></View> : null}
            <View testID={openTestID}><Button label={t("mod.gutters.card.open")} variant="secondary" size="sm" onPress={onOpen} /></View>
          </RowView>
        }
      />
    </View>
  );
}

/**
 * A row of «Состав замера» / «Водостоки» (DS §8.14, #1766): the name in one line, the properties grey below (up to two
 * lines), the quantity in its own column — never wrapped, the number and its unit held together.
 */
function PartLine({ title, props, qty, more, testID }: { title: string; props: string[]; qty: string; more?: ReactNode; testID?: string }) {
  return (
    <RowView style={{ alignItems: "flex-start", gap: space[3] }}>
      <View style={{ flex: 1, minWidth: 0, gap: space[1] }}>
        <View testID={testID ? `${testID}-title` : undefined}><T v="body" w="semibold" numberOfLines={1}>{title}</T></View>
        {props.length ? <T v="caption" tone="mut" numberOfLines={2}>{props.join(" · ")}</T> : null}
        {more}
      </View>
      <View testID={testID ? `${testID}-qty` : undefined} style={{ minWidth: component.estRow.qty, flexShrink: 0 }}>
        <T v="body" w="semibold" tabular numberOfLines={1} style={{ textAlign: "right" }}>{qty.replace(/ /g, "\u00a0")}</T>
      </View>
    </RowView>
  );
}
