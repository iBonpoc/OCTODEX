/**
 * #5571 п. 14 — the estimate's editor as the founder's prototype. Every view.
 * - a group's figures, one rule: what the client pays, under it what its expenses cost; nothing sold — the expenses alone;
 * - a discount emptied by hand stays empty whatever square is pressed (red before: the old number came back into the client's total);
 * - «Материалы» is renamed and moved from its own menu (a right click), the name is saved (red before: the new name was lost);
 * - the title typed in its sheet is in the estimate before the sheet is closed;
 * - the bar with the main step stands on every width, whole inside the screen.
 * Finds things by testID; waits on what it checks (CHECKS §9).
 */
const line = require("../estimateLine.cjs");
const totals = require("../estimateTotals.cjs");
const KEY = "octo.db.v5", ID = "e-5571-look";

exports.run = async (h) => {
  const p = h.page;
  const tid = (x) => p.getByTestId(x).locator("visible=true").first();
  const text = async (x) => (await tid(x).innerText()).replace(/\s+/g, " ").trim();
  const saved = async () => (await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY)).db.estimates.find((e) => e.id === ID);
  /** what is stored of this estimate comes to be so (`test` runs in the page) */
  const until = (test, what) => p.waitForFunction(([k, id, f]) => new Function("e", `return ${f}`)(JSON.parse(localStorage.getItem(k)).db.estimates.find((e) => e.id === id)), [KEY, ID, test], { timeout: 8000 }).catch(() => { throw new Error(`not in time: ${what}`); });
  await h.go("/today");
  const s = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const base = s.db.estimates.find((e) => e.doc && e.customerId && e.propertyId);
  const doc = JSON.parse(JSON.stringify(base.doc));
  const L = (id, group, unitPriceCents, x = {}) => ({ id, name: `Line ${id}`, group, quantity: "1", unit: "ea", unitPriceCents, ...x });
  doc.options = [{ ...doc.options[0], sections: undefined, lines: [L("m", "material", 84543, { unitCostCents: 65915 }), L("w", "labor", 200500, { unitCostCents: 0 }), L("pay", "labor", 0, { unitCostCents: 80000, clientVisible: false }), L("ads", "service", 0, { unitCostCents: 32500, clientVisible: false })] }];
  doc.settings = { ...doc.settings, discount: { kind: "pct", value: "0.1" }, deposit: { kind: "none" }, tax: { enabled: false, rateBps: 0, groups: { service: true, labor: true, material: true } } };
  s.db.estimates.push({ ...base, id: ID, number: "EST-5571", title: "Roof", status: "draft", leadId: undefined, sentAt: undefined, lastSentAt: undefined, viewedAt: undefined, token: undefined, approval: undefined, countersign: undefined, doc });
  await h.seed(KEY, s);
  await h.go(`/estimate/${ID}`);
  await line.ready(h);

  // the groups' figures
  const head = async (i) => (await tid(`est-section-auto-${i}`).innerText()).replace(/\s+/g, " ");
  const [m, w, o] = [await head(1), await head(2), await head(3)];
  h.expect(m.includes("Материалы") && m.includes("$845.43") && !m.includes("−"), `the materials: the client's sum alone (${m})`);
  h.expect(w.includes("$2,005.00") && w.includes("−$800.00"), `the work: the client's sum and its expenses apart (${w})`);
  h.expect(o.includes("Услуги") && o.includes("−$325.00") && !o.includes("$0.00"), `nothing sold: the expenses alone (${o})`);

  // «Только для вас»: a row for each group by its name, in their order (#5571, the founder 01.01)
  const costs = (await p.locator('[data-testid^="est-own-sec-"]').locator("visible=true").allInnerTexts()).map((x) => x.replace(/\s+/g, " ").trim());
  h.expect(costs.join(" | ") === "Материалы −$659.15 | Работа −$800.00 | Услуги −$325.00", `what goes on each group (${costs.join(" | ")})`);
  // the ways to add: buttons under the lines, «Раздел» too
  for (const id of ["est-add-new", "est-add-catalog", "est-add-section"]) h.expect((await p.getByTestId(id).locator("visible=true").count()) === 1, `under the lines: ${id}`);

  // the bar: whole in the screen, on every width
  const bar = await tid("ue-save-bar").boundingBox(), view = p.viewportSize();
  h.expect(!!bar && bar.y + bar.height <= view.height && bar.x >= 0 && bar.x + bar.width <= view.width, `the bar is whole (${JSON.stringify(bar)})`);
  await h.shot("top");

  // a discount emptied by hand
  h.expect((await totals.sumOf(h, "est-discount-row")) === "−$285.04", "10 % of $2,850.43");
  await totals.fill(h, "est-discount-pct", "");
  h.expect((await totals.sumIs(h, "est-discount-row", "—")) === "—", "emptied: no discount");
  await tid("est-discount-row-mode-fixed").click();
  await tid("est-discount-fixed").waitFor({ timeout: 3000 });
  await tid("est-discount-row-mode-pct").click();
  await tid("est-discount-pct").waitFor({ timeout: 3000 });
  h.expect((await tid("est-discount-pct").locator("input").inputValue()) === "" && (await totals.sumOf(h, "est-discount-row")) === "—", "the squares do not bring it back");
  h.expect((await text("est-total")).includes("$2,850.43"), "the total has no discount");

  // the group's own menu
  await tid("est-sec-toggle-auto-1").click({ button: "right" });
  await tid("est-sec-act-rename-auto-1").click();
  await tid("est-sec-name-auto-1").locator("input").fill("Roof parts");
  await tid("est-sec-name-auto-1").locator("input").press("Enter");
  await until(`(e.doc.options[0].sections || []).some((x) => x.title === "Roof parts")`, "the group's new name is saved");
  h.expect((await saved()).doc.options[0].lines.length === 4, "every line is there");

  // the title: in the estimate while its sheet is still open
  await tid("ue-title").click();
  await tid("ue-title-field").locator("input, textarea").first().fill("New roof and gutters");
  await until(`e.title === "New roof and gutters"`, "the title is saved while it is typed");
  await tid("est-nt-done").getByRole("button").click();
  h.expect((await text("ue-title")).includes("New roof and gutters"), "the row says it");
  h.expect(!(await saved()).doc.settings.discount, "the emptied discount is saved as none");
  await h.shot("bottom");
};
