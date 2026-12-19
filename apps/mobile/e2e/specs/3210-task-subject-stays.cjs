/**
 * e2e 3210 — «Новая задача» from a lead: a tap on «К чему» (the lead it is tied to) does not close the form (#3210, founder 29.11:
 * «когда я нажимаю, меня выкидывают из создания задачи и открывается просто этот же клиент»). Every view, the director:
 * the lead → «Задачи» → «Новая задача» → a title typed → a tap on the row «К чему» → the form is still open, on the same lead's
 * address, the typed title kept; «Сохранить» saves the task to that lead.
 * Finds things by testID and the store; waits on what it checks.
 */
const { sheetGone } = require("../sheet.cjs");
const { objSection } = require("../objectScreen.cjs");
const KEY = "octo.db.v5";
const TITLE = "T3210 call back about the quote";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();

  await h.go("/lead/l1");
  // #4692: the lead's tasks are in «Обзор» (no «Задачи» in the strip)
  await tid("lead-task-new").click();
  await tid("task-save").waitFor({ timeout: 5000 });
  await tid("task-title").locator("input, textarea").first().fill(TITLE);
  const before = new URL(p.url()).pathname;

  // the tap on «К чему» — the lead the task is tied to
  await tid("task-subject").click();
  // the bug: the tap closed the form and pushed the same lead again (the address does not even change) — wait for exactly that,
  // the form going away; it must not come
  const closed = await p.getByTestId("task-save").first().waitFor({ state: "hidden", timeout: 1500 }).then(() => true, () => false);
  h.expect(!closed, "#3210: the form stays open after a tap on «К чему»");
  h.expect(new URL(p.url()).pathname === before, `#3210: still on the lead (${new URL(p.url()).pathname})`);
  h.expect((await tid("task-title").locator("input, textarea").first().inputValue()) === TITLE, "#3210: the typed title is kept");
  await h.shot("stays");

  await tid("task-save").click();
  await sheetGone(p);
  await p
    .waitForFunction(([k, t]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.tasks || []).some((x) => x.title === t && x.subjectId === "l1"), [KEY, TITLE], { timeout: 5000 })
    .catch(() => h.expect(false, "the task is saved to the lead"));
};
