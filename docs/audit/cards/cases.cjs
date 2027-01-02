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
};
