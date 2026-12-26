/**
 * e2e 5352 — «Работа» on the card template (#5105, docs/design/2026-12-23-cards/SPEC.md), every view. j1 (Bathroom remodel, JOB-0001,
 * estimate EST-0005 approved) of the demo:
 * A) «JOB-0001» over the name (the client is «‹» — else after the number), the tail of the name and «N выездов · имя» under it with
 *    «Наряд»; the sum's card «Осталось получить · Смета · Оплачено», a tap opens «Деньги»; «⌄» — a sheet «Контакты и адрес»;
 * B) five tabs «Обзор · Выезды · Деньги · Файлы · История», a count only on «Выезды», all seen whole at 390;
 * C) «Обзор» — «Доступ», «Впереди» (every visit to do, detailed rows), «Ожидаемая прибыль» → «Деньги»;
 * D) «Деньги» — the estimate, the invoices, «＋ Расход по чеку», «＋ Заказ»; «Выставлено · оплачено», «Ещё не выставлено»;
 * E) an old `?tab=` opens the new place;
 * F) the technician: no sums of the job, no estimate, «Деньги» — only «К оплате» and his invoices.
 */
const { settle } = require("../settle.cjs");
const { waited } = require("../sheet.cjs");
const { pressUndo } = require("../gutters.cjs");
exports.run = async (h) => {
  const p = h.page;
  const w = h.layout.width;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const tid = (id) => vis(id).first();
  const tabs = ["overview", "visits", "money", "files", "history"];

  await h.go("/visits");
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  Object.assign(raw.db.properties.find((x) => x.id === "p1"), { gateCode: "4512", accessNotes: "Во дворе собака, позвонить до входа" });
  await h.seed("octo.db.v5", raw);
  await h.seed("octo.role.v1", "director");
  await h.go("/job/j1");
  await tid("job-screen").waitFor({ timeout: 8000 });
  const db = await h.db();
  const job = db.jobs.find((j) => j.id === "j1");
  const client = db.customers.find((c) => c.id === job.customerId);
  const visit = db.visits.filter((v) => v.jobId === "j1" && v.step !== "done" && v.step !== "paid").sort((a, b) => a.start.localeCompare(b.start))[0];

  // A) the head
  const kicker = await tid("screen-head-kicker").innerText();
  h.expect(kicker.trim() === job.number, `${w}: «${job.number}» over the name, the client is «‹» (${kicker})`);
  const sub = await tid("job-screen-subtitle").innerText();
  h.expect(/\d+ выезд/.test(sub), `${w}: the visits and who under the name (${sub})`);
  h.expect(/vanity, toilet, tile\n\d+ выезд[а-я]* · Alex Petrov/.test(sub), `${w}: the tail of the name, then the visits and who (${JSON.stringify(sub)})`);
  h.expect((await vis("job-act-estimate").count()) === 0 && (await vis("job-pdf").count()) === 1, `${w}: «Наряд» beside the lines, no row of actions`);
  const sum = await tid("job-now").innerText();
  h.expect(/Осталось получить[\s\S]*\$3,078[\s\S]*Смета \$3,420[\s\S]*Оплачено \$342/.test(sum), `${w}: the sum's card (${sum.replace(/\n/g, " | ")})`);
  await tid("job-now-open").click();
  await tid("job-section-money").waitFor({ timeout: 5000 });
  await h.go("/job/j1");
  await tid("job-head-toggle").click();
  await tid("job-head-details").waitFor({ timeout: 5000 });
  h.expect((await vis("job-fold-add").count()) === 1, `${w}: «⌄» — «＋ Добавить» by the contacts`);
  h.expect((await vis("related-property").count()) === 0 && (await vis("related-estimate").count()) === 1, `${w}: «Связано» — the estimate, not the address again`);
  // «＋ Добавить»: the sheet goes, the client's own form opens in its place (one sheet at a time)
  await tid("job-fold-add").click();
  await tid("menu-items").waitFor({ timeout: 3000 });
  await p.getByTestId("menu-items").getByText("Телефон", { exact: true }).click();
  h.expect(await waited(p.getByTestId("job-head-details").first().waitFor({ state: "hidden", timeout: 5000 })), `${w}: the contacts sheet is gone under the form`);
  await h.sheet().locator("input").first().waitFor({ timeout: 5000 });
  await require("../sheet.cjs").pressEscUntilClosed(p, h.sheet());
  // a row of «Связано» goes to its screen; the sheet does not stay over it
  await h.go("/job/j1");
  await tid("job-head-toggle").click();
  await tid("related-estimate").click();
  await p.waitForURL(/\/estimate\//, { timeout: 8000 });
  h.expect(await waited(p.getByTestId("job-head-details").locator("visible=true").first().waitFor({ state: "hidden", timeout: 5000 })), `${w}: no sheet over the estimate`);
  await h.go("/job/j1");
  await tid("job-screen").waitFor({ timeout: 8000 });

  // B) five tabs, whole; a count only on «Выезды»
  for (const k of tabs) h.expect((await vis(`job-screen-sections-${k}`).count()) === 1, `${w}: tab «${k}»`);
  for (const k of ["estimates", "invoices", "expenses", "orders", "photos", "notes"]) h.expect((await p.getByTestId(`job-screen-sections-${k}`).count()) === 0, `${w}: no tab «${k}»`);
  const count = async (k) => (await tid(`job-screen-sections-${k}`).innerText()).replace(/\D/g, "");
  h.expect((await count("visits")) === String(db.visits.filter((v) => v.jobId === "j1").length), `${w}: «Выезды N» (${await count("visits")})`);
  h.expect((await count("money")) === "" && (await count("files")) === "" && (await count("history")) === "", `${w}: no other counts`);
  if (w === 390) {
    const last = await tid("job-screen-sections-history").boundingBox();
    h.expect(last.x + last.width <= 390, `390: «История» is seen whole (${Math.round(last.x + last.width)})`);
    const over = await tid("job-screen-sections").evaluate((root) => { const s = root.querySelector('[role="tablist"]'); return s.scrollWidth - s.clientWidth; });
    h.expect(over <= 1, `390: the row does not scroll — no fade over the last word (${over})`);
  }

  // C) «Обзор»
  h.expect((await vis("job-access").count()) === 1, `${w}: «Доступ»`);
  const next = await tid(`job-ov-next-${visit.id}`).innerText();
  h.expect(/Выезд/.test(next) && /\d:\d\d/.test(next), `${w}: «Впереди» says the day and the hours (${next.replace(/\n/g, " | ")})`);
  await h.shot("overview");
  await tid("job-profit").click();
  await tid("job-section-money").waitFor({ timeout: 5000 });

  // D) «Деньги»
  h.expect((await vis(`job-estimate-${job.estimateId}`).count()) === 1, `${w}: the estimate's row`);
  for (const inv of db.invoices.filter((i) => i.jobId === "j1")) h.expect((await vis(`statement-invoice-${inv.id}`).count()) === 1, `${w}: the invoice ${inv.number}`);
  h.expect((await vis("statement-remaining").count()) === 0, `${w}: «Остаток» is not said a third time`);
  h.expect((await vis("job-add-expense").count()) === 1 && (await vis("job-orders-make").count()) === 1, `${w}: «＋ Расход по чеку», «＋ Заказ»`);
  await h.shot("money");

  // E) an old address of a section
  for (const [old, now] of [["estimates", "money"], ["invoices", "money"], ["expenses", "money"], ["orders", "money"], ["photos", "files"], ["notes", "history"], ["visits", "visits"]]) {
    await h.go(`/job/j1?tab=${old}`);
    await tid(`job-section-${now}`).waitFor({ timeout: 8000 });
  }
  h.expect((await tid(`job-visit-${visit.id}`).innerText()).includes("Выезд"), `${w}: the detailed row on «Выезды»`);
  await h.shot("visits");

  // F) the technician
  await h.seed("octo.role.v1", "tech");
  await h.go("/job/j1?tab=money");
  await tid("job-due").waitFor({ timeout: 8000 });
  h.expect((await vis("job-estimates").count()) + (await vis("job-add-expense").count()) + (await vis("job-now-figure").count()) === 0, `${w}: tech — no estimate, expenses or sum of the job`);
  await h.shot("tech-money");
  await review(h, { db, tid, vis, p, w });
};

/** the review of the card (23.12): each was red before its fix */
async function review(h, { db, tid, vis, p, w }) {
  const KEY = "octo.db.v5";
  const before = await p.evaluate((k) => localStorage.getItem(k), KEY);
  const restore = () => h.seed(KEY, JSON.parse(before));
  const patch = async (fn) => {
    const raw = JSON.parse(await p.evaluate((k) => localStorage.getItem(k), KEY));
    fn(raw.db);
    await h.seed(KEY, raw);
  };
  const open = async (path) => {
    await h.go(path);
    await tid("job-screen").waitFor({ timeout: 8000 });
  };

  // «Выставить остаток» → «Вернуть»: the row works again (it stayed dead after the undo)
  await h.seed("octo.role.v1", "director");
  await open("/job/j1?tab=money");
  const invoicesOfJ1 = async () => (await h.db()).invoices.filter((i) => i.jobId === "j1").length;
  const had = await invoicesOfJ1();
  await tid("statement-bill-balance").click();
  await pressUndo(p, "Счёт выставлен");
  await tid("statement-bill-balance").waitFor({ timeout: 5000 });
  await tid("statement-bill-balance").click();
  await p.waitForFunction(([k, n]) => JSON.parse(localStorage.getItem(k)).db.invoices.filter((i) => i.jobId === "j1").length === n, [KEY, had + 1], { timeout: 8000 });
  h.expect(true, `${w}: billed again after «Вернуть»`);
  await restore();

  // «⌄» → «Тип работы»: the picker stands in place of the contacts sheet (never a sheet over a sheet), then that one comes back
  await open("/job/j1");
  await tid("job-head-toggle").click();
  await tid("job-type").click();
  await tid("job-type-options").waitFor({ timeout: 5000 });
  h.expect(await waited(p.getByTestId("job-head-details").first().waitFor({ state: "hidden", timeout: 5000 })), `${w}: one sheet at a time`);
  await require("../sheet.cjs").pressEscUntilClosed(p, h.sheet());
  h.expect(await waited(tid("job-head-details").waitFor({ timeout: 5000 })), `${w}: the contacts sheet is back`);

  // a client with no phone, mail or second person: «＋ Добавить» is there still
  await patch((d) => {
    const cid = d.jobs.find((j) => j.id === "j1").customerId;
    d.customers = d.customers.map((c) => (c.id === cid ? { ...c, phone: "", email: "", people: [], phones: [], emails: [] } : c));
  });
  await open("/job/j1");
  await tid("job-head-toggle").click();
  h.expect(await waited(tid("job-fold-add").waitFor({ timeout: 5000 })), `${w}: «＋ Добавить» with no contacts`);
  await restore();

  // the overdue invoice: its own line under the sum, with the way to it
  await h.seed("octo.role.v1", "director");
  await open("/job/j2");
  const late = db.invoices.find((i) => i.jobId === "j2" && i.paidCents < i.totalCents);
  h.expect((await tid("job-overdue").innerText()).includes(late.number), `${w}: the overdue invoice is said (${late.number})`);
  await tid("job-overdue-open").click();
  await p.waitForURL((u) => u.pathname === `/invoice/${late.id}`, { timeout: 8000 });
  // opened from the list: «‹» does not name the client — the number line does
  if (w < 820) {
    await h.go("/jobs");
    await tid("job-row-j1").click();
    await tid("job-screen").waitFor({ timeout: 8000 });
    const name = db.customers.find((c) => c.id === db.jobs.find((j) => j.id === "j1").customerId).name;
    h.expect(await waited(tid("screen-head-kicker").getByText(name, { exact: false }).waitFor({ timeout: 3000 })), `${w}: from «Работы» — the client after the number`);
  }
  await h.seed("octo.role.v1", "tech");

  // 3) the technician: no totals of the lines
  await open("/job/j2");
  await p.locator('[data-testid^="job-line-"]').locator("visible=true").first().waitFor({ timeout: 5000 });
  h.expect((await vis("job-lines-total").count()) === 0, `${w}: tech — no «Подытог / Итого» of the lines`);

  // 4) the technician: nothing to take, no orders — no «Деньги»
  await patch((d) => {
    d.invoices = d.invoices.filter((i) => i.jobId !== "j2");
    d.purchaseOrders = (d.purchaseOrders ?? []).filter((o) => o.jobId !== "j2");
    d.visits = d.visits.map((v) => (v.jobId === "j2" ? { ...v, amountDueCents: 0 } : v));
    d.jobs = d.jobs.map((j) => (j.id === "j2" ? { ...j, amountCents: 0 } : j));
    d.jobLines = (d.jobLines ?? []).filter((l) => l.jobId !== "j2");
  });
  await open("/job/j2?tab=money");
  await tid("job-section-overview").waitFor({ timeout: 5000 });
  h.expect((await vis("job-screen-sections-money").count()) === 0, `${w}: tech — no empty «Деньги»`);
  await restore();

  await h.seed("octo.role.v1", "director");
  // 1) «＋ Расход» of a job records it on THIS job, though it has no visit today
  await patch((d) => {
    d.visits = d.visits.filter((v) => v.jobId !== "j5");
  });
  await open("/job/j5?tab=money");
  await tid("job-add-expense").click();
  await p.waitForURL(/\/expense\/new\?jobId=j5/, { timeout: 8000 });
  await p.locator("input").locator("visible=true").first().fill("12.34");
  await tid("expense-save").click();
  await p.waitForFunction((k) => (JSON.parse(localStorage.getItem(k)).db.expenses ?? []).some((x) => x.amountCents === 1234 && x.jobId === "j5"), KEY, { timeout: 8000 });
  h.expect(true, `${w}: the expense is on JOB-0005`);
  await restore();

  // 5) exact cents in the statement; 7) the profit under the expenses
  await patch((d) => {
    d.jobs = d.jobs.map((j) => (j.id === "j1" ? { ...j, amountCents: j.amountCents + 49 } : j));
  });
  await open("/job/j1");
  await tid("job-profit").click();
  await tid("job-money-profit").waitFor({ timeout: 5000 });
  // #5105 (approved pictures): the profit is the card under the expenses it is made of
  const pb = await tid("job-money-profit").boundingBox();
  const xb = await tid("job-add-expense").boundingBox();
  h.expect(pb.y > xb.y, `${w}: «Прибыль» under «Расходы» (${Math.round(pb.y)} > ${Math.round(xb.y)})`);
  const inv = db.invoices.find((i) => i.jobId === "j1");
  // «$342» as in the approved picture; cents that are there are never dropped
  const exact = `$${(inv.totalCents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 }).replace(/\.00$/, "")}`;
  h.expect((await tid(`statement-invoice-${inv.id}`).innerText()).includes(exact), `${w}: the invoice to the cent (${exact})`);
  h.expect(/\.49/.test(await tid("statement-bill-balance").innerText()), `${w}: the button says the rest to the cent`);
  await patch((d) => {
    const i = d.invoices.find((x) => x.jobId === "j1");
    d.invoices.push({ ...i, id: "i-final", number: "INV-9999", kind: "final", totalCents: 100, paidCents: 0, status: "sent" });
  });
  await open("/job/j1?tab=money");
  await tid("statement-remaining").waitFor({ timeout: 5000 });
  h.expect(/\.49/.test(await tid("statement-remaining").innerText()), `${w}: with no button the statement says the rest to the cent`);
  await restore();

  // 8) «Файлы» empty: the way to add a photo
  await open("/job/j1?tab=files");
  await tid("job-files-add").click();
  await p.waitForURL(/\/visit\//, { timeout: 8000 });

  // #5208 1: «Выставить остаток» pressed twice — one invoice, and the second press does not open the row that came under it
  await open("/job/j1?tab=money");
  const before2 = (await h.db()).invoices.filter((i) => i.jobId === "j1").length;
  const at = await tid("statement-bill-balance").boundingBox();
  await p.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await p.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await p.waitForFunction(([k, n]) => JSON.parse(localStorage.getItem(k)).db.invoices.filter((i) => i.jobId === "j1").length === n, [KEY, before2 + 1], { timeout: 8000 });
  h.expect(new URL(p.url()).pathname === "/job/j1", `${w}: two presses — still on the job (${p.url()})`);
  h.expect((await h.db()).invoices.filter((i) => i.jobId === "j1").length === before2 + 1, `${w}: one invoice`);
  await restore();

  // #5208 3 → #5475: «Расходы на работу» is a line of the sum «цена − расходы = прибыль», always there: a small receipt is a part of the estimate's
  // materials ($1,104 of j1), the fuel is on top ($24)
  await patch((d) => {
    const x = { id: "e5208", jobId: "j1", memberId: d.me, category: "materials", vendor: "ABC Supply", amountCents: 1600, at: new Date().toISOString() };
    d.expenses = [...d.expenses.filter((e) => e.jobId !== "j1"), x];
  });
  await open("/job/j1?tab=money");
  await tid("job-money-profit").waitFor({ timeout: 5000 });
  h.expect((await tid("job-expenses-total").innerText()).includes("$2,226"), `${w}: a receipt under the estimate — the estimate's costs`);
  await patch((d) => {
    d.expenses = [...d.expenses, { id: "e5208b", jobId: "j1", memberId: d.me, category: "fuel", vendor: "Shell", amountCents: 2400, at: new Date().toISOString() }];
  });
  await open("/job/j1?tab=money");
  h.expect((await tid("job-expenses-total").innerText()).includes("$2,250"), `${w}: the fuel is added`);
  await restore();

  // #5208 6: the card says «$201» (whole dollars) where $200.00 is left — the statement says it to the cent
  await patch((d) => {
    d.jobs = d.jobs.map((j) => (j.id === "j1" ? { ...j, amountCents: 20050 } : j));
    d.invoices = d.invoices.map((i) => (i.jobId === "j1" ? { ...i, kind: "final", totalCents: 50, paidCents: 50 } : i));
  });
  await open("/job/j1?tab=money");
  h.expect((await tid("job-now-figure").innerText()).includes("$201"), `${w}: the card says whole dollars`);
  h.expect((await tid("statement-remaining").innerText()).includes("$200.00"), `${w}: …and the statement the exact rest`);
  await restore();

  // #5208 7: a part paid — «Ещё не выставлено» is not «Осталось получить»
  await patch((d) => {
    d.invoices = d.invoices.map((i) => (i.jobId === "j1" ? { ...i, paidCents: 10000 } : i));
  });
  await open("/job/j1?tab=money");
  h.expect((await tid("statement-to-invoice").innerText()).includes("$3,078"), `${w}: not billed yet`);
  h.expect((await tid("job-now-figure").innerText()).includes("$3,320"), `${w}: left to collect — more, the part not paid`);
  await restore();

  // #5208 7: another person's deal of a salesman — an old `?tab=` shows him no sums, invoices or expenses
  await patch((d) => {
    d.jobs = d.jobs.map((j) => (j.id === "j1" ? { ...j, moneyHidden: true, amountCents: 0 } : j));
  });
  await h.seed("octo.role.v1", "sales");
  for (const tab of ["money", "invoices", "expenses"]) {
    await open(`/job/j1?tab=${tab}`);
    await tid("job-screen").waitFor({ timeout: 8000 });
    h.expect((await vis("statement-invoices").count()) + (await vis("job-expenses").count()) + (await vis("job-money-profit").count()) + (await vis("job-now-figure").count()) === 0, `${w}: sales, ?tab=${tab} — no money of another's deal`);
  }
  await h.seed("octo.role.v1", "director");
  await restore();

  // 6) every visit over: the tail of the name stays under it
  await patch((d) => {
    d.visits = d.visits.map((v) => (v.jobId === "j1" ? { ...v, step: "done" } : v));
  });
  await open("/job/j1");
  h.expect(/vanity, toilet, tile/i.test(await tid("job-screen-subtitle").innerText()), `${w}: the tail of the name is not lost`);
  await restore();

  // 2) the header is never half folded, nothing lies over its row, no hole where the actions were (a phone)
  if (w < 820) {
    const state = () =>
      p.evaluate(() => {
        const seen = (id) => {
          const n = [...document.querySelectorAll(`[data-testid="${id}"]`)].find((x) => x.getClientRects().length);
          let o = 1;
          for (let e = n; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
          return o;
        };
        let sv = [...document.querySelectorAll('[data-testid="tabs-band"]')].find((x) => x.getClientRects().length);
        while (sv && !/(auto|scroll)/.test(getComputedStyle(sv).overflowY)) sv = sv.parentElement;
        return { y: Math.round(sv.scrollTop), max: sv.scrollHeight - sv.clientHeight, fact: seen("job-screen-subtitle-text"), acts: seen("job-pdf") };
      });
    // the demo's page as it is, without the access block: longer than the screen by less than the fold — the case that stuck half way
    await patch((d) => {
      d.properties = d.properties.map((x) => (x.id === "p1" ? { ...x, gateCode: undefined, accessNotes: undefined } : x));
    });
    for (const dy of [60, 80]) {
      await open("/job/j1");
      await settle(p);
      const a = await state();
      h.expect(a.max >= 111, `${w}: j1 scrolls up to the fold (${a.max})`);
      await p.mouse.move(195, 500);
      await p.mouse.wheel(0, dy);
      // the web lets the page go after a pause and then moves it: wait for an end (a page that stays half way fails below)
      h.expect(await waited(p.waitForFunction(() => {
        let sv = [...document.querySelectorAll('[data-testid="tabs-band"]')].find((x) => x.getClientRects().length);
        while (sv && !/(auto|scroll)/.test(getComputedStyle(sv).overflowY)) sv = sv.parentElement;
        return sv.scrollTop === 0 || sv.scrollTop >= 111;
      }, null, { timeout: 3000 })), `${w}: the page let go at ${dy} comes to an end`);
      await settle(p);
      const b = await state();
      h.expect(b.y === 0 || b.y >= 111, `${w}: let go at ${dy} — not left half folded (${b.y})`);
      if (b.y > 0) h.expect(b.fact < 0.05, `${w}: folded — the line under the name is not over the row (${b.fact})`);
      h.expect(b.acts > 0.95, `${w}: the actions go with the page, no hole (${b.acts})`);
    }
  }
}
