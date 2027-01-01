/**
 * #5571 (PR 10–11; the founder 31.12.2026: «у нас сохранение автоматически все»): a DRAFT of an estimate saves itself — two seconds after the
 * last change, when the screen is left and when the app goes away. What stands in the way, in the order it is asked; the edits are on the phone
 * all the while (features/estimateDraft.ts). An estimate the client has got never saves itself: a save makes it a draft again, and his page is
 * empty until it is sent. Pure: test/estimateAutosave.test.ts; the screen — app/estimate/new.tsx.
 */
import type { EstimateStatus } from "@/data/types";

/** rest after the last change; also how often a save that could not go is tried again */
export const AUTOSAVE_MS = 2000;

/** the estimate is saved by itself here: a new one or a draft. `gone` — it was there and is not (deleted on another device, not read yet): never made
 *  again by itself. `aside` — a signed one is shown, its edits wait («Оставить черновик») */
export const savesItself = (p: { template: boolean; aside: boolean; gone: boolean; status?: EstimateStatus }): boolean => !p.template && !p.aside && !p.gone && (p.status === undefined || p.status === "draft");

/**
 * why the edits are on the phone only: a number that is not one · the open line has no name · no client · no address · no lines · the lead's client
 * is a question for the person · «не обслуживаем» · where a technician may not · another version came · the store said no, or is not loaded yet
 */
export type Hold = "number" | "row" | "client" | "address" | "lines" | "lead" | "noService" | "notHere" | "changed" | "later";

export const holdOf = (p: {
  badNumber: boolean; badRow: boolean; client: boolean; address: boolean; lines: boolean; lead: boolean; served: boolean; mayHere: boolean;
  /** editSession.gateBeforeSave */ gate: "go" | "signed" | "await" | "conflict" | "missing" | "wait";
}): Hold | null =>
  p.gate === "wait" ? "later"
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
export const saveWord = (p: { unsaved: boolean; held: boolean; waits: boolean; online: boolean; here: boolean; full: boolean }): "phone" | "saving" | "saved" | "last" | "none" =>
  p.unsaved && p.full ? "none" : p.unsaved && p.held ? "phone" : p.unsaved || p.waits ? (p.online ? "saving" : "phone") : p.here ? "saved" : "last";
