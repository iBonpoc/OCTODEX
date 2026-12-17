/**
 * #4591 (founder 17.12.2026, #4588 п.3 А; DS §12.12 «Рамка срочности»): the «Сейчас» card's urgent frame — warn while time runs,
 * bad when it is out; none at rest; one per screen (only the screen's NowCard); never in a list row.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { component } from "@octo/design-tokens";
import { leadUrgency, visitUrgency } from "../src/features/urgency";
import { LEAD_SETTINGS_DEFAULT } from "../src/features/leadSettings";

const src = (p: string) => readFileSync(join(__dirname, "..", "src", p), "utf8");

describe("#4591: when «Сейчас» wears the urgent frame", () => {
  it("a lead waiting for our reply: under 15 min — warn, from 15 — bad", () => {
    expect(leadUrgency({ kind: "reply", minutes: 4, attempts: 0, status: "info" }, LEAD_SETTINGS_DEFAULT)).toBe("warn");
    expect(leadUrgency({ kind: "reply", minutes: 14, attempts: 0, status: "warn" }, LEAD_SETTINGS_DEFAULT)).toBe("warn");
    expect(leadUrgency({ kind: "reply", minutes: 15, attempts: 0, status: "bad" }, LEAD_SETTINGS_DEFAULT)).toBe("bad");
    expect(LEAD_SETTINGS_DEFAULT.replyBadMin).toBe(15);
  });
  it("a lead's overdue step — bad; a step in time, waiting for the client, done — no frame", () => {
    expect(leadUrgency({ kind: "step", status: "bad" }, LEAD_SETTINGS_DEFAULT)).toBe("bad");
    expect(leadUrgency({ kind: "step", status: "info" }, LEAD_SETTINGS_DEFAULT)).toBeUndefined();
    expect(leadUrgency({ kind: "wait", days: 6, action: "remind", status: "warn", about: "estimate" }, LEAD_SETTINGS_DEFAULT)).toBeUndefined();
    expect(leadUrgency({ kind: "done", status: "ok" }, LEAD_SETTINGS_DEFAULT)).toBeUndefined();
  });
  it("a visit: late — warn, missed — bad; unassigned or waiting for payment are not a running clock", () => {
    expect(visitUrgency({ status: "warn", label: "late.notLeft" })).toBe("warn");
    expect(visitUrgency({ status: "warn", label: "late.enRoute" })).toBe("warn");
    expect(visitUrgency({ status: "bad", label: "st.missed" })).toBe("bad");
    expect(visitUrgency({ status: "warn", label: "st.unassigned" })).toBeUndefined();
    expect(visitUrgency({ status: "warn", label: "st.awaiting" })).toBeUndefined();
    expect(visitUrgency({ status: "neutral", label: "st.scheduled" })).toBeUndefined();
  });
  it("the frame is 2 pt in the status word tone, never yellow", () => {
    expect(component.urgentFrame).toBe(2);
    const s = src("ui/nowCard.tsx");
    expect(s).toMatch(/borderWidth: component\.urgentFrame/);
    expect(s).toMatch(/borderColor: c\.status\[urgent\]\.text/);
    expect(s).not.toMatch(/borderColor: c\.acc/);
  });
  it("only the screens' one NowCard asks for it: the lead, Главная, «Выезды»", () => {
    expect(src("features/lead/LeadCard.tsx")).toMatch(/const urgent = leadUrgency\(turn, settings\)/);
    expect(src("features/lead/LeadCard.tsx")).toMatch(/urgent=\{urgent\} status=\{urgentWord\}/);
    expect(src("app/(tabs)/today.tsx")).toMatch(/urgent: visitUrgency\(st\)/);
    expect(src("app/(tabs)/visits.tsx")).toMatch(/urgent: visitUrgency\(st\)/);
  });
  it("no coloured edge in a list row (estimates, invoices, the report, the import)", () => {
    for (const f of ["features/listCards.tsx", "app/reports/[id].tsx", "app/client/import.tsx"]) {
      for (const m of src(f).matchAll(/\bedge=\{([^}]*)\}/g)) expect(m[1], f).toBe("null");
    }
  });
});
