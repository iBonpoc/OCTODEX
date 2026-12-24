/**
 * e2e 5105 — the invoice card by the approved pictures inv1 / inv2 (#5105), the director, every view.
 * С1. ДАНО просроченный счёт i1 без напоминаний. КОГДА открыт. ТОГДА крупно — работа, под ней клиент и «PDF»; в сумме «Счёт» и
 *     «Оплачено»; строка «Напоминаний не было» с «Напомнить» (в «⋯» его нет); «Оплат пока нет»; на телефоне срок — один раз,
 *     в нижней панели «Просрочен · срок был …».
 * С2. КОГДА «Напомнить» в строке. ТОГДА открывается шторка напоминания.
 * С3. ДАНО счёт i2, ещё не просрочен. ТОГДА строки напоминания нет.
 * С4. «⌄» — шторка: клиент в «Связано» на телефоне, срок в «Сведениях».
 */
const { pressEscUntilClosed } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const w = h.layout.width;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const tid = (id) => vis(id).first();
  const open = async (id) => {
    await h.go(`/invoice/${id}`);
    await tid("invoice-screen").waitFor({ timeout: 8000 });
    await tid("invoice-balance").waitFor({ timeout: 5000 });
  };
  const text = async (id) => (await tid(id).innerText()).replace(/\s+/g, " ");

  await open("i1");
  h.expect((await vis("invoice-pdf").count()) === 1, "С1: «PDF» once, under the name");
  const sum = await text("invoice-balance");
  h.expect(/К оплате · /.test(sum) && /Счёт \$/.test(sum) && /Оплачено \$0/.test(sum), `С1: what is owed, the invoice and what came in (${sum})`);
  h.expect(/Напоминаний не было/.test(await text("invoice-reminder")), "С1: the reminder row says nothing was sent");
  h.expect(/Оплат пока нет/.test(await text("invoice-no-receipts")), "С1: no payments yet");
  if (w < 820) {
    const hint = await text("invoice-bar-hint");
    h.expect(/Просрочен · срок был /.test(hint), `С1: the due day in the bar (${hint})`);
  }
  await h.shot("overdue");
  await tid("invoice-remind-row").click();
  await tid("remind-text").waitFor({ timeout: 4000 });
  await pressEscUntilClosed(p, tid("remind-text"));

  await open("i2");
  h.expect((await vis("invoice-reminder").count()) === 0, "С3: not overdue and never reminded — no reminder row");
  await h.shot("waiting");
  await tid("invoice-head-toggle").click();
  await tid("invoice-fold-due").waitFor({ timeout: 4000 });
  if (w < 820) await tid("related-customer").waitFor({ timeout: 4000 });
  await h.shot("fold");
};
