/**
 * #5571 (PR 10–11; the founder 31.12.2026: «у нас сохранение автоматически все»): a DRAFT of an estimate saves itself — two seconds after the
 * last change, when the screen is left and when the app goes away. What stands in the way, in the order it is asked; the edits are on the phone
 * all the while (features/estimateDraft.ts). An estimate the client has got never saves itself: a save makes it a draft again, and his page is
 * empty until it is sent. Pure: test/estimateAutosave.test.ts; the screen — features/estimate/EstimateBuilder.tsx.
 */
import { cardRecordId, savedAtOf, type RejectedOp } from "@/data/outboxRejected";
import type { EstimateStatus } from "@/data/types";

/** rest after the last change; also how often a save that could not go is tried again */
export const AUTOSAVE_MS = 2000;

/** the estimate is saved by itself here: a new one or a draft. `gone` — it was there and is not (deleted on another device, not read yet): never made
 *  again by itself. `aside` — a signed one is shown, its edits wait («Оставить черновик») */
export const savesItself = (p: { template: boolean; aside: boolean; gone: boolean; status?: EstimateStatus }): boolean => !p.template && !p.aside && !p.gone && (p.status === undefined || p.status === "draft");

/**
 * why the edits are on the phone only: a number that is not one · the open line has no name · no client · no address · no lines · the lead's client
 * is a question for the person · «не обслуживаем» · where a technician may not · another version came · the server refused it where it goes (RefusedAt) · the store said no, or is not loaded yet
 */
export type Hold = "number" | "row" | "client" | "address" | "lines" | "lead" | "noService" | "notHere" | "changed" | "refused" | "later";

export const holdOf = (p: {
  badNumber: boolean; badRow: boolean; client: boolean; address: boolean; lines: boolean; lead: boolean; served: boolean; mayHere: boolean; refused: boolean;
  /** editSession.gateBeforeSave */ gate: "go" | "signed" | "await" | "conflict" | "missing" | "wait";
}): Hold | null =>
  p.gate === "wait" ? "later"
  : p.refused ? "refused"
  : p.gate !== "go" ? "changed"
  : !p.client ? "client"
  : !p.mayHere ? "notHere"
  : !p.address ? "address"
  : !p.lines ? "lines"
  : p.badNumber ? "number"
  : p.badRow ? "row"
  : !p.served ? "noService"
  : p.lead ? "lead"
  : null;

/** said in a quiet line under the header; the others have words of their own on the screen already (the newer version's line, the technician's) */
export type SaidHold = Exclude<Hold, "changed" | "notHere">;
/** a new estimate just begun says nothing of what is not there yet: no line, no client while there is no line */
export const saidHold = (h: Hold | null, p: { isNew: boolean; lines: boolean }): SaidHold | undefined =>
  !h || h === "changed" || h === "notHere" || (p.isNew && !p.lines) ? undefined : h;

/**
 * the word in the header. `waits` — its save is still in the queue; `here` — something was changed on this screen: before that the hour of the
 * last save stands there («last»); `full` — the phone does not take the edits: no word of a save at all
 */
export const saveWord = (p: { unsaved: boolean; held: boolean; waits: boolean; online: boolean; here: boolean; full: boolean; /** the server refused it, and nothing has been done about it */ refused: boolean }): "refused" | "phone" | "saving" | "saved" | "last" | "none" =>
{
  if (p.refused) return "refused";
  const word = p.unsaved && p.held ? "phone" : p.unsaved || p.waits ? (p.online ? "saving" : "phone") : p.here ? "saved" : "last";
  return p.full && (p.unsaved || word === "phone") ? "none" : word;
};

/** the cards of this estimate's refused saves: one that opens it, or — not on the server, its client or lead in «Корзина» — the one named by its id */
export const refusedSaves = (cards: readonly RejectedOp[], id: string): RejectedOp[] =>
  cards.filter((r) => r.kind === "estimate.save" && (r.href === `/estimate/${id}` || cardRecordId(r.id).endsWith(`-est-${id}`) || (r.id.startsWith("est-") && cardRecordId(r.id).endsWith(`-${id}`))));
/** #5618: the card is of a save this screen made itself (`marks` — the save times it wrote). One of another window, or of a card sent again, may be the
 *  only copy of other edits: only the person closes it */
export const ownCard = (r: Pick<RejectedOp, "again" | "estimateEdit">, marks: ReadonlySet<string>): boolean => marks.has(savedAtOf(r) ?? "");
/** another version is on the server: compared at «Готово»; any other refusal stands until something is done about it */
export const isVersionRefusal = (r: Pick<RejectedOp, "reason">): boolean => r.reason === "estimate_changed_meanwhile" || r.reason === "estimate_signed_meanwhile";

/** the client, the address or the lead is what the server said no to: the same save would get the same answer. Anything else (a value in a line) is
 *  put right on the screen — «Готово» sends it, the card does not stand in the way */
const PLACE: readonly (RejectedOp["reason"] | undefined)[] = ["customer_merged", "property_deleted", "lead_client_changed", "estimate_client_changed"];
export const isPlaceRefusal = (r: Pick<RejectedOp, "reason" | "cause" | "again">): boolean => !!r.again || PLACE.includes(r.cause ?? r.reason);

/** where a refused save was going. It does not go there by itself again: the same answer would come — and one more card, after the person is done with the first */
export interface RefusedAt { customerId: string; propertyId: string; parent?: { kind: "customer" | "lead"; id: string } }
export const refusedAtOf = (r: Pick<RejectedOp, "again" | "estimateEdit">): RefusedAt | undefined => {
  const op = r.again?.op, to = op?.k === "estimate.save" ? op : r.estimateEdit;
  return to ? { customerId: to.customerId, propertyId: to.propertyId, ...(r.again ? { parent: r.again.parent } : {}) } : undefined;
};
/** still so: the same client and address — and the client or the lead it waited for is not back. A lead in «Корзина» — whoever the client is */
export const stillRefused = (at: RefusedAt | undefined, now: { customerId?: string; propertyId?: string }, back: (parent: NonNullable<RefusedAt["parent"]>) => boolean): boolean =>
  !!at && (at.parent ? !back(at.parent) && (at.parent.kind === "lead" || at.customerId === now.customerId) : at.customerId === now.customerId && at.propertyId === now.propertyId);
