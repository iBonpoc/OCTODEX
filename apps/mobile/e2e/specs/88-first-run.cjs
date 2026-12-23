/**
 * Wave 7-1 — first run (docs/specs/13 §3.11, 19 §2 п.1–2; 15-flows §1.8):
 * - «Чем вы занимаетесь?» (/auth/trade): search, pick presets and «Другое» → the company's directions, then the profile wizard;
 *   «Пропустить» goes on without adding anything;
 * - «Настройка · осталось N» (#5124: one block instead of «Настройка компании» and «Первые шаги»), first for a new company:
 *   настройка компании · первая смета (#4691 п.7) · пригласить команду · установить на телефон (a phone's browser only); each row
 *   opens its screen, «Установить» shows how; «Скрыть» hides it, the toast «Вернуть» brings it back; the office sees no steps of the owner;
 * - nothing needs action: «Требует действия» is not drawn (#4691 п.5).
 */
const { pressEscUntilClosed } = require("../sheet.cjs");
const { pressUndo } = require("../gutters.cjs");
const setRole = (h, r) => h.page.evaluate((x) => localStorage.setItem("octo.role.v1", JSON.stringify(x)), r);
const path = (h) => new URL(h.page.url()).pathname;
const RU = { handyman: "Хендимен", plumbing: "Сантехника", electrical: "Электрика", painting: "Покраска", cleaning: "Уборка", flooring: "Полы", roofing: "Кровля", gutters: "Gutters", landscaping: "Ландшафт", fencing: "Заборы" };

exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true");

  await h.go("/today");
  await setRole(h, "director");
  // a fresh company: no work yet (nothing to act on), only me, no logo
  await p.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
    for (const k of ["jobs", "leads", "estimates", "invoices", "visits", "tasks", "notices", "creditApplications", "creditNotes", "cancelledVisits"]) raw.db[k] = [];
    raw.db.members = raw.db.members.filter((m) => m.id === raw.db.me);
    raw.db.company.brand = { ...raw.db.company.brand, logo: undefined };
    localStorage.setItem("octo.db.v5", JSON.stringify(raw));
    localStorage.removeItem("octo.setup.hidden.v1");
  });
  await h.go("/today");

  const phone = h.layout.width === 390;
  const steps = ["company", "estimate", "team", ...(phone ? ["install"] : [])];
  const card = () => vis("today-setup");
  await card().waitFor({ timeout: 4000 });
  // #4691 п.5: nothing needs action — no block «Требует действия»
  h.expect((await vis("today-attention").count()) === 0, "no «Требует действия» when nothing needs action");
  for (const id of steps) h.expect((await vis(`setup-${id}`).count()) === 1, `step «${id}»`);
  h.expect((await vis("setup-install").count()) === (phone ? 1 : 0), "«Установить на телефон» only on a phone");
  const text = await card().innerText();
  h.expect(new RegExp(`Настройка · осталось ${steps.length}`).test(text), `the head counts its rows (${text})`);
  for (const s of ["Настройка компании", "Первая смета", "Пригласить команду"]) h.expect(text.includes(s), `the block has «${s}»`);
  for (const s of ["каталог", "Импорт", "Оплаты онлайн"]) h.expect(!text.includes(s), `no «${s}» (only what works)`);
  // a new company: the setup stands over the money and the crews
  const top = await card().boundingBox();
  // the desktop with no visits says it in the crews' column; the setup is then compared with the money below it
  if (h.layout.width < 1280) {
    const next = await vis("today-next").first().boundingBox();
    h.expect(top && next && top.y < next.y, "the setup is first for a new company");
  }
  await h.shot("setup");

  // each step opens its screen
  for (const [id, to] of [["estimate", "/estimate/new"], ["team", "/team"]]) {
    await h.go("/today");
    await vis(`setup-${id}`).first().click();
    await p.waitForTimeout(700);
    h.expect(path(h) === to, `«${id}» → ${to} (${p.url()})`);
  }
  await h.go("/today");
  await vis("setup-company").first().click();
  await p.waitForTimeout(700);
  h.expect(path(h).startsWith("/company/"), `«company» → the wizard (${p.url()})`);
  if (phone) {
    // «Установить на телефон»: how, in a sheet
    await h.go("/today");
    await vis("setup-install").first().click();
    await h.expectText(/На экран „Домой“/, "the iPhone way");
    await h.expectText(/Установить приложение/, "the Android way");
    await pressEscUntilClosed(p);
  }

  // the office has no first steps of the owner
  await setRole(h, "dispatcher");
  await h.go("/today");
  await p.waitForTimeout(500);
  h.expect((await vis("setup-estimate").count()) === 0 && (await vis("setup-team").count()) === 0, "dispatcher: no first steps");

  // «Скрыть» → «Вернуть»; hidden again stays hidden after reload
  await setRole(h, "director");
  await h.go("/today");
  await vis("setup-hide").first().click();
  await card().first().waitFor({ state: "detached", timeout: 3000 });
  h.expect((await card().count()) === 0, "hidden");
  await pressUndo(p);
  await card().waitFor({ timeout: 3000 });
  await vis("setup-hide").first().click();
  await h.go("/today");
  await p.waitForTimeout(600);
  h.expect((await card().count()) === 0, "still hidden after reload");

  // «Чем вы занимаетесь?»: search, a preset and «Другое»
  const db0 = await h.db();
  const active = new Set(db0.serviceCategories.filter((c) => !c.archivedAt).map((c) => c.seedKey));
  const key = Object.keys(RU).find((k) => !active.has(k));
  h.expect(!!key, "a preset the company does not have yet");
  await h.go("/auth/trade");
  await vis("trade-step").waitFor({ timeout: 3000 });
  await h.expectText(/Чем вы занимаетесь\?/, "the question");
  await p.getByPlaceholder("Найти направление").locator("visible=true").fill(RU[key].slice(1, 5).toLowerCase());
  await p.waitForTimeout(300);
  const chip = p.getByRole("checkbox", { name: RU[key], exact: true }).locator("visible=true");
  h.expect((await chip.count()) === 1, `search finds «${RU[key]}»`);
  h.expect((await p.getByRole("checkbox").locator("visible=true").count()) <= 3, "search narrows the list");
  await chip.click();
  await p.getByPlaceholder("Например, мойка под давлением").locator("visible=true").fill("Мойка фасадов");
  await h.shot("trade");
  await p.getByRole("button", { name: "Продолжить" }).locator("visible=true").click();
  await p.waitForTimeout(800);
  h.expect(path(h) === "/company/profile", `then the profile wizard (${p.url()})`);
  const db1 = await h.db();
  const cats = db1.serviceCategories.filter((c) => !c.archivedAt);
  h.expect(cats.some((c) => c.seedKey === key), `«${RU[key]}» is a direction now`);
  h.expect(cats.some((c) => c.name === "Мойка фасадов"), "«Другое» by its own name");

  // «Пропустить» adds nothing
  await h.go("/auth/trade");
  await p.getByRole("button", { name: "Пропустить, заполню позже" }).locator("visible=true").click();
  await p.waitForTimeout(700);
  h.expect(path(h) === "/company/profile", `skip → profile (${p.url()})`);
  h.expect((await h.db()).serviceCategories.length === db1.serviceCategories.length, "skip adds no direction");

  h.expect(!(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), `no horizontal scroll at ${h.layout.width}`);
};
