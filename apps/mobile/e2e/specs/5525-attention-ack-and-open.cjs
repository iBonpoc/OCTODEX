/**
 * e2e 5525 — #5505 (founder 29.12: «Почему у меня светится вот эта штука… Я открываю, смотрю, и оно не исчезает»). Every view; by
 * testID and the store. Seeded from a page without the app (h.seed, CHECKS §9 №12).
 * С1. ДАНО заметки о замене цены: разница в цент, цена с тех пор изменена и настоящая разница КОГДА открыто «Разобрать» ТОГДА карточка только у настоящей разницы.
 * С2. ДАНО карточка о цене не первая в очереди КОГДА смотрят строку ТОГДА в кружке значок материала, не инициалы.
 * С3. ДАНО карточка о цене КОГДА «Понятно» ТОГДА тост «Вернуть», карточки нет и после перезапуска; «Вернуть» возвращает; новая заметка о той же позиции — новая карточка.
 * С4. ДАНО карточка о цене КОГДА «Открыть цену» на «Разобрать» или карточка «Главной» ТОГДА открыта эта позиция.
 */
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const tid = (id) => vis(id).first();

  await h.go("/today");
  const base = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  const now = await p.evaluate(() => Date.now());
  const item = (id, name, priceCents) => ({ id, kind: "material", name, unit: "ea", priceCents, priceFromCost: true });
  const note = (id, itemId, sentCents, serverCents, ago = 3600e3) => ({ id, itemId, sentCents, serverCents, at: new Date(now - ago).toISOString() });
  /** the queue cut down to the price notes (and, with `keep`, the demo's other reasons) */
  const seed = async (items, notes, keep = false) => {
    const raw = JSON.parse(JSON.stringify(base));
    if (!keep) for (const k of ["leads", "activities", "estimates", "jobs", "visits", "invoices", "tasks", "notices", "creditNotes", "cancelledVisits"]) raw.db[k] = [];
    raw.db.catalog = [...raw.db.catalog, ...items];
    raw.db.priceRecalc = notes;
    raw.db.costsVisible = true;
    await h.go("/today");
    await h.seed(DB_KEY, raw);
    await h.go("/triage");
  };
  const stored = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k)).db.attentionSnoozes || []).map((x) => x.itemId), DB_KEY);

  // С1: a cent is a rounding, a later price answers it
  const real = item("cat-5525-a", "Hanger 5525", 6000);
  await seed([real, item("cat-5525-b", "Cent 5525", 233), item("cat-5525-c", "Moved 5525", 257)],
    [note("n5525a", real.id, 6500, 6000), note("n5525b", "cat-5525-b", 234, 233), note("n5525c", "cat-5525-c", 300, 233)]);
  await tid("triage-top-recalc-n5525a").waitFor({ timeout: 8000 });
  const all = await h.text();
  h.expect(!/Cent 5525|Moved 5525/.test(all), "no card for a cent and for a price changed since");
  await h.shot("card");

  // С4: the price opens
  await tid("triage-price-open").getByRole("button").first().click();
  await p.waitForURL((u) => u.pathname === `/catalog/${real.id}`, { timeout: 8000 });

  // С4 from «Главная»: the card's words open the price, its step is «Понятно»
  await h.go("/today");
  h.expect(/Понятно/.test(await tid("home-main-verb").innerText()), "the Home's card says «Понятно»");
  await tid("today-queue-card-open").click({ position: { x: 20, y: 12 } });
  await p.waitForURL((u) => u.pathname === `/catalog/${real.id}`, { timeout: 8000 });

  // С3: «Понятно» — the toast's «Вернуть», then for good
  await h.go("/triage");
  await tid("triage-ack").click();
  await p.locator('[data-testid="toast-undo"][aria-busy="false"]').locator("visible=true").first().click();
  await tid("triage-top-recalc-n5525a").waitFor({ timeout: 8000 });
  await tid("triage-ack").click();
  await tid("triage-top-recalc-n5525a").waitFor({ state: "detached", timeout: 8000 });
  await p.waitForFunction((k) => (JSON.parse(localStorage.getItem(k)).db.attentionSnoozes || []).some((x) => x.itemId === "recalc-n5525a"), DB_KEY, { timeout: 8000 });
  await h.go("/triage");
  await p.getByText("Всё разобрано", { exact: false }).locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect((await stored()).includes("recalc-n5525a"), "remembered after a restart");
  // a newer note of the same item — a new card
  const after = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  after.db.priceRecalc = [note("n5525d", real.id, 7000, 6000, 60e3), ...after.db.priceRecalc];
  await h.seed(DB_KEY, after);
  await h.go("/triage");
  await tid("triage-top-recalc-n5525d").waitFor({ timeout: 8000 });

  // С2: in the list under the top card — the material's icon, no «H5» of its name
  await seed([real], [note("n5525a", real.id, 6500, 6000)], true);
  const row = vis("list-card").filter({ hasText: "Hanger 5525" }).first();
  await row.waitFor({ timeout: 8000 });
  await row.scrollIntoViewIfNeeded();
  const said = await row.innerText();
  h.expect(!/^H5$/m.test(said), `no initials of a material: ${said}`);
  await h.shot("row");
  await row.getByRole("button", { name: /Понятно/ }).first().click();
  await vis("list-card").filter({ hasText: "Hanger 5525" }).first().waitFor({ state: "detached", timeout: 8000 });
};
