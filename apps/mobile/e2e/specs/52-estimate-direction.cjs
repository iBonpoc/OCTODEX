/**
 * T2 (docs/specs/11-trade.md §1, handoff S16): «Направление» on the estimate screen.
 * The office changes it until the client signs; the change stays on the estimate (the lead is not touched);
 * after a signature it is read-only (the job keeps its own); a tech changes it only in a draft.
 */
const KEY = "octo.db.v5";

async function patchEstimate(h, id, patch) {
  await h.page.evaluate(
    ({ KEY, id, patch }) => {
      const raw = JSON.parse(localStorage.getItem(KEY));
      raw.db.estimates = raw.db.estimates.map((e) => (e.id === id ? { ...e, ...patch } : e));
      localStorage.setItem(KEY, JSON.stringify(raw));
    },
    { KEY, id, patch },
  );
}

const { estDetails } = require("../estimateMenu.cjs");
// #5105: «Направление» is in the sheet of the header's ⌄ — opened before the row is pressed or looked for
const dirButton = (h) => h.page.getByRole("button", { name: "Направление" });
const dirRow = (h) => h.page.getByTestId("dir-row").locator("visible=true").first();

exports.run = async (h) => {
  const p = h.page;

  // director, a sent estimate (demo e6, from lead l5): choose a direction
  await h.go("/estimate/e6");
  await estDetails(p);
  await dirRow(h).waitFor({ timeout: 5000 }); // direction row on the estimate
  let db = await h.db();
  const leadBefore = db.leads.find((l) => l.id === "l5")?.serviceCategoryId;
  await estDetails(p);
  await dirButton(h).first().click();
  await p.waitForTimeout(300);
  await h.sheet().getByRole("radio", { name: "Электрика" }).click(); // option rows (spec 56 wave 5а)
  await p.waitForTimeout(400);
  await h.expectText(/Направление изменено/, "toast after the change");
  await h.expectText(/Электрика/, "the chosen direction is shown");
  db = await h.db();
  h.expect(db.estimates.find((e) => e.id === "e6")?.serviceCategoryId === "cat-electrical", "saved on the estimate");
  h.expect(db.leads.find((l) => l.id === "l5")?.serviceCategoryId === leadBefore, "the change does not go back to the lead");

  // back to «no direction»
  await estDetails(p);
  await dirButton(h).first().click();
  await p.waitForTimeout(300);
  await h.sheet().getByRole("radio", { name: "Без направления" }).click(); // the directions are option rows (spec 56 wave 5а)
  await p.waitForTimeout(400);
  db = await h.db();
  h.expect(!db.estimates.find((e) => e.id === "e6")?.serviceCategoryId, "direction cleared");

  // signed by both (demo e5): shown, not changeable
  await patchEstimate(h, "e5", { serviceCategoryId: "cat-plumbing" });
  await h.go("/estimate/e5");
  await estDetails(p);
  await h.expectText(/Сантехника/, "a signed estimate shows its direction");
  h.expect((await dirButton(h).count()) === 0, "a signed estimate: the direction is read-only");

  // client signed, waiting for the company: read-only too
  await patchEstimate(h, "e6", { status: "awaiting_countersign" });
  await h.go("/estimate/e6");
  await estDetails(p);
  await dirRow(h).waitFor({ timeout: 5000 }); // the row is shown while waiting for the company
  h.expect((await dirButton(h).count()) === 0, "client signed: the direction is read-only");

  // a tech: not in a sent estimate, yes in a draft
  // #5294: the editor and the direction are his only on an estimate he made himself
  await patchEstimate(h, "e6", { status: "sent", createdBy: (await h.db()).me });
  await p.evaluate(() => localStorage.setItem("octo.role.v1", JSON.stringify("tech")));
  await h.go("/estimate/e6");
  await estDetails(p);
  h.expect((await dirButton(h).count()) === 0, "tech: a sent estimate keeps its direction");
  await patchEstimate(h, "e6", { status: "draft" });
  await h.go("/estimate/e6");
  await estDetails(p);
  await dirButton(h).first().click();
  await p.waitForTimeout(300);
  await h.sheet().getByRole("radio", { name: "Покраска" }).click();
  await p.waitForTimeout(400);
  db = await h.db();
  h.expect(db.estimates.find((e) => e.id === "e6")?.serviceCategoryId === "cat-painting", "tech changes the direction of a draft");
};
