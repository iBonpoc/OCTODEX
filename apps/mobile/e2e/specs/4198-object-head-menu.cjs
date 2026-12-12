/**
 * e2e 4198 — the head of an object, #4102 п.2 / п.3 (design- and crm-reviewer 11.12). Every view.
 * - С1. ДАНО работа j1 (директор). КОГДА открыт «⋯». ТОГДА в нём не больше `select.menuMaxItems` (6) пунктов, «Номер» в нём нет, и
 *   каждый пункт виден целиком (меню не срезано ни сверху, ни снизу); номер работы — в строке над названием.
 * - С2. ДАНО смета e6. КОГДА раскрыта «⌄». ТОГДА в панели нет «Свернуть» и «Изменить», название работы не повторено; «⌃» у названия
 *   сворачивает панель.
 * - С3. ДАНО клиент c1. КОГДА раскрыта «⌄» (длинная панель контактов). ТОГДА внизу одна кнопка «Свернуть», «Изменить» нет.
 * Finds things by testID; waits on what it checks.
 */
const { pressEscUntilClosed } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();

  // С1
  await h.go("/job/j1");
  await tid("job-screen-more").waitFor({ timeout: 8000 });
  const kick = await tid("screen-head-kicker").innerText();
  h.expect(/JOB-\d+/.test(kick), `С1: the job's number over its name (${kick})`);
  await tid("job-screen-more").getByRole("button").first().click();
  await tid("menu-items").waitFor({ timeout: 3000 });
  // the menu's own scroll to the chosen row has settled: the scroll offset is the same on two frames
  await p.waitForFunction(() => new Promise((ok) => {
    const box = document.querySelector('[data-testid="menu-items"]');
    const top = () => { let e = box; while (e && e.scrollTop === 0 && e.parentElement) e = e.parentElement; return e ? e.scrollTop : 0; };
    const a = top();
    requestAnimationFrame(() => requestAnimationFrame(() => ok(top() === a)));
  }), null, { timeout: 3000 });
  const m = await p.evaluate(() => {
    const box = document.querySelector('[data-testid="menu-items"]');
    const items = [...box.querySelectorAll('[data-testid^="job-act-"], [data-testid^="job-look-"]')].filter((e) => e.offsetParent !== null);
    let clip = box;
    while (clip && clip.scrollHeight <= clip.clientHeight + 1 && clip.parentElement) clip = clip.parentElement;
    const r = (clip && clip.scrollHeight > clip.clientHeight + 1 ? clip : box).getBoundingClientRect();
    return { ids: items.map((e) => e.getAttribute("data-testid")), cut: items.filter((e) => { const b = e.getBoundingClientRect(); return b.top < r.top - 1 || b.bottom > r.bottom + 1; }).map((e) => e.getAttribute("data-testid")) };
  });
  h.expect(m.ids.length > 0 && m.ids.length <= 6, `С1: «⋯» of the job has ≤ 6 items (${m.ids.join(", ")})`);
  h.expect(!m.ids.includes("job-act-number"), `С1: no «Номер» in «⋯» (${m.ids.join(", ")})`);
  h.expect(m.cut.length === 0, `С1: every item seen whole (cut: ${m.cut.join(", ")})`);
  await h.shot("job-more");
  await pressEscUntilClosed(p, p.getByTestId("menu-items").locator("visible=true").first());

  // С2
  await h.go("/estimate/e6");
  await tid("estimate-head-toggle").waitFor({ timeout: 8000 });
  const title = (await tid("screen-title").innerText()).trim();
  await tid("estimate-head-toggle").click();
  await tid("estimate-head-panel").waitFor({ timeout: 3000 });
  h.expect((await count("estimate-head-collapse")) === 0 && (await count("estimate-head-edit")) === 0, "С2: no «Свернуть» / «Изменить» in the estimate's panel");
  const panel = await tid("estimate-head-panel").innerText();
  h.expect(!!title && !panel.includes(title), `С2: the title «${title}» is not said again in the panel (${panel.replace(/\n/g, " | ")})`);
  await h.shot("estimate-open");
  await tid("estimate-head-toggle").click();
  await p.waitForFunction(() => !document.querySelector('[data-testid="estimate-head-panel"]') || document.querySelector('[data-testid="estimate-head-panel"]').getBoundingClientRect().height === 0 || getComputedStyle(document.querySelector('[data-testid="estimate-head-panel"]').parentElement).height === "0px", null, { timeout: 3000 });

  // С3
  await h.go("/client/c1");
  await tid("client-header-toggle").waitFor({ timeout: 8000 });
  await tid("client-header-toggle").click();
  await tid("client-details").waitFor({ timeout: 3000 });
  // #4259 (founder: «⌄» on all six screens the same — no «Свернуть»): the client's panel too; «⌃» by the name folds it
  h.expect((await count("client-header-collapse")) === 0 && (await count("client-header-edit")) === 0, "С3: the client's panel — no «Свернуть», no «Изменить»");
  await h.shot("client-open");
};
