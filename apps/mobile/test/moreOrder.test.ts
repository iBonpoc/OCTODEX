/**
 * #4259 (founder via #4093, DS §12.13.0 «Порядок «⋯»»): one order of an object's «⋯» on all six screens — «Изменить» → sending and
 * contact → the kind's rare → the look → the line → the dangerous, red, last.
 */
import { describe, expect, it } from "vitest";
import { moreItems, orderMore } from "../src/ui/templates/templateRules";

const it_ = (key: string, place?: "edit" | "send" | "rare" | "view", destructive?: boolean) => ({ key, label: key, place, destructive });

describe("«⋯» order (#4259)", () => {
  it("edit → send → rare → view, the dangerous last", () => {
    const got = moreItems([it_("cancel", undefined, true), it_("look", "view"), it_("tpl"), it_("mail", "send"), it_("edit"), it_("copy", "send")]).map((i) => i.key);
    expect(got).toEqual(["edit", "mail", "copy", "tpl", "look", "cancel"]);
  });
  it("stable inside a place; no place is rare, a key `edit` is edit", () => {
    expect(orderMore([it_("b"), it_("a"), it_("edit"), it_("c")]).map((i) => i.key)).toEqual(["edit", "b", "a", "c"]);
  });
  it("a screen with no places keeps its order (only the dangerous go last)", () => {
    expect(moreItems([it_("x", undefined, true), it_("y"), it_("z")]).map((i) => i.key)).toEqual(["y", "z", "x"]);
  });
});
