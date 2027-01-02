import { expect, test } from "vitest";
import { draftOpen, holdsEdits, sameDraft, unsavedScreens } from "../src/nav/openDrafts";
import { appStackRoutes, formsAbove, stepsToForm } from "../src/nav/tabBarRule";

test("#5571: only the estimate whose editor is open is one screen; closed — a card again", () => {
  expect(sameDraft("estimate/[id]", { id: "e1" })).toBeUndefined();
  const off = draftOpen("e1"), off2 = draftOpen("e1");
  expect(sameDraft("estimate/[id]", { id: "e1", send: "1" })).toBe("e1");
  expect(sameDraft("estimate/[id]", { id: "e2" })).toBeUndefined();
  off();
  expect(sameDraft("estimate/[id]", { id: "e1" })).toBe("e1");
  off2();
  expect(sameDraft("estimate/[id]", { id: "e1" })).toBeUndefined();
});

test("#5571: the draft's screen under a card is a form only while its edits are not saved", () => {
  const state = { routeNames: ["(tabs)"], routes: [{ name: "(tabs)", key: "t" }, { name: "estimate/[id]", key: "k1" }, { name: "client/[id]", key: "k2" }], index: 2 };
  const routes = () => appStackRoutes(state, unsavedScreens());
  expect(formsAbove(routes())).toEqual([]);
  holdsEdits("k1", true);
  expect(formsAbove(routes())).toHaveLength(1);
  expect(stepsToForm(routes())).toBe(1);
  holdsEdits("k1", false);
  expect(formsAbove(routes())).toEqual([]);
});
