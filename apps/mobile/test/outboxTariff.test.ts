/**
 * #3371 PR-D1 (spec 44 §7.0 п.5, spec 62 §5.5): the server refused a change because the company plan is not paid
 * (PT402, hint «tariff», #4675). The change is not erased and not a refusal: every waiting change of the person in this
 * company is parked until a read shows the company writes again (another plan row), then they go in their order.
 * Pure: src/data/outboxParked.ts, src/data/outboxRetry.ts.
 */
import { describe, expect, it } from "vitest";
import { parkTariffOps, planRowSig, sendableOf, tariffParked, tariffParkedCount, unparkTariff } from "../src/data/outboxParked";
import { classify, isTariff } from "../src/data/outboxRetry";
import type { OwnedItem } from "../src/data/outboxOwner";
import type { Op } from "../src/cloud/ops";

const ME = { userId: "u1", companyId: "c1" };
const OTHER = { userId: "u2", companyId: "c1" };
const note = (k: string) => ({ k: "note.add", id: k }) as unknown as Op;
const mop = (k: string) => ({ k: "module.op", module: "gutters", kind: "element.save", payload: { k } }) as Op;
const item = (id: string, op: Op, owner: typeof ME | null = ME, extra: Partial<OwnedItem> = {}): OwnedItem =>
  ({ id, op, at: "2026-12-19T12:00:00Z", tries: 0, ...(owner ? { owner } : {}), ...extra }) as OwnedItem;
const READ_ONLY = { status: "read_only" as const, readOnlySince: "2026-12-19T00:00:00Z", rowVersion: 3 };
const PAID = { status: "active" as const, readOnlySince: null, rowVersion: 4 };

describe("unit:outboxTariff — #3371 PR-D1", () => {
  it("the server's tariff refusal is told apart: hint «tariff» (PT402, HTTP 402) — not a plain refusal", () => {
    const e = { code: "PT402", status: 402, hint: "tariff", message: "the company plan is not paid" };
    expect(isTariff(e)).toBe(true);
    expect(isTariff({ code: "42501", status: 403 })).toBe(false);
    expect(isTariff({ code: "PT402", status: 402 })).toBe(false); // the hint decides, not the code alone
    expect(classify(e)).toBe("refusal"); // the queue parks it (store), it never counts as a try
  });

  it("park: every waiting change of mine in the company — the core and a module's — tries and marks cleared; nothing removed; another person's stay", () => {
    const q = [
      item("a", note("n1"), ME, { tries: 2, fails: 1, failSince: "x", stuck: true, error: "e" } as Partial<OwnedItem>),
      item("m", mop("e1")),
      item("o", note("n2"), OTHER),
      item("l", note("n3"), null), // an older version's op without owner — mine
    ];
    const { items, parked } = parkTariffOps(q, ME, planRowSig(READ_ONLY));
    expect(items.map((x) => x.id)).toEqual(["a", "m", "o", "l"]);
    expect(parked.map((x) => x.id)).toEqual(["a", "m", "l"]);
    expect(items[0]).toEqual({ id: "a", op: note("n1"), at: "2026-12-19T12:00:00Z", tries: 0, owner: ME, parked: true, parkedFor: `tariff|${planRowSig(READ_ONLY)}` });
    expect(items[2]).toBe(q[2]);
    expect(tariffParked(items, ME)).toBe(true);
    expect(tariffParkedCount(items, ME)).toBe(3);
    expect(parkTariffOps(q, null, "x").parked).toEqual([]);
  });

  it("the sending holds back every change of mine while the company is parked — a later one too; another person's are not mine to judge", () => {
    const { items } = parkTariffOps([item("a", note("n1"))], ME, planRowSig(READ_ONLY));
    const q = [...items, item("later", note("n9")), item("o", note("n2"), OTHER)];
    expect(sendableOf(q, ME).map((x) => x.id)).toEqual(["o"]);
    expect(tariffParkedCount(q, ME)).toBe(2);
  });

  it("unpark: only a read where the company writes again AND its plan row changed lets them go, in their order", () => {
    const { items } = parkTariffOps([item("a", note("n1")), item("b", note("n2")), item("o", note("n3"), OTHER)], ME, planRowSig(READ_ONLY));
    // the same row (the phone's clock alone) — nothing goes
    expect(unparkTariff(items, ME, true, planRowSig(READ_ONLY)).items).toBe(items);
    // a new row, still not writing — nothing goes
    expect(unparkTariff(items, ME, false, planRowSig({ ...READ_ONLY, rowVersion: 9 })).items).toBe(items);
    const back = unparkTariff(items, ME, true, planRowSig(PAID));
    expect(back.released).toBe(2);
    expect(back.items.map((x) => [x.id, !!x.parked])).toEqual([["a", false], ["b", false], ["o", false]]);
    expect(back.items[0]).toEqual({ id: "a", op: note("n1"), at: "2026-12-19T12:00:00Z", tries: 0, owner: ME });
    expect(sendableOf(back.items, ME).map((x) => x.id)).toEqual(["a", "b", "o"]);
  });

  it("a module's own parking stays apart: a tariff unpark does not let a module-parked change go", () => {
    const q = [item("m", mop("e1"), ME, { parked: true, parkedFor: "1|||0|2" }), item("a", note("n1"))];
    const { items } = parkTariffOps(q, ME, planRowSig(READ_ONLY));
    expect(items[0]).toBe(q[0]); // already parked for its module — left as it is
    const back = unparkTariff(items, ME, true, planRowSig(PAID));
    expect(back.items[0]).toBe(q[0]);
    expect(back.items[1].parked).toBeUndefined();
  });
});

import { leadsWaitingPlan } from "../src/data/selectors";

describe("unit:leadsWaitingPlan — #3371 PR-D1, the founder 18.12 (#4644)", () => {
  const lead = (receivedAt: string, status = "new", createdBy?: string) => ({ receivedAt, status, createdBy }) as never;
  it("counts the site's new leads received since the company stopped writing; a person's lead, an older one, a handled one — not", () => {
    const leads = [
      lead("2026-12-19T01:00:00Z"),
      lead("2026-12-19T02:00:00Z"),
      lead("2026-12-18T23:00:00Z"), // before
      lead("2026-12-19T03:00:00Z", "replied"), // handled
      lead("2026-12-19T04:00:00Z", "new", "u1"), // typed by a person
    ];
    expect(leadsWaitingPlan(leads, { status: "read_only", readOnlySince: "2026-12-19T00:00:00Z" })).toBe(2);
  });
  it("a plan that writes, or none read — 0", () => {
    const leads = [lead("2026-12-19T01:00:00Z")];
    expect(leadsWaitingPlan(leads, undefined)).toBe(0);
    expect(leadsWaitingPlan(leads, { status: "active" })).toBe(0);
    expect(leadsWaitingPlan(leads, { status: "read_only", readOnlySince: null })).toBe(0);
  });
});
