/**
 * e2e 388 — the job's card: one next step and «⋯» instead of a row of five pills (#1474, as the estimate #1412, the invoice and
 * the receipt; DS §7.3, Б4, §12.3), as the director, every view, by testID. DS §12.11 (#2350, the Object template):
 * - a job with an open visit of mine: «Начать выезд» is the one main step of the «Сейчас» card above the sections' line, «В пути»
 *   beside it (the second step); «Оплата», «Файл», «Завершить» are not on the page — they are in «⋯», as verbs, with the job's number
 *   first and «Отменить работу…» red and last;
 * - «⋯» is the last on the right of the header (DS §12.2: «＋» · «⋯»); «＋» makes what is made from the job («Создать смету»);
 * - the head (DS §12.13.0, #4015 PR 6): the client's row `job-contact` — ☎ · SMS · маршрут in one row, each a 44 tap zone; «Фото» is in «＋»;
 * - «Заметки» holds the note field (DS: «Добавить заметку…» left «⋯» — the section is one tap on the line);
 * - the technician keeps «В пути» in sight beside the main step and not in «⋯»;
 * - a job with no open visit and an owed invoice: the main step is «Принять оплату», it opens that invoice, and «⋯» has no second «Оплата».
 */
const { pressEscUntilClosed } = require("../sheet.cjs");
const { objSection } = require("../objectScreen.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const menuOrder = () =>
    p.evaluate(() =>
      [...document.querySelectorAll('[data-testid="menu-items"] [data-testid^="job-act-"]')]
        .filter((e) => e.offsetParent !== null)
        .map((e) => ({ id: e.getAttribute("data-testid"), y: e.getBoundingClientRect().y }))
        .sort((a, b) => a.y - b.y)
        .map((x) => x.id),
    );
  const openMenu = async (id = "job-screen-more") => {
    await tid(id).getByRole("button").first().click();
    await tid("menu-items").waitFor({ timeout: 3000 });
  };
  const closeMenu = () => pressEscUntilClosed(p, p.getByTestId("menu-items").locator("visible=true").first());

  // 1) j1: a client with a phone, an address and an open visit
  await h.go("/job/j1");
  await tid("job-next-start").waitFor({ timeout: 8000 });
  h.expect((await tid("job-next-start").innerText()).includes("Начать выезд"), "the main step of a job with an open visit is «Начать выезд»");
  h.expect((await p.getByTestId("job-next-start").locator("visible=true").count()) === 1, "one main step");
  // above the tabs: the same step on every tab
  const tabs = await tid("job-screen-sections-overview").boundingBox();
  const main = await tid("job-next-start").boundingBox();
  h.expect(tabs && main.y < tabs.y, "the main step stands above the sections' line");
  // #2995 (crm + design review 27.11): ONE button — no «В пути» beside it; «Сообщить «В пути»» lives in «⋯» (checked below)
  h.expect((await p.getByTestId("job-next-enroute").locator("visible=true").count()) === 0, "no second button «В пути» beside the main step");
  const more = await tid("job-screen-more").boundingBox();
  const create = await tid("job-screen-create").boundingBox();
  h.expect(more && create && more.x > create.x, "«⋯» is the last on the right of the header, after «＋»");
  for (const id of ["job-act-pay", "job-act-file", "job-act-complete"]) h.expect((await p.getByTestId(id).locator("visible=true").count()) === 0, `«${id}» is not on the page (it lives in «⋯»)`);

  // the head (DS §12.13.0 part 3, #4015 PR 6): the client's row — ☎ · SMS · маршрут in one row; «Фото» is in «＋»
  const tiles = [];
  for (const k of ["call", "sms", "map"]) tiles.push(await tid(`job-contact-${k}`).boundingBox());
  h.expect(tiles.every(Boolean), "Позвонить · SMS · Маршрут are on the client's row");
  h.expect(tiles.every((b) => Math.abs(b.y - tiles[0].y) <= 2) && tiles.every((b, i) => i === 0 || b.x > tiles[i - 1].x), "they stand in one row");
  // the row's circles are 36 to the eye, the zone 44 around them (DS §12.13.0 part 3, `GroupRow actions`) — the box here is the eye's
  h.expect(tiles.every((b) => b.height >= 36), `each icon is a 36 circle (the zone 44 around): ${tiles.map((b) => Math.round(b.height))}`);
  h.expect((await p.getByTestId("job-photo").locator("visible=true").count()) === 0, "«Фото» is not in the head (it is in «＋»)");
  await h.shot("card");

  // «⋯»: the number · В пути · Оплата (when there is money to take) · Завершить · Файл; then «Отменить работу…» (#2015, red, last)
  await openMenu();
  // #4102 п.2: an action menu opens at its top — not scrolled to the chosen «Вид: …» at its end (the number was cut in half)
  const top = await p.evaluate(() => {
    const list = [...document.querySelectorAll('[data-testid="menu-items"]')].find((e) => e.offsetParent !== null);
    const first = list?.querySelector('[data-testid="job-act-number"]');
    const sc = list?.querySelector("div") && [list, ...list.querySelectorAll("div")].find((e) => e.scrollHeight > e.clientHeight + 1 && getComputedStyle(e).overflowY !== "visible");
    if (!list || !first) return null;
    const a = list.getBoundingClientRect(), b = first.getBoundingClientRect();
    return { scrolled: sc ? sc.scrollTop : 0, whole: b.top >= a.top - 1 && b.bottom <= a.bottom + 1 };
  });
  h.expect(top && top.scrolled === 0 && top.whole, `«⋯» opens at its top, «Номер» seen whole (${JSON.stringify(top)})`);
  const order = await menuOrder();
  // «Добавить фото на выезде…» left «⋯»: it is «＋ → Добавить фото» (#4015 PR 6 — one place)
  const want = ["job-act-number", "job-act-enRoute", ...(order.includes("job-act-pay") ? ["job-act-pay"] : []), "job-act-complete", "job-act-cancel"];
  h.expect(JSON.stringify(order) === JSON.stringify(want), `the menu: ${order.join(", ")}`);
  const words = await p.evaluate(() => [...document.querySelectorAll('[data-testid="menu-items"] [data-testid^="job-act-"]')].filter((e) => e.offsetParent !== null).map((e) => e.innerText.trim()));
  for (const w of ["Сообщить «В пути»", "Завершить работу", "Отменить работу…"]) h.expect(words.includes(w), `a verb in «⋯»: «${w}» (${words.join(" | ")})`);
  // two lines (#3124 В1): one before the look's own group («Вид: обычный / линия работы»), one before the only dangerous item
  // («Отменить работу…», #2015) — that last line stands between the look and «Отменить работу…»
  const lines = await p.evaluate(() => {
    const y = (sel) => [...document.querySelectorAll(`[data-testid="menu-items"] ${sel}`)].filter((e) => e.offsetParent !== null).map((e) => e.getBoundingClientRect().y);
    return { dividers: y('[data-testid="menu-divider"]'), look: y('[data-testid^="job-look-"]'), cancel: y('[data-testid="job-act-cancel"]') };
  });
  h.expect(lines.dividers.length === 2, `two lines in «⋯»: the look's group and the dangerous one (${lines.dividers.length})`);
  const last = Math.max(...lines.dividers);
  h.expect(lines.look.length === 2 && Math.max(...lines.look) < last && last < lines.cancel[0], "the last line stands right before «Отменить работу…», after the look");
  await h.shot("menu");
  await closeMenu();
  // «＋»: what is made from the job — «Создать смету» among them
  await openMenu("job-screen-create");
  h.expect((await p.getByTestId("job-create-estimate").locator("visible=true").count()) === 1, "«＋» → «Создать смету»");
  await closeMenu();
  // «Заметки» → the note field
  await objSection(p, "job-screen", "notes");
  await p.getByPlaceholder("Собака во дворе, где парковаться…").locator("visible=true").first().waitFor({ timeout: 4000 });

  // the technician (#2995): one button «Начать выезд» (the visit's own screen holds «В путь»); «Сообщить «В пути»» in «⋯»
  await h.seed("octo.role.v1", "tech");
  await h.go("/job/j1");
  await tid("job-next-start").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("job-next-enroute").locator("visible=true").count()) === 0, "the tech: no second button beside «Начать выезд»");
  await openMenu();
  h.expect((await menuOrder()).includes("job-act-enRoute"), "the tech: «Сообщить «В пути»» is in «⋯»");
  await closeMenu();
  await h.seed("octo.role.v1", "director");

  // 2) a job with no open visit and an owed invoice: «Оплата» is the main step
  await h.go("/job/j1");
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const inv = raw.db.invoices.find((i) => i.jobId && i.totalCents > i.paidCents);
  h.expect(inv, "demo has an owed invoice of a job");
  const job = raw.db.jobs.find((j) => j.id === inv.jobId);
  job.status = "scheduled";
  raw.db.visits = raw.db.visits.filter((v) => v.jobId !== job.id);
  await h.seed("octo.db.v5", raw);
  await h.go(`/job/${job.id}`);
  await tid("job-next-pay").waitFor({ timeout: 8000 });
  h.expect((await tid("job-next-pay").innerText()).includes("Принять оплату"), "no open visit, money owed: the main step is «Принять оплату»");
  await openMenu();
  const order2 = await menuOrder();
  h.expect(JSON.stringify(order2) === JSON.stringify(["job-act-number", "job-act-complete", "job-act-cancel"]), `no visit: the number, «Завершить» and «Отменить работу» in «⋯», no second «Оплата» (${order2.join(", ")})`);
  await closeMenu();
  await tid("job-next-pay").click();
  await p.waitForURL((u) => u.pathname.startsWith("/invoice/"), { timeout: 5000 });
  h.expect(new URL(p.url()).pathname === `/invoice/${inv.id}`, `«Оплата» opens the owed invoice of the job (${p.url()})`);
};
