/**
 * e2e 471 — #2002 (founder 17.11: «кнопка дальше и кнопка назад… вспомнил, что сделал ошибку»): the company setup wizard has
 * «‹ Назад» next to the main button from the 2nd step. Every view, by testID and the store.
 * - Step 1 has no «Назад»; outside the wizard there is none.
 * - What is typed on a step is kept by «Назад» (saved quietly), and the step before opens with its own fields.
 * - The required field of the step before is asked again there: an empty name keeps «Сохранить и дальше» off.
 * - A list step (licenses) goes back too.
 * - #4661 PR-3 (#4691 п.2): the header «‹» over typed work asks the one question; its «Сохранить» keeps it and goes to the step
 *   BEFORE (never on to the next step).
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const path = () => new URL(p.url()).pathname + new URL(p.url()).search;

  // step 1: no «Назад»
  await h.go("/company/profile?wizard=1");
  await tid("co-save").waitFor({ timeout: 8000 });
  h.expect((await tid("co-wizard-back").count()) === 0, "step 1 has no «Назад»");

  // step 2: type a street, «Назад» → step 1; the street is kept
  await h.go("/company/address?wizard=1");
  await tid("co-wizard-back").waitFor({ timeout: 8000 });
  const street = p.getByPlaceholder(/улица|Street|Улица/i).locator("visible=true").first();
  await street.fill("471 Back Street");
  const back = tid("co-wizard-back");
  const bb = await back.boundingBox();
  const sb = await tid("co-save").boundingBox();
  h.expect(!!bb && !!sb, "«Назад» and the main button are on the screen");
  h.expect(bb.x < sb.x && Math.abs(bb.y - sb.y) <= 2, `«Назад» on the left of «Сохранить и дальше», in one row (${bb.x},${bb.y} / ${sb.x},${sb.y})`);
  await back.locator('[role="button"]').first().click();
  await p.waitForURL((u) => u.pathname === "/company/profile" && u.search.includes("wizard=1"), { timeout: 8000 });
  h.expect(true, `«Назад» opened step 1 (${path()})`);
  await p.waitForFunction(() => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.company?.address?.line1 === "471 Back Street", null, { timeout: 8000 });
  h.expect(true, "what was typed on step 2 is kept");
  await h.shot("step1-after-back");

  // the required field of step 1 is asked again: an empty name keeps the main button off
  const name = tid("co-group-profile").locator("input").first();
  const was = await name.inputValue();
  await name.fill("");
  // wait for what is checked: the button turns off after the field re-renders
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="co-save"] [role="button"]')].some((e) => e.offsetParent !== null && e.getAttribute("aria-disabled") === "true"), null, { timeout: 4000 });
  h.expect(true, "an empty name: «Сохранить и дальше» is off");
  await name.fill(was);

  // forward again: step 2 shows the kept street
  await tid("co-save").locator('[role="button"]').first().click();
  await p.waitForURL((u) => u.pathname === "/company/address", { timeout: 8000 });
  await p.getByPlaceholder(/улица|Street|Улица/i).locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect((await p.getByPlaceholder(/улица|Street|Улица/i).locator("visible=true").first().inputValue()) === "471 Back Street", "step 2 shows the kept street");

  // the header «‹» over typed work → «Сохранить» in the question: the step before, the work kept (never the next step)
  // (the phone's header «‹»; from 820 the way back is the trail and the wizard's own «Назад» — checked above)
  await h.go("/company/address?wizard=1");
  await tid("co-wizard-back").waitFor({ timeout: 8000 });
  if (await p.getByTestId("hdr-back").locator("visible=true").count()) {
  await p.getByPlaceholder(/улица|Street|Улица/i).locator("visible=true").first().fill("472 Ask Street");
  await tid("hdr-back").click();
  await tid("unsaved-save").waitFor({ timeout: 8000 });
  await tid("unsaved-save").click();
  await p.waitForURL((u) => u.pathname === "/company/profile" && u.search.includes("wizard=1"), { timeout: 8000 });
  h.expect(true, `«‹» → «Сохранить»: the step before (${path()})`);
  await p.waitForFunction(() => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.company?.address?.line1 === "472 Ask Street", null, { timeout: 8000 });
  h.expect(true, "«‹» → «Сохранить»: what was typed is kept");
  }

  // a list step goes back too
  await h.go("/company/licenses?wizard=1");
  await tid("co-wizard-back").waitFor({ timeout: 8000 });
  await tid("co-wizard-back").locator('[role="button"]').first().click();
  await p.waitForURL((u) => u.pathname === "/company/contacts" && u.search.includes("wizard=1"), { timeout: 8000 });
  h.expect(true, "licenses → «Назад» → contacts");
  await h.shot("list-step");

  // #5151: an open editor on a list step has its own «Сохранить» — the step's «Дальше» is then outlined (one filled button)
  await h.go("/company/contacts?wizard=1");
  await tid("co-contact-add").waitFor({ timeout: 8000 });
  // the button's own fill, compared before and after (no colour written here)
  const fill = (id) => tid(id).evaluate((el) => [...el.querySelectorAll("*")].map((x) => getComputedStyle(x).backgroundColor).find((c) => c !== "rgba(0, 0, 0, 0)") || "none");
  const main = await fill("co-next");
  await tid("co-contact-add").click();
  await tid("co-contact-edit").locator("input").first().fill("Ann 5151");
  await tid("co-contact-save").waitFor({ timeout: 8000 });
  h.expect((await fill("co-next")) !== main, "editor open: «Дальше» is outlined");
  h.expect((await fill("co-contact-save")) === main, "…and «Сохранить» is the filled one");
  await h.shot("editor-open");

  // outside the wizard: no «Назад»
  await h.go("/company/address");
  await tid("co-save").waitFor({ timeout: 8000 });
  h.expect((await tid("co-wizard-back").count()) === 0, "outside the wizard there is no «Назад»");


  // review of #2002: an empty company name (step 1 skipped) does not stop «Назад» from keeping what is typed on step 2
  await p.waitForFunction(() => !!JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.company, null, { timeout: 8000 });
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  raw.db.company.name = "";
  await h.seed("octo.db.v5", raw);
  await h.go("/company/address?wizard=1");
  await tid("co-wizard-back").waitFor({ timeout: 8000 });
  await p.getByPlaceholder(/улица|Street|Улица/i).locator("visible=true").first().fill("471 No Name Street");
  await tid("co-wizard-back").locator('[role="button"]').first().click();
  await p.waitForURL((u) => u.pathname === "/company/profile", { timeout: 8000 });
  await p.waitForFunction(() => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.company?.address?.line1 === "471 No Name Street", null, { timeout: 8000 });
  h.expect(true, "an empty company name: what was typed on step 2 is kept by «Назад»");
};
