const { objOpenHead } = require("../objectScreen.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
/**
 * 3b-2 (docs/specs/17-job.md §11.1): the CA written-contract warning (a CA company, a home, no estimate, the lines over
 * $500.00 — engine caWrittenContractRequired; a commercial property — none); «Тип работы» and «Метки» on «Обзор».
 * Test prices.
 */
exports.run = async (h) => {
  // #5154: the company charges sales tax — else «no tax switch» for a role would be true for anybody
  await require("../estimateTotals.cjs").companyCharges(h, 102500);
  const p = h.page;
  // #4199: the demo's j3 has its own lines now — this check starts from a job WITHOUT lines (as the demo was), so they are cleared
  const emptyJ3 = async () => {
    const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
    raw.db.jobLines = (raw.db.jobLines ?? []).filter((l) => l.jobId !== "j3");
    raw.db.jobs = raw.db.jobs.map((j) => (j.id === "j3" ? { ...j, amountCents: 42000 } : j));
    await h.seed("octo.db.v5", raw);
  };
  const tab = async (name) => {
    await p.getByRole("tab", { name, exact: true }).locator("visible=true").click(); await p.waitForTimeout(300);
  };
  const line = async (qty, price) => {
    await p.getByRole("button", { name: "Позиция", exact: true }).first().click(); await p.waitForTimeout(400);
    await h.sheet().getByPlaceholder("Название").fill("Repair");
    await h.sheet().getByPlaceholder("Кол-во").fill(qty);
    await h.sheet().getByPlaceholder("Цена").fill(price);
    await h.sheet().getByRole("button", { name: "Сохранить", exact: true }).last().click(); await p.waitForTimeout(500);
  };

  await h.go("/job/j3");
  await emptyJ3();
  await h.go("/job/j3");
  await tab("Обзор");
  await line("5", "100");
  h.expect((await p.getByText("Нужен договор", { exact: true }).count()) === 0, "exactly $500.00 — no warning"); // i18n-old: ok
  await p.getByText("Repair", { exact: true }).first().click(); await p.waitForTimeout(400);
  await h.sheet().getByPlaceholder("Цена").fill("100.01");
  await h.sheet().getByRole("button", { name: "Сохранить", exact: true }).last().click(); await p.waitForTimeout(500);
  await h.expectText(/\$500\.05/, "the lines are there");
  h.expect((await p.getByText("Нужен договор", { exact: true }).count()) === 0, "over $500.00 on a home in CA — still no law hint (#3381)"); // i18n-old: ok
  h.expect((await p.getByText(/письменный договор/).count()) === 0, "…and no «written contract» text"); // i18n-old: ok
  h.expect((await p.getByRole("button", { name: /Сделать смету/ }).count()) === 0, "no «Сделать смету» button (it would make a second job)");
  await h.shot("ca");

  // a commercial property: none either
  await p.evaluate(() => {
    const k = "octo.db.v5";
    const s = JSON.parse(localStorage.getItem(k));
    s.db.properties = s.db.properties.map((x) => (x.id === "p3" ? { ...x, kind: "commercial" } : x));
    localStorage.setItem(k, JSON.stringify(s));
  });
  await h.go("/job/j3");
  await tab("Обзор");
  await h.expectText(/\$500\.05/, "the lines are there");
  h.expect((await p.getByText("Нужен договор", { exact: true }).count()) === 0, "a commercial property — no warning"); // i18n-old: ok

  // «Тип работы»: Ремонт → Гарантия — in the job's «⌄» (#4259: the type, the tags and the direction are the panel's «Сведения»)
  await tab("Обзор");
  await objOpenHead(p, "job-head");
  await p.getByText("Тип работы", { exact: true }).locator("visible=true").first().click(); await p.waitForTimeout(400);
  await h.sheet().getByText("Гарантия", { exact: true }).click(); await p.waitForTimeout(500);
  h.expect((await h.db()).jobs.find((j) => j.id === "j3").jobTypeId === "jt-warranty", "the job type changed");
  await h.expectText(/Гарантия/, "the details show the new type");

  // «Метки»
  await p.getByText("Метки", { exact: true }).locator("visible=true").first().click(); await p.waitForTimeout(400);
  await h.sheet().getByText("VIP", { exact: true }).click(); await p.waitForTimeout(200);
  await h.sheet().getByRole("button", { name: "Сохранить", exact: true }).last().click(); await p.waitForTimeout(500);
  h.expect(((await h.db()).jobs.find((j) => j.id === "j3").tagIds || []).includes("tag-vip"), "the tag is on the job");
  await h.shot("type-tags");
  await pressEscUntilClosed(p, p.getByTestId("job-head-details").locator("visible=true").first()); // «⌄» is a sheet over the card (#5105)

  // the technician on his job without an estimate (j3, his visit v3): sees it and its lines, changes nothing
  await p.evaluate(() => localStorage.setItem("octo.role.v1", JSON.stringify("tech")));
  await h.go("/job/j3");
  await h.expectText(/Drywall patch/, "the technician sees the job of his visit");
  await tab("Обзор");
  await h.expectText(/Repair/, "the technician reads the lines");
  h.expect((await p.getByRole("button", { name: "Позиция", exact: true }).count()) === 0, "the technician has no «＋ Позиция»");
  await p.getByText("Repair", { exact: true }).locator("visible=true").first().click(); await p.waitForTimeout(400);
  h.expect((await p.getByRole("button", { name: "Удалить позицию" }).count()) === 0, "a line does not open for the technician");
  h.expect((await p.getByRole("switch", { name: "Налог с продаж" }).count()) === 0, "no tax switch for the technician");
  await tab("Обзор");
  await objOpenHead(p, "job-head");
  await p.getByText("Тип работы", { exact: true }).locator("visible=true").first().click(); await p.waitForTimeout(300);
  h.expect((await p.getByText("Обслуживание", { exact: true }).count()) === 0, "the technician does not get the type sheet");
  await h.shot("tech");
  await pressEscUntilClosed(p, p.getByTestId("job-head-details").locator("visible=true").first());
  await p.evaluate(() => localStorage.setItem("octo.role.v1", JSON.stringify("director")));

  // sales change the type and tags too (the server's is_staff, S17); the lines and the tax are the office's (#2075, spec 494)
  await p.evaluate(() => localStorage.setItem("octo.role.v1", JSON.stringify("sales")));
  await h.go("/job/j3");
  await objOpenHead(p, "job-head");
  await p.getByText("Тип работы", { exact: true }).locator("visible=true").first().click(); await p.waitForTimeout(400);
  await h.sheet().getByText("Ремонт", { exact: true }).click(); await p.waitForTimeout(500);
  h.expect((await h.db()).jobs.find((j) => j.id === "j3").jobTypeId === "jt-repair", "sales change the job type");
  await p.evaluate(() => localStorage.setItem("octo.role.v1", JSON.stringify("director")));
};
