import { useConflictFmt, useVersionChoice } from "@/features/EstimateConflictSheet";
import { changedTitle } from "@/features/estimateConflict";
import { useWatchEstimate } from "@/features/useWatchEstimate";
import { hidesPrices, officeEstimate } from "@/features/techPrices";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from "react";
import { canSeeClientLinkOf } from "@/features/estimateSign";
import { Keyboard, Linking, Platform, View } from "react-native";
import { telHref } from "@/features/contactLinks";
import { router, type Href, useIsFocused, useLocalSearchParams, useNavigation } from "expo-router";
import { haptics } from "@/ui/haptics";
import { component, layout, motion, radius, rhythm, space, spaceHalf, size } from "@octo/design-tokens";
import { LINE_GROUPS, activeLines, countedSections, discountBps, ppmToPctText, sectionSubtotals, sumCents, taxRatePpm, type TaxSettings, type EstimateSection, type CustomLine, type CustomOption, type DepositSetting, type Discount, type LineGroup } from "@octo/estimating-engine";
import { useStore, type LeadEstimatePlan } from "@/data/store";
import { canCopyRejectedEstimate, canMakeEstimateAt, canSeeEstimate, keepCosts, seeCosts as seesCosts } from "@/features/access";
import type { CatalogItem, Estimate, EstimateBase, EstimateClientAt, EstimateClientOpened, EstimateDoc, EstimateTemplate } from "@/data/types";
import { appendTemplate, canEditEstimateTemplates, clearedCosts, editedTemplate, fromTemplate, removeAppended, pickableTemplates, templateForEdit, templateFromCents } from "@/features/estimateTemplate";
import { useI18n, type DictKey } from "@/i18n";
import { lineOpen, unsummed, zeroQty, MAX_OPTIONS, linesFromCatalog, newLine, cloneOption, nextOptionName, recommend, withoutOption, putOptionBack, firstNoCostLine, titleToSave, exemptDoc, hasContent, lineMarks, newDoc, optionTotals, shownQty, uid } from "@/features/estimateDoc";
import { LineMarks } from "@/features/LineMarks";
import { ClientPicker, itemPrice, kindLabel } from "@/features/estimatePickers";
import { hasAddress, joinAddress } from "@/features/addressLine";
import { cityLine } from "@/features/properties";
import { newProperty, PropertySheet } from "@/features/client/PropertySheets";
import { handoffKey, takeNewClient } from "@/features/estimate/newClientHandoff";
import { LineRow, rowFieldId, type RowAction, type RowApi } from "@/features/estimate/LineRow";
import { useRowView } from "@/features/estimate/rowView";
import { docMoney, rowSum } from "@/features/estimate/rowLine";
import { swipeHintDue, useSwipeHint } from "@/features/estimate/swipeHint";
import { SortableList, type DropResult } from "@/features/SortableList";
import { withLooseTarget, type Drop } from "@/features/sortable";
import { swipes } from "@/features/estimate/swipeState";
import { LooseHeader, SectionHeader, type SectionAction, type SectionApi } from "@/features/estimate/SectionHeader";
import { OptionsCard } from "@/features/estimate/OptionsCard";
import { shortName } from "@/features/estimate/compareOptions";
import { ClientView } from "@/features/estimate/ClientView";
import { groupSum } from "@/features/estimate/groupSum";
import { OwnCard, TotalsExtra } from "@/features/estimate/TotalsBreakdown";
import { ownProfit } from "@/features/estimate/ownProfit";
import { allOptionalFor, totalsRows } from "@/features/estimate/totalsRows";
import { ClientDocument } from "@/features/estimate/NotesTermsView";
import { isSignedEstimate } from "@/features/estimate/notesTerms";
import { docLanguageFor } from "@/data/people";
import { addTarget, autoGroups, insertAfter, canAddSection, addSection, deleteSection, foldForDrag, layoutByKind, moveLine, moveSection, putBack, layoutUndo, looseOwnLines, nameLoose, renameSection, sameLayout, shiftLine, viewRows, type Opt } from "@/features/sectionLayout";
import { applyPatch, cameHidden, catalogOffer, clearLine, settleOpenRow, dropLine, duplicateLine, isBlank, isHidden, leaveDecision, nextSeries, replaceLine, hiddenAs, restoreDeleted, shownAgain, withHidden, type DeleteSeries, restoreLine, rowProblems, setHidden } from "@/features/estimateRows";
import { FieldError, focusedInput, useRequiredForm, useScreenScroll } from "@/ui/requiredForm";
import { MainStep } from "@/ui/mainStep";
import { CreateButton, MoreButton } from "@/ui/templates/parts";
import type { MainAction } from "@/ui/templates";
import { canChangeEstimateClient, changedAfterSend as changedAfterSendRule, estimateStatusView, estimateView, isClientSigned, sentOnceAt } from "@/features/estimateStatus";
import { useReducedMotion } from "react-native-reanimated";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { PickerSheet } from "@/ui/pickerSheet";
import { Labeled, MoneyField, PctField, RatePctField } from "@/features/fields";
import { MONEY_MODES, TAX_MODES, depositFor, depositMode, discountFor, discountMode, forget, noZeroDeposit, noZeroDiscount, remember, totalWhileTyping, type ModeMemo, type TotalsMode, type TotalsRow, zeroDeposit, zeroDiscount } from "@/features/estimate/totalsModes";
import { useTypedRows, wordsOf } from "@/features/estimate/typedRows";
import { keptPercent, keptRate, stopText, TypedNote } from "@/features/estimate/stopWords";
import { formatBps } from "@/ui/numberInput";
import { useKeyboardHeight } from "@/ui/keyboard";
import { ModeRow } from "@/ui/modeRow";
import { companyTax, isPartialTax, prefillTaxRatePpm, taxChange, taxOff, taxRowShown, wholeTax, type TaxDiff } from "@/features/estimateTax";
import { Button, StatusChip, TextField } from "@/ui/controls";
import { CountPill, FigureRow } from "@/ui/figures";
import type { IconKey } from "@/ui/primitives";
import { companyToday, dayKeyIn } from "@/features/zone";
import { dayOffsetOf, todayKey } from "@/features/calendar";
import { GroupHead, useRecordEdge } from "@/ui/groupedList";
import { canServe, sameClient, visibleClients } from "@/features/clients";
import { rowCardGap, rowCardLook } from "@/features/estimate/rowCards";
import { ButtonPair, ButtonRow } from "@/ui/pairs";
import { useDayWord } from "@/features/useDayWord";
import { Icon, Press, T } from "@/ui/primitives";
import { HelpButton, Menu, Sheet, useToast, type MenuItem } from "@/ui/overlays";
import { SumRow } from "@/ui/sumRow";
import { TitledCard, TitledCardRow } from "@/ui/titledCard";
import { Card, Divider, Empty, ListRow, MainSide, RowView, Screen, SectionTitle } from "@/ui/surfaces";
import { useLeadMatch } from "@/features/lead/useLeadMatch";
import { leadClientMatch, type LeadClientAnswer } from "@/features/leads";
import { clientOpened, clientToFollow } from "@/data/estimateClient";
import { draftCtx, editClient, draftSnapshot, draftWorthKeeping, choiceStands, draftTarget, isPicked, draftsKey, draftRests, findDraft, isEditCtx, nextDrafts, removeDraft, draftOnDevice, removeDraftOnDevice, restoreDraftOnDevice, useDraftEditorOpen, useEstimateDrafts, type EstimateDraft } from "@/features/estimateDraft";
import { useConfirm } from "@/ui/confirmDialog";
import { awaitChoice, barSteps, baseOfSave, doneAction, gateAtOpen, gateBeforeSave, markOf, takeMine, termsFollowed } from "@/features/estimate/editSession";
import { lossCheck, lossGrew, lossWords } from "@/features/estimate/lossCheck";
import { useAuth } from "@/cloud/auth";
import { NO_UNDO, localUndo, withAfter, type GuardedUndo } from "@/data/undo";
import { StatusNote } from "@/ui/statusNote";
import { clientHolds, savedOnPhone } from "@/features/estimate/unsentRule";
import { useRecountHold } from "@/features/recountHold";
import { useHelp } from "@/features/help/useHelp";
import { ContactRow } from "@/ui/contactRow";
import { estimateAddress } from "@/features/estimate/estimateAddress";
import { AUTOSAVE_MS, holdOf, isPlaceRefusal, isVersionRefusal, ownCard, refusedAtOf, refusedSaves, saidHold, savesItself, saveWord, stillRefused, type Hold, type RefusedAt } from "@/features/estimate/autosave";
import { rejectReasonKey, type RejectedOp } from "@/data/outboxRejected";
import { rejectedLabel } from "@/features/attention";
import { canOpen } from "@/nav/roles";
import { onAppLeave } from "@/data/appActive";
import { flushAllWriters } from "@/data/persist";
import { canTrash, trashBlock } from "@/features/trash";
import { Banner } from "@/ui/banner";
import { whenNoLayer } from "@/ui/openLayers";
import { estimateNoPrice, openIds } from "@/features/estimate/noPrice";
import { catalogLineOf, estimateNotes, linkedQtyOf, type LinkedQty } from "@/modules/registry";
import { useCatalogTrips } from "@/features/estimate/catalogTrips";
import { itemMoney, putTaken, putTakenBack, takeFromCatalog } from "@/features/estimate/fromCatalogNow";
import { isForeign } from "@/features/foreignDeal";
import { linkedWrites, writeLinked } from "@/features/estimate/linkedQty";
import { LinkedQtySheet } from "@/features/estimate/LinkedQtySheet";
import { docProblems, nextProblem, problemQueue, type LineProblem } from "@/features/estimate/lineProblems";
import { SheetFooter } from "@/ui/sheetFooter";

const initials = (n: string) => n.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();

/**
 * Estimate builder for any trade, laid out like Jobber / Housecall Pro quotes:
 * client → title → one list of line items (catalog or custom) → totals with discount, tax, deposit → message → send.
 * Type of a line (service / labor / material) only drives which lines are taxed.
 */
/**
 * #5571 (spec 93 §4): the draft's own screen (`/estimate/<id>`, features/estimate/DraftScreen) — what it adds to the editor. Whatever it does with the estimate
 * is done after the edits on the screen are saved: the send, the PDF, the signature read the estimate, never the screen.
 */
export interface DraftHome {
  /** may this person send it to this client */
  canSend: boolean;
  /** the client is not served any more: no send, and these words say so */
  noSend?: string;
  /** came by `?send=1`: the send opens by itself */
  sendAtOpen?: boolean;
  /** once the edits are saved */
  openSend: () => void;
  /** the send is open over the editor; the server refuses the edits saved for it — it closes, the two versions are compared here first */
  sending: boolean;
  closeSend: () => void;
  /** «⋯» below the editor's own items */
  more: MenuItem<string>[];
  /** … and above them */
  first: MenuItem<string>[];
  onMore: (key: string, saved: (then: () => void) => void, /** the edits go into the estimate if they can; what cannot waits on the phone */ tried: () => void) => void;
  /** over the lines: the modules' words */
  above: (saved: (then: () => void) => void) => ReactNode;
  /** rows of «Документ клиента»: the client's drawing; till when the estimate stands */
  document: (saved: (then: () => void) => void) => { drawing?: ReactNode; after?: ReactNode };
  /** «Замер и направление» under it */
  links: (saved: (then: () => void) => void) => ReactNode;
  /** over the send: what the client has of it («отправляли 12/24», «клиент видит прежнюю версию»; never sent — nothing) */
  reason?: string;
  /** the editor opens a line, a variant in place (the send's «Исправить», a module's word) */
  openHere: RefObject<(at: { line?: string; option?: string }) => void>;
  /** something typed here is not saved yet: the tab bar asks before it closes the screen */
  onHeld: (held: boolean) => void;
  /** nothing typed here waits: the screen may become another one (sent or signed meanwhile) */
  free: RefObject<() => boolean>;
}

export function EstimateBuilderScreen({ home }: { home?: DraftHome } = {}) {
  const { mode, db, role } = useStore();
  const auth = useAuth();
  const { t } = useI18n();
  const { id } = useLocalSearchParams<{ id?: string }>();
  // the person's drafts (#760): read before the builder starts, so a draft is its first state, not a later jump. The
  // company from the sign-in, like the store's cache key — never from the cache, which may not have it yet (#859 №3)
  const key = draftsKey(mode === "cloud", auth.company?.companyId, auth.userId);
  const drafts = useEstimateDrafts(key ?? `${"octo.drafts.v1."}unknown`);
  const trips = useCatalogTrips(drafts.key);
  // not the tech's estimate (#868, director's review of #1134 Б2): no access, as on the estimate itself — not its lines
  // #5146: the technician does not open the editor of an estimate the office made — its prices are hidden and it is not his to change
  const opened = id ? db.estimates.find((e) => e.id === id) : undefined;
  if (opened && (!canSeeEstimate(db, { role, mode, me: db.me }, opened.id) || officeEstimate(opened, { role, me: db.me }) || isForeign(opened)))
    return (
      <Screen title={t("ue.newTitle")}>
        <Empty icon="invoice" title={t("mny.noAccess")} testID="no-access" />
      </Screen>
    );
  if (!key || !drafts.ready || !trips.ready) return <Screen title={t("ue.newTitle")}>{null}</Screen>;
  return <EstimateBuilder key={key} drafts={drafts} trips={trips} home={home} />;
}

type Then = () => void;
type Params = { id?: string; customerId?: string; propertyId?: string; leadId?: string; template?: string; editTemplate?: string; pick?: string; /** #4259: «Себестоимость не вписана ›» — open the first line with no cost */ noCost?: string; /** the variant to open on, by its id («Изменить Better») */ option?: string; /** #5381: a press on a line of the estimate's card — that line, open */ line?: string };

/** #5571: the estimate as it was opened: what the screen holds, its snapshot, the mark of that save */
type OpenedAs = Omit<EstimateDraft, "ctx" | "at"> & { snapshot: string; mark: string };
const openedAs = (d: Omit<EstimateDraft, "ctx" | "at">, mark: string): OpenedAs => ({ ...d, snapshot: draftSnapshot(d), mark });

/** #5505: how often a field in hand is looked at while a newer version of the estimate waits to be shown */
const FOLLOW_MS = 500;

function EstimateBuilder({ drafts, trips, home: ownHome }: { drafts: ReturnType<typeof useEstimateDrafts>; trips: ReturnType<typeof useCatalogTrips>; home?: DraftHome }) {
  // #2381 review 4: while an editor is open it owns the drafts list — a draft put back by an undo waits until it closes
  useDraftEditorOpen();
  const params = useLocalSearchParams<Params>();
  const store = useStore();
  const { db } = store;
  const { t, money, time, day } = useI18n();
  const toast = useToast();
  const navigation = useNavigation();
  /** #5571: a new estimate this screen has saved by itself — from then on it is the edit of an estimate that exists */
  const [madeId, setMadeId] = useState<string>();
  const openId0 = params.id ?? madeId;
  const existing = openId0 ? db.estimates.find((e) => e.id === openId0) : undefined;
  // a new estimate opened from the same place as an unfinished one: it goes on (#760, audit Q-01)
  const ctx = draftCtx(openId0 ? { ...params, id: openId0 } : params);
  const [draft, setDraft] = useState(() => findDraft(drafts.list, ctx, Date.now(), (id) => db.estimates.some((e) => e.id === id)));
  const [estimateId] = useState(() => existing?.id ?? draft?.estimateId ?? uid());
  // #2381: a saved estimate's edit found on the phone (the app closed by chance, «×» left them): the screen opens ON the edits
  const fromEdit = existing && draft && isEditCtx(ctx) ? draft : undefined;
  // #1112: opened from a lead without a client — nothing is made now; the client is made at «Готово», with the estimate
  // (one «Вернуть» for both). A draft keeps the ids it was opened with.
  // #4841: «Новый клиент» — the clients the person said «no» to (kept with the draft: not asked again)
  const [notClients, setNotClients] = useState<string[]>(() => draft?.notClients ?? []);
  const [answer, setAnswer] = useState<LeadClientAnswer | undefined>(() => {
    if (draft?.notClients?.length) return { not: draft.notClients };
    // «Тот же клиент» answered before: the draft goes on with the same answer — also when his new address is only to be made with the estimate,
    // and after «Начать заново» (the client chosen stays, as any client of the builder)
    const live = !existing && !!draft?.customerId && db.customers.some((c) => c.id === draft.customerId && !c.mergedIntoId);
    const his = live && (draft?.picked || !db.properties.some((p) => p.id === draft?.propertyId));
    return his && params.leadId ? { link: draft!.customerId! } : undefined;
  });
  /** the client the person chose himself, and the lead's client at that moment */
  const [pickedId, setPickedId] = useState<string | undefined>(() => (draft?.picked ? draft.customerId : undefined));
  const [leadClient, setLeadClient] = useState<string | undefined>(() => (draft?.picked ? draft.leadClient : params.leadId ? db.leads.find((l) => l.id === params.leadId)?.customerId : undefined));
  const choose = (id: string | undefined) => {
    setPickedId(id);
    if (params.leadId) setLeadClient(db.leads.find((l) => l.id === params.leadId)?.customerId);
  };
  const [leadPlan, setLeadPlan] = useState(() =>
    !existing && !params.customerId && params.leadId ? store.leadEstimatePlan(params.leadId, draft ? { customerId: draft.customerId, propertyId: draft.propertyId } : undefined, answer) : null,
  );
  // a lead's draft: the lead may have got its client since (an inspection, «Тот же клиент») — then the estimate is that client's (#4841)
  const [kept] = useState(() => {
    if (!draft || existing || !params.leadId) return draft;
    return draftTarget(draft, { customer: (id) => db.customers.some((c) => c.id === id && !c.mergedIntoId), property: (id, cid) => db.properties.some((p) => p.id === id && p.customerId === cid) }, { customerId: params.customerId ?? leadPlan?.customerId, propertyId: params.propertyId ?? leadPlan?.propertyId, leadClient: db.leads.find((l) => l.id === params.leadId)?.customerId });
  });
  // #5245: whose estimate it is, and the client the edit began from (the save says whether the person changed him)
  const [editAt] = useState(() => editClient(existing, fromEdit));
  const [customerId, setCustomerId] = useState(editAt.customerId ?? kept?.customerId ?? params.customerId ?? leadPlan?.customerId);
  const [propertyId, setPropertyId] = useState(editAt.propertyId ?? kept?.propertyId ?? params.propertyId ?? leadPlan?.propertyId);
  const picked = isPicked(pickedId, customerId, db.customers);
  useWatchEstimate(existing?.id);
  /** #2381: the estimate's `savedAt` when its edit began (kept in the draft): the conflict is «the store's savedAt ≠ this» */
  const [baseSavedAt, setBaseSavedAt] = useState<string | undefined>(() => (existing ? (fromEdit ? fromEdit.baseSavedAt : markOf(existing)) : undefined));
  // #795: the server's version this edit began from (kept with the edit's draft) — the save carries it, the server refuses one made
  // from an older version (another phone saved meanwhile) instead of writing over it; it moves with baseSavedAt («Мои», «Сбросить»)
  const [baseServer, setBaseServer] = useState<EstimateBase | undefined>(() => (existing ? (fromEdit ? fromEdit.baseServer : existing.serverVersion) : undefined));
  const [clientFrom, setClientFrom] = useState<EstimateClientOpened | undefined>(editAt.from);
  // E3 (S5t): a template to start from — given by the templates screen, or picked in «С чего начать?»
  const seeCosts = seesCosts(db, store.role, store.mode);
  // #1837: what a write carries — a template's costs the phone holds go into the estimate (and back) unless the server
  // said «no»; what is SHOWN is seeCosts (review №1: an unknown flag must not drop them for good)
  const keep = keepCosts(db);
  const templates = pickableTemplates(db.estimateTemplates ?? []);
  const given = !existing && params.template ? templates.find((x) => x.id === params.template) : undefined;
  // §12 №10: the builder edits a template's lines (no client; «Сохранить шаблон») — the director and the office only
  // fixed when the screen opens: a template archived meanwhile (a sync) must not turn this into a new estimate (security check №2)
  const [tplEdit] = useState(() => (!existing && !given && params.editTemplate && canEditEstimateTemplates(store.role) ? templates.find((x) => x.id === params.editTemplate) : undefined));
  const [fromTpl] = useState(() => (given ? fromTemplate(given.doc, db.catalog, given.costs ?? {}, keep, !!given.module, given.hiddenPrices, companyTax(db.company)) : null));
  const [templateId, setTemplateId] = useState<string | undefined>(draft ? draft.templateId : given?.id);
  const [checkPrice, setCheckPrice] = useState<string[]>(draft?.checkPrice ?? fromTpl?.checkPrice ?? []);
  // lines that were hidden and came priced (a template line took the catalog price): shown to the client again — the mark stays until the row is opened
  const [unhiddenIds, setUnhiddenIds] = useState<string[]>(() => fromTpl?.unhidden ?? []);
  // «Сохранить в каталог» chosen on rows (by line id); done when the row folds with a right line
  const [wantCatalog, setWantCatalog] = useState<string[]>(() => draft?.wantCatalog ?? []);
  // «Сметы → ＋ → Из шаблона…» (DS §8.13): the sheet opens on the templates themselves (no «Пустая смета»), even with none
  const askedTemplates = params.pick === "templates" && !existing && !given && !tplEdit;
  // a draft is open: the template is ADDED to it (what is typed is never lost), as from the editor (code review)
  const [startOpen, setStartOpen] = useState(() => askedTemplates || (!existing && !draft && !given && !tplEdit && templates.length > 0));
  /** the sheet is a list of templates only: asked for («Из шаблона…»), not the first «С чего начать?» */
  const [pickOnly, setPickOnly] = useState(askedTemplates);
  /** the lines that came from a template, in order: «Кол-во» of each, «›» to the next (DS §8.13 «загрузил и меняю количество») */
  const [qtyChain, setQtyChain] = useState<string[]>([]);
  /** what to do once «С чего начать?» has gone (the cursor into «Кол-во»), and whether it was opened from the editor */
  const afterStart = useRef<(() => void) | null>(null);
  const startInEditor = useRef(askedTemplates && !!draft);
  /** …or once the client is chosen, when the template was picked before the client («Сметы → ＋ → Из шаблона…») */
  const afterClient = useRef<(() => void) | null>(null);
  // #2887: what was to follow the pick, kept while the new client's form is open
  const pendingAfterNew = useRef<(() => void) | null>(null);
  /** #1304: a new estimate starts with the company's Terms in its client's language (a template never carries them, spec 40 §7);
   *  an estimate already saved keeps what it has — an old one without the key goes on showing the default (no key added) */
  /** the lead the estimate is for: its own (opened by id), or the one it is made from — /p/, the PDF and the card read the same */
  const leadOf = existing?.leadId ?? params.leadId;
  const withNewTerms = (d: EstimateDoc, cid: string | undefined): EstimateDoc =>
    d.terms === undefined ? { ...d, terms: store.estimateTerms({ customerId: cid, leadId: leadOf }).text } : d;
  const [doc, setDoc] = useState<EstimateDoc>(() =>
    existing
      ? // an estimate saved already never gets the key here (one without a doc — an older phone's — starts empty, no Terms)
        fromEdit
        ? (JSON.parse(JSON.stringify(fromEdit.doc)) as EstimateDoc)
        : existing.doc ? (JSON.parse(JSON.stringify(existing.doc)) as EstimateDoc) : newDoc(db.company?.estimate.depositBps)
      : tplEdit
        ? templateForEdit(tplEdit, keep)
        : withNewTerms(draft?.doc ?? fromTpl?.doc ?? newDoc(db.company?.estimate.depositBps, companyTax(db.company)), draft?.customerId ?? params.customerId),
  );
  const [title, setTitle] = useState(fromEdit ? fromEdit.title : existing?.doc ? existing.title : draft?.title ?? tplEdit?.name ?? given?.name ?? "");
  // «Изменить Better» of the send sheet opens on that variant (`option` — its id: an unsaved edit may have deleted one before it);
  // #5381: a line of the card — the variant that holds it
  const [cur, setCur] = useState(() => {
    const asked = doc.options.findIndex((o) => (params.line ? o.lines.some((l) => l.id === params.line) : o.id === params.option));
    return asked >= 0 ? asked : Math.max(0, doc.options.findIndex((o) => o.recommended));
  });
  /** «Добавить вариант» was pressed: the variants scroll into view */
  const [varAdded, setVarAdded] = useState(0);
  // the open row of the list (DS §8.3: one open; it closes and keeps what is typed when another opens, «Новая позиция»,
  // «Из каталога», a finger starts to scroll or the estimate is saved); the focus it takes when it opens
  const [openId, setOpenId] = useState<string | null>(null);
  // «Кратко / Подробно» of the folded rows — the device remembers it (DS §8.3)
  const [rowLook, setRowLook] = useRowView();
  const recordEdge = useRecordEdge();
  // a finger went down on the open row: a scroll that starts there leaves it open (DS §8.3, spec §11 п.5)
  const touchInOpen = useRef(0);
  const [focusRow, setFocusRow] = useState<{ id: string; field: "name" | "qty" | "price" | "cost" } | null>(null);
  const [picker, setPicker] = useState<"add" | { replace: string } | { addTo: string } | null>(null);
  // sections (DS §8.5): the folded ones are the phone's own state; the one being renamed in place; the row to move (its sheet)
  const [collapsedIds, setCollapsedIds] = useState<string[]>([]);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [holdSection, setHoldSection] = useState<string | null>(null);
  /** a row is carried: the whole list is short rows («Кратко»), «Без раздела» is a place to drop (DS §14.6) */
  const [lifted, setLifted] = useState<string | null>(null);
  // the swipe hint of the first three estimates on the device (DS §8.11): once per opening, on the first line
  const swipeHint = useSwipeHint();
  const reduceMotion = useReducedMotion();
  const [hintDone, setHintDone] = useState(false);
  const hintPlayed = swipeHint.played;
  const onHintPlayed = useCallback(() => {
    setHintDone(true);
    hintPlayed();
  }, [hintPlayed]);
  const [moveFor, setMoveFor] = useState<string | null>(null);
  const rowForm = useRequiredForm();
  // what a pick in the catalog sheet opens next (a row with the cursor in it) waits until the sheet is gone: the web would give the
  // focus back to the button that opened it
  const afterPicker = useRef<(() => void) | null>(null);
  // number fields of the open row that hold text which is not a number (the line keeps the last right value): "<line>:<field>"
  const badFields = useRef(new Set<string>());
  /** #5331: the address of a client who has none, asked at the save */
  const [newPlace, setNewPlace] = useState<ReturnType<typeof newProperty> | null>(null);
  const [clientPicker, setClientPicker] = useState(!customerId && !startOpen && !tplEdit && !draft);
  /** the client of the estimate is picked (the sheet's row, or a new client made from it — #2887) */
  const pickClient = (cid: string, pid: string) => {
    // a new estimate: Terms nobody touched follow the new client's language; an edited text stays (spec 40 §4)
    // (a draft saved before too — spec 40 §2.5, map S5: Terms of a draft follow its client; a sent one keeps its text)
    if ((!existing || existing.status === "draft") && !tplEdit && cid !== customerId && doc.terms !== undefined)
      setDoc((d) => ({ ...d, terms: store.estimateTermsOnClientChange(d.terms, { from: { customerId, leadId: leadOf }, to: { customerId: cid, leadId: leadOf } }) }));
    setCustomerId(cid);
    setPropertyId(pid);
    setClientPicker(false);
  };
  // #2887: back from «Новый клиент» opened in the client sheet — the client made for THIS estimate is its client at once
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused) return;
    const made = takeNewClient(handoffKey(estimateId));
    if (!made) {
      // back from the form without a client: nothing is to follow
      pendingAfterNew.current = null;
      return;
    }
    // #5331: made without an address — as a client without a property picked in the list
    if (made.propertyId) {
      choose(made.customerId);
      pickClient(made.customerId, made.propertyId);
    } else pickBare(made.customerId);
    const next = pendingAfterNew.current;
    pendingAfterNew.current = null;
    // two frames on, as after the sheet: the focus is back on this screen first
    if (next) requestAnimationFrame(() => requestAnimationFrame(next));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, estimateId]);
  // every CHANGE of a new estimate is kept on the phone; opening it (a template's lines and name) is not a change
  // (#859 №1); nothing worth keeping — no draft (#760)
  const keyOfDrafts = drafts.key;
  const setDrafts = drafts.setList;
  const held = { estimateId, customerId, propertyId, title, doc, templateId, checkPrice, wantCatalog };
  const [opened, setOpened] = useState(() => ({ snapshot: draftSnapshot(held), restored: !!draft }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const snap = useMemo(() => draftSnapshot(held), [estimateId, customerId, propertyId, title, doc, templateId, checkPrice, wantCatalog]);
  /** #5571: how the estimate was when it was opened here, for «Вернуть как было при открытии»; null — a new one, or its version is not the one we went on from */
  const [atOpen, setAtOpen] = useState<OpenedAs | null>(() => {
    if (!existing) return null;
    if (!fromEdit) return { ...held, snapshot: draftSnapshot(held), mark: markOf(existing) };
    return openedAs({ estimateId, customerId: existing.customerId, propertyId: existing.propertyId, title: existing.doc ? existing.title : "", doc: existing.doc ? (JSON.parse(JSON.stringify(existing.doc)) as EstimateDoc) : newDoc(db.company?.estimate.depositBps), templateId: fromEdit.templateId, checkPrice: [], wantCatalog: [] }, markOf(existing));
  });
  useEffect(() => {
    if (!ctx) return;
    const d: EstimateDraft = { ctx, at: new Date().toISOString(), estimateId, customerId, propertyId, title, doc, templateId, checkPrice, wantCatalog, ...(notClients.length ? { notClients } : {}), ...(picked ? { picked } : {}), ...(leadClient ? { leadClient } : {}), ...(isEditCtx(ctx) ? { baseSavedAt, ...(baseServer ? { baseServer } : {}), ...(clientFrom ? { clientFrom } : {}) } : {}) };
    setDrafts((list) => nextDrafts(list, d, opened, Date.now()), keyOfDrafts);
  }, [ctx, estimateId, customerId, propertyId, title, doc, templateId, checkPrice, wantCatalog, opened, setDrafts, keyOfDrafts, baseSavedAt, baseServer, clientFrom, notClients, leadClient, picked]);
  /** #2381: there are edits not saved («Отменить» shows only then — founder 21.11): this place's draft is on the phone */
  const dirty = !!ctx && !tplEdit && drafts.list.some((x) => x.ctx === ctx);
  /** Р2: «Оставить черновик» of a signed estimate — the screen shows the estimate AS SAVED (signed: its lines and total), the edits
   *  stay on the phone and the line says so; nothing of the draft is drawn as if it were the estimate */
  const [keptAside, setKeptAside] = useState(false);
  const [dialog, ask] = useConfirm();
  const [versions, askVersions] = useVersionChoice();
  const conflictFmt = useConflictFmt();
  const dropDraft = () => {
    if (ctx) setDrafts((list) => removeDraft(list, ctx), keyOfDrafts);
  };
  /** «Начать заново» (after «Удалить черновик?» — rule 5: a confirmation, no undo across screens, #859): the builder as
   *  if just opened from here, the draft goes */
  const [askRestart, setAskRestart] = useState(false);
  const restart = () => {
    setAskRestart(false);
    typed.clear();
    const fromHere = fromTpl ? (JSON.parse(JSON.stringify(fromTpl.doc)) as EstimateDoc) : newDoc(db.company?.estimate.depositBps, companyTax(db.company));
    // #1112: a lead's builder starts again on the lead's client to be (the address has only the lead)
    const fresh = { estimateId, customerId: params.customerId ?? leadPlan?.customerId, propertyId: params.propertyId ?? leadPlan?.propertyId, title: given?.name ?? "", doc: withNewTerms(fromHere, params.customerId), templateId: given?.id, checkPrice: fromTpl?.checkPrice ?? [] };
    setDraft(undefined);
    setOpened({ snapshot: draftSnapshot(fresh), restored: false });
    setDoc(fresh.doc);
    setCur(Math.max(0, fresh.doc.options.findIndex((o) => o.recommended)));
    setTitle(fresh.title);
    setCustomerId(fresh.customerId);
    setPropertyId(fresh.propertyId);
    setTemplateId(fresh.templateId);
    setCheckPrice(fresh.checkPrice);
    setWantCatalog([]);
    // no next sheet here: one over the leaving «Удалить черновик?» never shows on iPhone (#743) — the client and a
    // template are picked from the builder itself
  };
  const start = (x: EstimateTemplate | null) => {
    setStartOpen(false);
    setPickOnly(false);
    // asked from the editor («Из шаблона…», «⋯»): closing it is only closing — the client is chosen in the editor
    const inEditor = startInEditor.current;
    startInEditor.current = false;
    // from the editor (or onto a draft) a template only ADDS: the sections, the note, the tax, the discount and the empty options
    // typed before stay (DS §8.13 «набранное не теряется»; code review: the empty editor replaced them)
    if (x && (inEditor || hasContent(doc))) return void addTemplate(x, hasContent(doc));
    if (x) {
      const r = fromTemplate(x.doc, db.catalog, x.costs ?? {}, keep, !!x.module, x.hiddenPrices, companyTax(db.company));
      const ci = Math.max(0, r.doc.options.findIndex((o) => o.recommended));
      // the estimate's Terms stay: a template never carries them (spec 40 §7)
      setDoc(doc.terms !== undefined ? { ...r.doc, terms: doc.terms } : r.doc);
      setCur(ci);
      setTemplateId(x.id);
      setCheckPrice(r.checkPrice);
      setUnhiddenIds(r.unhidden);
      if (!title.trim()) setTitle(x.name);
      toast.show(r.checkPrice.length ? t("est.tpl.checkPrice", { n: r.checkPrice.length }) : t("est.tpl.applied", { name: x.name }));
      focusChain(activeLines(r.doc.options[ci]?.lines ?? []).map((l) => l.id), !customerId && !inEditor);
    }
    if (!customerId && !inEditor) {
      // the client is asked next: the cursor goes into «Кол-во» once that sheet has gone too
      afterStart.current = null;
      setClientPicker(true);
    }
  };
  /** «Кол-во» of the first line of `ids` takes the cursor (the row opens in place); `ids` is the «›» chain */
  const focusChain = (ids: string[], afterClientPick = false) => {
    setQtyChain(ids);
    const first = ids[0];
    if (!first) return;
    // after the sheet has gone: a field focused under a leaving sheet loses the cursor (as the catalog picker does)
    const go = () => {
      setFocusRow({ id: first, field: "qty" });
      setOpenId(first);
    };
    if (afterClientPick) afterClient.current = go;
    else afterStart.current = go;
  };
  // #1112: the lead's client to be (not in the store until «Готово»)
  // #4841: also a client that exists already but has no property for the lead: the property is made at «Готово» (the link, `lead.link`)
  const pendingLead = leadPlan?.pending && customerId === leadPlan.customerId && propertyId === leadPlan.propertyId && (!db.customers.some((c) => c.id === customerId) || !db.properties.some((p) => p.id === leadPlan.propertyId)) ? leadPlan : undefined;
  const customer = db.customers.find((c) => c.id === customerId) ?? pendingLead?.customer;
  // #4841: «Тот же клиент / Новый клиент» — once, before anything is typed; closed — nothing is made, the person is back where he came from
  const match = useLeadMatch();
  /** the answer on the screen: whose estimate it is now. Nothing is written (#1112) — the lead gets the client at «Готово» */
  const showAnswer = (a: LeadClientAnswer | undefined, plan: LeadEstimatePlan | null) => {
    setAnswer(a);
    choose(a && "link" in a ? a.link : undefined);
    if (a && "not" in a) setNotClients(a.not);
    if (!plan) return;
    setLeadPlan(plan);
    if (plan.customerId !== customerId || plan.propertyId !== propertyId) pickClient(plan.customerId, plan.propertyId);
  };
  /** #5331: a client without a property. For a lead with no client yet he gets the lead's address together with the lead (`lead.link` at
   *  «Готово», one property) — nothing is asked; else the address is asked at the save */
  const pickBare = (cid: string) => {
    const l = !existing && params.leadId ? db.leads.find((x) => x.id === params.leadId) : undefined;
    const plan = l && !l.customerId ? store.leadEstimatePlan(l.id, { customerId: cid }, { link: cid }) : null;
    if (plan?.customerId === cid) return showAnswer({ link: cid }, plan);
    choose(cid);
    pickClient(cid, "");
  };
  /** the address form, with the lead's address in it when the estimate is of a lead */
  const askPlace = (cid: string) => {
    const l = leadOf ? db.leads.find((x) => x.id === leadOf) : undefined;
    const place = l ? { city: l.city ?? "", state: l.state, zip: l.zip } : undefined;
    setNewPlace({ ...newProperty(cid), ...(l && place && hasAddress(l) ? { address: l.address ?? "", city: cityLine(place), place } : {}) });
  };
  const [asked, setAsked] = useState(() => !pendingLead || picked);
  const askedOnce = useRef(asked);
  useEffect(() => {
    if (askedOnce.current || !params.leadId) return;
    askedOnce.current = true;
    void match.ask(params.leadId, notClients).then((r) => {
      if (!r.go && r.gone) return;
      if (!r.go) return void (router.canGoBack() ? router.back() : router.replace(`/lead/${params.leadId}`));
      // the ids of the screen stay when they are still only to be made (a draft keeps them)
      if (r.answer) showAnswer(r.answer, store.leadEstimatePlan(params.leadId!, { customerId, propertyId }, r.answer));
      setAsked(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const property = db.properties.find((p) => p.id === propertyId) ?? db.properties.find((p) => p.customerId === customerId) ?? (pendingLead && propertyId === pendingLead.propertyId ? pendingLead.property : undefined);
  const officeTel = telHref(db.company?.phone);
  // #5331: a tech and no address — no property, or an empty card where he has no visit: the server would refuse his estimate
  // (estimates_insert asks for a visit), so no address form for him — only what to do
  const techNoAddress = store.role === "tech" && !!customer && (!property || (!hasAddress({ address: property.address, city: property.place ? property.place.city : property.city, zip: property.place?.zip }) && !canCopyRejectedEstimate(db, { role: store.role, mode: store.mode, me: db.me }, property.id)));
  const option = doc.options[Math.min(cur, doc.options.length - 1)]!;
  // #4259 (crm review PR1): from the estimate's «Себестоимость не вписана ›» — the first line the profit waits for opens, its cost field in view
  const noCostDone = useRef(false);
  useEffect(() => {
    if (noCostDone.current || params.noCost !== "1") return;
    noCostDone.current = true;
    const id = firstNoCostLine(option);
    if (id) setOpenId(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // #2363 q75 (founder 21.11: «по видам, автоматически»): an option with no sections of its own and lines of two kinds or more is
  // SHOWN in groups by kind («Материалы · Работа · Услуги», DS §8.5) — a view, not data: the document, the PDF and /p/ do not change
  // until the person moves a row or a section (then the grouping becomes the option's own sections, with «Вернуть»)
  const grouped = useMemo(() => autoGroups(option), [option]);
  const layoutOpt = grouped ?? option;
  const moveLine0 = moveFor ? layoutOpt.lines.find((x) => x.id === moveFor) : undefined; // the line the «Переместить» window is for
  // a tax-exempt client: no sales tax on the estimate (the server refuses it, П-2a)
  const exempt = !!customer?.taxExempt;
  // a template has no tax of its own: it is the company's setting when an estimate is made from it
  const taxRow = !tplEdit && taxRowShown(db.company, doc.settings.tax);
  const counted = useMemo(() => exemptDoc(doc, exempt), [doc, exempt]);
  const totals = useMemo(() => optionTotals(counted, option), [counted, option]);
  // «Если клиент включит всё на выбор — итог $Y» (#1362): the engine's totals with the add-ons ticked (rule 8)
  const signedNow = isSignedEstimate(existing);
  const allOptional = useMemo(() => allOptionalFor(counted, option, signedNow), [counted, option, signedNow]);
  // each option's total under the segments (DS §8.10): the owner compares them without switching
  const optionSums = useMemo(() => Object.fromEntries(counted.options.map((o) => [o.id, optionTotals(counted, o).total])), [counted]);
  const s = counted.settings;
  const partialTax = isPartialTax(doc.settings.tax);
  // the totals' switch «% · Выкл. · $» (DS §8.7а); a value turned off reads «—»
  const modeLabel = (k: TotalsMode) => ({ key: k, label: k === "pct" ? "%" : k === "fixed" ? "$" : t("ue.off") });
  const moneyModes = MONEY_MODES.map(modeLabel);
  const taxModes = TAX_MODES.map(modeLabel);
  const DASH = "—";
  // what «%» / «$» had before «Выкл.» in this editor (CRM review): back to it brings the value back
  const discMemo = useRef<ModeMemo<NonNullable<typeof s.discount>>>({});
  const depMemo = useRef<ModeMemo<DepositSetting>>({});
  // the field of the row whose «%» / «$» was just picked takes the focus, its text selected (one tap to typing)
  const [rowFocus, setRowFocus] = useState<{ row: string; n: number }>({ row: "", n: 0 });
  const focusTotals = (row: string, k: TotalsMode) => k !== "off" && setRowFocus((f) => ({ row, n: f.n + 1 }));
  const focusOf = (row: string) => (rowFocus.row === row ? rowFocus.n : undefined);
  // #5051: a wrong text of the discount, the tax or the deposit — the words under the row, and what stops «Отправить» / «Готово»
  const typed = useTypedRows();
  /** #5051: the open line's number stopped the press: said in the line, till its numbers are right */
  const [lineStop, setLineStop] = useState<{ id: string; text: string } | null>(null);
  // #2455: the totals row being typed in — while the keyboard hides the pinned bar, its new total shows in the keyboard's bar (iOS) or
  // under the row (see `totalWhileTyping`)
  const [typingRow, setTypingRow] = useState<TotalsRow | null>(null);
  const keyboardUp = useKeyboardHeight() > 0;
  const typingOf = (row: TotalsRow) => (on: boolean) => setTypingRow((r) => (on ? row : r === row ? null : r));
  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));
  /** #5571: this draft saves itself; what of it is not in the estimate yet, why, and whether this screen has saved it already */
  const auto = savesItself({ template: !!tplEdit, aside: keptAside, gone: !!openId0 && !existing, status: existing?.status });
  /** #5571: on its own screen, while it is a draft (sent or signed meanwhile — the editor goes on as with any estimate that went out) */
  const home = existing && auto ? ownHome : undefined;
  const help = useHelp("estimateEditor");
  const unsaved = auto && (snap !== opened.snapshot || opened.restored ? !!existing || draftWorthKeeping(held) : !!existing && dirty);
  const [holdUp, setHoldUp] = useState<Hold | null>(null);
  const [savedHere, setSavedHere] = useState(false);
  const itsCards = tplEdit ? [] : refusedSaves(store.rejectedOps, estimateId);
  // a card that was there before this screen is of other edits — never taken for the refusal of these
  const [cardsBefore] = useState(() => new Set(itsCards.map((r) => `${r.id}@${r.at}`)));
  /** the save times of what this screen has saved by itself */
  const ownSaves = useRef(new Set<string>());
  const refusedCard = savedHere ? itsCards.find((r) => !cardsBefore.has(`${r.id}@${r.at}`) && ownCard(r, ownSaves.current)) : undefined;
  const refused = refusedCard && isVersionRefusal(refusedCard) ? refusedCard : undefined;
  /** …for another reason (the client merged, the address deleted, the lead in «Корзина»): the card stays, it has the way out; the same save is not repeated by itself */
  const noPlace = refusedCard && !refused ? refusedCard : undefined;
  const noPlaceSaid = noPlace ?? itsCards.find((r) => !isVersionRefusal(r));
  const [refusedAt, setRefusedAt] = useState<RefusedAt>();
  /** what is wrong and what to change; the client or the lead in «Корзина» — the card's own words; not known — where the edits are */
  const refusedWhy = (r: RejectedOp): string | undefined =>
    r.cause === "customer_merged" ? t("as5571.cause.merged") : r.cause === "property_deleted" ? t("as5571.cause.address") : r.again && r.reason ? t(rejectReasonKey(r.reason)) : r.cause ? t(rejectReasonKey(r.cause)) : drafts.writeFailed ? undefined : t("as5571.refusedWhy");
  /** not where it goes but what is in it was refused: the very same is not sent again, put right — it is */
  const refusedSnap = useRef<string | null>(null);
  const sameRefusal = () => refusedSnap.current !== null ? snap === refusedSnap.current : stillRefused(refusedAt, { customerId, propertyId }, (x) => (x.kind === "lead" ? store.dbNow().leads : store.dbNow().customers).some((r) => r.id === x.id));
  /** …as of now, for what runs on the way out, when nothing is drawn any more: what was saved last, the lead linked with it */
  const saves = useRef<{ snap: string | null; any: boolean; linked: boolean; /** the server's version under the saves that wait: refused — the edits are over it again */ over?: { mark: string | undefined; server: EstimateBase | undefined; from: EstimateClientOpened | undefined } }>({ snap: null, any: false, linked: false });

  const setOption = (fn: (o: CustomOption) => CustomOption) =>
    setDoc((d) => ({ ...d, options: d.options.map((o) => (o.id === option.id ? fn(o) : o)) }));
  // the tax of an old estimate set «by kind»: turning it on / converting it to the whole amount changes the client's sum — ask first
  const [taxAsk, setTaxAsk] = useState<{ tax: TaxSettings; diffs: TaxDiff[] } | null>(null);
  const changeTax = (patch: { enabled?: boolean; ratePpm?: number }) => {
    if (signed) return;
    const ch = taxChange(doc, patch);
    if (ch.ask) return setTaxAsk({ tax: ch.tax, diffs: ch.ask });
    setSettings({ tax: ch.tax });
  };
  const setSettings = (patch: Partial<EstimateDoc["settings"]>) => setDoc((d) => ({ ...d, settings: { ...d.settings, ...patch } }));
  const typeDiscount = (d: NonNullable<Discount>) => {
    if (zeroDiscount(d)) discMemo.current = forget(discMemo.current, d.kind);
    setSettings({ discount: noZeroDiscount(d) });
  };
  const typeDeposit = (d: Exclude<DepositSetting, { kind: "none" }>) => {
    if (zeroDeposit(d)) depMemo.current = forget(depMemo.current, d.kind);
    setSettings({ deposit: noZeroDeposit(d) });
  };
  const patchLine = (id: string, patch: Partial<CustomLine>) => {
    const was = option.lines.find((l) => l.id === id);
    setOption((o) => ({ ...o, lines: o.lines.map((l) => (l.id === id ? applyPatch(l, patch) : l)) }));
    // a hidden line is shown by «На выбор клиента» (taken back by the toast) and by a price typed into it (no «Вернуть»: what has a price is not hidden) — said
    if (was && shownAgain(was, applyPatch(was, patch))) toast.show(t("est.row.shownToast"), patch.optional ? hideBack(was) : undefined);
    // the mark «Снова видна клиенту» is read when the line itself is edited; its quantity alone says nothing of it
    if (unhiddenIds.includes(id) && Object.keys(patch).some((k) => k !== "quantity")) setUnhiddenIds((ids) => ids.filter((x) => x !== id));
  };
  // «Отменить» of an action takes back THAT action only (a row edited since stays as edited)
  const deleted = useRef<DeleteSeries | null>(null);
  /** «Вернуть» of a hide, a show or «На выбор клиента»: as it was before, what was typed since stays */
  const hideBack = (was: CustomLine) => localUndo(() => setOption((o) => ({ ...o, lines: o.lines.map((l) => (l.id === was.id ? hiddenAs(l, was) : l)) })));
  const removeLine = (id: string) => {
    const index = option.lines.findIndex((l) => l.id === id);
    const line = option.lines[index];
    if (!line) return;
    setOption((o) => ({ ...o, lines: dropLine(o.lines, id) }));
    setOpenId((cur) => (cur === id ? null : cur));
    // a series of deletions is ONE toast «Удалено позиций: N · Вернуть» (DS §15.2): while it is on screen, a new one adds to it
    const prev = deleted.current;
    const series = nextSeries(prev, !!prev && toast.showing(prev.toast), option.id, { line, index });
    const text = series.length === 1 ? t("est.row.deleted") : t("est2.row.deletedN", { n: series.length });
    const undo = localUndo(() => {
      deleted.current = null;
      setOption((o) => ({ ...o, lines: restoreDeleted(o.lines, series) }));
    });
    deleted.current = { toast: toast.show(text, undo, { grow: series.length > 1 ? prev?.toast : undefined }), optionId: option.id, items: series };
  };
  // what is wrong in the open row now: the line's own data and the number fields that hold text which is not a number
  const problemsOf = (l: CustomLine) => {
    const out = rowProblems(l).map((p) => ({ id: rowFieldId(l.id, p.id), text: t(p.key) }));
    const more: [("qty" | "price" | "cost"), DictKey][] = [["qty", "est.row.needQty"], ["price", "est.row.needPrice"], ["cost", "est.row.needCost"]];
    for (const [f, key] of more) {
      const id = rowFieldId(l.id, f);
      if (badFields.current.has(`${l.id}:${f}`) && !out.some((x) => x.id === id)) out.push({ id, text: t(key) });
    }
    return out;
  };
  /** what is wrong in a totals row and what it is now (the text gave the value back) */
  const typedWords = (row: TotalsRow, over = !!typed.rows[row]?.over) => {
    const money = (cents: number) => `${t("num.kept.money", { sum: docMoney(cents) })}. ${t("num.bad.money")}`;
    if (row === "tax") return keptRate(t, taxRatePpm(s.tax), over);
    const pct = (bps: number) => keptPercent(t, formatBps(bps), over, t("num.bad.percentMax", { max: 100 }));
    if (row === "discount") return s.discount?.kind === "fixed" ? money(s.discount.cents) : pct(s.discount ? discountBps(s.discount.value) : 0);
    return s.deposit.kind === "fixed" ? money(s.deposit.cents) : pct(s.deposit.kind === "pct" ? s.deposit.bps : 0);
  };
  const typedNote = (row: TotalsRow) => <TypedNote row={typed.rows[row]} field={row} text={typedWords(row)} testID={`est-${row}-bad`} />;
  const totalsPlace = (row: TotalsRow) => rowForm.field(`est-${row}`);
  /** #5051: one rule for every number of the estimate (the open line's and the totals'): a text that is not the value stops «Отправить»,
   *  «Готово» and «Сохранить шаблон» — the errors, the scroll and the cursor in the first field; nothing is saved on the old value */
  const stopTyped = (did: "send" | "save"): boolean => {
    const open = option.lines.find((x) => x.id === openId);
    const lineBad = !!open && (["qty", "price", "cost"] as const).some((f) => badFields.current.has(`${open.id}:${f}`));
    const rows = typed.stop(lineBad ? undefined : did);
    if (!lineBad && !rows.length) return false;
    // a new line with nothing in it is not a problem: it goes without a trace when the row closes
    const ofLine = open && (lineBad || !isBlank(open)) ? problemsOf(open) : [];
    rowForm.submit([...ofLine, ...rows.map((r) => ({ id: `est-${r.row}`, text: `${stopText(t, did, r.row)}. ${typedWords(r.row, r.over)}` }))], () => {});
    // the words name the field the cursor goes to: the first problem of the line
    const first = lineBad && open ? (["name", "qty", "price", "cost"] as const).find((f) => ofLine[0]?.id === rowFieldId(open.id, f)) : undefined;
    setLineStop(first && open ? { id: open.id, text: stopText(t, did, first) } : null);
    return true;
  };
  // the open row closes (and keeps what is typed) — unless something in it is wrong: then the errors, the scroll to the first,
  // the vibration, and it stays open (DS §8.3). `quiet` (a finger starts to scroll): nothing of that — the page must be able
  // to scroll; a row with an error just stays open. A row with nothing typed in it disappears without a trace.
  // The open row is asked to close: ONE pure step (`settleOpenRow`) gives the option as the closed row leaves it — a blank row
  // gone, «Сохранить в каталог» done (the thing made, the link on the line). The screen and «Сохранить» both go through it,
  // so what is saved is what is shown, and the link is in the saved estimate.
  const settleNow = (quiet: boolean) => {
    const open = option.lines.find((x) => x.id === openId);
    const problems = open ? problemsOf(open) : [];
    const r = settleOpenRow(option, { openId, wantCatalog, costsVisible: seeCosts, catalog: db.catalog, problems: problems.length, quiet, newId: uid });
    // a wrong row speaks (the errors, the scroll, the vibration) — but not when a finger only starts to scroll
    if (r.decision === "stay-loud") rowForm.submit(problems, () => {});
    return r;
  };
  const docWith = (o: CustomOption): EstimateDoc => ({ ...doc, options: doc.options.map((x) => (x.id === o.id ? o : x)) });
  // «Отменить» takes out exactly the things this action made (not the whole store: that would undo the server's read and
  // other edits) — each save's own undo, all of them with the estimate or none (#1244, DS §15.2)
  const writeCatalog = (items: CatalogItem[]) => items.map((i) => store.saveCatalogItem(i));
  // #5517 (the founder 30.12): the quantity of a module's line changed — the module says what goes with it, one question. Asked when the field is left, and
  // before the row closes, «Готово» or «Отправить»: `then` is what the person pressed, done after the answer
  const [linked, setLinked] = useState<{ ask: LinkedQty; line: { id: string; from: string; to: string } } | null>(null);
  const [linkedUp, setLinkedUp] = useState(false);
  /** the open row's quantity as it was last asked about */
  const qtyAsked = useRef<{ id: string; qty: string } | null>(null);
  /** the question is asked: what waits for its answer; `leaves` — the screen may close after it, `answered` — only the window's way out is left */
  const linkedHeld = useRef<{ then?: () => unknown; leaves?: boolean; answered?: boolean; undo?: () => void; stands?: () => boolean } | null>(null);
  /** the screen is closing: saved, or left */
  const leaving = useRef(false);
  useEffect(() => {
    const l = option.lines.find((x) => x.id === openId);
    qtyAsked.current = l ? { id: l.id, qty: String(l.quantity) } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId]);
  // what this screen waits with until no other window is open; none of it outlives the screen
  const waits = useRef(new Set<() => void>());
  // #5571: the screen goes away by any road (a tab, the trail, the browser's «Назад») — the draft is saved on the way out (asked before `leaving` is set below)
  const persistNow = useRef<(how: "rest" | "leave" | "gone") => boolean>(() => true);
  useEffect(() => () => void persistNow.current("gone"), []);
  useEffect(() => {
    const all = waits.current;
    leaving.current = false;
    return () => {
      leaving.current = true;
      for (const stop of all) stop();
    };
  }, []);
  const later = (f: () => void, ms: number) => {
    let stop = () => {};
    const id = setTimeout(() => {
      stop = whenNoLayer(() => {
        waits.current.delete(cancel);
        f();
      });
    }, ms);
    const cancel = () => {
      clearTimeout(id);
      stop();
      waits.current.delete(cancel);
    };
    waits.current.add(cancel);
    return cancel;
  };
  const holdLinked = (then?: () => unknown, leaves = false): boolean => {
    if (linkedHeld.current) {
      // answered, the window is on its way out: a second tap on its button falls through onto the bar under it — not a press of «Отправить» or «Готово»
      if (then && !linkedHeld.current.answered) Object.assign(linkedHeld.current, { then, leaves });
      return true;
    }
    const at = qtyAsked.current, l = at && option.lines.find((x) => x.id === at.id);
    if (signed || tplEdit || !at || !l || String(l.quantity) === at.qty) return false;
    const line = { id: l.id, from: at.qty, to: String(l.quantity) }, asks = linkedQtyOf(db, existing, option.lines, l.id, at.qty);
    at.qty = line.to;
    if (!asks) return false;
    linkedHeld.current = { then, leaves };
    Keyboard.dismiss();
    setLinked({ ask: asks, line });
    // never over another window (a menu, a sheet on its way out)
    later(() => setLinkedUp(true), 0);
    return true;
  };
  /** a tap on the bottom bar that began while the answered window was leaving: the second one of a double tap on its button, lifted when the window has gone
   *  already. When it BEGAN decides; the next tap is a press as ever */
  const lateTap = useRef(false);
  const onBar = (f: () => void) => () => {
    const late = lateTap.current || !!linkedHeld.current?.answered;
    lateTap.current = false;
    if (!late) f();
  };
  /** the related lines were changed by the answer given on the way out */
  const linkedOut = useRef(false);
  const answerLinked = (change: boolean) => {
    const held = linkedHeld.current;
    if (!linked || !linkedUp || !held || held.answered) return;
    held.answered = true;
    linkedOut.current = false;
    setLinkedUp(false);
    // the net for a lost «the window has gone»: what was pressed is done, «Готово» is never dead
    later(linkedExited, motion.durSlow * 2);
    if (!change) return;
    const ws = linkedWrites(linked.ask, linked.line, option.lines);
    setOption((o) => ({ ...o, lines: writeLinked(o.lines, ws) }));
    const undo = () => toast.show(t("est.linked.done", { n: ws.length }), localUndo(() => {
      setOption((o) => ({ ...o, lines: writeLinked(o.lines, ws, true) }));
      if (qtyAsked.current?.id === linked.line.id) qtyAsked.current.qty = linked.line.from;
    }));
    // saved right after: the save's own «Вернуть» takes all of it back; not saved after all — this one is shown then
    linkedOut.current = held.leaves === true;
    if (held.leaves) Object.assign(held, { undo, stands: () => optionNow.current.lines.some((l) => ws.some((w) => w.id === l.id && String(l.quantity) === w.to)) });
    else undo();
  };
  const optionNow = useRef(option);
  optionNow.current = option;
  const linkedExited = () => {
    const held = linkedHeld.current;
    if (!held?.answered) return;
    linkedHeld.current = null;
    const done = held.then?.();
    if (!held.undo) return;
    void Promise.resolve(done).then(() => {
      // (a window the save has just opened — the address, a question — goes first)
      if (!leaving.current) later(() => { if (!leaving.current && held.stands!()) held.undo!(); }, motion.durFast);
    });
  };
  /** «Кол-во» was left: asked once no window, menu or other screen is over the estimate */
  const [qtyLeft, setQtyLeft] = useState<string | null>(null);
  useEffect(() => {
    if (!qtyLeft || !focused) return;
    // a press that took the focus away goes first (it asks by itself, and is done after the answer)
    return later(() => {
      setQtyLeft(null);
      if (latest.current.openId === qtyLeft) latest.current.holdLinked();
    }, motion.durBase);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qtyLeft, focused]);
  const leaveRow = (quiet = false, then?: () => unknown): boolean => {
    if (holdLinked(then)) return false;
    const r = settleNow(quiet);
    if (!r.closed) return false;
    if (r.option !== option) setOption(() => r.option);
    setWantCatalog(r.wantCatalog);
    setOpenId(null);
    if (r.newItems.length) {
      const back = store.undoTogether(writeCatalog(r.newItems));
      const ids = new Set(r.newItems.map((i) => i.id));
      // too late for one of them: the lines keep their items
      toast.show(
        t("est.row.catalogAdded"),
        withAfter(back, () => setOption((o) => ({ ...o, lines: o.lines.map((x) => (x.catalogItemId && ids.has(x.catalogItemId) ? { ...x, catalogItemId: undefined } : x)) }))),
      );
    }
    return true;
  };
  const openRow = (id: string) => {
    if (signed) return;
    if (id === openId) return void latest.current.closeRow();
    if (!leaveRow(false, () => latest.current.openRow(id))) return;
    setFocusRow(null);
    setOpenId(id);
    // the shown layout: a list laid out by kinds (`autoGroups`) gives its lines the group's id there
    workSec.current = layoutOpt.lines.find((x) => x.id === id)?.sectionId;
  };
  /** #4590: the group the person works in — the last line opened or added there; the folded bar's «＋» adds to it */
  const workSec = useRef<string | undefined>(undefined);
  const addNew = (sectionId?: string, group: LineGroup = "service", /** the group worked in: one by kind is no section */ work = sectionId) => {
    if (!leaveRow(false, () => latest.current.addNew(sectionId, group, work))) return;
    const l = newLine(group, { unit: "ea", ...(sectionId ? { sectionId } : {}) });
    workSec.current = work;
    if (sectionId) setCollapsedIds((c) => c.filter((x) => x !== sectionId));
    setOption((o) => ({ ...o, lines: [...o.lines, l] }));
    setFocusRow({ id: l.id, field: "name" });
    setOpenId(l.id);
  };
  /** #5516: an expense of the catalog comes hidden from the client — said, with the way to show it; a whole template says nothing */
  const sayHidden = (made: CustomLine[]) => {
    const h = cameHidden(made);
    if (!h) return;
    const show = localUndo(() => setOption((o) => ({ ...o, lines: o.lines.map((l) => (h.ids.includes(l.id) ? withHidden(l, false) : l)) })));
    toast.show(h.name === null ? t("est5516.hiddenN", { n: h.ids.length }) : t("est5516.hidden", { name: h.name }), show, { act: t("est5516.show") });
  };
  const openCatalog = () => {
    if (leaveRow(false, () => latest.current.openCatalog())) setPicker("add");
  };
  /** #4590 (DS §8.2а): «Добавить · N» of the catalog sheet — every marked thing, in the order marked, into the group the sheet was
   *  opened for; one thing — its row opens (as one pick does); more — «Кол-во» of the first, «›» goes on to the next (the chain) */
  const fromCatalogMany = (keys: string[]) => {
    if (picker === null || (typeof picker === "object" && "replace" in picker)) return;
    const addTo = typeof picker === "object" && "addTo" in picker ? picker.addTo : undefined;
    const items = keys.map((k) => db.catalog.find((x) => x.id === k)).filter((x): x is NonNullable<typeof x> => !!x);
    const groups = items.map((it) => linesFromCatalog(it, db.catalog).map((l) => (addTo ? { ...l, sectionId: addTo } : l)));
    const made = groups.flat();
    setPicker(null);
    if (!made.length) return;
    setOption((o) => ({ ...o, lines: [...o.lines, ...made] }));
    sayHidden(made);
    // a kit comes folded (as one pick of it always did); the single things open one by one — «Кол-во», «›» to the next
    const ids = groups.filter((g) => g.length === 1).map((g) => g[0]!.id);
    if (!ids.length) return;
    afterPicker.current = () => {
      setQtyChain(ids.length > 1 ? ids : []);
      setFocusRow({ id: ids[0]!, field: "qty" });
      setOpenId(ids[0]!);
    };
  };
  const fromCatalog = (itemId: string) => {
    const it = db.catalog.find((x) => x.id === itemId);
    if (!it || picker === null) return;
    const target = typeof picker === "object" && "replace" in picker ? picker.replace : null;
    const addTo = typeof picker === "object" && "addTo" in picker ? picker.addTo : undefined;
    const made = linesFromCatalog(it, db.catalog).map((l) => (addTo ? { ...l, sectionId: addTo } : l));
    setPicker(null);
    if (target) {
      const old = option.lines.find((x) => x.id === target);
      if (!old || !made[0]) return;
      setOption((o) => ({ ...o, lines: o.lines.map((x) => (x.id === target ? replaceLine(x, made[0]!) : x)) }));
      // the price was to be checked — it is a new thing now; it is in the catalog already, nothing to save there
      setCheckPrice((ids) => ids.filter((x) => x !== target));
      setWantCatalog((ids) => ids.filter((x) => x !== target));
      // it became an expense hidden from the client: the same plate says so and keeps «Вернуть» of the replacement (rule 5); to show it — the row's own «Показать»
      const h = isHidden(old) ? null : cameHidden([replaceLine(old, made[0]!)]);
      // a hidden line took a thing with a price: the client sees it — said on the row, the plate keeps «Вернуть» of the replacement
      const seen = shownAgain(old, replaceLine(old, made[0]!));
      if (seen) setUnhiddenIds((ids) => [...ids.filter((x) => x !== target), target]);
      toast.show(h ? t("est5516.hidden", { name: h.name ?? "" }) : t("est.row.replaced"), localUndo(() => {
        setOption((o) => ({ ...o, lines: restoreLine(o.lines, old) }));
        if (seen) setUnhiddenIds((ids) => ids.filter((x) => x !== target));
      }));
      return;
    }
    setOption((o) => ({ ...o, lines: [...o.lines, ...made] }));
    sayHidden(made);
    // one thing — open, the focus in the quantity; a kit comes folded
    if (made.length === 1) {
      const id = made[0]!.id;
      afterPicker.current = () => {
        setFocusRow({ id, field: "qty" });
        setOpenId(id);
      };
    }
  };
  const clearRow = (id: string) => {
    const old = option.lines.find((x) => x.id === id);
    if (!old) return;
    setOption((o) => ({ ...o, lines: o.lines.map((x) => (x.id === id ? clearLine(x) : x)) }));
    setCheckPrice((ids) => ids.filter((x) => x !== id));
    setWantCatalog((ids) => ids.filter((x) => x !== id));
    setPicker(null);
    afterPicker.current = () => {
      setFocusRow({ id, field: "name" });
      setOpenId(id);
    };
    toast.show(t("est.row.replaced"), localUndo(() => setOption((o) => ({ ...o, lines: restoreLine(o.lines, old) }))));
  };
  /** «⋯ → Добавить в каталог» (E19): an action, not a switch that works when the row folds — the item is made now, the line gets the link, «Вернуть» takes both back */
  const addToCatalog = (id: string) => {
    if (signed || store.role === "tech") return;
    const l = option.lines.find((x) => x.id === id);
    if (!l || (l.catalogItemId && db.catalog.some((x) => x.id === l.catalogItemId))) return;
    const offer = catalogOffer(l, seeCosts);
    if (offer.state === "later") return void toast.show(t("est.row.catalogNeed"), undefined, { tone: "bad" });
    if (offer.state === "refused") return void toast.show(t(`est.row.refuse.${offer.reason}` as DictKey), undefined, { tone: "bad" });
    const item: CatalogItem = { id: uid(), ...offer.item };
    const back = store.saveCatalogItem(item);
    setOption((o) => ({ ...o, lines: o.lines.map((x) => (x.id === id ? { ...x, catalogItemId: item.id } : x)) }));
    toast.show(t("est.row.addedToCatalog"), withAfter(back, () => setOption((o) => ({ ...o, lines: o.lines.map((x) => (x.id === id && x.catalogItemId === item.id ? { ...x, catalogItemId: undefined } : x)) }))));
  };
  const rowAction = (id: string, a: RowAction) => {
    if (a === "delete") return removeLine(id);
    if (a === "replace") return setPicker({ replace: id });
    if (a === "move") return setMoveFor(id);
    if (a === "catalog") return addToCatalog(id);
    if (a === "hide" || a === "show") {
      if (signed) return;
      const was = option.lines.find((x) => x.id === id);
      if (!was) return;
      if (setHidden(option.lines, id, a) === "needZero") return void toast.show(t("est.row.hideNeedZero"), undefined, { tone: "bad" });
      setOption((o) => {
        const next = setHidden(o.lines, id, a);
        return next === "needZero" ? o : { ...o, lines: next };
      });
      if (a === "hide") setUnhiddenIds((ids) => ids.filter((x) => x !== id));
      // a full swipe runs it with no second press (#5146): the way back is in the toast (rule 5); #5571: what is hidden the client cannot choose — said in
      // the same toast, one «Вернуть» for both
      toast.show(t(a === "show" ? "est.row.shownToast" : was.optional ? "est.row.hiddenChoiceToast" : "est.row.hiddenToast"), hideBack(was));
      return;
    }
    const d = duplicateLine(option.lines, id);
    if (!d) return;
    if (shownAgain(option.lines.find((x) => x.id === id)!, d.lines.find((x) => x.id === d.copyId)!)) setUnhiddenIds((ids) => [...ids, d.copyId]);
    setOption((o) => ({ ...o, lines: duplicateLine(o.lines, id, () => d.copyId)?.lines ?? o.lines }));
    toast.show(t("est.row.duplicated"), localUndo(() => setOption((o) => ({ ...o, lines: dropLine(o.lines, d.copyId) }))));
  };
  /* ---- sections (DS §8.5): every change undoes itself only (the layout it changed), never the whole document ---- */
  /** the kinds as the prototype calls them: «Услуги» is «Другое» here (#5571); the client's paper keeps its own words */
  const kindName = (k: LineGroup) => t(`est.sec.${k}`);
  const secTitle = (x: EstimateSection) => x.title ?? (x.kind && x.kind !== "module" ? kindName(x.kind) : t("est.sec.untitled"));
  // «Вернуть» takes back this change only (what the person did to the layout meanwhile stays — #1227, #1231, #1241)
  const showUndo = (text: DictKey, before: Opt, after: Opt) => {
    const restore = layoutUndo(before, after);
    toast.show(t(text), localUndo(() => setOption((o) => restore(o))));
  };
  const addSectionBtn = (parentId?: string) => {
    if (signed || !leaveRow(false, () => latest.current.addSectionBtn(parentId))) return;
    const r = addSection(parentId ? layoutOpt : option, { parentId });
    if (!r) return void toast.show(t("est.sec.limit"), undefined, { tone: "bad" });
    setOption(() => r.option);
    setCollapsedIds((c) => c.filter((x) => x !== parentId));
    setRenamingId(r.id);
  };
  const layoutBtn = () => {
    if (signed || !leaveRow(false, () => latest.current.layoutBtn())) return;
    const next = layoutByKind(option);
    if (!next) return void toast.show(t(canAddSection(option) ? "est.sec.nothingToLay" : "est.sec.limit"), undefined, { tone: "bad" });
    setOption(() => next);
    showUndo("est.sec.laidOut", option, next);
  };
  /** #4590 (founder 17.12, #4588 п.1 «Б»): add right in a group — its own section; a group laid out by itself (the kinds of a list
   *  with no sections, `autoGroups`) is no section of the option: the new line takes that group's kind and stands in it */
  const addHere = (id?: string) => {
    const own = !!id && (option.sections ?? []).some((x) => x.id === id);
    const kind = id && !own ? layoutOpt.sections?.find((x) => x.id === id)?.kind : undefined;
    if (kind && kind !== "module") {
      addNew(undefined, kind as LineGroup, id);
      return;
    }
    addNew(own ? id : undefined);
  };
  /** «Каталог» of a group: into its own section; a group by kind is no section — the thing goes by its own kind (no made-up id) */
  const catalogHere = (id?: string) => {
    if (!leaveRow(false, () => latest.current.catalogHere(id))) return;
    workSec.current = id;
    const own = !!id && (option.sections ?? []).some((x) => x.id === id);
    setPicker(own ? { addTo: id } : "add");
  };
  /** the folded bar's «＋»: the group worked in last, while it shows its «＋» row; else the last group of the list (`addTarget`) */
  const addWhereWorking = () => addHere(addTarget(view, workSec.current));
  const sectionAction = (id: string, a: SectionAction) => {
    const option = layoutOpt; // the shown layout: a move makes the auto groups the option's own
    if (signed) return;
    if (a === "rename") return setRenamingId(id);
    if (a === "addSub") return addSectionBtn(id);
    if (a === "up" || a === "down") {
      const peers = (option.sections ?? []).filter((x) => x.parentId === option.sections?.find((y) => y.id === id)?.parentId), at = peers.findIndex((x) => x.id === id);
      return void dropRow({ kind: "section", id, to: { parentId: peers[at]?.parentId, beforeId: (a === "up" ? peers[at - 1] : peers[at + 2])?.id } });
    }
    const next = deleteSection(option, id);
    setOption(() => next);
    showUndo("est.sec.deleted", option, next);
  };
  const doMove = (lineId: string, key: string) => {
    const option = layoutOpt; // the shown layout: a move makes the auto groups the option's own
    if (signed) return setMoveFor(null);
    const index = option.lines.findIndex((l) => l.id === lineId);
    const line = option.lines[index];
    if (!line) return;
    // the open document only (not saved yet): the screen's own state
    const back = localUndo(() => setOption((o) => putBack(o, lineId, { sectionId: line.sectionId, index })));
    setMoveFor(null);
    if (key === "__up__" || key === "__down__") {
      const dir = key === "__up__" ? -1 : 1;
      const next = shiftLine(option, lineId, dir);
      if (next === option) return;
      setOption(() => next);
      return void toast.show(t("est.sec.moved"), localUndo(() => setOption((o) => shiftLine(o, lineId, (dir * -1) as -1 | 1))));
    }
    const r = moveLine(option, lineId, { sectionId: key === "__none__" ? undefined : key });
    // only a real refusal speaks; «moved» is said only after a move
    if (!r.ok) return r.reason === "module" || r.reason === "moduleLine" ? void toast.show(t(r.reason === "moduleLine" ? "est.sec.moduleLineStays" : "est.sec.moduleBlocked"), undefined, { tone: "bad" }) : undefined;
    setOption(() => r.option);
    toast.show(t("est.sec.moved"), back);
  };
  /** a row was let go in the list (DS §14.6): the line or the section lands where the bar stood; «Вернуть» takes back this move only */
  const dropRow = (d: Drop): DropResult => {
    const option = layoutOpt; // the shown layout: a move makes the auto groups the option's own
    if (signed) return "same";
    const refuse = (why: string): DropResult => {
      // #4839: a line of the measurement stays in its own section; nothing is put into a module's section by hand
      toast.show(t(why === "moduleLine" ? "est.sec.moduleLineStays" : "est.sec.moduleBlocked"), undefined, { tone: "bad" });
      return "refused";
    };
    if (d.kind === "line") {
      const index = option.lines.findIndex((l) => l.id === d.id);
      const line = option.lines[index];
      if (!line) return "same";
      const r = moveLine(option, d.id, d.to);
      if (!r.ok) return r.reason === "module" || r.reason === "moduleLine" ? refuse(r.reason) : "same";
      // it came to the same order (the drop at the end of its own section, a slot just above itself…): not a move
      if (sameLayout(option, r.option)) return "same";
      setOption(() => r.option);
      toast.show(t("est.sec.moved"), localUndo(() => setOption((o) => putBack(o, d.id, { sectionId: line.sectionId, index }))));
      return "moved";
    }
    const all = option.sections ?? [];
    const was = all.find((x) => x.id === d.id);
    const r = moveSection(option, d.id, d.to);
    if (!r.ok) return r.reason === "module" ? refuse(r.reason) : "same";
    if (!was || sameLayout(option, r.option)) return "same";
    setOption(() => r.option);
    // «Вернуть» puts this section (with its subsections) back before the one that stood after its family — nothing else changes
    const family = new Set([d.id, ...all.filter((x) => x.parentId === d.id).map((x) => x.id)]);
    const next = all.slice(all.findIndex((x) => x.id === d.id) + 1).find((x) => !family.has(x.id) && (x.parentId ?? undefined) === (was.parentId ?? undefined));
    toast.show(t("est.sec.moved"), localUndo(() => setOption((o) => {
      const back = moveSection(o, d.id, { parentId: was.parentId, beforeId: next?.id });
      return back.ok ? back.option : o;
    })));
    return "moved";
  };
  // the rows are memoised: they get ONE object whose functions never change and always call the latest ones
  const openInCatalog = (id: string) => {
    const cid = option.lines.find((l) => l.id === id)?.catalogItemId;
    const it = db.catalog.find((x) => x.id === cid);
    if (it && ctx) trips.set(ctx, itemMoney(it));
    if (cid) router.push(`/catalog/${cid}`);
  };
  // #5569: the person went to an item of the price list from a line — back here (or opened again after the app was closed there), its lines take the cost and the
  // price nobody typed, «Вернуть». Only those items: what another phone changed meanwhile waits, as before. Only a draft (a sent and a signed one are as they
  // went), never a template's lines; who does not see our costs — now or when the editor opened (the lines came without them) — has nothing changed
  const [sawCosts] = useState(seeCosts);
  const takes = sawCosts && seeCosts && !tplEdit && !signedNow && (!existing || (existing.status === "draft" && !existing.pricesHidden && !isForeign(existing)));
  const listHere = db.catalog.length > 0;
  useEffect(() => {
    // the price list is not on the phone yet: the trip waits
    if (!focused || !ctx || !listHere) return;
    const visited = trips.of(ctx);
    if (!visited.length) return;
    trips.set(ctx, null);
    if (!takes) return;
    const typing = new Set(badFields.current);
    const got = takeFromCatalog(doc, {
      visited, catalog: db.catalog, history: db.costHistory, module: (l, was) => catalogLineOf(db, l, was),
      typing: (id) => typing.has(`${id}:cost`) || typing.has(`${id}:price`),
    });
    if (!got) return;
    setDoc((d) => putTaken(d, got.lines));
    if (got.unhidden.length) setUnhiddenIds((ids) => [...ids, ...got.unhidden]);
    toast.show(t("est5569.taken"), localUndo(() => {
      setDoc((d) => putTakenBack(d, got.lines));
      if (got.unhidden.length) setUnhiddenIds((ids) => ids.filter((x) => !got.unhidden.includes(x)));
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, listHere]);
  /** «›» in «Кол-во» of a line that came from a template: the next one opens with the cursor in its «Кол-во» */
  const nextQty = (id: string) => {
    if (!leaveRow(false, () => latest.current.nextQty(id))) return;
    // the next one was deleted meanwhile: the row only closes
    if (!option.lines.some((l) => l.id === id)) return;
    setFocusRow({ id, field: "qty" });
    setOpenId(id);
  };
  /** #4590 (DS §8.2а): «Ввод» in a line's price — the next line right after it, in the same group (a measurement's line — «без
   *  раздела»: the module leads its section); the open one settles first (a blank one goes by itself) */
  const nextLine = (id: string) => {
    const cur = option.lines.find((l) => l.id === id);
    const was = option.lines.indexOf(cur as CustomLine);
    if (signed || !cur || !leaveRow(false, () => latest.current.nextLine(id))) return;
    const l = newLine(cur.group, { unit: "ea", ...(cur.sectionId && !cur.source ? { sectionId: cur.sectionId } : {}) });
    workSec.current = layoutOpt.lines.find((x) => x.id === id)?.sectionId;
    setOption((o) => ({ ...o, lines: insertAfter(o.lines, id, l, was) }));
    setFocusRow({ id: l.id, field: "name" });
    setOpenId(l.id);
  };
  const closeRow = () => void leaveRow(false, () => latest.current.closeRow());
  const latest = useRef({ closeRow, addNew, openCatalog, addSectionBtn, layoutBtn, catalogHere, holdLinked, openId, openRow, leaveRow, patchLine, rowAction, openInCatalog, sectionAction, nextQty, nextLine, doMove, toNextProblem: (_id: string) => {} });
  latest.current = { closeRow, addNew, openCatalog, addSectionBtn, layoutBtn, catalogHere, holdLinked, openId, openRow, leaveRow, patchLine, rowAction, openInCatalog, sectionAction, nextQty, nextLine, doMove, toNextProblem: latest.current.toNextProblem };
  const sectionApi = useMemo<SectionApi>(
    () => ({
      // folding a section closes the open row first: a wrong row speaks and stays, the section does not fold over it
      toggle: (id) => {
        const fold = () => {
          if (latest.current.leaveRow(false, fold)) setCollapsedIds((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
        };
        fold();
      },
      action: (id, a) => latest.current.sectionAction(id, a),
      rename: (id, title) => {
        // a group by kind is shown, not kept (`autoGroups`): its name makes the layout the option's own, as a move does
        setOption((o) => renameSection(autoGroups(o) ?? o, id, title));
        setRenamingId(null);
      },
    }),
    [],
  );
  const markTouchInOpen = useMemo(() => () => {
    touchInOpen.current = Date.now();
  }, []);
  const rowApi = useMemo<RowApi>(
    () => ({
      open: (id) => latest.current.openRow(id),
      close: () => latest.current.closeRow(),
      qtyLeft: (id) => setQtyLeft(id),
      change: (id, patch) => latest.current.patchLine(id, patch),
      // #5146: spent asks — the counter stays, so the next one is a new number
      revealed: () => setRevealRow((r) => ({ id: "", n: r.n })),
      action: (id, a) => latest.current.rowAction(id, a),
      bad: (id, field, bad) => {
        if (bad) return void badFields.current.add(`${id}:${field}`);
        if (badFields.current.delete(`${id}:${field}`)) setLineStop((x) => (x?.id === id ? null : x));
      },
      openInCatalog: (id) => latest.current.openInCatalog(id),
      nextQty: (id) => latest.current.nextQty(id),
      nextLine: (id) => latest.current.nextLine(id),
      nextProblem: (id) => latest.current.toNextProblem(id),
      // «⋯ → Выше / Ниже»: the same move as the sheet's «Выше» / «Ниже» (its «Вернуть»)
      shift: (id, dir) => latest.current.doMove(id, dir < 0 ? "__up__" : "__down__"),
    }),
    [],
  );
  // «Варианты для клиента» (DS §8.10): the copy goes after the open row is settled (a wrong row speaks and stays)
  const afterAsk = useRef({ addOption: () => {}, removeOption: (_id: string) => {}, openTemplates: () => {}, pickOption: (_id: string) => {}, goProblem: (_list: typeof queue) => {} });
  const addOption = () => {
    if (doc.options.length >= MAX_OPTIONS) return void toast.show(t("est.var.max"), undefined, { tone: "bad" });
    if (!leaveRow(false, () => afterAsk.current.addOption())) return;
    const id = option.id;
    const name = nextOptionName(doc.options);
    // the copy is made from the document as the settled row leaves it (a blank row gone, a catalog link on its line):
    // the updater runs after leaveRow's own, so `d` holds the settled option
    setDoc((d) => {
      if (d.options.length >= MAX_OPTIONS) return d;
      const from = d.options.find((o) => o.id === id);
      return from ? { ...d, options: [...d.options, cloneOption(from, name)] } : d;
    });
    setCur(doc.options.length);
    setVarAdded((n) => n + 1);
    toast.show(t("est.var.copied", { name, from: option.name }));
  };
  // what stands on the screen now — «Вернуть» is pressed later than the deletion, the person may have gone on
  const shown = useRef({ options: doc.options, chosen: option.id, open: !!openId });
  shown.current = { options: doc.options, chosen: option.id, open: !!openId };
  const removeOption = (id: string) => {
    if (doc.options.length < 2) return;
    if (!leaveRow(false, () => afterAsk.current.removeOption(id))) return;
    const at = doc.options.findIndex((o) => o.id === id);
    const wasChosen = option.id === id;
    // «Вернуть» puts back only this option at its place; the edits made since stay (DS §15.2)
    let removed: CustomOption | null = null;
    setDoc((d) => {
      const o = d.options.find((x) => x.id === id);
      if (!o || d.options.length < 2) return d;
      removed = o;
      return { ...d, options: withoutOption(d.options, id).options };
    });
    // the chosen one stays chosen; deleting the chosen one goes to its neighbour
    const rest = withoutOption(doc.options, id);
    const keep = rest.options.findIndex((o) => o.id === option.id);
    setCur(keep < 0 ? rest.cur : keep);
    // #5146: down to one — say what the client sees now
    toast.show(t(rest.options.length < 2 ? "est5146.var.oneLeft" : "est.var.deleted"), localUndo(() => {
      const now = shown.current;
      // to the one put back — only when it was the chosen one; a line open meanwhile keeps the person where he types
      const take = wasChosen && !now.open;
      const back = removed;
      const r = back && putOptionBack(now.options, back, at, now.chosen, take);
      if (!r) return void toast.show(t("common.undoLate"), undefined, { tone: "bad" }); // three are there again: say so, never in silence
      setDoc((d) => ({ ...d, options: putOptionBack(d.options, back, at, now.chosen, take)?.options ?? d.options }));
      setCur(r.cur);
    }));
  };
  /** «Из шаблона…» (the empty editor) and «⋯ → Добавить из шаблона…»: the open row settles first, then the list of templates */
  const openTemplates = () => {
    if (!leaveRow(false, () => afterAsk.current.openTemplates())) return;
    startInEditor.current = true;
    setPickOnly(true);
    setStartOpen(true);
  };
  /**
   * «Добавить из шаблона…» into a typed estimate (DS §8.13): only adds — the lines at the end, sections as sections, options by
   * number; «Добавлено позиций: N · Вернуть» takes out only what came (the edits since stay); «Кол-во» of the first that came
   */
  const addTemplate = (x: EstimateTemplate, typed: boolean) => {
    const r = fromTemplate(x.doc, db.catalog, x.costs ?? {}, keep, !!x.module, x.hiddenPrices, companyTax(db.company));
    const a = appendTemplate(doc, r.doc, cur);
    const before = doc.options.length;
    setDoc(a.doc);
    setCheckPrice((ids) => [...ids, ...r.checkPrice]);
    setUnhiddenIds((ids) => [...ids, ...r.unhidden]);
    const n = a.added.lineIds.length;
    const words = [
      typed ? t("est.tplIn.added", { n }) : t("est.tpl.applied", { name: x.name }),
      // a line whose catalog item is gone came at the template's price: say so here too (code review)
      ...(r.checkPrice.length ? [t("est.tpl.checkPrice", { n: r.checkPrice.length })] : []),
      ...(a.added.skipped.length ? [t("est.tplIn.skipped", { names: a.added.skipped.join(", ") })] : []),
    ].join(" · ");
    if (!typed) {
      // nothing was typed: no «Вернуть» — nothing to give back but the template itself (DS §8.13); it names the estimate
      if (!templateId) setTemplateId(x.id);
      if (!title.trim()) setTitle(x.name);
      toast.show(words);
    } else
      toast.show(
        words,
        localUndo(() => {
          const gone = new Set(a.added.lineIds);
          setDoc((d) => removeAppended(d, a.added));
          setCur((c) => Math.min(c, Math.max(0, before - 1)));
          setQtyChain([]);
          setCheckPrice((ids) => ids.filter((x) => !gone.has(x)));
          setUnhiddenIds((ids) => ids.filter((x) => !gone.has(x)));
          setFocusRow((f) => (f && gone.has(f.id) ? null : f));
          setOpenId((o) => (o && gone.has(o) ? null : o));
        }),
      );
    focusChain(a.added.chain);
  };
  const pickOption = (id: string) => {
    const i = doc.options.findIndex((o) => o.id === id);
    if (i < 0 || i === cur || !leaveRow(false, () => afterAsk.current.pickOption(id))) return;
    setCur(i);
  };
  const setRecommended = (id: string, on: boolean) => setDoc((d) => ({ ...d, options: recommend(d.options, id, on) }));
  const renameOption = (id: string, name: string) => setDoc((d) => ({ ...d, options: d.options.map((o) => (o.id === id ? { ...o, name } : o)) }));
  /** «Как увидит клиент» is open (#5146: the client's page full screen, features/estimate/ClientView); under it nothing of ours is drawn */
  const [clientScreen, setClientScreen] = useState(false);
  // #4403 (founder 14.12): the lines with a problem — a chip on the row (LineRow) and one line over the buttons for all of them (#5146); a press opens the
  // first such line at the field to fix, the next press the next one (round), in whichever option it stands
  const problems = useMemo(() => docProblems(doc, { costsVisible: seeCosts, clientScreen, catalog: db.catalog }), [doc, seeCosts, clientScreen, db.catalog]);
  const queue = useMemo(() => problemQueue(problems), [problems]);
  // the stop it showed last (by id: «next» is the next in the document after it, a fixed line does not make it skip one)
  const [probLast, setProbLast] = useState<{ lineId: string; kind: LineProblem } | null>(null);
  // the line the banner opened scrolls into view (the banner stands under the lines: on a phone the line may be off the screen)
  const [revealRow, setRevealRow] = useState<{ id: string; n: number; field?: "price" | "cost"; /** #5505: the jump of arrival */ instant?: true }>({ id: "", n: 0 });
  const docOrder = useMemo(() => doc.options.flatMap((o) => o.lines.map((l) => l.id)), [doc]);
  // #5381: came by a press on a line of the card — that line is open and in view (its option is picked above)
  // before the first paint (a layout effect): drawn first at its top, a long estimate on a busy phone stood there for as long as it takes to draw it again
  const lineAsked = useRef(false);
  useLayoutEffect(() => {
    if (lineAsked.current || !params.line) return;
    lineAsked.current = true;
    if (signed || !docOrder.includes(params.line)) return;
    setOpenId(params.line);
    workSec.current = layoutOpt.lines.find((x) => x.id === params.line)?.sectionId; // as `openRow`
    setRevealRow((r) => ({ id: params.line!, n: r.n + 1, instant: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const goProblem = (list = queue) => {
    const x = nextProblem(list, probLast, docOrder);
    if (!x) return;
    // as a tap on another row: the open one settles first (its catalog save; a wrong number keeps it open and says why)
    if (openId !== x.lineId && !leaveRow(false, () => afterAsk.current.goProblem(list))) return;
    setProbLast({ lineId: x.lineId, kind: x.kind });
    if (x.optionIndex !== cur) setCur(x.optionIndex);
    setOpenId(x.lineId);
    // #5146 п.9: not `focusRow` — the cursor at the mount started the keyboard together with the scroll; the row does both in turn
    setFocusRow(null);
    setRevealRow((r) => ({ id: x.lineId, n: r.n + 1, field: x.kind === "noPrice" ? "price" : "cost" }));
  };
  // what was pressed goes on after the answer (#5517) with the estimate as it is then
  afterAsk.current = { addOption, removeOption, openTemplates, pickOption, goProblem };
  /** #5146: «Далее» in the last field to fill of a line that line opened — the next one */
  latest.current.toNextProblem = (id: string) => goProblem(queue.filter((x) => x.lineId !== id));
  const ifAllRows = totalsRows({ totals, allOptional }).filter((r) => r.key === "ifAll");
  // «Только для вас» (#5146): counted only for who sees costs, never under «Как увидит клиент»; the sections as they are shown (`layoutOpt`)
  const own = ownProfit({ option: layoutOpt, settings: counted.settings, show: seeCosts && !clientScreen, title: secTitle, loose: t("est.sec.loose") });
  const toggleClientScreen = (on: boolean) => {
    setClientScreen(on);
    toast.show(t(on ? "est.client.onToast" : "est.client.offToast"));
  };

  // #1138: a tech saves a new estimate only where the server lets him (estimates_insert — a property he works at)
  // a signed estimate: its rows do not open (DS §8.3)
  // one rule with the card, /p/ and the PDF: a signature on it, or a status after signing (review of #1376)
  const signed = isSignedEstimate(existing);
  // #5146 (founder 23.12): one line names both, only what is missing; only «no price» stops the
  // send, who does not see costs has no word of them. The phone: in the bottom bar over the buttons, so nothing moves when it goes;
  // from 820 — over «Итого».
  // both at once — «Нет цены: 1 · себестоимости: 2», one line on a phone; the screen reader hears both whole
  const problemSaid = [...(problems.noPrice.length ? [t("est5146.noPrice", { n: problems.noPrice.length })] : []), ...(problems.noCost.length ? [t("est5146.noCost", { n: problems.noCost.length })] : [])];
  const problemFacts = problemSaid.length > 1 ? [problemSaid[0]!, t("est5146.noCostAfter", { n: problems.noCost.length })] : problemSaid;
  // #5314 (rule 33): something is not chosen — the way to choose stands here, in place of the prices: the estimate is saved as it is, then the
  // module's window; chosen — the draft is counted again and its card opens
  const hold = existing && !signed && !clientScreen && !tplEdit && openIds(doc).size ? estimateNotes(db, existing).find((n) => n.hold)?.hold : undefined;
  /** saved as it is, then the module's window: over this screen on the draft's own one (back — here), else in its place */
  const goHold = (href: string) => (home ? saved(() => router.push(href as Href)) : void save(false, undefined, href));
  /** #5314: what is not chosen stops the send — the main step is the choice, as on the estimate's card */
  const chooseFirst = home?.canSend && hold?.stops ? hold : undefined;
  const problemRow = hold ? (
      <Banner testID="est-open" tone="warn" compact wordBeside title={`${t("est.open.line")}: ${openIds(doc).size}`} action={home ? undefined : { label: t("est.open.choose"), onPress: onBar(() => goHold(hold.href)) }} />
    ) :
    problemFacts.length && !signed && !clientScreen ? (
      <Banner
        testID="est-problems"
        tone="warn"
        compact
        wordsInMenu
        title={problemSaid.join(" · ")}
        facts={problemFacts}
        action={{ label: t(problems.noPrice.length ? "est.np.action" : "est5146.setCost"), onPress: onBar(() => goProblem()) }}
      />
    ) : null;
  const clientLocked = !tplEdit && !canChangeEstimateClient(existing?.status);
  // #4499: the client's card this row opens — a client that is there (not a lead's one still to be made) and that this role sees
  // (a tech whose client is not his: no press — never a closed screen)
  const clientCard = customer && db.customers.some((c) => c.id === customer.id) && visibleClients(db, store.role).some((c) => c.id === customer.id) ? customer.id : undefined;
  // #1112: the lead's client to be — as it will be at «Готово» (the lead points at its property: a tech's visit of the lead counts)
  const hereDb = pendingLead && params.leadId ? { ...db, leads: db.leads.map((l) => (l.id === params.leadId ? { ...l, propertyId: pendingLead.propertyId } : l)) } : db;
  const mayHere = !!existing || canMakeEstimateAt(hereDb, { role: store.role, mode: store.mode, me: db.me }, property?.id);
  const ok = !!customer && !!property && hasContent(doc);
  /** what a press of «Сохранить» found missing (shown under it, the page scrolls there) and the nudge for the scroll */
  const [missing, setMissing] = useState<null | "client" | "lines">(null);
  const [revealTick, setRevealTick] = useState(0);
  const clientRef = useRef<ComponentRef<typeof View>>(null);
  const linesRef = useRef<ComponentRef<typeof View>>(null);
  // each hint goes when ITS thing is there (the client chosen, a line made), not only when everything is
  useEffect(() => {
    if (missing === "client" && customer) setMissing(null);
    if (missing === "lines" && hasContent(doc)) setMissing(null);
  }, [missing, customer, doc]);
  /** a second press while the first one saves (the buttons are always active) does nothing: no second estimate write, no second catalog item */
  const savingRef = useRef(false);
  const { wide, device } = useDevice();
  const { c } = useTheme();
  /** #2381: the edit of a saved estimate as it was saved (theirs taken, or «Сбросить правки»): the screen shows the store's estimate */
  const resetToSaved = (/** the variant on the screen stays */ here = false) => {
    const live = db.estimates.find((e) => e.id === estimateId);
    if (!live) return;
    const fresh = { estimateId, customerId: live.customerId, propertyId: live.propertyId, title: live.doc ? live.title : "", doc: live.doc ? (JSON.parse(JSON.stringify(live.doc)) as EstimateDoc) : newDoc(db.company?.estimate.depositBps), templateId: live.templateId, checkPrice: [] as string[] };
    dropDraft();
    typed.clear();
    setDraft(undefined);
    setOpened({ snapshot: draftSnapshot(fresh), restored: false });
    // another version is on the screen: «как было при открытии» is this one now
    setAtOpen(openedAs({ ...fresh, wantCatalog: [] }, markOf(live)));
    saves.current.snap = null;
    setHoldUp(null);
    setBaseSavedAt(markOf(live));
    setBaseServer(live.serverVersion);
    setClientFrom(clientOpened(live));
    setDoc(fresh.doc);
    // the open line's quantity is the saved one now: nobody changed it here — nothing to ask about (#5517)
    const at = qtyAsked.current && fresh.doc.options.flatMap((o) => o.lines).find((l) => l.id === qtyAsked.current!.id);
    qtyAsked.current = at ? { id: at.id, qty: String(at.quantity) } : null;
    const stay = here ? fresh.doc.options.findIndex((o) => o.id === option.id) : -1;
    setCur(stay >= 0 ? stay : Math.max(0, fresh.doc.options.findIndex((o) => o.recommended)));
    setTitle(fresh.title);
    setCustomerId(fresh.customerId);
    setPropertyId(fresh.propertyId);
    setTemplateId(fresh.templateId);
    setCheckPrice([]);
    setWantCatalog([]);
  };
  // #5245 С6: the estimate got another client (a moved lead, an edit on another phone) and nobody chose one here — the editor goes on with him,
  // his address, his tax and Terms, and says so
  const next = customerId && propertyId && existing?.status !== "approved" && !keptAside && !tplEdit ? clientToFollow(db, existing, { customerId, propertyId }, clientFrom, clientLocked) : undefined;
  const nextClient = next ? db.customers.find((x) => x.id === next.customerId) : undefined;
  /** the estimate's client as of the last render: what a question on the screen was opened over may be old by its answer */
  const clientNow = useRef<EstimateClientAt | undefined>(undefined);
  clientNow.current = existing;
  /** #5505: …and the whole of it */
  const liveNow = useRef(existing);
  liveNow.current = existing;
  const clientMoved = () => !!existing && !!clientNow.current && (clientNow.current.customerId !== existing.customerId || clientNow.current.propertyId !== existing.propertyId);
  /** …and what the person pressed is not done: why (the screen shows him by then, the next press goes with him) */
  const sayMoved = () => {
    const his = db.customers.find((x) => x.id === clientNow.current?.customerId);
    toast.show(his ? t("ue.clientChanged", { name: his.name }) : t("k1.conflictQ"), undefined, { tone: "bad" });
  };
  useEffect(() => {
    if (!next || !nextClient || !existing) return;
    const other = !sameClient(db, customerId, next.customerId);
    // no edits here and another save there: the whole estimate as it is now
    if (!dirty && markOf(existing) !== baseSavedAt) resetToSaved();
    else {
      // Terms nobody touched follow him — of an estimate sent meanwhile too: this text is the first client's
      const terms = other && doc.terms !== undefined ? store.estimateTermsOnClientChange(doc.terms, { from: { customerId, leadId: leadOf }, to: { customerId: next.customerId, leadId: leadOf } }) : doc.terms;
      const his = terms === doc.terms ? doc : { ...doc, terms };
      // only the client moved: that alone is no edit of the person's
      if (!dirty) setOpened({ snapshot: draftSnapshot({ ...held, ...next, doc: his }), restored: false });
      setDoc(his);
      setCustomerId(next.customerId);
      setPropertyId(next.propertyId);
      setClientPicker(false);
      setClientFrom(clientOpened(existing));
    }
    if (other) toast.show(t("ue.clientChanged", { name: nextClient.name }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next?.customerId, next?.propertyId, nextClient?.id]);
  // #5505: another device saved this estimate while it is open here. No edits and no field in hand — the version of now, in place (the open row
  // and the scroll stay); with edits — a quiet line, and «Готово» compares the two
  const behind = !!existing && isEditCtx(ctx) && !tplEdit && !keptAside && baseSavedAt !== undefined && markOf(existing) !== baseSavedAt;
  const nowMark = markOf(existing);
  const follow = useRef<() => boolean>(() => false);
  follow.current = () => {
    if (savingRef.current || refused || linkedHeld.current || draftSnapshot(held) !== opened.snapshot || badFields.current.size || Object.values(typed.rows).some(Boolean) || focusedInput()) return false;
    resetToSaved(true);
    return true;
  };
  /** the new version waits for the field to be left: said meanwhile, never in silence */
  const [heldBack, setHeldBack] = useState(false);
  useEffect(() => {
    if (!behind || dirty || follow.current()) return setHeldBack(false);
    setHeldBack(!savingRef.current);
    // a field is in hand: once it is left (typed in it — these are edits, `dirty`)
    const id = setInterval(() => void (follow.current() && clearInterval(id)), FOLLOW_MS);
    return () => clearInterval(id);
  }, [behind, dirty, nowMark]);
  const keepAside = () => {
    const live = db.estimates.find((e) => e.id === estimateId);
    if (!live) return;
    const fresh = { estimateId, customerId: live.customerId, propertyId: live.propertyId, title: live.doc ? live.title : "", doc: live.doc ? (JSON.parse(JSON.stringify(live.doc)) as EstimateDoc) : newDoc(db.company?.estimate.depositBps), templateId: live.templateId, checkPrice: [] as string[] };
    // the draft list is not touched: «restored» keeps this place's draft as it is (nextDrafts)
    setOpened({ snapshot: draftSnapshot(fresh), restored: true });
    setKeptAside(true);
    typed.clear();
    setDoc(fresh.doc);
    setCur(Math.max(0, fresh.doc.options.findIndex((o) => o.recommended)));
    setTitle(fresh.title);
    setCustomerId(fresh.customerId);
    setPropertyId(fresh.propertyId);
    setClientFrom(clientOpened(live));
    setTemplateId(fresh.templateId);
    // (Б-1 of review 3: every part of the held state as in the snapshot — a «проверить цену» or «в каталог» of the edit left on the
    // screen made the screen differ from the snapshot, and the draft was overwritten with the signed estimate)
    setCheckPrice([]);
    setWantCatalog([]);
    toast.show(t("k1.kept"));
  };
  /** Б-2 of review 3 (rule 5): «Сбросить правки» of an estimate kept aside — asked in the window first */
  const dropKept = async () => {
    const k = await ask({ title: t("k1.cancelQ"), text: t("k1.dropKeptText"), actions: [{ key: "back", label: t("k1.back"), tone: "cancel", testID: "k1-kept-reset-no" }, { key: "yes", label: t("k1.reset"), tone: "danger", testID: "k1-kept-reset-yes" }], testID: "k1-kept-reset-ask" });
    if (k !== "yes") return;
    dropDraft();
    setKeptAside(false);
  };
  /** «Отменить» (founder 21.11: «отменяет все мои действия» · «Отменить спрашивает подтверждение — да»): the window in the middle
   *  (DS Б3); yes — the edits on the phone go, the estimate stays as saved (a new one is not made), the screen closes */
  const cancelEdits = async () => {
    const k = await ask({
      title: t("k1.cancelQ"),
      text: existing ? t("k1.cancelText") : t("k1.cancelTextNew"),
      actions: [{ key: "back", label: t("k1.keepEditing"), tone: "cancel", testID: "k1-cancel-no" }, { key: "yes", label: t("k1.cancelYes"), tone: "danger", testID: "k1-cancel-yes" }],
      testID: "k1-cancel-ask",
    });
    if (k !== "yes") return;
    leaving.current = true;
    dropDraft();
    back();
  };
  /** #5571 «⋯ → Вернуть как было при открытии»: a draft has saved itself meanwhile — the estimate as it was is written over it, a save as any
   *  other. Nothing was saved yet — the edits go from the phone and nothing is written. The screen stays open */
  const revertToOpen = async () => {
    const was = atOpen;
    if (!was) return;
    const k = await ask({
      title: t("as5571.revertQ"), text: t("as5571.revertText"),
      actions: [{ key: "back", label: t("common.cancel"), tone: "cancel", testID: "k1-cancel-no" }, { key: "yes", label: t("as5571.revertYes"), tone: "danger", testID: "k1-cancel-yes" }],
      testID: "k1-cancel-ask",
    });
    if (k !== "yes" || leaving.current) return;
    typed.clear();
    badFields.current.clear();
    setLineStop(null);
    setOpenId(null);
    qtyAsked.current = null;
    setDoc(was.doc);
    setCur((i) => Math.min(i, was.doc.options.length - 1));
    setTitle(was.title);
    setCustomerId(was.customerId);
    setPropertyId(was.propertyId);
    setTemplateId(was.templateId);
    setCheckPrice(was.checkPrice);
    setWantCatalog(was.wantCatalog ?? []);
    saves.current.snap = null;
    setHoldUp(null);
    if (markOf(liveNow.current) === was.mark) {
      dropDraft();
      setOpened({ snapshot: was.snapshot, restored: false });
    } else setSaveTick((n) => n + 1);
  };
  /** #5571: «Отменить» of a new estimate that is saved already — it goes to «Корзина», with «Вернуть» */
  const dropMade = async () => {
    if (!madeId) return;
    const k = await ask({
      title: t("as5571.dropQ"), text: t("as5571.dropText"),
      actions: [{ key: "back", label: t("common.cancel"), tone: "cancel", testID: "k1-cancel-no" }, { key: "yes", label: t("as5571.dropYes"), tone: "danger", testID: "k1-cancel-yes" }],
      testID: "k1-cancel-ask",
    });
    if (k !== "yes" || leaving.current) return;
    leaving.current = true;
    dropDraft();
    toast.show(t("c5432.gone.estimate"), store.trashRecords("estimate", [madeId]));
    back();
  };
  const closeNow = useRef<(proceed: () => void) => Promise<void>>(async () => {});
  /** «×» of a saved estimate with edits (founder 21.11: «когда выхожу, я могу их отменить»): save, take them back, or stay.
   *  A new estimate leaves as before — its draft waits on the phone (#760). */
  const close = async (proceed: () => void = back): Promise<void> => {
    if (holdLinked(() => closeNow.current(proceed), true)) return;
    // #5571: a draft is saved on the way out and nothing is asked; what could not be saved waits on the phone, and that is said
    if (auto) {
      // the related lines were changed by the answer on the way out: that is said, with «Вернуть» — of all this save wrote, if nothing was saved here before it
      const back: GuardedUndo[] = [];
      const ok = persist("leave", linkedOut.current && !saves.current.any ? back : undefined);
      leaving.current = true;
      if (!ok && existing) toast.show(t("k1.kept"));
      else if (back.length) toast.show(savedWords(saves.current.linked), store.undoTogether(back));
      return proceed();
    }
    if (!(existing && dirty)) {
      leaving.current = true;
      return proceed();
    }
    const k = await ask({
      title: t("k1.closeQ"),
      text: t("k1.closeText"),
      actions: [{ key: "save", label: t("ue.save"), tone: "primary", testID: "k1-close-save" }, { key: "drop", label: t("k1.cancelYes"), tone: "danger", testID: "k1-close-drop" }, { key: "back", label: t("k1.keepEditing"), tone: "cancel", testID: "k1-close-back" }],
      testID: "k1-close-ask",
    });
    if (k === "save") await save(false);
    else if (k === "drop") {
      dropDraft();
      leaving.current = true;
      proceed();
    }
  };
  closeNow.current = close;
  /** «Сделать копию с правками» (#2381 §11 п.2): a NEW estimate from the edits — the same client and property, no lead (it is won),
   *  no template; the edit's draft goes only once the copy is in; «Отменить» on the toast takes the copy out and the draft back */
  const copyWithEdits = (clean: EstimateDoc, cust: { id: string; name: string }, prop: { id: string }) => {
    // #5245: the client changed under the question — never a copy to the first one
    if (clientMoved()) return void sayMoved();
    const id = uid();
    const was = drafts.list.find((x) => x.ctx === ctx);
    // Р8: the copy is a NEW estimate — the company's Terms in its client's language (termsForNew), not the signed one's
    const doc2: EstimateDoc = { ...clean, terms: store.estimateTerms({ customerId: cust.id }).text };
    const undo = store.saveEstimate({ id, customerId: cust.id, propertyId: prop.id, doc: doc2, title: titleToSave(title, doc2, t("ue.title"), existing?.doc) });
    if (undo === NO_UNDO) return void toast.show(t("k1.refused"), undefined, { tone: "bad" });
    leaving.current = true;
    dropDraft();
    // the editor is closed by the time «Отменить» is pressed: the edit goes back to the device straight (not through this screen's list)
    toast.show(t("k1.copied"), withAfter(undo, () => void (was && restoreDraftOnDevice(keyOfDrafts, was))));
    router.replace(`/estimate/${id}`);
  };
  /** #2381: «Сохранено» is never said where the edits did not go in; the edits stay on the phone (spec §10–11, review 2) */
  const askSigned = async (clean: EstimateDoc, cust: { id: string; name: string }, prop: { id: string }) => {
    const k = await ask({ title: t("k1.signedQ"), text: t("k1.signedText"), actions: [{ key: "copy", label: t("k1.copy"), tone: "primary", testID: "k1-signed-copy" }, { key: "keep", label: t("k1.keepDraft"), tone: "cancel", testID: "k1-signed-keep" }], testID: "k1-signed-ask" });
    if (k === "copy") copyWithEdits(clean, cust, prop);
    else keepAside();
  };
  const askMissing = async (clean: EstimateDoc, cust: { id: string; name: string } | undefined, prop: { id: string } | undefined) => {
    const k = await ask({ title: t("k1.missingQ"), text: t("k1.missingText"), actions: [...(cust && prop ? [{ key: "copy", label: t("k1.copyNew"), tone: "primary" as const, testID: "k1-missing-copy" }] : []), { key: "reset", label: t("k1.reset"), tone: "danger", testID: "k1-missing-reset" }, { key: "back", label: t("k1.back"), tone: "cancel", testID: "k1-missing-back" }], testID: "k1-missing-ask" });
    if (k === "copy" && cust && prop) copyWithEdits(clean, cust, prop);
    else if (k === "reset") {
      leaving.current = true;
      dropDraft();
      back();
    }
  };
  /** what stands between «Готово» and the save — editSession.gateBeforeSave; "go" — save */
  const checkBeforeSave = async (clean: EstimateDoc, cust: { id: string; name: string }, prop: { id: string }, answered: "await" | undefined, send: boolean, to?: string, stays = false): Promise<"go" | "stop" | "same" | { /** «Взять»: the version it goes over */ over: Estimate }> => {
    const live = db.estimates.find((e) => e.id === estimateId);
    const g = gateBeforeSave({ isEdit: isEditCtx(ctx), live, base: baseSavedAt, dirty, storeLoaded: store.companyLoaded });
    // the question answered already («Сохранить и снять подпись» at the opening): not asked a second time (review 3)
    if (g === "go" || (g === "await" && answered === "await")) return "go";
    if (g === "wait") {
      toast.show(t("k1.wait"), undefined, { tone: "bad" });
      return "stop";
    }
    if (g === "missing") {
      await askMissing(clean, cust, prop);
      return "stop";
    }
    if (g === "signed") {
      await askSigned(clean, cust, prop);
      return "stop";
    }
    if (g === "await") {
      const may = awaitChoice(db, db.me, store.role);
      const k = await ask({ title: t("k1.awaitQ"), text: t(may.text), actions: [...(may.unsign ? [{ key: "save", label: t("k1.saveUnsign"), tone: "danger" as const, testID: "k1-await-save" }] : []), { key: "copy", label: t("k1.copy"), tone: may.unsign ? undefined : "primary", testID: "k1-await-copy" }, { key: "back", label: t("k1.back"), tone: "cancel", testID: "k1-await-back" }], testID: "k1-await-ask" });
      if (k === "copy") copyWithEdits(clean, cust, prop);
      return k === "save" ? "go" : "stop";
    }
    const { k, seen } = await askVersions(live!, { title: titleToSave(title, clean, t("ue.title"), live!.doc), doc: clean, customerId: cust.id, propertyId: prop.id });
    // sent or signed under the question: that is another question, asked by the next press
    if (takeMine(k) && (!seen || liveNow.current?.status !== live!.status || seen.status !== live!.status)) {
      toast.show(t("c5526.moved"), undefined, { tone: "bad" });
      return "stop";
    }
    if (k === "keep") resetToSaved(true);
    // the same on both sides: nothing is written over it (a sent one stays sent) — closed as saved
    if (k === "same" && stays) {
      resetToSaved(true);
      return "same";
    }
    if (k === "same") {
      dropDraft();
      leaving.current = true;
      router.replace(to ? (to as Href) : `/estimate/${estimateId}${send && canSeeClientLinkOf(db, store.role, live) ? "?send=1" : ""}`);
    }
    // Р4: only «Взять с этого устройства» goes on; «✕» stays with the edits, nothing saved
    return takeMine(k) && seen ? { over: seen } : "stop";
  };
  /** #1832: «Готово» of an estimate in the red asks only when the loss is new or deeper than in the saved version (lossGrew); «Отправить»
   *  never asks (DS Б3: no dialog at the send) — the send sheet says it; who does not see costs — never */
  const askLoss = async (clean: EstimateDoc, send: boolean): Promise<"go" | "stop"> => {
    // #5571: a draft is saved by itself long before «Готово» — its loss is said where it is sent (the send sheet)
    if (send || auto) return "go";
    const loss = lossCheck(clean, seeCosts);
    if (!loss || !lossGrew(existing?.doc ? lossCheck(existing.doc, seeCosts) : null, loss)) return "go";
    const k = await ask({
      title: t("est.loss.saveQ"),
      text: lossWords(loss, t, docMoney),
      actions: [{ key: "back", label: t("k1.back"), tone: "cancel", testID: "est-loss-back" }, { key: "go", label: t("est.loss.save"), tone: "primary", testID: "est-loss-go" }],
      testID: "est-loss-ask",
    });
    return k === "go" ? "go" : "stop";
  };
  /** #4841: the lead's client of now is not the one on the screen: where its estimate would go by this answer. Undefined — nothing to ask about */
  const leadTurn = (cust: { id: string }, prop: { id: string }) => {
    const l = !existing && params.leadId ? db.leads.find((x) => x.id === params.leadId) : undefined;
    if (!l || store.role === "tech" || (choiceStands({ customerId: cust.id, picked, leadClient }, l.customerId) && (picked || l.customerId))) return undefined;
    /** the plan by this answer when it is another client's; the lead's own prospect made meanwhile (an inspection booked) is the same person */
    const other = (a: LeadClientAnswer | undefined) => {
      const plan = store.leadEstimatePlan(l.id, { customerId: cust.id, propertyId: prop.id }, a);
      const his = plan ? db.customers.find((c) => c.id === plan.customerId) : undefined;
      return plan && plan.customerId !== cust.id && !(pendingLead && his?.status === "prospect" && his.id === l.customerId) ? { plan, name: (plan.pending ? plan.customer.name : his?.name) ?? "" } : undefined;
    };
    return { lead: l, other };
  };
  /**
   * everything one save writes: the things of the price list, the lead's client (#1112 — made now, with the estimate, by the ids the screen
   * showed; a client made meanwhile — that one), the link of the lead to a client that exists already (#4841: no second client), the estimate.
   * All of it or nothing: null — the store said no, what was written before it is taken back
   */
  const write = (o: { clean: EstimateDoc; items: CatalogItem[]; cust: { id: string }; prop: { id: string }; ans: LeadClientAnswer | undefined; /** «Взять»: the version it goes over */ over?: Estimate; /** saved by itself: sent at once, no «Вернуть» waits for it */ now?: true }) => {
    const catalogUndos = writeCatalog(o.items);
    const made = pendingLead && params.leadId ? store.leadEstimateTarget(params.leadId, { customerId: o.cust.id, propertyId: o.prop.id }, o.ans) : null;
    // the rule's own match (nobody was asked, nobody picked) — the server checks it; a person's choice goes as it is
    const lead = params.leadId ? db.leads.find((l) => l.id === params.leadId) : undefined;
    const byRule = !picked && !!lead && leadClientMatch(db, lead).customer?.id === o.cust.id;
    const linkUndo = !pendingLead && !existing && params.leadId && db.leads.some((l) => l.id === params.leadId && !l.customerId) ? store.linkLeadToClient(params.leadId, o.cust.id, byRule) : null;
    const undo =
      pendingLead && !made
        ? NO_UNDO
        : store.saveEstimate({
            id: estimateId, customerId: made?.customerId ?? o.cust.id, propertyId: made?.propertyId ?? o.prop.id, doc: o.clean, leadId: params.leadId, templateId,
            // #795: the version this edit began from (none for a new estimate — then the store has none either)
            ...(existing ? { base: baseOfSave({ base: baseServer, mark: baseSavedAt, live: o.over ?? existing, mine: !!o.over }) ?? null, ...(clientFrom ? { clientFrom } : {}) } : {}),
            title: titleToSave(title, o.clean, t("ue.title"), existing?.doc), ...(o.now ? { now: o.now } : {}),
          });
    const before = [...(made ? [made.undo] : []), ...(linkUndo ? [linkUndo] : []), ...catalogUndos];
    if (undo === NO_UNDO) {
      store.undoTogether(before)();
      return null;
    }
    // saved again: the card of what this very screen had refused holds nothing these edits do not. A card that was there before the screen may be
    // the only copy of other edits: the person closes it
    if (refusedCard) store.dismissRejected(refusedCard.id);
    return { undos: [...before.filter((u) => u !== NO_UNDO), undo], linked: !!linkUndo && linkUndo !== NO_UNDO };
  };
  const cleanOf = (d: EstimateDoc, taxExempt: boolean | undefined): EstimateDoc => exemptDoc({ ...d, options: d.options.map((o) => ({ ...o, lines: activeLines(o.lines).filter((l) => !isBlank(l)) })) }, !!taxExempt);
  /** saved, and the screen stays: it goes on from what is saved — the next save is over this one, the phone's copy of the edits is not needed */
  const goOn = (now: Estimate, docNow: EstimateDoc, settled: ReturnType<typeof settleNow> | undefined, linked: boolean) => {
    const over = store.queue.some((q) => q.saveOf === estimateId) ? saves.current.over : { mark: baseSavedAt, server: baseServer, from: clientFrom };
    ownSaves.current.add(markOf(now));
    saves.current = { snap, any: true, linked: saves.current.linked || linked, ...(over ? { over } : {}) };
    dropDraft();
    setHoldUp(null);
    setSavedHere(true);
    setOpened({ snapshot: draftSnapshot({ ...held, customerId: now.customerId, propertyId: now.propertyId, doc: docNow, ...(settled?.closed ? { wantCatalog: settled.wantCatalog } : {}) }), restored: false });
    setBaseSavedAt(markOf(now));
    setBaseServer(now.serverVersion);
    setClientFrom(clientOpened(now));
    setCustomerId(now.customerId);
    setPropertyId(now.propertyId);
    if (settled?.closed) {
      setOption(() => settled.option);
      setWantCatalog(settled.wantCatalog);
      setOpenId(null);
    }
  };
  /**
   * #5571: the draft goes into the estimate by itself — no question, no window, no toast, nothing moves. «rest» — the person stopped for a moment;
   * «leave» — the screen closes (the open line folds first); «gone» — it is not on the screen any more. False — not saved: the edits stay on the
   * phone, and the screen says why (`holdUp`)
   */
  const persist = (how: "rest" | "leave" | "gone", /** what takes this save back is put here — and it waits for «Вернуть» */ back?: GuardedUndo[]): boolean => {
    // the open line's «в каталог» is written when the line is left: the way out is that too
    const rowToGo = how !== "rest" && wantCatalog.length > 0;
    if (!auto || !asked || savingRef.current || leaving.current || (!rowToGo && (!unsaved || saves.current.snap === snap))) return true;
    // the question about the related lines is up: the numbers are saved with its answer
    if (how === "rest" && linkedHeld.current) return false;
    const live = store.dbNow().estimates.find((e) => e.id === estimateId);
    // sent or signed this very moment: not a draft any more — the screen goes on as with any estimate that went out
    if (live && live.status !== "draft") return false;
    const open = option.lines.find((x) => x.id === openId);
    const bad = open && !isBlank(open) ? problemsOf(open).length > 0 : false;
    const turn = customer && property ? leadTurn(customer, property) : undefined;
    // the lead's own client is a question only the person answers; found by the rule alone — as «Готово» without a question
    const ans: LeadClientAnswer | undefined = turn && !turn.lead.customerId ? (notClients.length ? { not: [...notClients] } : undefined) : answer;
    const h = holdOf({
      badNumber: Object.values(typed.rows).some(Boolean) || (!!open && badFields.current.size > 0), badRow: bad,
      client: !!customer, address: !!property && !techNoAddress, lines: hasContent(doc) || (!!existing && !hasContent(existing.doc ?? doc)) || snap === atOpen?.snapshot,
      lead: !!turn && ((!turn.lead.customerId && leadClientMatch(db, turn.lead, notClients).act === "ask") || !!turn.other(ans)),
      served: !!existing || !customer || canServe(db, customer.id), mayHere: !customer || !property || mayHere, refused: sameRefusal(),
      // a new one whose id is there already: made in another window of this browser
      gate: refused ? "conflict" : existing ? gateBeforeSave({ isEdit: true, live, base: baseSavedAt, dirty: true, storeLoaded: store.companyLoaded }) : live ? "conflict" : "go",
    });
    if (h || !customer || !property) {
      setHoldUp(h);
      return false;
    }
    const settled = how === "rest" ? undefined : settleNow(true);
    const docNow = settled?.closed ? docWith(settled.option) : doc;
    const done = write({ clean: cleanOf(docNow, customer.taxExempt), items: settled?.closed ? settled.newItems : [], cust: customer, prop: property, ans, ...(back ? {} : { now: true }) });
    if (done) back?.push(...done.undos);
    const now = done ? store.dbNow().estimates.find((e) => e.id === estimateId) : undefined;
    if (!done || !now) {
      setHoldUp("later");
      return false;
    }
    goOn(now, docNow, settled, done.linked);
    if (how === "gone") void removeDraftOnDevice(keyOfDrafts, ctx);
    if (!existing) {
      setMadeId(estimateId);
      setDraft(undefined);
      // a reload opens this estimate, not one more new one (this screen's own address, whatever is over it)
      if (how !== "gone") navigation.setParams({ id: estimateId } as never);
    }
    return true;
  };
  persistNow.current = persist;
  /**
   * #5571: the server refused what had saved itself: what is on the screen is edits again, whatever was typed meanwhile — also typed back to the
   * refused value: nothing of it is taken for saved. Another version is there — the edits are compared with it at «Готово»; one place to choose:
   * the queue's card goes, but only once these edits are written on the phone. Another reason — the card stays (`noPlace`)
   */
  useEffect(() => {
    if (!refusedCard || leaving.current) return;
    const was = saves.current.snap;
    saves.current.snap = null;
    if (opened.snapshot !== "") setOpened({ snapshot: "", restored: false });
    if (!noPlace) return;
    setRefusedAt(refusedAtOf(noPlace));
    if (isPlaceRefusal(noPlace)) refusedSnap.current = null;
    else if (was) refusedSnap.current = was;
    // the server has what it had: the edits are over that one, not over the save it did not take — once it is read here. Until then the refused save
    // stands in its place, and «Готово» would compare the edits with themselves
    const over = saves.current.over;
    if (!over || nowMark === baseSavedAt) return;
    delete saves.current.over;
    setBaseSavedAt(over.mark);
    setBaseServer(over.server);
    setClientFrom(over.from);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refusedCard?.id, refusedCard?.at, opened.snapshot, nowMark]);
  useEffect(() => {
    if (!refused || !dirty || drafts.writeFailed || home?.sending) return;
    let off = false;
    const look = async () => {
      flushAllWriters();
      if (!ctx || !(await draftOnDevice(keyOfDrafts, { ...held, ctx, at: "" })) || off || leaving.current) return;
      store.dismissRejected(refused.id);
    };
    const id = setInterval(() => void look(), motion.durSlow);
    return () => {
      off = true;
      clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refused?.id, dirty, drafts.writeFailed, snap, keyOfDrafts, ctx, home?.sending]);
  // «Отправить» was pressed, the save behind it is refused — another version is on the server: no way to send the one not seen here. The send closes, the two
  // are compared as at any save, and the send goes on with the one chosen
  useEffect(() => {
    if (!refused || !behind || !home?.sending) return;
    home.closeSend();
    later(() => void saveNow.current(true, undefined, undefined, home.openSend), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refused?.id, behind, home?.sending]);
  const [saveTick, setSaveTick] = useState(0);
  useEffect(() => {
    if (saveTick) persistNow.current("rest");
  }, [saveTick]);
  // two seconds of rest; not saved then — tried again, the reason may be gone by itself (a number put right, the address come)
  useEffect(() => {
    if (!unsaved) return setHoldUp(null);
    const id = setInterval(() => void persistNow.current("rest"), AUTOSAVE_MS);
    return () => clearInterval(id);
  }, [unsaved, snap]);
  // another screen over this one, the app or the tab put away: now — and the phone writes it down before it is stopped
  useEffect(() => void (focused || persistNow.current("rest")), [focused]);
  useEffect(() => onAppLeave(() => {
    if (!persistNow.current("rest")) return;
    setTimeout(flushAllWriters, 0);
  }), []);
  const savedWords = (linked: boolean) => (store.online ? t(linked ? "ue.savedLinked" : "ue.saved", { name: customer?.name ?? "" }) : t("offline.queued"));
  const saveNow = useRef<(send: boolean, answered?: "await", to?: string, stay?: () => void) => Promise<void>>(async () => {});
  const save = async (send: boolean, answered?: "await", /** #5314: where to go once it is saved, in place of its card */ to?: string, /** #5571: the screen stays; what was pressed goes on once it is saved */ stay?: Then) => {
    // first of all: a value given back may leave the estimate with no edits at all, and «close» below would send it as it was
    if (stopTyped(send ? "send" : "save")) return;
    if (holdLinked(() => saveNow.current(send, answered, to, stay), !stay)) return;
    // Р1 (spec §4 п.2): a saved estimate with no edits — «Готово» only closes (nothing written: «sent» and its time stay); «Отправить»
    // goes to the send of the estimate as it is. An estimate kept aside (signed, «Оставить черновик») is shown as saved — closes too
    // stale: what a save would write differs from the saved document (the client became tax exempt since — e2e 72)
    // (or its Terms went over to the client it got since — #5245)
    const stale = !!existing?.doc && !!customer && (JSON.stringify(exemptDoc(existing.doc, customer.taxExempt)) !== JSON.stringify(existing.doc) || (!keptAside && termsFollowed({ dirty, mark: baseSavedAt, live: existing, terms: doc.terms })));
    if (existing && (keptAside || doneAction({ existing: true, dirty: dirty || (auto && wantCatalog.length > 0), stale, status: existing.status }) === "close")) {
      if (stay && !keptAside) {
        // nothing to write; the open line folds as at any way on
        if (leaveRow()) setAfterSave({ run: stay });
        return;
      }
      leaving.current = true;
      if (madeId) toast.show(savedWords(saves.current.linked));
      if (send && canSeeClientLinkOf(db, store.role, existing)) return void router.replace(`/estimate/${estimateId}?send=1`);
      if (to) return void router.replace(to as Href);
      // #5571: saved by itself on this screen — the same place a save leads to
      if (saves.current.any) return void router.replace(`/estimate/${estimateId}`);
      return void back();
    }
    // the tech may not (`techNoAddress`): the words under the client say what to do (said first: one message, not the «no visit» toast too)
    if (techNoAddress) {
      setRevealTick((n) => n + 1);
      haptics.warning();
      return;
    }
    // #1138: the main button stays active (DS §11 п.3, the director's review of #1169): where the tech may not make one, it says why
    if (!mayHere) return void toast.show(t("est.tech.notHere"), undefined, { tone: "bad" });
    // something is missing (no client, no line): the button is not off — it says what and takes the person there (DS §11 п.3, Р10)
    if (!customer || !hasContent(doc)) {
      setMissing(!customer ? "client" : "lines");
      setRevealTick((n) => n + 1);
      haptics.warning();
      return;
    }
    // #5331: the client is there, his address is not — asked right here (rule 33); saved, it is the estimate's, and the next press saves it
    if (!property) return askPlace(customer.id);
    // «не обслуживаем» set while the estimate was being made: the server refuses a new one — said now, the draft stays
    if (!existing && !canServe(db, customer.id)) return void toast.show(t("lead.noService", { name: customer.name }), undefined, { tone: "bad" });
    // #4841: the lead may have got its client, or another client may have come to the phone, since the screen opened — asked again before
    // anything is written. When the estimate turns out to be another client's (his tax, his Terms) — it is shown first, saved by the next press
    let ans = answer;
    const turn = leadTurn(customer, property);
    if (turn) {
      if (savingRef.current) return;
      if (!turn.lead.customerId) {
        savingRef.current = true;
        const r = await match.ask(turn.lead.id, notClients);
        savingRef.current = false;
        if (!r.go) return;
        ans = r.answer;
      }
      const other = turn.other(ans);
      if (other) {
        showAnswer(ans, other.plan);
        return void toast.show(t("leadMatch.switched", { name: other.name }), undefined, { tone: "bad" });
      }
      if (ans && "not" in ans) setNotClients(ans.not);
    }
    // the open row settles first: a wrong one keeps the screen; a right one folds — and the thing it sends to the catalog is
    // in the document that is saved (the link), and «Отменить» of the save takes the thing out as well
    const settled = settleNow(false);
    if (!settled.closed) return;
    if (savingRef.current) return;
    // the server said no to this very client or address, and nothing has changed since: said again, nothing is sent (the card, `ue-refused`)
    if (noPlace && isPlaceRefusal(noPlace) && sameRefusal()) return void toast.show(t(rejectedLabel(noPlace)), undefined, { tone: "bad" });
    savingRef.current = true;
    const clean = cleanOf(docWith(settled.option), customer.taxExempt);
    // #2381: signed meanwhile, or saved on another phone — asked first; nothing is lost («стоп» keeps the edits on the phone)
    const gate = await checkBeforeSave(clean, customer, property, answered, send, to, !!stay);
    if (gate === "stop" || gate === "same") {
      savingRef.current = false;
      // the same there already: nothing to write, what was pressed goes on
      if (gate === "same" && stay) setAfterSave({ run: stay });
      return;
    }
    // the version of the sheet, held through every question after it: one more save there meanwhile — the server refuses, nothing is overwritten
    const over = gate === "go" ? undefined : gate.over;
    // #1832 (founder 02.12: «запрещать не надо, но нужно предупреждать… при сохранении диалоговое окно»): a new or deeper loss —
    // a question at «Готово», never a ban; «Назад» keeps the edits on the screen
    if ((await askLoss(clean, send)) === "stop") {
      savingRef.current = false;
      return;
    }
    // #5245: the client changed while a question was open — the tax and Terms here are the first one's: said, the next press saves
    if (clientMoved()) {
      savingRef.current = false;
      return void sayMoved();
    }
    if (!stay) haptics.success();
    const done = write({ clean, items: settled.newItems, cust: customer, prop: property, ans, ...(over ? { over } : {}), ...(stay ? { now: true } : {}) });
    // #2381 (review 1 №1): the store refused (signed, no right) — the edits stay on the phone, never «Сохранено»
    if (!done) {
      savingRef.current = false;
      return void toast.show(t("k1.refused"), undefined, { tone: "bad" });
    }
    if (stay) {
      savingRef.current = false;
      const now = store.dbNow().estimates.find((e) => e.id === estimateId);
      if (!now) return;
      goOn(now, docWith(settled.option), settled, done.linked);
      return setAfterSave({ run: stay });
    }
    // saved: the store holds it now. «Отменить» on the toast takes the saved estimate back out of the store; the builder
    // is closed by then, so its content does not come back as a draft (#860)
    dropDraft();
    leaving.current = true;
    const saved = savedWords(saves.current.linked || done.linked);
    // the estimate and its new price-list items: all of them go back or none (the director's 4th review Б2). #5571: a part of the edits was saved by
    // itself before — one «Вернуть» would take back the rest only: none here («⋯ → Вернуть как было при открытии» takes all)
    toast.show(settled.newItems.length ? `${saved} · ${t("est.row.catalogAdded")}` : saved, saves.current.any ? undefined : store.undoTogether(done.undos));
    router.replace(to ? (to as Href) : `/estimate/${estimateId}${send && canSeeClientLinkOf(db, store.role, existing) ? "?send=1" : ""}`);
  };

  /** #2381 §11 п.1: opened with the edits of an estimate that got signed meanwhile, saved on another phone or deleted — asked ONCE
   *  (the draft never hangs on for good); a store not loaded yet (Р5) — asked once it is */
  const askedAtOpen = useRef(false);
  const [askAgain, setAskAgain] = useState(0);
  useEffect(() => {
    // #5245: another client there — the screen goes over to him first, the question is about what it shows then
    if (askedAtOpen.current || !isEditCtx(ctx) || !draft || (next && nextClient)) return;
    const live = db.estimates.find((e) => e.id === estimateId);
    const g = gateAtOpen({ hasEditDraft: true, live, base: draft.baseSavedAt, storeLoaded: store.companyLoaded });
    if (g === "wait") return; // the store comes: this runs again
    askedAtOpen.current = true;
    if (g === "go") return;
    const cust = db.customers.find((x) => x.id === customerId);
    const prop = db.properties.find((x) => x.id === propertyId);
    const clean = (): EstimateDoc => exemptDoc({ ...doc, options: doc.options.map((o) => ({ ...o, lines: activeLines(o.lines).filter((l) => !isBlank(l)) })) }, !!cust?.taxExempt);
    void (async () => {
      if (g === "missing") return void askMissing(clean(), cust, prop);
      if (g === "signed" || g === "await") {
        const may = awaitChoice(db, db.me, store.role);
        const k = await ask({
          title: g === "signed" ? t("k1.signedQ") : t("k1.awaitQ"),
          text: g === "signed" ? t("k1.signedText") : t(may.text),
          actions: [
            ...(g === "await" && may.unsign ? [{ key: "save", label: t("k1.saveUnsign"), tone: "danger" as const, testID: "k1-open-unsign" }] : []),
            { key: "copy", label: t("k1.copy"), tone: "primary", testID: "k1-open-copy" },
            { key: "reset", label: t("k1.reset"), tone: g === "signed" ? "danger" : undefined, testID: "k1-open-reset" },
            { key: "keep", label: t("k1.keepDraft"), tone: "cancel", testID: "k1-open-keep" },
          ],
          testID: "k1-open-signed",
        });
        if (k === "reset") resetToSaved();
        // the client changed under the question: it is asked again, with him
        else if ((k === "copy" || k === "save") && clientMoved()) {
          askedAtOpen.current = false;
          setAskAgain((n) => n + 1);
        } else if (k === "copy" && cust && prop) copyWithEdits(clean(), cust, prop);
        else if (k === "save") void save(false, "await");
        else keepAside();
        return;
      }
      const { k, seen } = !live ? { k: null, seen: undefined } : await askVersions(live, { title: titleToSave(title, clean(), t("ue.title"), live.doc), doc: clean(), customerId: customerId ?? live.customerId, propertyId: propertyId ?? live.propertyId });
      if (k === "keep" || k === "same") resetToSaved();
      // mine: the edits go on, made over the version now in the store — «Готово» does not ask again for the same change
      else if (takeMine(k) && seen) {
        setAtOpen(null);
        setBaseSavedAt(markOf(seen));
        setBaseServer(seen.serverVersion);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.companyLoaded, !!(next && nextClient), askAgain]);

  saveNow.current = save;
  /** #5571: the edits first, then what was pressed — the send, the PDF, the signature, a module's window; not saved — why, and nothing opens */
  const saved = (then: () => void, send = false) => void saveNow.current(send, undefined, undefined, then);
  // it runs once the saved estimate is drawn: the PDF, a module's «Обновить цены» read the estimate of their last render — before that it is the old one
  const [afterSave, setAfterSave] = useState<{ run: () => void } | null>(null);
  useEffect(() => void afterSave?.run(), [afterSave]);
  const sendAsked = useRef(false);
  useEffect(() => {
    if (!home?.sendAtOpen) return void (sendAsked.current = false);
    if (sendAsked.current || !home.canSend) return;
    sendAsked.current = true;
    // the edits found on the phone may have a question of their own (signed, saved elsewhere): it goes first
    later(() => saved(home.openSend, true), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [home?.sendAtOpen]);
  const unsavedHere = !!ownHome && (dirty || unsaved);
  useEffect(() => ownHome?.onHeld(unsavedHere), [unsavedHere]); // eslint-disable-line react-hooks/exhaustive-deps
  // at rest it is counted again like the card it took the place of (RecountDrafts) — never while the client looks at it
  useRecountHold(clientScreen);
  useEffect(() => (ownHome ? draftRests(() => ownHome.free.current()) : undefined), []); // eslint-disable-line react-hooks/exhaustive-deps
  if (ownHome) {
    ownHome.free.current = () => !dirty && !unsaved && !savingRef.current && !linkedHeld.current && !openId && !focusedInput();
    ownHome.openHere.current = ({ line, option: optId }) => {
      // no place named («Исправить» of a check): the first line with something missing
      if (!line && !optId) return goProblem();
      const at = doc.options.findIndex((o) => (line ? o.lines.some((l) => l.id === line) : o.id === optId));
      if (at < 0 || (openId !== line && !leaveRow())) return;
      if (at !== cur) setCur(at);
      if (!line) return;
      setOpenId(line);
      setFocusRow(null);
      setRevealRow((x) => ({ id: line, n: x.n + 1 }));
    };
  }
  const saveTemplate = () => {
    if (!tplEdit || stopTyped("save")) return;
    // onto the template as it is NOW (another phone's rename or archive since the screen opened stays theirs)
    const live = (db.estimateTemplates ?? []).find((x) => x.id === tplEdit.id);
    if (!live || live.archivedAt) {
      toast.show(t("est.tpl.editArchived"), undefined, { tone: "bad" });
      return;
    }
    // changed on another phone since this screen opened (the phone already read it): not over theirs (§12.7)
    if (tplEdit.rowVersion !== undefined && live.rowVersion !== tplEdit.rowVersion) {
      toast.show(t("est.tpl.editConflict"), undefined, { tone: "bad" });
      return;
    }
    const name = title.trim() === tplEdit.name ? live.name : title.trim();
    // the open row first (a wrong number keeps it open), a row with nothing typed in it is not part of the template
    const settled = settleNow(false);
    if (!settled.closed) return;
    const tplDoc: EstimateDoc = { ...docWith(settled.option), options: docWith(settled.option).options.map((o) => ({ ...o, lines: o.lines.filter((l) => !isBlank(l)) })) };
    const next = editedTemplate(live, tplDoc, keep, name);
    if (!next) {
      toast.show(t("est.tpl.cannot"), undefined, { tone: "bad" });
      return;
    }
    // the server checks the same: over the version this screen opened on, else «не сохранено» (row_version_conflict)
    const catalogUndos = writeCatalog(settled.newItems);
    const undo = store.saveEstimateTemplate(next, { baseRowVersion: tplEdit.rowVersion, clearCosts: clearedCosts(live, tplDoc, keep) });
    // «Отменить» (rule 5): the edit waits on the phone while the toast is up (SEND_AFTER_MS) — taken out of the queue
    toast.show(store.online ? t("est.tpl.saved", { name: next.name }) : t("offline.queued"), store.undoTogether([...catalogUndos, undo]));
    router.replace("/estimate/templates");
  };

  // the open row's place in the catalog (not for the tech): linked, or the choice and what the engine says of it
  const catalogStateOf = (l: CustomLine) => {
    const linked = !!l.catalogItemId && db.catalog.some((x) => x.id === l.catalogItemId);
    return { linked };
  };
  const act = activeLines(option.lines);
  // the sum of each line by its id, once (not `indexOf` for every row: that is n² for a long estimate)
  // a section that is carried folds while it is held (its lines go with it)
  const view = useMemo(() => withLooseTarget(viewRows(layoutOpt, foldForDrag(layoutOpt, collapsedIds, holdSection), !signed, true), !!lifted?.startsWith("l:")), [layoutOpt, collapsedIds, holdSection, lifted, signed]);
  // the first line on the list: the swipe hint plays on it
  const firstLineId = view.find((r): r is Extract<typeof r, { type: "line" }> => r.type === "line")?.line.id;
  const secTotals = useMemo(() => sectionSubtotals(layoutOpt, s), [layoutOpt, s]);
  // #5314: a group with a line that waits for a choice has no sum either (its parent group neither)
  const seen = useMemo(() => ({ costsVisible: seeCosts, clientScreen }), [seeCosts, clientScreen]);
  const openSections = useMemo(() => {
    const parent = new Map((layoutOpt.sections ?? []).map((x) => [x.id, x.parentId] as const));
    const out = new Set<string>();
    if (!signed) for (const l of activeLines(layoutOpt.lines)) if (!zeroQty(l) && lineOpen(l)) for (let at = l.sectionId; at && !out.has(at); at = parent.get(at) ?? undefined) out.add(at);
    return out;
  }, [layoutOpt, signed]);
  /** what the client pays; under it, quiet, what the group's expenses cost — nothing sold: that alone */
  const groupFigures = (g: ReturnType<typeof groupSum>) => ({ total: g.soldCents === null ? undefined : docMoney(g.soldCents), spent: g.spentCents ? `−${docMoney(g.spentCents)}` : undefined });
  /** the figures by every group's name, a subsection's lines in its parent's too; and whether it has a place to go up / down to */
  const sectionFacts = useMemo(() => {
    const all = layoutOpt.sections ?? [];
    return new Map(all.map((x) => {
      const ids = new Set([x.id, ...all.filter((y) => y.parentId === x.id).map((y) => y.id)]);
      const peers = all.filter((y) => y.parentId === x.parentId), at = peers.indexOf(x);
      return [x.id, { sum: groupSum(layoutOpt.lines.filter((l) => l.sectionId && ids.has(l.sectionId)), secTotals.bySection[x.id] ?? 0, seen), up: at > 0, down: at < peers.length - 1 }] as const;
    }));
  }, [layoutOpt, secTotals, seen]);
  const looseSum = useMemo(() => {
    const known = new Set((layoutOpt.sections ?? []).map((x) => x.id)), ls = layoutOpt.lines.filter((l) => !l.sectionId || !known.has(l.sectionId));
    return !signed && activeLines(ls).some((l) => !zeroQty(l) && lineOpen(l)) ? { total: "—" } : groupFigures(groupSum(ls, secTotals.unsectioned, seen));
  }, [layoutOpt, secTotals, seen, signed]);
  /** something in it waits for the client's choice — no sum yet */
  const sectionSum = (id: string) => (openSections.has(id) ? { total: DASH } : groupFigures(sectionFacts.get(id)!.sum));
  const hasGroups = (layoutOpt.sections ?? []).length > 0;
  const totalById = new Map(act.map((l, i) => [l.id, totals.lineTotals[i] ?? 0] as const));

  /** sending is the office's (#1113): the tech's bar keeps «Готово» only; the office's — «Готово · Отправить» (#2935) */
  const canSend = home ? home.canSend : canSeeClientLinkOf(db, store.role, existing);
  // «сохранено 8:19» (DS §12.12 №5): the version's own save mark; another day — the day
  // (an estimate saved before the mark existed: the time it was sent — the type's own fallback)
  const savedIso = existing?.doc?.savedAt ?? existing?.savedAt ?? existing?.sentAt;
  const dw = useDayWord();
  // #2363 F46 (founder 21.11): «сохранено 8:19» today, «сохранено вчера» the day before, else «сохранено пт, 19 нояб.» — no «позавчера»
  // #2363 F33: saved after it went to the client — the client has not seen these edits
  // #3058: the one rule (features/estimateStatus) — also a draft that went out before and was saved since («Готово», a module's write)
  const changedAfterSend = !!existing && changedAfterSendRule(existing);
  // #5381: with edits not taken yet that hour is not theirs — they are on the phone; and the client meanwhile has the old price
  /** #5505: in the place of «правки на телефоне», so nothing on the screen moves */
  const holdSaid = auto && unsaved ? saidHold(holdUp, { isNew: !existing, lines: hasContent(doc) }) : undefined;
  const changedSaid = behind && (dirty || heldBack) && existing ? changedTitle(db, existing, conflictFmt, true) : undefined;
  const savedAs = savedOnPhone({ dirty: !!existing && dirty, keptAside, writeFailed: drafts.writeFailed });
  const holds = existing && dirty && !keptAside && !signed ? clientHolds(existing, companyToday()) : undefined;
  const itsSaves = store.queue.filter((q) => q.saveOf === estimateId);
  // (set aside after a failure — not on its way: it is on the phone)
  const word = saveWord({ unsaved, held: !!holdUp, waits: itsSaves.length > 0, online: store.link === "ok" && !itsSaves.some((q) => q.parked), here: savedHere || unsaved, full: drafts.writeFailed || store.notSavedOnDevice, refused: !!refusedCard });
  const savedWord = auto && word !== "last" ? (word === "none" ? undefined : word === "phone" && changedAfterSend ? t("uns5381.onPhone") /* beside «Изменена после отправки» the longer words would be cut to «сохранено…» */ : t(`as5571.${word}`)) : savedAs === "phone" ? t("uns5381.onPhone") : savedAs === "saved" && savedIso
    ? t("px3.est.saved", { time: dayKeyIn(savedIso) === todayKey() ? time(savedIso) : dw(savedIso, true) })
    : undefined;
  // the pinned bar's ONE main step (direction 20.11 §3, the founder 21.11 #2350: «большая кнопка всегда светится, перекрывает» —
  // so one compact row «Итого ˅ $… · кнопка по словам»): no line yet — «Добавить позицию» (the price list when there is one, else
  // a line of its own); lines — «Готово» (saves and opens the estimate: send, sign, deposit are there). Always active: a press with
  // something missing says what (DS §11 п.3).
  // #5571: pinned on every width
  const firstLine = !signed && !hasContent(doc);
  const addFirst = () => (db.catalog.length ? openCatalog() : addNew());
  // #2387 (CRM review: «одни слова — два разных действия»): the empty estimate's step says what it does — «Из каталога» when there is one
  // #2935 п.1 (founder 27.11: «Давай кнопку отправить вниз, как у Джобер»): where the estimate can be sent, the main yellow one at the
  // bottom is «Отправить» (the same press the header's ➤ had: save, then the send of the estimate — the way and the queue offline as
  // before) and «Готово» is the second, unfilled, beside it; «Отменить» then goes into «⋯» (editSession.barSteps)
  // CRM review 27.11: an estimate the client already has — «Отправить изменения» (as the header's ➤ said), a draft — «Отправить»
  // #3058: «Отправить изменения» for an estimate that ever went out (sentOnceAt) — also one back in draft after a send
  const sentBefore = !!existing && (existing.status !== "draft" || !!sentOnceAt(existing));
  // #5571: a draft that exists saves itself — «Отменить» is not about the unsaved: «Вернуть как было при открытии» in «⋯» (or the new one to «Корзина»)
  const bar = barSteps({ mayShare: canSend && !tplEdit, signed, hasLines: hasContent(doc), dirty: dirty && !(auto && existing), sent: sentBefore });
  const revert = !auto || !existing ? undefined : madeId ? (canTrash(db, store.role, "estimate", madeId) && !trashBlock(db, "estimate", madeId) ? "made" : undefined) : atOpen && snap !== atOpen.snapshot ? "open" : undefined;
  const doneStep: MainAction = { label: t("proto.est.done"), onPress: () => void save(false), testID: "ue-save" };
  // #4134 (the founder's variant В): a line has no price — the send is off in its place and says why; the way to put it is in the line over it
  const noPriceStops = !!home && estimateNoPrice(doc).all > 0;
  const sendOff = { disabled: noPriceStops, reason: noPriceStops ? t("est.np.hint") : home?.reason };
  const step: MainAction | null =
    chooseFirst ? { label: t("est.open.choose"), a11y: chooseFirst.step(t), onPress: () => goHold(chooseFirst.href), reason: home?.reason, testID: "est-choose" }
    : bar.main === "add" ? { label: db.catalog.length ? t("px3.est.fromCatalog") : t("px3.est.newLine"), onPress: addFirst, testID: "est-bar-add" }
    // the header ➤'s words for VoiceOver (it said «Сохранить и отправить» / «Отправить изменения») stay with the press that took its place
    : bar.main === "send" ? { label: t("est.bar.send"), a11y: t("proto.est.saveSend"), onPress: home ? () => saved(home.openSend, true) : () => void save(true), ...sendOff, testID: "est-bar-send" }
    : bar.main === "sendChanges" ? { label: t("r1.est.sendChanges"), a11y: t("r1.est.sendChanges"), onPress: home ? () => saved(home.openSend, true) : () => void save(true), ...sendOff, testID: "est-bar-send" }
    : home ? null
    : doneStep;
  // «Итого ˅ $…» (DS §8.9, #1362): a press opens what the total is made of (a sheet over the bar, not a plate growing under the thumb)
  // DS §12.12 №5: «Итого ⌄ $772.36 налог $14.52» — the sum with cents (the engine's fmtUsd), the tax after it when there is one
  // founder 21.11 (С5: «шторку убрать, разбор суммы только в карточке внизу», #2387): the bar's «Итого» is a figure, not a button —
  // the breakdown («если клиент включит всё», «Только для вас») is the totals card's, on every width
  // #2455: «Итого $…» for the totals row being typed in (the bar is under the keyboard): the keyboard's bar on iOS, else a line under the row
  // #5314: a line waits for the client's choice — there is no total yet (nor tax and deposit of it), as on the estimate's screen
  const noSum = unsummed({ status: signed ? "approved" : "draft", doc: counted });
  const hintText = noSum ? t("est.open.sum") : `${t("ue.total")} ${rowSum(totals.total)}`;
  const totalNote = (row: TotalsRow) =>
    totalWhileTyping({ typing: typingRow, row, keyboard: keyboardUp, os: Platform.OS }) === "note" ? (
      <View testID="est-total-hint" style={{ alignSelf: "flex-end" }}>
        <T v="body" w="semibold" tabular>{hintText}</T>
      </View>
    ) : null;
  // (compact bar: «Сумма не посчитана» says itself — beside it «Итого» had no room and was cut to «И..»)
  const total = { label: noSum ? "" : doc.options.length > 1 ? `${t("ue.total")} · ${shortName(option.name)}` : t("ue.total"), value: noSum ? t("est.open.sum") : rowSum(totals.total), // (one of several variants is named there: beside it the tax had no room)
    sub: totals.tax && !noSum && doc.options.length < 2 ? t("px3.est.tax", { sum: rowSum(totals.tax) }) : undefined, testID: "est-bar-total", compact: true };
  // (there the totals card says «Итого» already — the row is the button only, П7)
  // #2381 (founder 21.11: «внизу „Готово“. И „Отменить“» · «Отменить видно, только когда есть правки — да»)
  const cancelStep: MainAction | null = bar.cancel === "bar" ? { label: t("k1.cancel"), onPress: () => void cancelEdits(), testID: "k1-cancel" } : null;
  // #5571: a draft on its own screen saves itself — no «Готово»; who may not send reads why over the bar
  const aside: MainAction | null = home ? null : bar.second === "done" ? { ...doneStep, outline: true } : cancelStep;
  // #5381: «＋ Добавить» beside «Итого», on the screen whatever is scrolled — the four ways to add in its menu
  const [addAt, setAddAt] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const addRef = useRef<ComponentRef<typeof View>>(null);
  const addBtn = signed || tplEdit || !option.lines.length ? undefined : { label: t("e5381.add"), a11y: t("e5381.addA11y"), onPress: onBar(() => addRef.current?.measureInWindow((x: number, y: number, w: number, h: number) => setAddAt({ x, y, w, h }))), testID: "est-add", anchor: addRef };
  const addItems = (into?: string): MenuItem<"new" | "catalog" | "section" | "template">[] => [
    { key: "new", label: into ? t("e4590.newIn", { name: into }) : t("est.row.addShort"), icon: "plus", testID: "est-add-menu-new" },
    { key: "catalog", label: into ? t("e4590.catalogIn", { name: into }) : t("cat.title"), icon: "catalog", testID: "est-add-menu-catalog" },
    { key: "section", label: t("est2.add.section"), icon: "sections", testID: "est-add-menu-section" },
    { key: "template", label: t("px3.est.template"), icon: "template", testID: "est-add-menu-template" },
  ];
  // a line and a thing of the price list go to the group worked in last, as the capsule's «＋» did (#4590)
  const onAddMenu = (k: "new" | "catalog" | "section" | "template") => {
    if (k === "new") addWhereWorking();
    else if (k === "catalog") catalogHere(addTarget(view, workSec.current));
    else onAdd(k);
  };
  // where a line and a thing of the price list will go — named in those two items when there is a choice of groups (never over
  // «Раздел» and «Шаблон»: they go nowhere)
  const addInto = () => {
    const id = addTarget(view, workSec.current);
    const sec = id ? layoutOpt.sections?.find((x) => x.id === id) : undefined;
    return sec ? secTitle(sec) : t("est.sec.loose");
  };
  // (a bar with «Итого» has no place of its own for the reason: over the step, with the line of what is missing)
  const aboveStep = home && step?.reason ? (
    <View style={{ gap: space[2] }}>
      {problemRow}
      <View testID="est-send-reason" style={{ marginLeft: space[1] }}><T v="caption" tone="mut">{step.reason}</T></View>
    </View>
  ) : problemRow;
  const stepRow = tplEdit ? null : (
    <View style={{ width: "100%", maxWidth: device === "tablet" ? layout.formMax : layout.contentMax, alignSelf: "center" }} onStartShouldSetResponderCapture={() => { lateTap.current = !!linkedHeld.current?.answered; return false; }}>
      <MainStep add={addBtn} placement="bar" testIDBase={bar.main === "add" ? undefined : "ue-save"} main={step && { ...step, onPress: onBar(step.onPress) }} words={home?.noSend ?? t("est2.bar.officeSends")} aside={aside && { ...aside, onPress: onBar(aside.onPress) }} total={total} above={aboveStep} />
    </View>
  );
  function onAdd(k: string) {
    if (k === "new") addNew();
    else if (k === "catalog") openCatalog();
    else if (k === "template") openTemplates();
    else if (k === "option") addOption();
    else if (k === "section") addSectionBtn();
    else if (k === "layout") layoutBtn();
  }
  // founder 23.11 (audit MAP wave 1 п.6, picture n09): the ways to add are four buttons over the lines, two by two — [«＋ Позиция» ·
  // «＋ Раздел»] / [«Каталог» · «Шаблон»] — one press each, no «˅» menu (a hidden way is not found); «＋ Вариант» is in «⋯»
  // #4892 (founder 20.12 on #4833, variant «Б»): all four in ONE row of quiet buttons — «＋ Позиция · Каталог · ＋ Раздел · Шаблон»
  /** `three` — under the lines of an estimate (#5571, the founder 01.01: «добавить позицию, добавить каталог и добавить раздел»); «Шаблон» is there in the bar's «＋» */
  const addRowFour = (opts: { newLine: () => void; catalog: () => void; newLabel?: string; catalogLabel?: string; grid?: boolean; three?: boolean }) => (
    <ButtonRow
      testID={opts.grid ? "est-add-grid" : undefined}
      items={[
        { id: "est-add-new", props: { label: t("est.row.addShort"), icon: "plus", variant: "secondary", accessibilityLabel: opts.newLabel ?? t("px3.est.newLine"), onPress: opts.newLine } },
        { id: "est-add-catalog", props: { label: t("cat.title"), icon: "catalog", variant: "secondary", accessibilityLabel: opts.catalogLabel ?? t("px3.est.fromCatalog"), onPress: opts.catalog } },
        { id: "est-add-section", props: { label: t("est2.add.section"), icon: "sections", variant: "secondary", accessibilityLabel: t("est.sec.addSectionMenu"), onPress: () => onAdd("section") } },
        ...(tplEdit || opts.three ? [] : [{ id: "est-from-template", props: { label: t("px3.est.template"), icon: "template" as const, variant: "secondary" as const, accessibilityLabel: t("ds.rows.fromTemplate"), onPress: openTemplates } }]),
      ]}
    />
  );
  const addGrid = signed ? null : addRowFour({ newLine: () => addNew(), catalog: openCatalog, grid: true });
  // #4590 (founder 17.12, #4588 п.1 «Б»; DS §8.2а): the quiet «＋ Позиция · Каталог» at the end of each group adds right there — no
  // scrolling up, no line in «Без раздела». The last one on the list keeps the old ids (est-add-new / est-add-catalog)
  const lastAddKey = (() => {
    for (let i = view.length - 1; i >= 0; i--) {
      const r = view[i]!;
      if (r.type === "add") return `a:${r.sectionId ?? ""}`;
    }
    return null;
  })();
  // counted with every section open: folding one must not take the other's pair away
  const choosesGroup = viewRows(layoutOpt, new Set(), !signed).filter((r) => r.type === "add").length > 1;
  const addRow = (sectionId: string | undefined, depth: 0 | 1, last: boolean) => {
    const at = sectionId ?? "loose";
    // #4590 (crm review): VoiceOver names the group the line goes to — «Новая позиция в «Крыша»»
    const sec = sectionId ? layoutOpt.sections?.find((x) => x.id === sectionId) : undefined;
    const name = sec ? secTitle(sec) : "";
    // #5571: the quiet pair stands at the end of every group, on the left in the line of the names; under the last one — the three as buttons, «Раздел» too
    if (signed) return null;
    const go = { newLine: () => addHere(sectionId), catalog: () => catalogHere(sectionId), newLabel: name ? t("e4590.newIn", { name }) : undefined, catalogLabel: name ? t("e4590.catalogIn", { name }) : undefined };
    return (
      <View key={`a:${sectionId ?? ""}`} testID={`est-add-row-${at}`} style={{ paddingLeft: depth === 1 ? space[4] : 0, marginTop: last ? space[3] : 0 }}>
        {last ? (
          addRowFour({ ...go, three: true })
        ) : (
          <RowView gap={space[1]} style={{ flexWrap: "wrap" }}>
            <Button testID={`est-add-here-${at}`} label={t("est.row.addShort")} icon="plus" variant="ghost" accessibilityLabel={go.newLabel ?? t("px3.est.newLine")} onPress={go.newLine} />
            <Button testID={`est-cat-here-${at}`} label={t("cat.title")} icon="catalog" variant="ghost" accessibilityLabel={go.catalogLabel ?? t("px3.est.fromCatalog")} onPress={go.catalog} />
          </RowView>
        )}
      </View>
    );
  };
  // with lines on the list «＋ Раздел · Шаблон» stand under the last group (the four buttons are only in the empty estimate); quiet
  // too — the lead 17.12 on #4604 (rule 2: the accent is the main action's; the rare is not louder than the common «＋ Позиция»)
  /** «⋯» of the editor: rare things — the layout of the list, how the rows read, the client's screen; one meaning — one icon
   *  (Д-значок-3, review 27.11: «Разложить по типам» — `sections`, «Позиции подробно» — `list`, were both `menu`) */
  const moreList: MenuItem<string>[] = [
    // #5571: what the draft is opened for besides the send — the document and the signature — first: on a phone the menu is longer than its window
    { key: "client", label: t("est.client.on"), icon: "eye" as const, testID: "est-menu-client" },
    ...(home?.first ?? []),
    ...(!signed && option.lines.length ? [{ key: "layout", label: t("est.sec.layout"), icon: "sections" as const, testID: "est-group-by-kind" }] : []),
    // «＋ Вариант» (Good / Better / Best) — a rare way to add, in «⋯» (the four buttons over the lines are the common ones)
    ...(!signed && !tplEdit && doc.options.length < MAX_OPTIONS ? [{ key: "option", label: t("est.var.add"), icon: "copy" as const, testID: "est-add-option" }] : []),
    ...(option.lines.length ? [{ key: "rows", label: t("proto.est.rowsFull"), icon: "list" as const, selected: rowLook === "full", testID: "est-row-view" }] : []),
    // #4499 (#4414 «А»): changing the client — a draft with a client chosen; the row itself opens the client's card
    ...(customer && !clientLocked && !tplEdit ? [{ key: "changeClient", label: t("est.client.change"), icon: "user" as const, testID: "est-change-client" }] : []),
    ...(home?.more ?? []),
    // #2935: the bar holds «Итого · Готово · Отправить» — «Отменить» (only with edits, #2381) is the last item here, after a line (round 2 Ж3; not red: it asks, nothing is lost without the answer)
    ...(bar.cancel === "more" ? [{ key: "cancel", label: t("k1.cancel"), icon: "undo" as const, group: true, testID: "k1-cancel" }] : []),
    ...(revert ? [{ key: revert, label: t(revert === "open" ? "as5571.revert" : "as5571.drop"), icon: revert === "open" ? ("undo" as const) : ("trash" as const), group: true, testID: "k1-cancel" }] : []),
  ];
  const onMore = (k: string) => {
    if (k === "cancel") void cancelEdits();
    else if (k === "open") void revertToOpen();
    else if (k === "made") void dropMade();
    else if (k === "layout") layoutBtn();
    else if (k === "rows") setRowLook(rowLook === "full" ? "brief" : "full");
    else if (k === "changeClient") setClientPicker(true);
    else if (k === "option") addOption();
    else if (k === "client") setClientScreen(true);
    else home?.onMore(k, saved, () => void persist("leave"));
  };

  return (
    <Screen onScrollBegin={() => {
      swipes.closeOpen();
      // the finger that starts this scroll went down a moment ago; an older touch (a tap on a field) does not count
      const inOpen = Date.now() - touchInOpen.current < motion.durSlow * 3;
      touchInOpen.current = 0;
      // the page scrolls from a finger on the open row (to its lower fields): the row stays open; anywhere else it folds
      if (!inOpen) void leaveRow(true, () => latest.current.closeRow());
    }}
      // the Editor template's places (EditorScreen keeps no `onScrollBegin` — the open row must fold on a scroll, DS §8.3: the screen
      // stands them itself): «‹» left, «⋯» the last on the right, the step pinned at the bottom in one compact row
      testID="estimate-editor"
      // the one header's editor kind (design/gorix-ds/GORIX-DS.md §12.12 «Редактор»): «×» · «Смета EST-0006» + the state line («Черновик сохраняется сам · Демо») · «⋯»
      // #4589 (audit v5 «статус без значка»): the state line's status word gets its icon — «◌ Черновик · сохранено 8:19»
      head={{ kind: "editor", stateStatus: tplEdit || !existing ? undefined : changedAfterSend && existing.status === "draft" ? { status: estimateView(existing).s } : { status: estimateStatusView(existing.status).s, draft: estimateStatusView(existing.status).d }, exit: home ? "back" : undefined, stateKeep: changedAfterSend && existing?.status !== "draft" ? 2 : 1 }}
      title={tplEdit ? t("est.tpl.editTitle") : existing ? [t("ue.title"), existing.number].filter(Boolean).join(" ") : t("ue.newTitle")}
      // DS §12.12 №5: «Черновик · сохранено 8:19» (the version's own save time), «Демо» joins it in the header; no «?» by the title
      subtitle={tplEdit ? undefined : existing ? [changedAfterSend && existing.status === "draft" ? t(estimateView(existing).l) : t(estimateStatusView(existing.status, isClientSigned(existing)).l), changedAfterSend && existing.status !== "draft" ? t("r1.est.changedAfterSend") : null, savedWord].filter(Boolean).join(" · ") : unsaved && savedWord ? [t(estimateStatusView("draft").l), savedWord].join(" · ") : t("proto.est.autosave")}
      back={back}
      onLeave={(proceed) => void close(proceed)}
      hintKey="estimate-builder"
      // #2935 п.1 (founder 27.11, «как у Джобер»; replaces #2379 «Отправить — вверху» in this part): the send is the main one of the
      // bottom bar — the header keeps only «⋯» (one place for one action)
      help={!tplEdit ? help : undefined}
      right={tplEdit ? undefined : <MoreButton items={moreList} onMore={onMore} a11y={t("est.actions")} testID="est-menu" whole />}
      footer={stepRow ?? undefined}
      footerWide
      form="wide"
    >
      <Menu visible={!!addAt} anchor={addAt} items={addItems(addAt && choosesGroup ? addInto() : undefined)} onSelect={onAddMenu} onClose={() => setAddAt(null)} />
      <RevealOnTick tick={revealTick} target={missing === "client" || techNoAddress ? clientRef : linesRef} />
      <ClientView visible={clientScreen} estimateId={estimateId} existing={existing} doc={doc} title={title} customer={customer} property={property} leadId={leadOf} onClose={() => setClientScreen(false)} />
      {/* #2363 F33: no line over the estimate that pushes everything down — the header line says «изменена после отправки» */}
      {/* #2381: the phone refused to keep the edits (full storage) — said, with the way out («Готово» saves them) */}
      {drafts.writeFailed ? (
        <View testID="k1-write-failed">
          <StatusNote tone="warn">{t(home ? "as5571.draft.writeFailed" : "k1.writeFailed")}</StatusNote>
        </View>
      ) : null}
      {/* #2381: a saved estimate with edits on the phone — said in one line; «Отменить» takes them back (asked first) */}
      {/* Р2: a signed estimate shown as saved; the edits kept aside on the phone — said, with the way to drop them */}
      {keptAside ? (
        <View testID="k1-kept">
          <RowView>
            <Icon name="note" s={size.iconSm} />
            <T v="caption" tone="mut" style={{ flex: 1, minWidth: 0 }}>
              {t("k1.keptLine")}
            </T>
            <View testID="k1-kept-reset">
              <Button label={t("k1.reset")} variant="ghost" onPress={() => void dropKept()} />
            </View>
          </RowView>
        </View>
      ) : null}
      {/* not while the phone fails to keep them: «уже хранится на телефоне» would contradict the warning above (code review of #2423) */}
      {noPlaceSaid ? (
        <Banner
          testID="ue-refused"
          tone="bad"
          title={t(rejectedLabel(noPlaceSaid))}
          hint={refusedWhy(noPlaceSaid)}
          action={{ label: t("as5571.refusedGo"), onPress: () => router.push((canOpen(store.role, "/triage") ? `/triage?id=rej-${noPlaceSaid.id}` : "/settings/profile") as Href) }}
        />
      ) : null}
      {/* #5571: a draft saves itself — no «Правки с момента открытия»; not saved — why, in the same quiet line */}
      {holdSaid && !noPlace && !changedSaid && !drafts.writeFailed ? (
        <View testID="ue-hold">
          <RowView>
            <Icon name="note" s={size.iconSm} />
            <T v="caption" tone="mut" style={{ flex: 1, minWidth: 0 }}>{t(home && holdSaid === "refused" ? "as5571.draft.refused" : `as5571.hold.${holdSaid}`)}</T>
          </RowView>
        </View>
      ) : null}
      {existing && ((dirty && !auto) || changedSaid) && !signed && !keptAside && !drafts.writeFailed ? (
        <View testID={changedSaid ? "k1-changed" : "k1-unsaved"}>
          <RowView>
            <Icon name="note" s={size.iconSm} />
            {/* founder 23.11 (#2423: «несохранённые правки — что это значит? Там должен быть знак вопроса»; audit MAP §6): the words say
                what it is, «?» right after them explains Готово / Отменить (DS Б7) */}
            <T v="caption" tone="mut" numberOfLines={1} style={{ flexShrink: 1, minWidth: 0 }}>
              {changedSaid ?? t("k1.unsaved")}
            </T>
            <HelpButton title={changedSaid ?? t("k1.unsaved")} text={t(!changedSaid ? "k1.unsavedHelp" : dirty ? (home ? "as5571.draft.openHelp" : "c5526.openHelp") : "c5526.focusHelp")} testID="k1-unsaved-help" />
          </RowView>
        </View>
      ) : null}
      {/* #5381: words, not a note with a button: the way out («Готово», the send) is in the bar already (rule 34) */}
      {holds === "canSign" ? (
        <View testID="ue-client-can-sign">
          <T v="caption" tone="mut">{t("uns5381.until")}</T>
        </View>
      ) : null}
      {draft && !existing ? (
        <View testID="est-draft">
          {/* a hint in one line, the way out beside it (not a card) */}
          <RowView>
            <Icon name="note" s={size.iconSm} />
            <T v="caption" tone="mut" numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>
              {t("proto.est.draftBack")}
            </T>
            <View testID="est-draft-restart">
              <Button label={t("est.draft.restart")} variant="ghost" onPress={() => setAskRestart(true)} />
            </View>
          </RowView>
        </View>
      ) : null}
      <MainSide>
        <View style={{ gap: space[3] }}>
          {tplEdit ? (
            <View testID="est-tpl-editing">
              <T v="caption" tone="mut">{t("est.tpl.editHint")}</T>
            </View>
          ) : (
          <View ref={clientRef} collapsable={false} style={{ gap: space[1] }} testID="est-client">
          {/* DS §12.12 №5: «LA Linda Alvarez / 2207 Ocean Park Blvd, Santa Monica ›» — the row card «цифры справа» with the pastel initials */}
          {home && customer ? (
            // #5571: a draft's own screen — the client's Call · Text · Route in his row, as the view had them
            <ContactRow
              testID="est-client-card"
              title={customer.name || customer.phone}
              subtitle={joinAddress(property?.address, property?.city.split(",")[0]) || t("lead.noAddress")}
              city
              initials={initials(customer.name)}
              kind="document"
              contact={{ phone: customer.phone, email: customer.email, addr: estimateAddress(property, customer.billing, db.properties.filter((x) => x.customerId === customer.id), (n) => t("lst.moreN", { n })) }}
              link={t("lk5571.clientCard")}
              onOpen={clientCard ? () => router.push(`/client/${clientCard}`) : undefined}
            />
          ) : (
          <FigureRow
            testID="est-client-card"
            title={customer?.name ?? t("ue.pickClient")}
            line={customer ? joinAddress(property?.address, property?.city.split(",")[0]) || t("lead.noAddress") : undefined}
            avatar={customer ? { initials: initials(customer.name), name: customer.name } : undefined}
            icon={customer ? undefined : "user"}
            tone={missing === "client" ? "warn" : undefined}
            // #4499 (founder 16.12, #4414 «А»): a client chosen — the press opens their card (the draft saves itself; «назад» comes back);
            // none yet — the picker, in a draft only (#2406: one that went out stays with its client; «Сменить клиента» is in «⋯»)
            onPress={clientCard ? () => router.push(`/client/${clientCard}`) : !customer && !clientLocked ? () => setClientPicker(true) : undefined}
          />
          )}
          {missing === "client" ? <FieldError text={t("ue.pickClient")} testID="ue-missing-client" /> : null}
          {/* #5331, rule 33: what to do — ask the office; the button calls it (the company's phone) */}
          {techNoAddress ? (
            <StatusNote tone="warn" testID="ue-tech-no-address" action={officeTel ? { label: t("w5331.callOffice"), testID: "ue-tech-call-office", onPress: () => void Linking.openURL(officeTel).catch(() => {}) } : undefined}>
              {t("w5331.techNoAddress")}
            </StatusNote>
          ) : null}
          </View>
          )}
          {home?.above(saved)}
          {tplEdit ? (
            <View testID="ue-title">
              <Labeled label={t("est.tpl.name")}>
                <TextField type="title" required value={title} onChangeText={setTitle} placeholder={t("est.tpl.name")} />
              </Labeled>
            </View>
          ) : null}

          {/* one option: nothing to choose — «Вариант» is in «＋» of the lines; several: the segments and their totals (DS §8.10) */}
          {doc.options.length > 1 ? (
          <OptionsCard
            options={doc.options}
            curId={option.id}
            totals={optionSums}
            locked={signed}
            clientScreen={clientScreen}
            reveal={varAdded}
            onRevealed={() => setVarAdded(0)}
            unpriced={new Set(problems.noPrice.map((x) => x.lineId))}
            onPick={pickOption}
            onCopy={addOption}
            onRecommend={setRecommended}
            onRename={renameOption}
            onDelete={removeOption}
          />
          ) : null}


          <View ref={linesRef} collapsable={false} style={{ gap: space[1] }}>
          {option.lines.length === 0 ? (
              // #2363 (founder 21.11: «Позиций пока нет — блок некрасивый»): DS §13 «Пусто — данных нет вообще» — the object's icon,
              // the words, one line why, and the two ways to add (secondary: the screen's main action is the bar below)
              <Empty
                testID="est-empty"
                icon="estimate"
                title={t("est.row.empty")}
                hint={signed ? undefined : t("r1.est.emptyHint")}
                action={addGrid ?? undefined}
              />
            ) : null}
          {/* the lines' card only when there are lines: the empty state is its own card, never a card in a card */}
          {/* #4497 (founder 16.12, #4495; DS §8.3а): each line is a card of its own (the row draws its ground and four corners), a
              gap between two lines; a group's title stands OVER its cards with its sum; one list still, so a line drags from group to
              group */}
          {/* (code review: a section added to an empty estimate must show — the list is there once it has a section, lines or not) */}
          <ListFrame empty={option.lines.length === 0 && !(option.sections ?? []).length} missing={missing === "lines"}>
            <SortableList
              // #4497: each line its own card (ui/groupedList `useRecordEdge`: all corners `radius.inner` 14, #4661), `rhythm.cardGap` between two lines — the gap
              // is part of the row's height (the drag counts it) and outside its card (features/estimate/rowCards)
              rowLook={(r, i) => rowCardLook(r, i, recordEdge, space[3])}
              rowGap={(r, i) => rowCardGap(view, r, i, rhythm.cardGap)}
              // #2424: a hidden line's dashed frame goes around the whole line, its «≡» too
              rowFrame={(r) => r.type === "line" && isHidden(r.line)}
              noHandle={(r) => r.type === "section" && !!r.section.kind && r.section.kind !== "module"}
              rows={view}
              openKey={openId ? `l:${openId}` : renamingId ? `s:${renamingId}` : null}
              locked={signed}
              onDrop={dropRow}
              onHold={setHoldSection}
              onLift={setLifted}
              // the open row folds first (the whole list folds): a wrong one stays, says why (the errors, the scroll) and the drag does
              // not start — never silently (code review of «б»)
              beforeBegin={() => leaveRow(false)}
              // #2363 (founder 21.11: «не вижу, как перетаскивать»; DS §8.3): every folded line shows its «≡» — the only way to drag (#5381)
              renderRow={(r, i) =>

              r.type === "section" ? (
                <View key={`s-${r.section.id}`}>
                  {i > 0 && !hasGroups ? <Divider /> : null}
                  <SectionHeader
                    gapAbove={hasGroups && i > 0}
                    section={r.section}
                    depth={r.depth}
                    title={secTitle(r.section)}
                    {...sectionSum(r.section.id)}
                    up={sectionFacts.get(r.section.id)!.up}
                    down={sectionFacts.get(r.section.id)!.down}
                    lineCount={r.lineCount}
                    collapsed={r.collapsed}
                    renaming={renamingId === r.section.id}
                    locked={signed}
                    api={sectionApi}
                  />
                </View>
              ) : r.type === "kind" ? (
                <View key={`k-${r.sectionId}-${r.group}`} testID={`est-sec-kind-${r.group}`} style={{ paddingLeft: r.depth === 1 ? space[4] : 0, paddingTop: space[3], paddingBottom: space[2] }}>
                  <GroupHead sub title={kindName(r.group)} {...(({ total, spent }) => ({ value: total, valueNote: spent }))(!signed && activeLines(r.lines).some((l) => !zeroQty(l) && lineOpen(l)) ? { total: DASH, spent: undefined } : groupFigures(groupSum(r.lines, sectionSubtotals({ ...layoutOpt, lines: r.lines }, s).bySection[r.sectionId] ?? 0, seen)))} />
                </View>
              ) : r.type === "add" ? (
                addRow(r.sectionId, r.depth, `a:${r.sectionId ?? ""}` === lastAddKey)
              ) : r.type === "unsectioned" ? (
                <View key="unsectioned" testID="est-sec-loose" style={hasGroups && i > 0 ? { paddingTop: space[3] } : undefined}>
                  {i > 0 && !hasGroups ? <Divider /> : null}
                  <LooseHeader {...looseSum} canName={!signed && canAddSection(option) && looseOwnLines(option).length > 0} onName={(title) => setOption((o) => nameLoose(o, title))} />
                </View>
              ) : (
                <View key={r.line.id} style={{ paddingLeft: r.depth === 1 ? space[4] : 0 }}>
                  <LineRow
                    line={r.line}
                    open={openId === r.line.id}
                    total={totalById.get(r.line.id) ?? 0}
                    costsVisible={seeCosts}
                    clientScreen={clientScreen}
                    priceList={db.catalog}
                    qtyNext={qtyChain.includes(r.line.id) ? qtyChain[qtyChain.indexOf(r.line.id) + 1] : undefined}
                    form={rowForm}
                    api={rowApi}
                    locked={signed}
                    unhiddenMark={unhiddenIds.includes(r.line.id)}
                    catalog={openId === r.line.id && store.role !== "tech" ? catalogStateOf(r.line) : undefined}
                    catalogAdd={store.role !== "tech" && !catalogStateOf(r.line).linked}
                    autoFocus={focusRow?.id === r.line.id ? focusRow.field : undefined}
                    checkPrice={checkPrice.includes(r.line.id)}
                    view={lifted ? "brief" : rowLook}
                    swipeHint={!hintDone && !signed && !lifted && !!swipeHint.state && swipeHintDue(swipeHint.state, reduceMotion) && r.line.id === firstLineId}
                    onSwipeHintPlayed={onHintPlayed}
                    onTouchOpen={openId === r.line.id ? markTouchInOpen : undefined}
                    revealAt={revealRow.id === r.line.id ? revealRow.n : 0}
                    revealInstant={revealRow.instant}
                    revealField={revealRow.id === r.line.id ? revealRow.field : undefined}
                    frame={false}
                    moreProblems={queue.some((x) => x.lineId !== r.line.id)}
                    stopNote={lineStop?.id === r.line.id ? lineStop.text : undefined}
                  />
                </View>
              )
              }
            />
          </ListFrame>
          {missing === "lines" ? <FieldError text={t("ue.empty")} testID="ue-missing-lines" /> : null}
          </View>
        </View>

        <View style={{ gap: space[3] }}>
          {/* #4403: what is wrong with the lines — said once, over «Итого» (a phone: under the list; from 820: beside it), with the way
              to the first one. Under the lines, never over them: a banner that comes or goes never moves the row under the finger */}
          {stepRow ? null : problemRow}
          <TitledCard title={t("lk5571.clientPays")} testID="est-totals">
            <TitledCardRow>
              <SumRow firm testID="est-subtotal" label={t("lk5571.sub")} value={noSum ? DASH : docMoney(totals.subtotal)} />
            </TitledCardRow>
            {/* DS §8.7а: Скидка / Налог / Депозит — one line each, set right in the row (no sheet); applies at once. An empty field is «none» (#5571) */}
            <ModeRow
              title={t("ue.discount")}
              modes={moneyModes}
              mode={s.discount && !zeroDiscount(s.discount) ? discountMode(s.discount) : "off"}
              off="off"
              onMode={(k) => {
                discMemo.current = remember(discMemo.current, s.discount);
                setSettings({ discount: discountFor(k, s.discount, discMemo.current) });
                focusTotals("discount", k);
              }}
              field={(k) =>
                k === "pct" ? (
                  <View key="pct" testID="est-discount-pct"><PctField unit signless zeroEmpty a11yLabel={t("ue.discount")} focusNow={focusOf("discount")} onTyping={typingOf("discount")} barNote={hintText} maxBps={10000} onTyped={typed.on("discount")} place={totalsPlace("discount")} bps={s.discount?.kind === "pct" ? discountBps(s.discount.value) : 0} onChange={(b) => typeDiscount({ kind: "pct", value: String(b / 10000) })} /></View>
                ) : (
                  <View key="fixed" testID="est-discount-fixed"><MoneyField unit signless zeroEmpty a11yLabel={t("ue.discount")} focusNow={focusOf("discount")} onTyping={typingOf("discount")} barNote={hintText} onTyped={typed.on("discount")} place={totalsPlace("discount")} cents={s.discount?.kind === "fixed" ? s.discount.cents : 0} onChange={(c) => typeDiscount({ kind: "fixed", cents: c })} /></View>
                )
              }
              sum={totals.discount ? `−${docMoney(totals.discount)}` : DASH}
              locked={signed}
              testID="est-discount-row"
              note={<>{totalNote("discount")}{typedNote("discount")}{signed && !taxRow ? <View testID="est-totals-signed"><T v="caption" tone="mut">{t("ue.totalsSigned")}</T></View> : null}</>}
            />
            {/* #5154 (founder 24.12): no tax row while the company does not charge it; an estimate that has a tax keeps its row */}
            {taxRow ? (
              <ModeRow
                title={t("lk5571.tax")}
                modes={taxModes}
                mode={s.tax.enabled && !exempt ? "pct" : "off"}
                off="off"
                onMode={(k) => {
                  if (k === "pct") changeTax({ enabled: true, ratePpm: prefillTaxRatePpm(s.tax, db.company) }); // #2456, #5154: the company's rate is put at once, seen and editable
                  else {
                    // #4416: the tax's toggle is a switch (a press anywhere flips it) — an old «по видам» setting turned off cannot be turned
                    // on as it was (on asks «Пересчитать» to the whole amount), so its off is said with «Вернуть» (rule 5); a plain tax — no toast
                    const off = taxOff(s.tax);
                    setSettings({ tax: off.tax });
                    const back = off.restore;
                    if (back) toast.show(t("ue.taxOffToast"), localUndo(() => setSettings({ tax: back })));
                  }
                  focusTotals("tax", k);
                }}
                field={() =>
                  partialTax ? (
                    <T v="caption" tone="mut">{`${ppmToPctText(taxRatePpm(s.tax))}%`}</T>
                  ) : (
                    <View testID="est-tax-rate"><RatePctField unit a11yLabel={t("ue.taxRate")} focusNow={focusOf("tax")} onTyping={typingOf("tax")} barNote={hintText} onTyped={typed.on("tax")} place={totalsPlace("tax")} ppm={taxRatePpm(s.tax)} onChange={(p) => setSettings({ tax: wholeTax(s.tax, { ratePpm: Math.min(p, 1_000_000) }) })} /></View>
                  )
                }
                sum={s.tax.enabled && !exempt && !noSum ? docMoney(totals.tax) : DASH}
                locked={signed || exempt}
                testID="est-tax-row"
                note={
                  <>{totalNote("tax")}{exempt ? (
                    <View testID="est-tax-exempt"><T v="caption" tone="mut">{t("ue.taxExemptClient")}</T></View>
                  ) : signed ? (
                    // a signed estimate: the rows do not change — said once, under the tax (CRM review: «не говорят почему»)
                    <View testID="est-totals-signed"><T v="caption" tone="mut">{t("ue.taxSigned")}</T></View>
                  ) : s.tax.enabled && wordsOf(typed.rows.tax) ? (
                    // the field is too narrow for its hint: the hint goes under the row
                    typedNote("tax")
                  ) : s.tax.enabled && partialTax ? (
                    <View testID="est-tax-partial" style={{ gap: space[2] }}>
                      <T v="caption" tone="mut">{t("ue.taxPartial")}</T>
                      <Button label={t("ue.taxWhole")} variant="secondary" full onPress={() => changeTax({})} />
                    </View>
                  ) : null}</>
                }
              />
            ) : null}
            <TitledCardRow>
              <Divider />
            </TitledCardRow>
            <TitledCardRow>
              <SumRow strong testID="est-total" label={t("ue.total")} value={noSum ? t("est.open.sum") : docMoney(totals.total)} />
            </TitledCardRow>
            <ModeRow
              title={t("ue.deposit")}
              modes={moneyModes}
              mode={zeroDeposit(s.deposit) ? "off" : depositMode(s.deposit)}
              off="off"
              onMode={(k) => {
                depMemo.current = remember(depMemo.current, s.deposit);
                setSettings({ deposit: depositFor(k, s.deposit, depMemo.current) });
                focusTotals("deposit", k);
              }}
              field={(k) =>
                k === "pct" ? (
                  <View key="pct" testID="est-deposit-pct"><PctField unit signless zeroEmpty a11yLabel={t("ue.deposit")} focusNow={focusOf("deposit")} onTyping={typingOf("deposit")} barNote={hintText} maxBps={10000} onTyped={typed.on("deposit")} place={totalsPlace("deposit")} bps={s.deposit.kind === "pct" ? s.deposit.bps : 0} onChange={(b) => typeDeposit({ kind: "pct", bps: b })} /></View>
                ) : (
                  <View key="fixed" testID="est-deposit-fixed"><MoneyField unit signless zeroEmpty a11yLabel={t("ue.deposit")} focusNow={focusOf("deposit")} onTyping={typingOf("deposit")} barNote={hintText} onTyped={typed.on("deposit")} place={totalsPlace("deposit")} cents={s.deposit.kind === "fixed" ? s.deposit.cents : 0} onChange={(c) => typeDeposit({ kind: "fixed", cents: c })} /></View>
                )
              }
              sum={totals.deposit && !noSum ? docMoney(totals.deposit) : DASH}
              locked={signed}
              testID="est-deposit-row"
              note={<>{totalNote("deposit")}{typedNote("deposit")}</>}
            />
            {totals.deposit && !noSum ? (
              <TitledCardRow>
                <SumRow firm testID="est-left" label={t("lk5571.left")} value={docMoney(sumCents([totals.total, -totals.deposit]))} />
              </TitledCardRow>
            ) : null}
            {!noSum && ifAllRows.length ? (
              <TitledCardRow>
                <TotalsExtra client={ifAllRows} testID="est-card-breakdown" />
              </TitledCardRow>
            ) : null}
          </TitledCard>
          {noSum ? null : <OwnCard own={own} onLine={signed ? undefined : (id) => goProblem([{ lineId: id, optionId: option.id, optionIndex: cur, kind: "noCost" }])} />}
          <ClientDocument
            title={tplEdit ? undefined : { value: title, placeholder: t("ue.jobTitle"), onChange: setTitle }}
            {...home?.document(saved)}
            doc={doc}
            company={db.company}
            lang={docLanguageFor(db, { customerId, leadId: leadOf })}
            onNote={(v: string) => setDoc((d) => ({ ...d, note: v }))}
            onTerms={(v: string) => setDoc((d) => ({ ...d, terms: v }))}
            noTerms={!!tplEdit}
            locked={signed}
            signed={signed}
          />
          {home?.links(saved)}
          {tplEdit ? (
            <View testID="est-tpl-save">
              <Button label={t("est.tpl.saveTemplate")} icon="check" full disabled={!title.trim()} onPress={saveTemplate} />
            </View>
          ) : (
            <>
              {!mayHere && property && !techNoAddress ? (
                <View testID="ue-not-here">
                  <T v="caption" tone="mut">
                    {t("est.tech.notHere")}
                  </T>
                </View>
              ) : null}
              {/* the tech saves; the office sends (#1113, DS §8.9) */}
              {canSend || home ? null : <View testID="est-bar-office"><T v="caption" tone="mut" numberOfLines={1}>{t("est2.bar.officeSends")}</T></View>}
            </>
          )}
        </View>
      </MainSide>

      <Sheet visible={picker !== null && db.catalog.length === 0} onClose={() => setPicker(null)} title={t("est.row.pickTitle")}>
        <View testID="est-catalog-empty" style={{ gap: space[3] }}>
          <T v="body" tone="mut">
            {t("est.row.emptyCatalog")}
          </T>
          <Button
            label={t("est.row.openCatalog")}
            icon="search"
            variant="secondary"
            onPress={() => {
              setPicker(null);
              router.push("/catalog");
            }}
          />
        </View>
      </Sheet>
      <PickerSheet<string>
        visible={picker !== null && db.catalog.length > 0}
        title={picker !== null && typeof picker === "object" && "replace" in picker ? t("est.row.replaceTitle") : t("est.row.pickTitle")}
        items={[
          ...(picker !== null && typeof picker === "object" && "replace" in picker ? [{ key: "__clear__", label: t("est.row.clear") }] : []),
          ...[...db.catalog]
            .filter((x) => !(picker !== null && typeof picker === "object" && "replace" in picker) || x.kind !== "kit")
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((x) => ({ key: x.id, label: x.name, subtitle: `${t(kindLabel(x.kind))} · ${money(itemPrice(x, db.catalog))} / ${x.unit}` })),
        ]}
        value={null}
        onSelect={(k) => (k === "__clear__" && typeof picker === "object" && picker && "replace" in picker ? clearRow(picker.replace) : fromCatalog(k))}
        many={picker !== null && !(typeof picker === "object" && "replace" in picker) ? { label: (n) => t("e4590.addN", { n }), onApply: fromCatalogMany, start: t("e4590.pickMany"), hint: t("e4590.manyHint") } : undefined}
        onClose={() => setPicker(null)}
        onExited={() => {
          const next = afterPicker.current;
          afterPicker.current = null;
          next?.();
        }}
        testID="est-catalog-picker"
      />
      <PickerSheet<string>
        visible={moveFor !== null}
        title={t("est.sec.moveTitle")}
        items={[
          { key: "__up__", label: t("est.sec.moveUp") },
          { key: "__down__", label: t("est.sec.moveDown") },
          // the sections as the list counts them (a broken or past-the-limit one is not offered); a subsection with its parent.
          // #4839: a line of the measurement stays in its own section — only «Выше / Ниже» (and «без раздела» for a line that has none)
          ...(moveLine0?.source ? [] : countedSections(layoutOpt).filter((x) => x.kind !== "module").map((x) => {
            const parent = x.parentId ? layoutOpt.sections?.find((y) => y.id === x.parentId) : undefined;
            return { key: x.id, label: parent ? `${secTitle(parent)} > ${secTitle(x)}` : secTitle(x) };
          })),
          ...(moveLine0?.source && moveLine0.sectionId ? [] : [{ key: "__none__", label: t("est.sec.moveNone") }]),
        ]}
        value={null}
        onSelect={(k) => moveFor && doMove(moveFor, k)}
        onClose={() => setMoveFor(null)}
        testID="est-move-picker"
      />
      {/* the question of the tax (an old estimate taxed by kind: turning it on changes the client's sum) — the one sheet of the
          totals; the values themselves are set in their rows (DS §8.7а) */}
      <Sheet visible={taxAsk !== null} onClose={() => setTaxAsk(null)} title={taxAsk ? t("ue.taxAskTitle") : undefined}>
        <View style={{ gap: space[3] }}>
          {taxAsk ? (
            <View testID="est-tax-ask" style={{ gap: space[3] }}>
              {taxAsk.diffs.map((d, i) => (
                <T key={i} v="body" tone="mut">
                  {taxAsk.diffs.length > 1 ? t("ue.taxAskOption", { name: d.name, was: docMoney(d.was), will: docMoney(d.will) }) : t("ue.taxAskBody", { was: docMoney(d.was), will: docMoney(d.will) })}
                </T>
              ))}
              <SheetFooter>
                <ButtonPair
                  ids={{ main: "est-tax-ask-yes", second: "est-tax-ask-no" }}
                  main={{ label: t("ue.taxAskYes"), onPress: () => { setSettings({ tax: taxAsk.tax }); setTaxAsk(null); } }}
                  second={{ label: t("ue.taxAskNo"), variant: "secondary", onPress: () => setTaxAsk(null) }}
                />
              </SheetFooter>
            </View>
          ) : null}
        </View>
      </Sheet>
      {dialog}
      {versions}
      <Sheet visible={askRestart} onClose={() => setAskRestart(false)} title={t("est.draft.ask")}>
        <View testID="est-draft-ask" style={{ gap: space[3] }}>
          <T v="body" tone="mut">{t("est.draft.askHint")}</T>
          <View testID="est-draft-delete">
            <Button label={t("est.draft.delete")} icon="close" variant="danger" full onPress={restart} />
          </View>
          <View testID="est-draft-keep">
            <Button label={t("common.cancel")} variant="secondary" full onPress={() => setAskRestart(false)} />
          </View>
        </View>
      </Sheet>
      {match.sheet}
      {/* «С чего начать?» (spec 07 §7.4): a choice menu in a sheet — rows (rule 12) */}
      <Sheet
        visible={startOpen && asked}
        onClose={() => start(null)}
        title={t("est.tpl.start")}
        onExited={() => {
          const next = afterStart.current;
          afterStart.current = null;
          // two frames on: the web gives the focus back to what opened the sheet («⋯», «Из шаблона…») right after it is gone —
          // the row opened before that would lose the cursor in «Кол-во»
          if (next) requestAnimationFrame(() => requestAnimationFrame(next));
        }}
      >
        <View testID="est-start" style={{ gap: space[1] }}>
          {pickOnly ? null : (
            <View testID="est-start-blank">
              <ListRow title={t("est.tpl.blank")} subtitle={t("est.tpl.blankHint")} left={<Icon name="plus" />} onPress={() => start(null)} />
            </View>
          )}
          {/* asked for templates and there are none: say how one is made (DS §8.13, §13) */}
          {pickOnly && !templates.length ? <Empty icon="doc" title={t("est.tpl.empty")} hint={t("est.tpl.emptyHint")} testID="est-start-none" /> : null}
          {templates.map((x, i) => (
            <View key={x.id} testID={`est-start-${x.id}`}>
              {pickOnly && i === 0 ? null : <Divider />}
              <ListRow
                title={x.name}
                // #5146: no sum of the company's prices for the technician
                subtitle={[t("est.tpl.options", { n: x.doc.options.length }), hidesPrices(store.role) || x.hiddenPrices ? null : t("est.tpl.from", { sum: money(templateFromCents(x.doc, db.catalog)) })].filter(Boolean).join(" · ")}
                left={<Icon name="doc" />}
                onPress={() => start(x)}
              />
            </View>
          ))}
        </View>
      </Sheet>
      <ClientPicker
        visible={clientPicker}
        onClose={() => setClientPicker(false)}
        onPick={(cid, pid) => {
          choose(cid);
          pickClient(cid, pid);
        }}
        onPickBare={pickBare}
        // #2887: «⊕ Новый клиент» — the form over this screen (it stays mounted: nothing typed is lost); the sheet goes first
        // not for the tech (no client form), not for an estimate of a lead (its client is made from the lead — crm-reviewer №6)
        onNew={store.role === "tech" || leadOf ? undefined : (typed) => {
          // what was to follow the pick (the cursor to the first quantity, «Из шаблона…») follows the new client instead (№3)
          pendingAfterNew.current = afterClient.current;
          const q = typed ? `&name=${encodeURIComponent(typed)}` : "";
          afterClient.current = () => router.push(`/client/edit?for=${encodeURIComponent(handoffKey(estimateId))}${q}`);
          setClientPicker(false);
        }}
        onExited={() => {
          const next = afterClient.current;
          afterClient.current = null;
          // two frames on, as after «С чего начать?»: the web gives the focus back to the opener right after a sheet is gone
          if (next) requestAnimationFrame(() => requestAnimationFrame(next));
        }}
      />
      <LinkedQtySheet ask={linked?.ask ?? null} visible={linkedUp} onAnswer={answerLinked} onExited={linkedExited} />
      <PropertySheet value={newPlace} onClose={() => setNewPlace(null)} />
      {/* «Итого ˅» of the bar: what the total is made of — «если клиент включит всё на выбор», «Только для вас» (DS §8.9, #1362) */}

    </Screen>
  );
}

/** the page scrolls to the thing a press of «Сохранить» found missing (the screen's scroll is for its children: this is one) */
function RevealOnTick({ tick, target }: { tick: number; target: React.RefObject<ComponentRef<typeof View> | null> }) {
  const scroll = useScreenScroll();
  const reduce = useReducedMotion();
  useEffect(() => {
    if (tick > 0 && target.current && scroll) scroll.scrollToNode(target.current, space[6], !reduce);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);
  return null;
}


/** the lines' frame: no card of its own — each line draws its own card (`rowCardLook`); a missing list is framed in `bad` */
function ListFrame({ empty, missing, children }: { empty: boolean; missing: boolean; children: ReactNode }) {
  const { c } = useTheme();
  return <View style={{ gap: 0, ...(empty ? { display: "none" } : null), ...(missing ? { borderWidth: component.hairline, borderColor: c.status.bad.text, borderRadius: radius.card } : null) }}>{children}</View>; // #3772: the missing frame is the error colour, as a wrong field
}

