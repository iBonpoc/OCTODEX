// Окна денег: смета, счёт, оплата. Номера строк в keys — по описи (сборка до переноса редактора сметы, #5631).
const path = require("node:path");
const E2E = path.resolve(__dirname, "../../../../apps/mobile/e2e");
const line = require(path.join(E2E, "estimateLine.cjs"));
const { estAct, countersignPad } = require(path.join(E2E, "estimateMenu.cjs"));
const { invAct } = require(path.join(E2E, "invoiceMenu.cjs"));
const { rcptAct } = require(path.join(E2E, "receiptMenu.cjs"));
const { sheetGone, pressEscUntilClosed } = require(path.join(E2E, "sheet.cjs"));

const KEY = "octo.db.v5";
const NEW = "/estimate/new?customerId=c2&propertyId=p2";
const vis = (h, id) => h.page.getByTestId(id).locator("visible=true").first();
const press = (h, id) => vis(h, id).getByRole("button").first().click();

/** правит демо-базу: fn получает db (и arg) в странице */
async function patch(h, fn, arg) {
  await h.go("/today");
  const box = await h.page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  fn(box.db, arg);
  await h.seed(KEY, box);
}
const filled = async (h) => {
  await h.go(NEW);
  await line.ready(h);
  await line.addCustom(h, "Gutter cleaning", 150);
};
const variants = async (h) => {
  await filled(h);
  await line.addOption(h);
  await vis(h, "est-var-help").waitFor();
};
const noPriceEstimate = (db) => {
  const base = db.estimates.find((e) => e.id === "e6");
  const doc = JSON.parse(JSON.stringify(base.doc));
  doc.options = [{ ...doc.options[0], lines: [
    { id: "l-own", group: "material", name: "Own line", quantity: "10", unit: "ft", unitPriceCents: 500 },
    { id: "l-np", group: "material", name: "Downspout 3x4", quantity: "10", unit: "ft", unitPriceCents: 0, source: { module: "gutters", key: "k.ds", noPrice: true } },
  ] }];
  db.estimates.push({ ...base, id: "e-shot", number: "EST-0166", status: "draft", token: undefined, sentAt: undefined, viewedAt: undefined, doc });
};
const signE6 = async (h) => {
  await h.go("/estimate/e6");
  await vis(h, "onsite-sign").waitFor();
  await h.sign("Linda Alvarez");
  await vis(h, "signed-copy-send").waitFor();
};
const takePayment = async (h) => {
  await h.go("/invoice/i1");
  await vis(h, "invoice-take-payment").click();
  await vis(h, "pay-record").waitFor();
};
const advanceDb = (db) => {
  const inv = db.invoices.find((i) => i.id === "i1");
  db.advances = [{ id: "adv-shot", invoiceId: null, customerId: inv.customerId, amountCents: 5000, method: "card", at: new Date().toISOString(), receiptNumber: "RCT-190", needsReview: false }];
};

module.exports = [
  {
    name: "money-est-catalog-empty", title: "Редактор сметы · «Из каталога», каталог пуст", kind: "sheet",
    keys: ["app/estimate/new.tsx:2254"],
    run: async (h) => {
      await patch(h, (db) => { db.catalog = []; });
      await h.go(NEW);
      await line.ready(h);
      await line.press(h, "catalog");
      await vis(h, "est-catalog-empty").waitFor();
    },
  },
  {
    name: "money-est-tax-ask", title: "Редактор сметы · налог будет считаться на всю сумму", kind: "sheet",
    keys: ["app/estimate/new.tsx:2312"],
    run: async (h) => {
      await patch(h, (db) => {
        const e = db.estimates.find((x) => x.id === "e6");
        e.doc.settings.tax = { enabled: true, rateBps: 1000, groups: { service: false, labor: false, material: true } };
      });
      await line.open(h, "e6");
      await line.ready(h);
      await press(h, "est-tax-partial");
      await vis(h, "est-tax-ask").waitFor();
    },
  },
  {
    name: "money-est-draft-delete", title: "Редактор сметы · «Удалить черновик?»", kind: "sheet",
    keys: ["app/estimate/new.tsx:2333"],
    run: async (h) => {
      const open = async () => {
        await h.go("/estimate/new");
        await vis(h, "ue-title").waitFor();
        await h.page.waitForTimeout(600);
        if (await h.page.locator('[aria-modal="true"]').locator("visible=true").count()) await pressEscUntilClosed(h.page);
      };
      await open();
      await vis(h, "ue-title").locator("input, textarea").first().fill("Крыша, черновик");
      await line.addCustom(h, "Вывезти мусор", 150);
      await h.page.waitForFunction(() => /Крыша, черновик/.test(localStorage.getItem("octo.drafts.v1.demo") || ""));
      await open();
      await press(h, "est-draft-restart");
      await vis(h, "est-draft-ask").waitFor();
    },
  },
  {
    name: "money-est-start", title: "Новая смета · «С чего начать?»", kind: "sheet",
    keys: ["app/estimate/new.tsx:2346"],
    run: async (h) => {
      await h.go("/estimate/e6");
      await estAct(h.page, "template");
      await vis(h, "est-tpl-save-name").locator("input").fill("Gutter replacement");
      await press(h, "est-tpl-save");
      await h.page.waitForFunction(() => JSON.parse(localStorage.getItem("octo.db.v5")).db.estimateTemplates?.length === 1);
      await h.go(NEW);
      await vis(h, "est-start").waitFor();
    },
  },
  {
    name: "money-tpl-sheet", title: "Шаблоны смет · окно шаблона", kind: "sheet",
    keys: ["app/estimate/templates.tsx:147"],
    run: async (h) => {
      await h.go("/estimate/e6");
      await estAct(h.page, "template");
      await vis(h, "est-tpl-save-name").locator("input").fill("Gutter replacement");
      await press(h, "est-tpl-save");
      await h.page.waitForFunction(() => JSON.parse(localStorage.getItem("octo.db.v5")).db.estimateTemplates?.length === 1);
      await h.go("/estimate/templates");
      await h.page.getByText("Gutter replacement", { exact: true }).locator("visible=true").first().click();
      await vis(h, "est-tpl-sheet").waitFor();
    },
  },
  {
    name: "money-progress-invoice", title: "Работа, деньги · «Счёт на этап»", kind: "sheet",
    keys: ["features/ContractStatement.tsx:287"],
    run: async (h) => {
      await h.go("/job/j6");
      await vis(h, "job-screen-sections-money").click();
      await vis(h, "statement-progress").click();
      await vis(h, "statement-progress-amount").waitFor();
    },
  },
  {
    name: "money-pdf-check", title: "Смета · проверка перед PDF (нельзя отправить)", kind: "sheet",
    keys: ["features/EstimateCard.tsx:225"],
    run: async (h) => {
      await patch(h, noPriceEstimate);
      await h.go("/estimate/e-shot");
      await estAct(h.page, "pdf");
      await vis(h, "pdf-check-blocked").waitFor();
    },
  },
  {
    name: "money-send", title: "Смета · «Отправить клиенту»", kind: "sheet",
    keys: ["features/EstimateCard.tsx:1256"],
    run: async (h) => {
      await h.go("/estimate/e6");
      await vis(h, "est-send").click();
      await h.sheet().waitFor();
      await h.page.waitForTimeout(600);
    },
  },
  {
    name: "money-tpl-save", title: "Смета · «Сохранить как шаблон»", kind: "sheet",
    keys: ["features/EstimateCard.tsx:1707"],
    run: async (h) => {
      await h.go("/estimate/e6");
      await estAct(h.page, "template");
      await vis(h, "est-tpl-save-sheet").waitFor();
    },
  },
  {
    name: "money-conflict", title: "Редактор сметы · смету изменили на другом устройстве", kind: "sheet",
    keys: ["features/EstimateConflictSheet.tsx:47"],
    run: async (h) => {
      await h.go("/estimate/new?id=e6");
      await vis(h, "ue-title").locator("input, textarea").first().fill("Мои правки");
      await h.page.waitForFunction(() => /edit\|e6/.test(localStorage.getItem("octo.drafts.v1.demo") || ""));
      await patch(h, (db) => {
        const e = db.estimates.find((x) => x.id === "e6");
        const at = new Date(Date.now() + 60000).toISOString();
        Object.assign(e, { title: "С другого телефона", savedAt: at, doc: { ...e.doc, savedAt: at } });
      });
      await h.go("/estimate/new?id=e6");
      await vis(h, "estimate-conflict").waitFor();
    },
  },
  {
    name: "money-reason", title: "Смета, подписана клиентом · «Не подписывать — изменить» (причина)", kind: "sheet",
    keys: ["features/EstimateReasonSheet.tsx:38"],
    run: async (h) => {
      await signE6(h);
      await h.go("/estimate/e6");
      await estAct(h.page, "reopen");
      await h.sheet().getByRole("textbox").first().waitFor();
    },
  },
  {
    name: "money-signed-copy", title: "Смета · «Отправить клиенту копию»", kind: "sheet",
    keys: ["features/SignedCopy.tsx:166"],
    run: async (h) => {
      await signE6(h);
      await h.page.waitForTimeout(5500); // тост подписи уходит
      await vis(h, "signed-copy-send").click();
      await vis(h, "signed-copy-preview").waitFor();
    },
  },
  {
    name: "money-linked-qty", title: "Редактор сметы · изменить связанные количества (downspout)", kind: "sheet",
    keys: ["features/estimate/LinkedQtySheet.tsx:31"], moduleDemo: "on",
    run: async (h) => {
      const p = h.page;
      await h.go("/today");
      await p.waitForFunction(() => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.moduleData?.gutters?.measurements?.length > 0);
      const mid = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")).db.moduleData.gutters.measurements[0].id);
      await h.go(`/module/gutters/view?m=${encodeURIComponent(mid)}`);
      await vis(h, "view-action-make").click();
      await p.waitForURL(/\/estimate\/new\?id=/);
      const eid = new URL(p.url()).searchParams.get("id");
      await p.waitForFunction((i) => JSON.parse(localStorage.getItem("octo.db.v5")).db.estimates.some((e) => e.id === i), eid);
      const id = await p.evaluate((i) => JSON.parse(localStorage.getItem("octo.db.v5")).db.estimates.find((e) => e.id === i).doc.options[0].lines.find((l) => /work=downspout(\||$)/.test(l.source?.key || "")).id, eid);
      await line.open(h, eid);
      await vis(h, `est-line-${id}`).click();
      const qty = p.locator(`[data-testid="est-qty-${id}"] input`).locator("visible=true").first();
      await qty.fill(String(Number(await qty.inputValue()) + 2));
      await qty.blur();
      await vis(h, "est-linked").waitFor();
    },
  },
  {
    name: "money-notes", title: "Редактор сметы · «Условия»", kind: "sheet",
    keys: ["features/estimate/NotesTermsView.tsx:89"],
    run: async (h) => {
      await filled(h);
      await vis(h, "est-terms-row").click();
      await vis(h, "est-terms-sheet").waitFor();
    },
  },
  {
    name: "money-var-help", title: "Редактор сметы · «?» как работают варианты", kind: "help",
    keys: ["features/estimate/OptionsCard.tsx:168"],
    run: async (h) => {
      await variants(h);
      await vis(h, "est-var-help").click();
      await vis(h, "est-var-help-sheet").waitFor();
    },
  },
  {
    name: "money-var-rename", title: "Редактор сметы · название варианта", kind: "sheet",
    keys: ["features/estimate/OptionsCard.tsx:191"],
    run: async (h) => {
      await variants(h);
      await h.page.locator('[data-testid^="est-var-more-"]').locator("visible=true").last().click();
      await vis(h, "est-var-act-rename").click();
      await vis(h, "est-var-rename").waitFor();
    },
  },
  {
    name: "money-catalog-picker", tall: false, title: "Каталог, комплект · «Из каталога»", kind: "sheet",
    keys: ["features/estimatePickers.tsx:43"],
    run: async (h) => {
      await h.go("/catalog/kit-railing");
      await h.page.getByRole("button", { name: "Добавить в комплект" }).locator("visible=true").first().click();
      await h.sheet().getByText("Из каталога", { exact: true }).first().waitFor();
    },
  },
  {
    name: "money-lead-match", title: "Новая смета · «Похоже, клиент уже есть»", kind: "sheet",
    keys: ["features/lead/matchQuestion.tsx:182"],
    run: async (h) => {
      await h.go("/today");
      const c = await h.page.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")).db.customers.find((x) => x.phone));
      await h.go("/estimate/new");
      await vis(h, "est-client-new").click();
      const field = (ph) => vis(h, "client-form").getByPlaceholder(ph, { exact: true });
      await field("Имя").fill("Zed");
      await field("(555) 555-0100").fill(c.phone);
      await field("Улица, дом, офис").fill("77 Nowhere Rd");
      await field("Pasadena, CA 91103").fill("Reno, NV 89501");
      await vis(h, "client-save").click();
      await vis(h, "lead-match").waitFor();
    },
  },
  {
    name: "money-picker-sheet", tall: false, title: "Редактор сметы · выбор позиции из каталога (общий список выбора)", kind: "selector",
    keys: ["ui/pickerSheet.tsx:145"], expect: '[data-testid="est-catalog-picker"], [aria-modal="true"]',
    run: async (h) => {
      await h.go(NEW);
      await line.ready(h);
      await line.press(h, "catalog");
      await h.sheet().locator("input").first().waitFor();
    },
  },
  {
    name: "money-inv-remind", title: "Счёт просрочен · «Напомнить»", kind: "sheet",
    keys: ["features/invoice/InvoiceCard.tsx:459"],
    run: async (h) => {
      await h.go("/invoice/i1");
      await require(path.join(E2E, "invoiceMenu.cjs")).invRemind(h.page);
      await vis(h, "remind-text").waitFor();
    },
  },
  {
    name: "money-remind-queue", title: "Счета · «Напомнить всем», напоминание 1 из 2", kind: "sheet",
    keys: ["features/invoice/RemindQueueSheet.tsx:86"],
    run: async (h) => {
      await patch(h, (db) => {
        const day = (back) => new Date(Date.now() - back * 86400000).toISOString().slice(0, 10);
        const owed = db.invoices.filter((i) => i.totalCents > i.paidCents);
        owed[0].dueDate = day(20);
        owed[1].dueDate = day(5);
      });
      await h.go("/invoice");
      await h.page.getByText("Напомнить всем · 2").locator("visible=true").first().click();
      await vis(h, "remind-queue-pick").waitFor();
    },
  },
  {
    name: "money-inv-void", title: "Счёт · «Аннулировать счёт» (причина)", kind: "sheet",
    keys: ["features/invoice/VoidInvoice.tsx:90", "features/invoice/VoidInvoice.tsx:161"],
    run: async (h) => {
      await h.go("/invoice/i1");
      await invAct(h.page, "void");
      await vis(h, "invoice-void-reason").waitFor();
    },
  },
  {
    name: "money-pay-take", title: "Счёт · «Принять оплату»", kind: "sheet",
    keys: ["features/payments/PaySheet.tsx:220"],
    run: takePayment,
  },
  {
    name: "money-pay-receipt", title: "Счёт · квитанция после оплаты", kind: "sheet",
    keys: ["features/payments/PaySheet.tsx:160"],
    run: async (h) => {
      await takePayment(h);
      await vis(h, "pay-method-button").click();
      await h.page.getByText("Наличные", { exact: true }).locator("visible=true").last().click();
      await press(h, "pay-record");
      await vis(h, "pay-receipt").waitFor();
    },
  },
  {
    name: "money-checkout", title: "Страница клиента · оплата картой (демо)", kind: "sheet",
    keys: ["features/SimulatedCheckout.tsx:36"],
    run: async (h) => {
      await patch(h, (db) => {
        const i = db.invoices.find((x) => x.id === "i5");
        i.paidCents = 0;
        db.payments = db.payments.filter((x) => x.invoiceId !== "i5");
        const e = db.estimates.find((x) => x.id === "e5");
        e.token = "demo0shot0checkout00000000000000";
      });
      await h.go("/p/demo0shot0checkout00000000000000");
      await h.page.getByRole("button", { name: /Pay by card|Оплатить картой/ }).locator("visible=true").first().click();
      await h.sheet().waitFor();
    },
  },
  {
    name: "money-advance", title: "Квитанция аванса · зачесть в счёт", kind: "sheet",
    keys: ["features/payments/AdvanceSheet.tsx:68"],
    run: async (h) => {
      await patch(h, advanceDb);
      await h.go("/receipt/adv-shot");
      await vis(h, "rcpt-apply").click();
      await vis(h, "advance-form").waitFor();
    },
  },
  {
    name: "money-credit-note", title: "Работа · кредит-нота после минусового изменения: вернуть или зачесть", kind: "sheet",
    keys: ["features/payments/CreditNoteSheet.tsx:166"],
    run: async (h) => {
      const p = h.page;
      await h.go("/job/j1");
      await vis(h, "job-screen-create").getByRole("button").first().click();
      await vis(h, "job-create-changeOrder").click();
      await vis(h, "chg-sheet").waitFor();
      const db = await h.db();
      const job = db.jobs.find((j) => j.id === "j1").amountCents;
      const billed = db.invoices.filter((i) => i.jobId === "j1").reduce((s, i) => s + i.totalCents, 0);
      await vis(h, "chg-remove-line").click();
      const name = p.locator('[data-testid^="est-name-"]:not([data-testid$="-label"]):not([data-testid$="-frame"])').locator("visible=true").last();
      await name.waitFor();
      const id = (await name.getAttribute("data-testid")).slice("est-name-".length);
      await name.locator("textarea").fill("Client keeps the old vanity");
      await vis(h, `est-price-${id}`).locator("input").fill(String((job - billed + 2200) / 100));
      await vis(h, "chg-add").click();
      await vis(h, "cn-form").waitFor({ timeout: 15000 });
    },
  },
  {
    name: "money-pay-way", title: "Настройки, документы · новый способ оплаты", kind: "sheet",
    keys: ["features/payments/PayWaysEditor.tsx:155"],
    run: async (h) => {
      await h.go("/company/documents");
      await press(h, "pw-add");
      await vis(h, "pw-sheet").waitFor();
    },
  },
  {
    name: "money-refund", title: "Квитанция · «Вернуть деньги»", kind: "sheet",
    keys: ["features/payments/RefundSheet.tsx:145"],
    run: async (h) => {
      await h.go("/receipt/pay3");
      await rcptAct(h.page, "refund");
      await vis(h, "refund-form").waitFor();
    },
  },
];
