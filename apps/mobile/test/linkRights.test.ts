/**
 * #4266 (crm review of #4265): the client's link and the company's signature are offered on a screen only to the office — by the
 * person (as the server) AND by the role shown: the demo's person is the director whatever role is picked, so the technician's view
 * never offers «Отозвать ссылку». Test of `canManageLinkAs` and of the estimate screen using it everywhere.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { canManageLink, canManageLinkAs } from "../src/features/estimateSign";
import { canChangeJobCategory } from "../src/features/access";
import { canSeeProfit } from "../src/nav/roles";

const db = { members: [{ id: "u1", roles: ["director"] }, { id: "u2", roles: ["tech"] }] } as never;

describe("link rights (#4266)", () => {
  it("the director person in a technician's view — no; in the director's or dispatcher's view — yes", () => {
    expect(canManageLink(db, "u1")).toBe(true);
    expect(canManageLinkAs(db, "u1", "tech")).toBe(false);
    expect(canManageLinkAs(db, "u1", "sales")).toBe(false);
    expect(canManageLinkAs(db, "u1", "director")).toBe(true);
    expect(canManageLinkAs(db, "u1", "dispatcher")).toBe(true);
  });
  it("a technician person never, whatever the view", () => {
    expect(canManageLinkAs(db, "u2", "director")).toBe(false);
  });
  it("the estimate's screen asks the role-aware check everywhere (revoke, reopen/decline, the company's signature)", () => {
    const src = readFileSync(join(__dirname, "..", "src", "features", "EstimateCard.tsx"), "utf8");
    expect(src).not.toMatch(/canManageLink\(/);
    expect(src.match(/canManageLinkAs\(/g)?.length).toBe(3);
  });
  it("the job: the direction and «Ожидаемая прибыль» are the office's — never the technician's (lead, #4266)", () => {
    expect(canChangeJobCategory("tech")).toBe(false);
    for (const r of ["director", "dispatcher", "sales"] as const) expect(canChangeJobCategory(r)).toBe(true);
    expect(canSeeProfit("tech")).toBe(false);
    expect(canSeeProfit("director") && canSeeProfit("dispatcher")).toBe(true);
    const job = readFileSync(join(__dirname, "..", "src", "app", "job", "[id].tsx"), "utf8");
    // the profit row only under `showMoney = canSeeProfit(role)`; the direction row read-only for whom `canChangeJobCategory` says no
    expect(job).toMatch(/const showMoney = canSeeProfit\(store\.role\)( && !foreign)?;/); // #4986: and never on another person's deal
    expect(job).toMatch(/showMoney && showProfit \? \([\s\S]{0,80}<GroupRow wrap testID="job-profit"/);
    // #5475: it is counted from our costs — only for who gets them
    expect(job).toMatch(/const pr = showMoney && seeCosts\(db, store\.role, store\.mode\) \? jobProfit\(db, j\.id\) : null;/);
    expect(job).toMatch(/<ServiceCategoryRow[^>]*readOnly=\{(foreign \|\| )?!canChangeJobCategory\(store\.role\)\}/);
  });
});
