/**
 * #2018 closeOffice: a salesman on a signed visit with money leaves a note to the office on the job (the office takes the money by
 * the job's invoice). #5008 Ж1: the note carries no sum — the job's notes are read by other salesmen too, and the sum of another
 * person's deal is not theirs (#4986); the office sees the sum in the job's invoice. Pure.
 */
import type { Note, Visit } from "@/data/types";
import type { DictKey } from "@/i18n";

export function handOffNote(v: Pick<Visit, "jobId" | "leadId">, t: (k: DictKey) => string): Omit<Note, "id" | "at" | "authorId" | "pinned"> | null {
  const subject = v.jobId ? { subjectType: "job" as const, subjectId: v.jobId } : v.leadId ? { subjectType: "lead" as const, subjectId: v.leadId } : null;
  return subject ? { ...subject, body: t("proto.visit.handOffNote"), visibility: "team" } : null;
}
