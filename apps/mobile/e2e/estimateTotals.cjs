/**
 * The estimate's totals rows «Скидка / Налог / Депозит» — one line each, set right in the row (DS §8.7а, #2454): the squares
 * `<row>-mode-<pct|fixed>` (the tax — a switch in `<row>-mode`), the field (`est-tax-rate`, `est-discount-pct|fixed`, `est-deposit-pct|fixed`), the sum `<row>-sum`.
 */
const vis = (p, id) => p.getByTestId(id).locator("visible=true").first();

/**
 * #5154: the demo company charges sales tax at `ppm` (8.875 % = 88750) — without it a new estimate and a job have no tax row. Seeded
 * with `h.seed` into the company's setting; the page is left on the favicon, the next `h.go` loads the app with it.
 */
async function companyCharges(h, ppm) {
  const p = h.page;
  const KEY = "octo.db.v5";
  await h.go("/");
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company, KEY, { timeout: 8000 });
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  raw.db.company.estimate = { ...raw.db.company.estimate, salesTax: { enabled: true, ratePpm: ppm } };
  await h.seed(KEY, raw);
}

/** the tax is a switch inside `est-tax-row-mode` (#5571); the discount and the deposit have two squares and a field that always stands */
const taxSwitch = (p) => vis(p, "est-tax-row-mode").getByRole("switch");

/** whether the row stands at `m`: "off" — the tax switched off, else an empty (or 0) field and the sum «—»; "pct" / "fixed" — the switch
 *  on, or that square chosen */
async function isAt(h, row, m) {
  const p = h.page;
  if (row === "est-tax-row") return ((await taxSwitch(p).getAttribute("aria-checked")) === "true") === (m !== "off");
  if (m !== "off") return (await vis(p, `${row}-mode-${m}`).getAttribute("aria-checked")) === "true";
  return ["", "0"].includes(await vis(p, `${row}-field`).locator("input").inputValue()) && (await sumOf(h, row)) === "—";
}

/** put a row at `m` and wait for it to stand so. The tax: its switch, pressed only when it has to flip (#5154: a new estimate of a
 *  company that charges has the tax on). The discount and the deposit (#5571): "pct" / "fixed" — a press on that square (the chosen one is
 *  left alone); "off" — there is no such square: the field is emptied */
async function mode(h, row, m) {
  const p = h.page;
  if (row !== "est-tax-row" && m === "off") {
    const input = vis(p, `${row}-field`).locator("input");
    if ((await input.inputValue()) !== "") await input.fill("");
    await input.blur();
    await p.waitForFunction((r) => [...document.querySelectorAll(`[data-testid="${r}-sum"]`)].some((e) => e.offsetParent !== null && e.innerText.trim() === "—"), row, { timeout: 3000 });
    return;
  }
  const tax = row === "est-tax-row";
  const on = tax ? taxSwitch(p) : vis(p, `${row}-mode-${m}`);
  const want = tax ? String(m !== "off") : "true";
  if ((await on.getAttribute("aria-checked")) !== want) await on.click();
  await p.waitForFunction(
    ([sel, v]) => [...document.querySelectorAll(sel)].some((e) => e.offsetParent !== null && e.getAttribute("aria-checked") === v),
    [tax ? '[data-testid="est-tax-row-mode"] [role="switch"]' : `[data-testid="${row}-mode-${m}"]`, want],
    { timeout: 3000 },
  );
}

/** type a value into a row's field (it applies at once) */
async function fill(h, field, value) {
  const input = vis(h.page, field).locator("input");
  await input.fill(String(value));
  await h.page.waitForFunction(([f, v]) => [...document.querySelectorAll(`[data-testid="${f}"] input`)].some((e) => e.offsetParent !== null && e.value === v), [field, String(value)], { timeout: 3000 });
  // done typing: the focus leaves the field (a field picked by «%» / «$» takes the focus — the bar below would stay unfolded under it)
  await input.blur();
}

/** the sales tax on at `rate` % */
async function setTax(h, rate) {
  await mode(h, "est-tax-row", "pct");
  await fill(h, "est-tax-rate", rate);
}

/** the text of a row's sum («$68.93», «—») */
const sumOf = async (h, row) => (await vis(h.page, `${row}-sum`).innerText()).trim();

/** wait until a row's sum reads `v` (the totals recount after the field) and return it; not there in time — the sum it reads */
async function sumIs(h, row, v) {
  const came = await h.page
    .waitForFunction(([r, x]) => [...document.querySelectorAll(`[data-testid="${r}-sum"]`)].some((e) => e.offsetParent !== null && e.innerText.trim() === x), [row, v], { timeout: 3000 })
    .then(() => true, () => false);
  return came ? v : sumOf(h, row);
}

module.exports = { companyCharges, mode, isAt, taxSwitch, fill, setTax, sumOf, sumIs };
