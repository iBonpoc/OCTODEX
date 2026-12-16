/**
 * e2e NEWNUM — мастер сам создаёт клиента с замера (#4503 в, слово основателя 16.12; база — #4511, экран клиента — #4503 г). Every view.
 * С1 ДАНО мастер (tech), черновик замера на холсте; КОГДА «Привязать…» → «Клиенты» ТОГДА «＋ Новый клиент» есть.
 * С2 КОГДА «Новый клиент», имя, телефон, адрес и «Сохранить» ТОГДА замер привязан к адресу нового клиента.
 * С3 ТОГДА клиент виден в списке «Клиенты» мастера.
 * By testID (rule 19); waits on what it checks.
 */
const { skipLength, enableGutters } = require("../gutters.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const field = (ph) => tid("client-form").getByPlaceholder(ph, { exact: true });

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });
  await h.seed("octo.role.v1", "tech");

  // С1: a draft on the canvas, the link sheet, «Клиенты» — «＋ Новый клиент» for the tech
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").locator("visible=true").first().boundingBox();
  const y = b.y + b.height * 0.4;
  await p.mouse.move(b.x + b.width * 0.2, y);
  await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(b.x + b.width * (0.2 + (0.4 * i) / 8), y);
  await p.mouse.up();
  await skipLength(p);
  await tid("draw-to-lead").waitFor({ timeout: 6000 });
  await p.waitForURL(/[?&]m=/, { timeout: 8000 });
  const m = new URL(p.url()).searchParams.get("m");
  await tid("draw-to-lead").getByRole("button").click();
  await tid("link-sheet").waitFor({ timeout: 5000 });
  await tid("link-tabs").getByRole("tab").nth(1).click();
  await tid("link-search").locator("input").fill("Tia Tech");
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="link-client-new"]')].some((e) => e.getClientRects().length && e.innerText.includes("Tia Tech")), null, { timeout: 3000 });
  h.expect(true, "С1: «Новый клиент „Tia Tech“» for the tech");

  // С2: the form, saved — the measurement is linked to the new client's address
  await tid("link-client-new").getByRole("button").click();
  await tid("client-form").waitFor({ timeout: 8000 });
  await field("(555) 555-0100").fill("(818) 555-4503");
  await field("Улица, дом, офис").fill("4503 Tech Ave");
  await tid("client-save").click();
  await p.waitForFunction(([id]) => {
    const s = JSON.parse(localStorage.getItem("octo.db.v5") || "null");
    const mm = (s?.db?.moduleData?.gutters?.measurements || []).find((x) => x.id === id);
    const c = (s?.db?.customers || []).find((x) => x.name === "Tia Tech");
    const pr = c && (s.db.properties || []).find((x) => x.customerId === c.id);
    return !!(mm && pr && mm.propertyId === pr.id);
  }, [m], { timeout: 8000 });
  h.expect(true, "С2: the tech's new client — the measurement is linked to its address");

  // С3: the client is in the tech's «Клиенты»
  await h.go("/clients");
  await p.getByText("Tia Tech", { exact: true }).locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect(true, "С3: the new client is in the tech's list");
  await h.shot("tech-client");
};
