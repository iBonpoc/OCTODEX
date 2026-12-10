/** #4015 PR 8: the client's head on the one system — the summary's sum and the contact row's words (DS §12.13.0 parts 3–4). */
import { describe, expect, it } from "vitest";
import { clientContactLine, clientHeadFigure } from "../src/features/client/clientHead";

describe("client head: the sum (part 4)", () => {
  it("only a debt, and only to who sees money", () => {
    expect(clientHeadFigure(184000, true)).toBe(184000);
    expect(clientHeadFigure(0, true)).toBeUndefined();
    expect(clientHeadFigure(-500, true)).toBeUndefined();
    expect(clientHeadFigure(184000, false)).toBeUndefined();
  });
});

describe("client head: the contact row (part 3)", () => {
  const addr = "1420 Oak Grove Ave";
  it("the phone big, the street under it (the name is the header's)", () => {
    expect(clientContactLine({ phone: "(626) 555-0142", email: "s@m.us", address: addr })).toEqual({ title: "(626) 555-0142", subtitle: addr });
  });
  it("no phone — the mail; no mail either — the street alone, not twice", () => {
    expect(clientContactLine({ email: "s@m.us", address: addr })).toEqual({ title: "s@m.us", subtitle: addr });
    expect(clientContactLine({ address: addr })).toEqual({ title: addr, subtitle: undefined });
  });
  it("nothing to say — no row", () => {
    expect(clientContactLine({})).toBeNull();
  });
});
