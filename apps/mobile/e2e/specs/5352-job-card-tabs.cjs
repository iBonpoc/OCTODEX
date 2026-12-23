/**
 * e2e 5352 — «Работа» on the card template (#5105, docs/design/2026-12-23-cards/SPEC.md), every view. j1 (Bathroom remodel, JOB-0001,
 * estimate EST-0005 approved) of the demo:
 * A) «JOB-0001 · клиент» over the name, «N выездов · имя» under it; the actions «Смета · Наряд»; the sum's card «Оплачено · Остаток»;
 * B) five tabs «Обзор · Выезды · Деньги · Файлы · История», no counts, all seen whole at 390;
 * C) «Обзор» — «Доступ», «Ближайший выезд» (the detailed row), «Прибыль сейчас» → «Деньги»;
 * D) «Деньги» — the estimate, the invoices, «＋ Расход», «Заказы поставщику»; no «Остаток» row in the statement;
 * E) an old `?tab=` opens the new place;
 * F) the technician: no sums of the job, no estimate, «Деньги» — only «К оплате» and his invoices.
 */
const { settle } = require("../settle.cjs");
const { waited } = require("../sheet.cjs");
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
  h.expect(kicker.includes(job.number) && kicker.includes(client.name), `${w}: «${job.number} · ${client.name}» over the name (${kicker})`);
  const sub = await tid("job-screen-subtitle").innerText();
  h.expect(/\d+ выезд/.test(sub), `${w}: the visits and who under the name (${sub})`);
  h.expect((await vis("job-act-estimate").count()) === 1 && (await vis("job-pdf").count()) === 1, `${w}: the actions «Смета · Наряд»`);
  const sum = await tid("job-now").innerText();
  h.expect(/(Оплачено|Не оплачено)/.test(sum) && /Остаток \$/.test(sum), `${w}: «Оплачено · Остаток» in the sum's card (${sum.replace(/\n/g, " | ")})`);

  // B) five tabs, whole; the counts of before (job.jpg «Выезды 2», «Счета 1»)
  for (const k of tabs) h.expect((await vis(`job-screen-sections-${k}`).count()) === 1, `${w}: tab «${k}»`);
  for (const k of ["estimates", "invoices", "expenses", "orders", "photos", "notes"]) h.expect((await p.getByTestId(`job-screen-sections-${k}`).count()) === 0, `${w}: no tab «${k}»`);
  const count = async (k) => (await tid(`job-screen-sections-${k}`).innerText()).replace(/\D/g, "");
  h.expect((await count("visits")) === String(db.visits.filter((v) => v.jobId === "j1").length), `${w}: «Выезды N» (${await count("visits")})`);
  h.expect((await count("money")) === String(db.invoices.filter((i) => i.jobId === "j1" && i.status !== "void").length), `${w}: «Деньги N» — the invoices (${await count("money")})`);
  if (w === 390) {
    const last = await tid("job-screen-sections-history").boundingBox();
    h.expect(last.x + last.width <= 390, `390: «История» is seen whole (${Math.round(last.x + last.width)})`);
    const over = await tid("job-screen-sections").evaluate((root) => { const s = root.querySelector('[role="tablist"]'); return s.scrollWidth - s.clientWidth; });
    h.expect(over <= 1, `390: the row does not scroll — no fade over the last word (${over})`);
  }

  // C) «Обзор»
  h.expect((await vis("job-access").count()) === 1, `${w}: «Доступ»`);
  const next = await tid(`job-ov-next-${visit.id}`).innerText();
  h.expect(/Выезд/.test(next) && /\d:\d\d/.test(next), `${w}: «Ближайший выезд» says the day and the hours (${next.replace(/\n/g, " | ")})`);
  await h.shot("overview");
  await tid("job-profit").click();
  await tid("job-section-money").waitFor({ timeout: 5000 });

  // D) «Деньги»
  h.expect((await vis(`job-estimate-${job.estimateId}`).count()) === 1, `${w}: the estimate's row`);
  for (const inv of db.invoices.filter((i) => i.jobId === "j1")) h.expect((await vis(`statement-invoice-${inv.id}`).count()) === 1, `${w}: the invoice ${inv.number}`);
  h.expect((await vis("statement-remaining").count()) === 0, `${w}: «Остаток» is not said a third time`);
  h.expect((await vis("job-add-expense").count()) === 1 && (await vis("job-orders-make").count()) === 1, `${w}: «＋ Расход», «＋ Заказ поставщику»`);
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
  h.expect((await vis("job-estimates").count()) + (await vis("job-add-expense").count()) + (await vis("job-act-estimate").count()) + (await vis("job-now-figure").count()) === 0, `${w}: tech — no estimate, expenses or sum of the job`);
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

  // 5) exact cents in the statement; 7) the profit on the first screen of «Деньги»
  await patch((d) => {
    d.jobs = d.jobs.map((j) => (j.id === "j1" ? { ...j, amountCents: j.amountCents + 49 } : j));
  });
  await open("/job/j1");
  await tid("job-profit").click();
  await tid("job-money-profit").waitFor({ timeout: 5000 });
  const pb = await tid("job-money-profit").boundingBox();
  h.expect(pb.y + pb.height < (w < 820 ? 730 : 900), `${w}: «Прибыль» is seen at once on «Деньги» (${Math.round(pb.y)})`);
  const inv = db.invoices.find((i) => i.jobId === "j1");
  const exact = `$${(inv.totalCents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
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
