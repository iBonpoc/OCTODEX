/**
 * #5105 (founder 23.12: «хотел бы более подробные … со скольки до скольки, какой менеджер едет, описание и адрес»): the detailed rows
 * of a visit, a job, an estimate and an invoice in a record's lists — one layout for every card (docs/design/2026-12-23-cards/SPEC.md).
 * Only words: each returns the props of a `GroupRow`; the press and the testID are the screen's. An address is never cut.
 */
import { visitPropertyId } from "@/data/selectors";
import { findJob } from "@/data/jobs";
import type { DB, Estimate, Invoice, Job, Property, Visit } from "@/data/types";
import type { DictKey } from "@/i18n";
import { propertyTitle } from "@/features/properties";
import { plateHalves } from "@/features/planSlots";
import { memberName } from "@/features/team";
import { visitStatus } from "@/features/visitStatus";
import { companyTz, lateAfterOf } from "@/features/scheduleSettings";
import { isOpenVisit } from "@/features/schedule";
import { dayOffsetOf, isoDayKey } from "@/features/calendar";
import { OBJECT_ICON, OBJECT_WORD, objectTitle } from "@/features/objectRow";
import { jobStatusView } from "@/features/jobs";
import type { GroupRowProps, RowLine } from "@/ui/groupedList";

export type RowWords = {
  t: (k: DictKey, p?: Record<string, string | number>) => string;
  tn: (base: never, n: number, p?: Record<string, string | number>) => string;
  /** «вт, 22 дек.» — always the date, never «Сегодня» (SPEC 23.12) */
  day: (iso: string) => string;
  /** «8:30 AM» */
  time: (iso: string) => string;
};

type Row = Omit<GroupRowProps, "onPress" | "testID">;

/** «1420 Oak Grove Ave, Pasadena» — the street and the town, whole */
export function rowAddress(p: Property | undefined): string | undefined {
  if (!p) return undefined;
  // the town alone: «Pasadena», never «Pasadena, CA 91103» — the row says where to go, the property has the rest
  return [propertyTitle(p), (p.place?.city || p.city)?.split(",")[0]?.trim()].filter(Boolean).join(", ") || undefined;
}

const addressLines = (address: string | undefined): RowLine[] => (address ? [{ text: address, wrap: true }] : []);

/** «8:30 AM–12:30 PM», glued: the range is never split between two lines */
function range(v: Visit, time: RowWords["time"]) {
  const end = new Date(new Date(v.start).getTime() + (v.durationMin || 0) * 60_000).toISOString();
  const [from, to] = plateHalves(time(v.start), time(end));
  return `${from}\u2011${to}`.replace(/ /g, "\u00a0");
}

/** date · from–to · who goes · what · address · status (with the checklist of an open visit) */
/** `dueCents` — what the visit takes on site: a signed one with nothing to pay waits to be closed, not for a payment (#2055) */
export function visitRow(db: DB, v: Visit, w: RowWords, dueCents?: number): Row {
  const job = findJob(db, v.jobId);
  const st = visitStatus(v, db.members, Date.now(), lateAfterOf(db), dueCents, companyTz(db.company));
  const who = (v.assigneeIds?.length ? v.assigneeIds : [v.techId]).map((id) => memberName(db, id, w.t as never)).filter(Boolean).join(", ");
  const total = v.checklist.length;
  return {
    lead: { icon: OBJECT_ICON.visit },
    title: objectTitle("visit", w.t(OBJECT_WORD.visit), w.day(v.start)),
    subtitle: [v.allDay ? w.t("plan5.allDay") : range(v, w.time), who].filter(Boolean).join(" · "),
    subtitleLines: 2,
    lines: [
      ...(job?.title ? [{ text: job.title, wrap: true }] : []),
      ...addressLines(rowAddress(db.properties.find((p) => p.id === visitPropertyId(db, v)))),
    ],
    extraStatus: { status: st.status, label: w.t(st.label) },
    extra: total && isOpenVisit(v) ? w.t("c5105.checklist", { n: v.checklist.filter((i) => i.done).length, m: total }) : undefined,
    wrap: true,
    chevron: true,
  };
}

/** «2 выезда · следующий ср, 23 дек.» */
export function visitsOfJob(visits: Visit[], w: RowWords): string | undefined {
  if (!visits.length) return undefined;
  // the next one by the day, not the hour: a late visit of today is still «the next, today»
  const next = visits.filter((v) => isOpenVisit(v) && dayOffsetOf(isoDayKey(v.start)) >= 0).sort((a, b) => a.start.localeCompare(b.start))[0];
  return [w.tn("px1.visitsN" as never, visits.length, { n: visits.length }), next ? w.t("c5105.next", { when: w.day(next.start) }) : null].filter(Boolean).join(" · ");
}

/** number · sum · what · address · how many visits and the next one · status. `sum` — already a word («$3,420», «Без цены», «—») */
export function jobRow(db: DB, j: Job, visits: Visit[], sum: string | undefined, w: RowWords): Row {
  const st = jobStatusView[j.status];
  const next = visitsOfJob(visits, w);
  return {
    lead: { icon: OBJECT_ICON.job },
    title: objectTitle("job", w.t(OBJECT_WORD.job), j.number),
    value: sum,
    valueTop: true,
    subtitle: j.title || undefined,
    subtitleLines: 2,
    lines: [...addressLines(rowAddress(db.properties.find((p) => p.id === j.propertyId))), ...(next ? [{ text: next, wrap: true }] : [])],
    extraStatus: { status: st.status, label: w.t(st.label) },
    wrap: true,
    chevron: true,
  };
}

/** who signed and when (the client, then the company), else when it was sent */
export function estimateSignedLine(e: Estimate, w: RowWords): string | undefined {
  const signed = [
    e.approval?.signerName ? w.t("c5105.signed", { who: e.approval.signerName, when: w.day(e.approval.at) }) : null,
    e.countersign?.signerName ? w.t("c5105.signedCo", { who: e.countersign.signerName, when: w.day(e.countersign.at) }) : null,
  ].filter((x): x is string => !!x);
  if (signed.length) return signed.join("\n");
  return e.sentAt ? w.t("c5105.sent", { when: w.day(e.sentAt) }) : undefined;
}

/** number · sum · what · who and when signed · status */
export function estimateRow(e: Estimate, sum: string, status: NonNullable<GroupRowProps["extraStatus"]>, w: RowWords): Row {
  const signed = estimateSignedLine(e, w);
  return {
    lead: { icon: OBJECT_ICON.estimate },
    title: objectTitle("estimate", w.t(OBJECT_WORD.estimate), e.number),
    value: sum,
    valueTop: true,
    subtitle: e.title || undefined,
    subtitleLines: 2,
    lines: signed ? signed.split("\n").map((text) => ({ text, wrap: true })) : [],
    extraStatus: status,
    wrap: true,
    chevron: true,
  };
}

/** number · sum · what for · the due date, or when it was paid · status */
export function invoiceRow(i: Invoice, what: string, sum: string, status: NonNullable<GroupRowProps["extraStatus"]>, w: RowWords): Row {
  const paid = i.paidCents >= i.totalCents && i.paidAt;
  const when = paid ? w.t("c5105.paidOn", { when: w.day(i.paidAt!) }) : i.dueDate ? w.t("c5105.dueOn", { when: w.day(i.dueDate) }) : undefined;
  return {
    lead: { icon: OBJECT_ICON.invoice },
    title: objectTitle("invoice", w.t(OBJECT_WORD.invoice), i.number),
    value: sum,
    valueTop: true,
    subtitle: what || undefined,
    subtitleLines: 2,
    lines: when ? [{ text: when, wrap: true }] : [],
    extraStatus: status,
    wrap: true,
    chevron: true,
  };
}
