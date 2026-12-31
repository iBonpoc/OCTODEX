/**
 * e2e 5570 — founder 31.12: «в сметах у меня почему-то 2 сметы, а в обзоре у меня 1 смета». Every view, by testID.
 * С1. ДАНО у клиента два черновика. КОГДА «Обзор». ТОГДА обе строками, ссылки нет — во вкладке «Сметы» те же две.
 * С2. ДАНО четыре сметы, одна отклонена. КОГДА «Обзор». ТОГДА две новейшие и «Все сметы · 4» → вкладка «Сметы», в ней четыре.
 * С3. ДАНО отправленная ждёт ответа, после неё два новых черновика. КОГДА «Обзор». ТОГДА новейший черновик и отправленная.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const ids = (prefix) => p.locator(`[data-testid^="${prefix}"]`).locator("visible=true").evaluateAll((els, x) => els.map((e) => e.getAttribute("data-testid")).filter((t) => /-e5570[a-f]$/.test(t)).map((t) => t.replace(x, "")), prefix);
  await h.go("/today");
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const base = raw.db.estimates.find((e) => e.doc && e.customerId);
  const make = (x, status, day) => ({ ...base, id: `e5570${x}`, number: `EST-557${x}`, title: `Gutters ${x}`, status, customerId: "c4", propertyId: raw.db.properties.find((q) => q.customerId === "c4").id, leadId: undefined, jobId: undefined, approval: undefined, countersign: undefined, savedAt: `2026-12-0${day}T18:00:00Z` });
  raw.db.estimates = raw.db.estimates.filter((e) => e.customerId !== "c4").concat(make("a", "draft", 1), make("b", "draft", 2));
  await h.seed("octo.db.v5", raw);
  await h.go("/client/c4");
  await tid("client-ov-estimate-e5570b").waitFor({ timeout: 8000 });
  h.expect((await ids("client-ov-estimate-")).join() === "e5570b,e5570a", `С1: both, the newest first (${await ids("client-ov-estimate-")})`);
  h.expect((await p.getByTestId("client-estimates-all").locator("visible=true").count()) === 0, "С1: nothing more to go to");
  await h.shot("two");

  raw.db.estimates.push(make("c", "sent", 3), make("d", "declined", 4));
  await h.seed("octo.db.v5", raw);
  await h.go("/client/c4");
  await tid("client-ov-estimate-e5570c").waitFor({ timeout: 8000 });
  h.expect((await ids("client-ov-estimate-")).join() === "e5570c,e5570b", `С2: the two newest not answered (${await ids("client-ov-estimate-")})`);
  const all = await tid("client-estimates-all").innerText();
  h.expect(/· 4\b/.test(all), `С2: how many the section lists (${all})`);
  await h.shot("four");
  await tid("client-estimates-all").click();
  await tid("client-estimates").waitFor({ timeout: 8000 });
  h.expect((await ids("client-estimate-")).length === 4, `С2: four in «Сметы» (${await ids("client-estimate-")})`);

  raw.db.estimates.push(make("e", "draft", 5), make("f", "draft", 6));
  await h.seed("octo.db.v5", raw);
  await h.go("/client/c4");
  await tid("client-ov-estimate-e5570f").waitFor({ timeout: 8000 });
  h.expect((await ids("client-ov-estimate-")).join() === "e5570f,e5570c", `С3: the one that waits is not pushed out (${await ids("client-ov-estimate-")})`);
  await h.shot("waits");
};
