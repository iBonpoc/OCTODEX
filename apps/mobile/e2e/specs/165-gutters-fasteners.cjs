/**
 * e2e 165 — крепёж и расходники поставщика в настройках Gutters (docs/specs/33-gutters-parts.md П18.15, V1). Every view.
 * - director, the trial on, «Настройки» → «Расходники»: wood screw #10 × 2″ with a washer, anchor 1/4 × 1″, spike lengths
 *   on (off by default) and 7 1/2″ for a 6″ gutter, sealant in the joint's color — each saved in the company's module settings;
 * - «Цены и прайс»: plain sealant before; after the switch the sealant row is the joint's color (white), the plain one gone.
 * Chips by place, not by words (rule 19); waits on what it checks.
 */
const { openSetPage, setPick, setShown, enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";
const setRole = (h, r) => h.page.evaluate((x) => localStorage.setItem("octo.role.v1", JSON.stringify(x)), r);

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const waitFor = async (ok, what, tries = 40) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await p.waitForTimeout(150); v = await ok(); }
    h.expect(!!v, what);
  };
  const db = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db || {}, KEY);
  const use = async () => ((await db()).company?.modules?.gutters?.settings?.use) || {};
  // #4463: the fields are SelectField — WOOD_SCREWS 10x1 · 10x1.5 · 10x2; ANCHORS masonry · plastic · 3/16x7/8 · 1/4x1; SPIKE_LENGTHS 6.5 · 7 · 7.5 · 8 · 9 · 10
  const flip = (field) => tid(field).getByRole("switch").click();
  const prices = async () => {
    await h.go("/module/gutters/prices");
    await tid("gpr-parts").waitFor({ timeout: 8000 });
  };

  await h.go("/today");
  await setRole(h, "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await waitFor(async () => /^Без срока/.test((await tid("module-gutters-status").innerText()).trim()), "trial on");

  await prices();
  await waitFor(async () => (await tid("gpr-miss-sealant").count()) === 1, "plain sealant by default");
  h.expect((await tid("gpr-miss-sealant.white").count()) === 0, "no colored sealant by default");

  await openSetPage(h, "more");
  await tid("gset-use").waitFor({ timeout: 8000 });
  h.expect((await setShown(p, "gset-use-woodScrew")).includes("#10 × 1 1/2″") && /Пластиковый дюбель/.test(await setShown(p, "gset-use-anchor")), "defaults: #10 × 1 1/2″, a plastic anchor (#4335)");
  await tid("gset-use-woodScrew").scrollIntoViewIfNeeded();
  await setPick(p, "gset-use-woodScrew", "10x2");
  await waitFor(async () => (await use()).woodScrew === "10x2", "#10 × 2″ saved");
  await flip("gset-use-washer");
  await waitFor(async () => (await use()).washer === true, "the washer saved");
  await setPick(p, "gset-use-anchor", "1/4x1");
  await waitFor(async () => (await use()).anchor === "1/4x1", "1/4 × 1″ anchor saved");
  await flip("gset-use-sealantColor");
  await waitFor(async () => (await use()).sealantByColor === true, "sealant by color saved");
  await h.shot("fasteners");
  // #4463: the spike's lengths are in the spike's own sheet on «Крепления»
  await openSetPage(h, "hangers");
  await tid("gset-hanger-spike").click();
  await tid("gset-hanger-sheet").waitFor({ timeout: 5000 });
  h.expect((await tid("gset-use-spike-6").count()) === 0, "spike lengths are off by default");
  await flip("gset-use-spikeBySize");
  await waitFor(async () => (await use()).spikeBySize === true, "spike lengths on");
  await tid("gset-use-spike-6").waitFor({ timeout: 5000 });
  h.expect((await setShown(p, "gset-use-spike-6")).includes("8″"), "the 6″ gutter's spike is 8″ by default");
  await tid("gset-use-spike-6").scrollIntoViewIfNeeded();
  await setPick(p, "gset-use-spike-6", "7.5");
  await waitFor(async () => (await use()).spikeLenIn?.["6"] === "7.5", "7 1/2″ spike for a 6″ gutter saved");
  await h.shot("spike");

  await prices();
  await waitFor(async () => (await tid("gpr-miss-sealant.white").count()) === 1, "the sealant row is the joint's color");
  h.expect((await tid("gpr-miss-sealant").count()) === 0, "the plain sealant row is gone");
};
