// Карточки и состояния для map.cjs. Данные — только демо. prep(h) готовит данные и может вернуть адрес.
const path = require("node:path");
const D = require(path.resolve(__dirname, "../../../apps/mobile/e2e/drawingPage.cjs"));
const KEY = "octo.db.v5";
const edit = async (h, fn) => {
  await h.page.waitForFunction((k) => (JSON.parse(localStorage.getItem(k) || "null")?.db?.moduleData?.gutters?.measurements || []).length > 0, KEY);
  const s = await h.page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  fn(s.db);
  for (const m of s.db.moduleData.gutters.measurements) m.updatedAt ??= "2026-12-30T18:00:00Z";
  await h.seed(KEY, s);
};
const house = async (h) => {
  await h.page.waitForFunction((k) => (JSON.parse(localStorage.getItem(k) || "null")?.db?.moduleData?.gutters?.measurements || []).length > 0, KEY);
  const at = [[600, 500], [1400, 500], [1400, 1100], [600, 1100]];
  const picture = await D.roof(h.page, 2000, 1600, at);
  await D.seedHouse(h, { picture, ft: 100, at, ds: [[0, 0.1], [2, 0.1]] });
  await edit(h, () => {});
};
const withEstimate = async (h, signed, then) => {
  await house(h);
  const id = await D.makeEstimate(h);
  await h.page.waitForTimeout(1200);
  await edit(h, (d) => {
    const e = d.estimates.find((x) => x.id === id);
    e.number = "EST-0007";
    if (signed) { const s = d.estimates.find((x) => x.id === "e5"); Object.assign(e, { status: "approved", sentAt: s.sentAt, approvedAt: s.approvedAt, approval: s.approval, countersign: s.countersign }); }
    then?.(e, d);
  });
};
const M = `/module/gutters/view?m=${D.MID}`;
module.exports = {
  "client-new": { url: "/client/c-new", prep: (h) => edit(h, (d) => { d.customers.push({ ...d.customers.find((c) => c.id === "c2"), id: "c-new", number: "CLT-0008", name: "Olivia Grant", phone: "", email: "", sourceId: undefined, tagIds: [], people: undefined, contacts: undefined, balanceCents: 0 }); }) },
  "client-mid": { url: "/client/c1", prep: (h) => edit(h, () => {}) },
  "client-done": { url: "/client/c4" },
  // два замера по двум адресам, просроченный счёт и работа с остатком одновременно
  "client-two": { url: "/client/c1", prep: (h) => edit(h, (d) => {
    const i = d.invoices.find((x) => x.id === "i3"); Object.assign(i, { paidCents: 0, dueDate: "2026-12-20" }); delete i.paidAt;
    d.payments = d.payments.filter((p) => p.invoiceId !== "i3");
    const g = d.moduleData.gutters; g.measurements.push({ ...g.measurements[0], id: "gm-demo-2", propertyId: "p1b", updatedAt: "2026-12-15T18:00:00Z" });
  }) },
  "client-tech": { url: "/client/c1", role: "tech" },
  "measure-draft": { url: M, prep: (h) => edit(h, (d) => { const g = d.moduleData.gutters; g.measurements.forEach((m) => { m.propertyId = null; m.leadId = null; }); g.elements = []; }) },
  "measure-mid": { url: M, prep: house },
  "measure-est": { url: M, prep: (h) => withEstimate(h) },
  "measure-signed": { url: M, prep: (h) => withEstimate(h, true) },
  "lead-new": { url: "/lead/l1" },
  "lead-mid": { url: "/lead/l5" },
  "lead-booked": { url: "/lead/l4" },
  "lead-tech": { url: "/lead/l4", role: "tech" },
  "est-draft": { url: "/estimate/e2", prep: (h) => edit(h, (d) => { const e = d.estimates.find((x) => x.id === "e2"); e.status = "draft"; delete e.sentAt; }) },
  "est-sent": { url: "/estimate/e6" },
  "est-signed": { url: "/estimate/e5" },
  "job-new": { url: "/job/j6" },
  "job-mid": { url: "/job/j1" },
  "job-done": { url: "/job/j4" },
  "job-tech": { url: "/job/j1", role: "tech" },
  "measure-resend": { url: M, prep: (h) => withEstimate(h, false, (e) => { e.sentAt = e.lastSentAt = "2026-12-28T18:00:00Z"; e.savedAt = "2026-12-30T18:00:00Z"; if (e.doc) e.doc.savedAt = "2026-12-30T18:00:00Z"; }) },
  "measure-countersign": { url: M, prep: (h) => withEstimate(h, true, (e) => { e.status = "awaiting_countersign"; delete e.countersign; delete e.approvedAt; }) },
  "measure-after": { url: M, prep: (h) => withEstimate(h, true, (e, d) => { d.jobs.find((j) => j.id === "j1").estimateId = e.id; const r = d.moduleData.gutters.elements.find((x) => x.kind === "run"); r.attrs.profile = "half-round"; r.attrs.color = "Black"; d.moduleData.gutters.measurements[0].status = "draft"; }) },
  "measure-tech": { url: M, role: "tech", prep: house },
  // --- остальные карточки: факты «как сейчас»
  "property": { url: "/property/p1" },
  "property-tech": { url: "/property/p1", role: "tech" },
  "lead-closed": { url: "/lead/l3", prep: (h) => edit(h, (d) => { Object.assign(d.leads.find((x) => x.id === "l3"), { status: "lost", lostReason: "price" }); }) },
  "client-archived": { url: "/client/c7", prep: (h) => edit(h, (d) => { d.customers.find((x) => x.id === "c7").status = "archived"; }) },
  "client-noservice": { url: "/client/c7", prep: (h) => edit(h, (d) => { Object.assign(d.customers.find((x) => x.id === "c7"), { status: "do_not_service", statusReason: "Not paying" }); }) },
  "est-countersign": { url: "/estimate/e5", prep: (h) => edit(h, (d) => { const e = d.estimates.find((x) => x.id === "e5"); e.status = "awaiting_countersign"; delete e.countersign; delete e.approvedAt; }) },
  "est-declined": { url: "/estimate/e4", prep: (h) => edit(h, (d) => { d.estimates.find((x) => x.id === "e4").status = "declined"; }) },
  "est-expired": { url: "/estimate/e4", prep: (h) => edit(h, (d) => { const e = d.estimates.find((x) => x.id === "e4"); e.validUntil = "2026-12-20"; if (e.doc) e.doc.validUntil = "2026-12-20"; e.sentAt = "2026-11-20T18:00:00Z"; }) },
  "change-order": { url: "/change-order/co-demo-1" },
  "change-order-sent": { url: "/change-order/co-demo-1", prep: (h) => edit(h, (d) => { const c = d.changeOrders[0]; c.status = "sent"; c.jobId = "j1"; delete c.approvedAt; }) },
  "visit": { url: "/visit/v1" },
  "visit-working": { url: "/visit/v1", prep: (h) => edit(h, (d) => { d.visits.find((x) => x.id === "v1").step = "working"; }) },
  "visit-done": { url: "/visit/v1", prep: (h) => edit(h, (d) => { Object.assign(d.visits.find((x) => x.id === "v1"), { step: "done", closed: true }); }) },
  "visit-tech": { url: "/visit/v1", role: "tech" },
  "invoice-unpaid": { url: "/invoice/i2" },
  "invoice-paid": { url: "/invoice/i3" },
  "invoice-overdue": { url: "/invoice/i2", prep: (h) => edit(h, (d) => { d.invoices.find((x) => x.id === "i2").dueDate = "2026-12-20"; }) },
  "receipt": { url: "/receipt/pay3" },
  "credit-note": { url: "/credit-note/cn-demo-1" },
  "credit-note-open": { url: "/credit-note/cn-demo-1", prep: (h) => edit(h, (d) => { Object.assign(d.creditNotes[0], { status: "open", refundedCents: 0 }); d.creditRefunds = []; }) },
  "expense": { url: "/expense/x2" },
  "po-sent": { url: "/purchase-order/po-demo-1" },
  "po-draft": { url: "/purchase-order/po-demo-1", prep: (h) => edit(h, (d) => { const o = d.purchaseOrders[0]; o.status = "draft"; delete o.sentAt; }) },
  "supplier": { url: "/suppliers/sup-hd" },
  "catalog-item": { url: "/catalog/cat-haul" },
  "templates": { url: "/estimate/templates" },
  "checklist": { url: "/company/checklist/tpl-job" },
  "tasks": { url: "/tasks" },
  "messages": { url: "/messages" },
  "calls": { url: "/calls" },
  "team": { url: "/team" },
  "files": { url: "/client/files/c1", prep: async (h) => { await h.page.waitForTimeout(800); const pic = await D.roof(h.page, 800, 600, [[200, 150], [600, 150], [600, 450], [200, 450]]); await edit(h, (d) => { d.files = [...(d.files || []), { id: "0b9a2c1e-5576-4000-8000-00000000f11e", kind: "photo", customerId: "c1", uri: pic.uri, at: "2026-12-30T18:00:00Z" }]; }); } },
  "portal": { url: "/p/demo0handyman0estimate0000000001" },
  // связки, которых нет в демо: чтобы «перехода не найдено» не значило «нет связанной записи»
  "est-measured": { prep: async (h) => { let id; await withEstimate(h, false, (e) => { id = e.id; e.status = "sent"; e.sentAt = "2026-12-30T18:00:00Z"; }); return `/estimate/${id}`; } },
  "lead-measured": { url: "/lead/l3", prep: (h) => edit(h, (d) => { const m = d.moduleData.gutters.measurements[0]; m.leadId = "l3"; m.propertyId = null; }) },
  "client-linked": { url: "/client/c6", prep: (h) => edit(h, (d) => { d.leads.find((x) => x.id === "l2").customerId = "c6"; d.tasks.push({ ...d.tasks[0], id: "t-c6", subjectType: "customer", subjectId: "c6", title: "Call about the panel" }); d.activities.push({ ...d.activities[0], id: "a-c6", subjectType: "customer", subjectId: "c6" }); }) },
  "job-measured": { url: "/job/j1", prep: async (h) => { await withEstimate(h, true, (e, d) => { d.jobs.find((j) => j.id === "j1").estimateId = e.id; }); } },
  // девять экранов Gutters и три формы «новый…», которых нет среди карточек
  "g-start": { url: "/module/gutters/start" },
  "g-new": { url: "/module/gutters/new" },
  "g-settings": { url: "/module/gutters/settings" },
  "g-settings-gutter": { url: "/module/gutters/settings-gutter" },
  "g-settings-downspout": { url: "/module/gutters/settings-downspout" },
  "g-settings-hangers": { url: "/module/gutters/settings-hangers" },
  "g-settings-measure": { url: "/module/gutters/settings-measure" },
  "g-settings-estimate": { url: "/module/gutters/settings-estimate" },
  "g-settings-more": { url: "/module/gutters/settings-more" },
  "new-catalog": { url: "/catalog/new" },
  "new-po": { url: "/purchase-order/new" },
  "new-supplier": { url: "/suppliers/new" },
  // дыры паспорта клиента
  "client-dup": { url: "/client/c6", prep: (h) => edit(h, (d) => { const a = d.customers.find((x) => x.id === "c6"); d.customers.push({ ...a, id: "c-dup", number: "CLT-0009", name: "Jim O'Connor" }); }) },
  // окна выезда до конца: запись, перенос, отмена
  "w-book": { url: "/lead/l3", trails: [["Создать", "Записать на оценку"], ["Создать", "Записать на оценку", "Записать"]] },
  "w-book-property": { url: "/property/p1", trails: [["Записать на оценку"], ["Осмотр"], ["Записать на оценку", "Записать"]] },
  "w-move": { url: "/visit/v1", trails: [["Ещё"], ["Ещё", "Перенести"], ["Ещё", "Перенести", "Перенести"]] },
  "w-cancel": { url: "/visit/v1", trails: [["Ещё", "Отменить выезд"], ["Ещё", "Отменить выезд", "Другое"], ["Ещё", "Отменить выезд", "Отменить выезд"]] },
  "w-move-plan": { url: "/plan", trails: [[]] },
  "visit-inspection": { url: "/visit/v6" },
  "invoice-deposit": { url: "/invoice/i5" },
};
