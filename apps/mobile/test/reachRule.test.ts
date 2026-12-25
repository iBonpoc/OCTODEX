/**
 * unit:reachRule — #5331: a new lead or client takes a phone OR an email; an incomplete phone and a wrong email are errors.
 */
import { describe, expect, it } from "vitest";
import { phoneFull, reachState } from "../src/features/reach";

describe("phone or email (#5331)", () => {
  it("nothing typed — neither", () => expect(reachState(["", "  "], [""])).toEqual({ none: true, phoneBad: false, emailBad: false }));
  it("an email alone is enough", () => expect(reachState([""], ["a@example.com"])).toEqual({ none: false, phoneBad: false, emailBad: false }));
  it("a phone alone is enough", () => expect(reachState(["(626) 555-0101"], [""])).toEqual({ none: false, phoneBad: false, emailBad: false }));
  it("an incomplete phone is an error, even beside a right email", () => expect(reachState(["(626) 55"], ["a@example.com"])).toMatchObject({ phoneBad: true }));
  it("a wrong email is an error, even beside a full phone", () => expect(reachState(["6265550101"], ["a@"])).toMatchObject({ emailBad: true }));
  it("any one of the lines counts", () => expect(reachState(["6265550101", "12"], [""]).phoneBad).toBe(true));
  it("a full phone: ten digits, +1 allowed", () => expect(["6265550101", "+1 626 555 0101", "555-0101"].map(phoneFull)).toEqual([true, true, false]));
});
