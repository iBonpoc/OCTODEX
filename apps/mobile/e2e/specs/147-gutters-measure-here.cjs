/**
 * e2e 147 — «Замер желобов» (было «Замерить здесь») → «Привязать» (docs/specs/33-gutters-screens.md П21 M5b; стык S1b). Every view.
 * - the home «＋» has «Замер желобов» (было «Замерить здесь») only while the module is active;
 * - it asks «Для кого замер?» (#3247: the one client picker), «Без клиента — черновик» opens a new draft without a lead; before the first save there is no «Привязать»; after it — there is;
 * - «Привязать» → «Привязать замер» → a new lead by its phone right in the sheet (founder 09.11, #688); saved → the new lead's card has «Открыть замер», and the draft
 *   is now the lead's; the canvas shows the lead.
 * Finds things by testID; waits on what it checks.
 */
const { pressEscUntilClosed, waited } = require("../sheet.cjs");
const { skipLength, pressWhenStill, editDrawing, enableGutters } = require("../gutters.cjs");
const DB_KEY = "octo.db.v5";

// #3615: this spec starts with the module NOT switched on (it checks what is not there yet), then switches it on
exports.moduleDemo = "off";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  // v2 (#2350): the home «＋» is the header's CreateButton (`today-create`, every width), its items `fab-<id>` in the menu
  const plus = () => tid("today-create").getByRole("button");
  const waitFor = async (ok, what, tries = 40) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await p.waitForTimeout(150); v = await ok(); }
    h.expect(!!v, what);
  };
  const data = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters ?? { measurements: [] }, DB_KEY);
  const here = () => tid("fab-module.gutters.here");

  // off: not in «＋»
  await h.go("/today");
  await plus().first().click();
  h.expect(await waited(tid("fab-lead").or(tid("fab-module.gutters.here")).first().waitFor({ timeout: 5000 })), "«＋» opened");
  h.expect((await here().count()) === 0, "off: no «Замер желобов» (было «Замерить здесь»)"); // i18n-old: ok — the old name on purpose
  await pressEscUntilClosed(p);

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });

  await h.go("/today");
  await plus().first().click();
  await here().waitFor({ timeout: 5000 });
  await h.shot("plus");
  await here().click();
  // #3247 (founder 01.12): «Новый замер» asks «Для кого замер?» first — the one client picker; a draft without a client here
  await tid("est-client-pick").waitFor({ timeout: 8000 });
  h.expect((await tid("pick-new-lead").count()) === 1, "«Новый лид» is offered");
  await h.shot("for-whom");
  await tid("pick-draft").click();
  await p.waitForURL(/\/module\/gutters\/draw$/, { timeout: 5000 });
  await tid("draw-surface").waitFor({ timeout: 8000 });
  h.expect((await tid("draw-to-lead").count()) === 0, "nothing saved yet: no «Привязать»");

  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.42;
  await p.mouse.move(b.x + b.width * 0.25, y);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.25 + (0.45 * i) / 12), y);
  await p.mouse.up();
  await skipLength(p);
  await tid("draw-to-lead").waitFor({ timeout: 6000 });
  const mid = new URL(p.url()).searchParams.get("m");
  h.expect(!!mid, "saved as a measurement");
  // the phone's copy is written with a pause after the save: wait on it (rule 19), do not read it once
  await waitFor(async () => (await data()).measurements.some((m) => m.id === mid && !m.leadId && !m.propertyId), "a draft without a lead or a property");
  await h.shot("draft");

  // «Привязать» → the core's new-lead form
  await tid("draw-to-lead").getByRole("button").click();
  // «Привязать замер» (founder 09.11): a new lead, an open lead or a client — here «Новая заявка»
  await tid("link-sheet").waitFor({ timeout: 5000 });
  // a new lead by its phone right here (#688; before: the core's form)
  const name = `Measure ${h.layout.width}`;
  await tid("link-new-phone").locator("input").pressSequentially(`626555${String(2000 + h.layout.width).slice(-4)}`);
  await tid("link-new-name").locator("input").fill(name);
  await tid("link-new-save").getByRole("button").click();
  await waitFor(async () => (await tid("link-sheet").count()) === 0, "the sheet closes");
  let leadId;
  await waitFor(async () => { leadId = await p.evaluate(([k, n]) => (((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.leads || []).find((l) => l.name === n) || {}).id, ["octo.db.v5", name]); return !!leadId; }, "the new lead is in the store");
  await waitFor(async () => (await tid("draw-lead").count()) === 1 && (await tid("draw-lead").innerText()).includes(name), "the canvas shows the new lead");
  await waitFor(async () => (await data()).measurements.some((m) => m.id === mid && m.leadId === leadId), "the draft is the new lead's");
  await h.go(`/lead/${leadId}`);
  await tid("module-gutters-measure").waitFor({ timeout: 8000 });
  h.expect(/Открыть замер/.test(await tid("module-gutters-measure").innerText()), "the lead card: «Открыть замер»");
  await h.shot("lead");
  await tid("module-gutters-measure").getByRole("button").click();
  // spec 33 П25.3 В: the measurement's card, then «Править чертёж» — its canvas
  await waitFor(() => /\/module\/gutters\/view/.test(p.url()) && new URL(p.url()).searchParams.get("m") === mid, "it opens the draft's card");
  await tid("view-screen").waitFor({ timeout: 8000 });
  await editDrawing(p); // #2995: in «⋯» on the card's own screen
  await tid("draw-lead").waitFor({ timeout: 8000 });
  h.expect((await tid("draw-lead").innerText()).includes(name), "the canvas shows the lead");
};
