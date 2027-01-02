import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
vi.mock("expo-router", () => ({ router: {} }));
import { hereOf } from "../src/features/estimate/here";

describe("the editor of this very estimate opens in place (#5571)", () => {
  it("its line, its variant, the estimate itself", () => {
    expect(hereOf("/estimate/new?id=e1&line=a%2Fb", "e1")).toEqual({ line: "a/b" });
    expect(hereOf("/estimate/new?id=e1&option=o2", "e1")).toEqual({ option: "o2" });
    expect(hereOf("/estimate/new?id=e1", "e1")).toEqual({});
    expect(hereOf("/estimate/e1?line=x", "e1")).toEqual({ line: "x" });
  });
  it("another estimate, a new one, another screen — not here", () => {
    for (const href of ["/estimate/new?id=e2", "/estimate/new", "/estimate/new?customerId=c1", "/estimate/e2", "/estimate/templates", "/module/gutters/view?id=e1", "/triage"]) expect(hereOf(href, "e1"), href).toBeNull();
  });
});

it("#5571: a module's press on the estimate reads it as it is now, not as the word was drawn (the save just before may have taken the word away)", () => {
  const card = readFileSync(join(__dirname, "../src/features/estimate/card/ModuleNoteCard.tsx"), "utf8");
  expect(card).toMatch(/pressNote\(n, \{ \.\.\.store, db: store\.dbNow\(\) \}/);
});
