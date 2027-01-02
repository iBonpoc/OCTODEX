/** #5663: «Проверить» — GoRix answers for itself, then only a NEW signal by the checked link counts, and «no signal» is a minute after the coming back */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/cloud/intake", () => ({ INTAKE_URL: "https://x.test/functions/v1/lead-intake" }));

import { cameBack, checkCame, checkStep, CHECK_WAIT_MS, selfAnswer, startCheck } from "@/features/thumbtackCheck";
import type { IntakeSignal } from "@/features/intakeSettings";

const at = (h: number) => new Date(Date.UTC(2027, 0, 10, h)).toISOString();
const sig = (h: number, more: Partial<IntakeSignal> = {}): IntakeSignal => ({ endpointId: "e1", kind: "other", at: at(h), ...more });

describe("what GoRix says of itself", () => {
  it("ready and off — only in the function's own words", () => {
    expect(selfAnswer(200, { ok: true, state: "ready" })).toBe("ready");
    expect(selfAnswer(200, { ok: true, state: "off" })).toBe("off");
    expect(selfAnswer(404, { ok: false, code: "not_found" })).toBe("gone");
  });
  it("anything else is «no answer», never «ready»", () => {
    for (const [status, body] of [[200, null], [200, { ok: true }], [200, "<html>"], [200, { ok: false, state: "ready" }], [404, null], [404, { message: "no function" }], [401, { ok: false }], [503, { ok: false, code: "busy" }]] as const)
      expect(selfAnswer(status, body)).toBe("down");
  });
});

describe("the minute", () => {
  const c = { id: "e1", openedAt: 1_000 };
  it("does not go while the person is on Thumbtack's page, however long", () => {
    expect(checkStep({ id: "e1" }, 9e9)).toBe("ready");
    expect(checkStep(c, 1_000 + 30 * CHECK_WAIT_MS)).toBe("wait");
  });
  it("goes from the coming back, and from the last one", () => {
    const back = cameBack(c, 500_000);
    expect(checkStep(back, 500_000 + CHECK_WAIT_MS - 1)).toBe("wait");
    expect(checkStep(back, 500_000 + CHECK_WAIT_MS)).toBe("none");
    expect(checkStep(cameBack(back, 900_000), 900_000 + CHECK_WAIT_MS - 1)).toBe("wait");
  });
  it("without Thumbtack opened a coming back says nothing", () => {
    expect(checkStep(cameBack({ id: "e1" }, 5), 9e9)).toBe("ready");
  });
  it("the server has not answered since — «no signal» is not known", () => {
    expect(checkStep(cameBack(c, 500_000), 499_000)).toBe("wait");
  });
});

describe("what counts as the answer", () => {
  it("the signals of before, the newest of them too, do not", () => {
    const before = [sig(3), sig(5, { kind: "lead" })];
    const c = startCheck("e1", before);
    expect(c).toEqual({ id: "e1", baseline: at(5) });
    expect(checkCame(c, before)).toBeUndefined();
    expect(checkCame(c, [...before, sig(4, { kind: "message" })])).toBeUndefined();
    expect(checkCame(c, [...before, sig(6)])?.at).toBe(at(6));
  });
  it("nothing had ever come — the first one does", () => {
    expect(checkCame(startCheck("e1", []), [sig(1)])?.at).toBe(at(1));
  });
  it("a second check does not take the answer of the first", () => {
    const first = [sig(6)];
    expect(checkCame(startCheck("e1", first), first)).toBeUndefined();
  });
  it("another profile's signal, one by the link before, one not understood — do not", () => {
    const c = startCheck("e1", [sig(5), sig(7, { endpointId: "e2" })]);
    expect(c.baseline).toBe(at(5));
    for (const more of [{ endpointId: "e2" }, { byOldLink: true }, { kind: "unknown" as const }]) expect(checkCame(c, [sig(8, more)])).toBeUndefined();
    // …and do not hide the one that does
    expect(checkCame(c, [sig(8, { kind: "unknown" }), sig(7), sig(9, { endpointId: "e2" })])?.at).toBe(at(7));
  });
});
