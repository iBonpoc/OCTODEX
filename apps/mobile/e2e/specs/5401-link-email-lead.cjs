/**
 * e2e 5401 (#5331) — «Привязать замер» → новый лид по email, без телефона; и «Новый замер» видит клиента без адреса. Every view.
 * С1 ДАНО черновик замера; КОГДА «Привязать…», только имя и email, «Создать» ТОГДА лид с email без телефона, замер привязан к нему.
 * С2 ДАНО клиент без адреса; КОГДА «Новый замер» → он ТОГДА форма адреса, после «Сохранить» — холст этого адреса.
 */
const { skipLength, enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });

  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await tid("draw-surface").boundingBox();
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
  await tid("link-new-name").locator("input").fill("Link Mail");
  await tid("link-new-email").locator("input").fill("link.mail@example.com");
  await h.shot("link-sheet");
  await tid("link-new-save").getByRole("button").click();
  await p.waitForFunction(([id]) => {
    const s = JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db;
    const lead = s?.leads?.find((x) => x.email === "link.mail@example.com");
    const mm = (s?.moduleData?.gutters?.measurements || []).find((x) => x.id === id);
    return !!(lead && !lead.phone && mm && mm.leadId === lead.id);
  }, [m], { timeout: 8000 });
  h.expect(true, "С1: an email-only lead from the canvas, the measurement is its");

  let st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const base = { ...st.db.customers[0], people: undefined, email: undefined, billing: undefined, status: "active" };
  st.db.customers.push({ ...base, id: "c-e2e-5401", number: "CLT-5401", name: "Mia Measure", phone: "(626) 555-0155" });
  await h.seed(KEY, st);
  await h.go("/module/gutters/new");
  await tid("est-client-pick").waitFor({ timeout: 8000 });
  await h.sheet().locator("input").first().fill("Mia Measure");
  await h.sheet().getByText("Mia Measure", { exact: true }).first().click();
  const street = h.sheet().getByPlaceholder("Улица и дом", { exact: true });
  await street.waitFor({ timeout: 5000 });
  await street.fill("55 Measure Rd");
  await h.sheet().getByRole("button", { name: "Сохранить", exact: true }).last().click();
  await p.waitForURL(/\/module\/gutters\/draw/, { timeout: 8000 });
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await p.waitForFunction((k) => JSON.parse(localStorage.getItem(k) || "null")?.db?.properties?.some((x) => x.customerId === "c-e2e-5401" && x.address === "55 Measure Rd"), KEY, { timeout: 8000 });
  const prop = (await h.db()).properties.find((x) => x.customerId === "c-e2e-5401");
  h.expect(p.url().includes(prop.id), `С2: the canvas of the new address (${p.url()})`);
};
