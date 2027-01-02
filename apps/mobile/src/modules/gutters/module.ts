/**
 * The Gutters module as the core sees it (docs/specs/33-gutters-module.md П15): found by src/modules/registry.ts.
 * Add-on $30 a month a company, 7-day trial (founder О1, О2, 07.11.2026). Places (spec 33 П21 M5b, П24): «Замер желобов» on a lead, an address, a client, a visit and in the home «＋».
 * Screens (spec 33-gutters-canvas П20.3–П20.4): /module/gutters/draw — the measuring canvas (M4b: one draft on the phone;
 * the entry from a lead and a property is M5), /module/gutters/bench — the canvas speed check, /module/gutters/settings —
 * the company's settings (M7b, spec 33 П22), /module/gutters/prices — labor prices and the price list's items (M7d, П22.10).
 */
import { moduleHref, type ModuleDef, type ModuleNote, type PlaceAddress, type PlaceCtx } from "../registry";
import { autoApart, autoItemName, autoItemNames } from "./autoNames";
import { openNote, openOfEstimate, openOfJob } from "./openChoices";
import { estimatePages, pageChoice, pageCopies, pageCut, pageNotes, pagePhotoFits } from "./view/clientPage";
import { addPageCopy, behindEstimate, asGutterData, clientStartFor, type GutterData, guttersOps, latestFor, linkLead, loadGutters, type MeasureOf, measurementsFor, newMeasureHref, rebuildOp, replayGutters, viewHref } from "./data";
import type { Estimate } from "@/data/types";
import type { MeasurementRow } from "./canvas/model";
import { drawingPick } from "./measurements";
import { atListCost } from "./founderPrices";
import { catalogLine, engineStaleMeasurements, estimateOfMeasurement, gutterLeadStep, measurementIdsOf, measurementsOfEstimate, measurementsOfJob, repriceRun, stalePriceCount, staleMeasurements } from "./estimateLink";
import { sampleCostInLine, starterWant } from "./prices";
import { benchOfferedHere } from "./bench/visible";
import { demoExample } from "./demo";
import { demoCatalog } from "./demoCatalog";
import { drawingOf, rowsIn } from "./canvas/readDrawing";
import { downspoutLinked } from "./downspoutCount";
import { chosenEstimate, gutterPurchaseLines } from "./purchase";
import { appendixDropped, gutterDocPages } from "./docAppendix";

const draw = moduleHref("gutters", "draw");
/** «Просмотр замера» (#698): the drawing whole, its list, the estimate by the state; estimate=1 asks to make / update it (a press writes) */
const view = moduleHref("gutters", "view");
const DOORS = { draw, view };
/** «Новый замер» that asks which address first (#5511): `?customer=` / `?lead=` */
const ask = moduleHref("gutters", "new");
/**
 * «Замер желобов» on a lead, an address or a visit: its measurement's card opens, else a new one linked to it on the canvas (S4g, П24, П25.3 В).
 * #5509: every measurement of the house is there (`measurementsFor`) — several: a choice, the newest first
 */
function measure(data: unknown, by: Omit<MeasureOf, "places"> & { places?: PlaceAddress[]; estimates?: PlaceCtx["estimates"] }, next?: string) {
  const g = asGutterData(data);
  // a lead of a client with several houses: his own first, each row says its address; the only one of another house is not opened unseen
  const at = (m: MeasurementRow) => by.places?.find((p) => p.id === m.propertyId) ?? by.places?.find((p) => !!m.leadId && p.leadIds.includes(m.leadId));
  const here = (m: MeasurementRow) => !by.places || !by.leadId || m.leadId === by.leadId || (!!by.propertyId && at(m)?.id === by.propertyId);
  const all = measurementsFor(g, by);
  const ms = [...all.filter(here), ...all.filter((m) => !here(m))];
  // a new one — «Замер gutter» (founder 09.11, #697) with the mark of «Новый замер» (`measure`); `pencil` is «Изменить» alone (#4443)
  const fresh = { id: "measure", labelKey: "mod.gutters.measure" as const, icon: "measure" as const, href: newMeasureHref(DOORS, by) };
  if (!ms.length) return [fresh];
  // #4443 (DS §12.2а п.6): opening what is there — «Чертёж» `ruler`, the one word and icon of the estimate's row (#4435)
  // #4472 (#4461, DS §12.2а п.6–7): no «＋ Смета из замера» here any more — leaving the canvas makes the estimate, and the lead's step
  // («Сделать смету» / «Обновить смету») is given in «Сейчас» through `leadStep` below
  const open = openOf(g, ms, { ...(by.places ? { address: (m) => at(m)?.address } : {}), estimates: by.estimates, choose: !here(ms[0]!) });
  // #5509: a second measurement of the house is started from where the person stands («Новый замер» beside «Чертёж», each its own estimate)
  // `next` — where it goes: a lead is asked which address (#5511), an address's card and a visit know theirs — straight to the canvas
  return next || (by.leadId && !ms.some((m) => m.leadId === by.leadId)) ? [open, { ...fresh, id: "measure-new", labelKey: "mod.gutters.list.new" as const, href: next ?? fresh.href }] : [open];
}

/** «Чертёж»: the one there is, at once; several — a choice, each with its estimate's number. `suffix` — how the card opens (the crew's sheet) */
function openOf(g: GutterData, ms: readonly MeasurementRow[], o: { address?: (m: MeasurementRow) => string | undefined; estimates?: PlaceCtx["estimates"]; choose?: boolean; suffix?: string } = {}) {
  const href = (id: string) => `${viewHref(DOORS, id)}${o.suffix ?? ""}`;
  const ref = (m: MeasurementRow) => (o.estimates ? estimateOfMeasurement({ estimates: o.estimates as Estimate[] }, m.id)?.number : undefined);
  return { id: "measure", labelKey: "mod.gutters.drawing" as const, icon: "ruler" as const, href: href(ms[0]!.id), opens: true as const, ...(ms.length > 1 || o.choose ? { pick: drawingPick(g, ms, href, o.address, ref) } : {}) };
}

const gutters: ModuleDef = {
  key: "gutters",
  titleKey: "mod.gutters.title",
  // #3247 (spec 71 §4.4): the module's short name and its own mark on «Компания → Модули» and its page
  nameKey: "mod.gutters.list.tab",
  // #3065: the module's mark — the measure (as a draft measurement's row), not the gear of its «Настройки»
  icon: "measure",
  hintKey: "mod.gutters.hint",
  trialDays: 7,
  priceCentsMonthly: 3000,
  // #3405: «Замер желобов» on a lead and a visit of the gutters direction (or of an unknown one), not on a roofing lead
  trades: ["gutters"],
  // #4472 (#4471): the lead's step from its drawing — «Сделать смету» / «Обновить смету»; «Отправить смету» after it is the core's
  estimateThings: (e) => measurementIdsOf(e),
  measured: (of, data) => asGutterData(data).measurements.some((m) => (!!of.leadId && m.leadId === of.leadId) || (!!m.propertyId && !!of.propertyIds?.includes(m.propertyId))),
  leadStep: (lead, db, data) => gutterLeadStep(view, lead, db, data),
  places: {
    // everyone who measures (П11): owner, admin, office, sales, tech; a subcontractor has no measuring role here
    lead: (ctx, data) => (ctx.leadId ? measure(data, { leadId: ctx.leadId, propertyId: ctx.propertyId, leadIds: ctx.leadIds, places: ctx.places, estimates: ctx.estimates }, `${ask}?lead=${encodeURIComponent(ctx.leadId)}`) : []),
    property: (ctx, data) => (ctx.propertyId ? measure(data, { propertyId: ctx.propertyId, leadIds: ctx.leadIds, estimates: ctx.estimates }, newMeasureHref(DOORS, { propertyId: ctx.propertyId })) : []),
    // П24 А3 (#697), #2271: the client's card — one button whose target is known at the press: the address's measurement
    // (one), the question which address (several, #5511), a line «add an address» (none). An older core without `places` — the start screen
    client: (ctx, data) => {
      if (!ctx.customerId) return [];
      const base = { id: "measure", labelKey: "mod.gutters.measure" as const, icon: "measure" as const };
      const start = `${moduleHref("gutters", "start")}?customer=${encodeURIComponent(ctx.customerId)}`;
      if (!ctx.places) return [{ ...base, href: start }];
      const g = asGutterData(data);
      // #5509: measured already — «Чертёж» opens what is there (several — a choice), «Новый замер» beside it makes one and asks which address (#5511)
      const measured = measurementsFor(g, { places: ctx.places });
      const at = (m: MeasurementRow) => ctx.places!.find((p) => p.id === m.propertyId) ?? ctx.places!.find((p) => !!m.leadId && p.leadIds.includes(m.leadId));
      if (measured.length)
        return [
          openOf(g, measured, { ...(ctx.places.length > 1 ? { address: (m) => at(m)?.address } : {}), estimates: ctx.estimates }),
          { ...base, id: "measure-new", labelKey: "mod.gutters.list.new" as const, href: `${ask}?customer=${encodeURIComponent(ctx.customerId)}` },
        ];
      const to = clientStartFor(DOORS, g, ctx.places);
      if (to.kind === "go") return [{ ...base, href: to.href }];
      if (to.kind === "none") return [{ ...base, href: start, noteKey: "mod.gutters.start.noPlace" as const }];
      // several addresses, nothing measured: the one question about the address, with «Новый адрес» (#5511) — no second list of them on the card
      return [{ ...base, href: `${ask}?customer=${encodeURIComponent(ctx.customerId)}` }];
    },
    // П24 А7: a visit — the measurement of its lead, else of its address
    // #5509: a visit of a job — the measurements of the job's estimate (what is installed is what was signed), not all of the house
    visit: (ctx, data) => {
      const of = ctx.jobId ? measurementsOfJob(data, ctx.estimate) : null;
      if (of) return of.length ? [openOf(asGutterData(data), of)] : [];
      return ctx.leadId || ctx.propertyId ? measure(data, { leadId: ctx.leadId, propertyId: ctx.propertyId, leadIds: ctx.leadIds }) : [];
    },
    // #3247 (founder 01.12, spec 71 §4.2): «＋» only creates — «Новый замер» asks «Для кого замер?» (the one client picker: clients,
    // leads, «Без клиента — черновик», «Новый лид»); the list of measurements is no longer here
    home: () => [{ id: "here", labelKey: "mod.gutters.list.new", icon: "measure", href: moduleHref("gutters", "new") }],
    // #3247: a job's card — the job's measurement for the crew (the drawing, the cut G-1, the shop drawings G-2 at once); a job with
    // neither an estimate nor a measurement — a new one at the job's address
    job: (ctx, data) => {
      // #5509: the drawings of the job's OWN estimate — the crew cuts by them; two — a choice, never the newest of the address
      const g = asGutterData(data);
      const of = measurementsOfJob(data, ctx.estimate);
      if (of) return of.length ? [openOf(g, of, { suffix: "&crew=1" })] : [];
      if (!ctx.propertyId) return [];
      // the estimate says nothing of a measurement — the newest of the address; one that is not on this phone — several are a choice, not a guess
      const ms = ctx.estimateId && !ctx.estimate ? measurementsFor(g, { propertyId: ctx.propertyId }) : [];
      const m = latestFor(g, { propertyId: ctx.propertyId });
      if (m) return [openOf(g, ms.length > 1 ? ms : [m], { suffix: "&crew=1" })];
      if (ctx.estimateId) return [];
      return [{ id: "measure", labelKey: "mod.gutters.job.measure", icon: "measure", href: `${draw}?property=${encodeURIComponent(ctx.propertyId)}` }];
    },
    // #4435 (DS §12.2а, crm-review): an estimate made of a drawing — «Чертёж» in its row of actions, always in one place; it opens
    // the measurement's card (not the canvas: one touch there makes it a draft again); two drawings — a choice, the newest first,
    // each with the day it was changed under the name (#4451: the core writes «Изменён пн, 14 дек.», DS §4.5)
    estimate: (ctx, data) => {
      if (!ctx.estimate) return [];
      const ms = measurementsOfEstimate(data, ctx.estimate);
      const href = (id: string) => viewHref(DOORS, id);
      const base = { id: "drawing", labelKey: "mod.gutters.drawing" as const, icon: "ruler" as const, opens: true as const };
      if (ms.length === 0) return [];
      if (ms.length === 1) return [{ ...base, href: href(ms[0]!.id) }];
      return [{ ...base, href: href(ms[0]!.id), pick: drawingPick(asGutterData(data), ms, href) }];
    },
    // #3247: «Ещё → Замеры» (group «Работа»): every measurement, the drafts too
    more: () => [{ id: "list", labelKey: "mod.gutters.list.action", icon: "note", href: moduleHref("gutters", "list") }],
    // #3247 (spec 71 §4.4): the module's page «Компания → Модули → Gutters» — «Работа» and «Настройки» as rows «›»; the roles as before
    page: (ctx) => [
      { id: "list", labelKey: "mod.gutters.list.action", icon: "note", href: moduleHref("gutters", "list"), groupKey: "mod.page.groupWork" },
      { id: "draw", labelKey: "mod.gutters.draw.action", icon: "pencil", href: draw, groupKey: "mod.page.groupWork" },
      ...(benchOfferedHere() ? [{ id: "bench", labelKey: "mod.gutters.bench.action" as const, icon: "clock" as const, href: moduleHref("gutters", "bench"), groupKey: "mod.page.groupWork" as const }] : []),
      ...(ctx.role === "director" || ctx.role === "dispatcher" ? [{ id: "settings", labelKey: "mod.gutters.set.action" as const, icon: "settings" as const, href: moduleHref("gutters", "settings"), groupKey: "mod.page.groupSettings" as const }] : []),
      ...(ctx.role !== "tech" ? [{ id: "prices", labelKey: "mod.gutters.pr.action" as const, icon: "box" as const, href: moduleHref("gutters", "prices"), groupKey: "mod.page.groupSettings" as const }] : []),
    ],
    // «Замеры» in the bottom tabs and the side menu (founder 09.11: «делай»): every measurement, the drafts too
    tab: () => [{ id: "list", labelKey: "mod.gutters.list.tab", icon: "note", href: moduleHref("gutters", "list") }],
    // the module's own card in «Компания → Модули»: the speed check saves nothing, so it is there even when off (in Expo Go / dev only)
    // the canvas draws even when off: it says at once that nothing will be saved (§6, founder О2)
    // «Настройки» (M7b, spec 33 П22): the director changes them, the office reads them; a tech or a seller never needs the page
    settings: (ctx) => [
      ...(ctx.role === "director" || ctx.role === "dispatcher" ? [{ id: "settings", labelKey: "mod.gutters.set.action" as const, icon: "sliders" as const, href: moduleHref("gutters", "settings") }] : []),
      // «Цены и прайс» (M7d, spec 33 П22.10): who writes the price list (all but a tech — app.is_staff, the core's /catalog)
      ...(ctx.role !== "tech" ? [{ id: "prices", labelKey: "mod.gutters.pr.action" as const, icon: "box" as const, href: moduleHref("gutters", "prices") }] : []),
      // #3065 (crm-reviewer): no «Замеры» here — it is the module's own tab; «Холст замера» stays: before the module is on it is the one
      // way to try the canvas (it says nothing will be saved)
      { id: "draw", labelKey: "mod.gutters.draw.action", icon: "pencil", href: draw },
      // the speed check is a developer's screen (DS §12.8, #1426): offered in Expo Go and a dev build only, never to an owner of the store app or the web
      ...(benchOfferedHere() ? [{ id: "bench", labelKey: "mod.gutters.bench.action" as const, icon: "clock" as const, href: moduleHref("gutters", "bench") }] : []),
    ],
  },
  // the measurement's tables (spec 33 П19) and its changes (П21): DB.moduleData.gutters
  load: loadGutters,
  ops: guttersOps,
  // #812: my changes still in the queue over a read from the server (a stuck edit does not vanish)
  replay: replayGutters,
  // starter checklist templates (docs/specs/08 §2, §11.11; CH3b): the office adds them on «Компания → Чек-листы»; once added, «Перед монтажом» and «Сдача
  // работы» come into every «работа» visit by themselves (#607); «Чистка» not (a cleaning is not part of every job: it would
  // bring its required items into every installation) — the office ties it to a service of its catalog; the office may change any
  checklistTemplates: [
    {
      key: "pre",
      visitKinds: ["work"],
      nameKey: "mod.gutters.chk.pre",
      items: [
      { id: "69385b0b-9477-4163-a2ae-2f60f172261c", labelKey: "mod.gutters.chk.pre1", kind: "check", required: true },
      { id: "044f6e47-893c-4da4-ab3f-24df06b66640", labelKey: "mod.gutters.chk.pre2", kind: "check", required: true },
      { id: "9c36ce75-22e7-4261-a1e7-2bd1ad2bf0da", labelKey: "mod.gutters.chk.pre3", kind: "photo", required: true },
      { id: "0e0ddee8-7de7-44b1-b80e-6bc207adf996", labelKey: "mod.gutters.chk.pre4", kind: "check", required: false },
      ],
    },
    {
      key: "handover",
      visitKinds: ["work"],
      nameKey: "mod.gutters.chk.handover",
      items: [
      { id: "4c70b085-e445-47ac-80e9-949a63c7b31e", labelKey: "mod.gutters.chk.handover1", kind: "check", required: true },
      { id: "5226a5d5-3184-4342-a28f-9fff88794b9f", labelKey: "mod.gutters.chk.handover2", kind: "check", required: true },
      { id: "8254c7e9-ed22-41ca-bdbc-76fc1358e88c", labelKey: "mod.gutters.chk.handover3", kind: "photo", required: true },
      { id: "7f180cd2-4f3f-461c-b74d-0626aac14226", labelKey: "mod.gutters.chk.handover4", kind: "check", required: true },
      ],
    },
    {
      key: "clean",
      nameKey: "mod.gutters.chk.clean",
      items: [
      { id: "e2f4a9da-2e73-4b6a-b347-bb618ee52a96", labelKey: "mod.gutters.chk.clean1", kind: "photo", required: true },
      { id: "2ddca2c3-981f-4c9e-ba28-3b7bd9c37c0a", labelKey: "mod.gutters.chk.clean2", kind: "check", required: true },
      { id: "0d51f8ee-5dc9-4240-84ea-fb1129f12c7b", labelKey: "mod.gutters.chk.clean3", kind: "photo", required: true },
      ],
    },
  ],
  // starter ESTIMATE templates (docs/specs/07 §12, #1323): «загрузил и меняю количество» — the office adds them on «Сметы → Шаблоны»; every line names
  // the company's price-list item by its properties and unit (the same as a drawing's estimate line), the price is the item's today
  // (a sample one carries no mark, rule 9); a line without an item is $0 with «проверьте цену». The quantities
  // are only a start. They never touch a measurement's lines — the main way is «Смета из замера»
  starterWant,
  // #2227 (spec 33-price-key §11.3.3): the core names an item's variant property by the module's word — the supplier order says
  // «Color code not set» in the order's language; the core itself never knows the word «color»
  variantWord: (attr, t) => (attr === "color" ? t("mod.gutters.attr.color") : undefined),
  madeUpCost: sampleCostInLine,
  // #5457: an item still named as the module named it before the renaming is shown with the new name
  itemName: autoItemName,
  formerNames: autoItemNames,
  apart: autoApart,
  estimateTemplates: [
    {
      key: "clean",
      nameKey: "mod.gutters.est.tpl.clean",
      options: [{ key: "main", nameKey: "mod.gutters.est.tpl.clean.opt", recommended: true, lines: [
        { key: "clean", nameKey: "mod.gutters.est.tpl.clean.l1", group: "labor", quantity: "100", unit: "ft", match: { work: "cleaning" } },
        { key: "flush", nameKey: "mod.gutters.est.tpl.clean.l2", group: "labor", quantity: "4", unit: "ea", match: { work: "flush" } },
      ] }],
    },
    {
      key: "guards",
      nameKey: "mod.gutters.est.tpl.guards",
      options: [{ key: "main", nameKey: "mod.gutters.est.tpl.guards.opt", recommended: true, lines: [
        { key: "guard", nameKey: "mod.gutters.est.tpl.guards.l1", group: "material", quantity: "100", unit: "ft", match: { part: "guard_run" } },
        { key: "install", nameKey: "mod.gutters.est.tpl.guards.l2", group: "labor", quantity: "100", unit: "ft", match: { work: "guard_install" } },
      ] }],
    },
    {
      key: "replace",
      nameKey: "mod.gutters.est.tpl.replace",
      options: [{ key: "main", nameKey: "mod.gutters.est.tpl.replace.opt", recommended: true, lines: [
        { key: "tearoff", nameKey: "mod.gutters.est.tpl.replace.l1", group: "labor", quantity: "1", unit: "ea", match: { work: "system_removal" } },
        { key: "gutter", nameKey: "mod.gutters.est.tpl.replace.l2", group: "material", quantity: "100", unit: "ft", match: { part: "gutter" } },
        { key: "caps", nameKey: "mod.gutters.est.tpl.replace.l3", group: "material", quantity: "4", unit: "ea", match: { part: "end_cap" } },
        { key: "ds", nameKey: "mod.gutters.est.tpl.replace.l4", group: "material", quantity: "20", unit: "ft", match: { part: "downspout" } },
        { key: "install", nameKey: "mod.gutters.est.tpl.replace.l5", group: "labor", quantity: "100", unit: "ft", match: { work: "install", story: "1" } },
        { key: "dsinstall", nameKey: "mod.gutters.est.tpl.replace.l6", group: "labor", quantity: "2", unit: "ea", match: { work: "downspout", story: "1" } },
      ] }],
    },
  ],
  // #4301 (founder 13.12: «я покупаю катушку — мне нужна общая длина»): the supplier order's coil / sections in feet, the downspout
  // sticks, the parts bought only — the engine's purchase parts (purchase.ts); they replace the estimate's gutter and downspout lines
  purchaseLines: (job, db, data) => gutterPurchaseLines(job, db, data),
  // #5314: what waits for a choice is not ordered — what is missing and the way to choose; the chosen parts are
  purchaseEstimate: (job, db, e) => chosenEstimate(job, db, e),
  purchaseHold: (job, db) => openOfJob(db, job),
  // #4338: the «Materials» appendix at the end of the client's invoice (the estimate's own page is written when it is made)
  docPages: (x, db, data) => gutterDocPages(x, db, data),
  rejectedKey: "mod.gutters.rejected",
  // C5b (spec 33 П23.11): the drawing changed after the estimate → «Обновить из замера» (the review's «Перенести изменения в смету»)
  estimateNotes: (e, db) => {
    const m = staleMeasurements(db, e)[0];
    // the drawing's change says it first: not two buttons that do the same
    const eng = engineStaleMeasurements(db, e).find((x) => x.id !== m?.id);
    const notes: ModuleNote[] = [];
    // #5314: what the client has not chosen — the price waits for it (the estimate is held), or only the supplier's order does (a colour)
    const op = openOfEstimate(db, e);
    const on = op ? openNote(op, e) : null;
    if (on) notes.push(on);
    if (m) notes.push({ id: "stale", labelKey: "mod.gutters.est.stale" as const, hintKey: "mod.gutters.est.staleHint" as const, action: { id: "stale-update", labelKey: "mod.gutters.est.staleUpdate" as const, icon: "pencil" as const, href: `${view}?m=${encodeURIComponent(m.id)}&estimate=1` } });
    // #1165: the engine's rule changed since the estimate was computed → «Обновить» (a signed estimate is not offered notes at all)
    if (eng) notes.push({ id: "engine", labelKey: "mod.gutters.est.engine" as const, hintKey: "mod.gutters.est.engineHint" as const, action: { id: "engine-update", labelKey: "mod.gutters.est.staleUpdate" as const, icon: "pencil" as const, href: `${view}?m=${encodeURIComponent(eng.id)}&estimate=1` } });
    // #537 (founder 18.12, answer А: «Обновить цены. Да, надо делать»): a draft whose drawing is as estimated, priced by an older price
    // list — one press puts the prices of now on the module's lines nobody priced by hand, «Вернуть» 5 s. A changed drawing says
    // «Замер изменился» instead (its «Обновить смету» takes the new prices too — one action, one place)
    if (!m && !eng && stalePriceCount(db, e) > 0) notes.push({ id: "prices", labelKey: "mod.gutters.est.prices" as const, hintKey: "mod.gutters.est.pricesHint" as const, run: { id: "prices-update", labelKey: "mod.gutters.est.pricesUpdate" as const, icon: "refresh" as const, run: repriceRun(e.id) } });
    // #4338 (rule 33): an estimate holds 4 pages — a measurement's «Materials» list that did not fit is said, never dropped in silence
    const dropped = appendixDropped(e, db);
    if (dropped) notes.push({ id: "appendix-full", labelKey: "mod.gutters.docAppx.full" as const, hintKey: "mod.gutters.docAppx.fullHint" as const, action: { id: "appendix-open", labelKey: "mod.gutters.drawing" as const, icon: "ruler" as const, href: `${view}?m=${encodeURIComponent(dropped)}` } });
    // #3557: the lengths go to the client «≈» — said at the send, with the way to check them; what is sent already stays as it went
    const about = e.status === "draft" ? measurementsOfEstimate(db.moduleData?.gutters, e).find((x) => drawingOf(rowsIn(db.moduleData?.gutters), x.id).runs.some((r) => r.byPhoto)) : undefined;
    if (about) notes.push({ id: "by-photo", soft: true as const, labelKey: "mod.gutters.plan.ruler.about" as const, hintKey: "mod.gutters.pdf.byPhoto" as const, action: { id: "by-photo-check", labelKey: "mod.gutters.plan.check" as const, icon: "ruler" as const, href: `${draw}?m=${encodeURIComponent(about.id)}` } });
    // #5555: what the client's page with the drawing will not say, by the line — while the drawing and the rules are as estimated (else the words above come first)
    // …and whatever they are: a drawing of another house than the estimate's
    notes.push(...pageNotes(db, e, !m && !eng));
    return notes;
  },
  estimatePages: (db, e, on) => estimatePages(db, e, on),
  pagePhotoFits: (db, e, f) => pagePhotoFits(db, e, f),
  drawingPage: (db, e) => { const c = pageChoice(db, e); return c && { ...c, cut: pageCut(db, e) }; },
  pageCopies: (db, e) => pageCopies(db, e),
  keepPageCopy: (store, c, uri) => { addPageCopy(store, { id: c.file, measurementId: c.owner, uri, at: new Date().toISOString() }); },
  // #5461: a draft an older parts rule (or other settings) counted is counted again by itself
  recountDraft: (store, skip, known) => (require("./recount") as typeof import("./recount")).recountDraft(store as never, skip, known),
  // #5517: the number of downspouts changed in the estimate — the elbows, outlets and fasteners that go with it
  linkedQty: downspoutLinked,
  // #5569: an item of the price list changed while the estimate is open
  catalogLine: catalogLine,
  costIsNet: atListCost,
  recountAsks: (db) => (require("./recount") as typeof import("./recount")).recountAsks(db),
  leadCreated: ({ ref, leadId }, store) => linkLead(store, ref, leadId),
  rebuild: rebuildOp,
  behind: behindEstimate,
  // the canvas and its speed check take the whole screen: no bottom tabs, no side menu (#1426, DS Б11); the list, the review,
  // the settings and the prices keep them
  fullScreen: ["draw", ...(benchOfferedHere() ? ["bench"] : [])],
  // #3615: the demo opens with Gutters on and one example measurement (the first demo client's house); #4533: and its price list
  // (the founder's starting costs) — a draft from a measurement in the demo has a sum
  demo: { example: (db) => demoExample(db), catalog: (db) => demoCatalog(db) },
  screens: {
    draw: () => require("./draw/DrawScreen").default,
    view: () => require("./view/ViewScreen").default,
    list: () => require("./list/MeasurementsScreen").default,
    start: () => require("./list/StartScreen").default,
    // #3247: «＋ → Новый замер» — «Для кого замер?» first
    new: () => require("./list/NewScreen").default,
    // the speed check is a developer's screen: registered only where it is offered (Expo Go, a development build) — the store build
    // and the web have no such route at all, a link to it is «not found»
    ...(benchOfferedHere() ? { bench: () => require("./bench/BenchScreen").default } : {}),
    settings: () => require("./settings/SettingsScreen").default,
    // #4463: the root's six rows open these pages (DS §12.3: a section of the settings is a form)
    "settings-gutter": () => require("./settings/GutterPage").default,
    "settings-downspout": () => require("./settings/DownspoutPage").default,
    "settings-hangers": () => require("./settings/HangersPage").default,
    "settings-measure": () => require("./settings/MeasurePage").default,
    "settings-estimate": () => require("./settings/EstimatePage").default,
    "settings-more": () => require("./settings/MorePage").default,
    prices: () => require("./prices/PricesScreen").default,
  },
};
export default gutters;
