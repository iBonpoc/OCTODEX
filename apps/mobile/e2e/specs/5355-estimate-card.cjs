/**
 * e2e 5355 — the estimate card by the approved pictures est1 / est2 (#5105), the director, every view.
 * С1. ДАНО отправленная смета e6. КОГДА открыта. ТОГДА крупно — работа, под ней адрес и «PDF»; в карточке суммы «Сумма сметы»,
 *     «Депозит» и «Налог» в целых долларах; «Изменить» — карандаш в шапке, ряда круглых действий нет; «⌄» — шторка «Связано» и
 *     «Направление»; главный шаг «Напомнить»: на телефоне в нижней панели, на 820 — под суммой, на 1280 — в правой колонке.
 * С2. ДАНО одобренная смета e5 с работой. ТОГДА «Осталось получить · Смета · Оплачено», «Подписана …» с подписями клиента и компании,
 *     два выезда и «Ещё один выезд», счёт «Депозит · $342.00 / INV-0105»; главная «Открыть работу» с подсказкой «Работа
 *     запланирована на …» на всех ширинах.
 * С3. КОГДА нажата карточка суммы. ТОГДА открываются деньги работы.
 * С4. ДАНО смета e5. КОГДА «Выставить остаток» нажата дважды (второй раз — по появившемуся счёту). ТОГДА счёт выставлен один, и
 *     он не открылся; позже тот же счёт открывается обычным нажатием.
 */
const { pressEscUntilClosed } = require("../sheet.cjs");
const { estDetails } = require("../estimateMenu.cjs");

exports.run = async (h) => {
  const p = h.page;
  const w = h.layout.width;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const tid = (id) => vis(id).first();
  const open = async (id) => {
    await h.go(`/estimate/${id}`);
    await tid("estimate-screen").waitFor({ timeout: 8000 });
    await tid("est-money").waitFor({ timeout: 5000 });
  };
  const text = async (id) => (await tid(id).innerText()).replace(/\s+/g, " ");
  // the one main step and where it stands at this width
  const stepStands = async (id, what) => {
    h.expect((await vis(id).count()) === 1, `${what}: the main step, once`);
    const step = await tid(id).boundingBox();
    if (w < 820) {
      const bar = await tid("est-bar").boundingBox();
      h.expect(step.y >= bar.y - 1, `${what}: on a phone the step is in the bottom bar`);
      return;
    }
    h.expect((await vis("est-bar").count()) === 0, `${what}: no bottom bar from 820`);
    h.expect((await vis("est-side-step").count()) === 1, `${what}: the step stands in the content`);
    const sum = await tid("est-money").boundingBox();
    h.expect(step.y >= sum.y + sum.height - 1, `${what}: the step under the sum's card`);
    if (w >= 1280) {
      const side = await tid("estimate-screen-side").boundingBox();
      h.expect(step.x >= side.x - 1 && step.x + step.width <= side.x + side.width + 1, `${what}: 1280 — the step in the right column`);
    }
  };

  await open("e6");
  const title = (await tid("screen-title").innerText()).trim();
  h.expect(!/Ocean Park/.test(title), `С1: the title is the work, without the address (${title})`);
  h.expect(/Ocean Park/.test(await text("estimate-screen-subtitle")), "С1: the address under the name");
  const sum = await text("est-money");
  h.expect(/Сумма сметы \$[\d,]+(?![\d.])/.test(sum) && /Депозит \$[\d,]+(?![\d.])/.test(sum) && /Налог \$[\d,]+(?![\d.])/.test(sum), `С1: the sum, the deposit and the tax in whole dollars (${sum})`);
  h.expect((await vis("estimate-screen-actions").count()) === 0, "С1: no row of round actions");
  h.expect((await vis("est-act-edit").count()) === 1 && (await vis("est-act-pdf").count()) === 1, "С1: the pencil and «PDF», once each");
  const name = await tid("screen-title").boundingBox();
  h.expect((await tid("est-act-edit").boundingBox()).y < name.y, "С1: the pencil stands in the header over the name");
  h.expect((await tid("est-act-pdf").boundingBox()).y >= name.y + name.height - 1, "С1: «PDF» under the name");
  await stepStands("est-send", "С1");
  h.expect(/Напомнить/.test(await tid("est-send").innerText()), "С1: the sent estimate's step is «Напомнить»");
  await h.shot("sent");
  await estDetails(p);
  await tid("related-property").waitFor({ timeout: 4000 });
  h.expect((await vis("dir-row").count()) === 1, "С1: «Направление» in the sheet");
  await h.shot("sent-fold");
  await pressEscUntilClosed(p);

  await open("e5");
  const owed = await text("est-money");
  h.expect(/Осталось получить/.test(owed) && /Смета \$/.test(owed) && /Оплачено \$/.test(owed), `С2: what is still owed, the estimate and what came in (${owed})`);
  const signed = await text("est-signed");
  h.expect(/Подписана/.test(signed) && /Клиент: \S/.test(signed) && /За компанию: \S/.test(signed), `С2: when and who signed (${signed})`);
  await tid("est-visits").waitFor({ timeout: 4000 });
  h.expect((await p.locator('[data-testid^="est-visit-v"]').locator("visible=true").count()) === 2, "С2: both visits of the job");
  h.expect((await vis("est-visit-another").count()) === 1, "С2: «Ещё один выезд»");
  const deposit = await text("statement-invoice-i5");
  h.expect(/Депозит · \$342\.00/.test(deposit) && /INV-0105 · срок /.test(deposit) && /Оплачен/.test(deposit), `С2: the deposit's invoice (${deposit})`);
  await stepStands("est-open-job-main", "С2");
  h.expect(/Открыть работу/.test(await tid("est-open-job-main").innerText()), "С2: the step is «Открыть работу»");
  const why = w < 820 ? await text("est-bar-hint") : await text("est-side-step");
  h.expect(/Работа запланирована на /.test(why), `С2: the hint says when the job is planned (${why})`);
  await h.shot("approved");

  await tid("est-money-open").click();
  await p.waitForURL(/\/job\/j1\?tab=money/, { timeout: 8000 });

  await open("e5");
  const invoices = async () => (await h.db()).invoices.filter((i) => i.jobId === "j1").length;
  const before = await invoices();
  const bill = tid("statement-bill-balance");
  await bill.scrollIntoViewIfNeeded();
  // the second tap of the double: on the invoice the very moment it appears — pressed inside the page, so a busy machine can not
  // stretch the gap past `motion.toastArmMs`
  await p.evaluate(() => {
    const seen = new MutationObserver(() => {
      const row = [...document.querySelectorAll('[data-testid^="statement-invoice-"]:not([data-testid="statement-invoice-i5"])')].find((e) => e.offsetParent !== null);
      if (!row) return;
      seen.disconnect();
      window.__second = row.getAttribute("data-testid");
      (row.matches('[role="button"]') ? row : row.querySelector('[role="button"]') ?? row).click();
    });
    seen.observe(document.body, { childList: true, subtree: true });
  });
  await bill.click();
  await p.waitForFunction(() => !!window.__second, null, { timeout: 5000 });
  const fresh = p.getByTestId(await p.evaluate(() => window.__second)).locator("visible=true").first();
  await p.waitForFunction(([k, n]) => (JSON.parse(localStorage.getItem(k) || "null")?.db?.invoices ?? []).filter((i) => i.jobId === "j1").length === n, ["octo.db.v5", before + 1], { timeout: 5000 });
  h.expect((await invoices()) === before + 1, "С4: one invoice issued");
  h.expect(new URL(p.url()).pathname === "/estimate/e5", `С4: the second tap did not open the invoice (${p.url()})`);
  await h.shot("billed");
  // later the same row opens as any other
  const { waited } = require("../sheet.cjs");
  let opened = false;
  for (let i = 0; i < 5 && !opened; i++) {
    await fresh.click();
    opened = await waited(p.waitForURL(/\/invoice\//, { timeout: 1000 }));
  }
  h.expect(opened, "С4: the invoice opens by a tap");
};
