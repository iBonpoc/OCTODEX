/**
 * #2656: «don't sign — change it» right after a signature on this phone (no `approval` read back yet) names the doc's first
 * option — the one sign_estimate_on_site signs (T623). Before the fix the op carried no option and the cloud fell back to
 * the old reopen_estimate (any signature, unchecked); with that door closed it would be refused.
 */
import { describe, expect, it } from "vitest";
import { signedOptionOf, withSignedOption } from "../src/data/signedOption";
import type { Estimate } from "../src/data/types";

const doc = { options: [{ id: "o-first", name: "A", lines: [] }, { id: "o-second", name: "B", lines: [] }] } as unknown as Estimate["doc"];
const est = (x: Partial<Estimate>) => ({ status: "awaiting_countersign", doc, ...x }) as Estimate;

describe("unit:signedOption — #2656", () => {
  it("the signature read back from the cloud: its option", () => {
    expect(signedOptionOf(est({ approval: { optionId: "o-second" } as Estimate["approval"] }))).toBe("o-second");
  });
  it("signed on this phone, not read back yet: the doc's first option", () => {
    expect(withSignedOption(est({ signature: "M0 0 L2 2" }))).toEqual({ signedOptionId: "o-first" });
  });
  it("no signature known, no doc, or not awaiting: nothing named", () => {
    expect(withSignedOption(est({}))).toEqual({});
    expect(withSignedOption(est({ signature: "M0 0", doc: undefined }))).toEqual({});
    expect(withSignedOption(est({ status: "sent", signature: "M0 0" }))).toEqual({});
  });
});
