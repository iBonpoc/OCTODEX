/** Сценарии: работа и выезд, закупки, каталог (формат записи — шапка shoot.cjs). Только демо-данные. */
const path = require("node:path");
const E2E = path.resolve(__dirname, "../../../../apps/mobile/e2e");
const { objMore, objSection, objCreate } = require(path.join(E2E, "objectScreen.cjs"));
const { visitAct, visitCreate } = require(path.join(E2E, "visitScreen.cjs"));

const KEY = "octo.db.v5";
const tid = (h, id) => h.page.getByTestId(id).locator("visible=true").first();
const press = (h, id) => tid(h, id).locator('[role="button"]').first().click();
const pause = (h, ms = 500) => h.page.waitForTimeout(ms);
const read = (h) => h.page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
/** изменить демо-базу (приложение не запущено во время записи), роль — по желанию */
async function patch(h, fn, role) {
  if (!h.page.url().startsWith(h.base)) await h.go("/today");
  await h.page.waitForFunction((k) => !!localStorage.getItem(k), KEY);
  const box = await read(h);
  fn(box.db);
  await h.seed(KEY, box);
  if (role) await h.seed("octo.role.v1", role);
}

const changeOrder = (status) => (db) => {
  db.changeOrders = [...(db.changeOrders ?? []), { id: "co-shot", jobId: "j1", seq: 2, number: "CO-0002", status, reason: "Trim touch-up", lines: [{ id: "l", name: "Trim touch-up", quantity: "2", unitPriceCents: 4500 }], amountCents: 9000, taxCents: 0, taxRatePpm: 0, createdAt: new Date().toISOString(), ...(status === "sent" ? { sentAt: new Date().toISOString() } : {}) }];
};

/** выезд «на месте» у мастера с чек-листом (как spec 160) */
async function techVisit(h, step, extra = {}) {
  await h.go("/today");
  await h.page.waitForFunction((k) => !!localStorage.getItem(k), KEY);
  const box = await read(h);
  const v = box.db.visits.find((x) => x.jobId && x.step === "scheduled");
  Object.assign(v, {
    step, photos: [], techId: box.db.me, assigneeIds: [box.db.me],
    checklist: [
      { id: "a", label: "Confirm scope", done: false, kind: "check", required: true },
      { id: "c", label: "Photo of the area", done: false, kind: "photo", required: true },
    ],
    ...extra,
  });
  box.db.company.visitSettings = { minPhotosAfter: 2 };
  await h.seed(KEY, box);
  await h.seed("octo.role.v1", "tech");
  await h.go(`/visit/${v.id}`);
  return v.id;
}

/** заказ поставщику из сметы e6 на работе j2 (как spec 198) */
async function draftPo(h, extra) {
  await patch(h, (db) => { db.jobs.find((j) => j.id === "j2").estimateId = "e6"; });
  await h.go("/job/j2");
  await objSection(h.page, "job-screen", "money");
  await press(h, "job-orders-make");
  await tid(h, "mat-make").click();
  await tid(h, "mat-open-draft").click();
  await h.page.waitForURL(/\/purchase-order\//);
  await tid(h, "po-line-0").waitFor();
  const id = new URL(h.page.url()).pathname.split("/").pop();
  if (extra) { await h.page.waitForFunction(([k, id]) => JSON.parse(localStorage.getItem(k)).db.purchaseOrders.some((o) => o.id === id), [KEY, id]); await patch(h, (db) => extra(db, db.purchaseOrders.find((o) => o.id === id))); await h.go(`/purchase-order/${id}`); await pause(h); }
  return id;
}

const colorBracket = (db) => { db.catalog = db.catalog.map((c) => (c.id === "cat-bracket" ? { ...c, variants: { color: { white: {}, brown: {} } } } : c)); };

const chkEditor = async (h) => {
  await h.go("/visit/v6");
  await visitAct(h.page, "visit-act-checklist");
  await h.page.getByTestId("chk-editor").last().waitFor();
};

module.exports = [
  {
    name: "work-co-sign", title: "Изменение заказа · подпись клиента", kind: "sheet", keys: ["app/change-order/[id].tsx:314"], expect: '[data-testid="co-sign"]',
    run: async (h) => { await patch(h, changeOrder("draft")); await h.go("/change-order/co-shot"); await tid(h, "co-main").click(); await tid(h, "co-sign").waitFor(); },
  },
  {
    name: "work-job-new-client", title: "Новая работа · выбрать клиента", kind: "sheet", keys: ["app/job/new.tsx:287"],
    run: async (h) => { await h.go("/job/new"); await h.page.getByText("Выбрать клиента").locator("visible=true").first().click(); await h.page.locator('[aria-modal="true"]').last().waitFor(); },
  },
  {
    name: "work-visit-photos", title: "Выезд · окно «Фото»", kind: "sheet", keys: ["app/visit/[id].tsx:751"], expect: '[data-testid="visit-camera-sheet"]',
    run: async (h) => { await techVisit(h, "working"); await visitCreate(h.page, "photo"); await tid(h, "visit-camera-sheet").waitFor(); },
  },
  {
    name: "work-visit-noshow", title: "Выезд · клиента нет дома", kind: "sheet", keys: ["app/visit/[id].tsx:757"], expect: '[data-testid="no-show-sheet"]',
    run: async (h) => { await techVisit(h, "on_site"); await visitAct(h.page, "visit-no-show"); await tid(h, "no-show-sheet").waitFor(); },
  },
  {
    name: "work-plan-event", title: "Календарь · новое событие", kind: "sheet", keys: ["features/EventForm.tsx:114"], expect: '[data-testid="ev-save"]',
    run: async (h) => { await h.go("/plan"); await press(h, "plan-create"); await tid(h, "plan-create-event").click(); await tid(h, "ev-save").waitFor(); },
  },
  {
    name: "work-job-line", title: "Работа · новая позиция", kind: "sheet", keys: ["features/JobLinesBlock.tsx:183"],
    run: async (h) => {
      await patch(h, (db) => { db.jobLines = (db.jobLines ?? []).filter((l) => l.jobId !== "j3"); });
      await h.go("/job/j3"); await objSection(h.page, "job-screen", "overview");
      await tid(h, "job-lines-add").click(); await h.sheet().getByPlaceholder("Кол-во").waitFor();
    },
  },
  {
    name: "work-job-type", title: "Работа · тип работы", kind: "sheet", keys: ["features/JobTypeTags.tsx:55"], expect: '[data-testid="job-type-options"]',
    run: async (h) => { await h.go("/job/j1"); await tid(h, "job-head-toggle").click(); await tid(h, "job-type").click(); await tid(h, "job-type-options").waitFor(); await pause(h, 800); },
  },
  {
    name: "work-job-tags", title: "Работа · метки", kind: "sheet", keys: ["features/JobTypeTags.tsx:65"], expect: '[data-testid="job-tags-options"]',
    run: async (h) => { await h.go("/job/j1"); await tid(h, "job-head-toggle").click(); await tid(h, "job-tags").click(); await tid(h, "job-tags-options").waitFor(); await pause(h, 800); },
  },
  {
    name: "work-location-consent", title: "Выезд · согласие на геопозицию", kind: "sheet", keys: ["features/LocationParts.tsx:69"],
    run: async (h) => {
      await techVisit(h, "scheduled");
      const id = new URL(h.page.url()).pathname.split("/").pop();
      await patch(h, (db) => { db.location = { allowed: true, on: false }; });
      await h.go(`/visit/${id}`);
      await tid(h, "visit-main-en-route").click();
      await h.page.getByText("Не сейчас").locator("visible=true").first().waitFor();
    },
  },
  {
    name: "work-chk-missing", title: "Выезд · нет фото до работы", kind: "sheet", keys: ["features/VisitChecklist.tsx:179"], expect: '[data-testid="chk-missing"]',
    run: async (h) => { await techVisit(h, "on_site"); await tid(h, "visit-main-work").click(); await tid(h, "chk-missing").waitFor(); },
  },
  {
    name: "work-chk-templates", title: "Выезд · шаблоны чек-листов", kind: "sheet", keys: ["features/VisitChecklist.tsx:283"], expect: '[data-testid="chk-templates"]',
    run: async (h) => { await chkEditor(h); await h.page.getByTestId("chk-from-template").last().getByRole("button").click(); await tid(h, "chk-templates").waitFor(); await pause(h, 800); },
  },
  {
    name: "work-chk-edit", title: "Выезд · пункт чек-листа", kind: "sheet", keys: ["features/VisitChecklist.tsx:336"], expect: '[data-testid="chk-edit-sheet"]',
    run: async (h) => {
      await chkEditor(h);
      await h.page.getByTestId("chk-from-template").last().getByRole("button").click();
      await h.sheet().getByRole("button", { name: "Каждый выезд на работу" }).click();
      await h.page.getByTestId("chk-edit-1-open").last().waitFor();
      await pause(h, 5600); // тост «Добавлено пунктов» уходит
      await h.page.getByTestId("chk-edit-1-open").last().click();
      await tid(h, "chk-edit-sheet").waitFor();
    },
  },
  {
    name: "work-visit-form", title: "Календарь · форма выезда на оценку", kind: "sheet", keys: ["features/VisitForm.tsx:275"],
    run: async (h) => {
      await h.go("/property/p1");
      await h.page.getByText("Записать на оценку").locator("visible=true").first().click();
      await h.sheet().getByTestId("vf-start").waitFor();
    },
  },
  {
    name: "work-visit-notify", title: "Расписание работы · сообщить клиенту", kind: "sheet", keys: ["features/VisitForm.tsx:327"], expect: '[data-testid="vf-notify-channels"]', tall: false,
    run: async (h) => { await h.go("/job/schedule?jobId=j3"); await h.page.getByTestId("vf-tech").getByText("Alex Petrov").click(); await h.page.getByTestId("sch-save").getByRole("button").click(); await tid(h, "vf-notify-channels").waitFor(); await pause(h, 5600); },
  },
  {
    name: "work-visit-cancel", title: "Выезд · отменить выезд", kind: "sheet", keys: ["features/VisitForm.tsx:398"], expect: '[data-testid="vc-reason"]',
    run: async (h) => { await h.go("/visit/v2"); await visitAct(h.page, "visit-act-cancel"); await tid(h, "vc-reason").waitFor(); },
  },
  {
    name: "work-visit-cancel-notify", title: "Выезд отменён · сообщить клиенту", kind: "sheet", keys: ["features/VisitForm.tsx:365"], expect: '[data-testid="vc-notify-channels"]',
    run: async (h) => {
      await h.go("/visit/v2"); await visitAct(h.page, "visit-act-cancel"); await tid(h, "vc-reason").waitFor();
      await h.sheet().getByRole("radio", { name: "Мы отменили" }).click();
      await h.sheet().getByRole("button", { name: "Отменить выезд", exact: true }).last().click();
      await tid(h, "vc-notify-channels").waitFor(); await pause(h, 5600);
    },
  },
  {
    name: "work-plan-unassigned", title: "Календарь · не назначено", kind: "sheet", keys: ["features/PlanParts.tsx:307"], expect: '[data-testid="plan-unassigned-sheet"]',
    run: async (h) => {
      await patch(h, (db) => { const v = db.visits.find((x) => x.id === "v2"); v.techId = null; v.assigneeIds = []; v.step = "scheduled"; const d = new Date(); d.setHours(15, 0, 0, 0); v.start = d.toISOString(); });
      await h.go("/plan"); await tid(h, "plan-unassigned").getByRole("button").first().click(); await tid(h, "plan-unassigned-sheet").waitFor();
    },
  },
  {
    name: "work-plan-waiting", title: "Календарь · ждут даты", kind: "sheet", keys: ["features/PlanParts.tsx:337"], expect: '[data-testid="plan-waiting-sheet"]',
    run: async (h) => {
      await h.go("/visit/v2"); await visitAct(h.page, "visit-act-cancel"); await tid(h, "vc-reason").waitFor();
      await h.sheet().getByRole("radio", { name: "Мы отменили" }).click();
      await h.sheet().getByRole("button", { name: "Отменить выезд", exact: true }).last().click(); await pause(h, 900);
      await h.go("/plan"); await tid(h, "plan-undated").getByRole("button").first().click(); await tid(h, "plan-waiting-sheet").waitFor();
    },
  },
  {
    name: "work-plan-what", title: "Календарь · что записать", kind: "sheet", keys: ["features/PlanParts.tsx:395"],
    run: async (h) => { await h.go("/plan"); await press(h, "plan-create"); await tid(h, "plan-create-visit").click(); await h.sheet().getByText("Что записать").waitFor(); },
  },
  {
    name: "work-change-order", title: "Работа · изменение заказа", kind: "sheet", keys: ["features/changeOrder/ChangeOrderSheet.tsx:254"], expect: '[data-testid="chg-sheet"]',
    run: async (h) => { await h.go("/job/j1"); await objCreate(h.page, "job-screen", "job-create-changeOrder"); await tid(h, "chg-sheet").waitFor(); },
  },
  {
    name: "work-co-decline", title: "Изменение заказа · клиент отказался", kind: "sheet", keys: ["features/changeOrder/DeclineSheet.tsx:33"], expect: '[data-testid="co-decline"]',
    run: async (h) => { await patch(h, changeOrder("sent")); await h.go("/change-order/co-shot"); await objMore(h.page, "co-screen", "co-act-decline"); await tid(h, "co-decline").waitFor(); },
  },
  {
    name: "work-job-cancel", title: "Работа · отменить работу", kind: "sheet", keys: ["features/job/CancelJob.tsx:44"], expect: '[data-testid="job-cancel-reason"]',
    run: async (h) => { await h.go("/job/j6"); await objMore(h.page, "job-screen", "job-act-cancel"); await tid(h, "job-cancel-reason").waitFor(); },
  },
  {
    name: "work-po-material", title: "Заказ поставщику · строка материала", kind: "sheet", keys: ["features/JobMaterialSheet.tsx:118", "app/purchase-order/[id].tsx:722"], expect: '[data-testid="mat-save"]',
    run: async (h) => { await draftPo(h); await tid(h, "po-line-0-open").click(); await tid(h, "mat-save").waitFor(); },
  },
  {
    name: "work-po-color", title: "Заказ поставщику · выбор цвета позиции", kind: "sheet", keys: ["app/purchase-order/[id].tsx:716"], expect: '[data-testid="po-color"]',
    run: async (h) => {
      await draftPo(h, (db, o) => { colorBracket(db); o.lines = o.lines.filter((l) => l.catalogItemId !== "cat-bracket"); });
      await press(h, "po-add");
      await h.sheet().getByPlaceholder(/Найти|Поиск/).first().fill("Railing bracket");
      await h.sheet().getByText(/Railing bracket/).first().click();
      await tid(h, "po-color").waitFor();
    },
  },
  {
    name: "work-po-receive", title: "Заказ поставщику · отметить получение", kind: "sheet", keys: ["app/purchase-order/[id].tsx:730"],
    run: async (h) => {
      const id = await draftPo(h, (db, o) => { Object.assign(o, { status: "sent", revision: 1, number: "PO-0001", sentAt: new Date().toISOString(), supplierName: "Home Depot" }); o.lines = o.lines.map((l) => ({ ...l, checkPack: false })); });
      void id;
      const main = h.page.getByTestId("po-receive").locator("visible=true");
      if (await main.count()) await main.first().locator('[role="button"]').first().click();
      else { await press(h, "po-more"); await tid(h, "po-receive").click(); }
      await h.sheet().getByText("Отметить получение").first().waitFor();
    },
  },
  {
    name: "work-po-send", title: "Заказ поставщику · отправить поставщику", kind: "sheet", keys: ["features/PoSendSheet.tsx:155"], expect: '[data-testid="po-way-pick"]',
    run: async (h) => { await draftPo(h); await press(h, "po-send"); await tid(h, "po-way-pick").waitFor(); },
  },
  {
    name: "work-supplier-apply-tax", title: "Поставщик · применить новый налог к позициям", kind: "sheet", keys: ["app/suppliers/[id].tsx:220"],
    run: async (h) => {
      await patch(h, (db) => { db.catalog = db.catalog.map((c) => (c.id === "cat-bracket" ? { ...c, supplierId: "sup-hd", costCents: 1000, vendorTaxBps: 500 } : c)); });
      await h.go("/suppliers/sup-hd");
      await tid(h, "sup-tax").waitFor();
      // пока форма открыта, ставка пришла другая (синхронизация): «Сохранить» спрашивает о позициях
      const box = await read(h);
      box.db.suppliers.find((x) => x.id === "sup-hd").taxBps = 900;
      await h.seedFromOtherWindow(KEY, box);
      await pause(h, 800);
      await press(h, "sup-save");
      await h.page.getByTestId("sup-apply").locator("visible=true").first().waitFor();
    },
  },
  {
    name: "work-supplier-pick", title: "Позиция каталога · выберите поставщика", kind: "sheet", keys: ["features/SupplierParts.tsx:77"],
    run: async (h) => { await h.go("/catalog/cat-bracket"); await press(h, "catalog-supplier"); await h.sheet().getByTestId("sup-pick-sup-sw").waitFor(); },
  },
  {
    name: "work-unsaved", title: "Новая работа · сохранить изменения?", kind: "sheet", keys: ["ui/unsavedAskSheet.tsx:13"], expect: '[data-testid="unsaved-discard"]',
    run: async (h) => {
      await h.go("/property/p1?s=jobs");
      await tid(h, "property-section-new-job").click();
      await h.page.getByTestId("job-new-title").locator("visible=true").locator("input").last().fill("Gate latch");
      await h.page.goBack();
      await tid(h, "unsaved-discard").waitFor();
    },
  },
  {
    name: "work-supplier-tax-ask", title: "Позиция каталога · налог поставщика", kind: "sheet", keys: ["features/SupplierTaxAsk.tsx:22"], expect: '[data-testid="sup-tax-ask"]',
    run: async (h) => {
      await patch(h, (db) => {
        db.suppliers = [...db.suppliers, { id: "sup-shot", name: "Tax Eight Supply (test)", active: true, taxBps: 800 }];
        db.catalog = [...db.catalog, { id: "cat-shot", kind: "material", name: "Bracket A (test)", unit: "ea", priceCents: 14040, costCents: 10800, vendorTaxBps: 0, markupBps: 3000 }];
      });
      await h.go("/catalog/cat-shot"); await press(h, "catalog-supplier");
      await h.sheet().getByTestId("sup-pick-sup-shot").locator('[role="button"]').first().click();
      await tid(h, "sup-tax-ask").waitFor(); await pause(h, 700);
    },
  },
  {
    name: "work-catalog-help", title: "Позиция каталога · «?»", kind: "help", keys: ["ui/overlays.tsx:1215"],
    run: async (h) => { await h.go("/catalog/cat-bracket"); await h.page.getByRole("button", { name: /^(Справка|Помощь|Что это|\?)/ }).locator("visible=true").first().click(); await h.page.locator('[aria-modal="true"]').last().waitFor(); },
  },
  {
    name: "work-select-sheet", title: "Поставщик · условия оплаты (поле выбора окном)", kind: "selector", keys: ["ui/selectField.tsx:203"], expect: '[aria-modal="true"]',
    run: async (h) => { await h.go("/suppliers/sup-hd"); await h.page.getByText("При получении").locator("visible=true").first().click(); await h.page.locator('[aria-modal="true"]').last().waitFor(); },
  },
];
