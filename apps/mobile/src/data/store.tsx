/**
 * App store. Two modes, same interface for every screen:
 *  - demo:  local test data (reseeded each day), nothing leaves the device;
 *  - cloud: signed in with a company — data comes from the OCTODEX database (src/cloud/repo.ts),
 *           every change is applied locally at once and sent through a persisted outbox (src/cloud/ops.ts).
 * Every mutation returns `undo` for the 5-second "Undo" toast (DS rule 10). In cloud mode an op is sent
 * only after that window, so Undo simply drops it from the outbox.
 */
import { leadScope } from "@/features/lead/leadWords";
import { clientPropertyFor, leadClientMatch, type LeadClientAnswer } from "@/features/leads";
import { leadMoveBlock, leadMoveNext, type LeadMovePlan, type LeadMoveTo } from "@/data/leadMove";
import { applyRefund, type RefundError } from "@/features/payments/refund";
import { applyAdvance, type AdvanceError } from "@/features/payments/advance";
import { paidAtIn } from "@/features/invoicePaidAt";
import { applyCreditRefund, applyCreditToInvoice, creditApplyTargets, mayCredit, setPayBack, withCreditsBack, withNextCredit, type CreditNoteError } from "@/features/payments/creditNote";
import { autoApplyOrder, DEFAULT_PO_TAX_PPM, changeOrderInvoiceDue } from "@octo/estimating-engine";
import { CATALOG_MARKUP_MAX_BPS, catalogPrice } from "@octo/estimating-engine";
import { companyMarkupBps, followCompanyMarkup, markupCandidates, ownMarkupOnSave, withCompanyMarkup } from "@/data/companyMarkup";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as Crypto from "expo-crypto";
import { motion } from "@octo/design-tokens";
import { useAuth, type DbRole } from "@/cloud/auth";
import { keepTakenBack, keptHere, setMemoryRecords, sweepSoon } from "./localFiles";
import { MEMBERSHIP_REREAD_MS, memberMatches } from "@/cloud/membershipSync";
import { appRoles, loadCompanyDB, loadCompanyModule, loadCostHistory, loadCostHistoryOf, loadPriceHistory } from "@/cloud/repo";
import { effectiveRole } from "@/nav/roles";
import { applyOp, cleanMethodLabel, estimateBaseAfter, estimateBaseNow, estimateMark, estimateOnServer, catalogCostChange, catalogItemChange, renewSession, sendVisitPoint, withCostsSeen, type Op, type OutboxItem } from "@/cloud/ops";
import { changesClient, clientOfSave, dropClientSave, unsentClient, withFirstClient, withSentClient } from "./estimateClient";
import { isUnreadOrder, laterOrderOps, withUnreadOrder, type PoOp } from "./purchaseOrderVersion";
import { sendHold, settleConflict, withoutSettled, type SendHold } from "./estimateConflict";
import { movesEstimateVersion, rebaseEstimateSaves, savesWaiting, versionSeen, withEstimateBase } from "./estimateBase";
import { leadWorkNext } from "./leadWork";
import { leavesOrphans } from "./undoRefs";
import { reminderMeta } from "@/features/invoiceReminders";
import { callNext, callOp, contactRowId, leadTouchNext, leadTouchOp, messageNext, messageOp, type LeadTouch } from "@/features/comms/contactEvents";
import { defaultLeadAssignee } from "@/features/leadAssignee";
import { keepLast, stepPending } from "@/features/location";
import { canArchive, canServe, sameClient } from "@/features/clients";
import { laterIso } from "@/features/estimateStatus";
import { canChangeEstimateClient } from "@/features/estimateStatus";
import { changeConsent, withConsent, type ConsentChange } from "@/features/locationConsent";
import { leadCols, leadWas, type LeadPatch } from "@/cloud/leadCols";
import { canMakeEstimateAt, keepCosts, leadEstimatePropertyId, serverSaysCosts } from "@/features/access";
import { changeOrderWriter, coBillInvoices } from "@/features/changeOrder/changeOrderSheetRule";
import { signTotalFor } from "@/cloud/legacyTotals";
import { leadStatusToDb } from "@/cloud/statusMap";

/** app lead status → public.leads.status */
const dbStatus = (s: LeadStatus): string => leadStatusToDb[s];
import { refreshDemoDates } from "./demoDates";
import { moveToTrash, restoreFromTrash, trashAfterRead, trashChain, trashParent, trashCut } from "@/features/trash";
import { makeSeed } from "./seed";
import { normalizeDB } from "./normalize";
import { peopleOf as clientPeople, cleanPeople, docLanguageFor, goesAt, leadPeopleOf, mainContact, nextClientNumber, peopleBaseOf, requestLanguage, withEstimateLanguage, withLanguageSource, withRequestLanguage } from "./people";
import { appLangNow, tFor, type DocLang } from "@/i18n/translate";
import { findJob, jobOfEstimate, nextJobNumber } from "./jobs";
import { techPayVisit, visitDueCents, visitDueParts } from "@/features/visitDue";
import { withNewJob, type NewJobInput } from "@/features/newJob";
import { lineChangeRefusal, lineSaveUndo, taxBefore, withJobLine, withJobTax, withoutJobLine, type JobTaxSet } from "@/features/jobLines";
import { jobStatusAfterSchedule, jobStatusAfterStep, withJobDone } from "@/features/jobDone";
import { draftMadeAt, purchaseClosed } from "@/features/jobPurchaseOpen";
import { applyCustomerPatch, customerWasOf, type CustomerPatch } from "./customerPatch";
import { statusAfterManualWin } from "@/features/clientRows";
import { inheritCategory } from "@/features/serviceCategories";
import { rescheduled, canCancel, canNoShow, canReschedule, hasPlannedInspection, jobRollsBack, leadRollsBack, mayMarkNoShow, noShowJobRollsBack, stepChange, withAssignees } from "@/features/schedule";
import { hasAddress } from "@/features/addressLine";
import { cityLine, splitGateCodes, withGateCodes } from "@/features/properties";
import { docForSave, exemptDoc, newToken, normalizeDoc, storedDoc, summarize, unsummed } from "@/features/estimateDoc";
import { companyTax, salesTaxDiffers } from "@/features/estimateTax";
import { syncCompanyTerms, termsForNew, termsOnClientChange, withFrozenTerms, type TermsFor } from "@/features/estimateTerms";
import { withSnooze } from "@/features/attentionSnooze";
import { contractInvoice, contractInvoices, secondFinal, voidRefusal, withTaxSplit, type VoidRefusal } from "@/features/contractInvoice";
import { jobCreditCents } from "@/features/contractKind";
import { canCountersign, canEditMember, canGrantSign, canManageLink, canSignDraftOnSite, clientSigned, companyDeclined, companySigned, reopened, savedSignature, validUntilFor } from "@/features/estimateSign";
import { acceptPayment, approveChangeOrderCredit, creditNoteTaxCents, invoiceOwes, sumCents } from "@octo/estimating-engine";
import {
  changeOrderApproveOp, changeOrderDeclineOp, changeOrderNotHis, coJobCancelled, coJobClosed, coNewInvoice, changeOrderRevokeOp, changeOrderSave, changeOrderSendOp, changeOrderTax,
  type ChangeOrderApproveRefusal, type ChangeOrderDeclineRefusal, type ChangeOrderRevokeRefusal, type ChangeOrderSaveRefusal, type ChangeOrderSendRefusal,
} from "@/data/changeOrders";
import { fetchChangeOrderLink } from "@/cloud/changeOrderLink";
import { markNotDuplicateDb, mergeCustomersDb } from "@/features/clientDuplicates";
import { canRetry, keepPhotoLocal, keepReceiptLocal, markPhoto, markReceipt } from "./photoUpload";
import { deviceGeneration, flushAllWriters, onDeviceForgotten, todayKey, usePersistentState } from "./persist";
import { clearSent, hasSendLock, keepMarked, markSending, noteSent, sendingElsewhere, sentOwed, withSendLock } from "./sendLock";
import { cloudCacheKey, isNewCacheKey, othersCaches, othersCopies } from "./cacheKey";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { backoffMs, classify, isAccessDenied, isModuleInactive, isTariff, isUnknownOp, isRowConflict, isStuck, isParentInTrash, isTrashRefusal, MAX_TRIES, maybeOpOnly, needsSignIn, STUCK_RETRY_MS } from "./outboxRetry";
import { dependentsOf, isMoneyOp, liveOf, madeOnQueue, nextToSend, opsAbout, clientOpsOf, releaseOpsOf, waitingFor } from "./outboxDeps";
/** how long «Send» waits for the estimate's own ops to reach the server before it says so (#4828) */
/** #5387: how often a card the device refused is written again */
const LAND_AGAIN_MS = 3000;
/** #5387: only the refused changes in the queue the device holds (refusedHandover.heldOnDevice): their whole record, else as long as they are */
async function holdOnDevice(groups: readonly RefusedGroup[], still: () => boolean): Promise<void> {
  for (const whole of [true, false]) {
    try {
      const there = parseOutbox(await AsyncStorage.getItem(OUTBOX_KEY));
      const next = JSON.stringify(heldOnDevice(there, groups, whole));
      if (still() && next !== JSON.stringify(there)) await AsyncStorage.setItem(OUTBOX_KEY, next);
      return;
    } catch {
      // not the whole: the shorter; not even that: noteSent keeps another window from it
    }
  }
}
/** money, and a signature: a second try could do it twice */
const onceOnly = (o: OwnedItem) => isMoneyOp(o, MONEY_KINDS) || /\.(approve|sign|countersign)$/.test(o.op.k);
const PUBLISH_WAIT_MS = 12_000;
/** how often the company is read again while the app is open; also the most often after the canvas's strokes (#5509) */
const POLL_MS = 30_000;
/** #5505 п.5: back in the app — the company is read at once, unless it was read this long ago */
const FRESH_MS = 3_000;
/** …and while an estimate is on the screen: how often the server is asked whether it is another one there now (two tiny requests) */
const WATCH_MS = 10_000;
import { SEND_AFTER_MS } from "@/cloud/outboxTiming";
import { publishEstimateLinkRpc, type PublishLink } from "@/cloud/estimateLink";
import { publishFlow } from "@/features/publishLink";
import { signedCopyLinkRpc, type SignedCopyLink, type SignedDoc } from "@/cloud/signedCopyLink";
import { changeOrderOps, settleSignedLink, signedNow } from "@/features/signedCopyRule";
import { leavingSummary, MONEY_KINDS } from "./syncLink";
import { jobCancelRefusal, type JobCancelRefusal } from "@/features/jobCancel";
import { copyOfRejectedEstimate, copyPlaceOf } from "./rejectedEstimateCopy";
import { resaveClientOp } from "./rejectedClientEdit";
import { withLaterEdits } from "./rejectedForm";
import { cardsWaiting, hasCard, heldBack, holdsShorter, isRefused, refusedItem, withoutCards, withWaiting, heldOnDevice, type RefusedGroup } from "./refusedHandover";
import { autoKey, autoRefused, copyMoves, parseRejected, dropGroupPriceOps, dropSettingsOps, dropSupplierTaxOps, dropTemplateOps, groupPriceRejected, itemCostRejected, supplierTaxRejected, templateRejected, freshRejected, rejectedAfterErase, isOrderSaveRefused, keepRejected, laterOfRecord, madeOver, withLaterOfRecord, orderCardOf, orderOpsGone, orderRejected, rejectReasonOf, moduleRejected, withModuleCounts, withoutModuleCards, tariffRejected, withTariffCount, withoutTariffCard, REJECTED_KEY, rejectedMine, rejectedOf, trashRefusals, rejectedOthers, settingsRejected, type RejectedOp, type RejectReason } from "./outboxRejected";
import type { DictKey } from "@/i18n";
import { onAppActive, onAppLeave } from "./appActive";
import { demoQueuePhotoIds, photoIdOf, queuedPhotoIds } from "./photoQueue";
import { adoptLegacy, mineOf, onForgetRejected, onSharedForget, OUTBOX_KEY, parseOutbox, othersOf, sameOwner, unsentOf, unsentPhotosOf, type OwnedItem, type Touched } from "./outboxOwner";
import { moduleRowSig, parkedCount, parkedModules, parkModuleOps, parkTariffOps, planRowSig, sendableOf, tariffParked, tariffParkedCount, TARIFF_PROBE_MS, unparkTariff, unparkUsable } from "./outboxParked";
import { planWrites } from "./selectors";
import { keepWhilePlanParked, withKnownPlan } from "./plan";
import { removedUnsent, unsentIn as unsentInOf, withoutUnsentIn, type RemovedUnsent } from "@/features/closedCompany";
export { mineOf, type OwnedItem } from "./outboxOwner";
import { companyToday, setZone } from "@/features/zone";
import { eventProblems } from "@/features/planFeed";
import { overlayModuleOps } from "./moduleOverlay";
import { keepQueuedPhotos } from "./photoOverlay";
import { foldRun, keepQueuedRecords, readGateCodes, touchedBy } from "./recordOverlay";
import { enabledLocally, keepModuleData, moduleActive, moduleDef, modulePurchaseHold, modulePurchaseKnown, modulePurchaseLines, variantWordOf, withModuleNames, withModulePages, withPurchaseEstimate, withoutTerm } from "@/modules/registry";
import { cleanCatalogItem } from "@/features/catalogExtras";
import { sameValue, undoOwn } from "@/data/undoOwn";
import { markOf, markUndo, NO_UNDO, type GuardedUndo } from "@/data/undo";
import { opOnForeignDeal } from "@/data/salesForeign";
import { withoutTechPrices } from "@/data/techCache";
import { groupPriceChanged, groupPriceLocked, joinedGroup, priceGroupOf, withoutGroupCosts, type GroupPriceInput } from "./priceGroup";
import { cleanCardFields, itemForSave, localPriceEntries, mergePriceHistory } from "@/features/catalogCard";
import { answerEarlier, answerNeed, decide, refuseUnits, type Decided, type DecideRefusal } from "@/features/jobMaterials";
import { orderHold } from "@/features/jobMaterialsView";
import { draftChangeOf, droppedNeeds, needsKnown, planJobOrders, settledLine, type DraftChange, type JobOrderPlan, type PlanOptions } from "@/features/jobOrderPlan";
import { linesToSend } from "@/features/itemName";
import { canEditOrders, canMove, canReceive, honestNotes, linesEditable, ordersOfJob, statusAfterReceive, withoutSending } from "@/features/purchaseOrders";
import { variantOk } from "@/features/catalogMatch";
import { canSeeSuppliers, cleanSupplier, cleanSupplierLink, itemsOfSupplier, itemsWithOtherTax, keepCostHistory, localHistoryEntry, mergeHistory } from "@/features/suppliers";
import { coalesceAt, foldAt, unfolded } from "./outboxCoalesce";
import type { PickedPhoto } from "./photoShrink";
import { applyPrep, firstTry, prepTargetOf, prepTargets, type PrepTarget } from "./photoPrepare";
import { madeHere } from "@/features/photoUri";
import {
  type CalendarEvent,
  type MemberPrefs,
  type PushGroup,
  type VisitPoint,
  MEMBER_PREFS_DEFAULT,
  type CatalogItem,
  type Company,
  type CompanyContact,
  type CompanyLicense,
  type DB,
  type Estimate,
  type EstimateApproval,
  type EstimateDoc,
  type Expense,
  type ExpenseEdit,
  type Customer,
  type Lead,
  type LostReason,
  type Note,
  type Payment,
  type ID,
  type PaymentMethod,
  type QueuedAction,
  type Role,
  type Visit,
  type VisitStep,
  type Task,
  type TrashKind,
  type Source,
  type LeadStatus,
  type CallOutcome,
  type CallInput,
  type MessageInput,
  type LeadTouchKind,
  type LeadOpen,
  type DocOpen,
  type DocType,
  type OpenChannel,
  type LeadInterest,
  type CustomerStatus,
  type Person,
  type Property,
  type Tag,
  ServiceCategory,
  CancelReason,
  JobLineItem,
  type ChecklistItem,
  type ChecklistItemKind,
  type ChecklistTemplate,
  type EstimateTemplate,
  type ChecklistVisitKind,
  type NaReason,
  type VisitSettings,
  type Supplier,
  type PurchaseOrder,
  type ItemVariant,
  type Photo,
  type FileItem,
  type ChangeOrder,
  type ChangeOrderLine,
  type CreditApplication,
  type CreditNote,
  EstimateBase,
  EstimateClientOpened,
  CostHistoryEntry,
} from "./types";
import { cleanEstimateTemplate, canEditEstimateTemplates } from "@/features/estimateTemplate";
import { cleanName } from "@/features/nameAsk";
import { withSignedOption } from "./signedOption";
import type { ConsentShown } from "./esign";
import { canAddItem, canAttachPhoto, canEditTemplates, canEditVisitItems, canEditVisitSettings, canRemoveItem, canReview, canSetRequired, canSkip, canTick, checklistFor, cleanTemplate, cleanText, itemKind, itemRequired, itemsFromTemplate, jobServices, moveItem, PHOTOS_PER_ITEM_MAX, photoStageOf, snapshotPhotoMins, templatesOfActiveModules, visitSettingsOf } from "@/features/checklist";

/** every action's «Отменить» is a GuardedUndo (#1261): true — back, false — too late, undefined — nothing to take back */
type Undo = GuardedUndo;
export type { GuardedUndo };

/**
 * What an undo would do now, without doing it (the director's review of #1244, remark 1): the store's value after it and
 * the rest of its work (the queue, the outbox) — or why not: "done" (already taken back), "dead" (the server dropped the
 * action: nothing to take back), null (changed since: too late). Kept for every undo mutate and undoTogether make, so a
 * screen's undo of several actions is all or nothing (DS §15.2 «Полуотката не бывает»).
 */
type UndoPlan = (cur: DB) => { value: DB; commit: () => void; check?: (final: DB) => boolean } | "done" | "dead" | null;
/** what undoTogether takes: the store's undos only (a screen's step after it — withAfter at the toast) */
export type UndoParts = readonly (GuardedUndo | null | undefined)[];
const undoPlans = new WeakMap<object, UndoPlan>();

/** the plan of undos in the order they were made: the last first, each on what the one after it left; a function the
 *  store did not make (a screen's own reset, a «nothing to undo», a reverse op) runs after, when all of them went back —
 *  one that throws does not stop the rest, and the toast still closes (the director's 3rd review, remark 2). None of the
 *  store's own parts left to take back (all dead, or only such functions) — undefined: nothing happens (remark 3). A part
 *  already taken back on its own (its own toast) — false: the rest is not taken back after it (remark 4). */
function planTogether(undos: UndoParts): UndoPlan {
  return (cur) => {
    let value = cur;
    const commits: (() => void)[] = [];
    const checks: ((final: DB) => boolean)[] = [];
    let live = 0;
    for (const u of [...undos].reverse()) {
      if (typeof u !== "function" || u === NO_UNDO) continue;
      const plan = undoPlans.get(u);
      if (!plan) {
        // the store's reverse step (no plan to fold): a part of its own — asked first, run with the others' commits
        const mark = markOf(u);
        if (!mark) {
          // not the store's (a function of a screen, a bind of an undo): it cannot be asked or folded — a refusal, never a
          // silent half undo (the director's review of #1279); a screen's step goes through withAfter at the toast
          const msg = "[undo] undoTogether got a function the store did not make — refused";
          if (process.env.NODE_ENV === "test") throw new Error(msg);
          console.error(msg);
          return null;
        }
        // asked on the state after the other parts (review of #1279 №3)
        if (!mark.ready(value)) return null;
        commits.push(() => {
          // asked just before: it goes back — a «no» now is a bug to see, never a silent half undo
          if ((u as () => boolean | undefined)() !== true) console.error("[undo] a reverse step refused after it was ready");
        });
        live++;
        continue;
      }
      const r = plan(value);
      if (r === "dead") continue;
      if (r === "done" || r === null) return r;
      value = r.value;
      commits.push(r.commit);
      if (r.check) checks.push(r.check);
      live++;
    }
    if (!live) return "dead";
    // every part asked once more on the end state of all of them (a folded op is written from it — review of #1279)
    if (!checks.every((c) => c(value))) return null;
    return { value, commit: () => commits.forEach((f) => f()) };
  };
}

/** tests only: an action's result is already what the store will show — normalizeDB changes nothing in it (Б3) */
function assertNormalized(label: string, next: DB, mode: "demo" | "cloud") {
  const shown = normalizeDB(next, mode) as unknown as Record<string, unknown>;
  const raw = next as unknown as Record<string, unknown>;
  const off = Object.keys(shown).filter((k) => !sameValue(shown[k], raw[k]));
  if (off.length) throw new Error(`mutate «${label}»: normalizeDB changes ${off.join(", ")} — «Отменить» would see a conflict`);
}
export type Mode = "demo" | "cloud";
export type Link = "ok" | "offline" | "server";
/** #1112: where a lead's estimate goes (store.leadEstimatePlan) — the lead's client, or the prospect it would get */
export type LeadEstimatePlan =
  | { pending: false; customerId: ID; propertyId: ID }
  | { pending: true; customerId: ID; propertyId: ID; customer: Customer; property: Property };
export interface StuckOp {
  id: ID;
  kind: string;
  since: string;
  /** the ops that wait for it now (they go when it goes) */
  waiting: number;
  /** the ops that leave with it on «Отменить изменение…»: they need what it makes (docs/specs/23 §3) */
  leaving: number;
  /** what leaves with it, by kind, and whether money is among it (the confirmation names it, review #259) */
  leavingKinds: { key: DictKey; n: number }[];
  leavingMoney: boolean;
  /** being sent right now: «Повторить» / «Отменить изменение…» wait */
  sending: boolean;
}
/** when and who for an estimate visit */
export interface BookAt {
  /** the id of the new visit, when the caller needs it (the form shows «Сообщить клиенту?» for it) */
  visitId?: ID;
  start: string;
  durationMin: number;
  techId: ID | null;
  /** everyone on the visit (wave П3a); without it — [techId] */
  assigneeIds?: ID[];
  note?: string;
}
/** the people of a new visit: the list, or the one tech of old callers */
const peopleOf = (at: { techId: ID | null; assigneeIds?: ID[] }): ID[] => [...new Set(at.assigneeIds ?? (at.techId ? [at.techId] : []))];
const isOpenLeadStatus = (s: LeadStatus) => s !== "won" && s !== "lost" && s !== "declined";

/** #5318: why the drafts are left as they are: not the office; an older server; the need cannot be told now (the estimate has no chosen
 *  option, a module's data is not here); the job is done */
export type DraftsRefusal = "role" | "old_server" | "need_unknown" | "job_closed" | "not_chosen";
/** #5646: a reminder confirmed after its window was only opened — the opening's id and time */
type Confirmed = { id: ID; at: string };

interface StoreCtx {
  db: DB;
  mode: Mode;
  companyName: string | null;
  role: Role;
  setRole: (r: Role) => void;
  availableRoles: Role[];
  online: boolean;
  /**
   * why nothing goes out (docs/specs/23 §3): «ok»; «offline» — no answer at all (no network, the demo switch);
   * «server» — the network is there, the server answers «not now» (5xx, 429, PGRST002…). `online` is false for both.
   */
  link: Link;
  /** #5509: the queue goes or could go since then (ms): the app's start, the link back, the last change sent — useSyncSay counts its 30 s from it */
  queueMovedAt: number;
  setOnline: (v: boolean) => number;
  queue: QueuedAction[];
  /** the signed-in person's unsent ops in every company (the account deletion removes them all, review #240 №4) */
  unsentAll: number;
  /** #786 Ф-1б: the photos whose file still waits in my queue here (data/photoQueue.ts) — «Ждут отправки: N» */
  queuedPhotos: string[];
  /** #786 Ф-1б: of `unsentAll`, the photos (each once) — the sign-out window's «из них фото: K» */
  unsentPhotos: number;
  /** a write to the device was refused (full storage, A-02): «Не сохранено на устройстве» next to «Не отправлено: N» */
  notSavedOnDevice: boolean;
  syncError: string | null;
  /**
   * the person's ops the server keeps answering with an error (docs/specs/23 §3): not dropped, shown as
   * «не отправлено: сервер отвечает ошибкой», tried again every 5 minutes. `waiting` — the ops that wait for it.
   */
  stuckOps: StuckOp[];
  /** «Повторить сейчас» */
  retryOp: (id: ID) => void;
  /** «Отменить изменение…» (after a confirmation): the op and the ops that wait for it leave the phone; then a reload */
  discardOp: (id: ID) => boolean;
  /** the person's money changes the server refused: «не записано на сервере» until «Понятно» (docs/specs/23 §3) */
  rejectedOps: RejectedOp[];
  /** «Понятно»: the toast's «Отменить» puts it back (rule 5) */
  dismissRejected: (id: ID) => Undo;
  /**
   * #2478 «Сделать копию»: the edits of a save the server refused because the client signed meanwhile
   * (estimate_signed_meanwhile) become a new draft estimate (same client, place, lead, title; fresh ids; costs kept) and
   * the card goes. «Сбросить» is dismissRejected. Returns the new estimate's id (the editor opens it) and the undo of both;
   * null: no such refusal or it kept no edits.
   */
  copyRejectedEstimate: (id: ID) => { estimateId: ID; undo: Undo } | null;
  /** #5432: «Вернуть клиента» on the card of a change made for a client or a lead that is in «Корзина»: he (and his own client) comes back and the
   *  change goes again behind him through the queue; the card goes. False — not in this person's «Корзина» and not in the lists: nothing is done */
  resendAfterTrash: (rejectedId: ID) => boolean;
  /**
   * #5505 «Взять с этого телефона»: the edits kept on the card «изменили, пока ваши правки ждали» go over the version the person has just seen
   * (`seen`): a draft only — a sent or signed estimate is never changed this way (its card makes a copy). The card goes; the undo takes both
   * back. null — nothing done: another version came meanwhile, no such card.
   */
  takeRejectedEstimate: (id: ID, seen: EstimateBase) => Undo | null;
  /**
   * #4601 «Сохранить мои»: a client's edit the server refused because another phone changed the client first
   * (client_changed_meanwhile) goes again, checked against what the server has now — knowingly over the other phone's
   * change — and the card goes; «Вернуть» takes both back (rule 5). null: no such card, it kept no edit, or there is
   * nothing to save over yet (the server's copy has not come — rejectedClientEdit.resaveClientOp).
   */
  resaveRejectedClient: (id: ID) => Undo | null;
  /**
   * 7а-3 «в» (docs/specs/22 §3.6): the signed-in person's changes still waiting for a company closed by its owner (the
   * server refuses them now), and «Убрать» them (after a confirmation, rule 5). Other people's ops stay.
   */
  unsentIn: (companyId: ID) => number;
  /** false — one of them is being sent right now: nothing removed */
  dropUnsentIn: (companyId: ID) => boolean;
  /** #1669: the companies I was removed from (the server confirmed) that still have my changes on this phone, with how many */
  unsentRemoved: RemovedUnsent[];
  /**
   * Spec 42 S34 (§14, #1673): the company's data has come from the server at least once on this phone (the cache holds
   * the company). false in the cloud right after a switch to a company never opened here — without the network the
   * screens say «Данные «B» загрузятся, когда будет сеть». An older cache with its company counts as loaded. Demo: true.
   */
  companyLoaded: boolean;
  /** #5461: the server refused the app's own recount of this very version of the estimate — not tried again in this run */
  recountRefused: (estimateId: ID) => boolean;
  /** #5461: the company's data was read from the server in this run (the cache alone is not enough for the app to write by itself). Demo: true */
  serverRead: boolean;
  /**
   * Spec 42 §2.3 (1): before a switch — my changes in this company go now (with the network, at most `ms`, the
   * «Отменить» windows waited out); the answer is how many of mine are still on the phone for it (0 — all sent).
   */
  sendBeforeSwitch: (ms?: number) => Promise<number>;
  refresh: () => Promise<void>;
  /**
   * #4557 (pull to refresh, DS §14.6): my waiting changes go now — a round already on its way is waited out, the pause after a failed
   * try is skipped (as when the network is back); resolves when the round is done. Nothing waiting — nothing sent. Another web window
   * holding the send lock sends them itself. The caller reads the server after it (`refresh`).
   */
  syncNow: () => Promise<void>;
  /**
   * #4828: the estimate's client link made LIVE on the server before it leaves the phone (server: publish_estimate_link — it sends
   * nothing). Called when the «Send» sheet opens. In the demo — a local token at once. In the cloud: online only; the estimate's own
   * waiting ops leave their «Отменить» window first (the estimate must be on the server), the call waits for them, then asks the server.
   */
  publishEstimateLink: (id: ID, seen: ID) => Promise<PublishLink>;
  /** #5505: why this estimate must not go to the client now (data/estimateConflict.ts) — asked of the store as it is now */
  estimateSendHold: (id: ID) => SendHold;
  /** #5330: the link to a SIGNED document for the client `seen` — after its own changes reach the server, each when its
   *  «Отменить» window has closed by itself; never sends anything */
  signedCopyLink: (doc: SignedDoc, seen: ID) => Promise<SignedCopyLink>;
  loading: boolean;
  advanceVisit: (id: ID) => Undo;
  /** #1558: only a file made anew here (`prepPicked`) — or the original kept on this phone as «preparing» (never sent) */
  addPhoto: (visitId: ID, kind: Photo["kind"], photo?: string | PickedPhoto) => Undo;
  /** #3085: a photo of the client (from the client by SMS or mail): on the client, no visit; only a file made anew here (`prepPicked`) */
  addClientFile: (customerId: ID, uri: string) => Undo;
  /** #3161 «Повторить» on a client's photo without a visit the cloud refused: its row and bytes are sent again (file.add —
   *  the insert ignores a row already there); nothing to send (no file on this phone, not refused) — no-op */
  retryClientFile: (id: ID) => Undo;
  /** #3161 «Удалить» a client's photo without a visit (photo.remove: deleted_at of the file row); «Вернуть» for 5 s */
  removeClientFile: (id: ID) => Undo;
  toggleCheck: (visitId: ID, itemId: ID) => Undo;
  removePhoto: (visitId: ID, photoId: ID) => Undo;
  /** #4185: a photo moved to another stage on purpose («Перенести в „После“»); «Вернуть» takes it back */
  setPhotoStage: (visitId: ID, photoId: ID, stage: Photo["kind"]) => Undo;
  /** #1431 «Повторить»: a photo the cloud refused is sent again — made anew first (#1558: the file on this phone may be
   * an original), «preparing» until then; nothing to send — no-op */
  retryPhoto: (visitId: ID, photoId: ID) => Undo;
  /** #1558 «Подготовить снова»: one round for a photo (or with `expenseId` a receipt) marked «unreadable» */
  preparePhotoAgain: (ref: { visitId?: ID; photoId: ID } | { expenseId: ID }) => void;
  /** extra checklist item added on site by the tech (always optional, docs/specs/08 §11.2 №9) */
  addCheckItem: (visitId: ID, label: string) => Undo;
  /* step 14 (docs/specs/08 §10.1): one row per item — a tick and an office edit never overwrite each other */
  /** tick / untick one item (a tick takes a skip off) */
  checkItem: (visitId: ID, itemId: ID, done: boolean) => Undo;
  /** «Пропустить»: the items stay «not done» (not a tick); the reason is optional */
  skipItems: (visitId: ID, itemIds: ID[], reason?: NaReason, text?: string) => Undo;
  /** a photo for a photo item: into the visit's photos (stage by the step) and onto the item, which is then done */
  attachItemPhoto: (visitId: ID, itemId: ID, photo?: string | PickedPhoto) => Undo;
  /** the office: an item of a visit (required or not) */
  addVisitItem: (visitId: ID, label: string, required: boolean, kind?: ChecklistItemKind) => Undo;
  /** the office (a required one — the director); a tech — only his own optional item. The server checks */
  removeVisitItem: (visitId: ID, itemId: ID) => Undo;
  /** the office before the visit (§7.4, CH3): an item's text and «Обязательный» (off — the director) */
  editVisitItem: (visitId: ID, itemId: ID, patch: { label?: string; required?: boolean }) => Undo;
  /** the office before the visit: «Выше» (-1) / «Ниже» (1) */
  moveVisitItem: (visitId: ID, itemId: ID, dir: -1 | 1) => Undo;
  /** the office before the visit: «Добавить из шаблона» — the template's items as a snapshot (§5, §11.8 №8) */
  addVisitTemplate: (visitId: ID, templateId: ID) => Undo;
  /** «Просмотрено» on the «not done» card */
  reviewVisitMissed: (visitId: ID) => Undo;
  /** a checklist template, whole (new or changed; archive = archivedAt) */
  saveChecklistTemplate: (t: ChecklistTemplate, opts?: { ifNew?: boolean }) => GuardedUndo;
  /** the company's photo rules (owner, admin) */
  setVisitSettings: (patch: Partial<VisitSettings>) => Undo;
  /** #2437: «the markup is the company's» for these materials (none given — every material with a cost and no markup) in
   *  one step; `n` — how many changed (0 — nothing to do, a no-op undo). Who sees our costs. No button yet (the founder) */
  applyCompanyMarkup: (ids?: ID[]) => { n: number; undo: Undo };
  /** #2437 Б: the card's «как у компании / своя» of one material (`bps` — its own markup when `on` is false) */
  setItemMarkupFromCompany: (id: ID, on: boolean, bps?: number) => Undo;
  /** #2437: the company's markup on materials, bps (owner, admin); every item «as the company» follows */
  setCompanyMaterialMarkup: (bps: number) => Undo;
  signVisit: (visitId: ID, path: string) => Undo;
  /** methodLabel (#4858): the name of an «Other» way («Binance») — kept only for «other», trimmed */
  /** the client pays on the visit: everything the job owes now (`visitDueParts`), a payment per invoice */
  payVisit: (visitId: ID, method: PaymentMethod, methodLabel?: string) => Undo;
  /** «Закрыть выезд» with nothing to pay */
  closeVisit: (visitId: ID) => Undo;
  /** "I replied" (no call/SMS from the app): stops the reply timer */
  replyLead: (id: ID) => Undo;
  /** call / SMS / email / marketplace from the card: history line + first response + new → in touch */
  /** SMS / email / marketplace / reply; a call goes only through callResult / logCall with its outcome (20 §3) */
  touchLead: (id: ID, kind: LeadTouchKind) => Undo;
  /** after a call from the card: answered = in touch; no answer / voicemail = one more attempt, the reply timer keeps going */
  callResult: (id: ID, outcome: CallOutcome) => Undo;
  /** #5646: a window was opened for a lead — nothing says it went; returns the opening's id ("" — no such lead) */
  openContact: (leadId: ID, channel: OpenChannel, extra?: { contactId?: ID; body?: string; remind?: boolean }) => ID;
  /** #5646: the window did not open at all — the opening never was */
  dropOpen: (openId: ID) => void;
  /** #5646: «Уже отправил» / the call's outcome — the event with the opening's id and time; «Вернуть» asks again */
  confirmOpen: (openId: ID, outcome?: CallOutcome) => Undo;
  /** wave 6-2: a call on a lead, a client or a job, with its outcome, person, minutes and a note */
  logCall: (c: CallInput) => Undo;
  /** wave 6-3: an SMS / email opened in the phone's app — the event, written at «Отправить» */
  logMessage: (m: MessageInput) => Undo;
  setLeadInterest: (id: ID, interest: LeadInterest | undefined) => Undo;
  /** "call me in 3 months": hidden until the date, keeps its funnel status */
  snoozeLead: (id: ID, until: string, reason?: string) => Undo;
  unsnoozeLead: (id: ID) => Undo;
  /** a reminder went to the client: starts the "lost or wait?" countdown */
  markReminded: (id: ID) => Undo;
  /** S20 (wave 8): «Напомнить» about an invoice — an outgoing SMS / email in the client's feed, linked to the invoice */
  remindInvoice: (invoiceId: ID, channel: "sms" | "email" | "call", confirmed?: Confirmed) => Undo;
  /** #5646 PR 2: a reminder's window was opened — nothing says it went; returns the opening's id ("" — no such document) */
  openDoc: (docType: DocType, docId: ID, channel: DocOpen["channel"]) => ID;
  /** the window did not open, or «Нет, не отправил» */
  dropDocOpen: (openId: ID) => void;
  /** what the author says without a reminder: «Не ответил», «Позже» — the question goes, «Вернуть» brings it back */
  closeDocOpen: (openId: ID, outcome: "later" | "no_answer") => Undo;
  /** «Уже отправил»: the reminder with the opening's id and time; «Вернуть» asks again */
  confirmDocOpen: (openId: ID) => Undo;
  /** #2802: «Напомнить» of a sent estimate went out by SMS / email — an event in the client's feed; «Без ответа» counts from it */
  remindEstimate: (estimateId: ID, channel: "sms" | "email", confirmed?: Confirmed) => Undo;
  /** answer "wait" to "lost or wait?": ask again in N days */
  waitMore: (id: ID, days: number) => Undo;
  updateLead: (id: ID, patch: LeadPatch) => Undo;
  /** lost = the client decided, declined = we decided; reason required ("other" needs text) */
  closeLead: (id: ID, close: "lost" | "declined", reason: LostReason, text?: string) => Undo;
  reopenLead: (id: ID) => Undo;
  assignLead: (id: ID, memberId: ID) => Undo;
  setLeadCost: (id: ID, cents: number) => Undo;
  /** all people of a lead in one save (the first is the lead itself); once the lead has a client, its people are the client's */
  /** #795 PR-2 `base`: the list the sheet opened with (null — no check; absent — the lead's list in the store now) */
  saveLeadPeople: (leadId: ID, people: Person[], base?: Person[] | null) => Undo;
  saveTask: (t: Omit<Task, "id"> & { id?: ID }) => { id: ID; undo: Undo };
  /** an event or a day off of the Plan (wave 5): nothing is saved while eventProblems finds something */
  saveCalendarEvent: (e: Omit<CalendarEvent, "id"> & { id?: ID }) => { id: ID; undo: Undo } | null;
  removeCalendarEvent: (id: ID) => Undo;
  /** wave 7б-1: my personal settings, the same on every device (locally at once, then public.set_my_prefs) */
  setPrefs: (patch: Partial<MemberPrefs>) => Undo;
  /** #2097: «Позже» — a reason of «Разбор дел» put off until `until` (ISO; null — back now), for the whole company */
  snoozeAttention: (itemId: string, until: string | null) => Undo;
  /** step 18 P4b: my push switch of one group, the same on every device (locally at once, then public.set_push_kind
   *  through the offline queue — rule 6) */
  setPushKind: (kind: PushGroup, enabled: boolean) => Undo;
  /** #1606: my own name — at once in the team list, then to public.users.full_name through the queue; undo brings the old one back */
  setMyName: (name: string) => Undo;
  /** #4901: my language (the app's) — at once on my row of the team, then to public.users.locale through the queue; the same
   *  language again writes nothing */
  setMyLanguage: (lang: DocLang) => Undo;
  /** spec 33 П15 (C2a): owner / admin switch an add-on module on (the first time — the trial) or off; nothing of the
   *  module is deleted by «off». Locally at once, then module_enable / module_disable through the queue (rule 6). */
  enableModule: (key: string) => Undo;
  disableModule: (key: string) => Undo;
  /** the module's settings; null = not saved: the module is not active (trial over, not paid — founder О2) */
  saveModuleSettings: (key: string, settings: Record<string, unknown>) => Undo | null;
  /** spec 33 П15 C2c: a change of an add-on module — `apply` shows it on the phone at once, the module's handler sends it
   *  (offline — the queue). A newer change with the same coalesceKey replaces a waiting one. null = not saved: the module
   *  is not active (trial over, not paid — founder О2) */
  moduleOp: (module: string, change: { kind: string; payload: Record<string, unknown>; apply: (d: DB) => DB; coalesceKey?: string; made?: string[]; now?: true }) => Undo | null;
  /** «Отменить» of several actions made together (each the undo a store action returned, in the order they were made):
   *  all of them go back or none — false: too late, nothing changed (DS §15.2) */
  undoTogether: (undos: UndoParts) => GuardedUndo;
  /** wave 7б-2: my consent to share my location (on — only after the notice, online); off forgets my points here.
   *  Changes only the consent: «Отменить» never takes back anything else (features/locationConsent.ts) */
  setLocationConsent: (on: boolean) => Omit<ConsentChange, "undo"> & { undo: GuardedUndo };
  /** wave 7б-2: a point of mine on an open visit: kept as the last one and sent at once (never queued) */
  recordVisitPoint: (p: VisitPoint, source: "status_change" | "foreground") => void;
  /** company lead sources: add / edit / hide (sources with leads are never deleted) */
  saveSource: (s: Omit<Source, "id"> & { id?: ID }) => { id: ID; undo: Undo };
  /**
   * Estimate visit for a lead: the date, time, length and tech the person picked (docs/14 §7.3; no "tomorrow 10:00").
   * Reuses the lead's client and property if it already has them (no second client); otherwise makes a prospect first.
   */
  bookLead: (id: ID, at: BookAt, answer?: LeadClientAnswer) => Undo;
  /** #4841 «Тот же клиент»: a lead without a client goes to the chosen existing client (no new one); «Вернуть» takes it back */
  linkLeadToClient: (leadId: ID, customerId: ID, byRule?: boolean) => Undo;
  /** #4841 «Не тот клиент?»: the lead with its draft and visit goes to another client, a new one or none; NO_UNDO — it may not (`leadMoveBlock` says why) */
  moveLeadClient: (leadId: ID, to: LeadMoveTo) => Undo;
  /** the office cancels a visit before the tech is on site; S4a / S9a roll the lead / job back (docs/specs/03 §4) */
  cancelVisit: (id: ID, reason: CancelReason, text?: string) => Undo;
  /** #2066 «Клиента нет дома»: the visit's own tech (or the office), at the door — before the work; no undo after it is sent */
  markNoShow: (id: ID, note?: string) => Undo;
  /** the office moves a visit (time, length) before the tech is on site; the status does not change */
  rescheduleVisit: (id: ID, start: string, durationMin: number, allDay?: boolean) => Undo;
  /** «+ Осмотр» on a client / property (a returning client wants a new estimate): an inspection without a lead */
  addInspection: (propertyId: ID, at: BookAt) => { id: ID; undo: Undo };
  /** the office sent the client the time (an SMS / email app was opened with the text, or it was copied) */
  markNotified: (visitId: ID) => Undo;
  /** the whole list of people on a visit ([] = «Снять всех»); only before the tech is on site */
  assignVisit: (visitId: ID, userIds: ID[]) => Undo;
  resetDemo: () => Undo;
  addLead: (l: Omit<Lead, "id" | "status" | "receivedAt">) => { id: ID; undo: Undo };
  addEstimate: (e: Omit<Estimate, "id">) => Undo;
  /** `seen` (#5243) — the client the message went to: the estimate given to another one meanwhile is not sent (NO_UNDO). Never the
   *  store's client of that moment: a read may have brought another one while the message was being written */
  sendEstimate: (id: ID, token: string | undefined, seen: ID) => Undo;
  /** #5243: the estimate is still the client's the person saw (or of the card he was merged into) — asked of the store as it is now, also by a closed screen */
  estimateStillOf: (id: ID, seen: ID) => boolean;
  /** #5555: the data as they are now, not as the screen drew them — for what is done after a wait (the SMS / mail window stood open) */
  dbNow: () => DB;
  payInvoice: (id: ID, method: PaymentMethod) => Undo;
  /** #1558 `receipt`: the picked receipt (`prepPicked`) — a «preparing» one stays on this phone and only its row goes */
  addExpense: (x: Omit<Expense, "id" | "at" | "memberId">, receipt?: PickedPhoto) => Undo;
  /** #2009: correct an expense — `edit` against what the screen opened with (`was`); nothing changed — nothing is written */
  updateExpense: (id: ID, edit: ExpenseEdit, was: ExpenseEdit) => Undo;
  signEstimate: (id: ID, path: string, seen: ID, shown?: ConsentShown) => Undo;
  /** fromClient: paid on the client page → unread notice for the office */
  payDeposit: (id: ID, method: PaymentMethod, fromClient?: boolean, methodLabel?: string) => Undo;
  /** any amount up to the invoice balance; every payment is a receipt */
  recordPayment: (invoiceId: ID, amountCents: number, method: PaymentMethod, reference?: string, fromClient?: boolean, methodLabel?: string) => Undo;
  /** 20д: the DEMO's refund only (features/payments/refund.ts applyRefund — the database's rules); in the cloud it does
   *  nothing and says so: there the server refunds (cloud/refund.ts), then refresh(). No undo — money that left is gone;
   *  the sheet asks first (rule 5). null — done, else our word why not. */
  refundPaymentDemo: (paymentId: ID, amountCents: number) => RefundError | null;
  /** spec 35 §4г: the DEMO's apply of a client's advance to an invoice (features/payments/advance.ts applyAdvance — the
   *  database's rules); in the cloud the server applies (cloud/advance.ts), then refresh(). null — done, else our word. */
  applyAdvanceDemo: (advanceId: ID, invoiceId: ID) => AdvanceError | null;
  /** #3867 (spec 82 §15.7): the DEMO's choice of a credit note — refund by a payment of its job, credit an invoice, or «в
   *  следующий счёт» (the client's open invoices take it now, the next ones by themselves); in the cloud the server's doors
   *  (cloud/creditNote.ts), then refresh(). No undo (the sheet confirms first, rule 5). null — done, else our word. */
  creditNoteDemo: (
    creditNoteId: ID,
    c: { kind: "refund"; paymentId: ID; amountCents: number } | { kind: "apply"; invoiceId: ID; amountCents: number } | { kind: "auto" } | { kind: "payBack"; on: boolean },
  ) => CreditNoteError | null;
  /** progress (by stage) or final balance invoice for a job */
  /** #865: null — refused, nothing written or queued (above the contract: engine canIssue); the screen says so
   *  (inv.rej.overContract) and shows no «Отменить» */
  issueInvoice: (jobId: ID, kind: "progress" | "final", amountCents: number, title: string) => Undo | null;
  /** В1-5 (#1107): void a sent invoice — director (owner / admin) only, no payment on it, the reason required. The
   *  invoice moves to voidInvoices (no sum counts it); no «Отменить»: the server never lets it back. null — done;
   *  else why not (the screen shows it). Server: tg_invoice_guard (db T197). */
  voidInvoice: (id: ID, reason: string) => VoidRefusal | null;
  /** #2015 (spec 38 §12): cancel a job for good — director; dispatcher: a job without an invoice. Its open visits are cancelled and
   *  its unpaid invoices voided with it; it moves to cancelledJobs with the reason. No «Отменить» (the server never lets it back).
   *  null — done; else why not (the screen says). Server: public.cancel_job (db T383–T390). */
  cancelJob: (id: ID, reason: string) => JobCancelRefusal | null;
  /** «Доп. работы» (spec 82 §4.4, #3131): save a draft of a job's change order — the amount counted as the server does
   *  and sent with it; the server's checks made first (a refusal is returned, nothing queued); no version guessed
   *  (data/changeOrders changeOrderSave). Nothing changed — nothing sent. «Вернуть» — `undo`. */
  saveChangeOrder: (input: { id?: ID; jobId: ID; lines: ChangeOrderLine[]; reason?: string }) => { ok: false; reason: ChangeOrderSaveRefusal } | { ok: true; id: ID; undo: GuardedUndo };
  /** the client agreed: «Клиент согласился» (manual) or a signature here (on_site, with the ESIGN consent). The job's sum
   *  and its unpaid final grow at once (approveChangeOrder of the engine); a new invoice for a final paid in full comes from
   *  the server. A refusal — why (below_billed: the sum would drop below what is billed). «Вернуть» — `undo` (spec 82 С6). */
  /** «portal»: the client signs on /p/ — only the demo's page calls it (in the cloud the server signs by the link, #3131 В3б-2b) */
  approveChangeOrder: (id: ID, method: "manual" | "on_site" | "portal", svg?: string, shown?: ConsentShown) => { ok: false; reason: ChangeOrderApproveRefusal } | { ok: true; undo: GuardedUndo };
  /** a draft only (the server: change_order_delete); «Вернуть» — the undo */
  deleteChangeOrder: (id: ID) => GuardedUndo;
  /** #3131 В2: «Отправить клиенту» — draft → sent, the document locked (send_change_order). Sent already — nothing sent.
   *  An empty or bad document, a cancelled job — refused, nothing queued. (The link itself: a read-only server door, next wave.) */
  sendChangeOrder: (id: ID) => { ok: false; reason: ChangeOrderSendRefusal } | { ok: true; undo: GuardedUndo };
  /** director / office: the client's link ends, a sent change order comes back to a draft (revoke_change_order_link);
   *  not_allowed for anyone else, locked when not sent — nothing queued */
  revokeChangeOrderLink: (id: ID) => { ok: false; reason: ChangeOrderRevokeRefusal } | { ok: true; undo: GuardedUndo };
  /** «Скопировать ссылку» (#3731): the client's link of a sent change order, read from the server (change_order_link — it
   *  never sends). null: not sent, its own send / revoke / decline still waits in the queue, offline, no right. Demo: a link
   *  of the demo. */
  changeOrderLink: (id: ID) => Promise<string | null>;
  /** the client said no by phone: sent → declined with the reason on one line (decline_change_order) */
  declineChangeOrder: (id: ID, reason?: string) => { ok: false; reason: ChangeOrderDeclineRefusal } | { ok: true; undo: GuardedUndo };
  /** #1304 (docs/specs/40 §6): the Terms a new estimate starts with — the company's default in the client's language */
  estimateTerms: (at: TermsFor) => { text: string; lang: DocLang };
  /** #1304: the client of a draft changed — the untouched default follows the new client's language, an edited text stays */
  estimateTermsOnClientChange: (current: string | undefined, at: { from: TermsFor; to: TermsFor }) => string;
  /** create or update a universal estimate (draft); a new one without `doc.terms` gets estimateTerms (#1304) */
  /** #795 `base`: the server's version the edit began from (the builder holds it from its opening); null — none known (no check);
   *  absent — the estimate's version in the store now (a save made at once: a module, a resave).
   *  #5245 `clientFrom`: the client the builder was opened with — only with it does a save change the client of an estimate that exists */
  saveEstimate: (e: { id: ID; customerId: ID; propertyId: ID; title: string; doc: EstimateDoc; leadId?: ID; templateId?: ID; base?: EstimateBase | null; clientFrom?: EstimateClientOpened; /** #5461: the app's own save, nobody pressed */ auto?: true; /** #5505: from this measurement's drawing, nobody typed in it */ drawing?: { module: string; id: string }; /** #5571: the draft saved itself — sent at once, no «Вернуть» is shown for it */ now?: true }) => Undo;
  /** #5505 п.5: an estimate is on the screen — asked now and every WATCH_MS whether the server has another one; then the company is read. Returns «stop» */
  watchEstimate: (id: ID) => () => void;
  /** E3 (docs/specs/07 §11): an estimate template, whole (new, changed, archived = archivedAt); director and office */
  /** ifNew: a module's starter (fixed id) — added once, never over the office's edits (docs/specs/07 §12 №6) */
  saveEstimateTemplate: (t: EstimateTemplate, opts?: { ifNew?: boolean; baseRowVersion?: number; clearCosts?: string[] }) => GuardedUndo;
  /** client + property for an estimate from a lead (creates a prospect card the first time) */
  leadEstimateTarget: (leadId: ID, want?: { customerId?: ID; propertyId?: ID }, answer?: LeadClientAnswer) => { customerId: ID; propertyId: ID; undo: Undo } | null;
  /** #1112: where a lead's estimate goes, nothing written (the client is made at the save — leadEstimateTarget) */
  leadEstimatePlan: (leadId: ID, want?: { customerId?: ID; propertyId?: ID }, answer?: LeadClientAnswer) => LeadEstimatePlan | null;
  /** #1138: may the person make a NEW estimate at this property (a tech: only where he works, as the server) */
  mayMakeEstimateAt: (propertyId: ID | undefined) => boolean;
  /** manual "make a client" with a reason (paper contract, verbal, paid…) */
  convertLead: (leadId: ID, reasonText: string, answer?: LeadClientAnswer) => Undo;
  /** New client entered by hand (not from a lead): active client with one property. */
  /** `language` (#5046): the language of the client's documents, only when picked by hand (absent — the company's) */
  addCustomer: (c: { name: string; phone: string; email?: string; sourceId: ID; address: string; city: string; language?: DocLang }) => { id: ID; /** none — no address was given, the client has no property (#5331) */ propertyId?: ID; undo: Undo };
  /** wave П-1: also the name parts and the address for invoices (billing null = same as the property) */
  /** #795 PR-2 `opened`: the client as the editor opened it — a field changed on another phone meanwhile is refused, not
   *  written over (null — no check: a client just made here; absent — the client in the store now) */
  updateCustomer: (id: ID, patch: CustomerPatch, opened?: Customer | null) => Undo;
  /** people of a client (several phones / emails each); the first person is the main one */
  /** #795 PR-2 `base`: the list the sheet opened with (null — no check; absent — the client's list in the store now) */
  saveCustomerPeople: (id: ID, people: Person[], base?: Person[] | null) => Undo;
  setCustomerTags: (id: ID, tagIds: ID[]) => Undo;
  setCustomerStatus: (id: ID, status: CustomerStatus, reason?: string) => Undo;
  /** step 17 C3 (docs/specs/04 §13): dropId's people, properties, leads, documents and money move to keepId; dropId is
   *  archived and merged. Owner / admin only (server: public.merge_customers). «Отменить» works until the op is sent. */
  mergeCustomers: (keepId: ID, dropId: ID) => Undo;
  /** «Не дубль»: the pair is not shown as a possible duplicate again (customers.not_duplicate_ids of aId) */
  markNotDuplicate: (aId: ID, bId: ID) => Undo;
  /** add or edit a company tag (hiding = active: false; a tag is never deleted) */
  saveTag: (t: Omit<Tag, "id" | "position"> & { id?: ID; position?: number }) => { id: ID; undo: Undo };
  /** directions of the business (docs/specs/11-trade.md): add, rename, reorder, archive / bring back — never delete */
  saveServiceCategory: (c: Partial<Omit<ServiceCategory, "id">> & { id?: ID }) => { id: ID; undo: Undo };
  setJobCategory: (id: ID, serviceCategoryId?: ID) => Undo;
  /** wave 3b «Новая работа» (S17, docs/specs/17-job.md §7.3): a job without an estimate, waiting for a date;
   *  the client and the address exist already (addCustomer / saveProperty first). Server: public.create_job */
  addJob: (x: NewJobInput) => { id: ID; undo: Undo };
  /** wave 3c (S10): «Да, выполнена» / «Завершить работу» — office only, no open visit; server public.complete_job */
  completeJob: (jobId: ID) => Undo;
  /** 3b-2 (17-job §11.1): own lines of a job without an estimate; the job total follows (engine). The screen checks
   *  lineChangeRefusal first; the server refuses the same (t20, t19_job_total_floor). Undo of a removal restores it. */
  /** «Отменить» of these runs the same check (lineChangeRefusal) and returns false when it is refused: nothing changes */
  saveJobLine: (line: Omit<JobLineItem, "totalCents">, isNew: boolean) => GuardedUndo;
  removeJobLine: (id: ID) => GuardedUndo;
  setJobTax: (jobId: ID, tax: JobTaxSet) => GuardedUndo;
  setJobTags: (jobId: ID, tagIds: ID[]) => Undo;
  setJobType: (jobId: ID, jobTypeId: ID | null) => Undo;
  /** for the estimate screen (chat «Сметы и модуль Gutters») */
  setEstimateCategory: (id: ID, serviceCategoryId?: ID) => Undo;
  updateProperty: (id: ID, patch: { address?: string; city?: string }) => Undo;
  /** C2: a property of a client, new or edited (everything but the gate code) */
  saveProperty: (p: Property) => Undo;
  /** C2: the gate code (office only; the server refuses others) */
  setGateCode: (propertyId: ID, code: string) => Undo;
  addNote: (n: Omit<Note, "id" | "at" | "authorId" | "pinned">) => Undo;
  updateNote: (id: ID, patch: { pinned?: boolean; body?: string; deleted?: boolean }) => Undo;
  /** client's choice + signature (on site or on the client page) → awaiting the company's signature (S8, docs/specs/07 §4) */
  approveEstimate: (id: ID, a: Omit<EstimateApproval, "at" | "totalCents" | "depositCents">, seen: ID, shown?: ConsentShown) => Undo;
  /* ---- wave E2a: the company signs (docs/specs/07 §2.2 А) ---- */
  /** an employee signs for the company in their own name (S8b): approved, lead won, client active, job, deposit invoice */
  countersignEstimate: (id: ID, signature: string | { savedId: ID }) => Undo;
  /** director / office: the client link stops working; the next send makes a new one */
  revokeEstimateLink: (id: ID) => Undo;
  /* ---- wave E2b-1 ---- */
  /** director / office: decline a client-signed estimate, with the reason (the lead does not change) */
  declineCountersign: (id: ID, text: string) => Undo;
  /** director / office: «don't sign — change it» → draft (the client signs the new version again) */
  reopenEstimate: (id: ID, reason: string) => Undo;
  /* ---- wave E2b-2 ---- */
  /** my own saved signature (a new one replaces the old; the old stays in history) */
  saveMySignature: (svg: string, name: string, title?: string) => Undo;
  /** «Команда → Сотрудник»: title, HIS number; the right to sign — owner only */
  updateMember: (id: ID, patch: { title?: string; hisNumber?: string; canSignContracts?: boolean }) => Undo;
  saveCatalogItem: (it: CatalogItem) => Undo;
  /** #1913: one price for the whole price group of the item (catalog.groupPrice); not in a group — nothing */
  saveGroupPrice: (itemId: ID, v: GroupPriceInput) => Undo;
  /** #5432: into «Корзина» (features/trash.ts): what cannot be deleted, or is not this person's to delete, stays; «Вернуть» brings all of it back */
  trashRecords: (kind: TrashKind, ids: readonly ID[]) => Undo;
  /** «Вернуть» of a line of «Корзина»: "lead" / "customer" — that one first, nothing done; "gone" — not in «Корзина» any more */
  restoreTrash: (objectId: ID) => "back" | "lead" | "customer" | "gone";
  /** #2227: one value of the item's variant (a module's colour) — its supplier code, supplier, pack; null — the value removed.
   *  Staff only; «Отменить» puts the value back as it was */
  setItemVariant: (itemId: ID, attr: string, value: string, data: ItemVariant | null) => Undo;
  /** spec 36: make or change a supplier (owner / admin / office); null name — nothing */
  saveSupplier: (x: Supplier) => GuardedUndo;
  /** #1834: change the supplier's purchase tax through the server door (supplier_set_tax); its items follow at once on the phone,
   *  on the server in the same transaction; null/undefined — no rate. Owner / admin / office who see costs; «Отменить» 5 s */
  setSupplierTax: (id: ID, taxBps: number | undefined) => GuardedUndo;
  /** spec 36: archive or bring back a supplier («Отменить» 5 s) */
  setSupplierActive: (id: ID, active: boolean) => GuardedUndo;
  /** spec 36: the supplier's purchase tax into its items that have another one (new estimate lines follow) */
  applySupplierTax: (id: ID) => GuardedUndo;
  /** spec 37, #5318 (spec 90): the job's drafts per supplier — need − our own − ordered; the open ones are brought to the need, never doubled.
   *  `ids` to open; `made` new, `updated` changed; `waits` — materials (row keys) with an earlier order not answered about, `unreadable` —
   *  (names) whose quantity is not a number: not ordered. `reason` — nothing was made or changed, and why; `ids` — the drafts there are */
  makeJobOrders: (jobId: ID) => { ids: ID[]; made: number; updated: number; waits: string[]; unreadable: string[]; reason?: DraftsRefusal; undo: Undo };
  /** #5318: what the job needs, has and has ordered, and how its drafts differ from it (jobOrderPlan) — for the list and the draft */
  jobOrderPlan: (jobId: ID) => JobOrderPlan;
  /** #5318: the job's open drafts follow the need (an estimate, a measurement, a decision, another phone's order changed); none is made but
   *  for a line whose item is another supplier's now.
   *  Nothing to change — ok, updated 0. A screen calls it when it opens the list or a draft without unsaved edits */
  syncJobDrafts: (jobId: ID) => { ok: false; reason: DraftsRefusal } | { ok: true; updated: number; gone: string[]; unreadable: string[]; undo: Undo };
  /** #5318: a line a person changed, and the need is another now (plan.behind): «update» or «keep» his; «move» — a line of
   *  plan.elsewhere to the draft of its item's supplier */
  settleDraftLine: (orderId: ID, lineId: ID, how: "update" | "keep" | "move") => { ok: false; reason: DraftsRefusal | "not_behind" } | { ok: true; undo: Undo };
  /** #5318: how much of the material is in the earlier orders that do not say it (row.checkOrderIds), in the item's unit; "0" — do not count */
  answerEarlierOrders: (jobId: ID, what: { catalogItemId: ID; variant?: { attr: string; value: string } }, qty: string) => { ok: false; reason: "role" | "old_server" | DecideRefusal } | { ok: true; undo: Undo };
  /** #5318: an approved change order and the drawing say two numbers of a material (row.two): which one the job needs */
  answerNeed: (jobId: ID, what: { catalogItemId: ID; variant?: { attr: string; value: string } }, by: "order" | "measured") => { ok: false; reason: "role" | "old_server" | DecideRefusal } | { ok: true; undo: Undo };
  /** #5318 (spec 90): what is decided about a material of the job — our own (in the item's unit), «do not order», or both off: order it
   *  whole, the decision is taken out; the open drafts follow at once; the office only. ok: false — nothing happened, and why */
  setJobMaterial: (jobId: ID, what: { catalogItemId: ID; variant?: { attr: string; value: string } }, decision: { ownQty?: string; skipped?: boolean }) => { ok: false; reason: "role" | "old_server" | DecideRefusal } | { ok: true; undo: Undo };
  /** spec 37: a new empty draft (for stock, or a job), or a changed order (lines of a draft / sent order). #5318: `basket` —
   *  the lines the person took out of the draft: a material of the job among them is decided «do not order» (spec 90 §3.1), one undo for
   *  both; a stored line that is neither in the order nor in the basket came while the form was open — kept. Not given: as before, a
   *  missing line goes and nothing is decided */
  savePurchaseOrder: (o: PurchaseOrder, basket?: ID[]) => Undo;
  /** spec 37: sent — the supplier's snapshot, a new revision; the order as it went (its paper is made of it); null — not allowed (no supplier, no
   *  lines, a closed order) */
  sendPurchaseOrder: (id: ID) => PurchaseOrder | null;
  /** #5411: «Вернуть» after sendPurchaseOrder: `sent` — what it returned. A draft again, here at once and on the server by its own op, after the
   *  sending. Nothing to take back (NO_UNDO): sent again («version N»), not the office, a version the phone does not know. Too late (the toast
   *  says so): the order is not that very one any more */
  unsendPurchaseOrder: (sent: PurchaseOrder) => Undo;
  /** spec 37: cancelled (the screen asks first: it cannot be undone) */
  cancelPurchaseOrder: (id: ID) => void;
  /** spec 37: what came, line by line (the tech of the job or the office); «Отменить» sends what was before */
  receivePurchaseOrder: (id: ID, lines: { id: ID; received: string }[]) => Undo;
  /** spec 36: read the newest history of one item or one supplier from the server (cloud, online, who sees costs) */
  loadCostHistory: (where: { itemId?: ID; supplierId?: ID }) => void;
  /** #5461: the whole cost history of these items, for a recount; null — it could not be read (no network, no right to costs, another company meanwhile) */
  readCostHistory: (itemIds: ID[]) => Promise<CostHistoryEntry[] | null>;
  /** РС-10: the item's price and markup changes, read when its card opens (only who sees costs; offline — none) */
  loadPriceHistory: (itemId: ID) => void;
  /** several items at once with one «Отменить» («create the items now», docs/specs/33 П16, core K1): each goes as its own
   *  catalog.save through the queue; «Отменить» takes them all back. onlyNew (spec 33 П22.10): an item whose id is on the
   *  phone already is left as it is (no op), and the server inserts only an id it does not have (ON CONFLICT DO NOTHING) */
  saveCatalogItems: (items: CatalogItem[], opts?: { onlyNew?: boolean }) => GuardedUndo;
  readNotices: () => void;
  /** invite a person (demo: added as pending; cloud: email invites come with the email service) */
  inviteMember: (m: { name: string; email?: string; phone?: string; roles: Role[]; kind: "employee" | "sub" }) => Undo;
  /** wave 7-2 (S21), demo: cancel an invitation / switch a person off or back on (the cloud goes through cloud/team.ts) */
  revokeInvite: (id: ID) => Undo;
  setMemberDisabled: (id: ID, disabled: boolean) => Undo;
  /** company profile (owner/admin in the cloud) */
  saveCompany: (patch: Partial<Omit<Company, "id" | "licenses" | "contacts" | "modules">>) => Undo;
  saveLicense: (l: CompanyLicense) => Undo;
  removeLicense: (id: ID) => Undo;
  saveContact: (c: CompanyContact) => Undo;
  removeContact: (id: ID) => Undo;
  /** contractor picks date, time, duration and (optionally) the tech → a visit appears in the plan */
  scheduleJob: (jobId: ID, s: { start: string; durationMin: number; techId: ID | null; assigneeIds?: ID[]; visitId?: ID; note?: string; allDay?: boolean }) => Undo;
}

const Ctx = createContext<StoreCtx | null>(null);
/** UUIDs everywhere: the same id is used on the phone and in the database (offline-created rows). */
const uid = (_p?: string) => Crypto.randomUUID();
const emptyDB = (me: string): DB => ({
  me, members: [], sources: [], tags: [], serviceCategories: [], tasks: [], activities: [], customers: [], properties: [], jobs: [], visits: [], leads: [], estimates: [], invoices: [], expenses: [], catalog: [], notices: [],
  company: null, notes: [], payments: [],
});
const upsert = <T extends { id: string }>(list: T[], it: T): T[] => (list.some((x) => x.id === it.id) ? list.map((x) => (x.id === it.id ? it : x)) : [...list, it]);
/** Next local receipt number (demo); in the cloud the server assigns RCT-… */
const nextReceipt = (d: DB): string => {
  const max = d.payments.reduce((m, p) => Math.max(m, Number(p.receiptNumber?.replace(/\D/g, "") ?? 0)), 100);
  return `RCT-${String(max + 1).padStart(4, "0")}`;
};
const nextInvoiceNumber = (d: DB): string => {
  const max = d.invoices.reduce((m, i) => Math.max(m, Number(i.number?.replace(/\D/g, "") ?? 0)), 100);
  return `INV-${String(max + 1).padStart(4, "0")}`;
};
/** Add a payment to the data and update the invoice (paid, paidAt). */
function withPayment(d: DB, p: Payment, demo: boolean): DB {
  const pay = demo ? { ...p, receiptNumber: p.receiptNumber ?? nextReceipt(d) } : p;
  return {
    ...d,
    payments: [pay, ...d.payments],
    invoices: d.invoices.map((i) => {
      if (i.id !== p.invoiceId) return i;
      // the sum through the engine (rule 8)
      const paid = sumCents([i.paidCents, p.amountCents]);
      // #5190: the latest of the money and the credit, not this payment's own time (it may be written with an earlier day)
      return { ...i, paidCents: paid, method: p.method, paidAt: paidAtIn({ payments: [pay, ...d.payments], creditApplications: d.creditApplications }, { ...i, paidCents: paid }) };
    }),
  };
}
const costsOf = (doc: EstimateDoc): Record<string, number> =>
  Object.fromEntries(doc.options.flatMap((o) => o.lines.filter((l) => l.unitCostCents !== undefined).map((l) => [l.id, l.unitCostCents!])));

/** `readError`: the screen shown when the device did not give back what it keeps (A-01) — from the root layout, so the
 *  store imports no UI; without it nothing is shown (tests) */
/** spec 53-0: an item already on the phone is saved by field (PRD 04 §9) — the columns this save changed; a new one whole */
function withFields(prev: CatalogItem | undefined, it: CatalogItem): { fields?: string[] } {
  const fields = catalogItemChange(prev, it);
  return fields ? { fields } : {};
}

/** #2410: modules without a term — in the demo (no server, no trial: a module switched on stays on) and in the developer's
 *  company (companies.developer_account) — also a phone's copy read before the flag, and a module row read again alone */
function withoutTermWhere(d: DB, mode: Mode): DB {
  if (!d.company?.modules || (mode !== "demo" && d.company.developerAccount !== true)) return d;
  return { ...d, company: { ...d.company, modules: withoutTerm(d.company.modules) } };
}

export function StoreProvider({
  children,
  readError,
}: {
  children: ReactNode;
  /** `salvage` — a broken outbox record: keep its copy and go on (null for a failed read) */
  readError?: (retry: () => void, salvage: (() => void) | null, notSaved: boolean) => ReactNode;
}) {
  const auth = useAuth();
  const company = auth.session ? auth.company : null;
  const mode: Mode = company && auth.userId ? "cloud" : "demo";
  // the cache is the person's in the company (#864): the next person on a shared phone never reads it
  const cacheKey = mode === "cloud" ? cloudCacheKey(company!.companyId, auth.userId!) : "octo.db.v5";

  // Demo data is kept as the person left it, any day — never reseeded silently at midnight (the founder's measurement was
  // wiped that way, 12.11; К1). Only «Сбросить тестовые данные» starts it over (with «Отменить»). Cloud data is a cache
  // of the server.
  const [saved, setSaved, dbReady, dbHealth, dbTabs] = usePersistentState<{ day: string; db: DB; role?: DbRole }>(
    cacheKey,
    // the demo's own texts (its checklist template) come in the app's language at the moment it starts (#1223)
    () => (mode === "cloud" ? { day: "cloud", db: emptyDB(auth.userId ?? "") } : { day: todayKey(), db: makeSeed(appLangNow() ?? "en") }),
    {
      // #1189: only the shape — the record is an object of this mode; a list it lacks (an older version's record) is filled
      // by normalizeDB, never a reason to start the demo over (that wiped the person's own records)
      validate: (v) =>
        typeof v?.db === "object" && v.db !== null && !Array.isArray(v.db) && (mode === "cloud" ? v.day === "cloud" : typeof v?.day === "string" && v.day !== "cloud"),
      // an empty start shows an empty company: tried longer before it (#926)
      patient: true,
      // the first start of this version: the older person-less cache is the signed-in person's only when its «me» is
      // theirs — an empty list without the network otherwise (#864, review); another person's is never taken
      ...(mode === "cloud" ? { adopt: { from: `octo.cloud.v1.${company!.companyId}`, ok: (v: { db: DB }) => v.db.me === auth.userId } } : {}),
    },
  );
  // gate codes (C2) stay in memory in the cloud: never written to the cache on the phone (security review of #62)
  const [gateCodes, setGateCodes] = useState<Record<string, string>>({});
  const cacheKeyRef = useRef(cacheKey);
  cacheKeyRef.current = cacheKey;
  /** #5461: the cache whose company was read from the server in this run */
  const [readKey, setReadKey] = useState<string | null>(null);
  /** #5461: `autoRefused` of this run */
  const autoNo = useRef(new Set<string>());
  // #1633 A2: the server role the cache was read with (written with the record). Another role now — changed while the app
  // runs, or a record of the role before found on the start — and the next full read takes nothing the phone kept for
  // the role before (a module's data, the cost history); until it lands the record keeps that role, so a phone killed
  // meanwhile asks again. Nothing is emptied before it: what waits to be sent stays seen (rule 6).
  const roleRef = useRef<DbRole | null>(null);
  roleRef.current = mode === "cloud" ? company!.role : null;
  const staleRole = useRef<{ key: string; role: DbRole } | null>(null);
  const seenRole = useRef<{ key: string; role: DbRole } | null>(null);
  if (mode === "cloud" && dbReady) {
    const r = company!.role;
    const was = seenRole.current?.key === cacheKey ? seenRole.current.role : saved.role;
    if (was && was !== r && staleRole.current?.key !== cacheKey) staleRole.current = { key: cacheKey, role: was };
    seenRole.current = { key: cacheKey, role: r };
  }
  // the device was wiped (account deletion, 19 §6.12): no send and no reload until the store holds another key
  // (sign-out → the demo, or the next person's company); every async step also drops its result if the generation moved
  const wipedKey = useRef<string | null>(null);
  const stale = (gen: number) => gen !== deviceGeneration() || wipedKey.current === cacheKeyRef.current;
  const lastKey = useRef(cacheKey);
  if (lastKey.current !== cacheKey) {
    // another key (sign-out, the next person's company): the block of the wiped one is over
    lastKey.current = cacheKey;
    wipedKey.current = null;
  }
  // my cache is read: other people's copies (and the older person-less ones) leave the phone (#864). An older one only
  // once my own key is on the device (taken over from it, or written): never before, or a phone killed now has neither
  useEffect(() => {
    if (!dbReady || mode !== "cloud" || !auth.userId) return;
    const me = auth.userId;
    const mine = cacheKey;
    const myOld = async (k: string) => {
      const raw = await AsyncStorage.getItem(k);
      return raw != null && (JSON.parse(raw) as { db?: { me?: string } }).db?.me === me;
    };
    AsyncStorage.getAllKeys()
      .then(async (ks) => {
        const gone: string[] = [];
        for (const k of othersCaches(ks, me)) if (ks.includes(mine) || isNewCacheKey(k) || !(await myOld(k).catch(() => true))) gone.push(k);
        // their kept copies (#1189) go at once: a snapshot of another person's company is never kept for them (#1260 Б1)
        gone.push(...othersCopies(ks, me));
        return gone;
      })
      .then((gone) => (gone.length ? AsyncStorage.multiRemove(gone) : undefined))
      .catch(() => {}); // not removed now: the next sign-in tries again
  }, [dbReady, mode, auth.userId, cacheKey]);
  const db = useMemo(() => {
    // #5146: the prices a technician's copy still holds are not shown even before the clean copy is written (below)
    const shown = withoutTechPrices(withoutTermWhere(normalizeDB(saved.db, mode), mode), roleRef.current);
    // #5457: items a module renamed are shown (and picked, and ordered) under their new names
    const catalog = withModuleNames(shown.catalog);
    const d = catalog === shown.catalog ? shown : { ...shown, catalog };
    return mode === "cloud" ? withGateCodes(d, gateCodes) : d;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved.db, mode, gateCodes, company?.role]);
  // the company's time zone for the whole app (docs/specs/03 П4b): set during render, before any screen reads a day
  setZone(db.company?.timezone);
  const setDb = useCallback(
    (next: DB) => {
      // bound to this render's cache: a late write for the company is dropped after sign-out (19 §6.12)
      if (mode !== "cloud") return setSaved({ day: todayKey(), db: next }, cacheKey);
      if (cacheKeyRef.current !== cacheKey) return;
      const { db: bare, codes } = splitGateCodes(next);
      setGateCodes(codes);
      const role = staleRole.current?.key === cacheKey ? staleRole.current.role : roleRef.current;
      setSaved({ day: "cloud", db: bare, ...(role ? { role } : {}) }, cacheKey);
    },
    [setSaved, mode, cacheKey],
  );
  // #5146: …and the copy on the device is cleaned at once, before any read (without the network too); what waits to be sent is another record
  useEffect(() => {
    if (mode !== "cloud" || !dbReady || (saved.db.techPrices ?? 0) === (db.techPrices ?? 0)) return;
    setDb(db);
  }, [mode, dbReady, saved.db, db, setDb]);
  // #4680: once per start, the demo's untouched records take today's dates (never in the middle of a day's work)
  const demoDated = useRef(false);
  useEffect(() => {
    if (mode !== "demo" || !dbReady || demoDated.current) return;
    demoDated.current = true;
    const next = refreshDemoDates(saved.db);
    if (next !== saved.db) setDb(next);
  }, [mode, dbReady, saved.db, setDb]);
  // nothing chosen yet → the first role this person has (owner → director); route-guard fix
  const [savedRole, setRole, roleReady, roleHealth] = usePersistentState<Role>("octo.role.v1", "director");
  const [online, setOnlineState] = useState(true);
  // the cloud: is the server answering (the switch «без сети» is the demo's) — a failed request says no, an answer yes;
  // without it the outbox waits longer and longer and never drops an op (rule 6, cloud e2e 104)
  const [link, setLink] = useState<Link>("ok");
  const reachable = link === "ok";
  const netFails = useRef(0);
  const nextTry = useRef(0);
  const answered = () => {
    netFails.current = 0;
    nextTry.current = 0;
    setLink("ok");
  };
  // a failure with no answer is «no network»; the server's «not now» is «server unavailable» (review #244 №3)
  const failedAs = (e: unknown): Link => (classify(e) === "network" ? "offline" : "server");
  const unreachable = (e: unknown) => {
    netFails.current += 1;
    nextTry.current = Date.now() + backoffMs(netFails.current);
    setLink(failedAs(e));
  };
  // small and only on the phone until sent: written at once, not after 250 ms (rule 6 — a crash right after a change)
  // `strict`: what the phone has only here is never «started fresh» from a broken record — its copy is kept first (A-01)
  // #4367: two windows of the web share them — merged by id; the outbox is sent by one window at a time (sendLock.ts)
  const [queue, setQueue, queueReady, queueHealth] = usePersistentState<QueuedAction[]>("octo.queue.v1", [], { immediate: true, strict: true, shared: true });
  /** #5509 (review №2): how many times the other window took ops of mine out of the queue — a read that began before the last one is not taken */
  const leftElsewhere = useRef(0);
  const overtaken = useRef(false);
  const [outbox, setOutbox, outboxReady, outboxHealth, outboxTabs] = usePersistentState<OwnedItem[]>(OUTBOX_KEY, [], {
    immediate: true,
    strict: true,
    // without the lock (an old Safari) both windows would send each other's ops: written whole as before
    shared: hasSendLock(),
    sync: (m) => {
      const before = outboxRef.current;
      outboxRef.current = m(before);
      const has = new Set(outboxRef.current.map((x) => x.id));
      // #5509: an op of mine left the queue by the other window's hand (sent there): a read on its way here may not have it
      if (mineOf(before, whoRef.current).some((x) => !has.has(x.id))) leftElsewhere.current += 1;
    },
    // an op sent or taken back in the other window never comes back by a try or an error noted here
    changed: (b, m) => JSON.stringify((b as OwnedItem).op) !== JSON.stringify((m as OwnedItem).op),
  });
  // money changes the server refused (docs/specs/23 §3): kept until «Понятно»
  const [rejected, setRejected, rejectedReady, rejectedHealth, rejectedTabs] = usePersistentState<RejectedOp[]>(REJECTED_KEY, [], { immediate: true, strict: true, shared: true });
  /** #5318: the list as its own write has it (this effect runs right after the hook's) */
  const rejectedKept = useRef(rejected);
  useEffect(() => void (rejectedKept.current = rejected), [rejected]);
  /** #5318: a card kept, and on the device before what it tells of leaves the queue: the app closed in between sends that again and gets the
   *  same card — never neither. So is the company's copy (its order «not read», set in the same turn): opened again without the network, nothing
   *  is made from the refused order. false — the device did not take the card: what it tells of has to stay in the queue */
  const keepFirst = useCallback(async (rej: RejectedOp) => {
    setRejected((prev) => keepRejected(prev, rej, Date.now()));
    for (let i = 0; i < 50 && !rejectedKept.current.some((x) => x.id === rej.id && x.at === rej.at); i++) await new Promise((r) => setTimeout(r, 10));
    if (!rejectedKept.current.some((x) => x.id === rej.id && x.at === rej.at)) return false;
    await dbTabs.landed();
    return rejectedTabs.landed();
  }, [setRejected, rejectedTabs, dbTabs]);
  // the device storage (A-01, A-02): a read that failed holds the app on «Повторить»; a refused write is shown
  const health = [dbHealth, roleHealth, queueHealth, outboxHealth, rejectedHealth];
  const notSavedOnDevice = health.some((h) => h.writeFailed);
  // the app is leaving (background, the tab hidden or closed): every state that waits to be written is written now
  useEffect(() => onAppLeave(flushAllWriters), []);
  const [syncError, setSyncError] = useState<string | null>(null);
  // #5509 (review №3): since when the queue can go and does not — the start, the link back, the last change sent. An old change made
  // without the network is not «waiting too long» the moment the network is back
  const linkUp = online && (mode !== "cloud" || reachable);
  const wasUp = useRef(linkUp);
  const movedAt = useRef(Date.now());
  if (wasUp.current !== linkUp) {
    wasUp.current = linkUp;
    if (linkUp) movedAt.current = Date.now();
  }
  const [loading, setLoading] = useState(false);
  const dbRef = useRef(db);
  dbRef.current = db;
  const onlineRef = useRef(online);
  onlineRef.current = online;
  const outboxRef = useRef(outbox);
  outboxRef.current = outbox;
  const queueRef = useRef(queue);
  queueRef.current = queue;
  // #1659: what the store holds only in memory names photo files too (a write not landed yet); a write the device refused
  // — no sweep of photo files at all (the file may be the only copy of a queued photo). The first sweep after the start
  // waits: the store's records are read and written by then
  const memRecords = useRef<() => string[] | null>(() => null);
  memRecords.current = () =>
    notSavedOnDevice ? null : [JSON.stringify(dbRef.current), JSON.stringify(outboxRef.current), JSON.stringify(queue), JSON.stringify(rejected)];
  useEffect(() => {
    const off = setMemoryRecords(() => memRecords.current());
    sweepSoon(30_000);
    return off;
  }, []);
  // the outbox key is one for the phone: each op knows whose it is, the signed-in person sends only theirs
  // (review #231: after a plain sign-out the next person must never send someone else's ops in their company)
  const who = mode === "cloud" ? { userId: auth.userId!, companyId: company!.companyId } : null;
  const whoRef = useRef(who);
  whoRef.current = who;
  // #1633 A2: «read my memberships again» and how many confirmed answers came (an auth without them — the tests' stand-ins)
  const accessDeniedRef = useRef(auth.accessDenied);
  accessDeniedRef.current = auth.accessDenied;
  const stampRef = useRef(auth.membershipStamp);
  stampRef.current = auth.membershipStamp;
  const checkedAtRef = useRef(auth.membershipCheckedAt);
  checkedAtRef.current = auth.membershipCheckedAt;
  /** an op refused for lack of rights (42501) → the confirmed answer it waits for (the stamp at the refusal; -Infinity —
   *  confirmed since, its refusals are tries) */
  const deniedAt = useRef(new Map<string, number>());
  /** the company's own read did not show me as the memberships say: the stamp then — its answers are not taken until a
   *  newer confirmed answer of the memberships (a removed person never gets an empty company written over the cache) */
  const mismatchAt = useRef<number | null>(null);
  const mine = (items: readonly OwnedItem[]) => mineOf(items, whoRef.current);
  // a wipe that came while the outbox was still loading (the start repeat): applied to what the load brings
  const rejectedRef = useRef(rejected);
  rejectedRef.current = rejected;
  const rejectedReadyRef = useRef(rejectedReady);
  rejectedReadyRef.current = rejectedReady;
  // the people whose refused changes leave once the list is loaded (more than one: an older deletion still to filter, #911)
  const forgetRejectedOnLoad = useRef<(string | null)[] | null>(null);
  useEffect(() => {
    if (!rejectedReady || !forgetRejectedOnLoad.current) return;
    const ids = forgetRejectedOnLoad.current;
    forgetRejectedOnLoad.current = null;
    setRejected((prev) => ids.reduce((l, id) => rejectedOthers(l, id), prev));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rejectedReady]);
  // #5152: a card older than 30 days is not only hidden — it leaves the device on start, whoever's it is
  useEffect(() => {
    if (!rejectedReady) return;
    setRejected((prev) => {
      const fresh = freshRejected(prev, Date.now());
      return fresh.length === prev.length ? prev : fresh;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rejectedReady]);
  const outboxReadyRef = useRef(outboxReady);
  outboxReadyRef.current = outboxReady;
  const forgetOnLoad = useRef<(string | null)[] | null>(null);
  useEffect(() => {
    if (!outboxReady || !forgetOnLoad.current) return;
    const ids = forgetOnLoad.current;
    forgetOnLoad.current = null;
    // at once too: what reads the ref before the next render (the cards of #5387) must not take the deleted person's
    outboxRef.current = ids.reduce((l, id) => othersOf(l, id), outboxRef.current);
    setOutbox((prev) => (outboxRef.current = ids.reduce((l, id) => othersOf(l, id), prev)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outboxReady]);
  // ops of older versions (no owner) belong to the first person signed in once the outbox is loaded (review #240 №3)
  useEffect(() => {
    if (!outboxReady || !who || forgetOnLoad.current) return;
    // a functional update: never over a filter of a wipe that is set but not yet rendered (review #244 №5)
    setOutbox((prev) => {
      const adopted = adoptLegacy(prev, who);
      return (outboxRef.current = adopted === prev ? prev : [...adopted]);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outboxReady, who?.userId, who?.companyId]);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const availableRoles: Role[] = mode === "cloud" ? appRoles(company!.role) : ["tech", "dispatcher", "director", "sales"];
  const role = effectiveRole(savedRole, availableRoles);
  // #1837: does the server give this person our costs — one rule (features/access.ts); the data's rule, not the view's
  // (a cost change queued in the office view keeps its costs when sent from the tech view)
  const sees = (d: Pick<DB, "costsVisible"> = dbRef.current) => serverSaysCosts(d, modeRef.current);
  useEffect(() => {
    if (savedRole !== role) setRole(role);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, company?.role]);

  /* ---------- server sync ---------- */
  // per op, in memory: when it may be tried again after the server's error that may be its own (docs/specs/23 §3)
  const opPause = useRef(new Map<string, number>());
  /**
   * an op of this person that is not stuck — also one waiting behind a stuck one: its change is only on the phone, a
   * reload would wipe it from the screens (review #259 №4). Only stuck ops left: the server's truth comes back.
   */
  /** «Доп. работы»: a save of this change order still waits in this phone's queue (spec 82 §4.4: then no row_version is sent) */
  const ownSaveWaits = (coId: string) => mineOf(outboxRef.current, whoRef.current).some((o) => !o.stuck && o.op.k === "co.save" && o.op.id === coId);
  // #808 (spec 85): a module's changes parked until the module is usable again hold neither the read nor anything else
  /** #5001 (review of shift 66 №2): the records of my ops sent after a read began (that read does not have them); the log keeps what a
   *  read still on its way may need — up to 200 sends */
  const sentSince = (n: number) => {
    const out = sentLog.current.filter((x) => x.n > n).flatMap((x) => (x.t ? [x.t] : []));
    if (sentLog.current.length > 200) sentLog.current = sentLog.current.slice(-200);
    return out;
  };
  /** #5509: …and the module's changes sent meanwhile, in their order: a stroke of the canvas goes at once, so it may come and go while a read
   *  is on its way — that read does not have it. Laid over the read as the waiting ones are (their own layers, before what still waits) */
  const withSentModuleOps = (n: number): readonly OwnedItem[] => [...sentLog.current.flatMap((x) => (x.n > n && x.item ? [x.item] : [])), ...outboxRef.current];
  /** #5001: the records of my ops of this run gone from the queue unsent (refused, dropped, taken back, sent by another tab) —
   *  once: the read that lays them over makes the phone's copy clean, so they are forgotten then (second review №1) */
  const takeDropped = () => {
    const inQueue = new Set(outboxRef.current.filter((x) => !isRefused(x)).map((x) => x.id));
    const gone = [...runTouched.current].filter(([id]) => !inQueue.has(id));
    for (const [id] of gone) runTouched.current.delete(id);
    return gone.map(([, t]) => t);
  };
  const pendingLive = () => mineOf(sendableOf(outboxRef.current, whoRef.current), whoRef.current).some((o) => !o.stuck);
  // the op being sent now: «Отменить изменение…» and «Повторить» wait for its answer (review #259 №5)
  const inFlight = useRef<string | null>(null);
  const [sendingId, setSendingId] = useState<string | null>(null);
  /**
   * a network failure or a refusal ends a run of the server's errors: the 10 minutes count from the next one, and the
   * card «не отправлено» goes (review #259 п.4) — a refused op is the refusals' now: after MAX_TRIES it is dropped
   */
  const clearFails = (id: string) => {
    const cur = outboxRef.current.find((x) => x.id === id);
    if (!cur || (cur.fails == null && cur.failSince == null && !cur.stuck)) return;
    const { fails: _f, failSince: _s, stuck: _st, ...rest } = cur;
    outboxRef.current = outboxRef.current.map((x) => (x.id === id ? rest : x));
    setOutbox(outboxRef.current);
  };
  const failedOnce = (item: OwnedItem, msg: string) => {
    const now = Date.now();
    const cur = outboxRef.current.find((x) => x.id === item.id) ?? item;
    const fails = (cur.fails ?? 0) + 1;
    const failSince = cur.failSince ?? new Date(now).toISOString();
    const stuck = !!cur.stuck || isStuck(failSince, fails, now);
    // the tries (refusals) are not touched: the server did not say «no»
    const next: OwnedItem = { ...cur, fails, failSince, error: msg, ...(stuck ? { stuck: true as const } : {}) };
    outboxRef.current = outboxRef.current.map((x) => (x.id === item.id ? next : x));
    setOutbox(outboxRef.current);
    opPause.current.set(item.id, now + (stuck ? STUCK_RETRY_MS : backoffMs(fails)));
  };
  /** modules whose settings the phone must read again before it saves them (a conflict, review #374 №1) */
  const settingsStale = useRef(new Set<string>());
  /** ops dropped on a conflict: their «Отменить» does nothing (review #374 №2) */
  const deadOps = useRef(new Set<string>());
  /** #5001: the records of my ops queued in this run (touched), until sent — one gone from the queue unsent (refused, dropped,
   *  taken back) leaves its records to the read (recordOverlay `dropped`) */
  const runTouched = useRef(new Map<string, Touched>());
  /** #5001 (review of shift 66 №2): my ops sent while a read was on its way — that read was taken before they arrived (a payment would
   *  vanish from it, and be taken again): their records stay the phone's for it. Numbered; a read takes the ones after its start */
  const sentLog = useRef<{ n: number; t?: Touched; item?: OwnedItem }[]>([]);
  const sentSeq = useRef(0);
  /** #5509: the last full read taken: when it began and what had been sent by then (`sentSeq`) */
  const lastRead = useRef({ at: 0, seq: 0 });
  /** …and the one on its way now: not taken (a change made meanwhile) or failed — the next emptied queue reads again */
  const reading = useRef<{ at: number; seq: number } | null>(null);
  /** #5509: the last sent change whose answer is in the read (a number, a status, a version) — `sentSeq` of it */
  const readFor = useRef(0);
  /** #1265: a waiting module op folded into a later one (coalesceKey) — older id → the id that carries it now */
  const foldedInto = useRef(new Map<string, string>());
  /** the ops whose action was taken back (#1265: a later op folded over one of them restores it no more) */
  const undoneOps = useRef(new Set<string>());
  /** read one module's row again and take the server's settings and version; until then its settings are not saved */
  const rereadSettings = async (mod: string, cid: string | undefined) => {
    settingsStale.current.add(mod);
    if (!cid) return;
    const row = await loadCompanyModule(cid, mod).catch(() => null);
    const cur = dbRef.current;
    // no answer, or another company signed in meanwhile: the next full read clears it
    if (!row || !cur.company || whoRef.current?.companyId !== cid) return;
    // #2410: the developer's company — the row read alone keeps no term, as the full read
    dbRef.current = withoutTermWhere({ ...cur, company: { ...cur.company, modules: { ...cur.company.modules, [mod]: row } } }, modeRef.current);
    setDb(dbRef.current);
    settingsStale.current.delete(mod);
  };
  /** #4725: when the changes waiting for the plan were last let go (0 — not since the app opened: the first read may probe) */
  const tariffProbeAt = useRef(0);
  /** #5318: the jobs whose drafts are to be counted again after the next read: how many times in a row, and whether it is still to be done */
  const recountJobs = useRef(new Map<ID, { n: number; wait: boolean }>());
  const readAgain = useRef(false);
  /** …and the order whose old form was refused in this very tap */
  const staleForm = useRef<ID | null>(null);
  const refreshRef = useRef<() => Promise<void>>(async () => {});
  const refresh = useCallback(async () => {
    if (modeRef.current !== "cloud" || !company || !auth.userId || !onlineRef.current) return;
    // send pending changes first, then reload — an op the server keeps refusing «for now» (stuck) and what waits for it
    // do not hold the reload (else the phone would never see the server again, docs/specs/23 §3)
    if (pendingLive()) return;
    const gen = deviceGeneration();
    if (stale(gen)) return;
    setLoading(true);
    const askedRole = company.role;
    const sentBefore = sentSeq.current;
    const mark = { at: Date.now(), seq: sentBefore };
    const leftBefore = leftElsewhere.current;
    let again = false;
    reading.current = mark;
    try {
      // #4725: a failed read of the plan keeps the plan the phone knew
      const next = withKnownPlan(await loadCompanyDB(company.companyId, auth.userId, staleRole.current?.key === cacheKeyRef.current ? undefined : dbRef.current.moduleData), dbRef.current);
      // #5432: «Корзина» was not read — as it was; the records of its lines are the phone's (another role — nothing kept)
      if (staleRole.current?.key !== cacheKeyRef.current) Object.assign(next, trashAfterRead(next, dbRef.current));
      // signed out, another company or the device wiped while it loaded: the answer is not for this store (19 §6.12)
      if (stale(gen) || modeRef.current !== "cloud" || cacheKeyRef.current !== cloudCacheKey(company.companyId, auth.userId)) return;
      // #1633 A2: read with the role before (it changed meanwhile) — not this role's truth
      if (roleRef.current !== askedRole) return;
      // the company's own read says who I am there: gone, switched off or another role → the memberships are read again
      if (!memberMatches(next.members?.find((m) => m.id === auth.userId), askedRole)) {
        accessDeniedRef.current?.();
        if (stampRef.current !== undefined) {
          if (mismatchAt.current === null) mismatchAt.current = stampRef.current;
          // not read again since: this answer is not taken (the memberships decide: removed — the store leaves the company)
          if (mismatchAt.current >= stampRef.current) return;
        }
      } else mismatchAt.current = null;
      // #5509 (review №2): the other window sent a change of mine meanwhile — this read may not have it: not taken, read again; once in a
      // row, then the next poll (two windows drawing at once never read without end)
      const late = leftElsewhere.current !== leftBefore;
      again = late && !overtaken.current;
      overtaken.current = again;
      // a module whose read failed keeps the phone's copy of its data (spec 33 П21.2 №4)
      if (!late && !pendingLive()) {
        // #1633 A2: the role changed — nothing kept from the role before
        const fresh = staleRole.current?.key === cacheKeyRef.current;
        if (fresh) staleRole.current = null;
        // spec 36: the history read on open stays (the full read has none)
        // #808 (spec 85): a module whose changes wait for it to be usable again keeps the phone's copy — nobody could write it
        // on the server meanwhile, the copy holds what waits (also on the read that lets them go: they are not sent yet)
        const parked = parkedModules(outboxRef.current, whoRef.current);
        // #4722: changes waiting for the company plan, before this read
        const planParked = tariffParked(outboxRef.current, whoRef.current);
        // #4722: changes waiting for the plan — the phone's copy stays (they are on it), the plan and the site's new leads are read
        const base = fresh ? next : planParked ? keepWhilePlanParked(next, dbRef.current) : keepCostHistory(keepModuleData(next, dbRef.current, parked), dbRef.current);
        // #1431: a photo's file on this phone and why the cloud refused it — only the phone knows them
        // #812 (G-13): my module changes still in the queue (stuck) lie over the read — a stuck edit of a drawing does not vanish
        // #4982: my photos whose add / removal still waits — the phone's copy (a stuck photo.add does not vanish, a removal does not come back)
        // #4984 / #5001: the core records my waiting ops changed — the phone's copy, all of an op's records together (a stuck edit does
        // not vanish, a removal does not come back, a payment keeps its invoice); not while the company plan is parked — `keepWhilePlanParked` keeps the phone's copy of them already (#4722)
        const kept = fresh ? base : keepQueuedPhotos(overlayModuleOps(planParked ? readGateCodes(base, next, outboxRef.current, whoRef.current) : keepQueuedRecords(base, dbRef.current, outboxRef.current, whoRef.current, takeDropped(), sentSince(sentBefore)), withSentModuleOps(sentBefore), whoRef.current, (m) => moduleDef(m)?.replay), dbRef.current, withSentModuleOps(sentBefore), whoRef.current);
        setDb(keepReceiptLocal(keepPhotoLocal(kept, dbRef.current), dbRef.current));
        setReadKey(cacheKeyRef.current);
        lastRead.current = mark;
        // #5505: the edits of a card are in the estimate already — nothing to choose
        const over = new Set(rejectedRef.current.filter((r) => !withoutSettled([r], next, sees(next)).length).map((r) => r.id));
        if (over.size) {
          setRejected((prev) => prev.filter((r) => !over.has(r.id)));
          dropWaitingCards((c) => over.has(c.id));
        }
        // the whole company read again: every module's settings are the server's now
        settingsStale.current.clear();
        readAgain.current = recountJobs.current.size > 0;
        // #808: the module is usable again (paid, switched on) — its waiting changes go in their order, its card goes
        if (parked.size && !fresh) {
          const back = unparkUsable(outboxRef.current, whoRef.current, (m) => moduleActive(next.company, m), (m) => moduleRowSig(next.company?.modules?.[m]));
          if (back.modules.length) {
            outboxRef.current = [...back.items];
            setOutbox(outboxRef.current);
            setRejected((prev) => [...withoutModuleCards(prev, back.modules, whoRef.current)]);
          }
        }
        // #4722 (#3371 PR-D2): the plan is paid — the company writes again with another plan row: the waiting changes go in
        // their order, the card goes. The same row read as writing (#4725) — only as a probe; the server decides either way
        if (planParked) {
          // the read's plan (a failed plan read keeps the phone's — withKnownPlan above). The same row the server refused for, read
          // as writing (the phone's clock, a race): one probe per TARIFF_PROBE_MS and one on open (#4725)
          const plan = next.company?.plan;
          // the distance either way: a clock moved back after a probe must not stop the next one for hours (review of #4725 Д2)
          const probe = Math.abs(Date.now() - tariffProbeAt.current) >= TARIFF_PROBE_MS;
          // no plan in the read (no row: the server's «ok») lets them go only as a probe (security-check of #4725 Ж1)
          const back = plan || probe ? unparkTariff(outboxRef.current, whoRef.current, planWrites(plan), planRowSig(plan), probe) : { items: outboxRef.current, released: 0 };
          if (back.released) {
            tariffProbeAt.current = Date.now();
            outboxRef.current = [...back.items];
            setOutbox(outboxRef.current);
            setRejected((prev) => [...withoutTariffCard(prev, whoRef.current)]);
          }
        }
      }
      setSyncError(null);
      answered();
    } catch (e) {
      if (stale(gen)) return;
      if (classify(e) !== "refusal") setLink(failedAs(e));
      setSyncError(e instanceof Error ? e.message : String(e));
    } finally {
      if (reading.current === mark) reading.current = null;
      setLoading(false);
    }
    if (again) await refreshRef.current();
  }, [company, auth.userId, setDb, setOutbox, setRejected]);
  refreshRef.current = refresh;
  /** #5505 п.5: read now what may have changed while nobody looked; not again what was read a moment ago, nor beside a read on its way */
  const freshen = useCallback(async () => {
    const now = Date.now();
    if ((reading.current && now - reading.current.at < 15_000) || now - lastRead.current.at < FRESH_MS) return;
    await refreshRef.current();
  }, []);
  /** the server's answers about an estimate already acted on: a difference that a read does not settle never reads in a circle */
  const marksSeen = useRef(new Map<ID, string>());
  /** the app is in front (native: AppState; the web asks the document itself) */
  const inFront = useRef(true);
  useEffect(() => {
    const offs = [onAppActive(() => void (inFront.current = true)), onAppLeave(() => void (inFront.current = false))];
    return () => offs.forEach((off) => off());
  }, []);
  /** #5505: the cards whose edits went back into their estimate */
  const takenCards = useRef(new Set<ID>());
  const watchEstimate = useCallback((id: ID) => {
    let on = true, busy = false;
    const look = async () => {
      // the mode is asked each time: a page opened by its link shows the estimate before the company is known
      if (!on || busy || modeRef.current !== "cloud" || !onlineRef.current || pendingLive() || reading.current || (typeof document !== "undefined" ? document.visibilityState === "hidden" : !inFront.current)) return;
      const here = dbRef.current.estimates.find((e) => e.id === id)?.serverVersion;
      if (!here) return;
      busy = true;
      const seen = await estimateMark(id).catch(() => null);
      busy = false;
      if (!on || !seen) return;
      const was = marksSeen.current.get(id);
      marksSeen.current.set(id, seen.mark);
      // the version is the one here (read, or saved by this very phone) and the status has not moved: nothing new
      const status = (m: string) => m.split("|")[0];
      if (was === seen.mark || (seen.base.versionId === here.versionId && seen.base.rowVersion === here.rowVersion && (was === undefined || status(was) === status(seen.mark)))) return;
      // a read already on its way may be older than this answer: asked again next time
      if (reading.current || pendingLive()) return void marksSeen.current.delete(id);
      await refreshRef.current();
    };
    void look();
    const tick = setInterval(() => void look(), WATCH_MS);
    return () => {
      on = false;
      clearInterval(tick);
    };
  }, []);

  // wave 7б-2: points waiting for their visit's step to reach the server (one per visit, the newest)
  const waitingPoints = useRef<Record<string, { p: VisitPoint; source: "status_change" | "foreground" }>>({});
  const sendPoint = useCallback(
    (p: VisitPoint, source: "status_change" | "foreground") => {
      const gen = deviceGeneration();
      void sendVisitPoint({ ...p, source }).then((r) => {
        // the server no longer takes my points (the company flag went off, I was switched off): stop on the phone too
        if (r === "off" && !stale(gen)) {
          const off = withConsent(dbRef.current, false, dbRef.current.location?.ackAt);
          dbRef.current = off;
          setDb(off);
          void refresh();
        }
      });
    },
    [setDb, refresh],
  );
  // the device was wiped (account deletion): what lives only in memory goes too (19 §6.12)
  /** the deleted person's ops (and ownerless ones) leave the outbox and the refused changes in memory; still loading →
   *  applied to what the load brings, before ownerless ops are adopted */
  const dropPersonOps = (me: string | null) => {
    if (!outboxReadyRef.current) forgetOnLoad.current = [...(forgetOnLoad.current ?? []), me];
    // a functional update: the latest outbox, also one that is set but not yet rendered
    outboxRef.current = othersOf(outboxRef.current, me);
    setOutbox((prev) => (outboxRef.current = othersOf(prev, me)));
    // the refused money changes: the deleted person's go, other people's stay (review #263 №2)
    if (!rejectedReadyRef.current) forgetRejectedOnLoad.current = [...(forgetRejectedOnLoad.current ?? []), me];
    setRejected((prev) => rejectedOthers(prev, me));
  };
  // the repeat on start that only filters the shared outbox (#911): nothing else of the person signed in now changes
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => onSharedForget(dropPersonOps), []);
  // #5152: a sign-out that erases — the refused changes the person was asked about, the queue stays. Kept for the run: «Вернуть» of a card
  // or a list still loading never brings them back
  const erasedRejected = useRef<{ userId: string; until: number; companies?: ReadonlySet<string> }[]>([]);
  /** #5387: cards still in the queue that are done with (taken away, erased, on the list) */
  const dropWaitingCards = (gone: (c: RejectedOp) => boolean) => {
    const left = withoutCards(outboxRef.current, gone);
    if (left === outboxRef.current) return;
    outboxRef.current = left;
    setOutbox((prev) => (outboxRef.current = withoutCards(prev, gone)));
  };
  const dropErased = () => {
    setRejected((prev) => {
      const kept = erasedRejected.current.reduce<RejectedOp[]>((l, e) => rejectedAfterErase(l, e.userId, e.until, e.companies), prev);
      return kept.length === prev.length ? prev : kept;
    });
    dropWaitingCards((c) => erasedRejected.current.some((e) => !rejectedAfterErase([c], e.userId, e.until, e.companies).length));
  };
  useEffect(
    () =>
      onForgetRejected((userId, until, companies) => {
        erasedRejected.current.push({ userId, until, companies });
        dropErased();
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  useEffect(() => {
    if (rejectedReady && erasedRejected.current.length) dropErased();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rejectedReady, rejected, outboxReady]);
  // #5387: the cards still in the queue (just refused, or left there by a full device or an app closed in between) go on the list, and
  // leave the queue once the device has them there: read back, not only «written»
  const cardsWait = outboxReady && rejectedReady && cardsWaiting(outbox).length > 0;
  useEffect(() => {
    if (!cardsWait) return;
    dropWaitingCards((c) => !freshRejected([c], Date.now()).length);
    const cards = cardsWaiting(outboxRef.current);
    if (cards.some((c) => !hasCard(rejected, c))) return setRejected((prev) => withWaiting(prev, cards));
    let alive = true;
    const gen = deviceGeneration();
    const land = async () => {
      if (!(await rejectedTabs.commit(rejected))) return;
      const there = parseRejected(await AsyncStorage.getItem(REJECTED_KEY));
      if (alive && gen === deviceGeneration()) dropWaitingCards((c) => hasCard(there, c));
    };
    void land().catch(() => {}); // not read: they stay in the queue until the next try
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardsWait, outbox, rejected]);
  // the device refused the list (or the queue with the card in it): written again until it lands
  const queueRefused = outboxHealth.writeFailed;
  useEffect(() => {
    if (!cardsWait) return;
    const again = setInterval(() => {
      setRejected((prev) => [...prev]);
      if (queueRefused) setOutbox((prev) => (outboxRef.current = [...prev]));
    }, LAND_AGAIN_MS);
    return () => clearInterval(again);
  }, [cardsWait, queueRefused, setRejected, setOutbox]);
  useEffect(
    () =>
      onDeviceForgotten((_wiped, info) => {
        wipedKey.current = cacheKeyRef.current;
        // the outbox keeps other people's ops (rule 6): only the deleted person's go (and old ones without an owner).
        // The deleted person comes with the wipe: the sign-in may already be gone from the store (review #240 №2)
        // told by the wipe (even «not known» = null: never the person signed in now, review #244), else the sign-in
        const me = "userId" in info ? (info.userId ?? null) : (whoRef.current?.userId ?? null);
        dropPersonOps(me);
        setGateCodes({});
        waitingPoints.current = {};
      }),
    [],
  );
  const sendWaitingPoints = useCallback(() => {
    if (!onlineRef.current) return;
    for (const [visitId, w] of Object.entries(waitingPoints.current)) {
      if (stepPending(mine(outboxRef.current), visitId)) continue;
      const { [visitId]: _sent, ...rest } = waitingPoints.current;
      waitingPoints.current = rest;
      sendPoint(w.p, w.source);
    }
  }, [sendPoint]);
  /**
   * #1558 (spec 46 §5.3а): photos and receipts «preparing» are made anew again — at the start, every minute while the
   * app is open (each one at most every 10 minutes, photoPrepare.prepDue) and by «Повторить» / «Подготовить снова».
   * Made — the new file replaces the original on this phone and its bytes are queued; never the original.
   */
  const prepBusy = useRef(false);
  const mutateRef = useRef<((label: string, fn: (d: DB) => DB, op?: Op) => unknown) | null>(null);
  // asked while a round runs (a tap on «Подготовить снова», the timer after «Повторить»): done right after it, never lost
  const prepLater = useRef<{ all: boolean; only: PrepTarget[] }>({ all: false, only: [] });
  const prepRound = useCallback(async (only?: PrepTarget): Promise<void> => {
    if (prepBusy.current) {
      if (only) prepLater.current.only.push(only);
      else prepLater.current.all = true;
      return;
    }
    prepBusy.current = true;
    try {
      const list = only ? [only] : prepTargets(dbRef.current, Date.now(), false, SEND_AFTER_MS);
      if (!list.length) return;
      // loaded only when there is something to prepare (the image module is native; the store's tests run without it)
      const { prepareForCloud } = await import("./photoShrink");
      for (const t of list) {
        const r = await prepareForCloud({ uri: t.uri });
        const now = Date.now();
        const a = applyPrep(dbRef.current, t, r, now);
        if (!a) continue;
        if (r.ok) {
          madeHere(r.uri);
          keptHere(r.uri); // #1659: made in this run — not swept before the next start
        }
        if (a.op && mutateRef.current) mutateRef.current(t.kind === "photo" ? "photo.prepared" : "receipt.prepared", (d) => applyPrep(d, t, r, now)?.db ?? d, a.op);
        else {
          dbRef.current = a.db;
          setDb(a.db);
        }
      }
    } finally {
      prepBusy.current = false;
      const later = prepLater.current;
      prepLater.current = { all: false, only: [] };
      // a tapped photo first (it may be «unreadable», which a plain round skips), then the due ones
      for (const t of later.only) await prepRound(t);
      if (later.all) await prepRound();
    }
  }, [setDb]);
  useEffect(() => {
    const first = setTimeout(() => void prepRound(), 2000);
    const tick = setInterval(() => void prepRound(), 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(tick);
    };
  }, [prepRound]);
  const flushing = useRef(false);
  /** #4367: the op on its way to the server — from this window, or another window of the web that holds the lock */
  const sendingNow = () => inFlight.current ?? sendingElsewhere();
  /** #5387: the server refused `item` (out of the queue already): its card is shown, and takes its place in the queue until the list has it
   *  on the device (refusedHandover.ts). The caller writes the queue once, right after: the op out and the card in are one write.
   *  `behind` — the later changes built on it that went with it: they must not be left on the device either (one could go over another
   *  person's newer change) */
  const refusedOps = useRef(new Map<string, { item: OwnedItem; cards: RejectedOp[]; gone: string[] }>());
  const refused = useCallback((item: OwnedItem, add: (prev: RejectedOp[]) => readonly RejectedOp[], behind: readonly OwnedItem[] = []) => {
    const before = rejectedRef.current;
    const next = [...add(before)];
    rejectedRef.current = next;
    // #5505, #5618: the card this one took the place of does not come back from the queue; what was saved over the refused save is known by its card
    outboxRef.current = madeOver(withoutCards(outboxRef.current, (c) => before.some((x) => x.id === c.id) && !next.some((x) => x.id === c.id)), item, next.filter((x) => !before.some((b) => b.id === x.id)).map((x) => x.id), whoRef.current, behind);
    // by id and time: an old card may come back as another object (freshRejected takes an expired form off it)
    const cards = next.filter((x) => !before.some((b) => b.id === x.id && b.at === x.at));
    deadOps.current.add(item.id); // its «Отменить» does nothing now, whatever shape it has in the queue
    if (cards.length) {
      const waits = refusedItem(item.id, cards);
      refusedOps.current.set(waits.id, { item, cards, gone: behind.map((x) => x.id).filter((id) => id !== item.id) });
      outboxRef.current = [...outboxRef.current, waits];
    }
    setRejected((prev) => [...add(prev)]);
  }, [setRejected]);
  /** one round of sending, under the lock across windows (#4367); what to do once the lock is let go — the reload */
  const sendRound = useCallback(async (): Promise<(() => Promise<void>) | null | undefined> => {
    // the person and the company this send is for: chosen once, sent to the same, never to whoever is signed in by the
    // time an answer comes (review #240 №1); another person or company signs in meanwhile → the loop stops
    const w = whoRef.current;
    if (flushing.current || modeRef.current !== "cloud" || !w || !onlineRef.current) return;
    if (Date.now() < nextTry.current) return; // no network a moment ago: the pause before the next try
    const gen = deviceGeneration();
    if (stale(gen)) return;
    const still = () => sameOwner(whoRef.current, w);
    flushing.current = true;
    // #4367: another window may have sent or added ops since its last event came here — what the device holds first; a
    // mark of a send left by a window closed mid-send goes (this window holds the lock: nobody else is sending)
    markSending(null);
    outboxTabs.pull();
    // sent by a window whose outbox write the device refused (full): gone here too, never sent again (review of #4422 №1)
    const owed = sentOwed();
    // #5387: a refused one held back is not sent anyway — it is the only copy of its card
    const wasSent = (x: OwnedItem) => owed.includes(x.id) && !isRefused(x);
    if (owed.length && outboxRef.current.some(wasSent)) {
      outboxRef.current = outboxRef.current.filter((x) => !wasSent(x));
      setOutbox(outboxRef.current);
    }
    // #808: the card of a module whose changes wait says how many wait now (one made after the refusal waits with them)
    if (parkedModules(outboxRef.current, w).size) setRejected((prev) => withModuleCounts(prev, (m) => parkedCount(outboxRef.current, w, m), w) as RejectedOp[]);
    // #4722: the same for the changes waiting for the company plan
    if (tariffParked(outboxRef.current, w)) setRejected((prev) => withTariffCount(prev, tariffParkedCount(outboxRef.current, w), w) as RejectedOp[]);
    /** sent in this round: owed in the mark if the outbox write is refused */
    const sentNow: string[] = [];
    /** the mark of the op on its way kept fresh while it goes (a photo on a slow network — review of #4422 №2) */
    let unmark = () => {};
    let sentAny = false;
    let dropped = false;
    // an op that got the server's error that may be its own (500, a timeout) waits for its pause; the next op that does
    // not need it goes (docs/specs/23 §3). A second such error in one pass — the server as a whole: the queue pauses
    let probed = false;
    const failedNow = new Set<string>();
    const held = (o: OwnedItem) => failedNow.has(o.id) || (opPause.current.get(o.id) ?? 0) > Date.now();
    try {
      for (;;) {
        // in order; what needs a held op waits; the toast's «Отменить» window first: an undone op never reaches the server
        // #808: what waits for a module to be usable again is not sent (it would be refused) and holds nothing
        const item = nextToSend(sendableOf(outboxRef.current, w), w, held, Date.now());
        if (!item) break;
        inFlight.current = item.id;
        // #4367: the other windows see it is on its way (no «Убрать», no «Отменить», no fold into it there); taken back
        // there before the mark and already on the device — not sent («Убрать» writes at once; an «Отменить» written
        // after its render may still cross the mark by milliseconds — as a tap on a send already under way)
        unmark = keepMarked(item.id);
        outboxTabs.pull();
        if (!outboxRef.current.some((x) => x.id === item.id)) {
          inFlight.current = null;
          unmark();
          markSending(null);
          continue;
        }
        setSendingId(item.id);
        // #5571: from here on the server may have it: the next save of this estimate goes after it, never in its place
        if (item.op.k === "estimate.save" && !item.tried) {
          outboxRef.current = outboxRef.current.map((x) => (x.id === item.id ? { ...x, tried: true as const } : x));
          setOutbox(outboxRef.current);
        }
        try {
          // #1913: a group's price write of someone who does not see our costs (now — a role may have changed since it was
          // queued) never carries costs to the server
          // #795: an op of this person that may move an estimate's version while a save of it waits — the version before it, so
          // only saves made from that one follow (code-reviewer №2)
          const movesEst = movesEstimateVersion(item.op);
          const before = movesEst && savesWaiting(outboxRef.current, w, movesEst) ? await estimateBaseNow(movesEst) : null;
          // #5257: an order's op also gets this person's later ops on the same order (a repeat tells its own writes from another's)
          const mine = mineOf(outboxRef.current, w);
          const later = laterOrderOps(item.op, mine.slice(mine.findIndex((x) => x.id === item.id) + 1).map((x) => x.op));
          const sent = await applyOp(sees() ? item.op : withoutGroupCosts(item.op), w.companyId, w.userId, later);
          inFlight.current = null;
          unmark();
          markSending(null);
          sentNow.push(item.id);
          setSendingId(null);
          // the device was wiped while it was sent: the outbox is not this person's any more — never write it back
          if (stale(gen)) return;
          sentAny = true;
          probed = false; // the server answered: a later 500 is again maybe that op's alone
          opPause.current.delete(item.id);
          answered();
          outboxRef.current = outboxRef.current.filter((x) => x.id !== item.id);
          // sent: its records are the server's now, not a dropped one's — but a read already on its way does not have them yet
          const sentT = runTouched.current.get(item.id) ?? item.touched;
          runTouched.current.delete(item.id);
          sentSeq.current += 1;
          movedAt.current = Date.now();
          // a stroke that changed a core record too (the first one on a lead: «На связи») — the server made its own of it: read
          if (!item.now || item.op.k !== "module.op" || !sentT || Object.keys(sentT).length) readFor.current = sentSeq.current;
          const ofModule = item.op.k === "module.op";
          if (sentT || ofModule) sentLog.current.push({ n: sentSeq.current, ...(sentT ? { t: sentT } : {}), ...(ofModule ? { item } : {}) });
          if (sentLog.current.length > 400) sentLog.current = sentLog.current.slice(-200);
          setOutbox(outboxRef.current);
          // #5318: the draft was changed by someone else: what this phone counted is not there — read, then count again. Sent three times in a
          // row at most (two phones never chase each other); it is counted again when the job or the draft is opened
          if (item.op.k === "po.save" && item.op.auto) {
            const id = item.op.auto.jobId;
            const { n, wait } = recountJobs.current.get(id) ?? { n: 0, wait: false };
            if (!sent?.recount) {
              if (!wait) recountJobs.current.delete(id);
            } else if (wait) {
              // another draft of the same job, the same round
            } else if (n < 2) recountJobs.current.set(id, { n: n + 1, wait: true });
            else recountJobs.current.delete(id);
          }
          // #1431: the cloud refused a photo's file — the photo says so (and why); taken — the mark goes
          if (sent?.photo) {
            const marked = markPhoto(dbRef.current, sent.photo.id, sent.photo.failed, new Date().toISOString());
            if (marked !== dbRef.current) {
              dbRef.current = marked;
              setDb(marked);
            }
          }
          // #1538: an expense's receipt the cloud refused — the card says so; taken — the mark goes
          if (sent?.receipt) {
            const marked = markReceipt(dbRef.current, sent.receipt.expenseId, sent.receipt.failed);
            if (marked !== dbRef.current) {
              dbRef.current = marked;
              setDb(marked);
            }
          }
          // #5245: the chosen client is there: he is the one the server knows
          const given = withSentClient(dbRef.current, item.op);
          if (given !== dbRef.current && !stale(gen)) {
            dbRef.current = given;
            setDb(given);
          }
          // #795: the estimate's version on the server now — the estimate on the phone and this person's saves still waiting
          // take it (their own edits are no conflict); after another op on it (a send locks the version) it is read, but only
          // when a save waits
          const estId = sent?.estimate ? sent.estimate.id : movesEst;
          const from = sent?.estimate ? (item.op.k === "estimate.save" ? item.op.base : undefined) : before ?? undefined;
          const base = sent?.estimate ? sent.estimate.base : estId && before ? await estimateBaseAfter(estId, w.userId) : null;
          if (estId && base && !stale(gen)) {
            const rebased = rebaseEstimateSaves(outboxRef.current, w, estId, base, from, item);
            if (rebased !== outboxRef.current) {
              outboxRef.current = rebased;
              setOutbox(outboxRef.current);
            }
            // #5618: sent again from a card — its lines are not on the phone until the estimate is read: the version is not the phone's either
            const known = item.resent === undefined ? withEstimateBase(dbRef.current, estId, base) : dbRef.current;
            if (known !== dbRef.current) {
              dbRef.current = known;
              setDb(known);
            }
          }
          if (!still()) break;
        } catch (e) {
          inFlight.current = null;
          unmark();
          markSending(null);
          setSendingId(null);
          // a send that fails because the account is gone must not put the deleted person's op back (review #231)
          if (stale(gen)) return;
          const msg = e instanceof Error ? e.message : String(e);
          // the server's error that may be this op's alone (500, a timeout) is told by its card «Не отправлено» in our own
          // words — not again as the server's English text in «Ошибка синхронизации» (cloud e2e 114)
          // module_inactive is told by its own card in our words, not as the server's English text (review M5a)
          if (!maybeOpOnly(e) && !isModuleInactive(e) && !isRowConflict(e) && !isTariff(e)) setSyncError(msg);
          // #4722 (#3371 PR-D2; spec 44 §7.0 п.5, #4675): the company plan is not paid (PT402, hint «tariff»). Not a try and not
          // a refusal: every waiting change of the person is parked against the plan row the phone knows (none erased), one card
          // says they wait; what the server takes in an unpaid company (a payment, revoking a link) goes on. A read that shows
          // the company writing again with another plan row sends them in their order (refresh below).
          if (isTariff(e)) {
            const { items: next, parked } = parkTariffOps(outboxRef.current, w, planRowSig(dbRef.current.company?.plan), item.id);
            outboxRef.current = next;
            for (const g of parked) opPause.current.delete(g.id);
            // #4725: the next probe 10 minutes from this refusal (not at the very next read); on open the count starts at 0
            tariffProbeAt.current = Date.now();
            // only the refused one was sent (past its toast, #1266); the others are still in the queue — their «Вернуть» takes
            // them out as before (review of #4722 Ж1)
            deadOps.current.add(item.id);
            setRejected((prev) => tariffRejected(prev, tariffParkedCount(outboxRef.current, w), msg, Date.now(), w));
            setOutbox(outboxRef.current);
            continue;
          }
          // no answer, or the server's «not now» (5xx, 429, an expired sign-in…): not a try — the op stays as it is,
          // the next send waits longer (review #244)
          if (classify(e) !== "refusal") {
            // an op this build does not know is its own trouble, never the server's: it waits (stuck after 10 minutes),
            // the others go past it — two of them in a pass never read as «server unavailable» (review of #910 №2)
            if (isUnknownOp(e)) {
              failedOnce(item, msg);
              failedNow.add(item.id);
              continue;
            }
            if (needsSignIn(e)) void renewSession();
            if (classify(e) === "network") clearFails(item.id);
            // an op already stuck failing again says nothing new about the server (after a restart every stuck op is
            // tried once: two of them must not read as «server unavailable»)
            const wasStuck = !!outboxRef.current.find((x) => x.id === item.id)?.stuck;
            if (maybeOpOnly(e) && wasStuck) {
              failedOnce(item, msg);
              failedNow.add(item.id);
              continue;
            }
            if (!maybeOpOnly(e) || probed) {
              if (maybeOpOnly(e)) failedOnce(item, msg);
              unreachable(e);
              break;
            }
            // maybe this op's alone: it waits (and after 10 minutes is shown as stuck); try the next op without it
            failedOnce(item, msg);
            probed = true;
            failedNow.add(item.id);
            continue;
          }
          // #1633 A2: «no rights» (42501) may mean the person was just removed from the company or given another role: no
          // try is spent until the memberships are read again (a removed person's ops are never dropped by it — they wait
          // for «Убрать»); confirmed since and still here — a «no» like any other
          // #1913: «a group counted from its cost is not yours to price» (42501, hint price_from_cost) is about the group,
          // not the membership: no reread of the memberships for it (handled with the group conflicts below)
          const groupDenied =
            item.op.k === "catalog.groupPrice" && isAccessDenied(e) && (e as { hint?: unknown } | null)?.hint === "price_from_cost";
          if (!groupDenied && isAccessDenied(e) && accessDeniedRef.current && stampRef.current !== undefined) {
            const at = deniedAt.current.get(item.id);
            // the memberships were just read again on such a signal and I am still here: a plain «no» (e2e 118)
            const checked = checkedAtRef.current;
            const fresh = checked != null && Date.now() - checked < MEMBERSHIP_REREAD_MS;
            if (!fresh && (at === undefined || at >= stampRef.current)) {
              if (at === undefined) deniedAt.current.set(item.id, stampRef.current);
              accessDeniedRef.current();
              failedOnce(item, msg);
              failedNow.add(item.id);
              continue;
            }
            // confirmed since: every later refusal of it is a try (not another 5-minute wait each, code-reviewer №1)
            deniedAt.current.set(item.id, -Infinity);
          }
          // the server said «no»: a try; the last one drops it (never because of the network)
          clearFails(item.id);
          // the module is not active on the server (trial over, not paid — founder О2): all its waiting changes leave the
          // sending at once (spec 33 П21.1: never five refusals each), but none is erased — #808, #4298 (spec 85; the founder
          // 18.11, #2169): they wait on the phone, the phone's copy of the module's data stays, one card says they are not on
          // the server yet; a read that shows the module usable again sends them in their order. The core's ops stay.
          if (item.op.k === "module.op" && isModuleInactive(e)) {
            const mod = item.op.module;
            const { items: next, parked } = parkModuleOps(outboxRef.current, mod, w, moduleRowSig(dbRef.current.company?.modules?.[mod]));
            outboxRef.current = next;
            for (const g of parked) {
              opPause.current.delete(g.id);
              // sent once already, past its toast: «Отменить» has nothing to take back — the toast just closes (#1266)
              deadOps.current.add(g.id);
            }
            dropped = true;
            setRejected((prev) => moduleRejected(prev, mod, parkedCount(outboxRef.current, w, mod), msg, Date.now(), w, moduleDef(mod)?.rejectedKey));
            setOutbox(outboxRef.current);
            continue;
          }
          // the module's settings changed by someone else first: this write and the later ones built on it go now, with
          // one card; the truth is read again (review #372 №1: a later write must not overwrite the other change)
          if (item.op.k === "module.saveSettings" && isRowConflict(e)) {
            const mod = item.op.module;
            const { kept, gone } = dropSettingsOps(outboxRef.current, mod, w);
            outboxRef.current = kept;
            for (const g of gone) {
              opPause.current.delete(g.id);
              // their «Отменить» would put back the phone's copy from before them — settings and a version the server
              // does not have (review #374 №2): it does nothing now
              deadOps.current.add(g.id);
            }
            dropped = true;
            refused(item, (prev) => settingsRejected(prev, mod, gone.length, msg, Date.now(), w), gone);
            setOutbox(outboxRef.current);
            // the phone's settings and version of this module are not the server's: no new save until this module is read
            // again — now, not after the whole queue (a live op in it holds the company's reload, review #374 №1)
            void rereadSettings(mod, w?.companyId);
            continue;
          }
          // #5245: a save that changed the client, refused for good (another client there, another version, the client himself) — the later
          // saves counted for him go with it: one card, the phone has the first client again at once
          const hintOf = (e as { hint?: unknown } | null)?.hint;
          if (changesClient(item.op) && (isRowConflict(e) || hintOf === "estimate_client_changed" || item.tries + 1 >= MAX_TRIES)) {
            const left = dropClientSave(outboxRef.current, w, item, dbRef.current);
            for (const g of left.gone) {
              opPause.current.delete(g.id);
              deadOps.current.add(g.id);
            }
            outboxRef.current = left.items;
            dropped = true;
            // gone back to the first client since: that save is the last word and still goes — nothing is lost, no card. Its «Вернуть» would
            // put back the refused client's lines with nothing in the queue: it does nothing now
            if (left.back) deadOps.current.add(left.back);
            else {
              const rej = rejectedOf(left.card, msg, Date.now(), w, hintOf);
              if (rej) refused(left.card, (prev) => keepRejected(prev, rej, Date.now()), left.gone);
              dbRef.current = withFirstClient(dbRef.current, item.op);
              setDb(dbRef.current);
            }
            setOutbox(outboxRef.current);
            continue;
          }
          // an estimate template changed on another phone first (spec 07 §12.7): this save and the later ones of the same
          // template go now (each was built on this one's version), one card, the truth read again
          // #795: another phone saved or sent the estimate first — a retry never helps: the card now (the edits kept on it), not
          // after five tries that hold the queue (code-reviewer №10). PR-2: the same for a client's fields and a client's / lead's people
          if ((item.op.k === "estimate.save" || item.op.k === "customer.update" || item.op.k === "customer.people" || item.op.k === "lead.people" || item.op.k === "job.update" || item.op.k === "job.tags" || item.op.k === "job.category" || item.op.k === "expense.update") && isRowConflict(e) || (item.op.k === "estimate.save" || item.op.k === "trash.put" || item.op.k === "trash.restore") && isTrashRefusal(e) || isParentInTrash(e)) {
            // #5505: a card only when two versions made by hand really differ
            if (item.op.k === "estimate.save" && isRowConflict(e)) {
              // still «being sent»: nobody takes it back or folds into it while the server is asked
              inFlight.current = item.id;
              const theirs = item.op.auto ? null : await estimateOnServer(item.op.id).catch(() => null);
              inFlight.current = null;
              if (stale(gen)) return;
              const saved = item.op.id;
              const how = settleConflict(item.op, theirs, dbRef.current.estimates.find((x) => x.id === saved));
              // the server's version was not read: asked again after a pause, never for ever — the last try is a card
              if (how === "wait" && item.tries + 1 < MAX_TRIES) {
                outboxRef.current = outboxRef.current.map((x) => (x.id === item.id ? { ...x, tries: item.tries + 1, error: msg } : x));
                setOutbox(outboxRef.current);
                opPause.current.set(item.id, Date.now() + backoffMs(item.tries + 1));
                failedNow.add(item.id);
                continue;
              }
              if (how === "retry" && theirs) {
                outboxRef.current = rebaseEstimateSaves(outboxRef.current, w, item.op.id, theirs.base, item.op.base, item);
                setOutbox(outboxRef.current);
                if (!still()) break;
                continue;
              }
              // what is on the screen is not what the server has: nothing goes to the client until it is read
              if (still()) {
                dbRef.current = { ...dbRef.current, estimates: dbRef.current.estimates.map((e) => (e.id === saved ? { ...e, unread: true as const } : e)) };
                setDb(dbRef.current);
              }
              // the drawing is marked as not in the estimate in the same write that takes the save out of the queue: a restart in between finds
              // either the save (refused again) or the mark. It cannot be said (the module is off, no such measurement) — the card, never silence
              const from = item.op.drawing;
              if (how === "behind" && !still()) break; // another company is open: this one's data is not here — asked again when it is
              const mark = how === "behind" && from ? moduleDef(from.module)?.behind?.(dbRef.current, from.id) : null;
              const marked = !!mark && !!from && (valueRef.current?.moduleOp(from.module, { ...mark, now: true }) ?? null) !== null;
              if (how === "drop" || marked) {
                outboxRef.current = outboxRef.current.filter((x) => x.id !== item.id);
                opPause.current.delete(item.id);
                deadOps.current.add(item.id);
                dropped = true;
                setOutbox(outboxRef.current);
                continue;
              }
            }
            const queued = outboxRef.current;
            outboxRef.current = outboxRef.current.filter((x) => x.id !== item.id);
            opPause.current.delete(item.id);
            deadOps.current.add(item.id);
            dropped = true;
            const no = rejectedOf(item, msg, Date.now(), w, (e as { hint?: unknown } | null)?.hint);
            const later = no?.again ? laterOfRecord(queued, item, w) : [];
            for (const g of later) {
              opPause.current.delete(g.id);
              deadOps.current.add(g.id);
            }
            outboxRef.current = outboxRef.current.filter((x) => !later.some((g) => g.id === x.id));
            const rej = no && withLaterOfRecord(no, later);
            const each = trashRefusals(item, msg, Date.now(), w, e);
            if (each.length) refused(item, (prev) => each.reduce<RejectedOp[]>((list, c) => keepRejected(list, c, Date.now()), prev));
            else if (rej) refused(item, (prev) => keepRejected(prev, rej, Date.now()), later);
            setOutbox(outboxRef.current);
            continue;
          }
          // #5318: the order is not a draft any more, or was sent from another phone — the same every time: the card now, with what was typed. What
          // he did with the order after that goes too, in one write (orderOpsGone); nothing new is made from his version until the server's is read
          const orderNo = isOrderSaveRefused(item.op, hintOf) ? rejectReasonOf(hintOf) : undefined;
          const refusedId = item.op.k === "po.save" ? item.op.order.id : item.op.k === "po.unsend" ? item.op.id : undefined;
          const phoneOrder = (dbRef.current.purchaseOrders ?? []).find((x) => x.id === refusedId);
          // #5411: «Вернуть» has no order of its own: the phone's one, when nothing had come of it yet
          const wasOrder = item.op.k === "po.save" ? item.op.order : phoneOrder && { ...phoneOrder, lines: phoneOrder.lines.map((l) => ({ ...l, receivedQty: "0" })) };
          if (refusedId && wasOrder && orderNo) {
            const gone = orderOpsGone(outboxRef.current, item, w);
            for (const g of gone) deadOps.current.add(g.id);
            dbRef.current = withUnreadOrder(dbRef.current, refusedId);
            setDb(dbRef.current);
            const kept = await keepFirst(orderRejected(gone.map((g) => g.op as PoOp), wasOrder, orderNo, msg, Date.now(), item.owner ?? w, item.id));
            // the device was wiped meanwhile: the outbox is not this person's any more
            if (stale(gen)) return;
            // the storage is full: they wait with a pause of their own and are asked again
            if (!kept) {
              failedOnce(item, msg);
              failedNow.add(item.id);
              continue;
            }
            dropped = true;
            gone.forEach((g) => opPause.current.delete(g.id));
            const ids = new Set(gone.map((g) => g.id));
            outboxRef.current = outboxRef.current.filter((x) => !ids.has(x.id));
            setOutbox(outboxRef.current);
            continue;
          }
          // #5243: another client's estimate — a refusal the same every time: the card now, not after five tries
          if ((e as { hint?: unknown } | null)?.hint === "estimate_client_changed") {
            outboxRef.current = outboxRef.current.filter((x) => x.id !== item.id);
            opPause.current.delete(item.id);
            deadOps.current.add(item.id);
            dropped = true;
            const rej = rejectedOf(item, msg, Date.now(), w, "estimate_client_changed");
            if (rej) refused(item, (prev) => keepRejected(prev, rej, Date.now()));
            setOutbox(outboxRef.current);
            continue;
          }
          if (item.op.k === "est.template.save" && isRowConflict(e)) {
            const { kept, gone } = dropTemplateOps(outboxRef.current, item.op.template.id, w);
            outboxRef.current = kept;
            for (const g of gone) {
              opPause.current.delete(g.id);
              deadOps.current.add(g.id);
            }
            dropped = true;
            const rej = templateRejected(item, msg, Date.now(), w);
            refused(item, (prev) => [...freshRejected(prev, Date.now()).filter((x) => x.id !== rej.id), rej], gone);
            setOutbox(outboxRef.current);
            continue;
          }
          // #1913: a group's price changed on another phone first (row_version_conflict): this write and the later ones of
          // the same group go now (each was built on this one's expected price), one card with the price meant; the
          // truth is read again (the screen offers «Поставить $X» against the price the server has now)
          // …and the same for «not yours to price» (42501 price_from_cost: a group counted from its cost): no five tries
          // #1958 (а): an item's cost changed meanwhile (another phone, a price-list upload): the rest of the save is on the
          // server, the cost is not — no five tries (each would be refused the same), one card per item, the truth read again
          // …and «the tax of this item is its supplier's» (22023 hint supplier_tax, #1834): a refusal the same every time
          const supplierTax = (e as { hint?: unknown } | null)?.hint === "supplier_tax";
          if (item.op.k === "catalog.save" && (isRowConflict(e) || supplierTax)) {
            outboxRef.current = outboxRef.current.filter((x) => x.id !== item.id);
            opPause.current.delete(item.id);
            deadOps.current.add(item.id);
            dropped = true;
            refused(item, (prev) => itemCostRejected(freshRejected(prev, Date.now()), item, msg, Date.now(), w, supplierTax ? "price.cost.rejSupplierTax" : undefined));
            setOutbox(outboxRef.current);
            continue;
          }
          if (item.op.k === "catalog.groupPrice" && (isRowConflict(e) || groupDenied)) {
            const { kept, gone } = dropGroupPriceOps(outboxRef.current, item.op.group, w);
            outboxRef.current = kept;
            for (const g of gone) {
              opPause.current.delete(g.id);
              deadOps.current.add(g.id);
            }
            dropped = true;
            refused(item, (prev) => groupPriceRejected(prev, gone, msg, Date.now(), w, groupDenied ? "price.group.rejRights" : undefined), gone);
            setOutbox(outboxRef.current);
            continue;
          }
          // #1834: the supplier's tax changed by another office first (row_version_conflict): this write and the later ones for the
          // same supplier go now, one card; the truth is read again (the supplier and its items with the other rate)
          if (item.op.k === "supplier.tax" && isRowConflict(e)) {
            const { kept, gone } = dropSupplierTaxOps(outboxRef.current, item.op.supplierId, w);
            outboxRef.current = kept;
            for (const g of gone) {
              opPause.current.delete(g.id);
              deadOps.current.add(g.id);
            }
            dropped = true;
            refused(item, (prev) => supplierTaxRejected(prev, gone, msg, Date.now(), w), gone);
            setOutbox(outboxRef.current);
            continue;
          }
          if (item.tries + 1 >= MAX_TRIES) {
            // Will never succeed: drop it and reload the truth from the server. A money change is not dropped
            // silently: it stays as «не записано на сервере» until the person says «Понятно» (docs/specs/23 §3)
            // #2009, #5387: a new expense, lead or client refused takes its waiting edits with it — one card, the record as it was left
            const all = withLaterEdits(outboxRef.current, item, w);
            for (const g of all.gone) {
              opPause.current.delete(g.id);
              deadOps.current.add(g.id);
            }
            outboxRef.current = outboxRef.current.filter((x) => x.id !== item.id && !all.gone.includes(x));
            dropped = true;
            const no = autoRefused(all.item.op, (e as { hint?: unknown } | null)?.hint);
            if (no) autoNo.current.add(no);
            const rej = rejectedOf(all.item, msg, Date.now(), w, (e as { hint?: unknown } | null)?.hint);
            const each = trashRefusals(all.item, msg, Date.now(), w, e);
            if (each.length) refused(all.item, (prev) => each.reduce<RejectedOp[]>((list, c) => keepRejected(list, c, Date.now()), prev), all.gone);
            else if (rej) refused(all.item, (prev) => keepRejected(prev, rej, Date.now()), all.gone);
          } else {
            outboxRef.current = outboxRef.current.map((x) => (x.id === item.id ? { ...x, tries: item.tries + 1, error: msg } : x));
          }
          setOutbox(outboxRef.current);
          break;
        }
      }
    } finally {
      flushing.current = false;
      unmark();
      if (inFlight.current === null) markSending(null);
      sendWaitingPoints();
    }
    // #4367: the ops sent here are off the device before the lock goes (the next window never sends them again); the
    // device refused the write — they stay owed in the mark, the next window drops them (review of #4422 №1)
    let written = await outboxTabs.commit(outboxRef.current);
    if (stale(gen)) return;
    // #5387: no room for the cards of what was just refused: the ops themselves, as nobody sends them (refusedHandover.heldBack)
    const short = written ? [] : outboxRef.current.flatMap((x) => refusedOps.current.get(x.id) ?? []);
    if (short.length) {
      const groups: RefusedGroup[] = [];
      outboxRef.current = outboxRef.current.map((x) => {
        const r = refusedOps.current.get(x.id);
        if (!r) return x;
        const held = holdsShorter(r.item, x) ? heldBack(r.item, r.cards) : x;
        groups.push({ ...r, waits: held });
        return held;
      });
      setOutbox(outboxRef.current);
      written = await outboxTabs.commit(outboxRef.current);
      if (stale(gen)) return;
      // the queue still does not fit (another change made meanwhile): only the refused ones are changed in what the device holds — not longer
      if (!written) {
        await holdOnDevice(groups, () => !stale(gen));
        if (stale(gen)) return;
        // it went past persist.ts: taken in as another window's write, else each refused write would merge and write again without end
        outboxTabs.pull();
        setOutbox((prev) => (outboxRef.current = [...prev])); // the whole queue again, over it
      }
    }
    refusedOps.current.clear();
    // not even that: another window must not send a refused payment or signature again. The rest it may: refused again, and what was typed
    // is nowhere else
    if (written) clearSent();
    else noteSent([...owed, ...sentNow, ...short.flatMap((r) => (onceOnly(r.item) ? [r.item.id, ...r.gone] : r.item.op.k === "estimate.save" ? [] : r.gone))]);
    // a dropped op left the phone ahead of the server: reload the truth
    if (stale(gen) || !still()) return;
    if (dropped) return refresh;
    if (!sentAny || pendingLive()) return;
    // #5509: a stroke of the canvas is a full write of what the phone has — the server adds nothing to it. The whole company (~60
    // requests) is not read again after each: at most once per POLL_MS. Anything else sent since the last read — read now, as before
    const read = reading.current ?? lastRead.current;
    if (readFor.current > read.seq || Date.now() - read.at >= POLL_MS) return refresh;
  }, [setOutbox, setRejected, setDb, keepFirst, refused, refresh, sendWaitingPoints, outboxTabs]);
  // #4367: another window sending now — this round is skipped; the tick (1.5 s) tries again
  // #4557: the round this window runs now (the tick's or anyone's) — `syncNow` waits for it, not skips it
  const flushRun = useRef<Promise<void> | null>(null);
  const flush = useCallback(() => {
    const run = (async () => {
      let reload: (() => Promise<void>) | null | undefined = null;
      await withSendLock(async () => {
        reload = await sendRound();
      });
      if (reload) await (reload as () => Promise<void>)();
    })();
    flushRun.current = run;
    const done = () => {
      if (flushRun.current === run) flushRun.current = null;
    };
    run.then(done, done);
    return run;
  }, [sendRound]);

  // #4557: the pull's «send now» — the same as the network coming back (`back` below), but awaited: a round already on its way
  // (the 1.5 s tick) is waited out first, then what is still mine goes. Not lifted: another web window holding the send lock (it
  // sends them), a change paused after the server's own error (`opPause` — its pause, not the network's)
  const syncNow = useCallback(async () => {
    if (mode !== "cloud") return;
    await flushRun.current?.catch(() => undefined);
    nextTry.current = 0;
    if (mine(outboxRef.current).length) await flush();
  }, [mode, flush]);

  /** a read on its way is enough */
  const refreshSoon = () => {
    if (!reading.current) void refreshRef.current();
  };
  const estimateSendHold = useCallback(
    (id: ID): SendHold => (modeRef.current === "cloud" ? sendHold(dbRef.current, rejectedMine(rejectedRef.current, whoRef.current), mineOf(outboxRef.current, whoRef.current), id) : null),
    [],
  );
  // #4828: the link is made on the server when the «Send» sheet opens (see the type)
  const publishEstimateLink = useCallback(
    (id: ID, seen: ID): Promise<PublishLink> =>
      // #5314: no live link to an estimate whose price waits for a choice (the sheet shows why, in place of the ways to send)
      dbRef.current.estimates.some((e) => e.id === id && unsummed(e)) ? Promise.resolve({ ok: false, reason: "server" }) : publishFlow({
        cloud: mode === "cloud",
        online: () => onlineRef.current,
        localToken: () => {
          const cur = dbRef.current.estimates.find((e) => e.id === id);
          return cur?.token && !cur.linkRevokedAt ? cur.token : newToken();
        },
        // the estimate's own changes go now (not after the «Отменить» window); the other tabs see it at once (outboxTabs)
        release: () => {
          setOutbox((prev) => (outboxRef.current = releaseOpsOf(prev, whoRef.current, id, clientOpsOf(dbRef.current, id))));
          nextTry.current = 0;
          void outboxTabs.commit(outboxRef.current);
        },
        waiting: () => {
          const w = opsAbout(outboxRef.current, whoRef.current, id, clientOpsOf(dbRef.current, id));
          return { count: w.length, stuck: w.some((o) => !!o.stuck) };
        },
        // #5505: the save was refused — the server's version first, or the person's choice
        hold: () => estimateSendHold(id),
        nudge: () => void (estimateSendHold(id) === "unread" ? refreshSoon() : flush()),
        rpc: () => publishEstimateLinkRpc(id, seen),
        now: () => Date.now(),
        sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
        waitMs: PUBLISH_WAIT_MS,
      }),
    [mode, flush, setOutbox, outboxTabs, estimateSendHold],
  );

  // #5330: as publishEstimateLink, but nothing is forced out of the «Undo» window — opening the sheet must not take «Undo»
  // from a signature just drawn: the call waits until the queue has sent it, then asks the server
  const signedCopyLink = useCallback(
    async (doc: SignedDoc, seen: ID): Promise<SignedCopyLink> => {
      const ofEstimate = doc.kind === "estimate";
      const mineNow = () =>
        ofEstimate ? opsAbout(outboxRef.current, whoRef.current, doc.id, clientOpsOf(dbRef.current, doc.id)) : changeOrderOps(outboxRef.current, whoRef.current, doc.id, seen);
      const got = await publishFlow<SignedCopyLink>({
        cloud: mode === "cloud",
        online: () => onlineRef.current,
        // the demo: the link of this phone; an estimate without one gets it here
        localToken: () => {
          if (!ofEstimate) return `demo-${doc.id}`;
          const cur = dbRef.current.estimates.find((e) => e.id === doc.id);
          if (cur?.token && !cur.linkRevokedAt) return cur.token;
          const token = newToken();
          dbRef.current = { ...dbRef.current, estimates: dbRef.current.estimates.map((e) => (e.id === doc.id ? { ...e, token, linkRevokedAt: undefined } : e)) };
          setDb(dbRef.current);
          return token;
        },
        // only the pause after a lost network goes; the ops keep their window
        release: () => {
          nextTry.current = 0;
        },
        waiting: () => {
          const w = mineNow();
          return { count: w.length, stuck: w.some((o) => !!o.stuck) };
        },
        nudge: () => void flush(),
        // the signature was undone while we waited — nothing to ask
        rpc: async () => (signedNow(dbRef.current, doc).signed ? signedCopyLinkRpc(doc, seen) : { ok: false, reason: "unsigned" }),
        now: () => Date.now(),
        sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
        waitMs: PUBLISH_WAIT_MS,
      });
      // `no_service` is publish's own answer — the signed copy's call never gives it
      return settleSignedLink(dbRef.current, doc, seen, mineNow().length, got.ok || got.reason !== "no_service" ? (got as SignedCopyLink) : { ok: false, reason: "server" });
    },
    [mode, flush, setDb],
  );

  useEffect(() => {
    if (mode !== "cloud") return;
    refresh();
    const tick = setInterval(() => {
      if (mine(outboxRef.current).length) flush();
    }, 1500);
    const poll = setInterval(refresh, POLL_MS);
    // the network is back (the browser says so): no waiting out the pause — send now
    const back = () => {
      nextTry.current = 0;
      // #5505: …and what the other devices did meanwhile — after my own changes went (they may read it themselves)
      void (mine(outboxRef.current).length ? flush() : Promise.resolve()).catch(() => undefined).then(freshen);
    };
    const g = globalThis as { addEventListener?: (t: string, f: () => void) => void; removeEventListener?: (t: string, f: () => void) => void };
    g.addEventListener?.("online", back);
    const offActive = onAppActive(back); // the phone: back in the app
    return () => {
      clearInterval(tick);
      clearInterval(poll);
      g.removeEventListener?.("online", back);
      offActive();
    };
  }, [mode, refresh, flush, freshen]);

  /** an undo that runs a plan: the store's value once, then the rest — true; too late — false; nothing to take back —
   *  undefined (the toast just closes) */
  const runnable = useCallback(
    (plan: UndoPlan): GuardedUndo => {
      const undo = markUndo(() => {
        const r = plan(dbRef.current);
        if (r === "dead") return undefined;
        if (r === "done" || r === null) return false;
        if (r.check && !r.check(r.value)) return false;
        dbRef.current = r.value;
        setDb(dbRef.current);
        r.commit();
        return true;
      });
      undoPlans.set(undo, plan);
      return undo;
    },
    [setDb],
  );
  /** «Отменить» of several actions made together (a new client and its name parts, a job and its visit): all of them go
   *  back or none (remark 1 of the director's review of #1244) */
  const undoTogether = useCallback((undos: UndoParts): GuardedUndo => runnable(planTogether(undos)), [runnable]);

  /* ---------- mutations ---------- */
  /** Apply locally; in cloud mode record the op; return undo. */
  const mutate = useCallback(
    (label: string, fn: (d: DB) => DB, op?: Op, how?: { now?: true; /** OwnedItem.resent */ resent?: string }): GuardedUndo => {
      // #4986: another person's deal of a salesman is not his to change — not applied, not queued (the server refuses it,
      // a «0 rows» write would vanish from the queue without a word)
      if (op && opOnForeignDeal(dbRef.current, op)) return NO_UNDO;
      const prev = dbRef.current;
      const next = fn(prev);
      // the director's review of #1244 Б3: the store shows normalizeDB(next) — a record the action writes that the render
      // fills in (a demo client's number, a source) differs from it at once, and «Отменить» sees a conflict and is dead.
      // Every store test runs every action through this check (test/undoOwnStore.test.ts makes one of each kind)
      if (process.env.NODE_ENV === "test") assertNormalized(label, next, modeRef.current);
      dbRef.current = next;
      setDb(next);
      // #1659 (review 25.11): a file «Вернуть» may bring back is never swept while the app runs
      keepTakenBack(prev, next);
      let qid: string | null = null;
      let oid: string | null = null;
      /** a waiting op this one replaced (module.op coalesceKey): «Отменить» puts it back in its place */
      let replaced: OwnedItem | null = null;
      if (modeRef.current === "cloud" && op) {
        oid = uid();
        // an upsert that cannot tell «new» by itself: what it makes is what was not on the phone before (outboxDeps)
        const made = madeOnQueue(op, prev);
        // #5001: the records this mutation changed (ids only) — a read shows them as the phone has them while the op waits
        // a module's op: the core records it changed (the first stroke on a lead moves the lead) — its own data has its own layer
        const touched = touchedBy(prev, op.k === "module.op" ? { ...next, moduleData: prev.moduleData } : next);
        const item: OwnedItem = { id: oid, op, at: new Date().toISOString(), tries: 0, ...(whoRef.current ? { owner: whoRef.current } : {}), ...(made ? { made } : {}), ...(touched ? { touched } : {}), ...(how?.now ? { now: true as const } : {}), ...(how?.resent !== undefined ? { resent: how.resent } : {}), ...(op.k === "estimate.save" ? { marksTried: true as const } : {}) };
        if (touched) runTouched.current.set(oid, touched);
        const at = how?.resent !== undefined ? -1 : coalesceAt(outboxRef.current, op, whoRef.current, sendingNow());
        if (at >= 0) {
          replaced = outboxRef.current[at]!;
          runTouched.current.delete(replaced.id); // folded into this one (its records go on with it), not dropped
          keepTakenBack({ op: replaced.op }, {});
          foldedInto.current.set(replaced.id, oid);
          const queue = foldAt(outboxRef.current, at, item);
          const folded = queue.find((x) => x.id === item.id)!;
          // #5001 (review of shift 66 №5): the folded item holds the records of both — so does its entry for this run
          foldRun(runTouched.current, replaced!.id, oid, folded.touched);
          outboxRef.current = queue;
        } else outboxRef.current = [...outboxRef.current, item];
        setOutbox(outboxRef.current);
      } else if (!onlineRef.current) {
        const photoId = photoIdOf(op);
        // #5571: the same estimate saved again right after — one action in the list, as in the cloud's queue
        const saveOf = op?.k === "estimate.save" ? op.id : undefined;
        if (!saveOf || queueRef.current.at(-1)?.saveOf !== saveOf) {
          qid = uid();
          queueRef.current = [...queueRef.current, { id: qid, label, at: new Date().toISOString(), ...(photoId ? { photoId } : {}), ...(saveOf ? { saveOf } : {}) }];
          const added = queueRef.current.at(-1)!;
          setQueue((q) => [...q, added]);
        }
      }
      let done = false;
      /** the op that carries this action now: its own, or a later one it was folded into (#1265) */
      const carrierId = () => {
        let id = oid;
        while (id && foldedInto.current.has(id)) id = foldedInto.current.get(id)!;
        return id;
      };
      /** a module's op written again from the phone's data `d` (ModuleDef.rebuild); null — it cannot */
      const rebuilt = (item: OwnedItem, d: DB): OwnedItem | null => {
        if (item.op.k !== "module.op") return null;
        const payload = moduleDef(item.op.module)?.rebuild?.({ kind: item.op.kind, payload: item.op.payload }, d);
        return payload ? { ...item, op: { ...item.op, payload } } : null;
      };
      return runnable((cur) => {
        // a second «Отменить» of the same action: nothing more to take back
        if (done) return "done";
        const live = carrierId();
        // dropped by the server (a lost base, the module turned off): nothing to take back, the toast just closes (review
        // #374 №2) — its own op or the one it was folded into (#1266)
        if (oid && (deadOps.current.has(oid) || (live && deadOps.current.has(live)))) return "dead";
        // already on its way to the server or there (sent, being sent): taking it back on the phone only would be undone
        // by the next read — too late (the director's 4th review of #1244)
        // #5571: an estimate's save that went once — the server may have it, its answer lost: too late as well
        const waits = live ? outboxRef.current.find((x) => x.id === live) : undefined;
        if (live && (sendingNow() === live || !waits || waits.tried)) return null;
        // #1193 п.6: only this action's own changes go back — what came after it (another action, the server's copy) stays;
        // all or nothing: when a part of it was changed since, nothing is taken back and its op stays in the queue (the
        // toast says it is too late — never a half undo, the director's review of #1244 Б2)
        const r = undoOwn(prev, next, cur);
        if (!r.ok) return null;
        // folded into a later op (#1265): that op stays and is written again from the phone's whole record after the undo
        // — so it carries every later change folded into it, and none of this one's; its module says how
        // (ModuleDef.rebuild); a module that cannot — too late, as before
        const folded = !!live && live !== oid;
        return {
          value: r.value,
          // asked on the end state (of the whole undoTogether): the carrier must be writable from it
          // #4841: a client or a property this action made and something later stands on stays — too late
          check: (final: DB) => !leavesOrphans(prev, next, final) && (!folded || !!rebuilt(outboxRef.current.find((x) => x.id === carrierId())!, final)),
          commit: () => {
            done = true;
            if (oid) undoneOps.current.add(oid);
            if (qid) setQueue((q) => q.filter((x) => x.id !== qid));
            if (!oid) return;
            // resolved again now: another part of the same «Отменить» (undoTogether) may have put this op back already
            const now = carrierId();
            if (now && now !== oid) {
              // still folded: the carrier written from what the phone holds now — after every part of this «Отменить»
              const carrier = outboxRef.current.find((x) => x.id === now);
              const again = carrier ? rebuilt(carrier, dbRef.current) : null;
              // asked on this very state just before (check): a null now is a bug to see
              if (again) outboxRef.current = outboxRef.current.map((x) => (x.id === now ? again : x));
              else console.error("[undo] a folded op could not be written again after its check");
            } else {
              // the op it replaced comes back in its place — unless that action was taken back already (#1265); back in
              // place, it carries itself again (the director's review of #1279 Б1)
              // #5571: over what the one in the queue stands on now — not the copy from before the fold
              const back = replaced && !undoneOps.current.has(replaced.id) ? unfolded(replaced, outboxRef.current.find((x) => x.id === oid)) : null;
              if (replaced) foldedInto.current.delete(replaced.id);
              outboxRef.current = back ? outboxRef.current.map((x) => (x.id === oid ? back : x)) : outboxRef.current.filter((x) => x.id !== oid);
              // #5001 (second review №3): the one back in its place holds its records again; this one is not a dropped one
              if (oid) runTouched.current.delete(oid);
              if (back?.touched) runTouched.current.set(back.id, back.touched);
            }
            setOutbox(outboxRef.current);
          },
        };
      });
    },
    [runnable, setQueue, setOutbox],
  );

  /**
   * #1913 (the price-key spec, §4.6): one price for the whole price group of `prev` — on the phone at once (every live
   * item of the group: price, placeholder; costs only for who sees them), to the server as one op catalog.groupPrice
   * against what the phone saw (`prev`): someone else changed it first → the server says so (40001), nothing is lost.
   * A group counted from its cost and a person who does not see costs: nothing (the price is not theirs to set — 53-0б).
   */
  const groupPriceWrite = (prev: CatalogItem, v: GroupPriceInput): GuardedUndo => {
    const d0 = dbRef.current;
    const group = priceGroupOf(prev);
    if (!group) return NO_UNDO;
    // only a «yes» is a yes (unknown is no, as the screens: review of PR2 №1); the local data of a demo has no server to refuse
    const seesCosts = sees(d0);
    const inGroup = (x: CatalogItem) => priceGroupOf(x) === group;
    if (!seesCosts && groupPriceLocked(d0.catalog, prev)) return NO_UNDO;
    const placeholder = v.placeholder ?? !!prev.placeholder;
    const cost = seesCosts ? { costCents: v.costCents ?? prev.costCents, vendorTaxBps: v.vendorTaxBps ?? prev.vendorTaxBps, markupBps: v.markupBps ?? prev.markupBps } : {};
    const now = new Date().toISOString();
    const op: Op = {
      k: "catalog.groupPrice", itemId: prev.id, group, priceCents: v.priceCents, placeholder,
      expectedPriceCents: prev.priceCents,
      ...(seesCosts
        ? {
            costCents: cost.costCents ?? null, vendorTaxBps: cost.vendorTaxBps ?? null, markupBps: cost.markupBps ?? null,
            expectedCostCents: prev.costCents ?? null, expectedTaxBps: prev.vendorTaxBps ?? null, expectedMarkupBps: prev.markupBps ?? null,
          }
        : {}),
    };
    return mutate(
      "catalog.groupPrice",
      (d) => ({
        ...d,
        catalog: d.catalog.map((x) => (inGroup(x) ? { ...x, priceCents: v.priceCents, placeholder, ...cost, updatedAt: now, ...(d.me ? { updatedBy: d.me } : {}) } : x)),
      }),
      op,
    );
  };

  const patchVisit = (d: DB, id: ID, fn: (v: Visit) => Visit): DB => ({
    ...d,
    visits: d.visits.map((v) => (v.id === id ? fn(v) : v)),
  });
  const patchItems = (d: DB, visitId: ID, itemIds: ID[], fn: (c: ChecklistItem) => ChecklistItem): DB =>
    patchVisit(d, visitId, (v) => ({ ...v, checklist: v.checklist.map((c) => (itemIds.includes(c.id) ? fn(c) : c)) }));
  const customerOfJob = (d: DB, jobId: ID) => {
    const job = findJob(d, jobId);
    return job?.customerId ?? d.properties.find((p) => p.id === job?.propertyId)?.customerId ?? "";
  };

  /** Payment on an invoice (capped at its balance by the engine). Deposit invoice paid → estimate deposit paid. */
  const recordPayment = (invoiceId: ID, amountCents: number, method: PaymentMethod, reference?: string, fromClient?: boolean, label?: string): Undo => {
    // #4858: the name of an «Other» way goes with the payment and its op; none for a named way (the same rule as the queue's)
    const methodLabel = cleanMethodLabel(method, label);
    const d0 = dbRef.current;
    const inv = d0.invoices.find((i) => i.id === invoiceId);
    if (!inv) return NO_UNDO;
    const amount = acceptPayment(inv, amountCents);
    if (amount <= 0) return NO_UNDO;
    const now = new Date().toISOString();
    // who took it (wave 8): the person recording it; a client paying on /p/ is nobody on the team
    const payment: Payment = { id: uid(), invoiceId, customerId: inv.customerId, amountCents: amount, method, ...(methodLabel ? { methodLabel } : {}), at: goesAt(d0, inv.customerId, now), reference: reference?.trim() || undefined, receivedBy: fromClient ? undefined : d0.me };
    // #5303: the server takes a technician's payment only with his visit of the job
    const visitId = role === "tech" && !fromClient ? techPayVisit(d0, inv)?.id : undefined;
    const job = findJob(d0, inv.jobId);
    const est = inv.kind === "deposit" && job?.estimateId ? d0.estimates.find((e) => e.id === job.estimateId) : undefined;
    const fullyPaid = inv.paidCents + amount >= inv.totalCents;
    return mutate(
      "payment.record",
      (d) => {
        let next = withPayment(d, payment, modeRef.current === "demo");
        // #5303: the money of a visit — all its payments together, as the server gives it (repo.ts visitMoneyOf); the visit goes on
        if (visitId) next = patchVisit(next, visitId, (v) => ({ ...v, payment: { method, ...(methodLabel ? { methodLabel } : {}), amountCents: sumCents([v.payment?.amountCents ?? 0, amount]), at: now } }));
        if (fromClient && !est) {
          next = {
            ...next,
            notices: [
              { id: uid(), kind: "invoice.paid", invoiceId: inv.id, jobId: inv.jobId, customer: d.customers.find((c) => c.id === inv.customerId)?.name ?? "", depositCents: amount, totalCents: amount, at: now },
              ...next.notices,
            ],
          };
        }
        if (est && fullyPaid) {
          next = {
            ...next,
            estimates: next.estimates.map((e) => (e.id === est.id ? { ...e, depositPaidAt: now } : e)),
            notices: [
              { id: uid(), kind: "deposit.paid", estimateId: est.id, invoiceId: inv.id, customer: d.customers.find((c) => c.id === est.customerId)?.name ?? "", depositCents: inv.totalCents, at: now, read: !fromClient },
              ...next.notices,
            ],
          };
        }
        return next;
      },
      // sales take no payment on an invoice (13 §4; the database since #868), but the whole deposit of an estimate — yes
      // (17, T73): it goes through the server's deposit function, which pays the balance it knows. The office keeps
      // payment.record (its reference, a part of the deposit)
      est && fullyPaid && job && role === "sales"
        ? {
            k: "estimate.deposit", id: est.id, opId: uid(), jobId: job.id, invoiceId, paymentId: payment.id, method, customerId: est.customerId, propertyId: est.propertyId,
            title: est.title, totalCents: est.totalCents, depositCents: est.depositCents ?? inv.totalCents, dueDate: companyToday(Date.parse(now)), ...(methodLabel ? { methodLabel } : {}),
          }
        : { k: "payment.record", id: payment.id, invoiceId, customerId: inv.customerId, amountCents: amount, method, reference: payment.reference, ...(methodLabel ? { methodLabel } : {}), ...(visitId ? { visitId } : {}) },
    );
  };

  // what leaves with a discarded op: by kind; money — also when the op itself is money
  const leavingOf = (self: OwnedItem, gone: OwnedItem[]) => {
    const sum = leavingSummary(gone.map((o) => o.op.k));
    return { leaving: gone.length, leavingKinds: sum.kinds, leavingMoney: [self, ...gone].some((o) => isMoneyOp(o, MONEY_KINDS)) };
  };
  // #1633 A2: the ops of a company the server confirmed the person is no longer in do not hold the account deletion (they
  // stay on the phone until «Убрать»); no confirmed answer yet — every one counts, as before
  const activeIds = auth.membershipsFor && auth.membershipsFor === auth.userId ? new Set(auth.memberships.map((m) => m.companyId)) : null;
  const unsentAll = mode === "cloud" ? unsentOf(outbox, who?.userId ?? null, activeIds ? (c) => activeIds.has(c) : undefined) : 0;
  const unsentPhotos = mode === "cloud" ? unsentPhotosOf(outbox, who?.userId ?? null, activeIds ? (c) => activeIds.has(c) : undefined) : 0;
  // (the tests' auth stand-ins have no closedCompanies: an empty list then)
  const closedIds = new Set((auth.closedCompanies ?? []).map((c) => c.companyId));
  const unsentRemoved = mode === "cloud" ? removedUnsent(outbox, who?.userId ?? null, activeIds, closedIds) : [];
  const removedKey = unsentRemoved.map((r) => `${r.companyId}:${r.n}`).join(",");
  const stuckOps: StuckOp[] =
    mode === "cloud"
      ? mineOf(outbox, who)
          .filter((o) => o.stuck)
          .map((o) => ({
            id: o.id,
            kind: o.op.k,
            since: o.failSince ?? o.at,
            waiting: waitingFor(outbox, who, o.id),
            ...leavingOf(o, dependentsOf(outbox, who, o.id, db)),
            sending: sendingId === o.id,
          }))
      : [];
  // «Повторить сейчас»: only its pause goes — it stays «stuck» (and its card stays) until the server takes it
  // (review #259 №2); while it is being sent, nothing to do
  const retryOp = (id: ID) => {
    if (inFlight.current === id) return;
    opPause.current.delete(id);
    nextTry.current = 0;
    void flush();
  };
  const discardOp = (id: ID): boolean => {
    const gone = new Set([id, ...dependentsOf(outboxRef.current, whoRef.current, id, dbRef.current).map((o) => o.id)]);
    const item = outboxRef.current.find((x) => x.id === id);
    // one of them is on its way to the server: it would get there although the card says it will not (review #259 №5)
    // — sent by this window or another (#4367)
    const busy = sendingNow();
    if (busy && gone.has(busy)) return false;
    // #5245: a later return to the first client goes on from him, not from the discarded one; no return — the phone shows him at once, and
    // nothing is saved from the discarded lines until the estimate is read again (offline the read below does not come)
    const left = item && changesClient(item.op) ? dropClientSave(outboxRef.current, whoRef.current, item, dbRef.current) : null;
    outboxRef.current = (left?.items ?? outboxRef.current).filter((x) => !gone.has(x.id));
    if (left && !left.back && item && changesClient(item.op)) {
      dbRef.current = withFirstClient(dbRef.current, item.op);
      setDb(dbRef.current);
    }
    setOutbox(outboxRef.current);
    // #4367: on the device now, not after the render — the window that sends reads it right before each send
    void outboxTabs.commit(outboxRef.current);
    gone.forEach((x) => opPause.current.delete(x));
    // the phone showed the change as done: the server's truth again
    void refresh();
    return true;
  };
  const rejectedOps = mode === "cloud" ? rejectedMine(rejected, who) : [];
  const dismissRejected = (id: ID): Undo => {
    const was = rejected.find((x) => x.id === id);
    setRejected((prev) => prev.filter((x) => x.id !== id));
    dropWaitingCards((c) => c.id === id);
    return markUndo(() => {
      if (!was) return undefined;
      setRejected((prev) => (prev.some((x) => x.id === was.id) ? prev : [...prev, was]));
      // the device may refuse the list: in the queue too, until it is there (#5387)
      const waits = refusedItem(was.id, [was]);
      outboxRef.current = [...outboxRef.current.filter((x) => x.id !== waits.id), waits];
      setOutbox(outboxRef.current);
      return true;
    });
  };
  const unsentInCompany = (companyId: ID) => unsentInOf(outbox, auth.userId ?? null, companyId).length;
  // spec 42 §2.3 (1): the person's changes here go before the switch; never longer than `ms`, never for another owner
  const sendBeforeSwitch = async (ms = 10_000): Promise<number> => {
    const w = whoRef.current;
    if (!w) return 0;
    const end = Date.now() + ms;
    // only while something of mine can go: an op paused after a failure, waiting for a stuck one or inside the pause of
    // the queue does not hold the switch for the whole `ms` (code-review №6); one inside its «Отменить» window is waited
    // for (it goes in a few seconds, and the toast would not outlive the switch)
    const canGo = () => Date.now() >= nextTry.current && liveOf(sendableOf(outboxRef.current, w), w, (o) => (opPause.current.get(o.id) ?? 0) > Date.now()).length > 0;
    while (Date.now() < end && sameOwner(whoRef.current, w) && onlineRef.current && (canGo() || inFlight.current !== null)) {
      void flush();
      await new Promise((r) => setTimeout(r, 250));
    }
    return mineOf(outboxRef.current, w).length;
  };
  // like discardOp: refused while one of them is on its way to the server (it would get there although the card says no)
  const dropUnsentIn = (companyId: ID): boolean => {
    const gone = new Set(unsentInOf(outboxRef.current, auth.userId ?? null, companyId).map((o) => o.id));
    const busy = sendingNow();
    if (busy && gone.has(busy)) return false;
    outboxRef.current = withoutUnsentIn(outboxRef.current, auth.userId ?? null, companyId);
    setOutbox(outboxRef.current);
    void outboxTabs.commit(outboxRef.current);
    gone.forEach((x) => opPause.current.delete(x));
    return true;
  };
  const pendingQueue: QueuedAction[] =
    mode === "cloud" ? mineOf(outbox, who).map((o) => ({ id: o.id, label: o.op.k, at: o.at, ...(o.parked ? { parked: true as const } : {}), ...(o.op.k === "estimate.save" ? { saveOf: o.op.id } : {}) })) : queue;
  const queuedPhotos = useMemo(
    () => (mode === "cloud" ? queuedPhotoIds(mineOf(outbox, who)) : demoQueuePhotoIds(queue)),
    [mode, outbox, who, queue],
  );

  /** wave 6-2: the change and the op are pure (features/comms/contactEvents.ts); a call always has its outcome */
  const touchLead = (id: ID, t: LeadTouch): Undo => {
    const ids = { activityId: uid(), statusId: uid(), at: new Date().toISOString() };
    return mutate("lead.touch", (d) => leadTouchNext(d, id, t, ids), leadTouchOp(dbRef.current, id, t, ids));
  };

  const openContact = (leadId: ID, channel: OpenChannel, extra: { contactId?: ID; body?: string; remind?: boolean } = {}): ID => {
    if (!dbRef.current.leads.some((l) => l.id === leadId)) return "";
    const o: LeadOpen = { id: uid(), leadId, memberId: dbRef.current.me, channel, openedAt: new Date().toISOString(), ...(extra.contactId ? { contactId: contactRowId(dbRef.current, extra.contactId) } : {}), ...(extra.body?.trim() ? { body: extra.body.trim() } : {}), ...(extra.remind ? { remind: true } : {}) };
    mutate("lead.open", (d) => ({ ...d, leadOpens: [...(d.leadOpens ?? []), o] }), { k: "lead.open", id: o.id, leadId, channel, at: o.openedAt, contactId: o.contactId, note: o.body, remind: o.remind });
    return o.id;
  };
  const dropOpen = (openId: ID) => {
    const o = dbRef.current.leadOpens?.find((x) => x.id === openId);
    if (o) mutate("lead.openRemove", (d) => ({ ...d, leadOpens: (d.leadOpens ?? []).filter((x) => x.id !== openId) }), { k: "lead.openRemove", id: openId, leadId: o.leadId });
  };

  // #5646 PR 2: also the confirmation of an opening writes these
  const remindInvoice: StoreCtx["remindInvoice"] = (invoiceId, channel, confirmed) => {
        const inv = dbRef.current.invoices.find((i) => i.id === invoiceId);
        if (!inv) return NO_UNDO;
        const activityId = confirmed?.id ?? uid();
        const at = confirmed?.at ?? new Date().toISOString();
        const said = confirmed ? new Date().toISOString() : undefined;
        return mutate(
          "invoice.remind",
          (d) => ({ ...d, activities: [{ id: activityId, subjectType: "customer", subjectId: inv.customerId, kind: channel, direction: "out", meta: { ...reminderMeta(invoiceId, channel), ...(said ? { confirmed_at: said } : {}) }, at, actorId: d.me }, ...d.activities] }),
          { k: "invoice.remind", activityId, customerId: inv.customerId, invoiceId, channel, at, confirmedAt: said },
        );
      };
  const remindEstimate: StoreCtx["remindEstimate"] = (estimateId, channel, confirmed) => {
        const e = dbRef.current.estimates.find((x) => x.id === estimateId);
        // only a sent one is reminded (a draft is sent, an answered one is not asked again); a tech never sends (#1113)
        if (!e || e.status !== "sent" || role === "tech") return NO_UNDO;
        const activityId = confirmed?.id ?? uid();
        const at = confirmed?.at ?? new Date().toISOString();
        const said = confirmed ? new Date().toISOString() : undefined;
        return mutate(
          "estimate.remind",
          (d) => ({ ...d, activities: [{ id: activityId, subjectType: "customer", subjectId: e.customerId, kind: channel, direction: "out", meta: { estimateId, reminder: "1", ...(said ? { confirmed_at: said } : {}) }, at, actorId: d.me }, ...d.activities] }),
          { k: "estimate.remind", activityId, customerId: e.customerId, estimateId, channel, at, confirmedAt: said },
        );
      };

  /** #1112: the prospect client + property a lead's estimate would get — built, not written (the ids given keep a draft's) */
  const leadProspect = (l: Lead, ids: { customerId: ID; contactId: ID; propertyId: ID }, d: DB) => ({
    customer: { id: ids.customerId, number: modeRef.current === "demo" ? nextClientNumber(d) : undefined, name: l.name, phone: l.phone, email: l.email, sourceId: l.sourceId, balanceCents: 0, status: "prospect", createdAt: new Date().toISOString(), people: clientPeopleFromLead(l, ids.contactId) } as Customer,
    // #4369: the lead's state and ZIP go to the property (S3), as its «City, ST zip» line and its place
    property: { id: ids.propertyId, customerId: ids.customerId, address: l.address ?? "", city: cityLine({ city: l.city, state: l.state, zip: l.zip }), place: { city: l.city, state: l.state, zip: l.zip }, stories: 1 } as Property,
  });

  /**
   * #4841: the lead goes to an existing client — the one the rule links by itself (`leadClientMatch`), or the one the person chose («Это
   * он», `answer.link`); `answer.not` — the clients the person said «no» to («Новый клиент»): none of them. The property: the client's own (the lead's street, else its first), else a new one
   * (the ids given keep the builder's). Built, not written.
   */
  const leadLinkPlan = (d: DB, l: Lead, want?: { customerId?: ID; propertyId?: ID }, answer?: LeadClientAnswer) => {
    const chosen = answer && "link" in answer ? answer.link : undefined;
    const customer = chosen ? d.customers.find((c) => c.id === chosen && !c.mergedIntoId) : leadClientMatch(d, l, answer && "not" in answer ? answer.not : []).customer;
    // a tech cannot change a lead's client (the server refuses it: t12_lead_member_guard, properties_insert is staff only)
    if (!customer || l.customerId || role === "tech") return null;
    const own = clientPropertyFor(d, customer.id, l);
    if (own) return { customer, propertyId: own.id, property: undefined as Property | undefined };
    const propertyId = freshId(d.properties, want?.propertyId);
    const property = { id: propertyId, customerId: customer.id, address: l.address ?? "", city: cityLine({ city: l.city, state: l.state, zip: l.zip }), place: { city: l.city, state: l.state, zip: l.zip }, stories: 1 } as Property;
    return { customer, propertyId, property };
  };

  /**
   * #5331: the lead's OWN client has no property (made without an address), and an estimate or a visit cannot be without one: an empty one
   * is made at that client (`lead.link` again — the server takes the same client), never a second client. `stop` — a tech (properties and a
   * lead's client are the office's). null — not this case: no client yet, his property is there, or the phone does not have him
   */
  const leadOwnClientPlan = (d: DB, l: Lead, want?: { propertyId?: ID }): { customer: Customer; propertyId: ID; property: Property } | "stop" | null => {
    const customer = l.customerId && !leadEstimatePropertyId(d, l) ? d.customers.find((c) => c.id === l.customerId && !c.mergedIntoId) : undefined;
    if (!customer) return null;
    if (role === "tech") return "stop";
    const propertyId = freshId(d.properties, want?.propertyId);
    return { customer, propertyId, property: leadProspect(l, { customerId: customer.id, contactId: "", propertyId }, d).property };
  };

  /** the id asked for a record to be made — never one that is there already (a second card with the id of another client) */
  const freshId = (rows: readonly { id: ID }[], want?: ID): ID => (want && !rows.some((x) => x.id === want) ? want : uid());
  /** #4841: an answer that cannot go on: the client chosen for an estimate / a visit / a win is marked «do not service» (the server refuses),
   *  or is not there any more (merged on another phone) — nothing is written, never a new client in his place */
  const answerStops = (d: DB, answer?: LeadClientAnswer) =>
    !!answer && "link" in answer && (!canServe(d, answer.link) || !d.customers.some((c) => c.id === answer.link && !c.mergedIntoId));

  /** #4841: write the link — `lead.link`, one «Вернуть» (the lead is back without a client, the made property is gone) */
  const writeLeadLink = (l: Lead, plan: NonNullable<ReturnType<typeof leadLinkPlan>>, byHand = false): Undo => {
    const now = new Date().toISOString();
    const language = requestLanguage(l);
    // an archived client the person chose is a client again: a new request has come from it. One op with the link (#5152): refused — he stays archived
    const activate = byHand && plan.customer.status === "archived";
    return mutate(
      "lead.link",
      (d) => ({
        ...d,
        customers: d.customers.map((c) => (c.id === plan.customer.id ? { ...(l.customerId ? c : withRequestLanguage(c, language, now)), ...(activate ? { status: "active" as const, statusReason: undefined } : {}) } : c)),
        properties: plan.property ? [...d.properties, plan.property] : d.properties,
        leads: d.leads.map((x) => (x.id === l.id ? { ...x, customerId: plan.customer.id, propertyId: plan.propertyId, lastActivityAt: now } : x)),
      }),
      {
        k: "lead.link", leadId: l.id, customerId: plan.customer.id, propertyId: plan.propertyId,
        ...(plan.property ? { newProperty: { address: l.address ?? "", city: l.city, state: l.state, zip: l.zip } } : {}),
        ...(byHand ? { byHand: true } : {}),
        ...(activate ? { activate: true } : {}),
      },
    );
  };

  /** #4841 «Тот же клиент»: a lead without a client goes to the chosen one (the card's button); the same link as the automatic one */
  const linkLeadToClient = (leadId: ID, customerId: ID, byRule = false): Undo => {
    const d0 = dbRef.current;
    const l = d0.leads.find((x) => x.id === leadId);
    if (!l) return NO_UNDO;
    const plan = leadLinkPlan(d0, l, undefined, { link: customerId });
    return plan ? writeLeadLink(l, plan, !byRule) : NO_UNDO;
  };

  const moveLeadClient = (leadId: ID, to: LeadMoveTo): Undo => {
    const d0 = dbRef.current;
    const l = d0.leads.find((x) => x.id === leadId);
    // only the office and sales (the server: app.is_staff); a lead without a client is linked, not moved
    if (!l?.customerId || role === "tech" || leadMoveBlock(d0, l, to)) return NO_UNDO;
    const chosen = to && to !== "new" ? d0.customers.find((c) => c.id === to.customerId && !c.mergedIntoId) : undefined;
    if (to && to !== "new" && (!chosen || chosen.id === l.customerId)) return NO_UNDO;
    const own = chosen ? clientPropertyFor(d0, chosen.id, l) : undefined;
    const ids = { customerId: chosen?.id ?? uid(), contactId: uid(), propertyId: own?.id ?? uid() };
    const made = leadProspect(l, ids, d0);
    const plan: LeadMovePlan = to ? { customerId: ids.customerId, propertyId: ids.propertyId, ...(to === "new" ? { customer: made.customer } : {}), ...(own ? {} : { property: made.property }) } : {};
    const at = { activityId: uid(), at: new Date().toISOString() };
    return mutate("lead.move", (d) => leadMoveNext(d, l.id, plan, at), {
      k: "lead.move", leadId: l.id, moveId: uid(), fromCustomerId: l.customerId,
      ...(to ? { toCustomerId: ids.customerId, propertyId: ids.propertyId } : {}),
      ...(plan.property ? { newProperty: { address: l.address ?? "", city: l.city, state: l.state, zip: l.zip } } : {}),
      ...(plan.customer ? { newClient: true } : {}),
    });
  };

  /**
   * #1112: where a lead's estimate goes, WITHOUT writing anything — the builder opens on it; the client is made only when
   * the estimate is saved (leadTarget, one «Вернуть» for both). The lead has a client: its ids. None yet: the prospect
   * it would get (`pending`), with the ids given (a draft's) or new ones.
   */
  const leadPlan = (leadId: ID, want?: { customerId?: ID; propertyId?: ID }, answer?: LeadClientAnswer): LeadEstimatePlan | null => {
    const d0 = dbRef.current;
    const l = d0.leads.find((x) => x.id === leadId);
    if (!l) return null;
    if (l.customerId) {
      const propertyId = leadEstimatePropertyId(d0, l);
      if (propertyId) return { pending: false, customerId: l.customerId, propertyId };
    }
    const own = leadOwnClientPlan(d0, l, want);
    if (own === "stop") return null;
    if (own) return { pending: true, customerId: own.customer.id, propertyId: own.propertyId, customer: own.customer, property: own.property };
    // #4841: an existing client (the rule's or the person's choice) — no new prospect
    const link = leadLinkPlan(d0, l, want, answer);
    if (link) return link.property ? { pending: true, customerId: link.customer.id, propertyId: link.propertyId, customer: link.customer, property: link.property } : { pending: false, customerId: link.customer.id, propertyId: link.propertyId };
    const ids = { customerId: freshId(d0.customers, want?.customerId), contactId: uid(), propertyId: freshId(d0.properties, want?.propertyId) };
    return { pending: true, customerId: ids.customerId, propertyId: ids.propertyId, ...leadProspect(l, ids, d0) };
  };

  /** The lead's client and property; makes a prospect client + property the first time (S3) — with the ids given (#1112: the builder's). */
  const leadTarget = (leadId: ID, want?: { customerId?: ID; propertyId?: ID }, answer?: LeadClientAnswer): { customerId: ID; propertyId: ID; undo: Undo } | null => {
    const d0 = dbRef.current;
    const l = d0.leads.find((x) => x.id === leadId);
    if (!l) return null;
    if (l.customerId) {
      const propertyId = leadEstimatePropertyId(d0, l);
      if (propertyId) return { customerId: l.customerId, propertyId, undo: NO_UNDO };
    }
    const own = leadOwnClientPlan(d0, l, want);
    if (own === "stop") return null;
    if (own) return { customerId: own.customer.id, propertyId: own.propertyId, undo: writeLeadLink(l, own) };
    if (answerStops(d0, answer)) return null;
    // #4841: an existing client (the rule's or the person's choice) — the lead goes to it (one «Вернуть»), no second client
    const link = leadLinkPlan(d0, l, want, answer);
    if (link) return { customerId: link.customer.id, propertyId: link.propertyId, undo: writeLeadLink(l, link, !!answer && "link" in answer) };
    const ids = { customerId: freshId(d0.customers, want?.customerId), contactId: uid(), propertyId: freshId(d0.properties, want?.propertyId) };
    const now = new Date().toISOString();
    const undo = mutate(
      "lead.prospect",
      (d) => {
        const made = leadProspect(l, ids, d);
        return {
          ...d,
          // the lead's people become the client's (S3; the server moves them the same way, app.move_lead_people)
          customers: [...d.customers, made.customer],
          properties: [...d.properties, made.property],
          leads: d.leads.map((x) => (x.id === leadId ? { ...x, customerId: ids.customerId, propertyId: ids.propertyId, lastActivityAt: now } : x)),
        };
      },
      { k: "lead.prospect", leadId, ...ids, language: requestLanguage(l), name: l.name, phone: l.phone, email: l.email, sourceId: l.sourceId, address: l.address ?? "", city: l.city, state: l.state, zip: l.zip },
    );
    return { customerId: ids.customerId, propertyId: ids.propertyId, undo };
  };

  /** all people of a client in one save (one RPC on the server) */
  const saveCustomerPeople = (id: ID, people: Person[], base0?: Person[] | null): Undo => {
    const clean = cleanPeople(people, uid);
    // #795 PR-2: the list it was made from — a list the server gave only (peopleBaseOf), else no check
    const base = base0 === null ? undefined : peopleBaseOf(base0 ?? dbRef.current.customers.find((c) => c.id === id)?.people);
    const main = clean[0];
    const phone = main?.phones.find((p) => p.primary)?.number ?? main?.phones[0]?.number ?? "";
    const email = main?.emails.find((e) => e.primary)?.address ?? main?.emails[0]?.address;
    const at = new Date().toISOString();
    return mutate(
      "customer.people",
      (d) => ({ ...d, customers: d.customers.map((c) => (c.id === id ? { ...c, people: withLanguageSource(clientPeople(c), clean, at), phone, email } : c)) }),
      { k: "customer.people", id, people: clean, ...(base ? { base } : {}) },
    );
  };

  /** a lead's people for its new client: the main person is the client's main contact (the server merges them, same id) */
  const clientPeopleFromLead = (l: Lead, contactId: ID): Person[] => cleanPeople(leadPeopleOf(l), uid).map((p, i) => (i === 0 ? { ...p, id: contactId, language: requestLanguage(l) } : p));

  /** a plain field change on a lead (same path as "edit lead") */
  const patchLead = (id: ID, patch: LeadPatch): Undo => {
    const l0 = dbRef.current.leads.find((x) => x.id === id);
    return mutate(
      "lead.update",
      (d) => ({ ...d, leads: d.leads.map((x) => (x.id === id ? { ...x, ...patch, lastActivityAt: new Date().toISOString() } : x)) }),
      { k: "lead.update", id, cols: leadCols(patch, l0), ...(l0 ? { was: leadWas(patch, l0) } : {}) },
    );
  };

  mutateRef.current = mutate;
  const addPhotoFn = (visitId: ID, kind: Photo["kind"], photo?: string | PickedPhoto): Undo => {
    const id = uid();
    const v = dbRef.current.visits.find((x) => x.id === visitId);
    const at = new Date().toISOString();
    // #1558: a photo not made anew yet stays here with its original (shown on its tile); only its row goes to the cloud
    const prep = photo && typeof photo === "object" && "preparing" in photo ? photo.preparing : null;
    const uri = typeof photo === "string" ? photo : photo && "uri" in photo ? photo.uri : undefined;
    const small = photo && typeof photo === "object" && "small" in photo && photo.small ? { small: true as const } : {};
    const kept: Photo = prep ? { id, kind, uri: prep.uri, upload: { failed: "preparing", at }, prep: firstTry(prep, at) } : { id, kind, uri, ...small };
    return mutate(
      "photo.add",
      (d) => patchVisit(d, visitId, (x) => ({ ...x, photos: [...x.photos, kept] })),
      v ? { k: "photo.add", id, visitId, jobId: v.jobId, stage: kind, uri, at } : undefined,
    );
  };
  /**
   * a checklist change: locally at once; to the server one row's op — or, on a server before the checklist migration
   * (db.checklistLegacy), the old whole list (rule 16). `legacy: false` — nothing the old server could keep.
   */
  const chkMutate = (label: string, visitId: ID, fn: (d: DB) => DB, op: Op, legacy = true): Undo => {
    if (!dbRef.current.checklistLegacy) return mutate(label, fn, op);
    const list = fn(dbRef.current).visits.find((v) => v.id === visitId)?.checklist ?? [];
    return mutate(label, fn, legacy ? { k: "visit.checklist", visitId, checklist: list.map((c) => ({ id: c.id, label: c.label, done: c.done })) } : undefined);
  };
  const visitOf = (visitId: ID) => dbRef.current.visits.find((x) => x.id === visitId);
  /** nothing to take back: the toast just closes */
  const noop = NO_UNDO;
  /** spec 37: an order on the phone and in the queue (header, lines, the lines taken out) */
  const putOrder = (o0: PurchaseOrder, removedLineIds: ID[], auto?: { jobId: ID; after?: DraftChange["after"] }, send?: true): Undo => {
    // the server moves row_version by one per save (a new order: the insert, then the update → 2) — mirrored here so a
    // marking after it is not refused as stale (po_receive p_row_version); unknown stays unknown
    const prev = (dbRef.current.purchaseOrders ?? []).find((x) => x.id === o0.id);
    const o: PurchaseOrder = prev ? (prev.rowVersion !== undefined ? { ...o0, rowVersion: isUnreadOrder(prev) ? prev.rowVersion : prev.rowVersion + 1 } : o0) : { ...o0, rowVersion: 2 };
    return mutate(
      "po.save",
      (d) => {
        const list = d.purchaseOrders ?? [];
        return { ...d, purchaseOrders: list.some((x) => x.id === o.id) ? list.map((x) => (x.id === o.id ? o : x)) : [o, ...list] };
      },
      {
        k: "po.save", order: o, removedLineIds, ...(send ? { send } : prev?.status === "sent" && o.status !== "draft" ? { of: "sent" as const } : {}),
        // #5318: the app's own change of a draft — only what it changed, only over what it was counted from
        ...(auto && prev ? { auto: draftChangeOf(auto.jobId, prev, o, auto.after) } : {}),
      },
    );
  };
  /** #5318: the form he saved is not written here: the card says so, nothing goes to the queue */
  const refuseOrder = (was: PurchaseOrder, op: PoOp, reason: RejectReason) => {
    const rej = orderRejected([op], was, reason, reason, Date.now(), whoRef.current ?? undefined, "form");
    setRejected((list) => keepRejected(list, rej, Date.now()));
  };
  /** …the phone's order is the one the server refused and the server's is not read yet (isUnreadOrder): what he did with it goes to the card of that
   *  refusal, for its reason. Only a form takes the place of the form there: «send» and a cancel have none of their own */
  const refuseUnread = (was: PurchaseOrder, op: PoOp) => {
    const who = whoRef.current;
    const cardIn = (list: readonly RejectedOp[]) => orderCardOf(rejectedMine(list, who).filter((r) => !who || sameOwner(r.owner ?? null, who)), was.id);
    setRejected((list) => {
      const card = cardIn(list);
      const rej = orderRejected([op], was, card?.reason ?? (was.status === "draft" ? "po_sent" : "po_sent_twice"), "unread", Date.now(), who ?? undefined, "unread");
      const { orderEdit, ...rest } = rej;
      const noForm = op.k === "po.save" && op.send && card?.orderEdit;
      return keepRejected(list, { ...rest, ...(orderEdit && !noForm ? { orderEdit } : {}), ...(card ? { id: card.id } : {}) }, Date.now());
    });
  };
  /** #5318: how the job's order is counted on this phone */
  const planOptions = () => {
    const d = dbRef.current;
    // #2227: the order's words in the supplier's language (en, rule 7); the variant property's word from its module
    const en = tFor("en");
    return {
      withCosts: keepCosts(d),
      newId: uid,
      words: {
        variantNotSet: (w: string) => en("po.variantNotSet", { what: w }),
        variantSkuNotSet: (w: string) => en("po.variantSkuNotSet", { what: w }),
        attrWord: (attr: string) => variantWordOf(d, attr, (k) => en(k)),
      },
    };
  };
  /** what a job's needs are counted from, everywhere the same (#5314): the estimate with what was chosen after it was written, and the modules' lines by it */
  const needOf = (jobId: ID): [DB, ID, ReturnType<typeof modulePurchaseLines>] => {
    const d = withPurchaseEstimate(dbRef.current, jobId);
    return [d, jobId, modulePurchaseLines(d, jobId)];
  };
  const orderPlan = (jobId: ID, how: Pick<PlanOptions, "noNew" | "move"> = {}): JobOrderPlan => planJobOrders(...needOf(jobId), { ...planOptions(), ...how });
  /** the plan on the phone and to the server: new drafts, then the ones there are (the cancelled last) */
  const applyPlan = (jobId: ID, plan: JobOrderPlan): { made: ID[]; undos: Undo[] } => {
    const d0 = dbRef.current;
    const job = d0.jobs.find((j) => j.id === jobId);
    const addr = job ? d0.properties.find((x) => x.id === job.propertyId) : undefined;
    const made: ID[] = [];
    const undos: Undo[] = [];
    for (const g of plan.make) {
      const o: PurchaseOrder = {
        id: uid(), status: "draft", revision: 0, fulfillment: "delivery", printPrices: false, taxRatePpm: DEFAULT_PO_TAX_PPM, createdAt: draftMadeAt(job, new Date()), jobId,
        ...(g.supplierId ? { supplierId: g.supplierId } : {}),
        ...(addr ? { deliverTo: [addr.address, addr.city].filter(Boolean).join(", ") } : {}),
        lines: g.lines.map((l, i) => ({ ...l, id: uid(), position: i })),
      };
      made.push(o.id);
      undos.push(putOrder(o, []));
    }
    for (const c of plan.change) undos.push(putOrder(c.order, c.removed, { jobId, after: c.after }));
    return { made, undos };
  };
  const draftsRefused = (jobId: ID): DraftsRefusal | null => {
    const d = dbRef.current;
    if (!canEditOrders(role)) return "role";
    if (d.purchaseOrdersLegacy) return "old_server";
    if (purchaseClosed(d, d.jobs.find((j) => j.id === jobId))) return "job_closed";
    if (!needsKnown(d, jobId) || !modulePurchaseKnown(d, jobId, modeRef.current === "cloud")) return "need_unknown";
    // #5314: something in the drawing is not chosen — no order (the screens say what and lead to the choice)
    return modulePurchaseHold(d, jobId) ? "not_chosen" : null;
  };
  const syncJobDrafts: StoreCtx["syncJobDrafts"] = (jobId) => {
    const no = draftsRefused(jobId);
    if (no) return { ok: false, reason: no };
    const plan = orderPlan(jobId, { noNew: true });
    const { undos } = applyPlan(jobId, plan);
    return { ok: true, updated: plan.change.length, gone: plan.gone, unreadable: plan.unreadable, undo: undos.length ? undoTogether(undos) : noop };
  };
  // the read that follows a change the server's draft was not ready for counts the job's drafts again (refresh)
  useEffect(() => {
    if (!readAgain.current) return;
    readAgain.current = false;
    for (const [id, x] of [...recountJobs.current].filter(([, y]) => y.wait)) {
      x.wait = false;
      syncJobDrafts(id);
    }
    // on the read's own data (dbRef is the render's)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db]);
  /** a decision about a material of the job on the phone and to the server */
  const writeDecision = (jobId: ID, r: Decided): { ok: false; reason: DecideRefusal } | { ok: true; undo: Undo } => {
    if (!r.ok) return r;
    const { save, gone, part } = r;
    // nothing was decided and nothing is: as asked already
    if (!save && !gone.length) return { ok: true, undo: noop };
    const out = new Set(gone.map((m) => m.id));
    const undo = mutate("job.material", (d) => {
      const list = (d.jobMaterials ?? []).filter((m) => !out.has(m.id));
      if (!save) return { ...d, jobMaterials: list };
      return { ...d, jobMaterials: list.some((m) => m.id === save.id) ? list.map((m) => (m.id === save.id ? save : m)) : [...list, save] };
    }, { k: "job.material", jobId, ...(save ? { save } : {}), gone, ...(part ? { part } : {}) });
    return { ok: true, undo };
  };
  /** an order's lines without the runs and the pieces of what is not all ordered here (a person made the number less) */
  const honest = (o: PurchaseOrder) => (o.jobId ? honestNotes(...needOf(o.jobId), o.lines, planOptions().words) : o.lines);
  /** …and the open drafts follow it at once (one undo for both) */
  const decideMaterial = (jobId: ID, make: (need: ReturnType<typeof needOf>) => Decided): { ok: false; reason: "role" | "old_server" | DecideRefusal } | { ok: true; undo: Undo } => {
    const d0 = dbRef.current;
    if (!canEditOrders(role)) return { ok: false, reason: "role" };
    if (d0.purchaseOrdersLegacy || d0.jobMaterialsLegacy) return { ok: false, reason: "old_server" };
    const r = writeDecision(jobId, make(needOf(jobId)));
    if (!r.ok || draftsRefused(jobId)) return r;
    const { undos } = applyPlan(jobId, orderPlan(jobId, { noNew: true }));
    return undos.length ? { ok: true, undo: undoTogether([r.undo, ...undos]) } : r;
  };
  /**
   * spec 36: change several price-list items at once (a supplier's tax or its new name) — each a catalog.save with its
   * cost change and the phone's history row; «Отменить» takes them all back from the phone and the queue, or none
   * (#1244 Б1).
   */
  const saveItemsBoth = (pairs: { prev: CatalogItem; next: CatalogItem }[]): GuardedUndo => {
    if (!pairs.length) return noop;
    const go = (from: CatalogItem, to: CatalogItem, at: string) => {
      const hist = !sees() ? null : localHistoryEntry(from, to, uid(), at);
      return mutate(
        "catalog.save",
        (d) => ({ ...d, catalog: d.catalog.map((c) => (c.id === to.id ? to : c)), ...(hist ? { costHistory: [hist, ...(d.costHistory ?? [])] } : {}) }),
        { k: "catalog.save", item: to, costs: catalogCostChange(from, to), ...withCostsSeen(from, catalogCostChange(from, to)), ...withFields(from, to) },
      );
    };
    const at = new Date().toISOString();
    // «Отменить» takes back the store's own changes, all or none (the director's 4th review of #1244 Б1): a reverse op
    // wrote each item whole from before and could put back over a price the server brought meanwhile; the ops are still
    // in the queue while the toast is up (SEND_AFTER_MS is longer than it)
    return undoTogether(pairs.map(({ prev, next }) => go(prev, next, at)));
  };
  const checkItemFn = (visitId: ID, itemId: ID, done: boolean): Undo => {
    const v = visitOf(visitId);
    const item = v?.checklist.find((c) => c.id === itemId);
    // a photo item is done by its photo, not by a tick; the server would refuse what the role may not (it holds the queue)
    if (!v || !item || itemKind(item) === "photo" || !canTick(role, v, done)) return noop;
    const at = new Date().toISOString();
    const me = dbRef.current.me;
    return chkMutate(
      "check.toggle",
      visitId,
      (d) => patchItems(d, visitId, [itemId], (c) => (done ? { ...c, done: true, doneBy: me, doneAt: at, na: undefined } : { ...c, done: false, doneBy: undefined, doneAt: undefined })),
      { k: "chk.item.set", visitId, itemIds: [itemId], done, at },
    );
  };
  const addVisitItemFn = (visitId: ID, label: string, required: boolean, kind: ChecklistItemKind = "check"): Undo => {
    const v = visitOf(visitId);
    const text = cleanText(label);
    if (!v || !text || !canAddItem(role, v, required) || v.checklist.length >= 200) return noop;
    const id = uid();
    const position = Math.max(-1, ...v.checklist.map((c, i) => c.position ?? i)) + 1;
    const item: ChecklistItem = { id, label: text, done: false, kind, required, addedBy: dbRef.current.me, position };
    return chkMutate("check.add", visitId, (d) => patchVisit(d, visitId, (x) => ({ ...x, checklist: [...x.checklist, item] })), {
      k: "chk.item.add", item: { id, visitId, position, label: text, kind, required },
    });
  };

  /**
   * The snapshot of the company's templates for a new visit (S4, S9; docs/specs/08 §5, §11.7 №7): items and the photo
   * minimums of their templates. Only the office makes it (a tech does not book; the server would refuse the items).
   */
  const snapshotFor = (kind: ChecklistVisitKind, services: ID[]): { items: ChecklistItem[]; mins?: { before?: number; after?: number } } => {
    const d0 = dbRef.current;
    if (!canEditTemplates(role)) return { items: [] };
    // a module switched off puts nothing into a new visit (#607 review)
    const templates = templatesOfActiveModules(d0.checklistTemplates ?? [], (k) => moduleActive(d0.company, k));
    // 200 items per visit is the server's limit (54000): more would be refused and hold the queue
    const items = checklistFor({ kind, catalogItemIds: services }, templates, () => uid()).slice(0, 200).map((c) => ({ ...c, addedBy: d0.me }));
    return { items, mins: snapshotPhotoMins(items, templates) };
  };
  /** the snapshot's ops after the op that makes the visit: each item waits for the visit (outboxDeps refs) */
  const snapshotOps = (visitId: ID, snap: { items: ChecklistItem[]; mins?: { before?: number; after?: number } }): Undo => {
    if (snap.items.length === 0) return noop;
    const same = (d: DB) => d;
    if (dbRef.current.checklistLegacy) {
      // an old server: the list goes as the old whole array; the minimums stay on the phone
      return mutate("check.snapshot", same, { k: "visit.checklist", visitId, checklist: snap.items.map((c) => ({ id: c.id, label: c.label, done: false })) });
    }
    const undos = snap.items.map((c) =>
      mutate("check.add", same, {
        k: "chk.item.add",
        item: { id: c.id, visitId, position: c.position ?? 0, label: c.label, kind: itemKind(c), required: c.required ?? true, ...(c.hint ? { hint: c.hint } : {}), ...(c.templateId ? { templateId: c.templateId, templateName: c.templateName } : {}) },
      }),
    );
    if (snap.mins) undos.push(mutate("check.mins", same, { k: "chk.visit.mins", visitId, before: snap.mins.before ?? null, after: snap.mins.after ?? null }));
    return undoTogether(undos);
  };

  // #2478: copyRejectedEstimate calls the store's own saveEstimate (the value below)
  const valueRef = useRef<StoreCtx | null>(null);
  const value = useMemo<StoreCtx>(
    () => ({
      db,
      mode,
      companyName: company?.companyName ?? null,
      role,
      setRole,
      availableRoles,
      online: linkUp,
      queueMovedAt: movedAt.current,
      link: !online ? "offline" : mode === "cloud" ? link : "ok",
      queue: pendingQueue,
      unsentAll,
      queuedPhotos,
      unsentPhotos,
      notSavedOnDevice,
      syncError,
      stuckOps,
      retryOp,
      discardOp,
      rejectedOps,
      dismissRejected,
      copyRejectedEstimate: (rid) => {
        const rec = rejectedOps.find((x) => x.id === rid);
        const store = valueRef.current;
        if (!rec?.estimateEdit || !store) return null;
        // #5152: the client or the address of the edits may not be on the server (a refused link of a lead) — where the copy goes instead
        const moves = copyMoves(rec);
        const place = moves ? copyPlaceOf(dbRef.current, rec.estimateEdit) : rec.estimateEdit;
        if (!place) return null;
        const copy = copyOfRejectedEstimate({ ...rec.estimateEdit, costs: sees() ? rec.estimateEdit.costs : undefined, customerId: place.customerId, propertyId: place.propertyId }, uid, companyTax(dbRef.current.company));
        // #5245: another client — the tax and the Terms by the rule of the editor when the client is changed there
        if (moves) {
          const leadId = rec.estimateEdit.leadId;
          copy.doc = exemptDoc(copy.doc, dbRef.current.customers.find((c) => c.id === place.customerId)?.taxExempt);
          if (copy.doc.terms !== undefined && place.customerId !== rec.estimateEdit.customerId)
            copy.doc = { ...copy.doc, terms: termsOnClientChange(dbRef.current, copy.doc.terms, { customerId: rec.estimateEdit.customerId, leadId }, { customerId: place.customerId, leadId }) };
        }
        const estimateId = uid();
        const saved = store.saveEstimate({ id: estimateId, ...copy });
        // not made (no right here): the card stays, it is the only place the edits are
        if (!dbRef.current.estimates.some((e) => e.id === estimateId)) return null;
        const gone = dismissRejected(rid);
        return { estimateId, undo: undoTogether([saved, gone]) };
      },
      resendAfterTrash: (rid) => {
        const rec = rejectedOps.find((x) => x.id === rid);
        const store = valueRef.current;
        // a second press before the render: sent already. With the time: the same record refused again is a card of the same id
        const taken = `${rid}@${rec?.at}`;
        if (!rec?.again || !store || takenCards.current.has(taken)) return false;
        const { parent, op, rest = [] } = rec.again;
        const chain = trashChain(dbRef.current, parent);
        if (!chain) return false;
        for (const id of chain) if (store.restoreTrash(id) !== "back") return false;
        // what it makes comes with the read after it, as a restored record of another phone
        takenCards.current.add(taken);
        for (const x of [op, ...rest]) mutate("trash.resend", (d) => ({ ...d }), x, { resent: taken });
        dismissRejected(rid);
        return true;
      },
      watchEstimate,
      takeRejectedEstimate: (rid, seen) => {
        // a second press before the render: the card is taken already
        const rec = takenCards.current.has(rid) ? undefined : rejectedOps.find((x) => x.id === rid);
        const store = valueRef.current;
        const e = dbRef.current.estimates.find((x) => rec?.href === `/estimate/${x.id}`);
        const edit = rec?.estimateEdit;
        if (!edit || rec.reason !== "estimate_changed_meanwhile" || !store || e?.status !== "draft") return null;
        if (e.serverVersion?.versionId !== seen.versionId || e.serverVersion.rowVersion !== seen.rowVersion) return null;
        const costs = (sees() && edit.costs) || {};
        const doc = { ...edit.doc, options: edit.doc.options.map((o) => ({ ...o, lines: o.lines.map((l) => (costs[l.id] !== undefined ? { ...l, unitCostCents: costs[l.id] } : l)) })) };
        // the client stays the one the estimate has now; the server compares the version again
        const saved = store.saveEstimate({ id: e.id, customerId: e.customerId, propertyId: e.propertyId, title: edit.title, doc, ...(e.leadId ? { leadId: e.leadId } : {}), base: seen });
        if (saved === NO_UNDO) return null;
        takenCards.current.add(rid);
        const undo = undoTogether([saved, dismissRejected(rid)]);
        return markUndo(() => {
          const r = undo();
          if (r !== false) takenCards.current.delete(rid);
          return r;
        });
      },
      resaveRejectedClient: (rid) => {
        const rec = rejectedOps.find((x) => x.id === rid);
        const store = valueRef.current;
        const customerId = /^\/client\/(.+)$/.exec(rec?.href ?? "")?.[1];
        if (!rec?.clientEdit || rec.reason !== "client_changed_meanwhile" || !store || !customerId) return null;
        const edit = rec.clientEdit;
        if (!resaveClientOp(dbRef.current, customerId, edit)) return null;
        // the store's own writes: `was` / `base` taken from the client the phone has now — the server's (resaveClientOp)
        const saved = edit.k === "fields" ? store.updateCustomer(customerId, edit.patch) : saveCustomerPeople(customerId, edit.people);
        return undoTogether([saved, dismissRejected(rid)]);
      },
      unsentIn: unsentInCompany,
      dropUnsentIn,
      unsentRemoved,
      companyLoaded: mode !== "cloud" || !!db.company,
      serverRead: mode !== "cloud" || readKey === cacheKey,
      recountRefused: (id) => autoNo.current.has(autoKey(id, dbRef.current.estimates.find((e) => e.id === id)?.serverVersion)),
      sendBeforeSwitch,
      refresh,
      syncNow,
      publishEstimateLink,
      estimateSendHold,
      signedCopyLink,
      loading,
      setOnline: (v) => {
        setOnlineState(v);
        onlineRef.current = v;
        let sent = 0;
        if (v) {
          sent = pendingQueue.length;
          if (mode === "cloud") flush();
          else setQueue([]);
        }
        return sent;
      },
      advanceVisit: (id) => {
        const v = dbRef.current.visits.find((x) => x.id === id);
        // an inspection ends with "done" after "on site" (S10, docs/specs/03 §4.1); a job visit walks VISIT_STEPS
        // «on the way»: the phone time goes with the step, so the offline queue does not move it (docs/specs/03 П3c)
        const now = new Date().toISOString();
        const { step, at } = stepChange(v, now);
        // #866: «work started» carries the phone time too (visits.work_started_at), not the moment the queue sends it
        const opAt = at ?? (step === "working" ? now : undefined);
        return mutate(
          "visit.step",
          (d) => {
            const next = patchVisit(d, id, (x) => ({ ...x, step, enRouteAt: at ?? x.enRouteAt, closed: step === "done" ? true : x.closed }));
            // S10: the first visit «На месте» starts the job (the server: the visit trigger, migration 20261106045000)
            return v?.jobId ? { ...next, jobs: next.jobs.map((j) => (j.id === v.jobId ? { ...j, status: jobStatusAfterStep(j.status, step) } : j)) } : next;
          },
          { k: "visit.step", visitId: id, to: step, ...(opAt ? { at: opAt } : {}) },
        );
      },
      addPhoto: addPhotoFn,
      addClientFile: (customerId, uri) => {
        const id = uid();
        const file: FileItem = { id, kind: "photo", customerId, at: new Date().toISOString(), uri };
        return mutate("file.add", (d) => ({ ...d, files: [...(d.files ?? []), file] }), { k: "file.add", id, customerId, uri, at: file.at });
      },
      retryClientFile: (id) => {
        const f = (dbRef.current.files ?? []).find((x) => x.id === id);
        if (!f || !f.customerId || f.visitId || f.upload?.failed !== "refused" || !f.uri) return noop;
        return mutate("file.add", (d) => markPhoto(d, id, null, new Date().toISOString()), { k: "file.add", id, customerId: f.customerId, uri: f.uri, at: f.at });
      },
      removeClientFile: (id) =>
        (dbRef.current.files ?? []).some((x) => x.id === id && !!x.customerId && !x.visitId)
          ? mutate("photo.remove", (d) => ({ ...d, files: (d.files ?? []).filter((x) => x.id !== id) }), { k: "photo.remove", id })
          : noop,
      toggleCheck: (visitId, itemId) => {
        const item = dbRef.current.visits.find((x) => x.id === visitId)?.checklist.find((c) => c.id === itemId);
        return checkItemFn(visitId, itemId, !item?.done);
      },
      checkItem: checkItemFn,
      skipItems: (visitId, itemIds, reason, text) => {
        const v = visitOf(visitId);
        if (!v || !canSkip(role, v)) return noop;
        const ids = itemIds.filter((id) => v.checklist.some((c) => c.id === id));
        if (!ids.length) return noop;
        const at = new Date().toISOString();
        const me = dbRef.current.me;
        const note = cleanText(text) || undefined;
        return chkMutate(
          "check.skip",
          visitId,
          (d) => patchItems(d, visitId, ids, (c) => ({ ...c, done: false, doneBy: undefined, doneAt: undefined, na: { ...(reason ? { reason } : {}), ...(note ? { text: note } : {}), by: me, at } })),
          { k: "chk.item.set", visitId, itemIds: ids, done: false, skipped: true, naReason: reason ?? null, naText: note ?? null, at },
        );
      },
      attachItemPhoto: (visitId, itemId, photo) => {
        const v = visitOf(visitId);
        const item = v?.checklist.find((c) => c.id === itemId);
        if (!v || !item || !canAttachPhoto(role) || (item.photoIds?.length ?? 0) >= PHOTOS_PER_ITEM_MAX) return noop;
        // the photo first: the server takes only a photo of this visit on an item, so the item's op waits behind it
        const undoPhoto = addPhotoFn(visitId, photoStageOf(v), photo);
        const photoId = visitOf(visitId)?.photos.at(-1)?.id;
        if (!photoId) return undoPhoto;
        const at = new Date().toISOString();
        const me = dbRef.current.me;
        const undoItem = chkMutate(
          "check.photo",
          visitId,
          (d) => patchItems(d, visitId, [itemId], (c) => ({ ...c, photoIds: [...(c.photoIds ?? []), photoId], done: true, doneBy: c.done ? c.doneBy : me, doneAt: c.done ? c.doneAt : at, na: undefined })),
          { k: "chk.item.set", visitId, itemIds: [itemId], done: true, addPhotoId: photoId, at },
          // the old server has no photos of items: the photo itself went
          false,
        );
        return undoTogether([undoPhoto, undoItem]);
      },
      addVisitItem: addVisitItemFn,
      removeVisitItem: (visitId, itemId) => {
        const v = visitOf(visitId);
        const item = v?.checklist.find((c) => c.id === itemId);
        if (!v || !item || !canRemoveItem(role, dbRef.current.me, v, item)) return noop;
        return chkMutate("check.remove", visitId, (d) => patchVisit(d, visitId, (x) => ({ ...x, checklist: x.checklist.filter((c) => c.id !== itemId) })), { k: "chk.item.remove", id: itemId, visitId });
      },
      editVisitItem: (visitId, itemId, patch) => {
        const v = visitOf(visitId);
        const item = v?.checklist.find((c) => c.id === itemId);
        if (!v || !item || !canEditVisitItems(role, v)) return noop;
        const label = patch.label === undefined ? undefined : cleanText(patch.label);
        // an empty text or «Обязательный» off by the dispatcher: the server would refuse it and hold the queue
        if (label === "" || (patch.required !== undefined && patch.required !== itemRequired(item) && !canSetRequired(role, patch.required))) return noop;
        const next = { ...(label !== undefined && label !== item.label ? { label } : {}), ...(patch.required !== undefined && patch.required !== itemRequired(item) ? { required: patch.required } : {}) };
        if (!Object.keys(next).length) return noop;
        return chkMutate("check.edit", visitId, (d) => patchItems(d, visitId, [itemId], (c) => ({ ...c, ...next })), { k: "chk.item.edit", id: itemId, visitId, ...next });
      },
      moveVisitItem: (visitId, itemId, dir) => {
        const v = visitOf(visitId);
        if (!v || !canEditVisitItems(role, v)) return noop;
        const moves = moveItem(v.checklist, itemId, dir);
        if (!moves.length) return noop;
        const pos = new Map(moves.map((m) => [m.id, m.position]));
        const apply = (d: DB) =>
          patchVisit(d, visitId, (x) => {
            const list = x.checklist.map((c) => (pos.has(c.id) ? { ...c, position: pos.get(c.id)! } : c));
            return { ...x, checklist: [...list].sort((p, q) => (p.position ?? 0) - (q.position ?? 0)) };
          });
        if (dbRef.current.checklistLegacy) return chkMutate("check.move", visitId, apply, { k: "chk.item.edit", id: itemId, visitId });
        return undoTogether(moves.map((m, i) => mutate("check.move", i === 0 ? apply : (d) => d, { k: "chk.item.edit", id: m.id, visitId, position: m.position })));
      },
      addVisitTemplate: (visitId, templateId) => {
        const d0 = dbRef.current;
        const v = visitOf(visitId);
        const tpl = (d0.checklistTemplates ?? []).find((x) => x.id === templateId);
        if (!v || !tpl || !canEditVisitItems(role, v)) return noop;
        const items = itemsFromTemplate(v, tpl, () => uid()).map((c) => ({ ...c, addedBy: d0.me }));
        if (!items.length) return noop;
        // the template's minimums raise the visit's, never lower them (§3.1)
        const raised = snapshotPhotoMins([...v.checklist, ...items], d0.checklistTemplates ?? []);
        const mins = raised || v.photoMins
          ? { before: Math.max(raised?.before ?? 0, v.photoMins?.before ?? 0) || undefined, after: Math.max(raised?.after ?? 0, v.photoMins?.after ?? 0) || undefined }
          : undefined;
        const minsChanged = !!mins && (mins.before !== v.photoMins?.before || mins.after !== v.photoMins?.after);
        const apply = (d: DB) => patchVisit(d, visitId, (x) => ({ ...x, checklist: [...x.checklist, ...items], ...(minsChanged ? { photoMins: mins } : {}) }));
        if (d0.checklistLegacy) return chkMutate("check.template", visitId, apply, { k: "visit.checklist", visitId, checklist: [] });
        const undos = items.map((c, i) =>
          mutate("check.add", i === 0 ? apply : (d) => d, {
            k: "chk.item.add",
            item: { id: c.id, visitId, position: c.position ?? 0, label: c.label, kind: itemKind(c), required: itemRequired(c), ...(c.hint ? { hint: c.hint } : {}), templateId: tpl.id, templateName: c.templateName },
          }),
        );
        if (minsChanged && mins) undos.push(mutate("check.mins", (d) => d, { k: "chk.visit.mins", visitId, before: mins.before ?? null, after: mins.after ?? null }));
        return undoTogether(undos);
      },
      reviewVisitMissed: (visitId) => {
        // an old server has no «Просмотрено» (and no card: attention.ts) — nothing that would come back after a reload
        if (!visitOf(visitId) || !canReview(role) || dbRef.current.checklistLegacy) return noop;
        const at = new Date().toISOString();
        const me = dbRef.current.me;
        mutate("check.review", (d) => patchVisit(d, visitId, (x) => ({ ...x, checklistReviewedAt: at, checklistReviewedBy: me })), { k: "chk.visit.review", visitId, at });
        // «Отменить» (rule 5): the op may already be on the server (the outbox goes every 1.5 s) — a reverse op, not a
        // take-back of the queue; while both wait they go in order, the last one wins
        return markUndo(() => {
          mutate("check.review", (d) => patchVisit(d, visitId, (x) => ({ ...x, checklistReviewedAt: undefined, checklistReviewedBy: undefined })), { k: "chk.visit.review", visitId, at: null });
          return true;
        });
      },
      saveChecklistTemplate: (t, opts) => {
        const clean = cleanTemplate(t);
        // no name: the server would refuse it; the old server has no templates
        if (!clean || !canEditTemplates(role) || dbRef.current.checklistLegacy) return noop;
        // a starter (ifNew) already on the phone: nothing (a second tap, a second phone's after the next read)
        if (opts?.ifNew && (dbRef.current.checklistTemplates ?? []).some((x) => x.id === clean.id)) return noop;
        return mutate(
          "checklist.template",
          (d) => {
            const list = d.checklistTemplates ?? [];
            return { ...d, checklistTemplates: list.some((x) => x.id === clean.id) ? list.map((x) => (x.id === clean.id ? clean : x)) : [...list, clean] };
          },
          { k: "chk.template.save", template: clean, ...(opts?.ifNew ? { ifNew: true } : {}) },
        );
      },
      applyCompanyMarkup: (ids) => {
        const d0 = dbRef.current;
        if (!sees(d0)) return { n: 0, undo: noop };
        const todo = markupCandidates(d0.catalog, ids ? new Set(ids) : undefined);
        if (!todo.length) return { n: 0, undo: noop };
        const bps = companyMarkupBps(d0.company);
        const set = new Set(todo.map((it) => it.id));
        const undo = mutate("catalog.markupFromCompany", (d) => ({ ...d, catalog: d.catalog.map((it) => (set.has(it.id) ? withCompanyMarkup(it, bps) : it)) }),
          { k: "catalog.markupFromCompany", ids: [...set], on: true, markupBps: null, onlyWithoutMarkup: true });
        return { n: set.size, undo };
      },
      setItemMarkupFromCompany: (id, on, bps) => {
        const d0 = dbRef.current;
        const it0 = d0.catalog.find((x) => x.id === id);
        if (!sees(d0) || !it0 || it0.kind !== "material") return noop;
        const own = on ? 0 : bps ?? it0.markupBps ?? 0;
        if (!on && (!Number.isInteger(own) || own < 0 || own > CATALOG_MARKUP_MAX_BPS)) return noop;
        if (on ? !!it0.markupFromCompany : !it0.markupFromCompany && (it0.markupBps ?? 0) === own) return noop;
        const next = (it: CatalogItem): CatalogItem => {
          if (on) return withCompanyMarkup(it, companyMarkupBps(dbRef.current.company));
          const { markupFromCompany: _drop, ...rest } = it;
          return { ...rest, markupBps: own, ...(it.costCents !== undefined ? { priceCents: catalogPrice(it.costCents, it.vendorTaxBps ?? 0, own) } : {}) };
        };
        return mutate("catalog.markupFromCompany", (d) => ({ ...d, catalog: d.catalog.map((it) => (it.id === id ? next(it) : it)) }),
          { k: "catalog.markupFromCompany", ids: [id], on, markupBps: on ? null : own });
      },
      setCompanyMaterialMarkup: (bps) => {
        const d0 = dbRef.current;
        if (role !== "director" || !sees(d0) || !d0.company || !Number.isInteger(bps) || bps < 0 || bps > CATALOG_MARKUP_MAX_BPS) return noop;
        if (companyMarkupBps(d0.company) === bps && d0.company.materialMarkupBps !== undefined) return noop;
        return mutate("company.materialMarkup", (d) => (d.company ? { ...d, company: { ...d.company, materialMarkupBps: bps }, catalog: followCompanyMarkup(d.catalog, bps) } : d),
          { k: "company.materialMarkup", bps });
      },
      setVisitSettings: (patch) => {
        if (!canEditVisitSettings(role) || dbRef.current.checklistLegacy) return noop;
        const settings = visitSettingsOf({ visitSettings: { ...visitSettingsOf(dbRef.current.company), ...patch } });
        return mutate("company.visitSettings", (d) => (d.company ? { ...d, company: { ...d.company, visitSettings: settings } } : d), { k: "company.visitSettings", settings });
      },
      // a photo removed leaves its items too: a photo item without a live photo is «not done» again (itemDone)
      setPhotoStage: (visitId, photoId, stage) => {
        const p = visitOf(visitId)?.photos.find((x) => x.id === photoId);
        if (!p || p.kind === stage) return noop;
        return mutate(
          "photo.stage",
          (d) => patchVisit(d, visitId, (x) => ({ ...x, photos: x.photos.map((y) => (y.id === photoId ? { ...y, kind: stage } : y)) })),
          { k: "photo.stage", id: photoId, stage },
        );
      },
      removePhoto: (visitId, photoId) =>
        mutate(
          "photo.remove",
          (d) => patchVisit(d, visitId, (x) => ({
            ...x,
            photos: x.photos.filter((p) => p.id !== photoId),
            checklist: x.checklist.map((c) => (c.photoIds?.includes(photoId) ? { ...c, photoIds: c.photoIds.filter((p) => p !== photoId) } : c)),
          })),
          { k: "photo.remove", id: photoId },
        ),
      retryPhoto: (visitId, photoId) => {
        const p = visitOf(visitId)?.photos.find((x) => x.id === photoId);
        if (!p || !canRetry(p) || !p.uri) return noop;
        // #1558: the file is made anew before it is sent (a photo kept by an older build may be the original): «preparing»
        // now, the round right after sends it (photo.retry); a second refusal puts the cloud's reason back
        const undo = mutate("photo.retry", (d) => markPhoto(d, photoId, "preparing", new Date().toISOString()));
        // after the toast's «Отменить» window, as a queued op: an undone «Повторить» is never sent
        setTimeout(() => void prepRound(), SEND_AFTER_MS + 100);
        return undo;
      },
      preparePhotoAgain: (ref) => {
        const t = prepTargetOf(dbRef.current, ref);
        if (t) void prepRound(t);
      },
      addCheckItem: (visitId, label) => addVisitItemFn(visitId, label, false),
      signVisit: (visitId, path) =>
        mutate("visit.sign", (d) => patchVisit(d, visitId, (v) => ({ ...v, signature: path, step: "signed" })), { k: "visit.sign", visitId, svg: path, at: new Date().toISOString() }), // #866: the moment of the signature
      payVisit: (visitId, method, label) => {
        const d0 = dbRef.current;
        const methodLabel = cleanMethodLabel(method, label);
        const v = d0.visits.find((x) => x.id === visitId);
        // the same parts the screen showed (features/visitDue.ts) — the money in the tech's hand; the server's record_visit_payment the
        // same (#757, #5089): the job's invoices with a balance, then its rest — the final, or a new one for what is not billed
        const due = v ? visitDueParts(d0, v) : [];
        if (!v?.jobId || !due.length) return NO_UNDO; // nothing to take: `closeVisit`
        const jobId = v.jobId;
        const customerId = customerOfJob(d0, jobId);
        const now = new Date().toISOString();
        // the op always carries a new invoice id: the server uses it only when it makes the final invoice (no final yet)
        const invoiceId = uid();
        const parts = due.map((p) => ({ ...p, paymentId: uid() }));
        const amountCents = sumCents(parts.map((p) => p.amountCents));
        const paidBy = { method, ...(methodLabel ? { methodLabel } : {}) };
        return mutate(
          "visit.pay",
          (d) => {
            let next = patchVisit(d, visitId, (x) => ({ ...x, step: "paid", payment: { ...paidBy, amountCents: sumCents([x.payment?.amountCents ?? 0, amountCents]), at: now } }));
            // paying does not close the job: «Работа выполнена?» goes to the office (S10, 17-job §4). The money is a
            // payment with its receipt, as «Принять оплату» (#1103: the invoice was marked paid with no payment — «Получено»
            // and the client's «Оплатил» stayed behind); its id is the op's: the server writes that payment (record_visit_payment)
            for (const p of parts) {
              // #5161 part 4: the new final is the whole rest; the refund not given back yet comes off it, the money in hand is what is left
              if (!p.invoice) {
                next = withTaxSplit({ ...next, invoices: [...next.invoices, { id: invoiceId, customerId, jobId, totalCents: sumCents([p.amountCents, p.creditCents ?? 0]), paidCents: 0, dueDate: now, method, kind: "final" as const }] }, invoiceId);
                next = withNextCredit(next, invoiceId, modeRef.current === "demo", uid, now);
              }
              // the invoice's client, as the server writes it (record_visit_payment, #857 С4) — review of #1103 №3
              const payer = p.invoice?.customerId ?? customerId;
              next = withPayment(next, { id: p.paymentId, invoiceId: p.invoice?.id ?? invoiceId, customerId: payer, amountCents: p.amountCents, ...paidBy, at: goesAt(d, payer, now), receivedBy: d.me }, modeRef.current === "demo");
            }
            return next;
          },
          {
            k: "visit.pay", visitId, jobId, customerId, invoiceId, paymentId: parts[0]!.paymentId, amountCents, method, dueDate: companyToday(Date.parse(now)), ...(methodLabel ? { methodLabel } : {}),
            // only the rest — the call as it always was
            ...(parts.length === 1 && parts[0]!.rest ? {} : { parts: parts.map((p) => ({ paymentId: p.paymentId, ...(p.rest ? {} : { invoiceId: p.invoice!.id }), amountCents: p.amountCents })) }),
          },
        );
      },
      // nothing to pay (#2018): the visit ends on the server too, with no payment and no way of one (#4573: it was «card»);
      // money taken on it before, from the invoice's card, stays (#5303)
      closeVisit: (visitId) => mutate("visit.step", (d) => patchVisit(d, visitId, (x) => ({ ...x, step: "paid" })), { k: "visit.step", visitId, to: "done" }),
      replyLead: (id) => touchLead(id, { kind: "reply" }),
      touchLead: (id, kind) => touchLead(id, { kind }),
      callResult: (id, outcome) => touchLead(id, { kind: "call", call: { outcome } }),
      openContact,
      dropOpen,
      openDoc: (docType, docId, channel) => {
        const d0 = dbRef.current;
        if (!(docType === "invoice" ? d0.invoices : d0.estimates).some((x) => x.id === docId)) return "";
        const o: DocOpen = { id: uid(), docType, docId, memberId: d0.me, channel, openedAt: new Date().toISOString() };
        mutate("doc.open", (d) => ({ ...d, docOpens: [...(d.docOpens ?? []), o] }), { k: "doc.open", id: o.id, docType, docId, channel, at: o.openedAt });
        return o.id;
      },
      dropDocOpen: (openId) => {
        if (dbRef.current.docOpens?.some((x) => x.id === openId)) mutate("doc.openRemove", (d) => ({ ...d, docOpens: (d.docOpens ?? []).filter((x) => x.id !== openId) }), { k: "doc.openRemove", id: openId });
      },
      closeDocOpen: (openId, outcome) =>
        mutate("doc.openResolve", (d) => ({ ...d, docOpens: (d.docOpens ?? []).map((x) => (x.id === openId ? { ...x, outcome } : x)) }), { k: "doc.openResolve", id: openId, outcome }),
      confirmDocOpen: (openId) => {
        const o = dbRef.current.docOpens?.find((x) => x.id === openId);
        if (!o || dbRef.current.activities.some((a) => a.id === openId)) return NO_UNDO;
        const confirmed = { id: o.id, at: o.openedAt };
        const done = o.docType === "invoice" ? remindInvoice(o.docId, o.channel, confirmed) : o.channel === "call" ? NO_UNDO : remindEstimate(o.docId, o.channel, confirmed);
        if (done === NO_UNDO) return done;
        const said = mutate("doc.openResolve", (d) => ({ ...d, docOpens: (d.docOpens ?? []).map((x) => (x.id === openId ? { ...x, outcome: "sent" as const } : x)) }), { k: "doc.openResolve", id: openId, outcome: "sent" });
        return undoTogether([done, said]);
      },
      confirmOpen: (openId, outcome) => {
        const o = dbRef.current.leadOpens?.find((x) => x.id === openId);
        // already confirmed (a second phone, «История»): nothing more
        if (!o || dbRef.current.activities.some((a) => a.id === openId)) return NO_UNDO;
        const t: LeadTouch = o.channel === "call" ? { kind: "call", call: { outcome: outcome ?? "answered", contactId: o.contactId } } : { kind: o.channel, contactId: o.contactId, text: o.body };
        const ids = { activityId: o.id, statusId: uid(), at: o.openedAt, confirmedAt: new Date().toISOString() };
        const undo = mutate("lead.touch", (d) => leadTouchNext(d, o.leadId, t, ids), leadTouchOp(dbRef.current, o.leadId, t, ids));
        return o.remind ? undoTogether([undo, patchLead(o.leadId, { remindedAt: o.openedAt, askAgainAt: undefined })]) : undo;
      },
      logMessage: (m) => {
        const ids = { activityId: uid(), statusId: uid(), at: new Date().toISOString() };
        return mutate(m.subjectType === "lead" ? "lead.touch" : "activity.message", (d) => messageNext(d, m, ids), messageOp(dbRef.current, m, ids));
      },
      logCall: (c) => {
        const ids = { activityId: uid(), statusId: uid(), at: new Date().toISOString() };
        return mutate(c.subjectType === "lead" ? "lead.touch" : "activity.call", (d) => callNext(d, c, ids), callOp(dbRef.current, c, ids));
      },
      setLeadInterest: (id, interest) => patchLead(id, { interest }),
      snoozeLead: (id, until, reason) => patchLead(id, { snoozedUntil: until, snoozeReason: reason?.trim() || undefined }),
      unsnoozeLead: (id) => patchLead(id, { snoozedUntil: undefined, snoozeReason: undefined }),
      markReminded: (id) => patchLead(id, { remindedAt: new Date().toISOString(), askAgainAt: undefined }),
      remindInvoice,
      remindEstimate,
      waitMore: (id, days) => patchLead(id, { askAgainAt: new Date(Date.now() + days * 86_400_000).toISOString() }),
      updateLead: (id, patch) => {
        const l0 = dbRef.current.leads.find((x) => x.id === id);
        return mutate(
          "lead.update",
          (d) => ({ ...d, leads: d.leads.map((x) => (x.id === id ? { ...x, ...patch, lastActivityAt: new Date().toISOString() } : x)) }),
          { k: "lead.update", id, cols: leadCols(patch, l0), ...(l0 ? { was: leadWas(patch, l0) } : {}) },
        );
      },
      closeLead: (id, close, reason, text) => {
        const activityId = uid();
        const at = new Date().toISOString();
        const from = dbRef.current.leads.find((x) => x.id === id)?.status ?? "new";
        return mutate(
          "lead.close",
          (d) => ({
            ...d,
            leads: d.leads.map((x) => (x.id === id ? { ...x, status: close, lostReason: reason, lostReasonText: text, lastActivityAt: at } : x)),
            activities: [{ id: activityId, subjectType: "lead", subjectId: id, kind: "status", meta: { from, to: close, reason }, at, actorId: d.me }, ...d.activities],
          }),
          { k: "lead.close", leadId: id, status: close, reason, text, activityId, from: dbStatus(from) },
        );
      },
      reopenLead: (id) => {
        const activityId = uid();
        const at = new Date().toISOString();
        const from = dbRef.current.leads.find((x) => x.id === id)?.status ?? "lost";
        return mutate(
          "lead.reopen",
          (d) => ({
            ...d,
            leads: d.leads.map((x) => (x.id === id ? { ...x, status: "replied", lostReason: undefined, lostReasonText: undefined, lastActivityAt: at } : x)),
            activities: [{ id: activityId, subjectType: "lead", subjectId: id, kind: "status", meta: { from, to: "replied" }, at, actorId: d.me }, ...d.activities],
          }),
          { k: "lead.reopen", leadId: id, activityId, from: dbStatus(from) },
        );
      },
      assignLead: (id, memberId) => {
        const activityId = uid();
        const at = new Date().toISOString();
        return mutate(
          "lead.assign",
          (d) => ({
            ...d,
            leads: d.leads.map((x) => (x.id === id ? { ...x, assigneeId: memberId, lastActivityAt: at } : x)),
            activities: [{ id: activityId, subjectType: "lead", subjectId: id, kind: "assigned", meta: { to: memberId }, at, actorId: d.me }, ...d.activities],
          }),
          { k: "lead.assign", leadId: id, userId: memberId, activityId },
        );
      },
      setLeadCost: (id, cents) =>
        mutate("lead.cost", (d) => ({ ...d, leads: d.leads.map((x) => (x.id === id ? { ...x, costCents: cents } : x)) }), { k: "lead.cost", leadId: id, cents }),
      saveLeadPeople: (leadId, people, base0) => {
        const l = dbRef.current.leads.find((x) => x.id === leadId);
        if (!l) return NO_UNDO;
        const named = people.map((p, i) => (i === 0 ? { ...p, name: l.name, role: "main" as const } : p));
        if (l.customerId && dbRef.current.customers.some((c) => c.id === l.customerId)) return saveCustomerPeople(l.customerId, named, base0);
        const base = base0 === null ? undefined : peopleBaseOf(base0 ?? l.people);
        const clean = cleanPeople(named, uid);
        const { phone, email } = mainContact(clean);
        return mutate(
          "lead.people",
          (d) => ({ ...d, leads: d.leads.map((x) => (x.id === leadId ? { ...x, people: clean, phone, email, phone2: undefined, phone2Label: undefined, contacts: undefined } : x)) }),
          { k: "lead.people", id: leadId, people: clean, ...(base ? { base } : {}) },
        );
      },
      saveTask: (t) => {
        const id = t.id ?? uid();
        const by = dbRef.current.tasks.find((x) => x.id === id);
        const task: Task = { ...t, id, createdBy: by ? by.createdBy : dbRef.current.me };
        const undo = mutate(
          "task.save",
          (d) => ({ ...d, tasks: d.tasks.some((x) => x.id === id) ? d.tasks.map((x) => (x.id === id ? task : x)) : [...d.tasks, task] }),
          { k: "task.save", task },
        );
        return { id, undo };
      },
      saveCalendarEvent: (e) => {
        if (eventProblems(e).length) return null;
        const id = e.id ?? uid();
        const event: CalendarEvent = { ...e, id, title: e.title?.trim() || undefined, description: e.description?.trim() || undefined };
        const isNew = !(dbRef.current.calendarEvents ?? []).some((x) => x.id === id);
        const undo = mutate(
          "calendarEvent.save",
          (d) => {
            const list = d.calendarEvents ?? [];
            return { ...d, calendarEvents: isNew ? [...list, event] : list.map((x) => (x.id === id ? event : x)) };
          },
          { k: "calendarEvent.save", event, isNew },
        );
        return { id, undo };
      },
      snoozeAttention: (itemId, until) => mutate("attention.snooze", (d) => withSnooze(d, itemId, until, new Date().toISOString()), { k: "attention.snooze", itemId, until }),
      setPrefs: (patch) => {
        const prefs: MemberPrefs = { ...MEMBER_PREFS_DEFAULT, ...dbRef.current.prefs, ...patch };
        return mutate("me.prefs", (d) => ({ ...d, prefs }), { k: "me.prefs", prefs });
      },
      setMyName: (name) => {
        const me = dbRef.current.me;
        // an empty name is never written: it stays as it is
        const clean = cleanName(name) || (dbRef.current.members.find((m) => m.id === me)?.name ?? "");
        const init = clean.split(" ").map((x) => x[0]).slice(0, 2).join("").toUpperCase() || "?";
        return mutate("me.name", (d) => ({ ...d, members: d.members.map((m) => (m.id === me ? { ...m, name: clean, initials: init } : m)) }), { k: "me.name", name: clean });
      },
      setMyLanguage: (lang) => {
        const me = dbRef.current.me;
        const mine = dbRef.current.members.find((m) => m.id === me);
        if (!mine || mine.language === lang) return NO_UNDO;
        return mutate("me.locale", (d) => ({ ...d, members: d.members.map((m) => (m.id === me ? { ...m, language: lang } : m)) }), { k: "me.locale", locale: lang });
      },
      setPushKind: (kind, enabled) =>
        mutate("me.pushKind", (d) => ({ ...d, pushPrefs: { ...d.pushPrefs, [kind]: enabled } }), { k: "me.pushKind", kind, enabled }),
      // row_version mirrors the server (an insert is 1, each change +1), so the next saveSettings sends the right base
      enableModule: (key) => {
        const withModule = (d: DB): DB => {
          if (!d.company) return d;
          const cur = d.company.modules?.[key];
          const unlimited = modeRef.current === "demo" || d.company.developerAccount === true; // #2410: no trial of the phone's own
          const next = { ...enabledLocally(cur, moduleDef(key), Date.now(), { unlimited }), rowVersion: cur ? cur.rowVersion + 1 : 1 };
          return { ...d, company: { ...d.company, modules: { ...d.company.modules, [key]: next } } };
        };
        return mutate("module.enable", withModule, { k: "module.enable", module: key });
      },
      disableModule: (key) =>
        mutate(
          "module.disable",
          (d) => {
            const cur = d.company?.modules?.[key];
            if (!d.company || !cur) return d;
            return { ...d, company: { ...d.company, modules: { ...d.company.modules, [key]: { ...cur, enabled: false, rowVersion: cur.rowVersion + 1 } } } };
          },
          { k: "module.disable", module: key },
        ),
      undoTogether,
      moduleOp: (module, { kind, payload, apply, coalesceKey, made, now }) => {
        if (!moduleActive(dbRef.current.company, module)) return null;
        const op: Op = { k: "module.op", module, kind, payload, ...(coalesceKey ? { coalesceKey } : {}), ...(made?.length ? { made } : {}) };
        return mutate(`module.op`, apply, op, now ? { now } : undefined);
      },
      saveModuleSettings: (key, settings) => {
        const c = dbRef.current.company;
        const cur = c?.modules?.[key];
        // after a conflict, not until this module's settings are read again (review #374 №1)
        if (!c || !cur || !moduleActive(c, key) || settingsStale.current.has(key)) return null;
        return mutate(
          "module.saveSettings",
          (d) => (d.company ? { ...d, company: { ...d.company, modules: { ...d.company.modules, [key]: { ...cur, settings, rowVersion: cur.rowVersion + 1 } } } } : d),
          { k: "module.saveSettings", module: key, settings, baseRowVersion: cur.rowVersion },
        );
      },
      setLocationConsent: (on) => {
        const put = (d: DB) => {
          dbRef.current = d;
          setDb(d);
        };
        const cid = company?.companyId;
        const c = changeConsent(
          {
            get: () => dbRef.current,
            set: put,
            cloud: modeRef.current === "cloud",
            sendNow: (v) => (cid && auth.userId ? applyOp({ k: "me.location", on: v }, cid, auth.userId).then(() => undefined) : Promise.reject(new Error("no company"))),
            enqueue: (op) => {
              const oid = uid();
              outboxRef.current = [...outboxRef.current, { id: oid, op, at: new Date().toISOString(), tries: 0, ...(whoRef.current ? { owner: whoRef.current } : {}) }];
              setOutbox(outboxRef.current);
              return () => {
                // only while it waits in the «Отменить» window (it has not left the phone)
                if (!outboxRef.current.some((x) => x.id === oid)) return false;
                outboxRef.current = outboxRef.current.filter((x) => x.id !== oid);
                setOutbox(outboxRef.current);
                return true;
              };
            },
          },
          on,
        );
        // the consent's own step back (locationConsent.ts): the store's undo, so the toast takes it (#1261)
        return {
          done: c.done,
          undo: markUndo(() => {
            c.undo();
            return true;
          }),
        };
      },
      recordVisitPoint: (p, source) => {
        const next = { ...dbRef.current, visitPoints: keepLast(dbRef.current.visitPoints, p) };
        dbRef.current = next;
        setDb(next);
        if (modeRef.current !== "cloud") return;
        // the step («on the way») waits in the queue for its «Отменить» window: the server would refuse a point for a
        // visit that is not under way yet — keep the point and send it once the step has left (flush)
        if (stepPending(mine(outboxRef.current), p.visitId) || !onlineRef.current) {
          waitingPoints.current = { ...waitingPoints.current, [p.visitId]: { p, source } };
          return;
        }
        sendPoint(p, source);
      },
      removeCalendarEvent: (id) =>
        mutate("calendarEvent.remove", (d) => ({ ...d, calendarEvents: (d.calendarEvents ?? []).filter((x) => x.id !== id) }), { k: "calendarEvent.remove", id }),
      saveSource: (src) => {
        const id = src.id ?? uid();
        const position = src.position ?? Math.max(0, ...dbRef.current.sources.map((x) => x.position ?? 0)) + 1;
        const source = { ...src, id, position };
        const undo = mutate(
          "source.save",
          (d) => ({ ...d, sources: d.sources.some((x) => x.id === id) ? d.sources.map((x) => (x.id === id ? source : x)) : [...d.sources, source] }),
          { k: "source.save", source },
        );
        return { id, undo };
      },
      bookLead: (id, at, answer) => {
        const l = dbRef.current.leads.find((x) => x.id === id);
        if (!l || !isOpenLeadStatus(l.status)) return NO_UNDO;
        // S4 (docs/specs/03 §1): an inspection is a visit of the lead at the property, without a job.
        // One planned inspection at a time (double tap, second booking): reschedule lives in the Plan.
        if (hasPlannedInspection(dbRef.current, l)) return NO_UNDO;
        const target = leadTarget(id, undefined, answer);
        if (!target) return NO_UNDO;
        const ids = { visitId: at.visitId ?? uid() };
        const now = new Date().toISOString();
        const snap = snapshotFor("inspection", []);
        const scope = leadScope(l, dbRef.current.catalog);
        const undoVisit0 = mutate(
          "lead.book",
          (d) => ({
            ...d,
            leads: d.leads.map((x) =>
              x.id === id ? { ...x, status: x.status === "new" || x.status === "replied" ? "booked" : x.status, firstResponseAt: x.firstResponseAt ?? now, lastActivityAt: now } : x,
            ),
            visits: [
              ...d.visits,
              {
                id: ids.visitId, leadId: id, propertyId: target.propertyId, kind: "inspection", techId: peopleOf(at)[0] ?? null, assigneeIds: peopleOf(at), start: at.start, durationMin: at.durationMin, step: "scheduled",
                // the note for the tech is its own field (visits.notes, wave П3b); the lead's message stays the scope
                note: at.note?.trim() || undefined, scope, checklist: snap.items, photos: [], amountDueCents: 0,
                ...(snap.mins ? { photoMins: snap.mins } : {}),
              },
            ],
          }),
          {
            k: "visit.inspection", leadId: id, propertyId: target.propertyId, visitId: ids.visitId, start: at.start, durationMin: at.durationMin,
            techId: peopleOf(at)[0] ?? null, assigneeIds: peopleOf(at), note: at.note?.trim() || undefined, scope,
          },
        );
        return undoTogether([target.undo, undoVisit0, snapshotOps(ids.visitId, snap)]);
      },
      cancelVisit: (id, reason, text) => {
        const d0 = dbRef.current;
        const v = d0.visits.find((x) => x.id === id);
        if (!v || !canCancel(v) || (reason === "other" && !text?.trim())) return NO_UNDO;
        const leadBack = leadRollsBack(d0, id);
        const jobBack = jobRollsBack(d0, id);
        return mutate(
          "visit.cancel",
          (d) => ({
            ...d,
            // a cancelled visit leaves the Plan and the day; it stays in the lead's feed with its reason (§5.2)
            visits: d.visits.filter((x) => x.id !== id),
            cancelledVisits: [...(d.cancelledVisits ?? []), { ...v, cancelReason: reason, cancelText: text?.trim() || undefined, cancelledAt: new Date().toISOString() }],
            leads: leadBack ? d.leads.map((l) => (l.id === leadBack ? { ...l, status: "replied" } : l)) : d.leads,
            jobs: jobBack ? d.jobs.map((j) => (j.id === jobBack ? { ...j, status: "unscheduled" } : j)) : d.jobs,
          }),
          { k: "visit.cancel", visitId: id, reason, text: text?.trim() || undefined, leadBack: leadBack ?? undefined, jobBack: jobBack ?? undefined },
        );
      },
      markNoShow: (id, note) => {
        const d0 = dbRef.current;
        const v = d0.visits.find((x) => x.id === id);
        if (!v || !canNoShow(v) || !mayMarkNoShow(role, d0.me, v)) return NO_UNDO;
        const leadBack = leadRollsBack(d0, id);
        const jobBack = noShowJobRollsBack(d0, id);
        const text = note?.trim() || undefined;
        return mutate(
          "visit.noShow",
          (d) => ({
            ...d,
            // as a cancel: the visit leaves the day and the Plan, and stays in the feed with its reason (§5.2)
            visits: d.visits.filter((x) => x.id !== id),
            cancelledVisits: [...(d.cancelledVisits ?? []), { ...v, cancelReason: "no_show", cancelText: text, cancelledAt: new Date().toISOString(), cancelledBy: d.me }],
            leads: leadBack ? d.leads.map((l) => (l.id === leadBack ? { ...l, status: "replied" } : l)) : d.leads,
            jobs: jobBack ? d.jobs.map((j) => (j.id === jobBack ? { ...j, status: "unscheduled" } : j)) : d.jobs,
          }),
          { k: "visit.noShow", visitId: id, note: text, leadBack: leadBack ?? undefined, jobBack: jobBack ?? undefined },
        );
      },
      addInspection: (propertyId, at) => {
        const id = at.visitId ?? uid();
        const people = peopleOf(at);
        const scope: string[] = [];
        const note = at.note?.trim() || undefined;
        const snap = snapshotFor("inspection", []);
        const undo0 = mutate(
          "visit.inspection",
          (d) => ({
            ...d,
            visits: [
              ...d.visits,
              { id, propertyId, kind: "inspection", techId: people[0] ?? null, assigneeIds: people, start: at.start, durationMin: at.durationMin, step: "scheduled", note, scope, checklist: snap.items, photos: [], amountDueCents: 0, ...(snap.mins ? { photoMins: snap.mins } : {}) },
            ],
          }),
          { k: "visit.inspection", propertyId, visitId: id, start: at.start, durationMin: at.durationMin, techId: people[0] ?? null, assigneeIds: people, note, scope },
        );
        return { id, undo: undoTogether([undo0, snapshotOps(id, snap)]) };
      },
      markNotified: (visitId) => {
        const at = new Date().toISOString();
        return mutate("visit.notified", (d) => patchVisit(d, visitId, (v) => ({ ...v, customerNotifiedAt: at })), { k: "visit.notified", visitId });
      },
      rescheduleVisit: (id, start, durationMin, allDay) => {
        const v = dbRef.current.visits.find((x) => x.id === id);
        if (!v || !canReschedule(v) || durationMin <= 0) return NO_UNDO;
        return mutate("visit.reschedule", (d) => patchVisit(d, id, (x) => rescheduled(x, start, durationMin, allDay)), { k: "visit.reschedule", visitId: id, start, durationMin, allDay: !!allDay });
      },
      addLead: (lead) => {
        const id = uid();
        const d0 = dbRef.current;
        // new leads go to the company's choice while at work, else the owner (founder 04.11; features/leadAssignee.ts);
        // the creator is remembered (a tech keeps seeing his lead)
        const owner = defaultLeadAssignee(d0.company, d0.members, d0.me);
        // provisional number for the screen; the server assigns the real one (it ignores what the app sends)
        const last = Math.max(0, ...[...d0.leads, ...(d0.trash ?? []).flatMap((x) => x.kept?.leads ?? [])].map((x) => Number(/^[A-Z]+-(\d+)$/.exec(x.number ?? "")?.[1] ?? 0)));
        const number = `LEA-${String(last + 1).padStart(4, "0")}`;
        const full: Lead = { assigneeId: owner, createdBy: d0.me, ...lead, id, number, status: "new", receivedAt: new Date().toISOString(), serviceCategoryId: inheritCategory(d0, { kind: "lead" }, lead.serviceCategoryId) };
        const { name: _n, phone: _p, city: _c, address: _a, sourceId: _s, message: _m, number: _no, ...rest } = full;
        const undo = mutate("lead.add", (d) => ({ ...d, leads: [full, ...d.leads] }), {
          k: "lead.add", id, name: full.name, phone: full.phone, city: full.city, address: full.address, sourceId: full.sourceId, message: full.message,
          costCents: full.costCents, cols: leadCols(rest as LeadPatch, full, true),
        });
        return { id, undo };
      },
      assignVisit: (visitId, userIds) => {
        const v = dbRef.current.visits.find((x) => x.id === visitId);
        // people change only before the tech is on site (§4.1; the server refuses the same, public.assign_visit)
        if (!v || !canReschedule(v)) return NO_UNDO;
        const list = [...new Set(userIds)];
        return mutate("visit.assign", (d) => patchVisit(d, visitId, (x) => withAssignees(x, list)), { k: "visit.assign", visitId, userIds: list });
      },
      addEstimate: (e) => {
        const id = uid();
        const serviceCategoryId = inheritCategory(dbRef.current, { kind: "estimate", leadId: e.leadId, customerId: e.customerId }, e.serviceCategoryId);
        return mutate("estimate.add", (d) => ({ ...d, estimates: [...d.estimates, { ...e, id, serviceCategoryId, createdBy: d.me }] }), {
          k: "estimate.add", id, versionId: uid(), optionId: uid(), customerId: e.customerId, propertyId: e.propertyId, title: e.title,
          totalCents: e.totalCents, depositCents: e.depositCents, marginPct: e.marginPct ?? null, lines: e.lines ?? [],
        });
      },
      addExpense: (x, picked) => {
        const id = uid();
        const at = new Date().toISOString();
        // #1558: a receipt not made anew yet stays here (its original, «preparing»); the cloud gets its row, never the bytes
        const prep = picked && "preparing" in picked ? picked.preparing : null;
        const receiptUri = picked ? ("uri" in picked ? picked.uri : undefined) : x.receiptUri;
        // #1538: a receipt goes to the cloud with the expense (its own files row)
        const receiptFileId = receiptUri || prep ? uid() : undefined;
        const receipt = receiptFileId ? { receiptFileId, ...(receiptUri ? { receiptUri } : {}) } : {};
        const local = prep ? { receiptUri: prep.uri, receiptFailed: "preparing" as const, receiptPrep: firstTry(prep, at) } : {};
        return mutate(
          "expense.add",
          (d) => ({ ...d, expenses: [{ ...x, ...receipt, ...local, id, at, memberId: d.me }, ...(d.expenses ?? [])] }),
          { k: "expense.add", id, jobId: x.jobId, vendor: x.vendor, category: x.category, amountCents: x.amountCents, ...receipt, ...(prep ? { receiptRaw: prep.uri } : {}), at },
        );
      },
      updateExpense: (id, edit, was) => {
        const x0 = (dbRef.current.expenses ?? []).find((x) => x.id === id);
        // it is so already (the same edit twice): nothing to write — a second op would leave «Вернуть» half of the way back
        if (!x0 || (Object.keys(edit) as (keyof ExpenseEdit)[]).every((k) => x0[k] === edit[k])) return NO_UNDO;
        const mark = { updatedAt: new Date().toISOString(), updatedBy: dbRef.current.me };
        return mutate("expense.update", (d) => ({ ...d, expenses: d.expenses.map((x) => (x.id === id ? { ...x, ...edit, ...mark } : x)) }), { k: "expense.update", id, set: edit, was });
      },
      payInvoice: (id, method) => {
        const inv = dbRef.current.invoices.find((i) => i.id === id);
        return inv ? recordPayment(id, invoiceOwes(inv), method) : NO_UNDO;
      },
      recordPayment: (invoiceId, amountCents, method, reference, fromClient, methodLabel) => recordPayment(invoiceId, amountCents, method, reference, fromClient, methodLabel),
      refundPaymentDemo: (paymentId, amountCents) => {
        const r = applyRefund(dbRef.current, paymentId, amountCents, { mode: modeRef.current, appRole: role });
        if (!r.ok) return r.error;
        mutate("payment.refundDemo", (d) => ({ ...d, payments: r.payments, invoices: r.invoices, advances: r.advances }));   // no op: never sent anywhere
        return null;
      },
      creditNoteDemo: (creditNoteId, c) => {
        const who = { mode: modeRef.current, appRole: role };
        const d0 = dbRef.current;
        if (c.kind === "refund") {
          const r = applyCreditRefund(d0, creditNoteId, c.paymentId, c.amountCents, who, { id: uid(), at: new Date().toISOString(), by: d0.me });
          if (!r.ok) return r.error;
          mutate("creditNote.refundDemo", (d) => ({ ...d, payments: r.payments, creditNotes: r.creditNotes, creditRefunds: r.creditRefunds }));   // no op
          return null;
        }
        if (c.kind === "payBack") {
          const r = setPayBack(d0.creditNotes ?? [], creditNoteId, c.on, who);
          if (!r.ok) return r.error;
          mutate("creditNote.payBackDemo", (d) => ({ ...d, creditNotes: r.creditNotes }));   // no op
          return null;
        }
        const at = new Date().toISOString();
        if (c.kind === "apply") {
          const r = applyCreditToInvoice(d0, creditNoteId, c.invoiceId, c.amountCents, who, uid(), at);
          if (!r.ok) return r.error;
          mutate("creditNote.applyDemo", (d) => ({ ...d, invoices: r.invoices, creditNotes: r.creditNotes, creditApplications: r.creditApplications }));
          return null;
        }
        // «в следующий счёт»: the open invoices now (the same job, the same address, then any — the oldest first), the rest waits
        const n0 = (d0.creditNotes ?? []).find((x) => x.id === creditNoteId);
        if (!n0 || modeRef.current !== "demo" || !mayCredit(null, "demo", role)) return "not_allowed";
        if (n0.status !== "open") return "credit_note_closed";
        let cur = { invoices: d0.invoices, creditNotes: d0.creditNotes ?? [], creditApplications: d0.creditApplications ?? [] };
        const props = new Map(d0.jobs.map((j) => [j.id, j.propertyId]));
        const targets = creditApplyTargets({ ...d0, ...cur }, n0).map((x) => ({ id: x.invoice.id, jobId: x.invoice.jobId, propertyId: props.get(x.invoice.jobId) }));
        for (const id of autoApplyOrder(targets, { jobId: n0.jobId, propertyId: n0.propertyId })) {
          const n = cur.creditNotes.find((x) => x.id === creditNoteId)!;
          const t = creditApplyTargets({ ...d0, ...cur }, n).find((x) => x.invoice.id === id);
          if (!t || n.status !== "open") continue;
          const r = applyCreditToInvoice({ ...d0, ...cur }, creditNoteId, id, t.maxCents, who, uid(), at);
          if (r.ok) cur = { invoices: r.invoices, creditNotes: r.creditNotes, creditApplications: r.creditApplications };
          else if (r.error === "not_allowed") return r.error;
        }
        mutate("creditNote.autoDemo", (d) => ({
          ...d,
          ...cur,
          creditNotes: cur.creditNotes.map((x) => (x.id === creditNoteId ? { ...x, autoCredit: true, payBack: false } : x)),
        }));
        return null;
      },
      applyAdvanceDemo: (advanceId, invoiceId) => {
        const r = applyAdvance(dbRef.current, advanceId, invoiceId, { mode: modeRef.current, appRole: role });
        if (!r.ok) return r.error;
        mutate("payment.advanceDemo", (d) => ({ ...d, payments: r.payments, invoices: r.invoices, advances: r.advances }));   // no op
        return null;
      },
      voidInvoice: (id, reason) => {
        const d0 = dbRef.current;
        const refusal = voidRefusal(d0, id, reason, role);
        if (refusal) return refusal;
        const inv = d0.invoices.find((i) => i.id === id)!;
        const why = reason.trim();
        mutate(
          "invoice.void",
          (d) => {
            const cur = d.invoices.find((i) => i.id === id);
            if (!cur) return d;
            // #5161 part 4: a refund taken off it waits again (the cloud's notes are the server's; till then creditsAhead counts it back)
            const { creditedCents: _c, creditHereCents: _h, paidAt: _p, ...was } = cur;
            return {
              ...(modeRef.current === "demo" ? withCreditsBack(d, id) : d),
              invoices: d.invoices.filter((i) => i.id !== id),
              voidInvoices: [...(d.voidInvoices ?? []).filter((i) => i.id !== id), { ...was, paidCents: 0, status: "void", voidReason: why, voidedAt: new Date().toISOString() }],
            };
          },
          { k: "invoice.void", id, jobId: inv.jobId, reason: why, totalCents: inv.totalCents },
        );
        return null;
      },
      cancelJob: (id, reason) => {
        const refusal = jobCancelRefusal(dbRef.current, id, reason, role);
        if (refusal) return refusal;
        const why = reason.trim();
        const at = new Date().toISOString();
        mutate(
          "job.cancel",
          (d) => {
            const job = d.jobs.find((x) => x.id === id);
            if (!job) return d;
            // the visits not started go with it (the server: cancel_visit, reason «we_cancelled»); a finished one stays
            const gone = d.visits.filter((v) => v.jobId === id && canCancel(v));
            const owed = d.invoices.filter((i) => i.jobId === id);
            return {
              ...d,
              jobs: d.jobs.filter((x) => x.id !== id),
              cancelledJobs: [...(d.cancelledJobs ?? []).filter((x) => x.id !== id), { ...job, cancelReason: why, cancelledAt: at }],
              visits: d.visits.filter((v) => !gone.some((g) => g.id === v.id)),
              cancelledVisits: [...(d.cancelledVisits ?? []), ...gone.map((v) => ({ ...v, cancelReason: "we_cancelled" as const, cancelledAt: at }))],
              invoices: d.invoices.filter((i) => i.jobId !== id),
              voidInvoices: [...(d.voidInvoices ?? []), ...owed.map((i) => ({ ...i, status: "void" as const, voidReason: "job cancelled", voidedAt: at }))],
            };
          },
          { k: "job.cancel", jobId: id, reason: why },
        );
        return null;
      },
      saveChangeOrder: ({ id, jobId, lines, reason }) => {
        const d0 = dbRef.current;
        const coId = id ?? uid();
        const job = findJob(d0, jobId);
        if (!job) return { ok: false, reason: "not_found" };
        if (coJobClosed(d0, job)) return { ok: false, reason: "job_closed" };
        const cur = (d0.changeOrders ?? []).find((c) => c.id === coId);
        // the server's checks first (never queue what it is sure to refuse); no version guessed — changeOrderSave
        const r = changeOrderSave(cur, { id: coId, jobId, lines, ...(reason !== undefined ? { reason } : {}) }, changeOrderTax(d0, jobId), ownSaveWaits(coId));
        if (!r.ok) return r;
        // nothing the server compares changed (and no cost): nothing sent — the next approval keeps the version it knows
        if (!r.op) return { ok: true, id: coId, undo: NO_UNDO };
        const undo = mutate("co.save", (d) => ({ ...d, changeOrders: [...(d.changeOrders ?? []).filter((c) => c.id !== coId), r.next] }), r.op);
        return { ok: true, id: coId, undo };
      },
      approveChangeOrder: (id, method, svg, shown) => {
        const d0 = dbRef.current;
        const co = (d0.changeOrders ?? []).find((c) => c.id === id);
        const job = co ? findJob(d0, co.jobId) : undefined;
        if (!job) return { ok: false, reason: "not_found" };
        // the client's signature by the link: the demo's page only — a phone of the company never signs for the client in the cloud
        if (method === "portal" && modeRef.current === "cloud") return { ok: false, reason: "locked" };
        // the server's own refusals, never queued (rule 6; change_order_approve_as): a cancelled job takes nothing, a closed job
        // takes only the client's signature after the office's «yes»; the right (app.change_order_can_write) — always,
        // refused as the server does it («no such change order»); the client on the demo's page is no employee (as the server's
        // p_portal: the link is the right)
        if (coJobCancelled(d0, job.id)) return { ok: false, reason: "job_closed" };
        if (method !== "portal" && !changeOrderWriter(d0, role, job.id)) return { ok: false, reason: "not_found" };
        const a = changeOrderApproveOp(co, method === "portal" ? "on_site" : method, svg, ownSaveWaits(id), shown);
        if (!a.ok) return a;
        if (a.op && !a.signatureOnly && coJobClosed(d0, job)) return { ok: false, reason: "job_closed" };
        // approved already: a replay (nothing sent), or the client's signature after the office's «yes» — sent, the money as it is
        if (!a.op) return { ok: true, undo: NO_UNDO };
        if (a.signatureOnly) {
          const signedOp = a.op;
          // #3828: the method stays the office's «manual» (as the server keeps it); the signature is its own mark — on the
          // client's page «portal» (the demo only; the op is the server's on_site)
          const undo = mutate("co.approve", (d) => ({ ...d, changeOrders: (d.changeOrders ?? []).map((c) => (c.id === id ? { ...c, signed: true, signedVia: method === "portal" ? ("portal" as const) : ("on_site" as const) } : c)) }), signedOp);
          return { ok: true, undo };
        }
        // Ф4 (#3865): a payment on its way or an overdue final makes a new invoice, as the server (coBillInvoices)
        // #3867 (spec 82 §15): a minus beyond what is left to bill and unpaid on the final is a credit note, never refused (only
        // a minus larger than the whole job is — below_billed, as the server); a payment on its way is not credited (pendingCents)
        const invoices = coBillInvoices(d0, job.id).map((i) => ({
          ...i,
          pendingCents: sumCents((d0.pendingPayments ?? []).filter((p) => p.invoiceId === i.id).map((p) => p.amountCents)),
        }));
        const priorCredit = sumCents((d0.creditNotes ?? []).filter((n) => n.jobId === job.id).map((n) => n.amountCents));
        const counted = approveChangeOrderCredit(job.amountCents, invoices, co!.amountCents, priorCredit);
        // #5146: the job's sum is not on this phone (a technician) — a minus larger than what is left to take is the server's to judge, never
        // a refusal here: nothing is left to take, the final too
        const finalOpen = invoices.find((i) => i.kind === "final" && i.paidCents < i.totalCents);
        const money: typeof counted =
          !counted.ok && job.amountHidden
            ? { ok: true, contractCents: 0, bill: finalOpen ? { kind: "final", totalCents: sumCents([finalOpen.paidCents, finalOpen.pendingCents]) } : { kind: "none" }, creditCents: 0, autoApplied: [] }
            : counted;
        if (!money.ok) return { ok: false, reason: "below_billed" };
        const at = new Date().toISOString();
        // the credit note: the cloud's is the server's (change_order_approve_as — it comes with the next load); the demo makes
        // its own the same way (CN-000N of the demo's notes), and it pays the job's unpaid invoices at once (step 3а)
        const cn: CreditNote | undefined =
          money.creditCents > 0 && modeRef.current !== "cloud"
            ? {
                id: uid(),
                number: `CN-${String((d0.creditNotes ?? []).length + 1).padStart(4, "0")}`,
                customerId: job.customerId ?? "",
                jobId: job.id,
                ...(job.propertyId ? { propertyId: job.propertyId } : {}),
                changeOrderId: co!.id,
                amountCents: money.creditCents,
                taxCents: creditNoteTaxCents(money.creditCents, co!.amountCents, co!.taxCents),
                refundedCents: 0,
                refundSentCents: 0,
                payBack: false,
                appliedCents: sumCents(money.autoApplied.map((a) => a.cents)),
                autoCredit: false,
                status: sumCents(money.autoApplied.map((a) => a.cents)) < money.creditCents ? "open" : "closed",
                createdAt: at,
              }
            : undefined;
        const credits: CreditApplication[] = cn
          ? money.autoApplied.map((a) => ({ id: uid(), creditNoteId: cn.id, invoiceId: invoices[a.index]!.id, amountCents: a.cents, createdAt: at }))
          : [];
        const creditOf = (invoiceId: ID) => sumCents(credits.filter((c) => c.invoiceId === invoiceId).map((c) => c.amountCents));
        // the credit pays the invoice; one it closes is paid on this day (#5190)
        const credited = (d: DB, i: DB["invoices"][number]): DB["invoices"][number] => {
          const next = { ...i, paidCents: sumCents([i.paidCents, creditOf(i.id)]), creditedCents: sumCents([i.creditedCents ?? 0, creditOf(i.id)]) };
          return { ...next, paidAt: paidAtIn({ payments: d.payments, creditApplications: [...(d.creditApplications ?? []), ...credits] }, next) };
        };
        const fin = money.bill.kind === "final" ? invoices.find((i) => i.kind === "final") : undefined;
        const finTotal = money.bill.kind === "final" ? money.bill.totalCents : undefined;
        // the job's sum and its final at once (the engine's approveChangeOrder, the server's rule); a final paid in full —
        // the new invoice of the change order is the server's (its id comes with the next load)
        const approveOp = a.op;
        // Ф4, Ф5 (#3866): the new invoice of the change order — the cloud's comes from the server (change_order_approve_as:
        // due by the company's terms, titled in the client's language, sent); the demo has no server — the same here
        const fresh: ReturnType<typeof coNewInvoice> | undefined =
          money.bill.kind === "new" && modeRef.current !== "cloud"
            ? coNewInvoice(d0, job, co!, money.bill.totalCents, companyToday(), at, uid())
            : undefined;
        // #5161 part 4: that new invoice takes the refund not given back yet, as any other (the server's t44)
        const deducted = (d: DB): DB => (fresh ? withNextCredit(d, fresh.id, true, uid, at) : d);
        const undo = mutate(
          "co.approve",
          (d) => deducted({
            ...d,
            changeOrders: (d.changeOrders ?? []).map((c) => (c.id === id ? { ...c, status: "approved" as const, approvalMethod: method, approvedAt: at, ...(fresh ? { billedInvoiceId: fresh.id } : {}) } : c)),
            jobs: d.jobs.map((j) => (j.id === job.id ? { ...j, amountCents: money.contractCents } : j)),
            invoices: [
              ...(fin && finTotal !== undefined ? d.invoices.map((i) => (i.id === fin.id ? { ...i, totalCents: finTotal } : i)) : d.invoices).map((i) =>
                creditOf(i.id) > 0 ? credited(d, i) : i,
              ),
              ...(fresh ? [fresh] : []),
            ],
            ...(cn ? { creditNotes: [...(d.creditNotes ?? []), cn], creditApplications: [...(d.creditApplications ?? []), ...credits] } : {}),
          }),
          approveOp,
        );
        return { ok: true, undo };
      },
      deleteChangeOrder: (id) => {
        const co = (dbRef.current.changeOrders ?? []).find((c) => c.id === id);
        if (!co || co.status !== "draft" || changeOrderNotHis(co)) return NO_UNDO;
        // change_order_delete: only the right is checked (a draft of a closed job may go); without it — nothing queued
        if (!changeOrderWriter(dbRef.current, role, co.jobId)) return NO_UNDO;
        return mutate("co.delete", (d) => ({ ...d, changeOrders: (d.changeOrders ?? []).filter((c) => c.id !== id) }), { k: "co.delete", id, jobId: co.jobId });
      },
      sendChangeOrder: (id) => {
        const d0 = dbRef.current;
        const co = (d0.changeOrders ?? []).find((c) => c.id === id);
        const job = co ? findJob(d0, co.jobId) : undefined;
        if (co && !job) return { ok: false, reason: "not_found" };
        // the server's own refusals, never queued (rule 6; send_change_order): a cancelled job (change_order_job_closed);
        // the right (app.change_order_can_write) — refused as the server does it («no such change order»), as approve
        if (co && coJobCancelled(d0, co.jobId)) return { ok: false, reason: "job_closed" };
        if (co && !changeOrderWriter(d0, role, co.jobId)) return { ok: false, reason: "not_found" };
        const r = changeOrderSendOp(co);
        if (!r.ok) return r;
        if (!r.op) return { ok: true, undo: NO_UNDO };
        // a closed job: no send (change_order_job_closed); a completed one — sent (#3860)
        if (job && coJobClosed(d0, job)) return { ok: false, reason: "job_closed" };
        const next = r.next;
        return { ok: true, undo: mutate("co.send", (d) => ({ ...d, changeOrders: (d.changeOrders ?? []).map((c) => (c.id === id ? next : c)) }), r.op) };
      },
      changeOrderLink: async (id) => {
        const co = (dbRef.current.changeOrders ?? []).find((c) => c.id === id);
        if (!co || co.status !== "sent") return null;
        if (modeRef.current !== "cloud") return `demo-${id}`;
        // its own status move still waits: the server's link is not this one yet (a send — none; a revoke or decline — ended)
        if (mineOf(outboxRef.current, whoRef.current).some((o) => (o.op.k === "co.send" || o.op.k === "co.revoke" || o.op.k === "co.decline") && o.op.id === id)) return null;
        return fetchChangeOrderLink(id);
      },
      revokeChangeOrderLink: (id) => {
        // the server lets the director and the office (revoke_change_order_link), as an estimate's link
        if (!canManageLink(dbRef.current, dbRef.current.me)) return { ok: false, reason: "not_allowed" };
        const r = changeOrderRevokeOp((dbRef.current.changeOrders ?? []).find((c) => c.id === id));
        if (!r.ok) return r;
        const next = r.next;
        return { ok: true, undo: mutate("co.revoke", (d) => ({ ...d, changeOrders: (d.changeOrders ?? []).map((c) => (c.id === id ? next : c)) }), r.op) };
      },
      declineChangeOrder: (id, reason) => {
        const co = (dbRef.current.changeOrders ?? []).find((c) => c.id === id);
        const job = co ? findJob(dbRef.current, co.jobId) : undefined;
        if (co && !job) return { ok: false, reason: "not_found" };
        // change_order_decline_as (20261117930000): a closed or cancelled job — job_closed; the right — always
        if (job && coJobClosed(dbRef.current, job)) return { ok: false, reason: "job_closed" };
        if (co && !changeOrderWriter(dbRef.current, role, co.jobId)) return { ok: false, reason: "not_found" };
        const r = changeOrderDeclineOp(co, reason);
        if (!r.ok) return r;
        if (!r.op) return { ok: true, undo: NO_UNDO };
        const next = r.next;
        return { ok: true, undo: mutate("co.decline", (d) => ({ ...d, changeOrders: (d.changeOrders ?? []).map((c) => (c.id === id ? next : c)) }), r.op) };
      },
      issueInvoice: (jobId, kind, amountCents, title) => {
        const d0 = dbRef.current;
        const job = d0.jobs.find((j) => j.id === jobId);
        const customerId = job ? d0.properties.find((p) => p.id === job.propertyId)?.customerId : undefined;
        if (!job || !customerId || amountCents <= 0) return NO_UNDO;
        // #865: never more than the contract (engine canIssue; the server refuses the same from В1-4б); the tax inside the total
        // #2061: one live final per job, as the server's invoices_one_deposit_final_idx
        if (secondFinal(d0, jobId, kind)) return null;
        const split = contractInvoice(d0, job, amountCents);
        if (!split) return null;
        const id = uid();
        const now = new Date().toISOString();
        // #4995: due by the company's «Срок оплаты счетов» (0 «при получении» — today), as a change order's invoice
        const due = changeOrderInvoiceDue(companyToday(Date.parse(now)), d0.company?.payment.invoiceDueDays ?? 0);
        return mutate(
          "invoice.issue",
          // #5161 part 4: the refund not given back yet comes off it by itself, as the server's t44
          (d) => withNextCredit({
            ...d,
            invoices: [
              ...d.invoices,
              { id, customerId, jobId, kind, title, totalCents: amountCents, ...split, paidCents: 0, dueDate: due, sentAt: goesAt(d, customerId, now), number: modeRef.current === "demo" ? nextInvoiceNumber(d) : undefined },
            ],
          }, id, modeRef.current === "demo", uid, now),
          { k: "invoice.issue", id, jobId, customerId, kind, title, totalCents: amountCents, dueDate: due },
        );
      },
      dbNow: () => dbRef.current,
      estimateStillOf: (id, seen) => sameClient(dbRef.current, seen, dbRef.current.estimates.find((e) => e.id === id)?.customerId),
      sendEstimate: (id, tk, seen) => {
        // #1113: a tech never sends (the server's send_estimate is the office side's — T142): nothing «sent» on his phone,
        // no link made, nothing queued to be refused
        if (role === "tech") return noop;
        const cur = dbRef.current.estimates.find((e) => e.id === id);
        // #5243: the message went to `seen`; the estimate is another client's by now
        if (seen && cur && !sameClient(dbRef.current, seen, cur.customerId)) return NO_UNDO;
        // #5314: a price that waits for the client's choice — never sent, sent again or queued, whoever asks (the buttons say why)
        if (cur && unsummed(cur)) return NO_UNDO;
        const customerId = seen ?? cur?.customerId;
        // a revoked token never comes back (the server refuses it too and makes its own)
        const token = (cur?.linkRevokedAt ? undefined : cur?.token) ?? tk ?? newToken();
        return mutate(
          "estimate.send",
          (d0) => {
            // #1304 (review): sending freezes the Terms (the server's t06_terms_on_lock the same)
            const now = new Date().toISOString();
            const frozen = withFrozenTerms(d0, id);
            const was = frozen.estimates.find((e) => e.id === id);
            // #5062: the client's language only when it goes from a draft; sent again — the status stays, the server writes nothing
            const d = was ? withEstimateLanguage(frozen, id, was.status === "draft" ? "sent" : was.status, now) : frozen;
            const est = d.estimates.find((e) => e.id === id);
            return {
              ...d,
              estimates: d.estimates.map((e) =>
                e.id === id
                  ? {
                      ...e, token, status: e.status === "draft" ? "sent" : e.status, sentAt: e.sentAt ?? goesAt(d, e.customerId, now),
                      // E2a: every send of a new version gets a fresh "valid until"; a revoked link is replaced by the new token
                      validUntil: e.status === "draft" ? validUntilFor(d.company, new Date(now)) : e.validUntil, linkRevokedAt: undefined,
                    }
                  : e,
              ),
              leads: est?.leadId
                ? d.leads.map((l) => (l.id === est.leadId && (l.status === "new" || l.status === "replied" || l.status === "booked") ? { ...l, status: "estimate_sent", lastActivityAt: now } : l))
                : d.leads,
            };
          },
          { k: "estimate.send", id, token, ...(customerId ? { customerId, opId: uid() } : {}) },
        );
      },
      saveEstimateTemplate: (t, opts) => {
        const clean = cleanEstimateTemplate(t);
        // a refusal is never queued (lesson of the director): no name, not the office, a server before the templates
        if (!clean || !canEditEstimateTemplates(role) || dbRef.current.estimateTemplatesMissing) return noop;
        // a starter (ifNew) already on the phone: nothing (a second tap; a second phone's after the next read)
        if (opts?.ifNew && (dbRef.current.estimateTemplates ?? []).some((x) => x.id === clean.id)) return noop;
        const base = opts?.baseRowVersion ?? (opts?.ifNew ? undefined : (dbRef.current.estimateTemplates ?? []).find((x) => x.id === clean.id)?.rowVersion);
        return mutate(
          "estimate.template",
          (d) => {
            const list = d.estimateTemplates ?? [];
            const old = list.find((x) => x.id === clean.id);
            // the server's row_version after this save, as far as the phone can tell (§12.7): an update +1; a new one —
            // insert 1, then the update 2; a starter (insert only, or a revived row) — not known
            // a new one: not known (a cost in it makes the server's own extra update — review №С1) until the next read
            const rowVersion = old?.rowVersion !== undefined ? old.rowVersion + 1 : undefined;
            const { rowVersion: _rv, ...rest } = clean;
            const next = { ...rest, uses: old?.uses ?? clean.uses, lastUsedAt: old?.lastUsedAt ?? clean.lastUsedAt, ...(rowVersion !== undefined ? { rowVersion } : {}) };
            return { ...d, estimateTemplates: old ? list.map((x) => (x.id === clean.id ? next : x)) : [...list, next] };
          },
          {
            k: "est.template.save", template: clean, ...(opts?.ifNew ? { ifNew: true } : {}),
            // every save of a template whose version the phone knows goes over it (rename, archive, «Отменить» too — review
            // №С2); the builder gives the version it opened on
            ...(base !== undefined ? { baseRowVersion: base } : {}),
            ...(opts?.clearCosts?.length ? { clearCosts: opts.clearCosts } : {}),
          },
        );
      },
      estimateTerms: (at) => termsForNew(dbRef.current, at),
      estimateTermsOnClientChange: (current, at) => termsOnClientChange(dbRef.current, current, at.from, at.to),
      saveEstimate: ({ id, customerId: customerId0, propertyId: propertyId0, title, doc: doc0, leadId: leadId0, templateId: templateId0, base: base0, clientFrom: clientFrom0, auto, drawing, now }) => {
        const prev = dbRef.current.estimates.find((e) => e.id === id);
        if (prev?.status === "approved") return NO_UNDO;
        // #5461: the app's own recount is of a draft only — a sent one never becomes a draft by itself
        if (auto && prev?.status !== "draft") return NO_UNDO;
        // #2406: the client of an estimate that went out is not changed by a save (the screen does not offer it; this is the other way in)
        const { customerId, propertyId, from: clientFrom } = clientOfSave(
          dbRef.current, prev, { customerId: customerId0, propertyId: propertyId0, ...(clientFrom0 ? { from: clientFrom0 } : {}) },
          !!prev && !canChangeEstimateClient(prev.status),
        );
        // #1138: a tech makes a new estimate only where the server lets him (estimates_insert — a property he works at);
        // elsewhere it would vanish behind «нет доступа» after saving (demo) or be refused (cloud)
        if (!prev && !canMakeEstimateAt(dbRef.current, { role, mode, me: dbRef.current.me }, propertyId)) return NO_UNDO;
        // as it may be counted and shown (Р3, Р4) before it is counted and saved
        const norm = normalizeDoc(doc0).doc;
        // #1304: a new estimate without Terms (a module, a template, an editor that did not set them) takes the company's
        // default in the client's language; an existing one never gets the key here (its client keeps seeing the default)
        const withTerms = !prev && norm.terms === undefined ? { ...norm, terms: termsForNew(dbRef.current, { customerId, leadId: leadId0 }).text } : norm;
        const kept = docForSave(prev?.status, withTerms, uid);
        // #5555: the modules' pages for the client are of the very lines that are saved
        const saved = { ...kept, doc: withModulePages(dbRef.current, { id, customerId, propertyId, doc: kept.doc }) };
        const linesFrom = saved.linesFrom;
        // the mark of «the last estimate» goes into the document itself (the server's rows have no save time of their own)
        const savedAt = new Date().toISOString();
        const doc: EstimateDoc = { ...saved.doc, savedAt };
        const sum = summarize(doc);
        const versionId = uid();
        const work = { statusId: uid(), at: savedAt };
        return mutate(
          "estimate.save",
          (d) => {
            const next: Estimate = {
              ...(prev ?? {}),
              // #5243: the link made for the first client is not the second one's (the server: t28_estimate_link_client)
              ...(prev && prev.customerId !== customerId ? { token: undefined, linkEndedAt: savedAt } : {}),
              id, customerId, propertyId, clientUnsent: unsentClient(prev, { customerId, propertyId }, clientFrom), title, doc, status: "draft", ...sum, leadId: leadId0 ?? prev?.leadId,
              // who made it (the server's created_by: a tech keeps seeing his own, estimates_select — #1138)
              createdBy: prev ? prev.createdBy : d.me,
              savedAt,
              lastSave: undefined,
              // E3: an estimate keeps the template it was made from; a new one from a template counts one use (demo too)
              templateId: prev ? prev.templateId : templateId0,
              // «don't sign — change it»: the client signs the new version again (the old signature stays on the server)
              ...(prev?.status === "awaiting_countersign" ? { approval: undefined, signature: undefined } : {}),
              sentAt: prev?.status === "draft" ? prev.sentAt : undefined,
              // #3058: an estimate that went out remembers it after an edit (the server keeps sent_version_id; the version's sent_at goes)
              lastSentAt: laterIso(prev?.lastSentAt, prev?.sentAt),
              // a new estimate takes the direction of its lead / client / company (S16); an existing one keeps its own
              serviceCategoryId: prev ? prev.serviceCategoryId : inheritCategory(d, { kind: "estimate", leadId: leadId0, customerId }),
            };
            const used = !prev && templateId0
              ? { estimateTemplates: (d.estimateTemplates ?? []).map((t) => (t.id === templateId0 ? { ...t, uses: (t.uses ?? 0) + 1, lastUsedAt: new Date().toISOString() } : t)) }
              : {};
            const withEst = { ...d, ...used, estimates: prev ? d.estimates.map((e) => (e.id === id ? next : e)) : [...d.estimates, next] };
            // #4529: a new estimate on a lead, or a lead given to it — the lead is «На связи» (as the server's t60 on estimates)
            return !prev || prev.leadId !== next.leadId ? leadWorkNext(withEst, next.leadId, work, "estimate") : withEst;
          },
          { k: "estimate.save", id, versionId, ...(auto ? { auto: true as const } : drawing ? { drawing } : {}), ...((base0 === undefined ? prev?.serverVersion : base0) ? { base: (base0 === undefined ? prev?.serverVersion : base0)! } : {}), customerId, propertyId, ...(clientFrom ? { clientFrom } : {}), leadId: leadId0 ?? prev?.leadId, templateId: prev ? prev.templateId : templateId0, title, doc: storedDoc(doc), costs: costsOf(doc), ...(linesFrom ? { linesFrom } : {}), totalCents: sum.totalCents, depositCents: sum.depositCents, marginPct: sum.marginPct, ...(prev?.status === "awaiting_countersign" ? { fromStatus: "awaiting_countersign" as const, ...withSignedOption(prev) } : {}) },
          now ? { now } : undefined,
        );
      },
      approveEstimate: (id, a, seen, shown) => {
        const e = dbRef.current.estimates.find((x) => x.id === id);
        if (e && seen && !sameClient(dbRef.current, seen, e.customerId)) return NO_UNDO; // #5243
        if (!e?.doc || e.status === "approved" || e.status === "awaiting_countersign") return NO_UNDO;
        if (unsummed(e)) return NO_UNDO; // #5314: nothing to sign until the client has chosen
        // on site the client signs on an employee's device: only someone who may sign contracts (server: the same)
        if (a.channel === "on_site" && !canCountersign(dbRef.current, dbRef.current.me)) return NO_UNDO;
        if (a.channel === "on_site") a = { ...a, deviceUserId: dbRef.current.me };
        const token = e.token ?? newToken();
        const ids = { jobId: jobOfEstimate(dbRef.current, id)?.id ?? uid(), invoiceId: uid() };
        const now = new Date().toISOString();
        return mutate("estimate.approve", (d) => withTaxSplit(clientSigned(withFrozenTerms(d, id), id, a, ids, now, token), ids.invoiceId), {
          k: "estimate.approve", id, customerId: seen ?? e.customerId, opId: uid(), token, optionId: a.optionId, addonIds: a.addonIds, signer: a.signerName, svg: a.signature, channel: a.channel, jobId: ids.jobId, invoiceId: ids.invoiceId, ...(shown ? { shown } : {}),
          // #1147: on site, the total the client saw (the option with its add-ons, as summarize counts it — the server the same)
          ...(a.channel === "on_site" ? { totalCents: summarize(e.doc, a).totalCents } : {}),
        });
      },
      countersignEstimate: (id, signature) => {
        const d0 = dbRef.current;
        const e = d0.estimates.find((x) => x.id === id);
        if (!e || e.status !== "awaiting_countersign" || !canCountersign(d0, d0.me)) return NO_UNDO;
        const now = new Date().toISOString();
        // the same ids on the phone and the server (the client may have signed on the page: no ids were stored then)
        const ids = { jobId: jobOfEstimate(d0, id)?.id ?? e.approval?.jobId ?? uid(), invoiceId: e.approval?.invoiceId ?? uid() };
        // the saved signature (one tap) or one drawn now (the server saves it as the new own signature)
        const saved = typeof signature === "string" ? undefined : (d0.memberSignatures ?? []).find((s) => s.id === signature.savedId && s.userId === d0.me && !s.revokedAt);
        if (typeof signature !== "string" && !saved) return NO_UNDO;
        const svg = typeof signature === "string" ? signature : saved!.svg;
        return mutate(
          "estimate.countersign",
          (d) => withTaxSplit(companySigned(d, id, { userId: d.me, signature: svg, method: saved ? "saved" : "drawn", title: saved?.title }, ids, now, (x) => (modeRef.current === "demo" ? nextInvoiceNumber(x) : undefined), (x) => (modeRef.current === "demo" ? nextJobNumber(x) : undefined)), ids.invoiceId),
          { k: "estimate.countersign", id, customerId: e.customerId, opId: uid(), svg: saved ? undefined : svg, memberSignatureId: saved?.id, jobId: ids.jobId, invoiceId: ids.invoiceId },
        );
      },
      saveMySignature: (svg, name, title) => {
        if (svg.length < 3 || !name.trim()) return NO_UNDO;
        const sig = { id: uid(), userId: dbRef.current.me, svg, name: name.trim(), title: title?.trim() || undefined };
        return mutate("member.signature", (d) => savedSignature(d, sig, new Date().toISOString()), { k: "member.signature", ...sig });
      },
      updateMember: (id, patch) => {
        const d0 = dbRef.current;
        // security-check #98: check the role before applying — offline must not show an edit the server refuses
        if (!d0.members.some((m) => m.id === id) || !canEditMember(d0, d0.me)) return NO_UNDO;
        // the right to sign: owner only (the server refuses others too)
        const p = { ...patch, canSignContracts: canGrantSign(d0, d0.me) ? patch.canSignContracts : undefined };
        return mutate(
          "member.update",
          (d) => ({
            ...d,
            members: d.members.map((m) =>
              m.id === id
                ? { ...m, ...(p.title !== undefined ? { title: p.title.trim() || undefined } : {}), ...(p.hisNumber !== undefined ? { hisNumber: p.hisNumber.trim() || undefined } : {}), ...(p.canSignContracts !== undefined ? { canSignContracts: p.canSignContracts } : {}) }
                : m,
            ),
          }),
          { k: "member.update", id, title: p.title, hisNumber: p.hisNumber, canSignContracts: p.canSignContracts },
        );
      },
      declineCountersign: (id, text) => {
        const e = dbRef.current.estimates.find((x) => x.id === id);
        if (!e || e.status !== "awaiting_countersign" || !text.trim() || !canManageLink(dbRef.current, dbRef.current.me)) return NO_UNDO;
        return mutate("estimate.decline", (d) => companyDeclined(d, id, text), { k: "estimate.decline", id, text: text.trim() });
      },
      reopenEstimate: (id, reason) => {
        const e = dbRef.current.estimates.find((x) => x.id === id);
        if (!e || e.status !== "awaiting_countersign" || !canManageLink(dbRef.current, dbRef.current.me)) return NO_UNDO;
        return mutate("estimate.reopen", (d) => reopened(d, id), { k: "estimate.reopen", id, reason: reason.trim(), ...withSignedOption(e) });
      },
      revokeEstimateLink: (id) => {
        const e = dbRef.current.estimates.find((x) => x.id === id);
        // the server allows the director and the office only (revoke_estimate_link)
        if (!e?.token || e.linkRevokedAt || !canManageLink(dbRef.current, dbRef.current.me)) return NO_UNDO;
        const now = new Date().toISOString();
        // the phone keeps the old token marked revoked: the page says "not valid" at once, the next send makes a new one
        return mutate("estimate.revoke", (d) => ({ ...d, estimates: d.estimates.map((x) => (x.id === id ? { ...x, linkRevokedAt: now, linkEndedAt: now } : x)) }), {
          k: "estimate.revoke", id,
        });
      },
      leadEstimateTarget: (leadId, want, answer) => leadTarget(leadId, want, answer),
      linkLeadToClient,
      moveLeadClient,
      leadEstimatePlan: (leadId, want, answer) => leadPlan(leadId, want, answer),
      // #1138: may the person make a new estimate at this property (a tech: where he works — estimates_insert); a module
      // asks before it writes anything for an estimate (review of #1169 Б1)
      mayMakeEstimateAt: (propertyId) => canMakeEstimateAt(dbRef.current, { role, mode, me: dbRef.current.me }, propertyId),
      convertLead: (leadId, reasonText, answer) => {
        const d0 = dbRef.current;
        const l = d0.leads.find((x) => x.id === leadId);
        if (!l || l.status === "won") return NO_UNDO;
        // #4841: a lead of a person who is a client already goes to that client first (`lead.link`), then is won there — no second client
        if (!l.customerId && answerStops(d0, answer)) return NO_UNDO;
        const link = !l.customerId ? leadLinkPlan(d0, l, undefined, answer) : null;
        // #5331: the lead has an address and its client no property — it is made at that client, as for an estimate of the lead
        const place = !link && hasAddress(l) ? leadOwnClientPlan(d0, l) : null;
        const own = place && place !== "stop" ? place : null;
        const undoLink = link ? writeLeadLink(l, link, !!answer && "link" in answer) : own ? writeLeadLink(l, own) : NO_UNDO;
        const linkedCustomer = link ? link.customer.id : l.customerId;
        const needCustomer = !linkedCustomer;
        // #5331: no address — no property (never an id of one that is not made: the server refuses the lead's link to it)
        const propertyId = (link ?? own ?? l).propertyId ?? (needCustomer && hasAddress(l) ? uid() : undefined);
        const ids = { customerId: linkedCustomer ?? uid(), contactId: uid(), noteId: uid(), ...(propertyId ? { propertyId } : {}) };
        const now = new Date().toISOString();
        const undoConvert = mutate(
          "lead.convert",
          (d) => ({
            ...d,
            customers: needCustomer
              ? [...d.customers, { id: ids.customerId, number: modeRef.current === "demo" ? nextClientNumber(d) : undefined, name: l.name, phone: l.phone, email: l.email, sourceId: l.sourceId, balanceCents: 0, status: "active", people: clientPeopleFromLead(l, ids.contactId) }]
              : d.customers.map((c) => (c.id === ids.customerId ? { ...c, status: statusAfterManualWin(c.status) } : c)),
            properties: needCustomer && propertyId ? [...d.properties, { id: propertyId, customerId: ids.customerId, address: l.address ?? "", city: cityLine({ city: l.city, state: l.state, zip: l.zip }), place: { city: l.city, state: l.state, zip: l.zip }, stories: 1 }] : d.properties,
            leads: d.leads.map((x) => (x.id === leadId ? { ...x, status: "won", wonVia: "manual", customerId: ids.customerId, ...(propertyId ? { propertyId } : {}), lastActivityAt: now } : x)),
            notes: [{ id: ids.noteId, subjectType: "customer", subjectId: ids.customerId, body: reasonText, visibility: "team", pinned: false, authorId: d.me, at: now }, ...d.notes],
          }),
          {
            k: "lead.convert", leadId, needCustomer, ...ids, ...(needCustomer ? { language: requestLanguage(l) } : {}), name: l.name, phone: l.phone, email: l.email, sourceId: l.sourceId, address: l.address ?? "", city: l.city, state: l.state, zip: l.zip, note: reasonText,
          },
        );
        return link || own ? undoTogether([undoLink, undoConvert]) : undoConvert;
      },
      addCustomer: (x) => {
        // #5331: no address — no property (it comes with «Добавить адрес», or with the first estimate or visit of his lead)
        const propertyId = hasAddress(x) ? uid() : undefined;
        const ids = { customerId: uid(), contactId: uid(), ...(propertyId ? { propertyId } : {}) };
        // #4503: the author and the time, as the server will keep them (created_by / created_at) — «Клиент добавлен · кто»
        const made = { createdBy: dbRef.current.me, createdAt: new Date().toISOString() };
        // #5046: a picked language lives on the main person (contacts.preferred_language), under the id the server will keep
        const person = { id: ids.customerId, name: x.name, phone: x.phone, email: x.email, sourceId: x.sourceId, balanceCents: 0 };
        const people = x.language ? clientPeople(person).map((y) => ({ ...y, id: ids.contactId, language: x.language })) : undefined;
        const undo = mutate(
          "customer.create",
          (d) => ({
            ...d,
            customers: [
              ...d.customers,
              { id: ids.customerId, number: modeRef.current === "demo" ? nextClientNumber(d) : undefined, name: x.name, phone: x.phone, email: x.email, sourceId: x.sourceId, balanceCents: 0, status: "active", ...(people ? { people } : {}), ...made },
            ],
            properties: propertyId ? [...d.properties, { id: propertyId, customerId: ids.customerId, address: x.address, city: x.city, stories: 1, ...made }] : d.properties,
          }),
          { k: "customer.create", ...ids, ...x },
        );
        return { id: ids.customerId, propertyId, undo };
      },
      saveCustomerPeople,
      setCustomerTags: (id, tagIds) =>
        mutate("customer.tags", (d) => ({ ...d, customers: d.customers.map((c) => (c.id === id ? { ...c, tagIds } : c)) }), { k: "customer.tags", id, tagIds }),
      // #3044: a client who owes is never made inactive — whatever screen asks (the header, the list's swipe); the screen says why
      setCustomerStatus: (id, status, reason) =>
        status === "archived" && !canArchive(dbRef.current, id)
          ? NO_UNDO
          : mutate(
          "customer.status",
          (d) => ({ ...d, customers: d.customers.map((c) => (c.id === id ? { ...c, status, statusReason: status === "do_not_service" ? reason : undefined } : c)) }),
          {
            k: "customer.status", id, status, reason: status === "do_not_service" ? reason : undefined,
            // #5119: out of the archive only — a «do not service» another phone has set meanwhile is never lifted by it.
            // His own change still waits here: the server may hold another status yet, so this one goes unconditioned, as before
            ...(status === "active" && dbRef.current.customers.find((c) => c.id === id)?.status === "archived" && !outboxRef.current.some((o) => o.op.k === "customer.status" && o.op.id === id) ? { from: "archived" as const } : {}),
          },
        ),
      // a repeat (a double tap, the pair already merged / marked) queues nothing: a second op would outlive its «Отменить»
      mergeCustomers: (keepId, dropId) => {
        if (mergeCustomersDb(dbRef.current, keepId, dropId) === dbRef.current) return NO_UNDO;
        return mutate("customer.merge", (d) => mergeCustomersDb(d, keepId, dropId), { k: "customer.merge", keepId, dropId });
      },
      markNotDuplicate: (aId, bId) => {
        if (markNotDuplicateDb(dbRef.current, aId, bId) === dbRef.current) return NO_UNDO;
        return mutate("customer.notDup", (d) => markNotDuplicateDb(d, aId, bId), { k: "customer.notDup", id: aId, otherId: bId });
      },
      saveServiceCategory: (cat) => {
        const id = cat.id ?? uid();
        const list = dbRef.current.serviceCategories;
        const prev = list.find((x) => x.id === id);
        const position = cat.position ?? prev?.position ?? Math.max(-1, ...list.map((x) => x.position)) + 1;
        const next: ServiceCategory = { ...prev, ...cat, id, position };
        const undo = mutate(
          "serviceCategory.save",
          (d) => ({ ...d, serviceCategories: prev ? d.serviceCategories.map((x) => (x.id === id ? next : x)) : [...d.serviceCategories, next] }),
          { k: "serviceCategory.save", category: next, isNew: !prev },
        );
        return { id, undo };
      },
      addJob: (x) => {
        const id = uid();
        const undo = mutate("job.create", (d) => withNewJob(d, id, x, modeRef.current === "demo"), {
          k: "job.create", id, customerId: x.customerId, propertyId: x.propertyId, title: x.title.trim(),
          description: x.description?.trim() || null, jobTypeId: x.jobTypeId ?? null, serviceCategoryId: x.serviceCategoryId ?? null,
        });
        return { id, undo };
      },
      completeJob: (jobId) => mutate("job.complete", (d) => withJobDone(d, jobId), { k: "job.complete", id: jobId }),
      saveJobLine: (line, isNew) => {
        const back = lineSaveUndo(dbRef.current, line);
        mutate("jobLine.save", (d) => withJobLine(d, line), { k: "jobLine.save", line, isNew });
        // the save may already be on the server: «Отменить» is its own step back (a new line is removed, an edit undone)
        const after = (now: DB) => (back.k === "remove" ? withoutJobLine(now, back.id) : withJobLine(now, back.line));
        // e.g. an invoice went out after the raise: going back below it is refused here as on the server (t19)
        // on a given state (undoTogether asks on the state after its other parts), or now
        const ready = (v?: unknown) => {
          const d = (v as DB | undefined) ?? dbRef.current;
          return !lineChangeRefusal(d, after(d), line.jobId);
        };
        return markUndo(() => {
          if (!ready()) return false;
          if (back.k === "remove") mutate("jobLine.remove", (d) => withoutJobLine(d, back.id), { k: "jobLine.remove", id: back.id });
          else mutate("jobLine.save", (d) => withJobLine(d, back.line), { k: "jobLine.save", line: back.line, isNew: false });
          return true;
        }, ready);
      },
      removeJobLine: (id) => {
        const line = (dbRef.current.jobLines ?? []).find((l) => l.id === id);
        if (!line) return markUndo(() => false);
        mutate("jobLine.remove", (d) => withoutJobLine(d, id), { k: "jobLine.remove", id });
        // the removal may already be on the server: «Отменить» puts the line back as its own step
        const ready = (v?: unknown) => {
          const d = (v as DB | undefined) ?? dbRef.current;
          return !lineChangeRefusal(d, withJobLine(d, line), line.jobId);
        };
        return markUndo(() => {
          if (!ready()) return false;
          mutate("jobLine.restore", (d) => withJobLine(d, line), { k: "jobLine.restore", id });
          return true;
        }, ready);
      },
      setJobTax: (jobId, tax) => {
        const prev = taxBefore(dbRef.current, jobId);
        // #795 PR-3: each write says what it was made from (the store at that moment) — another phone's tax meanwhile is refused
        mutate("job.update", (d) => withJobTax(d, jobId, tax), { k: "job.update", id: jobId, ...tax, was: prev });
        const ready = (v?: unknown) => {
          const d = (v as DB | undefined) ?? dbRef.current;
          return !lineChangeRefusal(d, withJobTax(d, jobId, prev), jobId);
        };
        return markUndo(() => {
          if (!ready()) return false;
          mutate("job.update", (d) => withJobTax(d, jobId, prev), { k: "job.update", id: jobId, ...prev, was: taxBefore(dbRef.current, jobId) });
          return true;
        }, ready);
      },
      setJobTags: (jobId, tagIds) => {
        // a tag switched off since cannot be put back (job_tags_insert): «Отменить» leaves it out
        const active = new Set(dbRef.current.tags.filter((x) => x.active).map((x) => x.id));
        const prev = (dbRef.current.jobs.find((j) => j.id === jobId)?.tagIds ?? []).filter((id) => active.has(id));
        // #795 PR-3: the tags the phone has when it writes (none known — no check)
        const put = (ids: ID[]) => {
          const base = dbRef.current.jobs.find((j) => j.id === jobId)?.tagIds;
          return mutate("job.tags", (d) => ({ ...d, jobs: d.jobs.map((j) => (j.id === jobId ? { ...j, tagIds: ids } : j)) }), { k: "job.tags", id: jobId, tagIds: ids, ...(base ? { base: [...base] } : {}) });
        };
        put(tagIds);
        return markUndo(() => (put(prev), true));
      },
      setJobType: (jobId, jobTypeId) => {
        const prev = dbRef.current.jobs.find((j) => j.id === jobId)?.jobTypeId ?? null;
        const put = (id: ID | null) =>
          mutate("job.type", (d) => ({ ...d, jobs: d.jobs.map((j) => (j.id === jobId ? { ...j, jobTypeId: id ?? undefined } : j)) }), {
            k: "job.update", id: jobId, jobTypeId: id, was: { jobTypeId: dbRef.current.jobs.find((j) => j.id === jobId)?.jobTypeId ?? null },
          });
        put(jobTypeId);
        return markUndo(() => (put(prev), true));
      },
      setJobCategory: (id, serviceCategoryId) =>
        mutate("job.category", (d) => ({ ...d, jobs: d.jobs.map((j) => (j.id === id ? { ...j, serviceCategoryId } : j)) }), {
          k: "job.category", id, serviceCategoryId: serviceCategoryId ?? null, was: { serviceCategoryId: dbRef.current.jobs.find((j) => j.id === id)?.serviceCategoryId ?? null },
        }),
      setEstimateCategory: (id, serviceCategoryId) =>
        mutate("estimate.category", (d) => ({ ...d, estimates: d.estimates.map((e) => (e.id === id ? { ...e, serviceCategoryId } : e)) }), { k: "estimate.category", id, serviceCategoryId: serviceCategoryId ?? null }),
      saveTag: (tg) => {
        const id = tg.id ?? uid();
        const position = tg.position ?? Math.max(0, ...dbRef.current.tags.map((x) => x.position)) + 1;
        const tag: Tag = { ...tg, id, position };
        const undo = mutate(
          "tag.save",
          (d) => ({ ...d, tags: d.tags.some((x) => x.id === id) ? d.tags.map((x) => (x.id === id ? tag : x)) : [...d.tags, tag] }),
          { k: "tag.save", tag },
        );
        return { id, undo };
      },
      updateCustomer: (id, patch, opened) => {
        // #795 PR-2: what the edited fields held when the editor opened — the server refuses a field changed meanwhile
        const from = opened === null ? undefined : opened ?? dbRef.current.customers.find((c) => c.id === id);
        return mutate("customer.update", (d) => ({ ...d, customers: d.customers.map((c) => (c.id === id ? applyCustomerPatch(c, patch) : c)) }), {
          k: "customer.update", id, ...patch, ...(from ? { was: customerWasOf(from, patch) } : {}),
        });
      },
      saveProperty: (p0) => {
        // #2065: an address with no state takes the company's (the server's column defaults to «CA» — no state of the core)
        const cs = (dbRef.current.company?.address.state ?? "").trim().toUpperCase();
        const p = p0.place && !p0.place.state?.trim() && cs ? { ...p0, place: { ...p0.place, state: cs } } : p0;
        const city = p.place ? cityLine(p.place) : p.city;
        // a quick address with no parts (a new job): the server row still gets the company's state, the city line stays as typed
        const opPlace = p.place ?? (cs ? { city: p.city, state: cs } : undefined);
        // #4503: a new address — its author and time (the server keeps the same: created_by / created_at); one there keeps its own
        const isNew = !dbRef.current.properties.some((x) => x.id === p.id);
        const next: Property = {
          ...p, city, address: p.address.trim(), unit: p.unit?.trim() || undefined, label: p.label?.trim() || undefined, accessNotes: p.accessNotes?.trim() || undefined,
          ...(isNew ? { createdBy: dbRef.current.me, createdAt: new Date().toISOString() } : {}),
        };
        const { gateCode: _g, createdBy: _b, createdAt: _a, ...row } = next;
        return mutate(
          "property.save",
          (d) => ({
            ...d,
            properties: d.properties.some((x) => x.id === p.id)
              ? d.properties.map((x) => (x.id === p.id ? { ...next, gateCode: x.gateCode } : x))
              : [...d.properties, next],
          }),
          // isNew: added through public.add_property (only an insert — the tech may add, never change, #4503)
          { k: "property.save", property: opPlace && !row.place ? { ...row, place: opPlace } : row, ...(isNew ? { isNew: true } : {}) },
        );
      },
      setGateCode: (propertyId, code) =>
        mutate(
          "property.gate",
          (d) => ({ ...d, properties: d.properties.map((x) => (x.id === propertyId ? { ...x, gateCode: code.trim() || undefined } : x)) }),
          { k: "property.gate", id: propertyId, code: code.trim() },
        ),
      updateProperty: (id, patch) =>
        mutate("property.update", (d) => ({ ...d, properties: d.properties.map((p) => (p.id === id ? { ...p, ...patch } : p)) }), { k: "property.update", id, ...patch }),
      addNote: (n) => {
        const id = uid();
        const at = new Date().toISOString();
        return mutate("note.add", (d) => ({ ...d, notes: [{ ...n, id, at, authorId: d.me, pinned: false }, ...d.notes] }), { k: "note.add", id, ...n });
      },
      updateNote: (id, patch) =>
        mutate(
          "note.update",
          (d) => ({
            ...d,
            notes: patch.deleted ? d.notes.filter((x) => x.id !== id) : d.notes.map((x) => (x.id === id ? { ...x, ...(patch.pinned !== undefined ? { pinned: patch.pinned } : {}), ...(patch.body !== undefined ? { body: patch.body } : {}) } : x)),
          }),
          { k: "note.update", id, ...patch },
        ),
      // the server's rules for properties first (features/catalogExtras.ts): a bad one never loses the whole save
      saveCatalogItem: (it0) => {
        const prev = dbRef.current.catalog.find((x) => x.id === it0.id);
        // РС-10: the link, the barcode and the direction as the server will keep them (the phone and the server the same)
        // #2437: another markup than the company's on an item «as the company» — its own from now on (the server's t14)
        const it1 = ownMarkupOnSave(prev, cleanCardFields(cleanSupplierLink(cleanCatalogItem(it0)), prev, dbRef.current), companyMarkupBps(dbRef.current.company));
        // #1807 (53-0б-2): a material whose price the server counts from a cost this person does not see keeps its price and
        // its kind, from any caller (the server would keep its own; the phone must not show another one meanwhile)
        const locked = !sees() && prev?.kind === "material" && !!prev.priceFromCost;
        const it2a = locked && prev ? { ...it1, kind: prev.kind, priceCents: prev.priceCents, placeholder: prev.placeholder } : it1;
        // #1913: joining a group, the item takes the group's price (the server does the same; review of PR2)
        const it2 = modeRef.current === "cloud" ? joinedGroup(dbRef.current.catalog, prev, it2a) : it2a;
        // #1913: an item of a price group — its price goes through the group (catalog.groupPrice: the whole group, against
        // what the phone saw); the rest of the item goes as before, without the price fields
        const viaGroup = modeRef.current === "cloud" && !!prev && !!priceGroupOf(prev) && priceGroupOf(it2) === priceGroupOf(prev) && groupPriceChanged(prev, it2);
        // a cost cleared (it had one, now none) is not a group write: the item's own save clears it and the server spreads that
        // to the group (catalog_set_group_price keeps a value it is not given — review of PR2 №2)
        const cleared = !!prev && ((prev.costCents != null && it2.costCents == null) || (prev.vendorTaxBps != null && it2.vendorTaxBps == null) || (prev.markupBps != null && it2.markupBps == null));
        const it = viaGroup && prev
          ? { ...it2, priceCents: prev.priceCents, placeholder: prev.placeholder, ...(cleared ? {} : { costCents: prev.costCents, vendorTaxBps: prev.vendorTaxBps, markupBps: prev.markupBps }) }
          : it2;
        const groupUndo = viaGroup && prev
          ? () => groupPriceWrite(cleared ? { ...prev, costCents: it2.costCents, vendorTaxBps: it2.vendorTaxBps, markupBps: it2.markupBps } : prev,
              cleared ? { priceCents: it2.priceCents, placeholder: !!it2.placeholder } : { priceCents: it2.priceCents, placeholder: !!it2.placeholder, costCents: it2.costCents, vendorTaxBps: it2.vendorTaxBps, markupBps: it2.markupBps })
          : null;
        // 19 §9: only the cost fields changed here go to the server — a phone without costs never erases them
        const costs = catalogCostChange(prev, it);
        // spec 36: the phone's own history row, shown at once (the server writes its own; the next read replaces the list)
        const hist = !sees() ? null : localHistoryEntry(prev, it, uid(), new Date().toISOString());
        // РС-10: the price and markup change too (the card shows «было → стало» at once, offline as well)
        const now = new Date().toISOString();
        const priceHist = !sees() ? [] : localPriceEntries(prev, it, uid, now, dbRef.current.me ?? undefined);
        // on the phone: changed now, by me (the server writes its own); in the queue: never these columns
        const local: CatalogItem = { ...it, updatedAt: now, ...(dbRef.current.me ? { updatedBy: dbRef.current.me } : {}), ...(prev ? {} : { createdAt: now, ...(dbRef.current.me ? { createdBy: dbRef.current.me } : {}) }) };
        const undoItem = mutate(
          "catalog.save",
          (d) => ({
            ...d,
            catalog: d.catalog.some((x) => x.id === it.id) ? d.catalog.map((x) => (x.id === it.id ? local : x)) : [...d.catalog, local],
            ...(hist ? { costHistory: [hist, ...(d.costHistory ?? [])] } : {}),
            ...(priceHist.length ? { priceHistory: [...priceHist, ...(d.priceHistory ?? [])] } : {}),
          }),
          // #1958 (а): the cost goes over what the phone saw (catalog_set_item_costs), never over whatever is there
          { k: "catalog.save", item: itemForSave(it), costs, ...withCostsSeen(prev, costs), ...withFields(prev, it) },
        );
        if (!groupUndo) return undoItem;
        return undoTogether([undoItem, groupUndo()]);
      },
      saveGroupPrice: (itemId, v) => {
        const prev = dbRef.current.catalog.find((x) => x.id === itemId);
        return prev ? groupPriceWrite(prev, v) : NO_UNDO;
      },
      saveSupplier: (x0) => {
        const x = cleanSupplier(x0);
        const d0 = dbRef.current;
        if (!x || !canSeeSuppliers(role) || d0.suppliersLegacy) return noop;
        const before = (d0.suppliers ?? []).find((y) => y.id === x.id);
        const put = (v: Supplier | undefined) =>
          mutate(
            "supplier.save",
            (d) => {
              const list = d.suppliers ?? [];
              if (!v) return { ...d, suppliers: list.filter((y) => y.id !== x.id) };
              return { ...d, suppliers: list.some((y) => y.id === v.id) ? list.map((y) => (y.id === v.id ? v : y)) : [...list, v] };
            },
            v ? { k: "supplier.save", supplier: v } : undefined,
          );
        const undoSup = put(x);
        // a rename: the name goes into `vendor` of its items too (sales, the tech and old phones read only that; spec 36 §1в)
        const renamed = before && before.name !== x.name
          ? itemsOfSupplier(dbRef.current, x.id).filter((it) => it.vendor !== x.name).map((it) => ({ prev: it, next: { ...it, vendor: x.name } }))
          : [];
        const undoItems = saveItemsBoth(renamed);
        // «Отменить» (rule 5): the supplier and its items' new name, all or none (Б1)
        return undoTogether([undoSup, undoItems]);
      },
      setSupplierTax: (id, taxBps) => {
        const d0 = dbRef.current;
        const x = (d0.suppliers ?? []).find((y) => y.id === id);
        if (!x || !canSeeSuppliers(role) || !sees(d0) || d0.suppliersLegacy || x.taxBps === taxBps) return noop;
        const seen = x.taxBps ?? null;
        // the items that carry a cost follow the supplier at once (the server does the same in the transaction of the op: t95)
        return mutate(
          "supplier.tax",
          (d) => ({
            ...d,
            suppliers: (d.suppliers ?? []).map((y) => (y.id === id ? { ...y, taxBps } : y)),
            catalog: taxBps === undefined ? d.catalog : d.catalog.map((c) => (c.supplierId === id && c.costCents !== undefined ? { ...c, vendorTaxBps: taxBps } : c)),
          }),
          { k: "supplier.tax", supplierId: id, taxBps: taxBps ?? null, seenBps: seen },
        );
      },
      setSupplierActive: (id, active) => {
        const x = (dbRef.current.suppliers ?? []).find((y) => y.id === id);
        if (!x || !canSeeSuppliers(role) || dbRef.current.suppliersLegacy) return noop;
        const next = { ...x, active };
        // «Отменить» (rule 5): its own change back while its op waits in the queue (Б1: no reverse op over others' changes)
        return mutate("supplier.save", (d) => ({ ...d, suppliers: (d.suppliers ?? []).map((y) => (y.id === id ? next : y)) }), { k: "supplier.save", supplier: next });
      },
      makeJobOrders: (jobId) => {
        const none = { made: 0, updated: 0, waits: [], unreadable: [], undo: noop };
        const reason = draftsRefused(jobId);
        if (reason === "role" || reason === "old_server") return { ids: [], ...none, reason };
        // the need cannot be told: nothing is made or changed, the drafts there are can be opened
        if (reason) return { ids: ordersOfJob(dbRef.current, jobId).filter((x) => x.status === "draft" && x.lines.length).map((x) => x.id), ...none, reason };
        const plan = orderPlan(jobId);
        const { made, undos } = applyPlan(jobId, plan);
        return {
          ids: [...made, ...plan.open], made: made.length, updated: plan.change.length, waits: plan.rows.filter((r) => !r.ready && !r.skipped).map((r) => r.key),
          unreadable: plan.unreadable, undo: undoTogether(undos),
        };
      },
      jobOrderPlan: (jobId) => orderPlan(jobId),
      syncJobDrafts,
      settleDraftLine: (orderId, lineId, how) => {
        const jobId = (dbRef.current.purchaseOrders ?? []).find((x) => x.id === orderId)?.jobId;
        const no = jobId ? draftsRefused(jobId) : "need_unknown";
        if (!jobId || no) return { ok: false, reason: no ?? "need_unknown" };
        if (how === "move") {
          if (!orderPlan(jobId).elsewhere.some((x) => x.orderId === orderId && x.lineId === lineId)) return { ok: false, reason: "not_behind" };
          const plan = orderPlan(jobId, { noNew: true, move: lineId });
          // his number in another pack: still not moved by itself
          if (plan.elsewhere.some((x) => x.lineId === lineId)) return { ok: false, reason: "not_behind" };
          return { ok: true, undo: undoTogether(applyPlan(jobId, plan).undos) };
        }
        const r = settledLine(...needOf(jobId), planOptions(), orderId, lineId, how);
        return r ? { ok: true, undo: putOrder(r.order, r.removed, { jobId }) } : { ok: false, reason: "not_behind" };
      },
      answerEarlierOrders: (jobId, what, qty) => decideMaterial(jobId, (n) => answerEarlier(...n, what, qty)),
      answerNeed: (jobId, what, by) => decideMaterial(jobId, (n) => answerNeed(...n, what, by)),
      setJobMaterial: (jobId, what, decision) => decideMaterial(jobId, (n) => decide(...n, what, decision)),
      savePurchaseOrder: (form, basket) => {
        const d0 = dbRef.current;
        if (!canEditOrders(role) || d0.purchaseOrdersLegacy) return noop;
        const prev = (d0.purchaseOrders ?? []).find((x) => x.id === form.id);
        // #5318: the form was opened on a draft, and the order is not one any more (sent, cancelled from another phone): it stays as it is, a
        // card says so and keeps what was typed. The same: the phone's order is the refused one (isUnreadOrder), or the form was opened on one sending
        // and another phone's is here now
        const wasDraft = !!prev && form.status === "draft" && prev.status !== "draft";
        const otherSending = prev?.status === "sent" && form.status === "sent" && !!prev.sentAt && !!form.sentAt && Date.parse(prev.sentAt) !== Date.parse(form.sentAt);
        // #5411: opened on a sent order, and the sending is taken back meanwhile: the save would send the draft
        const takenBack = prev?.status === "draft" && form.status === "sent";
        if (prev && (wasDraft || takenBack || otherSending || isUnreadOrder(prev))) {
          const op: PoOp = { k: "po.save", order: form, removedLineIds: [] };
          if (isUnreadOrder(prev)) refuseUnread(prev, op);
          else refuseOrder(prev, op, takenBack ? "po_unsent" : otherSending ? "po_sent_twice" : prev.status === "sent" ? "po_sent" : prev.status === "cancelled" ? "po_cancelled" : "po_receiving");
          // «Отправить» saves and sends in one tap: its PDF would be of this form
          staleForm.current = form.id;
          queueMicrotask(() => { staleForm.current = null; });
          return noop;
        }
        const came = basket ? (prev?.lines ?? []).filter((l) => !basket.includes(l.id) && !form.lines.some((x) => x.id === l.id)) : [];
        const o = came.length ? { ...form, lines: [...form.lines, ...came] } : form;
        if (prev && !linesEditable(prev) && JSON.stringify(prev.lines) !== JSON.stringify(o.lines)) return noop;
        // #5314: a save is no way round sendPurchaseOrder
        if (o.status !== "draft" && (!prev || prev.status === "draft") && orderHold(d0, { ...o, status: "draft" })) return noop;
        const removed = (prev?.lines ?? []).filter((l) => !o.lines.some((x) => x.id === l.id)).map((l) => l.id);
        // spec 90 §3.1: the basket in a draft is «do not order» — else the next «Order» would bring the line back
        const jobId = o.jobId;
        // …said and kept also while the drafts are not counted (a choice is open, the need is not known, the job is finished): they will be
        const dropped = basket?.length && prev?.status === "draft" && o.status === "draft" && jobId && jobId === prev.jobId && !d0.jobMaterialsLegacy
          ? droppedNeeds(...needOf(jobId), prev, o, /^(not_chosen|need_unknown)$/.test(draftsRefused(jobId) ?? "")) : [];
        const undos = [putOrder({ ...o, lines: honest(o).map((l, i) => ({ ...l, position: i })) }, removed)];
        for (const { units, ...what } of dropped) {
          const r = writeDecision(jobId!, units ? refuseUnits(dbRef.current, jobId!, what, units) : decide(...needOf(jobId!), what, { skipped: true }));
          if (r.ok) undos.push(r.undo);
        }
        return undos.length > 1 ? undoTogether(undos) : undos[0]!;
      },
      sendPurchaseOrder: (id) => {
        const d0 = dbRef.current;
        const o = (d0.purchaseOrders ?? []).find((x) => x.id === id);
        const sup = o?.supplierId ? (d0.suppliers ?? []).find((x) => x.id === o.supplierId) : undefined;
        if (staleForm.current === id) return null;
        if (!o || !sup || !o.lines.length || !canEditOrders(role) || !(o.status === "draft" || o.status === "sent")) return null;
        if (isUnreadOrder(o)) {
          refuseUnread(o, { k: "po.save", order: o, removedLineIds: [], send: true });
          return null;
        }
        // #5314: something in the job's drawing is not chosen: the order would go without it (the screen leads to the choice)
        if (orderHold(d0, o)) return null;
        const sent: PurchaseOrder = {
          ...o, lines: linesToSend({ status: o.status, lines: honest(o) }, d0.catalog), status: "sent", revision: o.revision + 1, sentAt: new Date().toISOString(),
          supplierName: sup.name, supplierPhone: sup.phone, supplierEmail: sup.email, supplierAddress: sup.address,
        };
        putOrder(sent, [], undefined, true);
        // with the version the phone counted (unsendPurchaseOrder)
        return (dbRef.current.purchaseOrders ?? []).find((x) => x.id === id) ?? sent;
      },
      unsendPurchaseOrder: (sent) => {
        const rowVersion = sent.rowVersion;
        if (!canEditOrders(role) || sent.status !== "sent" || sent.revision !== 1 || rowVersion === undefined || isUnreadOrder(sent)) return noop;
        return markUndo(() => {
          const cur = (dbRef.current.purchaseOrders ?? []).find((x) => x.id === sent.id);
          if (!cur || cur.status !== "sent" || cur.rowVersion !== rowVersion || Date.parse(cur.sentAt ?? "") !== Date.parse(sent.sentAt ?? "")) return undefined;
          const draft = { ...withoutSending(cur), rowVersion: rowVersion + 1 };
          mutate("po.unsend", (d) => ({ ...d, purchaseOrders: (d.purchaseOrders ?? []).map((x) => (x.id === cur.id ? draft : x)) }), { k: "po.unsend", id: cur.id, rowVersion });
          return true;
        });
      },
      cancelPurchaseOrder: (id) => {
        const o = (dbRef.current.purchaseOrders ?? []).find((x) => x.id === id);
        if (!o || !canEditOrders(role) || !canMove(o.status, "cancelled")) return;
        if (isUnreadOrder(o)) refuseUnread(o, { k: "po.save", order: { ...o, status: "cancelled" }, removedLineIds: [] });
        else putOrder({ ...o, status: "cancelled" }, []);
      },
      receivePurchaseOrder: (id, lines) => {
        const o = (dbRef.current.purchaseOrders ?? []).find((x) => x.id === id);
        if (!o || !canReceive(role) || !["sent", "partially_received", "received"].includes(o.status)) return noop;
        // a received order is changed by the office only (director 08.11, #461 №3; po_receive refuses the tech)
        if (o.status === "received" && !canEditOrders(role)) return noop;
        if (isUnreadOrder(o)) {
          refuseUnread(o, { k: "po.receive", id, lines });
          return noop;
        }
        const apply = (src: PurchaseOrder, ls: { id: ID; received: string }[]) => {
          const next = { ...src, lines: src.lines.map((l) => { const r = ls.find((x) => x.id === l.id); return r ? { ...l, receivedQty: r.received } : l; }) };
          const st = statusAfterReceive(next);
          const done = {
            ...next, status: st, ...(st === "received" ? { receivedAt: new Date().toISOString() } : { receivedAt: undefined }),
            ...(src.rowVersion !== undefined ? { rowVersion: src.rowVersion + 1 } : {}),
          };
          mutate("po.receive", (d) => ({ ...d, purchaseOrders: (d.purchaseOrders ?? []).map((x) => (x.id === id ? done : x)) }), {
            k: "po.receive", id, lines: ls, ...(src.rowVersion !== undefined ? { rowVersion: src.rowVersion } : {}),
          });
        };
        const before = o.lines.filter((l) => lines.some((x) => x.id === l.id)).map((l) => ({ id: l.id, received: l.receivedQty }));
        apply(o, lines);
        // «Отменить» (rule 5): the quantities as they were — the op may already be on the server, a reverse call
        return markUndo(() => {
          const cur = (dbRef.current.purchaseOrders ?? []).find((x) => x.id === id);
          // #5318: the marking was refused with the order, or it is another phone's order now: not this marking to take back
          if (!cur || isUnreadOrder(cur) || lines.some((l) => { const at = cur.lines.find((x) => x.id === l.id); return !!at && Math.abs(Number(at.receivedQty) - Number(l.received)) > 0.001; })) return undefined;
          apply(cur, before);
          return true;
        });
      },
      loadCostHistory: (where) => {
        const cid = whoRef.current?.companyId;
        if (modeRef.current !== "cloud" || !cid || !onlineRef.current || !sees()) return;
        void loadCostHistory(cid, where)
          .then((rows) => {
            // another company signed in meanwhile: nothing
            if (whoRef.current?.companyId !== cid) return;
            dbRef.current = { ...dbRef.current, costHistory: mergeHistory(dbRef.current, where, rows) };
            setDb(dbRef.current);
          })
          .catch(() => undefined);
      },
      readCostHistory: async (itemIds) => {
        if (modeRef.current !== "cloud") return dbRef.current.costHistory ?? [];
        const cid = whoRef.current?.companyId;
        if (!cid || !onlineRef.current || !sees()) return null;
        const rows = await loadCostHistoryOf(cid, itemIds).catch(() => null);
        return whoRef.current?.companyId === cid ? rows : null;
      },
      loadPriceHistory: (itemId) => {
        const cid = whoRef.current?.companyId;
        if (modeRef.current !== "cloud" || !cid || !onlineRef.current || !sees()) return;
        void loadPriceHistory(cid, itemId)
          .then((rows) => {
            if (whoRef.current?.companyId !== cid) return;
            // the item's rows as the server has them now; other items' stay; the phone's own while its save is queued
            const pending = outboxRef.current.some((o) => o.op.k === "catalog.save" && (o.op as { item?: { id?: string } }).item?.id === itemId);
            dbRef.current = { ...dbRef.current, priceHistory: mergePriceHistory(dbRef.current.priceHistory, itemId, rows, pending) };
            setDb(dbRef.current);
          })
          .catch(() => undefined);
      },
      applySupplierTax: (id) => {
        const d0 = dbRef.current;
        const x = (d0.suppliers ?? []).find((y) => y.id === id);
        if (!x || x.taxBps === undefined || !canSeeSuppliers(role) || !sees(d0)) return noop;
        return saveItemsBoth(itemsWithOtherTax(d0, x).map((it) => ({ prev: it, next: { ...it, vendorTaxBps: x.taxBps } })));
      },
      saveCatalogItems: (items, opts) => {
        const onlyNew = !!opts?.onlyNew;
        const fresh = onlyNew ? items.filter((x) => !dbRef.current.catalog.some((c) => c.id === x.id)) : items;
        // РС-10: the card's fields as the server will keep them, the same as one item's save
        const undos = fresh.map((x) => cleanCardFields(cleanCatalogItem(x), dbRef.current.catalog.find((c) => c.id === x.id), dbRef.current)).map((it) => {
          const prev = dbRef.current.catalog.find((x) => x.id === it.id);
          // РС-10: a change of an item there (not onlyNew) shows its price / markup row at once too
          const priceHist = onlyNew || !sees() ? [] : localPriceEntries(prev, it, uid, new Date().toISOString(), dbRef.current.me ?? undefined);
          return mutate(
            "catalog.save",
            (d) => ({
              ...d,
              catalog: d.catalog.some((x) => x.id === it.id) ? (onlyNew ? d.catalog : d.catalog.map((x) => (x.id === it.id ? it : x))) : [...d.catalog, it],
              ...(priceHist.length ? { priceHistory: [...priceHist, ...(d.priceHistory ?? [])] } : {}),
            }),
            onlyNew
              ? { k: "catalog.save", item: itemForSave(it), onlyNew: true, costs: catalogCostChange(undefined, it) }
              : { k: "catalog.save", item: itemForSave(it), costs: catalogCostChange(prev, it), ...withCostsSeen(prev, catalogCostChange(prev, it)), ...withFields(prev, it) },
          );
        });
        // all of them or none (DS §15.2)
        return undoTogether(undos);
      },
      setItemVariant: (itemId, attr, value0, data) => {
        const d0 = dbRef.current;
        const prev = d0.catalog.find((x) => x.id === itemId);
        const value = value0.trim().toLowerCase();
        // review #2241 №3: who sees suppliers (owner / admin / office), as the server's catalog_set_variant
        if (!prev || !canSeeSuppliers(role) || !value || !/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(attr)) return NO_UNDO;
        // one property per item (the server refuses another: other_variant_attr)
        const have = Object.keys(prev.variants ?? {});
        if (have.length && !have.includes(attr)) return NO_UNDO;
        const clean = data ? Object.fromEntries(Object.entries(data).filter(([, v]) => typeof v === "string" && v.trim()).map(([k, v]) => [k, (v as string).trim()])) as ItemVariant : null;
        // the server's limits (app.variant_skus_ok), checked before the queue: a refused op would stay in it
        const count = Object.keys({ ...(prev.variants?.[attr] ?? {}), [value]: 1 }).length;
        if (!variantOk(value, clean, count)) return NO_UNDO;
        const next = (vs: CatalogItem["variants"]): CatalogItem["variants"] => {
          const one = { ...(vs?.[attr] ?? {}) };
          if (clean) one[value] = clean;
          else delete one[value];
          // review #2241 №1: the last value gone, the property stays ({"color":{}}), as the server keeps it
          return { [attr]: one };
        };
        const put = (x: CatalogItem, vs: CatalogItem["variants"]): CatalogItem => {
          const { variants: _v, ...rest } = x;
          return vs ? { ...rest, variants: vs } : rest;
        };
        return mutate(
          "catalog.variant",
          (d) => ({ ...d, catalog: d.catalog.map((x) => (x.id === itemId ? put(x, next(x.variants)) : x)) }),
          { k: "catalog.variant", itemId, attr, value, data: clean },
        );
      },
      trashRecords: (kind, ids) => {
        const d0 = dbRef.current;
        const { go } = trashCut(d0, role, kind, ids);
        if (!go.length) return NO_UNDO;
        const at = new Date().toISOString();
        return mutate("trash.put", (d) => moveToTrash(d, kind, go, at, role), { k: "trash.put", kind, ids: go });
      },
      restoreTrash: (objectId) => {
        const d0 = dbRef.current;
        const x = d0.trash?.find((y) => y.objectId === objectId);
        if (!x) return "gone";
        const first = trashParent(d0, x);
        if (first) return first;
        // no «Вернуть» on a return: it goes at once — the record of another phone comes with the read after it
        mutate("trash.restore", (d) => restoreFromTrash(d, objectId), { k: "trash.restore", kind: x.kind, ids: [objectId] }, { now: true });
        return "back";
      },
      scheduleJob: (jobId, sch) => {
        const d0 = dbRef.current;
        const job = d0.jobs.find((j) => j.id === jobId);
        if (!job) return NO_UNDO;
        const e = job.estimateId ? d0.estimates.find((x) => x.id === job.estimateId) : undefined;
        const visitId = sch.visitId ?? uid();
        const opt = e?.doc && e.approval ? e.doc.options.find((o) => o.id === e.approval!.optionId) : undefined;
        const scope0 = opt ? opt.lines.filter((l) => l.name.trim() && (!l.optional || e!.approval!.addonIds.includes(l.id))).map((l) => l.name) : [job.title];
        // the note for the tech is its own field (visits.notes, wave П3b)
        const scope = scope0;
        const note = sch.note?.trim() || undefined;
        // what the visit takes — the one rule of the screens and the server (features/visitDue.ts, #857 №1); the screens
        // read it live, the stored field is only a first value
        const due = visitDueCents(d0, { jobId });
        const end = new Date(new Date(sch.start).getTime() + sch.durationMin * 60_000).toISOString();
        const snap = snapshotFor("work", jobServices(opt, e?.approval?.addonIds ?? [], (d0.jobLines ?? []).filter((l) => l.jobId === jobId)));
        const undo0 = mutate(
          "job.schedule",
          (d) => ({
            ...d,
            // a second visit does not take a job that is going back to «scheduled» (S10, 15-flows §1.15)
            jobs: d.jobs.map((j) => (j.id === jobId ? { ...j, status: jobStatusAfterSchedule(j.status) } : j)),
            visits: [
              ...d.visits,
              { id: visitId, jobId, techId: peopleOf(sch)[0] ?? null, assigneeIds: peopleOf(sch), start: sch.start, durationMin: sch.durationMin, allDay: sch.allDay ? true : undefined, step: "scheduled", note, scope, checklist: snap.items, photos: [], amountDueCents: due, ...(snap.mins ? { photoMins: snap.mins } : {}) },
            ],
            notices: d.notices.map((n) => (n.jobId === jobId ? { ...n, read: true } : n)),
          }),
          { k: "job.schedule", jobId, visitId, start: sch.start, end, techId: peopleOf(sch)[0] ?? null, assigneeIds: peopleOf(sch), note, scope, allDay: !!sch.allDay },
        );
        return undoTogether([undo0, snapshotOps(visitId, snap)]);
      },
      saveCompany: (patch) => {
        const cur = dbRef.current.company;
        if (!cur) return NO_UNDO;
        // #1304: the old single Terms and the English default stay one (the server's t08 the same) — a screen that still
        // edits estimate.terms is not lost behind termsByLang.en
        const next = { ...cur, ...patch, estimate: syncCompanyTerms(cur.estimate, { ...cur, ...patch }.estimate) };
        return mutate("company.save", (d) => ({ ...d, company: next }), { k: "company.save", company: next, einChanged: patch.ein !== undefined, tzChanged: patch.timezone !== undefined, salesTaxChanged: salesTaxDiffers(cur.estimate.salesTax, next.estimate.salesTax), assigneeChanged: patch.leadDefaultAssigneeId !== undefined });
      },
      saveLicense: (l) =>
        mutate(
          "license.save",
          (d) => (d.company ? { ...d, company: { ...d.company, licenses: upsert(d.company.licenses, l) } } : d),
          { k: "license.save", license: l },
        ),
      removeLicense: (id) =>
        mutate(
          "license.remove",
          (d) => (d.company ? { ...d, company: { ...d.company, licenses: d.company.licenses.filter((x) => x.id !== id) } } : d),
          { k: "license.remove", id },
        ),
      saveContact: (c) =>
        mutate(
          "contact.save",
          (d) =>
            d.company
              ? {
                  ...d,
                  company: {
                    ...d.company,
                    contacts: upsert(d.company.contacts.map((x) => (c.isPrimary && x.id !== c.id ? { ...x, isPrimary: false } : x)), c),
                  },
                }
              : d,
          { k: "contact.save", contact: c },
        ),
      removeContact: (id) =>
        mutate(
          "contact.remove",
          (d) => (d.company ? { ...d, company: { ...d.company, contacts: d.company.contacts.filter((x) => x.id !== id) } } : d),
          { k: "contact.remove", id },
        ),
      inviteMember: (m) => {
        if (modeRef.current !== "demo") return NO_UNDO;
        const initials = m.name.split(/\s+/).map((x) => x[0]).slice(0, 2).join("").toUpperCase() || "?";
        const expiresAt = new Date(Date.now() + 7 * 864e5).toISOString();
        return mutate("member.invite", (d) => ({ ...d, members: [...d.members, { id: uid(), ...m, initials, pending: true, expiresAt }] }));
      },
      revokeInvite: (id) => {
        if (modeRef.current !== "demo" || !dbRef.current.members.some((m) => m.id === id && m.pending)) return NO_UNDO;
        return mutate("member.revoke", (d) => ({ ...d, members: d.members.filter((m) => m.id !== id) }));
      },
      setMemberDisabled: (id, disabled) => {
        if (modeRef.current !== "demo") return NO_UNDO;
        const d0 = dbRef.current;
        const m = d0.members.find((x) => x.id === id && (disabled ? !x.pending : !!x.disabled));
        if (!m || m.id === d0.me) return NO_UNDO;
        // the person stays in `members` (old records keep the name); `pending` keeps them out of pickers
        return mutate("member.status", (d) => ({
          ...d,
          members: d.members.map((x) => (x.id !== id ? x : disabled ? { ...x, disabled: true, pending: true } : { ...x, disabled: undefined, pending: undefined })),
        }));
      },
      readNotices: () => {
        const ids = dbRef.current.notices.filter((n) => !n.read).map((n) => n.id);
        if (!ids.length) return;
        mutate("notice.read", (d) => ({ ...d, notices: d.notices.map((n) => (n.read ? n : { ...n, read: true })) }), { k: "notice.read", ids }); // #5001: only the unread ones change (touched)
      },
      signEstimate: (id, path, seen, shown) =>
        // #5243: another client's by now — the one who signed is not under it
        (seen && !sameClient(dbRef.current, seen, dbRef.current.estimates.find((x) => x.id === id)?.customerId)) ||
        // #5314: nothing to sign until the client has chosen
        dbRef.current.estimates.some((x) => x.id === id && unsummed(x)) ||
        // #1126: a draft only by someone who may send it (the server signs only a sent, locked version)
        !canCountersign(dbRef.current, dbRef.current.me) || !canSignDraftOnSite(role, dbRef.current.estimates.find((x) => x.id === id)?.status ?? "draft") ? NO_UNDO : mutate(
          "estimate.sign",
          (d0) => {
            const now = new Date().toISOString();
            // #5062: an approved one stays as it is
            const d = d0.estimates.some((e) => e.id === id && e.status !== "approved") ? withEstimateLanguage(d0, id, "awaiting_countersign", now) : d0;
            return {
              ...d,
              estimates: d.estimates.map((e) =>
                // E2a: the client's signature waits for the company's (S8 → S8b), also for a legacy quick estimate
                e.id === id && e.status !== "approved" ? { ...e, status: "awaiting_countersign", signature: path, sentAt: e.sentAt ?? goesAt(d, e.customerId, now) } : e,
              ),
            };
          },
          {
            k: "estimate.sign", id, customerId: seen ?? dbRef.current.estimates.find((x) => x.id === id)?.customerId, opId: uid(), svg: path, signer: dbRef.current.customers.find((c) => c.id === dbRef.current.estimates.find((x) => x.id === id)?.customerId)?.name ?? "Client", ...(shown ? { shown } : {}),
            sent: dbRef.current.estimates.find((x) => x.id === id)?.status === "sent",
            ...versionSeen(dbRef.current.estimates.find((x) => x.id === id)),
            // #1147: the total the client saw on the phone — the server refuses another (the office changed it meanwhile).
            // Not while this phone's own estimate.add of it is still queued: that op writes its lines' prices as
            // round(total / qty), cents off the phone's total — a refusal that only looks like a change; the door without
            // the total then, as before (#1153 removes that door once no such op is left)
            ...(signTotalFor(dbRef.current.estimates.find((x) => x.id === id), outboxRef.current.some((x) => x.op.k === "estimate.add" && x.op.id === id))),
          },
        ),
      payDeposit: (id, method, fromClient, label) => {
        const methodLabel = cleanMethodLabel(method, label);
        const e = dbRef.current.estimates.find((x) => x.id === id);
        if (!e || !e.depositCents) return NO_UNDO;
        const job0 = jobOfEstimate(dbRef.current, id);
        const depInv = job0 ? dbRef.current.invoices.find((i) => i.jobId === job0.id && i.kind === "deposit") : undefined;
        if (depInv) return recordPayment(depInv.id, invoiceOwes(depInv), method, undefined, fromClient, methodLabel);
        const now = new Date().toISOString();
        const existingJob = jobOfEstimate(dbRef.current, id);
        const jobId = existingJob?.id ?? uid();
        const invoiceId = uid();
        const paymentId = uid();
        return mutate(
          "estimate.deposit",
          (d) => ({
            ...d,
            estimates: d.estimates.map((x) => (x.id === id ? { ...x, depositPaidAt: now } : x)),
            notices: [
              { id: uid(), kind: "deposit.paid", estimateId: id, invoiceId, customer: d.customers.find((c) => c.id === e.customerId)?.name ?? "", depositCents: e.depositCents, at: now, read: !fromClient },
              ...d.notices,
            ],
            jobs: existingJob ? d.jobs : [...d.jobs, { id: jobId, number: modeRef.current === "demo" ? nextJobNumber(d) : undefined, customerId: e.customerId, propertyId: e.propertyId, title: e.title, status: "unscheduled", ...(e.pricesHidden ? { amountCents: e.depositCents!, amountHidden: true as const } : { amountCents: e.totalCents }), estimateId: id, serviceCategoryId: inheritCategory(d, { kind: "job", estimateId: id }) }],
            invoices: [
              ...d.invoices,
              // В1-7б (rule 7): what goes to the client is named in the client's language, not the app's and not English
              { id: invoiceId, customerId: e.customerId, jobId, totalCents: e.depositCents!, paidCents: e.depositCents!, dueDate: now, paidAt: now, method, kind: "deposit", title: tFor(docLanguageFor(d, { customerId: e.customerId }))("path.inv.deposit") },
            ],
            payments: [
              { id: paymentId, invoiceId, customerId: e.customerId, amountCents: e.depositCents!, method, ...(methodLabel ? { methodLabel } : {}), at: goesAt(d, e.customerId, now), receiptNumber: modeRef.current === "demo" ? nextReceipt(d) : undefined },
              ...d.payments,
            ],
          }),
          {
            k: "estimate.deposit", id, opId: uid(), jobId, invoiceId, paymentId, method, customerId: e.customerId, propertyId: e.propertyId,
            title: e.title, totalCents: e.totalCents, depositCents: e.depositCents, dueDate: companyToday(Date.parse(now)), ...(methodLabel ? { methodLabel } : {}),
          },
        );
      },
      resetDemo: () => (mode === "demo" ? mutate("demo.reset", () => makeSeed(appLangNow() ?? "en")) : NO_UNDO),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [db, mode, company, role, online, link, pendingQueue.length, unsentAll, queuedPhotos, unsentPhotos, removedKey, notSavedOnDevice, outbox, rejected, sendingId, syncError, loading, mutate, undoTogether, setRole, setQueue, refresh, syncNow, flush, auth.userId],
  );

  // nothing is written while a state is not loaded: the screen only reads again (A-01)
  if (health.some((h) => h.readError)) {
    const retryAll = () => health.forEach((h) => h.readError && h.retry());
    const broken = health.filter((h) => h.salvage);
    const salvageAll = broken.length ? () => broken.forEach((h) => h.salvage!()) : null;
    // the copy of a broken record was refused (full storage): said on the error screen itself (review of #910, round 2 №1)
    return <>{readError?.(retryAll, salvageAll, broken.some((h) => h.writeFailed)) ?? null}</>;
  }
  if (!auth.ready || !dbReady || !roleReady || !queueReady || !outboxReady || !rejectedReady) return null;

  valueRef.current = value;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): StoreCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useStore outside StoreProvider");
  return v;
}

export { isToday, isOverdue, visitContext, minutesSince, daysSince, customerBalance, jobProfit } from "./selectors";
