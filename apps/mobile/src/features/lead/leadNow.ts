/**
 * #5632: ONE rule of the lead's step for the card's bottom bar and for «Требует действия» — the same action about the same
 * estimate, said by the same words. Pure: the facts of `leadStepOf` collected once, and the line that names the document.
 */
import type { DB, ID, Lead, Role } from "@/data/types";
import type { Mode } from "@/data/store";
import type { DictKey } from "@/i18n";
import { canMakeEstimateAt, leadEstimatePropertyId } from "@/features/access";
import { canServe } from "@/features/clients";
import { sentOnceAt } from "@/features/estimateStatus";
import { canSeeClientLink, canSeeClientLinkOf } from "@/features/estimateSign";
import { leadDraftOf, leadSentEstimate, type LeadTurn } from "@/features/leads";
import { moduleLeadStep } from "@/modules/registry";
import { leadStepOf } from "./leadRows";

export function leadNow(db: DB, l: Lead, turn: LeadTurn, who: { role: Role; mode: Mode; me: ID }, now = Date.now()) {
  const mayMake = canMakeEstimateAt(db, who, leadEstimatePropertyId(db, l));
  // #4473: the module's step for whom may make an estimate here, the draft to send — for whom may send
  const modStep = mayMake ? moduleLeadStep(db, l.id, now) : null;
  const { draft, other, thing } = canSeeClientLink(who.role)
    ? leadDraftOf(db, l, (e) => !e.moneyHidden && canSeeClientLinkOf(db, who.role, e))
    : { draft: undefined, other: false, thing: false };
  const facts = {
    servable: canServe(db, l.customerId),
    ...(modStep ? { module: modStep.kind } : {}),
    draft: !!draft,
    draftEmpty: !!draft && draft.totalCents <= 0,
    draftOther: other,
    lostReason: !!l.lostReason,
  };
  const step = leadStepOf(l, turn, { ...facts, tech: who.role === "tech" });
  const draftName = draft ? draft.number || draft.title || "" : "";
  // #5509: a draft of another house is told by its address too
  const draftPlace = (thing && draft?.number && db.properties.find((p) => p.id === draft.propertyId)?.address) || "";
  const sent = leadSentEstimate(db, l.id);
  // silence is counted from the send of THIS estimate: our own later message is not the client's answer (the turn's days start there)
  const sentDays = sent ? Math.max(0, Math.floor((now - Date.parse(sentOnceAt(sent)!)) / 86_400_000)) : 0;
  return { step, facts, mayMake, modStep, draft, draftName, draftPlace, sent, sentDays };
}

export interface LeadDocWhy {
  /** the line of the card's bar, and the same line after the name in «Требует действия» */
  key: DictKey;
  att: DictKey;
  chip: DictKey;
  params: Record<string, string | number>;
}
/** while the lead waits for an answer: what the step is about and why; other states keep their own words */
export function leadDocWhy(x: Pick<ReturnType<typeof leadNow>, "step" | "sent" | "sentDays" | "draft" | "draftName">, turn: LeadTurn): LeadDocWhy | undefined {
  if (turn.kind !== "wait") return undefined;
  if (x.step === "send" && x.draft) {
    // changed after it went (the client cannot sign) — or a new one, never sent
    const went = sentOnceAt(x.draft);
    return went
      ? { key: "c5632.changed", att: "c5632.att.changed", chip: "c5381.attChip", params: { n: x.draftName, sentAt: went } }
      : { key: "c5632.sendNew", att: "c5632.att.sendNew", chip: "c5632.chip.notSent", params: { n: x.draftName, cents: x.draft.totalCents } };
  }
  // only our message waits (#2760): nothing to remind about yet — the next step is chosen
  if (x.step === "next" && turn.about === "message") return { key: "proto.leads.why.waitMessage", att: "c5632.att.next", chip: "att.noReplyDays", params: {} };
  const sentAt = x.sent && sentOnceAt(x.sent);
  if (x.step === "remind" && x.sent && sentAt)
    return { key: "c5632.remind", att: "c5632.att.remind", chip: "att.noReplyDays", params: { n: x.sent.number || x.sent.title, sentAt, d: x.sentDays } };
  return undefined;
}
