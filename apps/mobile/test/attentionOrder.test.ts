/**
 * #5124 (CRM review 23.12): «самое срочное первым» — the order of «Требует действия», the same on the Home and on «Все»:
 * refused money → the client waits for a reply → today's visit late or without a tech → deposit and overdue → estimates → the rest.
 */
import { describe, expect, it } from "vitest";
import { attentionTier, byUrgency, type AttentionItem } from "../src/features/attention";

const it_ = (kind: AttentionItem["kind"], score: number, label = "att.lead") => ({ id: `${kind}-${score}`, kind, score, label }) as AttentionItem;

describe("byUrgency (#5124)", () => {
  it("the tiers, whatever the scores say", () => {
    const items = [
      it_("jobDone", 900),
      it_("estimateSign", 960),
      it_("overdue", 1400), // 600 days overdue: its score passes a waiting lead's
      it_("late", 850),
      it_("lead", 1001),
      it_("rejected", Number.MAX_SAFE_INTEGER),
    ];
    expect([...items].sort(byUrgency).map((x) => x.kind)).toEqual(["rejected", "lead", "late", "overdue", "estimateSign", "jobDone"]);
  });
  it("today's visit with no tech is tier 2; tomorrow's is the rest", () => {
    expect(attentionTier(it_("unassigned", 900, "att.unassigned"))).toBe(attentionTier(it_("late", 850)));
    expect(attentionTier(it_("unassigned", 880, "late.unassignedTomorrow"))).toBeGreaterThan(attentionTier(it_("estimate", 700)));
  });
  it("deposit with overdue; inside a tier — the score", () => {
    const items = [it_("overdue", 803), it_("deposit", 810), it_("overdue", 830)];
    expect([...items].sort(byUrgency).map((x) => x.score)).toEqual([830, 810, 803]);
  });
  it("every estimate reason stands together", () => {
    for (const k of ["estimate", "estimateSign", "estimateExpired", "estimateDeclined"] as const) expect(attentionTier(it_(k, 1)), k).toBe(4);
  });
});
