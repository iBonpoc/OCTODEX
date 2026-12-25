/**
 * Test data (placeholder prices — founder rule: real prices are never typed into seeds).
 * All times are relative to "now" so the demo always looks like a live day in Los Angeles.
 */
import { withModuleDemos } from "@/modules/registry";
import { JOB_TYPE_SEED_KEYS, MEMBER_PREFS_DEFAULT, type DB, type ChecklistItem, type ChecklistTemplate, type CatalogItem, type Company, type EstimateDoc, type JobLineItem, type JobType, type ServiceCategory, type Source, type Supplier, type Tag } from "./types";
import { DEFAULT_SETTINGS, catalogUnitPrice, linesFromCatalog, summarize } from "@/features/estimateDoc";
import { addDays } from "@/features/calendar";
import { totalOf } from "@/features/jobLines";
import { checklistFor } from "@/features/checklist";
import { DEMO_ZONE, demoToday, wallToInstant } from "@/features/zone";
import { translate, type Lang } from "@/i18n/translate";
import type { DictKey } from "@/i18n/ru";

/** The demo catalog for several trades (rule 9: example prices the company changes for its own; nothing of a module here). */
const S = (id: string, name: string, unit: string, priceCents: number, kind: "service" | "labor" = "service"): CatalogItem => ({
  // #3230: an example cost too (about 55 % of the price — crew time, fuel), so a demo estimate shows its margin, not «not counted»
  id, kind, name, unit, priceCents, costCents: Math.round(priceCents * 0.55), placeholder: true,
});
/** test suppliers (spec 36): names only, no real terms or accounts */
export const SEED_SUPPLIERS: Supplier[] = [
  { id: "sup-hd", name: "Home Depot", phone: "(555) 010-0100", terms: "cod", taxBps: 1025, active: true },
  { id: "sup-sw", name: "Sherwin-Williams", phone: "(555) 010-0200", terms: "net_30", taxBps: 950, active: true },
  // #3230: bought for resale on a certificate — no sales tax at the counter, the client's tax is charged on the estimate
  { id: "sup-abc", name: "ABC Supply", phone: "(555) 010-0300", terms: "net_30", taxBps: 0, active: true },
];
const supplierOf = (vendor: string) => SEED_SUPPLIERS.find((x) => x.name === vendor)?.id;
const MAT = (id: string, name: string, unit: string, costCents: number, vendor: string, vendorTaxBps: number, markupBps: number): CatalogItem => ({
  id, kind: "material", name, unit, priceCents: 0, costCents, vendor, vendorTaxBps, markupBps, placeholder: true,
  ...(supplierOf(vendor) ? { supplierId: supplierOf(vendor) } : {}),
});
export const SEED_CATALOG: CatalogItem[] = [
  // handyman
  S("cat-haul", "Debris haul-away (pickup load)", "flat", 15000),
  S("cat-carpet", "Carpet removal", "sq ft", 150, "labor"),
  S("cat-railing", "Install stair railing", "ea", 25000, "labor"),
  S("cat-bulb", "Replace light bulb / fixture lamp", "ea", 2500, "labor"),
  S("cat-hour", "Handyman labor", "hr", 9500, "labor"),
  MAT("cat-bracket", "Railing bracket", "ea", 1000, "Home Depot", 1025, 1000),
  MAT("cat-led", "LED bulb A19", "ea", 600, "Home Depot", 1025, 1000),
  { id: "kit-railing", kind: "kit", name: "Stair railing kit (install + 12 brackets)", unit: "kit", priceCents: 0, placeholder: true,
    components: [{ itemId: "cat-railing", qty: "1" }, { itemId: "cat-bracket", qty: "12" }] },
  // cleaning, painting, plumbing, electrical
  S("cat-deepclean", "Deep clean, per room", "room", 9000),
  S("cat-paint-room", "Interior painting, per room", "room", 45000, "labor"),
  MAT("cat-paint-gal", "Interior paint, 1 gal", "gal", 3800, "Sherwin-Williams", 950, 1500),
  S("cat-faucet", "Replace kitchen faucet", "ea", 18000, "labor"),
  S("cat-outlet", "Replace outlet / switch", "ea", 8500, "labor"),
  S("cat-drywall", "Drywall patch, up to 2×2 ft", "ea", 18000, "labor"),
  S("cat-tvmount", "TV wall mount install", "ea", 15000, "labor"),
  MAT("cat-gfci", "GFCI outlet 20A", "ea", 2200, "Home Depot", 1025, 1500),
  S("cat-service-call", "Service call / trip fee", "flat", 8900),
  // #3230 (founder 01.12: «создать какие-то тестовые позиции в каталоге… чтобы они были в эстимейтах»): what the demo estimates and
  // jobs are made of — bath and kitchen, electrical, fence, cleaning, small handyman; example prices (rule 9)
  S("cat-demo", "Demolition and disposal, per room", "room", 40000, "labor"),
  S("cat-vanity", "Install vanity, sink and faucet", "ea", 60000, "labor"),
  S("cat-toilet", "Install toilet", "ea", 30000, "labor"),
  S("cat-tile", "Tile install, wall / backsplash", "sq ft", 2500, "labor"),
  S("cat-disposal", "Install garbage disposal", "ea", 22000, "labor"),
  S("cat-panel", "Panel upgrade to 200A, labor", "ea", 280000, "labor"),
  S("cat-permit", "Permit and inspection", "flat", 45000),
  S("cat-fence", "Fence repair, per linear ft", "lf", 4500, "labor"),
  S("cat-gate", "Install gate", "ea", 45000, "labor"),
  S("cat-moveout", "Move-out cleaning, whole house", "flat", 120000),
  S("cat-touchup", "Paint touch-up, per wall", "wall", 6000, "labor"),
  S("cat-shelf", "Install wall shelf", "ea", 4500, "labor"),
  MAT("cat-vanity-36", "Vanity 36 in. with top", "ea", 60000, "ABC Supply", 0, 2500),
  MAT("cat-toilet-unit", "Toilet, elongated", "ea", 28000, "ABC Supply", 0, 2500),
  MAT("cat-tile-sqft", "Ceramic tile", "sq ft", 800, "ABC Supply", 0, 2500),
  MAT("cat-grout", "Thinset and grout kit", "ea", 6400, "ABC Supply", 0, 2500),
  MAT("cat-disposal-unit", "Garbage disposal 3/4 HP", "ea", 19200, "ABC Supply", 0, 2500),
  MAT("cat-supply-lines", "Supply lines and fittings", "set", 3200, "ABC Supply", 0, 2500),
  MAT("cat-panel-200", "Main panel 200A", "ea", 120000, "ABC Supply", 0, 2500),
  MAT("cat-breaker", "Circuit breaker 20A", "ea", 1200, "ABC Supply", 0, 2500),
  MAT("cat-surge", "Surge protector, whole-home", "ea", 20000, "ABC Supply", 0, 2500),
  MAT("cat-gate-kit", "Wood gate with hardware", "ea", 36000, "ABC Supply", 0, 2500),
  MAT("cat-concrete", "Concrete mix, 50 lb", "bag", 800, "ABC Supply", 0, 2500),
];

/**
 * #3230: a demo estimate made of catalog lines — each line takes the catalog's price and cost (`linesFromCatalog`), so the
 * estimate, the catalog and the job agree; `[catalog id, qty]`. No tax, no deposit unless asked: the totals are the engine's.
 */
function catalogDoc(id: string, rows: [string, string][], deposit: "pct" | "none" = "none"): EstimateDoc {
  const lines = rows.flatMap(([itemId, qty], i) => {
    const it = SEED_CATALOG.find((x) => x.id === itemId);
    if (!it) throw new Error(`demo: no catalog item ${itemId}`);
    return linesFromCatalog(it, SEED_CATALOG, qty).map((l) => ({ ...l, id: `l-${id}-${i + 1}` }));
  });
  return {
    settings: { ...DEFAULT_SETTINGS, deposit: deposit === "pct" ? DEFAULT_SETTINGS.deposit : { kind: "none" } },
    options: [{ id: `o-${id}-1`, name: "Standard", recommended: true, lines }],
  };
}
/** the demo estimates' lines (#3230): the totals are the ones the demo always had — $5,180, $2,980, $1,560, $2,640, $3,420 */
const DEMO_DOCS = {
  e1: () => catalogDoc("e1", [["cat-panel", "1"], ["cat-permit", "1"], ["cat-panel-200", "1"], ["cat-breaker", "12"], ["cat-surge", "1"]]),
  e2: () => catalogDoc("e2", [["cat-fence", "40"], ["cat-gate", "1"], ["cat-gate-kit", "1"], ["cat-haul", "1"], ["cat-concrete", "13"]]),
  e3: () => catalogDoc("e3", [["cat-moveout", "1"], ["cat-deepclean", "4"]]),
  e4: () => catalogDoc("e4", [["cat-demo", "1"], ["cat-tile", "48"], ["cat-tile-sqft", "48"], ["cat-grout", "2"], ["cat-outlet", "2"], ["cat-drywall", "1"], ["cat-bulb", "2"]]),
  e5: () => catalogDoc("e5", [["cat-demo", "1"], ["cat-vanity", "1"], ["cat-vanity-36", "1"], ["cat-toilet", "1"], ["cat-toilet-unit", "1"], ["cat-tile", "20"], ["cat-tile-sqft", "20"], ["cat-grout", "1"], ["cat-touchup", "4"]], "pct"),
};
/** an estimate's money from its document (the engine), with its number */
function demoEstimate(id: keyof typeof DEMO_DOCS, n: number) {
  const doc = DEMO_DOCS[id]();
  const { totalCents, depositCents, marginPct, lines } = summarize(doc);
  return { number: `EST-${String(n).padStart(4, "0")}`, doc, totalCents, lines, marginPct, ...(depositCents ? { depositCents } : {}) };
}
/** #3230, #4199: the lines of a job made without an estimate (j3 too — nothing billed yet, its $420 is its lines) — from the catalog, no
 *  tax: the job's total is their sum (jobLines) */
function demoJobLines(jobId: string, rows: [string, string][]): JobLineItem[] {
  const lines = rows.map(([itemId, qty], i) => {
    const it = SEED_CATALOG.find((x) => x.id === itemId);
    if (!it) throw new Error(`demo: no catalog item ${itemId}`);
    return { id: `jl-${jobId}-${i + 1}`, jobId, position: i, name: it.name, catalogItemId: it.id, quantity: qty, unitPriceCents: catalogUnitPrice(it), taxable: false };
  });
  // the line totals are the engine's (rule 8), the same as a job's lines on a phone (jobLines.totalOf)
  const t = totalOf(lines, {});
  return lines.map((l, i) => ({ ...l, totalCents: t.lineTotals[i] ?? 0 }));
}
/** #3230 (founder 11.12: «нигде нет места, где я могу поставить подпись»): an approved demo estimate carries both signatures, as
 *  a signed one does — the client's (approval, its option and totals from the doc) and the company's (Alex) — so its PDF shows them */
const DEMO_SIG_CLIENT = "M20 110 C 50 40, 80 40, 95 105 S 140 150, 170 70 L 200 95 C 230 120, 260 60, 300 80 L 370 70";
const DEMO_SIG_ALEX = "M25 100 L 60 40 L 90 110 M 45 80 L 80 80 M 120 100 C 150 50, 180 50, 200 100 S 260 130, 300 60 L 360 90";
function demoSigned(e: ReturnType<typeof demoEstimate>, signerName: string, at: string) {
  return {
    approval: { optionId: e.doc.options[0]!.id, addonIds: [], signerName, signature: DEMO_SIG_CLIENT, at, channel: "portal" as const, totalCents: e.totalCents, depositCents: e.depositCents ?? 0 },
    countersign: { userId: "m-alex", signerName: "Alex Petrov", signerTitle: "Owner", signature: DEMO_SIG_ALEX, at, method: "saved" as const },
  };
}
const DEMO_JOB_LINES: JobLineItem[] = [
  // David Kim's faucet + disposal — $680, its invoice INV-0101 is the same $680 (was $1,840 on a $680 job)
  ...demoJobLines("j2", [["cat-faucet", "1"], ["cat-disposal", "1"], ["cat-disposal-unit", "1"], ["cat-supply-lines", "1"]]),
  // Robert Chen's painting: $780 of lines + the approved «Доп. работы» CO-0001 $180 (ceiling) = the job's $960 = INV-0102
  ...demoJobLines("j4", [["cat-paint-room", "1"], ["cat-touchup", "4"], ["cat-deepclean", "1"]]),
  ...demoJobLines("j8", [["cat-tvmount", "1"], ["cat-shelf", "2"]]),
  // #4199: Linda's drywall patch + touch-up (no estimate, nothing billed yet) — its lines are what its $420 is made of
  ...demoJobLines("j3", [["cat-drywall", "1"], ["cat-touchup", "4"]]),
];
/** #3131 В3б: the demo's one approved «Доп. работы» (j4) — a job's amount is its lines' sum + its approved change orders (jobLines) */
const DEMO_CO_J4 = 18000;
const jobTotal = (jobId: string) => totalOf(DEMO_JOB_LINES.filter((l) => l.jobId === jobId), {}).total + (jobId === "j4" ? DEMO_CO_J4 : 0);

function demoDoc(): EstimateDoc {
  const L = (id: string, group: "service" | "labor" | "material", name: string, quantity: string, unit: string, unitPriceCents: number, extra: object = {}) => ({
    id, group, name, quantity, unit, unitPriceCents, ...extra,
  });
  return {
    settings: { ...DEFAULT_SETTINGS, tax: { enabled: true, rateBps: 950, groups: { service: false, labor: false, material: true } } },
    note: "Work in 1 day. Debris hauled away the same day.",
    options: [
      {
        id: "o-e6-1",
        name: "Standard",
        recommended: true,
        lines: [
          L("l-e6-1", "service", "Debris haul-away (pickup load)", "1", "flat", 15000, { catalogItemId: "cat-haul" }),
          L("l-e6-2", "labor", "Carpet removal", "120", "sq ft", 150, { catalogItemId: "cat-carpet" }),
          L("l-e6-3", "labor", "Install stair railing", "1", "ea", 25000, { catalogItemId: "cat-railing" }),
          L("l-e6-4", "labor", "Replace light bulb / fixture lamp", "1", "ea", 2500, { catalogItemId: "cat-bulb" }),
          L("l-e6-5", "material", "Railing bracket", "12", "ea", 1213, { catalogItemId: "cat-bracket", unitCostCents: 1103 }),
          L("l-e6-6", "material", "LED bulb A19", "1", "ea", 728, { catalogItemId: "cat-led", unitCostCents: 662 }),
          L("l-e6-7", "service", "Deep clean after work", "1", "room", 9000, { optional: true }),
        ],
      },
    ],
  };
}

/** The demo company's clock (П4b): «today», «tomorrow» and the hours of visits are those of Los Angeles (its zone), not
 *  of the phone — the screens show the company's time, so a 10:00 visit reads 10:00 AM on any phone. */

/** the moment the seed is made for (#4680: the same seed can be made again for another one) */
let clock = 0;
/** today, this many minutes ago (not before the company's midnight, so the visit — or the money of «Сегодня» — stays
 *  today; a run just after midnight must not move the demo's «signed today» / «received today» to yesterday) */
function todayMinutesAgo(m: number): string {
  const midnight = new Date(wallToInstant(demoToday(clock), 0, DEMO_ZONE)).getTime();
  return new Date(Math.max(midnight, clock - m * 60_000)).toISOString();
}

/** the company's today + dayOffset days at hour:minute of its clock */
function at(dayOffset: number, hour: number, minute = 0): string {
  return wallToInstant(addDays(demoToday(clock), dayOffset), hour * 60 + minute, DEMO_ZONE);
}
function minutesAgo(m: number): string {
  return new Date(clock - m * 60_000).toISOString();
}
function daysAgo(d: number): string {
  return new Date(clock - d * 86_400_000).toISOString();
}
function hoursFromNow(h: number): string {
  return new Date(clock + h * 3_600_000).toISOString();
}
/** Standard lead sources of a new company (the same list the server seeds); the company edits it. */
export const SEED_SOURCES: Source[] = [
  { id: "src-thumbtack", name: "Thumbtack", kind: "marketplace", active: true, system: true, position: 1 },
  { id: "src-yelp", name: "Yelp", kind: "marketplace", active: true, system: true, position: 2 },
  { id: "src-google", name: "Google", kind: "marketplace", active: true, system: true, position: 3 },
  { id: "src-angi", name: "Angi", kind: "marketplace", active: true, system: true, position: 4 },
  { id: "src-nextdoor", name: "Nextdoor", kind: "marketplace", active: true, system: true, position: 5 },
  { id: "src-facebook", name: "Facebook", kind: "ads", active: true, system: true, position: 6 },
  { id: "src-website", name: "Website", kind: "own", active: true, system: true, position: 7 },
  { id: "src-referral", name: "Referral", kind: "own", active: true, system: true, position: 8 },
  { id: "src-repeat", name: "Repeat", kind: "own", active: true, system: true, position: 9 },
  { id: "src-other", name: "Other", kind: "own", active: true, system: true, position: 10 },
  { id: "src-kolya", name: "Kolya (contractor)", kind: "person", phone: "(818) 555-0101", active: true, position: 11 },
];
/** Default client tags (the same list the server seeds); names of system tags are shown translated. */
export const SEED_TAGS: Tag[] = [
  { id: "tag-vip", name: "VIP", active: true, system: true, position: 1 },
  { id: "tag-regular", name: "Regular", active: true, system: true, position: 2 },
  { id: "tag-favorite", name: "Favorite", active: true, system: true, position: 3 },
  { id: "tag-late", name: "No calls after 6 pm", active: true, system: true, position: 4 },
];
/**
 * The demo company's template (docs/specs/08 §2, CH2): the visits of jobs get its items as a snapshot through the same
 * checklistFor as a real visit (S9). Generic, nothing trade-specific; modules add their own (CH3). Not «every visit»:
 * the demo inspection stays without a list (an inspection template is the director's choice, В6).
 */
export const DEMO_TEMPLATE_KEYS = {
  id: "tpl-job",
  nameKey: "chk.demo.name",
  items: [
    { id: "tpl-job-i0", labelKey: "chk.demo.i0", kind: "check", required: false },
    { id: "tpl-job-i1", labelKey: "chk.demo.i1", kind: "check", required: true },
    { id: "tpl-job-i2", labelKey: "chk.demo.i2", kind: "check", required: true },
    { id: "tpl-job-i3", labelKey: "chk.demo.i3", kind: "check", required: true },
  ],
} as const satisfies { id: string; nameKey: DictKey; items: readonly { id: string; labelKey: DictKey; kind: "check"; required: boolean }[] };
/** the demo template in the app's language at the moment of seeding (#1223, as a module's starter: then it is the company's own) */
export const demoTemplate = (lang: Lang = "en"): ChecklistTemplate => ({
  id: DEMO_TEMPLATE_KEYS.id,
  name: translate(lang, DEMO_TEMPLATE_KEYS.nameKey),
  items: DEMO_TEMPLATE_KEYS.items.map((i) => ({ id: i.id, label: translate(lang, i.labelKey), kind: i.kind, required: i.required })),
  appliesTo: { everyVisit: false, visitKinds: ["work"], catalogItemIds: [] },
});
const jobChecklist = (tpl: ChecklistTemplate, prefix: string): ChecklistItem[] => {
  let n = 0;
  return checklistFor({ kind: "work" }, [tpl], () => `${prefix}-c${n++}`);
};

/** Demo directions of the business (presets, translated in the app). */
/** the five common job types of a new company (13 §3.4 п. 8; server: app.seed_job_types) */
export const SEED_JOB_TYPES: JobType[] = JOB_TYPE_SEED_KEYS.map((k, i) => ({ id: `jt-${k}`, seedKey: k, position: i }));
export const SEED_SERVICE_CATEGORIES: ServiceCategory[] = ["handyman", "plumbing", "electrical", "painting"].map((k, i) => ({ id: `cat-${k}`, seedKey: k, position: i }));

/** Demo company: partly filled so the setup checklist shows what is left. Test license number. */
export const DEMO_COMPANY: Company = {
  id: "demo-company",
  name: "GoRix Demo Home Services",
  legalName: "GoRix Demo Home Services LLC",
  entityType: "llc",
  phone: "(626) 555-0100",
  email: "office@example.com",
  address: { line1: "100 E Colorado Blvd", city: "Pasadena", state: "CA", zip: "91105" },
  timezone: DEMO_ZONE,
  brand: {},
  insurance: {},
  estimate: { validDays: 15, depositBps: 1000 },
  payment: {},
  licenses: [{ id: "lic-demo", kind: "cslb", number: "TEST-000000", classes: ["B"], onDocuments: true }],
  contacts: [{ id: "cc-demo", name: "Alex Petrov", title: "Owner", phone: "(626) 555-0100", email: "office@example.com", isPrimary: true, onDocuments: true }],
  skipped: [],
};

/** `lang` — the app's language when the demo starts: the demo checklist template comes in it (#1223) */
export function makeSeed(lang: Lang = "en", now: number = Date.now()): DB {
  clock = now;
  const tpl = demoTemplate(lang);
  // #3230: every demo estimate has its number and its lines; a job's amount is its estimate's total or its own lines' sum
  const est = { e1: demoEstimate("e1", 1), e2: demoEstimate("e2", 2), e3: demoEstimate("e3", 3), e4: demoEstimate("e4", 4), e5: demoEstimate("e5", 5) };
  // #3615: the modules the demo has switched on, each with its own example (ModuleDef.demo) — the core never knows what is in them
  return withModuleDemos({
    me: "m-alex",
    sources: SEED_SOURCES,
    tags: SEED_TAGS,
    serviceCategories: SEED_SERVICE_CATEGORIES,
    cancelledVisits: [],
    cancelledJobs: [],
    jobTypes: SEED_JOB_TYPES,
    files: [],
    jobLines: DEMO_JOB_LINES,
    calendarEvents: [],
    customFields: [],
    customFieldValues: [],
    prefs: { ...MEMBER_PREFS_DEFAULT },
    // wave 7б-2: off, as for every company until the lawyer's answer on AB 1331
    location: { allowed: false, on: false },
    visitPoints: [],
    // #5432 prototype: one older record in «Корзина», deleted by someone else
    trash: [
      { id: "trash-old", at: daysAgo(24), byId: "m-ivan", kind: "lead", record: { id: "l-old", number: "LEA-0000", name: "Test Test", phone: "(555) 010-0000", city: "Pasadena, CA 91101", sourceId: "src-website", receivedAt: daysAgo(25), status: "new", message: "" } },
    ],
    tasks: [
      { id: "t1", subjectType: "lead", subjectId: "l3", title: "Send the painting estimate", dueAt: hoursFromNow(20), assigneeId: "m-alex" },
    ],
    activities: [
      { id: "a1", subjectType: "lead", subjectId: "l3", kind: "call", at: minutesAgo(80), actorId: "m-alex" },
      { id: "a2", subjectType: "lead", subjectId: "l3", kind: "status", meta: { from: "new", to: "replied" }, at: minutesAgo(80), actorId: "m-alex" },
    ],
    members: [
      { id: "m-alex", name: "Alex Petrov", initials: "AP", kind: "employee", roles: ["director", "dispatcher", "tech"], isOwner: true, language: lang },
      { id: "m-ivan", name: "Ivan Sokolov", initials: "IS", kind: "employee", roles: ["tech"] },
      // #4901: a tech whose app is in Spanish — the crew's papers of his visits are printed in Spanish
      { id: "m-dima", name: "Dmitry Orlov", initials: "DO", kind: "employee", roles: ["tech"], language: "es" },
      { id: "m-sub", name: "Valley Electric LLC", initials: "VE", kind: "sub", roles: ["tech"] },
    ],
    customers: [
      {
        id: "c1", number: "CLT-0001", name: "Sarah Mitchell", phone: "(626) 555-0142", email: "sarah.m@example.com", sourceId: "src-google", balanceCents: 0, tagIds: ["tag-vip", "tag-regular"],
        people: [
          { id: "pp-c1-1", name: "Sarah Mitchell", role: "main", phones: [{ number: "(626) 555-0142", label: "mobile", primary: true }, { number: "(626) 555-0143", label: "work" }], emails: [{ address: "sarah.m@example.com", primary: true }] },
          { id: "pp-c1-2", name: "Tom Mitchell", role: "spouse", phones: [{ number: "(626) 555-0144", label: "mobile", primary: true }], emails: [] },
        ],
      },
      { id: "c2", number: "CLT-0002", name: "David Kim", phone: "(818) 555-0187", email: "dkim@example.com", sourceId: "src-thumbtack", balanceCents: jobTotal("j2") },
      { id: "c3", number: "CLT-0003", name: "Linda Alvarez", phone: "(310) 555-0110", email: "lalvarez@example.com", sourceId: "src-referral", balanceCents: 0, tagIds: ["tag-favorite"] },
      { id: "c4", number: "CLT-0004", name: "Robert Chen", phone: "(323) 555-0166", email: "rchen@example.com", sourceId: "src-yelp", balanceCents: 96000, tagIds: ["tag-late"] },
      { id: "c5", number: "CLT-0005", name: "Maria Gonzalez", phone: "(562) 555-0133", email: "maria.g@example.com", sourceId: "src-website", balanceCents: 0 },
      { id: "c6", number: "CLT-0006", name: "James O'Connor", phone: "(424) 555-0199", email: "joconnor@example.com", sourceId: "src-google", balanceCents: 0 },
      { id: "c7", number: "CLT-0007", name: "Emily Park", phone: "(213) 555-0121", email: "emily.park@example.com", sourceId: "src-thumbtack", balanceCents: 0 },
      // #5432 prototype: a client with nothing on him (typed by mistake) — «Удалить» is offered
      { id: "c8", number: "CLT-0008", name: "Chris Walker", phone: "(818) 555-0100", sourceId: "src-website", balanceCents: 0 },
    ],
    properties: [
      { id: "p1", customerId: "c1", address: "1420 Oak Grove Ave", city: "Pasadena, CA 91103", stories: 2 },
      { id: "p1b", customerId: "c1", address: "88 Rosemont Ave", city: "Pasadena, CA 91103", stories: 1 },
      { id: "p2", customerId: "c2", address: "4512 Ventura Canyon Ave", city: "Sherman Oaks, CA 91423", stories: 2 },
      { id: "p3", customerId: "c3", address: "2207 Ocean Park Blvd", city: "Santa Monica, CA 90405", stories: 1 },
      { id: "p4", customerId: "c4", address: "735 N Kenwood St", city: "Glendale, CA 91206", stories: 2 },
      { id: "p5", customerId: "c5", address: "3901 E 4th St", city: "Long Beach, CA 90814", stories: 1 },
      { id: "p6", customerId: "c6", address: "11350 Culver Blvd", city: "Culver City, CA 90230", stories: 3 },
      { id: "p7", customerId: "c7", address: "520 W Olive Ave", city: "Burbank, CA 91506", stories: 2 },
      { id: "p8", customerId: "c8", address: "15 Maple Dr", city: "Glendale, CA 91208", stories: 1 },
    ],
    jobs: [
      { id: "j1", number: "JOB-0001", customerId: "c1", jobTypeId: "jt-install", propertyId: "p1", title: "Bathroom remodel: vanity, toilet, tile", status: "scheduled", amountCents: est.e5.totalCents, estimateId: "e5" },
      { id: "j2", number: "JOB-0002", customerId: "c2", jobTypeId: "jt-repair", propertyId: "p2", title: "Kitchen faucet + garbage disposal", status: "scheduled", amountCents: jobTotal("j2") },
      { id: "j3", number: "JOB-0003", customerId: "c3", jobTypeId: "jt-repair", propertyId: "p3", title: "Drywall patch + paint touch-up", status: "scheduled", amountCents: jobTotal("j3") },
      { id: "j4", number: "JOB-0004", customerId: "c4", jobTypeId: "jt-install", propertyId: "p4", title: "Interior painting, 2 bedrooms", status: "done", amountCents: jobTotal("j4") },
      { id: "j5", number: "JOB-0005", customerId: "c5", jobTypeId: "jt-service", propertyId: "p5", title: "Deep clean after move-out", status: "scheduled", amountCents: est.e3.totalCents, estimateId: "e3" },
      { id: "j6", number: "JOB-0006", customerId: "c6", jobTypeId: "jt-install", propertyId: "p6", title: "Panel upgrade 200A", status: "scheduled", amountCents: est.e1.totalCents, estimateId: "e1" },
      { id: "j8", number: "JOB-0008", customerId: "c1", jobTypeId: "jt-install", propertyId: "p1b", title: "TV mount + shelves", status: "done", amountCents: jobTotal("j8") },
    ],
    checklistTemplates: [tpl],
    visits: [
      {
        id: "v1", jobId: "j1", techId: "m-alex", start: at(0, 8, 30), durationMin: 240, step: "scheduled",
        scope: ["Remove old vanity and toilet", "Install new vanity, faucet and toilet", "Tile backsplash, 24 sq ft"],
        checklist: jobChecklist(tpl, "v1"), photos: [], amountDueCents: 342000,
      },
      {
        id: "v2", jobId: "j2", techId: "m-alex", start: at(0, 13, 30), durationMin: 120, step: "scheduled",
        scope: ["Replace kitchen faucet", "Install 3/4 HP garbage disposal"],
        checklist: jobChecklist(tpl, "v2"), photos: [], amountDueCents: 68000,
      },
      {
        id: "v3", jobId: "j3", techId: "m-alex", start: at(0, 16, 0), durationMin: 60, step: "scheduled",
        scope: ["Patch 2 drywall holes in hallway", "Prime and paint touch-up"],
        checklist: jobChecklist(tpl, "v3"), photos: [], amountDueCents: 42000,
      },
      {
        id: "v4", jobId: "j5", techId: "m-ivan", start: at(0, 9, 0), durationMin: 180, step: "working",
        scope: ["Deep clean 3-bedroom house after move-out"], checklist: jobChecklist(tpl, "v4"), photos: [{ id: "ph1", kind: "before" }], amountDueCents: 156000,
      },
      {
        // late by the rule, not by a flag (docs/specs/03 П3c): started 40 min ago (not before midnight), on the way for 30
        id: "v5", jobId: "j6", techId: "m-sub", start: todayMinutesAgo(40), durationMin: 360, step: "en_route", enRouteAt: todayMinutesAgo(30),
        scope: ["Replace 100A panel with 200A", "Permit and inspection"], checklist: jobChecklist(tpl, "v5"), photos: [], amountDueCents: 518000,
      },
      {
        // an inspection: a visit at the property, no job (docs/specs/03 §3.1)
        id: "v6", propertyId: "p7", kind: "inspection", techId: null, start: at(0, 15, 0), durationMin: 45, step: "scheduled",
        scope: ["Free estimate: fence repair and gate"], checklist: [], photos: [], amountDueCents: 0,
      },
      {
        id: "v7", jobId: "j1", techId: "m-alex", start: at(1, 9, 0), durationMin: 90, step: "scheduled",
        scope: ["Final walkthrough and touch-up"], checklist: [], photos: [], amountDueCents: 0,
      },
    ],
    leads: [
      { id: "l1", number: "LEA-0001", assigneeId: "m-alex", name: "Kevin Brooks", phone: "(818) 555-0170", email: "kbrooks@example.com", city: "Encino, CA 91316", address: "16830 Ventura Blvd", sourceId: "src-thumbtack", receivedAt: minutesAgo(4), status: "new", costCents: 4500, service: "Water heater replacement", timeframe: "asap",
        message: "Water heater is leaking, need a replacement quote. 40 gal gas." },
      { id: "l2", number: "LEA-0002", assigneeId: "m-alex", name: "Angela Rossi", phone: "(310) 555-0155", email: "angela.rossi@example.com", city: "Torrance, CA 90503", address: "3421 W 182nd St", sourceId: "src-google", receivedAt: minutesAgo(22), status: "new",
        message: "Need a handyman for a few small things: shelves, a door that sticks, a light fixture." },
      { id: "l3", number: "LEA-0003", assigneeId: "m-alex", name: "Tom Becker", phone: "(626) 555-0108", email: "tbecker@example.com", city: "Arcadia, CA 91006", address: "512 S First Ave", sourceId: "src-yelp", receivedAt: minutesAgo(95), status: "replied", firstResponseAt: minutesAgo(80),
        service: "Interior painting", timeframe: "this_month", budgetCents: 150000, preferredContact: "sms",
        message: "Quote for painting the living room and hallway?" },
      { id: "l4", number: "LEA-0004", assigneeId: "m-alex", name: "Nina Patel", phone: "(213) 555-0191", email: "npatel@example.com", city: "Los Angeles, CA 90026", address: "1844 Echo Park Ave", sourceId: "src-website", receivedAt: daysAgo(1), status: "booked",
        message: "Two outlets in the kitchen stopped working." },
      { id: "l5", number: "LEA-0005", assigneeId: "m-alex", name: "Linda Alvarez", phone: "(310) 555-0110", email: "lalvarez@example.com", city: "Santa Monica, CA 90405", address: "2207 Ocean Park Blvd",
        sourceId: "src-referral", receivedAt: daysAgo(17), lastActivityAt: daysAgo(16), status: "estimate_sent", customerId: "c3", propertyId: "p3",
        message: "Carpet removal, stair railing, a light fixture and haul-away after renovation." },
      // #5432 prototype: a spam lead — nothing hangs on it, «Удалить» is offered
      { id: "l6", number: "LEA-0006", assigneeId: "m-alex", name: "SEO Boost Agency", phone: "(800) 555-0199", city: "Los Angeles, CA 90017", sourceId: "src-website", receivedAt: daysAgo(2), status: "replied",
        message: "We can rank your website #1 on Google. Reply YES." },
    ],
    estimates: [
      // e6 first: specs and screens that take «the first estimate with a document» keep the handyman example (#3230)
      (() => {
        const doc = demoDoc();
        return {
          id: "e6", customerId: "c3", propertyId: "p3", leadId: "l5", number: "EST-0006", title: "Carpet, railing, bulb, haul-away", status: "sent" as const,
          sentAt: daysAgo(1), token: "demo0handyman0estimate0000000001", doc, ...summarize(doc),
        };
      })(),
      // #5432 prototype: a draft that never went out
      { id: "e7", customerId: "c7", propertyId: "p7", title: "New side gate", ...est.e2, number: "EST-0007", status: "draft" as const },
      { id: "e1", customerId: "c6", propertyId: "p6", title: "Panel upgrade 200A", ...est.e1, status: "approved", sentAt: daysAgo(6), approvedAt: todayMinutesAgo(180), ...demoSigned(est.e1, "James O'Connor", todayMinutesAgo(180)) },
      { id: "e2", customerId: "c7", propertyId: "p7", title: "Fence repair + new gate", ...est.e2, status: "sent", sentAt: daysAgo(3) },
      { id: "e3", customerId: "c5", propertyId: "p5", title: "Deep clean after move-out", ...est.e3, status: "approved", sentAt: daysAgo(9), approvedAt: daysAgo(4), ...demoSigned(est.e3, "Maria Gonzalez", daysAgo(4)) },
      { id: "e4", customerId: "c3", propertyId: "p3", title: "Kitchen backsplash tile", ...est.e4, status: "sent", sentAt: daysAgo(6) },
      { id: "e5", customerId: "c1", propertyId: "p1", title: "Bathroom remodel", ...est.e5, status: "approved", sentAt: daysAgo(12), approvedAt: daysAgo(8), depositPaidAt: daysAgo(8), ...demoSigned(est.e5, "Sarah Mitchell", daysAgo(8)) },
    ],
    catalog: SEED_CATALOG,
    suppliers: SEED_SUPPLIERS,
    // spec 37: one sent order of the bathroom job (test: names and counts only, no prices)
    // #3131 В3б: one approved «Доп. работы» on a done job no spec reads (j4), so the layouts run opens its card (08-layouts);
    // j4's sum already holds it (the server's contract_total_cents): its main part is the rest
    changeOrders: [
      { id: "co-demo-1", jobId: "j4", seq: 1, number: "CO-0001", lines: [{ id: "co-demo-1-l1", name: "Ceiling paint, 1 room", quantity: "1", unitPriceCents: DEMO_CO_J4, taxable: true }], amountCents: DEMO_CO_J4, taxCents: 0, status: "approved", approvalMethod: "manual" },
    ],
    // #3867: one closed credit note the layouts run opens (08-layouts) — of a client no spec reads (c6) and of no live job, so no
    // job's sum, «осталось выставить» or «Требует внимания» moves
    creditNotes: [
      { id: "cn-demo-1", number: "CN-0001", customerId: "c6", jobId: "j-demo-cn", changeOrderId: "co-demo-cn", amountCents: 12000, taxCents: 0, refundedCents: 12000, refundSentCents: 0, payBack: false, appliedCents: 0, autoCredit: false, status: "closed", createdAt: daysAgo(6) },
    ],
    creditRefunds: [{ id: "cr-demo-1", creditNoteId: "cn-demo-1", amountCents: 12000, method: "cash", sent: false, at: daysAgo(5), createdBy: "m-alex" }],
    creditApplications: [],
    purchaseOrders: [
      {
        id: "po-demo-1", number: "PO-0001", supplierId: "sup-hd", jobId: "j1", status: "sent", revision: 1, fulfillment: "pickup", printPrices: false, taxRatePpm: 102500,
        supplierName: "Home Depot", supplierPhone: "(555) 010-0100", sentAt: daysAgo(1), createdAt: daysAgo(1),
        lines: [
          { id: "pol-demo-1", position: 0, catalogItemId: "cat-bracket", name: "Railing bracket", qty: "12", unit: "ea", receivedQty: "0", checkPack: true },
          { id: "pol-demo-2", position: 1, catalogItemId: "cat-gfci", name: "GFCI outlet 20A", qty: "2", unit: "ea", receivedQty: "0", checkPack: true },
        ],
      },
    ],
    costHistory: [],
    notices: [],
    company: DEMO_COMPANY,
    notes: [
      { id: "n1", subjectType: "customer", subjectId: "c1", body: "Gate code 4512. Small dog in the backyard — call before entering.", visibility: "team", pinned: true, authorId: "m-alex", at: daysAgo(10) },
      { id: "n2", subjectType: "customer", subjectId: "c1", body: "Pays fast, asks for a discount every time.", visibility: "private", pinned: false, authorId: "m-alex", at: daysAgo(5) },
    ],
    expenses: [
      { id: "x1", jobId: "j5", vendor: "Home Depot", category: "materials", amountCents: 41260, at: minutesAgo(300), memberId: "m-ivan" },
      // #4276: a crew member's receipt on the owner's job — the technician's view shows it without its sum (only his own receipt has one, spec 53 §484)
      { id: "x2", jobId: "j1", vendor: "ABC Supply", category: "materials", amountCents: 88400, at: daysAgo(1), memberId: "m-ivan" },
      { id: "x3", jobId: null, vendor: "Chevron", category: "fuel", amountCents: 7850, at: minutesAgo(200), memberId: "m-alex" },
    ],
    voidInvoices: [],
    invoices: [
      { id: "i1", number: "INV-0101", title: "Final balance", kind: "final", customerId: "c2", jobId: "j2", totalCents: jobTotal("j2"), paidCents: 0, dueDate: daysAgo(9), sentAt: daysAgo(12) },
      { id: "i2", number: "INV-0102", title: "Final balance", kind: "final", customerId: "c4", jobId: "j4", totalCents: 96000, paidCents: 0, dueDate: daysAgo(-3), sentAt: daysAgo(1) },
      { id: "i3", number: "INV-0103", title: "Final balance", kind: "final", customerId: "c1", jobId: "j8", totalCents: 24000, paidCents: 24000, dueDate: daysAgo(2), paidAt: minutesAgo(140), method: "zelle", sentAt: daysAgo(3) },
      { id: "i4", number: "INV-0104", title: "Progress: first half", kind: "progress", customerId: "c5", jobId: "j5", totalCents: 78000, paidCents: 78000, dueDate: daysAgo(0), paidAt: minutesAgo(60), method: "check", sentAt: daysAgo(1) },
      // contract EST "Bathroom remodel" $3,420: deposit invoiced and paid
      { id: "i5", number: "INV-0105", title: "Deposit", kind: "deposit", customerId: "c1", jobId: "j1", totalCents: 34200, paidCents: 34200, dueDate: daysAgo(8), paidAt: daysAgo(8), method: "card", sentAt: daysAgo(8) },
    ],
    payments: [
      { id: "pay3", invoiceId: "i3", customerId: "c1", amountCents: 24000, method: "zelle", at: todayMinutesAgo(140), receiptNumber: "RCT-0103", receivedBy: "m-ivan" },
      { id: "pay4", invoiceId: "i4", customerId: "c5", amountCents: 78000, method: "check", at: todayMinutesAgo(60), receiptNumber: "RCT-0104", reference: "Check #1042", receivedBy: "m-alex" },
      { id: "pay5", invoiceId: "i5", customerId: "c1", amountCents: 34200, method: "card", at: daysAgo(8), receiptNumber: "RCT-0102", receivedBy: "m-alex" },
    ],
  });
}
