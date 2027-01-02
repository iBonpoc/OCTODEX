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
const withEstimate = async (h, signed) => {
  await house(h);
  const id = await D.makeEstimate(h);
  await h.page.waitForTimeout(1200);
  await edit(h, (d) => {
    const e = d.estimates.find((x) => x.id === id);
    e.number = "EST-0007";
    if (signed) { const s = d.estimates.find((x) => x.id === "e5"); Object.assign(e, { status: "approved", sentAt: s.sentAt, approvedAt: s.approvedAt, approval: s.approval, countersign: s.countersign }); }
  });
};
const M = `/module/gutters/view?m=${D.MID}`;
module.exports = {
  "client-new": { url: "/client/c-new", prep: (h) => edit(h, (d) => { d.customers.push({ ...d.customers.find((c) => c.id === "c2"), id: "c-new", number: "CLT-0008", name: "Olivia Grant", phone: "", email: "", sourceId: undefined, tagIds: [], people: undefined, contacts: undefined, balanceCents: 0 }); }) },
  "client-mid": { url: "/client/c1", prep: (h) => edit(h, () => {}) },
  "client-done": { url: "/client/c4" },
  "client-tech": { url: "/client/c1", role: "tech" },
  "measure-draft": { url: M, prep: (h) => edit(h, (d) => { const g = d.moduleData.gutters; g.measurements.forEach((m) => { m.propertyId = null; m.leadId = null; }); g.elements = []; }) },
  "measure-mid": { url: M, prep: house },
  "measure-est": { url: M, prep: (h) => withEstimate(h) },
  "measure-signed": { url: M, prep: (h) => withEstimate(h, true) },
  "measure-tech": { url: M, role: "tech", prep: house },
};
