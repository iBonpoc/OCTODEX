/**
 * #5189: «⋯» of a note does what it says — «Закрепить» / «Открепить», «Удалить» and its «Вернуть». The menu closes before the
 * pick runs (#743), so the pick must not read the note from the state the close has just reset.
 */
const { pressUndo } = require("../gutters.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const BODY = "Ворота открыты, собака привязана";
  const stored = () => p.evaluate((b) => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.notes || []).find((n) => n.body === b), BODY);
  const until = (fn, what) =>
    p.waitForFunction(fn, BODY, { timeout: 5000 }).catch(() => h.expect(false, what));

  await h.go("/lead/l1");
  await h.clickText("Переписка");
  await p.getByPlaceholder("Собака во дворе, где парковаться…").locator("visible=true").fill(BODY);
  await h.click("Добавить заметку");
  await until((b) => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.notes || []).some((n) => n.body === b), "the note is written");
  const id = (await stored()).id;

  await tid(`note-more-${id}`).getByRole("button").click();
  await tid("note-menu-pin").click();
  await until((b) => JSON.parse(localStorage.getItem("octo.db.v5")).db.notes.find((n) => n.body === b)?.pinned === true, "«Закрепить» pins the note");

  await tid(`note-more-${id}`).getByRole("button").click();
  await tid("note-menu-pin").click();
  await until((b) => JSON.parse(localStorage.getItem("octo.db.v5")).db.notes.find((n) => n.body === b)?.pinned === false, "«Открепить» unpins it");

  await tid(`note-more-${id}`).getByRole("button").click();
  await tid("note-menu-delete").click();
  await until((b) => !JSON.parse(localStorage.getItem("octo.db.v5")).db.notes.some((n) => n.body === b && !n.deleted), "«Удалить» deletes the note");
  await pressUndo(p);
  await until((b) => JSON.parse(localStorage.getItem("octo.db.v5")).db.notes.some((n) => n.body === b && !n.deleted), "«Вернуть» brings it back");
  await h.shot("note-menu");
};
