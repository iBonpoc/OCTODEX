/**
 * e2e 4364 — «＋ Новый клиент» in «Привязать замер» (founder 13.12: a draft without a client could not get one made right there;
 * as the estimate's client sheet, #2887). Every view.
 * С1 ДАНО черновик замера без клиента, его обзор КОГДА «Привязать…» → «Клиенты» ТОГДА первой строкой «Новый клиент».
 * С2 КОГДА поиск «Ava Gutter» и «Новый клиент» ТОГДА форма клиента с именем; заполнена (телефон, адрес) и «Создать» ТОГДА назад
 *    на обзор замера: замер привязан к адресу нового клиента, «Привязать…» больше не главный шаг — на обзоре смета.
 * С3 с холста: «Привязать» → «Клиенты» → «Новый клиент» → «назад» из пустой формы ТОГДА холст, замер не привязан, клиента нет.
 * С4 (#5119) КОГДА для другого замера набран телефон этого клиента и «Тот же клиент» ТОГДА замер на его адресе, второго клиента нет.
 * By testID (rule 19): `draw-to-lead`, `draw-done`, `view-action-link`, `link-tabs`, `link-search`, `link-client-new`, `client-form`, `client-save`.
 */
const { skipLength, enableGutters, openView, pressWhenStill, pickTool } = require("../gutters.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const db = () => h.db();
  const field = (ph) => tid("client-form").getByPlaceholder(ph, { exact: true });
  const draft = async () => {
    await h.go("/module/gutters/draw");
    await tid("draw-surface").waitFor({ timeout: 8000 });
    const b = await p.getByTestId("draw-surface").locator("visible=true").first().boundingBox();
    const y = b.y + b.height * 0.4;
    await pickTool(p, "line");
    await p.mouse.move(b.x + b.width * 0.2, y);
    await p.mouse.down();
    for (let i = 1; i <= 8; i++) await p.mouse.move(b.x + b.width * (0.2 + (0.4 * i) / 8), y);
    await p.mouse.up();
    await skipLength(p);
    await tid("draw-to-lead").waitFor({ timeout: 6000 });
    await p.waitForURL(/[?&]m=/, { timeout: 8000 });
    return new URL(p.url()).searchParams.get("m");
  };
  const mOf = async (id) => ((await db()).moduleData?.gutters?.measurements || []).find((m) => m.id === id);
  const toClients = async () => {
    await tid("link-sheet").waitFor({ timeout: 5000 });
    await tid("link-tabs").getByRole("tab").nth(1).click();
    await tid("link-client-new").waitFor({ timeout: 3000 });
  };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });

  // С3 (canvas): «Новый клиент» and back from the empty form — the canvas, nothing linked, nobody made
  const m0 = await draft();
  const n0 = (await db()).customers.length;
  await tid("draw-to-lead").getByRole("button").click();
  await toClients();
  h.expect(/Новый клиент/.test(await tid("link-client-new").innerText()), "С1: «Новый клиент» under «Клиенты»");
  await tid("link-client-new").getByRole("button").click();
  await tid("client-form").waitFor({ timeout: 8000 });
  await p.goBack();
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const m0s = await mOf(m0);
  // (#5495: red once on CI, not reproduced — the words say which half it was)
  h.expect(m0s && !m0s.propertyId && !m0s.leadId, `С3: back from the empty form — the measurement is not linked (${m0s ? `linked: ${m0s.propertyId || m0s.leadId}` : `not in the storage: ${m0}`})`);
  h.expect((await db()).customers.length === n0, "С3: no client made");

  // С1–С2 (the measurement's review, the founder's way): «Привязать…» → «Новый клиент» → the form → back, linked
  const m1 = await draft();
  await openView(p);
  await tid("view-action-link").waitFor({ timeout: 8000 });
  await pressWhenStill(tid("view-action-link"));
  await toClients();
  await tid("link-search").locator("input").fill("Ava Gutter");
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="link-client-new"]')].some((e) => e.getClientRects().length && e.innerText.includes("Ava Gutter")), null, { timeout: 3000 });
  await h.shot("sheet");
  await tid("link-client-new").getByRole("button").click();
  await tid("client-form").waitFor({ timeout: 8000 });
  h.expect((await field("Имя").inputValue()) === "Ava" && (await field("Фамилия").inputValue()) === "Gutter", "С2: the search's name is in the form");
  await p.getByTestId("client-phones-row-0-value").locator("visible=true").first().locator("input").fill("(818) 555-4364");
  await field("Улица, дом, офис").fill("4364 Rain St");
  await field("Pasadena, CA 91103").fill("Glendale, CA 91203");
  await tid("client-save").click();
  await tid("view-screen").waitFor({ timeout: 8000 });
  await p.waitForFunction(([id]) => {
    const s = JSON.parse(localStorage.getItem("octo.db.v5") || "null");
    const m = (s?.db?.moduleData?.gutters?.measurements || []).find((x) => x.id === id);
    const c = (s?.db?.customers || []).find((x) => x.name === "Ava Gutter");
    const pr = c && (s.db.properties || []).find((x) => x.customerId === c.id);
    return !!(m && pr && m.propertyId === pr.id);
  }, [m1], { timeout: 8000 });
  h.expect(true, "С2: the measurement is linked to the new client's address");
  await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="view-action-link"]')].some((e) => e.getClientRects().length), null, { timeout: 8000 });
  const shown = await tid("view-screen").innerText();
  h.expect(/Смета/.test(shown), `С2: the next step is the estimate (${shown.slice(0, 300).replace(/\n+/g, " | ")})`);
  await h.shot("linked");
  // С4 (#5119): the same person typed anew for another measurement — «Тот же клиент»: it is linked to his address, no second client
  const before = await db();
  const ava = before.customers.find((x) => x.name === "Ava Gutter");
  const m2 = await draft();
  await tid("draw-to-lead").getByRole("button").click();
  await toClients();
  await tid("link-client-new").getByRole("button").click();
  await tid("client-form").waitFor({ timeout: 8000 });
  await field("Имя").fill("Ann");
  await p.getByTestId("client-phones-row-0-value").locator("visible=true").first().locator("input").fill("(818) 555-4364");
  await field("Улица, дом, офис").fill("4364 Rain Street");
  await field("Pasadena, CA 91103").fill("Glendale, CA 91203");
  await tid("client-save").click();
  await tid(`lead-match-${ava.id}-pick`).waitFor({ timeout: 8000 });
  await tid(`lead-match-${ava.id}-pick`).click();
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const own = before.properties.find((x) => x.customerId === ava.id).id;
  await p.waitForFunction(([id, pid]) => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.moduleData?.gutters?.measurements || []).find((x) => x.id === id)?.propertyId === pid, [m2, own], { timeout: 8000 });
  const after = await db();
  h.expect(after.customers.length === before.customers.length && after.properties.length === before.properties.length, "С4: no second client, no second address");
};
