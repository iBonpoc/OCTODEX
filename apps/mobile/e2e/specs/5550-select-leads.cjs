/**
 * e2e 5550 — #5432 «Выбрать» in «Лиды» (DS Б14, spec 38 §4.2, §5.3). Every view, the director.
 * С1. «⋯» → «Выбрать»: a press marks, does not open; the header says how many, the bar stands in the place of the tabs on a phone.
 * С2. A lead with an estimate or a visit is pale, says why and is never marked — also by «Выбрать все».
 * С3. What the chip or the search took away loses its mark. «Отмена» and Esc leave without a change.
 * С4. «Удалить (2)» — one toast, «Вернуть» brings all back; the second time they are in «Корзина».
 * С5. More than 20 (120 leads) — asked first; all go, all come back. С6. Sales have no «Выбрать».
 */
const { listSearch } = require("../listSearch.cjs");
const { escOnPage, pressEscUntilClosed } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const phone = p.viewportSize().width < 700;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const gone = (id) => p.getByTestId(id).locator("visible=true").first().waitFor({ state: "hidden", timeout: 6000 });
  const menu = async () => {
    await tid("leads-more").getByRole("button").first().click();
    await tid("menu-items").waitFor({ timeout: 5000 });
  };
  const start = async () => {
    await menu();
    await tid("leads-more-select").click();
    await gone("menu-items");
    await tid("leads-select-delete").waitFor({ timeout: 5000 });
  };
  // a word whose fade has ended — for the shots
  const clear = (text) =>
    p.waitForFunction((x) => [...document.querySelectorAll("*")].some((e) => {
      if (e.children.length || !(e.textContent ?? "").includes(x) || !e.getClientRects().length) return false;
      for (let q = e; q; q = q.parentElement) if (Number(getComputedStyle(q).opacity) < 0.99) return false;
      return true;
    }), text, { timeout: 6000 });
  const n = async () => Number(/\((\d+)\)/.exec(await tid("leads-select-delete").innerText())?.[1] ?? 0);
  const leads = (k, trash) =>
    p.waitForFunction(([a, t]) => {
      const x = JSON.parse(localStorage.getItem("octo.db.v5")).db;
      return x.leads.filter((l) => l.id.startsWith("sel-")).length === a && (x.trash ?? []).filter((y) => y.objectId.startsWith("sel-")).length === t;
    }, [k, trash], { timeout: 15000 });
  const fill = async (count) => {
    const whole = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
    const d = whole.db;
    const lead0 = d.leads.find((l) => l.status === "new");
    const est0 = d.estimates.find((e) => e.status === "draft") ?? d.estimates[0];
    const NAMES = ["Dana Reed", "Marcus Hill", "Priya Shah", "Owen Clark", "Grace Kim"];
    const clean = (o) => JSON.parse(JSON.stringify(o));
    const mk = (i) => clean({ ...lead0, id: `sel-${i}`, number: undefined, name: NAMES[i] ?? `Web request ${i}`, phone: `626555${1000 + i}`, address: `${100 + i} Oak St`, city: "Pasadena", customerId: undefined, createdBy: d.me, receivedAt: new Date(Date.now() - (i + 1) * 60_000).toISOString() });
    const est = clean({ ...est0, id: "sel-est", number: "EST-5550", leadId: "sel-3", status: "draft", sentAt: undefined, approval: undefined });
    await h.seed("octo.db.v5", { ...whole, db: { ...d, trash: [], leads: [...Array.from({ length: count }, (_, i) => mk(i)), ...d.leads.filter((l) => !l.id.startsWith("sel-"))], estimates: [...d.estimates.filter((e) => e.id !== "sel-est"), est] } });
    await h.go("/leads");
    await tid("lead-row-sel-0").waitFor({ timeout: 15000 });
  };
  const undo = () => p.getByText("Вернуть", { exact: true }).locator("visible=true").first().click();

  await h.go("/leads");
  await tid("leads-more").waitFor({ timeout: 15000 });
  await fill(5);
  await menu();
  await clear("Выбрать");
  await h.shot("menu");
  await tid("leads-more-select").click();
  await gone("menu-items");
  // С1
  await h.expectText(/Выберите лиды/, "the mode is on");
  await clear("Выберите лиды");
  await h.shot("none");
  h.expect((await p.getByTestId("tabbar").locator("visible=true").count()) === 0 || !phone, "С1 one bar at the bottom of a phone");
  await tid("leads-select-delete").click();
  await h.expectText(/Сначала выберите карточки/, "С1 nothing marked: said");
  await tid("lead-row-sel-0").click();
  await tid("lead-row-sel-1").click();
  await h.expectText(/Выбрано: 2/, "С1 two marked");
  h.expect(new URL(p.url()).pathname === "/leads" && !new URL(p.url()).searchParams.get("open"), `С1 a press does not open (${p.url()})`);
  h.expect((await n()) === 2, "С1 how many go");
  // «?» of the mode stands where the list's stands
  await p.getByRole("button", { name: /^Справка: Выбрано/ }).locator("visible=true").first().click();
  await h.sheet().filter({ hasText: "Бледные удалить нельзя" }).first().waitFor({ timeout: 5000 });
  await clear("Бледные удалить нельзя");
  await h.shot("help");
  await pressEscUntilClosed(p);
  h.expect((await n()) === 2, "Esc closed the «?», the marks stay");
  // С2
  h.expect(/Есть смета/.test(await tid("lead-row-sel-3").innerText()), "С2 the reason on the card");
  await tid("lead-row-sel-3").click();
  await h.expectText(/Есть смета — лид можно только закрыть/, "С2 the press says why");
  h.expect((await n()) === 2, "С2 not marked");
  await clear("Есть смета — лид можно только закрыть");
  await h.shot("why");
  await tid("lead-row-sel-2").click();
  await h.expectText(/Выбрано: 3/, "three");
  await p.getByText("Есть смета — лид можно только закрыть").locator("visible=true").first().waitFor({ state: "hidden", timeout: 9000 });
  await h.shot("picked");
  // С3
  await listSearch(p, "Dana");
  await h.expectText(/Выбрано: 1/, "С3 what is not shown is not marked");
  await listSearch(p, "");
  await tid("lead-row-sel-1").waitFor({ timeout: 5000 });
  await h.expectText(/Выбрано: 1/, "С3 it does not come back marked");
  await tid("leads-select-all").click();
  h.expect((await n()) >= 4, "С3 all that may go");
  h.expect((await p.getByTestId("lead-row-sel-3-picked").count()) === 0, "С2 not by «Выбрать все» either");
  await tid("leads-select-all").click();
  await h.expectText(/Выберите лиды/, "«Снять все»");
  await tid("lead-row-sel-0").click();
  await tid("leads-select-cancel").click();
  await gone("leads-select-delete");
  await leads(5, 0);
  await start();
  await escOnPage(p);
  await gone("leads-select-delete");
  // web keys (Б14): Ctrl + A marks all, Delete deletes; «Вернуть» brings them back
  await start();
  await p.keyboard.press("Control+a");
  await h.expectText(/Снять все/, "С3 Ctrl + A — all");
  h.expect((await n()) >= 4, "С3 Ctrl + A — all that may go");
  await p.keyboard.press("Delete");
  await leads(1, 4);
  await undo();
  await leads(5, 0);
  // Б14, 1280: the card open beside the list goes when picking starts — one Esc leaves the mode, nothing is under it
  if (p.viewportSize().width >= 1280) {
    await tid("lead-row-sel-0").click();
    await tid("list-panel").waitFor({ timeout: 5000 });
    await start();
    await p.waitForFunction(() => !new URL(location.href).searchParams.get("open"), null, { timeout: 5000 });
    await escOnPage(p);
    await gone("leads-select-delete");
    h.expect((await p.getByTestId("list-panel").locator("visible=true").count()) === 0, "one Esc and the list is clean");
  }
  // С4
  const two = async () => {
    await start();
    await tid("lead-row-sel-0").click();
    await tid("lead-row-sel-1").click();
    await tid("leads-select-delete").click();
    await leads(3, 2);
  };
  await two();
  await h.expectText(/В Корзине: 2/, "С4 one toast");
  await clear("В Корзине: 2");
  await h.shot("deleted");
  await undo();
  await leads(5, 0);
  await two();
  await h.go("/settings/trash");
  await tid("trash-row-sel-0").waitFor({ timeout: 8000 });
  await tid("trash-row-sel-1").waitFor({ timeout: 8000 });
  // С5
  await fill(120);
  await start();
  await tid("leads-select-all").click();
  const all = await n();
  h.expect(all >= 119, `С5 all of them (${all})`);
  await tid("leads-select-delete").click();
  await h.expectText(new RegExp(`Удалить лиды: ${all}\\?`), "С5 asked first");
  await clear("Удалить лиды:");
  await h.shot("ask");
  await tid("leads-delete-many-no").click();
  await gone("leads-delete-many-yes");
  await leads(120, 0);
  await tid("leads-select-delete").click();
  await tid("leads-delete-many-yes").click();
  await leads(1, 119);
  await undo();
  await leads(120, 0);
  // С6
  await h.seed("octo.role.v1", "sales");
  await h.go("/leads");
  await menu();
  h.expect((await p.getByTestId("leads-more-select").locator("visible=true").count()) === 0, "С6 the office's only");
};
