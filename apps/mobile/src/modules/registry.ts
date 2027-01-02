/**
 * Add-on modules of a trade (docs/specs/33-gutters-module.md §10, П2.1 K6, П15). The core knows modules only through
 * this file, and this file knows no trade: a module describes itself in `src/modules/<key>/module.ts` (default export
 * `ModuleDef`) and is found here by Metro's `require.context`. Tests (vitest has no require.context) call
 * `registerModule`.
 *
 * Access mirrors the server's app.module_active (migration company_modules, C1): switched on and in the trial or paid —
 * or without a term: the developer's company (companies.developer_account, #2410) and the demo (no server, no trial).
 * After the trial without payment nothing of the module is saved (founder О2, 07.11.2026): drafts open read-only.
 */
import { servesTrade, TRADE_PLACES } from "./placeTrade";
import type { Company } from "@/data/types";
import type { DictKey } from "@/i18n";

/** where a module may add its own actions in the core screens (estimate and job — with their first content, П15.3) */
/** `tab` (founder 09.11): a section of the module in the bottom tabs (phone, before «Ещё») and in the side menu (820/1280) —
 *  while the module is switched on, usable or its trial over (founder 18.11: never gone silently; `moduleTabs`); the core's own 5 tabs stay as they are. `client` and `visit` (09.11, spec 33 П24 А3,
 *  А7): the client's card and a visit's screen — the module decides what its buttons do there */
export type ModulePlace = "lead" | "property" | "client" | "visit" | "home" | "estimate" | "job" | "settings" | "tab" | "page" | "more";
/* #3247 (founder 01.12, spec 71): `page` — the rows of the module's own page «Компания → Модули → <module>» (ModulePage), each in
 * its group (`groupKey`); `more` — the module's rows in «Ещё» (group «Работа»); `job` — a job's card (its row of icons). */

/** a row of public.company_modules as the phone keeps it (Company.modules[key]) */
export interface CompanyModule {
  enabled: boolean;
  /** set once by the server on the first switch-on; switching off and on never restarts it */
  trialEndsAt?: string;
  /** set by billing only (step «Оплаты»); absent = not paid */
  paidUntil?: string;
  settings: Record<string, unknown>;
  /** the version the phone last read: module.saveSettings sends it, a newer one on the server is a conflict */
  rowVersion: number;
  /** #2410: no term — the developer's company (companies.developer_account, set by the server only) or the demo. Not a
   *  column of company_modules: the phone puts it on when it reads the company; billing never reads it. `false` — the
   *  row keeps its term even there (only the demo's e2e of «the trial is over» writes it) */
  unlimited?: boolean;
}

/** what a core screen gives a module's place: the screen's own object and who looks */
export interface PlaceCtx {
  role: import("@/data/types").Role;
  leadId?: string;
  customerId?: string;
  propertyId?: string;
  /** a visit's screen: the visit (its lead, client and property come in the fields above) */
  visitId?: string;
  /** #3247: a job's card — the job (its client and property come in the fields above) and its estimate, if any */
  jobId?: string;
  estimateId?: string;
  /** #4435: an estimate's screen — the estimate itself (its lines tell a module what it was made of: «Чертёж», DS §12.2а); #5509: a job and
   *  its visit too — the job is made by ITS estimate, not by the newest thing at the address */
  estimate?: Pick<import("@/data/types").Estimate, "id" | "doc"> & Partial<Pick<import("@/data/types").Estimate, "approval">>;
  /** #5509: the estimates this person may see — a choice of a module's things names the estimate of each (its number) */
  estimates?: readonly Pick<import("@/data/types").Estimate, "id" | "doc" | "number" | "status">[];
  /** the leads of this address or client (a lead that got the address: what was made on the lead shows here too —
   *  spec 33 П24 Б4, S4h) */
  leadIds?: string[];
  /** #2271: the addresses of the screen's object (a client's card; a lead's — `leadPlaces`, #5509): what an action needs to know its target at the press —
   *  each with the leads on it */
  places?: PlaceAddress[];
  /** #3405: the direction of the business of a lead's or a visit's object — its preset key («roofing»); none — unknown
   *  (`placeTrade.ts`). A module with `trades` shows there only for one of its own */
  trade?: string;
}
/** an address as a module's place sees it (#2271) */
export interface PlaceAddress {
  id: string;
  address: string;
  city?: string;
  leadIds: string[];
}
/** one action of a module in a core screen: a button (lead, property) or an item of «＋» (home) */
export interface ModuleAction {
  /** unique within the module; testID `module-<key>-<id>` */
  id: string;
  labelKey: DictKey;
  icon: import("@/ui/primitives").IconKey;
  href: string;
  /** #2271: a choice before going (several addresses): the press opens a sheet of rows, a row goes to its `href` — one
   *  transition, no screen in between. `href` is then unused */
  pick?: {
    titleKey: DictKey;
    /** #4451: the line under a row that has `at` — `{day}` is the core's day in a line (DS §4.5, `useDayWord`): «Изменён пн, 14 дек.» */
    atKey?: DictKey;
    /** #5509: `what` — what tells the row from the others in the module's words («145 ft · 6 downspouts»): before the day; the title when
     *  `title` is empty */
    items: { id: string; title: string; what?: { key: DictKey; params: Record<string, string | number> }; subtitle?: string; at?: string; /** its estimate's number, last in the line */ ref?: string; href: string }[];
  };
  /** #2271: nowhere to go yet (no address): the press shows this line under the buttons instead of a transition */
  noteKey?: DictKey;
  /** #4442 (founder 18.11 «не пропадать молча», О2): the action opens what is already there (a drawing) — it stays after the
   *  trial is over, the thing opens for reading; one that makes or changes something has no flag and goes with the trial */
  opens?: true;
  /** #3247, place `page`: the group of the module's page this row stands in («Работа», «Настройки»); a line under its title */
  groupKey?: DictKey;
  subtitleKey?: DictKey;
}

/** #4451: the line under a row of a choice — the module's own, else the day of its `at` (DS §4.5 «День в строке») in the
 *  module's words («Изменён пн, 14 дек.»); neither — none, as before. Pure */
export function pickLine(
  it: Pick<PickItem, "subtitle" | "at" | "what" | "ref"> & { title?: string },
  atKey: DictKey | undefined,
  t: (k: DictKey, p?: Record<string, string | number>) => string,
  dayWord: (iso: string, mid?: boolean) => string,
): string | undefined {
  const day = it.subtitle ?? (it.at && atKey ? t(atKey, { day: dayWord(it.at, true) }) : undefined);
  return [it.title && it.what ? t(it.what.key, it.what.params) : undefined, day, it.ref].filter(Boolean).join(" · ") || undefined;
}
type PickItem = NonNullable<ModuleAction["pick"]>["items"][number];
/** #5509: the row's title: its own, else what is in it. Pure */
export const pickTitle = (it: Pick<PickItem, "title" | "what">, t: (k: DictKey, p?: Record<string, string | number>) => string): string =>
  it.title || (it.what ? t(it.what.key, it.what.params) : "—");

/** #4471: a lead's step a module gives (`ModuleDef.leadStep`): make the estimate of its thing, or update the one made of it. Only these
 *  two — the step after them («Отправить смету») stays the core's (`leadStepOf`); a module never gives it */
export interface ModuleLeadStep {
  kind: "make" | "update";
  labelKey: DictKey;
  icon: import("@/ui/primitives").IconKey;
  href: string;
  /** #4493: why this step, in words under it in «Сейчас» (DS §12.2а: a step says why) — the module's own; none — no line */
  reasonKey?: DictKey;
}

/** a module's change as the queue carries it (Op "module.op"): what to do and with what */
export interface ModuleOpIn {
  kind: string;
  payload: Record<string, unknown>;
}
/** sends one module.op to the server; `run` turns a supabase result into the queue's errors (cloud/ops.ts). A photo's
 *  file sent (#1441) says how it went — the same answer as the core's photo ops (`OpResult.photo`): the store marks it */
export type ModuleOpHandler = (
  op: ModuleOpIn,
  ctx: { companyId: string; userId: string; run: (p: PromiseLike<{ error: { message: string; code?: string; hint?: string } | null; status?: number }>) => Promise<void> },
) => Promise<void | { photo?: { id: string; failed: import("@/data/types").PhotoFail | null } }>;

/** what a module's hook gets of the store (store.tsx): the data and the module's own change */
export interface ModuleStore {
  db: import("@/data/types").DB;
  moduleOp: (module: string, change: { kind: string; payload: Record<string, unknown>; apply: (d: import("@/data/types").DB) => import("@/data/types").DB; coalesceKey?: string; made?: string[]; /** #5509: no «Вернуть» toast takes it back — sent at once, not after the toast's window */ now?: true }) => unknown;
  /** the store's «Отменить» of several actions: all or none (store.tsx). Missing in an older test store — then one by one */
  undoTogether?: (undos: readonly (import("@/data/undo").GuardedUndo | null | undefined)[]) => import("@/data/undo").GuardedUndo;
}

/**
 * What a module that writes estimate lines gets of the store (spec 33 П23.8, M8b): the core's own two functions —
 * a lead's client and property for its estimate (created from the lead when it has none, S3) and the estimate's save
 * (money through the engine, the offline queue, «Отменить»). A module never writes an estimate any other way.
 */
export interface ModuleEstimateStore extends ModuleStore {
  /** `answer` (#4841) — «Тот же клиент» / «Новый клиент», asked by the screen before (features/lead/useLeadMatch) */
  leadEstimateTarget: (leadId: string, want?: undefined, answer?: import("@/features/leads").LeadClientAnswer) => { customerId: string; propertyId: string; undo: import("@/data/undo").GuardedUndo } | null;
  /** a new estimate at this property is the person's to make (a tech: where he works — the server's estimates_insert);
   *  asked before anything is written for it (#1138). Missing in an older test store — then «yes». */
  mayMakeEstimateAt?: (propertyId: string | undefined) => boolean;
  /** `auto` (#5461) — the app's own save, nobody pressed: refused by the server (another phone was first) it goes without a card */
  saveEstimate: (e: { id: string; customerId: string; propertyId: string; title: string; doc: import("@/data/types").EstimateDoc; leadId?: string; auto?: true; /** #5505: written from the drawing, nobody typed in the estimate — another version on the server stays, no card */ drawing?: { module: string; id: string } }) => import("@/data/undo").GuardedUndo;
}

/**
 * a module's word on an estimate (spec 33 П23.11, C5b): something the core cannot know — e.g. «the measurement changed
 * after this estimate». The core shows it on the estimate (warn: icon + word) and asks to confirm before the estimate
 * reaches the client (send, on-site signing, PDF) — never a hard stop. `action` — the module's way out.
 */
/** #5314: a choice the client has not made — said where it stops something, with the way to make it */
export interface ModuleHold {
  /** what: the reader's own words (the module's keys) */
  titleKey: DictKey;
  what: (t: (k: DictKey, p?: Record<string, string | number>) => string) => string;
  href: string;
}
export interface ModuleNote {
  /** #5314: an open choice — a banner in place of the card; `stops` — the price waits for it: the estimate is not sent */
  hold?: ModuleHold & {
    stops: boolean;
    /** the estimate's one step while the price waits: «Выбрать профиль» */
    step: (t: (k: DictKey, p?: Record<string, string | number>) => string) => string;
    /** under «Сумма не посчитана»: what waits — in the module's words */
    unsummed: (t: (k: DictKey, p?: Record<string, string | number>) => string) => string;
  };
  /** unique within the module; testID `module-<key>-<id>` */
  id: string;
  labelKey: DictKey;
  hintKey: DictKey;
  /** #5555: what the two texts name — the line of the estimate, its numbers */
  params?: Record<string, string | number>;
  action?: ModuleAction;
  /** #5555: its way out stands in the check before the send and the signature too — it leads to the very line, the check's own button only to the estimate */
  inCheck?: true;
  /** #537: the way out done in place, one press (e.g. «Обновить цены»): no screen to go to. Instead of `action` when both are set */
  run?: ModuleNoteRun;
  /** #3557: said only in «Отправить», one line with its way out over the ways to send — it never holds the send (the rest wait for «Всё равно») */
  soft?: true;
}
/** #5555: an estimate as its pages are asked about: with its document, saved or not */
export type PagesOf = Pick<import("@/data/types").Estimate, "doc" | "customerId" | "propertyId"> & Partial<Pick<import("@/data/types").Estimate, "id" | "status" | "approval">>;
/** #5555: a copy of a photo cut for the client's page: `file` — the id it has or will have (db.files, kind «drawing»), `from` — the photo's, `owner` — the module's own id of
 *  what the photo is of; `px` of a photo `of` this size */
export interface PageCopy { file: string; from: string; owner: string; px: { x: number; y: number; w: number; h: number }; of: { w: number; h: number } }

/** #537: a module's note's button that changes what the module owns right where the note stands; the core says what came of it —
 *  `saidKey` in a toast with «Вернуть» (DS §15.2, rule 5), or `refusedKey` (nothing written) */
export interface ModuleNoteRun {
  /** testID `module-<key>-<id>` */
  id: string;
  labelKey: DictKey;
  icon: import("@/ui/primitives").IconKey;
  run: (store: ModuleEstimateStore) => { saidKey: DictKey; undo?: import("@/data/undo").GuardedUndo } | { refusedKey: DictKey };
}
/** #537: a press on a note's button — `run` in place (what to say and its «Вернуть»), else the `action`'s address; nothing — none */
export function pressNote(n: Pick<ModuleNote, "action" | "run">, store: ModuleEstimateStore): { go: string } | { say: DictKey; undo?: import("@/data/undo").GuardedUndo } | null {
  if (n.run) {
    const r = n.run.run(store);
    return "refusedKey" in r ? { say: r.refusedKey } : { say: r.saidKey, ...(r.undo ? { undo: r.undo } : {}) };
  }
  return n.action ? { go: n.action.href } : null;
}

/** #5461: a draft a module counted again by itself; the sums only when the estimate had a total before and has one now */
export interface Recounted {
  estimateId: string;
  /** the option shown first (the estimate's total) */
  cents?: { was: number; now: number };
  /** the other sums the client sees that changed too: another option's total, a line he may add (not in any total) */
  others?: { kind: "option" | "addon"; name: string; was: number; now: number }[];
}
/** #5461: the cost history read for a recount: the rows, and whether an item's were read at all (not read — the item's lines are not judged) */
export interface KnownCosts { rows: readonly import("@/data/types").CostHistoryEntry[]; read: (itemId: string) => boolean }
export const NOT_READ: KnownCosts = { rows: [], read: () => false };

/** what a module's load gets: the company's live rows of one of its own tables (deleted_at is null), page by page */
export interface ModuleRead {
  live(table: string, cols: string): Promise<Record<string, unknown>[]>;
  /** its rows by id (a table of snapshots: nothing there is taken out) */
  byId?(table: string, cols: string, ids: readonly string[]): Promise<Record<string, unknown>[]>;
  /** `source` of the lines (what a module wrote in them) of the estimates of the company's open jobs */
  sources?: readonly unknown[];
  /** this module's data as the phone has it: what never changes is not read again, and stays when only its own read failed */
  had?: unknown;
}

/**
 * A starter checklist template of a module (docs/specs/08 §2, §11.7 №12, §11.11; step 14 CH3b). The office adds it on
 * «Компания → Чек-листы» (the text in the app's language at that moment; then it is the company's own and is edited
 * there). Item ids are the module's fixed uuids: they tell that a company has the starter already (an archived one too)
 * and keep a visit's snapshot free of doubles. The template's own id is the company's (a new one).
 */
export interface StarterChecklist {
  /** unique within the module; testID `chk-starter-<module>-<key>` */
  key: string;
  nameKey: DictKey;
  items: { id: string; labelKey: DictKey; kind: "check" | "photo"; required: boolean; hintKey?: DictKey }[];
  everyVisit?: boolean;
  visitKinds?: ("inspection" | "work")[];
  /** 1..20: raise the company's minimum of photos (never lower) */
  minPhotosBefore?: number;
  minPhotosAfter?: number;
}

/**
 * A starter estimate template of a module (docs/specs/07 §12, E3c). The office adds it on «Шаблоны смет»: the template's
 * name in the app's language (only the team sees it), options, lines and note in the company's DOCUMENT language (they
 * reach the client, rule 7). No prices here (rule 9): a line names its catalog item by the item's properties (`match`,
 * as catalogMatch) and unit; found — the item's link and today's price, not found — price 0 and «проверьте цену».
 * Tax and deposit come from the company's settings; no discount. Then it is the company's own template.
 */
export interface StarterEstimate {
  /** unique within the module; testID `est-starter-<module>-<key>` */
  key: string;
  nameKey: DictKey;
  noteKey?: DictKey;
  /** 1..10 */
  options: {
    key: string;
    nameKey: DictKey;
    recommended?: boolean;
    /** 0..200; a line's key is unique within the template */
    lines: {
      key: string;
      nameKey: DictKey;
      group: "service" | "labor" | "material";
      /** the engine's decimal, e.g. "1", "2.5" */
      quantity: string;
      /** ≤ 20 characters; the catalog item must have the same unit */
      unit: string;
      /** the catalog item's properties (catalog_items.attributes) */
      match?: Record<string, string>;
      optional?: boolean;
    }[];
  }[];
}

/** #5517: a person changed the quantity of a module's line — the other lines of its thing that go with it, counted by the module. Asked in one window */
export interface LinkedQty {
  titleKey: DictKey;
  /** what the new quantity is, and that the module's own thing (the drawing) stays */
  noteKey: DictKey;
  params: Record<string, string | number>;
  change: { id: string; name: string; unit: string; from: string; to: string }[];
  /** a person's own numbers: said, never changed; `to` — what they would be (more than one: it depends) */
  byHand: { id: string; name: string; unit: string; from: string; to: string[] }[];
  /** the words the module wrote under the changed line and these, by the new number («9 × 10′ lengths» → «8 × …»); no `to` — none now */
  words: { id: string; from?: string; to?: string }[];
  /** what cannot be told: the numbers it may be */
  depends: { id: string; name: string; unit: string; from: string; to: string[] }[];
}

export interface ModuleDef {
  /** = company_modules.module_key: ^[a-z][a-z0-9_]{1,30}$ */
  key: string;
  /** #1265: a waiting op of this module written again from the phone's data `d` (an earlier change folded into it by
   *  coalesceKey was taken back): its payload now, or null — cannot (then that «Отменить» is too late) */
  rebuild?: (op: { kind: string; payload: Record<string, unknown> }, d: import("@/data/types").DB) => Record<string, unknown> | null;
  /** #812 (G-13): a change of mine still in the queue (stuck, waiting) laid over the data just read from the server — the module's own
   *  data (DB.moduleData[key]) with that change in it, as the phone shows it. A kind it does not lay over — the data as it is. The
   *  server is not asked: what goes there is the queue's op, unchanged */
  replay?: (data: unknown, op: { kind: string; payload: Record<string, unknown>; /** when the change was made (the queue's time) */ at?: string }) => unknown;
  /** #5505: the estimate as written from this module's `id` (a measurement) was refused — the server has another version, and it stays. The
   *  change that says «not in the estimate» again (the queue carries it: a restart or no network never loses it); null — cannot be said */
  behind?: (db: import("@/data/types").DB, id: string) => { kind: string; payload: Record<string, unknown>; apply: (d: import("@/data/types").DB) => import("@/data/types").DB; coalesceKey?: string; made?: string[] } | null;
  titleKey: DictKey;
  /** #3065: the module's own mark on «Компания → Модули» (not the «Настройки» gear); none — the gear */
  icon?: import("@/ui/primitives").IconKey;
  /** #3247: the module's short name — the title of its page and its row in «Модули»; none — `titleKey` */
  nameKey?: DictKey;
  hintKey: DictKey;
  trialDays: number;
  /** the add-on's price a month (founder О1); payment itself is the step «Оплаты» */
  priceCentsMonthly: number;
  /** the module's actions by place; a place with nothing for this screen / role returns []. `data` — the module's own
   *  DB.moduleData[key] (e.g. «Открыть замер» when the lead has one) */
  places?: Partial<Record<ModulePlace, (ctx: PlaceCtx, data: unknown) => ModuleAction[]>>;
  /** #3405: the directions of the business the module serves (preset keys, docs/specs/11-trade.md): at a lead and a visit of another
   *  direction its places are empty; none — every direction */
  trades?: readonly string[];
  /** sends the module's own changes (module.op); a module without it has no changes of its own yet */
  ops?: ModuleOpHandler;
  /**
   * the module's own screens, opened at /module/<key>/<screen> (src/app/module/[key]/[screen].tsx). Loaded on first
   * open (a function, so the registry and vitest never load screen code). Spec 33 П20.3.
   */
  screens?: Record<string, () => import("react").ComponentType>;
  /**
   * the screens that take the whole screen (a drawing canvas, its speed check): no bottom tabs on the phone, no side menu from
   * 820 (DS Б11, §12.10; #1426). The module's other screens (lists, cards, settings) keep the app's bottom tabs and side menu.
   */
  fullScreen?: readonly string[];
  /**
   * #3615: the demo company (no server) starts with this module switched on — no term, as the demo's «Подключить» does — and
   * with the module's own example in its data (`example`: the module's DB.moduleData[key], e.g. one measurement of a demo
   * client). The core never knows what is in it. The e2e runner can ask for the demo without the examples (a spec that counts
   * its own records) or without the modules at all: `MODULE_DEMO_KEY`.
   * `catalog` (#4533): the module's items in the demo's price list, as a new company makes them (with the example, after it;
   * an item already there by id stays as it is).
   */
  demo?: { example?: (db: import("@/data/types").DB) => unknown; catalog?: (db: import("@/data/types").DB) => import("@/data/types").CatalogItem[] };
  /**
   * reads the module's own tables into DB.moduleData[key] (spec 33 П21.2 №4). Called when the company has the module's
   * row (switched on once — after the trial drafts still open, founder О2). A failed read keeps what the phone had.
   */
  load?: (read: ModuleRead) => Promise<unknown>;
  /**
   * a lead was made from a module's thing (S1b «Сделать заявкой»: /lead/new?module=<key>&ref=<id>): the module links its
   * thing to the lead through the store it is given (moduleOp). The lead form is the core's, unchanged (spec 14).
   */
  leadCreated?: (x: { ref: string; leadId: string }, store: ModuleStore) => import("@/data/undo").GuardedUndo | null | undefined;
  /**
   * #5555: the pages the module puts in the client's estimate, as they should be for this document — asked by the store at every save (never of a sent or a signed one: that
   * is not saved). The same document back — nothing to change. `on`: false — the module may not be used now (switched off, not paid): nothing new is made, only a page that is
   * no more true goes. Pure; `e.doc` is there.
   */
  estimatePages?: (db: import("@/data/types").DB, e: PagesOf, on: boolean) => import("@/data/types").EstimateDoc;
  /** #5555: there is a drawing the client may be shown, how it is shown now and whether a photo fits it; null — nothing to choose */
  drawingPage?: (db: import("@/data/types").DB, e: PagesOf) => { choice: import("@/features/estimate/drawingPage").DrawingPage; fits: boolean; /** the photo it would stand on */ cut: PageCopy | null } | null;
  /** #5555: the cut photos the estimate's pages name — whoever has the document makes those that are not there yet (features/PageCopies.tsx) */
  pageCopies?: (db: import("@/data/types").DB, e: PagesOf) => PageCopy[];
  /** the photo of a page is of the house of this estimate: another one is not shown to its client (the server asks the same of `/p/`). Asked of a sent estimate too, the module on or off */
  pagePhotoFits?: (db: import("@/data/types").DB, e: Pick<import("@/data/types").Estimate, "customerId" | "propertyId">, f: import("@/data/types").FileItem) => boolean;
  /** …and gives them back made */
  keepPageCopy?: (store: ModuleStore, copy: PageCopy, uri: string) => void;
  /** its words on an open (draft / sent) estimate; `data` — DB.moduleData[key]. Pure: called on every render */
  estimateNotes?: (e: import("@/data/types").Estimate, db: import("@/data/types").DB, data: unknown) => ModuleNote[];
  /**
   * #5461: the drafts whose lines the module would count otherwise now (its rule or the company's settings changed) are counted again and saved,
   * one save each; what was typed by hand stays. `skip` — estimates not to touch (edits of them wait on this phone). Drafts only. What was written; [] — nothing.
   */
  recountDraft?: (store: ModuleEstimateStore & { role: import("@/data/types").Role }, skip: (estimateId: string) => boolean, known?: KnownCosts) => Recounted[];
  /** #5461: the items whose cost history `recountDraft` has to know first (a line of an older build does not say whose its cost is) */
  recountAsks?: (db: import("@/data/types").DB) => string[];
  /** #5482: the item's cost is for certain a supplier's list price, without the tax: picking a supplier never asks whether the tax is in it */
  costIsNet?: (it: import("@/data/types").CatalogItem) => boolean;
  /**
   * #5569: the line's item of the price list changed while the estimate is open (`was` — the item before): the module's line with the cost and the price of
   * now; what was typed by hand stays. null — nothing to take. Pure.
   */
  catalogLine?: (db: import("@/data/types").DB, line: import("@octo/estimating-engine").CustomLine, was: import("@/features/estimate/fromCatalogNow").ItemMoney) => import("@octo/estimating-engine").CustomLine | null;
  /** #5517: the option's lines as they are now, the line changed and its quantity before; null — nothing to ask */
  linkedQty?: (db: import("@/data/types").DB, lines: readonly import("@octo/estimating-engine").CustomLine[], lineId: string, was: string) => LinkedQty | null;
  /**
   * S11g (docs/specs/37 §3): what this trade adds to a job's supplier order — parts bought but not on the client's
   * estimate, its own quantities. A line for an item the core also has REPLACES the core's; `packed` — already in packs.
   * Pure; `data` — DB.moduleData[key]. The core makes the order; the module never knows the supplier.
   */
  /** #5314: a choice still open in the job's data — no order is made until it is made, and the order says so with the way to choose */
  purchaseHold?: (job: import("@/data/types").Job, db: import("@/data/types").DB) => ModuleHold | null;
  /** #5314: the job's estimate as the order reads it — its lines written while a choice was open, as chosen since; else the same one */
  purchaseEstimate?: (job: import("@/data/types").Job, db: import("@/data/types").DB, e: import("@/data/types").Estimate) => import("@/data/types").Estimate;
  purchaseLines?: (job: import("@/data/types").Job, db: import("@/data/types").DB, data: unknown) => import("@/features/purchaseOrders").ModulePurchaseLine[];
  /**
   * #4471 (#4461 А, решение руководителя смены 41): the lead's one step in «Сейчас» that comes from the module's thing — «Сделать смету» /
   * «Обновить смету» from a measurement (DS §12.2а п.1: a step, never «open»). The core's `leadStepOf` asks it; the core never knows
   * what the thing is. Pure; `data` — DB.moduleData[key]; null — the module has nothing for this lead. `reasonKey` (#4493) — the
   * module's «why» under the step («Замер готов — сметы по нему ещё нет», «Замер изменился после сметы»): `update` always says why.
   */
  /**
   * #5509: the module's things an estimate is made of (their ids; none — not of this module's). The core compares two estimates by it — a draft
   * of another thing than what went out is no forgotten second draft (`leadDraftOf`) — and never knows what the thing is. Pure.
   */
  estimateThings?: (e: Pick<import("@/data/types").Estimate, "doc">) => string[];
  /** #5432: the module has a measurement of this lead / at one of these addresses — the core does not delete them (spec 38 §4.3). Pure */
  measured?: (of: { leadId?: string; propertyIds?: readonly string[] }, data: unknown) => boolean;
  leadStep?: (lead: { id: string; propertyId?: string }, db: import("@/data/types").DB, data: unknown) => ModuleLeadStep | null;
  /**
   * #4338: pages the module adds at the end of the client's INVOICE (the «Materials» appendix: what goes on the house — words only, no
   * prices): the same shape as an estimate's attached pages (features/docPages; the core prints them as it prints those). Pure; `data` —
   * DB.moduleData[key]; `lang` — the CLIENT's language (rule 7). The core never knows what is in them; none — no pages. (The estimate's
   * own pages travel inside the estimate's document — the page /p/ has no phone data — the module writes them when it makes the estimate.)
   */
  docPages?: (x: { kind: "invoice"; job: import("@/data/types").Job; lang: import("@/i18n/translate").DocLang; invoiceKind?: string }, db: import("@/data/types").DB, data: unknown) => import("@/features/docPages").DocAttachPage[];
  /**
   * #2227: the module's word for an item's variant property it uses (a module: «color» → «Color»), in the language asked —
   * the supplier order names it («Color code not set»). Undefined — not the module's property
   */
  /** #5457: the name to show for a price-list item the module named itself and has renamed since; none — the item's own. Words only */
  itemName?: (item: import("@/data/types").CatalogItem) => string | undefined;
  /** #5457: every name the module has called the part this item is (old and new, every language) — records keep the text they were written
   *  with (features/itemName.ts compares by them). Pure; none — not a part of the module's */
  formerNames?: (item: import("@/data/types").CatalogItem) => readonly string[];
  /** #5457: the words that tell this item from another that reads the same, by property, in the order they are added. Pure */
  apart?: (item: import("@/data/types").CatalogItem, t: (k: import("@/i18n").DictKey, params?: Record<string, string | number>) => string) => Record<string, string>;
  variantWord?: (attr: string, t: (k: import("@/i18n").DictKey) => string) => string | undefined;
  /** #5146, #5288: the line's cost is one an older build of the module made up from its sample price, not a known one. Pure */
  madeUpCost?: (catalog: readonly import("@/data/types").CatalogItem[], line: import("@octo/estimating-engine").CustomLine) => boolean;
  /** starter checklist templates the office may add (optional; a module without them adds none) */
  checklistTemplates?: StarterChecklist[];
  /** starter estimate templates the office may add (optional; docs/specs/07 §12) */
  estimateTemplates?: StarterEstimate[];
  /**
   * which price-list item a starter's line means FOR THIS COMPANY (#1336): the line's `match` made narrower by the company's own defaults
   * (a trade's own stock: the properties a new item of the company is made with, the same ones its estimate lines ask for). `settings` — the
   * company's module settings (CompanyModule.settings). Pure; without it the line's own `match` is all there is.
   */
  starterWant?: (settings: unknown, match: Record<string, string>) => Record<string, string>;
  /** the text of «not saved: the trial is over» (a refused batch of this module's changes, spec 33 П21.1); params {count} */
  rejectedKey?: DictKey;
}

/** off — not switched on; trial — in the trial; paid — paid; unlimited — switched on, no term (the developer's company,
 *  the demo; #2410 — not a payment); expired — switched on, trial over, not paid */
export type ModuleAccess = "off" | "trial" | "paid" | "unlimited" | "expired";
/** usable now: the module's places show and its data is saved (= app.module_active on the server) */
export const moduleUsable = (a: ModuleAccess | undefined): boolean => a === "trial" || a === "paid" || a === "unlimited";
export interface ModuleState {
  access: ModuleAccess;
  /** whole days of the trial left (trial only; the last day counts as 1) */
  daysLeft?: number;
  /** the trial was started once: «Подключить» is then a payment, not a new trial */
  trialUsed: boolean;
}

const DAY = 86_400_000;
const at = (iso?: string) => (iso ? Date.parse(iso) : NaN);

export function moduleState(cm: CompanyModule | undefined, now = Date.now()): ModuleState {
  const trialEnds = at(cm?.trialEndsAt);
  const trialUsed = Number.isFinite(trialEnds);
  if (!cm?.enabled) return { access: "off", trialUsed };
  if (cm.unlimited) return { access: "unlimited", trialUsed };
  if (at(cm.paidUntil) > now) return { access: "paid", trialUsed };
  if (trialEnds > now) return { access: "trial", daysLeft: Math.max(1, Math.ceil((trialEnds - now) / DAY)), trialUsed };
  return { access: "expired", trialUsed };
}

/** usable now: the module's places show and its data is saved (= app.module_active on the server) */
export const moduleActive = (company: Pick<Company, "modules"> | null | undefined, key: string, now = Date.now()): boolean => {
  return moduleUsable(moduleState(company?.modules?.[key], now).access);
};

/** what the phone shows right after «Подключить», before the server answers (the server's date wins on the next read).
 *  Without a term (#2410: the demo, the developer's company) the phone starts no trial of its own */
export function enabledLocally(cm: CompanyModule | undefined, def: Pick<ModuleDef, "trialDays"> | undefined, now = Date.now(), opts?: { unlimited?: boolean }): CompanyModule {
  if (opts?.unlimited) return { settings: {}, rowVersion: 0, ...cm, enabled: true, unlimited: true };
  const trialEndsAt = cm?.trialEndsAt ?? new Date(now + (def?.trialDays ?? 7) * DAY).toISOString();
  return { settings: {}, rowVersion: 0, ...cm, enabled: true, trialEndsAt };
}

/** #2410: every module of the company without a term (the demo; the developer's company) — the rows otherwise as they are.
 *  A row that says `unlimited: false` keeps its term: the app never writes it; the demo's e2e checks of «the trial is over»
 *  (the server has no such row: the flag is the company's) */
export function withoutTerm(modules: Record<string, CompanyModule> | undefined): Record<string, CompanyModule> | undefined {
  if (!modules) return modules;
  const out: Record<string, CompanyModule> = {};
  for (const [k, m] of Object.entries(modules)) out[k] = m.unlimited !== undefined ? m : { ...m, unlimited: true };
  return out;
}

/** rows of public.company_modules → Company.modules; a broken row is left out (the developer's company: withoutTerm, #2410) */
export function companyModulesFromRows(rows: readonly Record<string, unknown>[]): Record<string, CompanyModule> {
  const out: Record<string, CompanyModule> = {};
  for (const r of rows) {
    const key = r.module_key;
    if (typeof key !== "string" || !/^[a-z][a-z0-9_]{1,30}$/.test(key) || typeof r.enabled !== "boolean") continue;
    const settings = r.settings && typeof r.settings === "object" && !Array.isArray(r.settings) ? (r.settings as Record<string, unknown>) : {};
    out[key] = {
      enabled: r.enabled,
      ...(typeof r.trial_ends_at === "string" ? { trialEndsAt: r.trial_ends_at } : {}),
      ...(typeof r.paid_until === "string" ? { paidUntil: r.paid_until } : {}),
      settings,
      rowVersion: typeof r.row_version === "number" ? r.row_version : 0,
    };
  }
  return out;
}

/* ---------- the list of modules ---------- */
const defs = new Map<string, ModuleDef>();

export function registerModule(def: ModuleDef): void {
  if (!/^[a-z][a-z0-9_]{1,30}$/.test(def.key)) throw new Error(`module key ${def.key}: ^[a-z][a-z0-9_]{1,30}$`);
  // starter items: lowercase uuids (the server's app.valid_checklist_items), unique across the module's starters
  const ids = (def.checklistTemplates ?? []).flatMap((t) => t.items.map((i) => i.id));
  const bad = ids.find((id) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id));
  if (bad !== undefined || new Set(ids).size !== ids.length) throw new Error(`module ${def.key}: starter item ids — unique lowercase uuids`);
  const starters = def.checklistTemplates ?? [];
  if (starters.some((t) => t.items.length < 1 || t.items.length > 100) || new Set(starters.map((t) => t.key)).size !== starters.length)
    throw new Error(`module ${def.key}: a starter has 1..100 items and its own key`);
  const est = def.estimateTemplates ?? [];
  const qty = /^([0-9]{1,12}([.][0-9]{1,12})?|[.][0-9]{1,12})$/;
  if (
    new Set(est.map((t) => t.key)).size !== est.length ||
    est.some((t) => {
      const lines = t.options.flatMap((o) => o.lines);
      return (
        t.options.length < 1 || t.options.length > 10 || t.options.some((o) => o.lines.length > 200) ||
        new Set(t.options.map((o) => o.key)).size !== t.options.length || new Set(lines.map((l) => l.key)).size !== lines.length ||
        lines.some((l) => !qty.test(l.quantity) || !l.unit || Array.from(l.unit).length > 20)
      );
    })
  )
    throw new Error(`module ${def.key}: a starter estimate has its own key, 1..10 options, ≤ 200 lines, own line keys, a decimal quantity, a unit ≤ 20`);
  defs.set(def.key, def);
}
export const moduleDef = (key: string): ModuleDef | undefined => defs.get(key);
/** every module the app has, in a stable order (by key) */
export const allModules = (): ModuleDef[] => [...defs.values()].sort((a, b) => a.key.localeCompare(b.key));
/** the company's usable modules */
export const activeModules = (company: Pick<Company, "modules"> | null | undefined, now = Date.now()): ModuleDef[] =>
  allModules().filter((d) => moduleActive(company, d.key, now));

/** the actions the company's usable modules add to a place (a module not active adds nothing — founder О2) */
/**
 * #3247 (spec 71 §4.4): the rows of a module's own page «Компания → Модули → <module>», grouped by `groupKey` in their first order.
 * A module that has no `page` place yet shows its `settings` rows (its old «Разделы модуля») in one group — nothing gets lost.
 */
export function modulePageGroups(d: ModuleDef, ctx: PlaceCtx, data: unknown, fallbackGroup: DictKey): { key: DictKey; rows: ModuleAction[] }[] {
  const rows = (d.places?.page ?? d.places?.settings)?.(ctx, data) ?? [];
  const keys = [...new Set(rows.map((a) => a.groupKey ?? fallbackGroup))];
  return keys.map((key) => ({ key, rows: rows.filter((a) => (a.groupKey ?? fallbackGroup) === key) }));
}

export function placeActions(place: ModulePlace, company: Pick<Company, "modules"> | null | undefined, ctx: PlaceCtx, now = Date.now(), moduleData?: Record<string, unknown>): (ModuleAction & { module: string })[] {
  const byTrade = (TRADE_PLACES as readonly ModulePlace[]).includes(place);
  // #4442: a usable module — all its actions; its trial over — only those that open what is there (`opens`, read-only, О2);
  // switched off by the director — nothing (as before)
  return allModules()
    .map((d) => ({ d, access: moduleState(company?.modules?.[d.key], now).access }))
    .filter(({ d, access }) => (moduleUsable(access) || access === "expired") && (!byTrade || servesTrade(d.trades, ctx.trade)))
    .flatMap(({ d, access }) =>
      (d.places?.[place]?.(ctx, moduleData?.[d.key]) ?? []).filter((a) => moduleUsable(access) || a.opens).map((a) => ({ ...a, module: d.key })),
    );
}

/**
 * The modules' tabs: every SWITCHED-ON module's, usable or not (founder 18.11.2026: «вместо [модуля] появилась вкладка
 * „План“» — the trial ran out and the tab went silently). A module whose trial is over keeps its tab; its screen says
 * «Пробный период закончился» and why (nothing is saved, drafts open). Switched off — no tab, «План» is back. id `module-<key>-<id>`.
 */
export function moduleTabs(company: Pick<Company, "modules"> | null | undefined, role: import("@/data/types").Role, now = Date.now()) {
  return allModules()
    .filter((d) => moduleState(company?.modules?.[d.key], now).access !== "off")
    .flatMap((d) => (d.places?.tab?.({ role }, undefined) ?? []).map((a) => ({ ...a, module: d.key, tabId: `module-${d.key}-${a.id}` })));
}

const allNotes = (db: import("@/data/types").DB, e: import("@/data/types").Estimate, now: number): (ModuleNote & { module: string })[] =>
  e.status !== "draft" && e.status !== "sent" ? [] : activeModules(db.company, now).flatMap((d) => (d.estimateNotes?.(e, db, db.moduleData?.[d.key]) ?? []).map((n) => ({ ...n, module: d.key })));
/** the soft words (`ModuleNote.soft`): said in the send sheet, hold nothing */
export const softNotes = (db: import("@/data/types").DB, e: import("@/data/types").Estimate, now = Date.now()) => allNotes(db, e, now).filter((n) => n.soft);
/** the usable modules' words on an estimate; only an open one (draft / sent) — a signed one is a copy, more is a change order */
export function estimateNotes(db: import("@/data/types").DB, e: import("@/data/types").Estimate, now = Date.now()): (ModuleNote & { module: string })[] {
  return allNotes(db, e, now).filter((n) => !n.soft);
}

/* ---------- #5555: the client's page with a module's drawing ---------- */
/** the document with the modules' pages as they should be now; the same object when nothing changes */
export function withModulePages(db: import("@/data/types").DB, e: PagesOf, now = Date.now()): import("@/data/types").EstimateDoc {
  let doc = e.doc!;
  for (const d of allModules()) doc = d.estimatePages?.(db, { ...e, doc }, moduleActive(db.company, d.key, now)) ?? doc;
  return doc;
}
export function drawingPageChoice(db: import("@/data/types").DB, e: PagesOf, now = Date.now()) {
  for (const d of activeModules(db.company, now)) { const c = d.drawingPage?.(db, e); if (c) return c; }
  return null;
}
export const pagePhotoFits = (db: import("@/data/types").DB, e: Pick<import("@/data/types").Estimate, "customerId" | "propertyId">, f: import("@/data/types").FileItem): boolean => allModules().some((d) => !!d.pagePhotoFits?.(db, e, f));
export const pageCopiesOf = (db: import("@/data/types").DB, e: PagesOf, now = Date.now()): { copy: PageCopy; keep: (store: ModuleStore, uri: string) => void }[] =>
  activeModules(db.company, now).flatMap((d) => (d.pageCopies?.(db, e) ?? []).map((copy) => ({ copy, keep: (store: ModuleStore, uri: string) => d.keepPageCopy?.(store, copy, uri) })));

const named = new WeakMap<import("@/data/types").CatalogItem, import("@/data/types").CatalogItem>();
/** #5457: the price list as it is shown — a module's renamed items under their new names (nothing stored changes until a person saves one).
 *  Every module, usable or not: the words are no truer after its trial. The same list back when nothing is renamed */
const stored = new WeakMap<object, string>();
/** the name an item is stored under when it is shown under a module's new one (`withModuleNames`) */
export const storedName = (it: import("@/data/types").CatalogItem): string | undefined => stored.get(it);
export function withModuleNames(catalog: import("@/data/types").CatalogItem[]): import("@/data/types").CatalogItem[] {
  let changed = false;
  const out = catalog.map((it) => {
    let x = named.get(it);
    if (!x) {
      const name = allModules().reduce<string | undefined>((n, d) => n ?? d.itemName?.(it), undefined);
      x = name === undefined ? it : { ...it, name };
      if (x !== it) stored.set(x, it.name);
      named.set(it, x);
    }
    changed ||= x !== it;
    return x;
  });
  return changed ? out : catalog;
}

/** #5461: the usable modules' drafts counted again. The store here is the render's: after one module has written, the next waits for the next time */
export function recountDrafts(store: ModuleEstimateStore & { role: import("@/data/types").Role }, skip: (estimateId: string) => boolean, known: KnownCosts = NOT_READ, now = Date.now()): Recounted[] {
  for (const d of activeModules(store.db.company, now)) {
    const r = d.recountDraft?.(store, skip, known) ?? [];
    if (r.length) return r;
  }
  return [];
}

export const recountAsks = (db: import("@/data/types").DB, now = Date.now()): string[] => [...new Set(activeModules(db.company, now).flatMap((d) => d.recountAsks?.(db) ?? []))];

/** #2227: the word of a variant property from the modules that know it, else the property's own name */
export function variantWordOf(db: import("@/data/types").DB, attr: string, t: (k: import("@/i18n").DictKey) => string, now = Date.now()): string {
  for (const d of activeModules(db.company, now)) {
    const w = d.variantWord?.(attr, t);
    if (w) return w;
  }
  return attr;
}

/** #5517: the usable module's lines that go with this one; only in an estimate nobody was sent (a sent or signed one is as it went) */
export function linkedQtyOf(db: import("@/data/types").DB, e: Pick<import("@/data/types").Estimate, "status"> | undefined, lines: readonly import("@octo/estimating-engine").CustomLine[], lineId: string, was: string, now = Date.now()): LinkedQty | null {
  if (e && e.status !== "draft") return null;
  const module = (lines.find((l) => l.id === lineId)?.source as { module?: unknown } | undefined)?.module;
  return activeModules(db.company, now).find((d) => d.key === module)?.linkedQty?.(db, lines, lineId, was) ?? null;
}

/** #5482: a module says the item's cost is a supplier's list price, without the tax (`ModuleDef.costIsNet`) */
export const costIsNet = (it: import("@/data/types").CatalogItem): boolean => allModules().some((d) => !!d.costIsNet?.(it));

/** #5569: a module's line beside its changed item: the module's answer; undefined — not a module's line (the core's rule). Every module, usable or not:
 *  whose the line is does not change with a trial */
export function catalogLineOf(db: import("@/data/types").DB, line: import("@octo/estimating-engine").CustomLine, was: import("@/features/estimate/fromCatalogNow").ItemMoney): import("@octo/estimating-engine").CustomLine | null | undefined {
  const module = (line.source as { module?: unknown } | undefined)?.module;
  if (module === undefined) return undefined;
  return allModules().find((d) => d.key === module)?.catalogLine?.(db, line, was) ?? null;
}

/** #5288: a module made this line's cost up (ModuleDef.madeUpCost). Every module, usable or not: the cost is no truer after its trial */
export const madeUpCostOf = (catalog: readonly import("@/data/types").CatalogItem[], line: import("@octo/estimating-engine").CustomLine): boolean =>
  allModules().some((d) => d.madeUpCost?.(catalog, line) ?? false);

/** #5509: the things of every module this estimate is made of — usable or not: what it was made of does not change with a trial */
export const estimateThingsOf = (e: Pick<import("@/data/types").Estimate, "doc">): string[] =>
  allModules().flatMap((d) => (d.estimateThings?.(e) ?? []).map((id) => `${d.key}:${id}`));

/** #4471: the lead's step from a module — the first active module that has one; a module that fails gives none (as purchaseLines) */
export function moduleLeadStep(db: import("@/data/types").DB, leadId: string, now = Date.now()): (ModuleLeadStep & { module: string }) | null {
  const lead = db.leads.find((l) => l.id === leadId);
  if (!lead) return null;
  for (const d of activeModules(db.company, now)) {
    try {
      const s = d.leadStep?.({ id: lead.id, ...(lead.propertyId ? { propertyId: lead.propertyId } : {}) }, db, db.moduleData?.[d.key]);
      if (s) return { ...s, module: d.key };
    } catch {
      // a module that fails adds nothing: the lead keeps the core's own step
    }
  }
  return null;
}

/** #5432: any module has a measurement of it — asked of a switched-off module too: what it has on the phone still counts on the server */
export const moduleMeasured = (db: import("@/data/types").DB, of: { leadId?: string; propertyIds?: readonly string[] }): boolean =>
  allModules().some((d) => !!d.measured && d.measured(of, db.moduleData?.[d.key]));

/** S11g: the lines every active module adds to a job's supplier order (a module that fails adds none) */
export function modulePurchaseLines(db: import("@/data/types").DB, jobId: string, now = Date.now()): import("@/features/purchaseOrders").ModulePurchaseLine[] {
  const job = db.jobs.find((j) => j.id === jobId);
  if (!job) return [];
  return activeModules(db.company, now).flatMap((d) => {
    try {
      return d.purchaseLines?.(job, db, db.moduleData?.[d.key]) ?? [];
    } catch {
      return [];
    }
  });
}

/** #5314: the data the job's order is made from: its estimate read by every active module (`purchaseEstimate`; one that fails changes nothing) */
export function withPurchaseEstimate(db: import("@/data/types").DB, jobId: string, now = Date.now()): import("@/data/types").DB {
  const job = db.jobs.find((j) => j.id === jobId);
  const e0 = job?.estimateId ? db.estimates.find((e) => e.id === job.estimateId) : undefined;
  if (!job || !e0) return db;
  let e = e0;
  for (const d of activeModules(db.company, now)) {
    try {
      e = d.purchaseEstimate?.(job, db, e) ?? e;
    } catch {
      // as purchaseLines
    }
  }
  return e === e0 ? db : { ...db, estimates: db.estimates.map((x) => (x === e0 ? e : x)) };
}

/** #5314: what holds a job's supplier order — the first active module that says it (one that fails says nothing) */
export function modulePurchaseHold(db: import("@/data/types").DB, jobId: string, now = Date.now()): (ModuleHold & { module: string }) | null {
  const job = db.jobs.find((j) => j.id === jobId);
  if (!job) return null;
  for (const d of activeModules(db.company, now)) {
    try {
      const h = d.purchaseHold?.(job, db);
      if (h) return { ...h, module: d.key };
    } catch {
      // as purchaseLines
    }
  }
  return null;
}

/**
 * #5318: the module's part of the job's order can be told now. No — a module that failed, whose data is not on the phone (`cloud`), or
 * that is not usable but has parts for this job (its trial ended): what is missing then is not «not needed any more», and a draft made
 * with it stays as it is.
 */
export function modulePurchaseKnown(db: import("@/data/types").DB, jobId: string, cloud: boolean, now = Date.now()): boolean {
  const job = db.jobs.find((j) => j.id === jobId);
  if (!job) return false;
  return allModules().every((d) => {
    if (!d.purchaseLines || !db.company?.modules?.[d.key]) return true;
    const data = db.moduleData?.[d.key];
    try {
      // first: without its data a module that is off says «no parts» as well
      if (cloud && d.load && data === undefined) return false;
      if (!moduleActive(db.company, d.key, now)) return !d.purchaseLines(job, db, data).length;
      d.purchaseLines(job, db, data);
      return true;
    } catch {
      return false;
    }
  });
}

/**
 * every loading module's data the company has (spec 33 П21): modules with a load and a row in company_modules. A read
 * that fails leaves its key out — keepModuleData then keeps the phone's copy.
 */
export async function loadModuleData(modules: Record<string, CompanyModule>, read: Omit<ModuleRead, "had">, had?: Readonly<Record<string, unknown>>): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  await Promise.all(
    allModules()
      .filter((d) => d.load && modules[d.key])
      .map(async (d) => {
        try {
          out[d.key] = await d.load!({ ...read, ...(had?.[d.key] !== undefined ? { had: had[d.key] } : {}) });
        } catch {
          /* kept from the phone (keepModuleData) */
        }
      }),
  );
  return out;
}
/**
 * a fresh read without a module's data (its read failed) keeps the phone's copy of it. #808 (spec 85): so does a module whose
 * changes wait on the phone for it to be usable again (`parked`, data/outboxParked.ts) — even if the read has its data:
 * nobody could write it on the server meanwhile, and the phone's copy holds what waits
 */
export function keepModuleData<T extends { moduleData?: Record<string, unknown>; company?: Pick<Company, "modules"> | null }>(next: T, prev: { moduleData?: Record<string, unknown> } | null | undefined, parked?: ReadonlySet<string>): T {
  const had = prev?.moduleData ?? {};
  const keep = Object.keys(had).filter((k) => (parked?.has(k) || (!(k in (next.moduleData ?? {})) && next.company?.modules?.[k])) && moduleDef(k)?.load);
  if (!keep.length) return next;
  return { ...next, moduleData: { ...next.moduleData, ...Object.fromEntries(keep.map((k) => [k, had[k]])) } };
}

/** the module's screen takes the whole screen (ModuleDef.fullScreen): the route hides the bottom tabs and the side menu */
export const moduleFullScreen = (key: string | undefined, screen: string | undefined): boolean =>
  !!key && !!screen && !!defs.get(key)?.fullScreen?.includes(screen);
/** a module's screen by its address parts; unknown module or screen → undefined */
export const moduleScreen = (key: string | undefined, screen: string | undefined): (() => import("react").ComponentType) | undefined =>
  // #2043: only its own screens — «constructor», «toString», «__proto__» are not screens (they came from Object.prototype)
  key && screen && defs.get(key)?.screens && Object.hasOwn(defs.get(key)!.screens!, screen) ? defs.get(key)!.screens![screen] : undefined;
export const moduleHref = (key: string, screen: string) => `/module/${key}/${screen}`;

/**
 * #5562: one level up of a module's own screen, so its «‹» always says where it goes (nav/hierarchy.ts). The module's tab is a root
 * (none); its settings and prices (`places.settings`) sit under the module's page «Компания → Модули»; a section
 * «settings-…» under the settings; anything else under the tab.
 */
export function moduleUp(key: string, screen: string): { href: string; labelKey: DictKey } | undefined {
  const d = defs.get(key);
  const tab = d?.places?.tab?.({ role: "director" }, undefined)?.[0];
  if (!d || tab?.href === moduleHref(key, screen)) return undefined;
  const settings = d.places?.settings?.({ role: "director" }, undefined) ?? [];
  if (settings.some((a) => a.href === moduleHref(key, screen))) return { href: `/company/modules/${key}`, labelKey: d.nameKey ?? d.titleKey };
  const root = screen.startsWith("settings-") ? settings.find((a) => a.href === moduleHref(key, "settings")) : tab;
  return root?.href && root.labelKey ? { href: root.href, labelKey: root.labelKey } : undefined;
}

/**
 * The e2e runner's mark (e2e/run.cjs, #3615): `"example-off"` — the demo's modules on, without their examples (a module spec
 * counts the drawings it makes); `"off"` — no module switched on (a spec written before the demo had them: the nav, the
 * modules page as a new company sees it); `"on"` — as the site shows it. No mark — the demo as the founder and the site see it
 * (in the unit tests no mark is "off").
 */
export const MODULE_DEMO_KEY = "octo.e2e.moduleDemo.v1";
const demoMark = (): string | null => {
  try {
    const m = typeof localStorage !== "undefined" ? localStorage.getItem(MODULE_DEMO_KEY) : null;
    if (m) return m;
  } catch {
    /* no storage: as no mark */
  }
  // the unit tests (vitest) build the demo as the tests written before it had modules did; a test of the demo itself says "on"
  return typeof process !== "undefined" && process.env?.VITEST ? "off" : null;
};

/**
 * #3615: the demo as a module wants it (ModuleDef.demo): every such module switched on without a term (as the demo's own
 * «Подключить», store.enableModule) and its example put in its data. A company that already has the module's record keeps it.
 * `mark` — the e2e runner's (`MODULE_DEMO_KEY`).
 */
export function withModuleDemos(db: import("@/data/types").DB, mark: string | null = demoMark()): import("@/data/types").DB {
  if (!db.company || mark === "off") return db;
  const examples = mark !== "example-off";
  let out = db;
  for (const def of allModules()) {
    if (!def.demo) continue;
    const c = out.company!;
    const cur = c.modules?.[def.key];
    const on = cur ?? { ...enabledLocally(undefined, def, Date.now(), { unlimited: true }), rowVersion: 1 };
    out = { ...out, company: { ...c, modules: { ...c.modules, [def.key]: on } } };
    if (examples && def.demo.example && !(out.moduleData && def.key in out.moduleData))
      out = { ...out, moduleData: { ...out.moduleData, [def.key]: def.demo.example(out) } };
    if (examples && def.demo.catalog) {
      const have = new Set(out.catalog.map((it) => it.id));
      const add = def.demo.catalog(out).filter((it) => !have.has(it.id));
      if (add.length) out = { ...out, catalog: [...out.catalog, ...add] };
    }
  }
  return out;
}

type Ctx = { keys(): string[]; (id: string): { default?: ModuleDef } };
/** registers every `<key>/module.ts` a context gives (Metro: require.context below; tests: a stand-in) */
export function discoverModules(ctx: Ctx): void {
  for (const k of ctx.keys()) {
    const def = ctx(k).default;
    if (def) registerModule(def);
  }
}
declare global {
  // Metro's require.context (expo/metro-config: unstable_allowRequireContext)
  interface NodeRequire {
    context?: (dir: string, deep: boolean, filter: RegExp) => Ctx;
  }
}
// Metro (app, web) — every src/modules/<key>/module.ts. Not in vitest: there `require` is absent or has no `context`.
if (typeof require === "function" && typeof require.context === "function") discoverModules(require.context("./", true, /^\.\/[a-z][a-z0-9_]*\/module\.ts$/));
