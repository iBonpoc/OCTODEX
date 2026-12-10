/**
 * e2e 4090 — the visit on the one head (DS §12.13.0, #4015 PR 7а), every view, by testID. v1 (the demo's first visit), the director:
 * - part 2: the day big (Д-шапка-8), «Выезд» over it, the status and the hours with the tech ONE line under it (`visit-head-status` +
 *   the subtitle) — the client is not repeated there; no status pill of its own (`visit-status`);
 * - part 3: the client's row `visit-contact` (the name, the street; ☎ · SMS · маршрут) — the three bare circles of the lead are gone;
 * - the access («⚿ Код … / the note») stays under the head, whole (the shared AccessNote, never cut — crm review);
 * - the row opens the client.
 */
exports.run = async (h) => {
  const p = h.page;
  const w = h.layout.width;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const visCount = (id) => p.getByTestId(id).locator("visible=true").count();

  await h.go("/visit/v1");
  await tid("visit-screen").waitFor({ timeout: 8000 });
  await tid("visit-contact").waitFor({ timeout: 8000 });
  const db = await h.db();
  const v = db.visits.find((x) => x.id === "v1");
  const prop = db.properties.find((x) => x.id === v.propertyId);
  const job = db.jobs.find((j) => j.id === v.jobId);
  const cust = db.customers.find((c) => c.id === (job?.customerId ?? prop?.customerId));
  h.expect(!!cust, "v1 has a client (the check is not blind)");

  // part 2: one status, on the line under the day; the client is not on that line
  h.expect((await visCount("visit-head-status")) === 1 && (await visCount("visit-status")) === 0, `${w}: one status — the head's line, no pill`);
  const sub = (await tid("visit-screen-subtitle").innerText()).replace(/\n/g, " ");
  h.expect(!sub.includes(cust.name), `${w}: the client is not repeated under the day (${sub})`);
  // part 3: the client's row with its circles; the lead's bare circles are gone
  h.expect((await tid("visit-contact").innerText()).includes(cust.name), `${w}: the row names ${cust.name}`);
  if (cust.phone) for (const k of ["call", "sms"]) h.expect((await visCount(`visit-contact-${k}`)) === 1, `${w}: the row has «${k}»`);
  h.expect((await visCount("visit-contact-map")) === 1, `${w}: the row has the route`);
  for (const id of ["visit-call", "visit-act-message", "visit-route"]) h.expect((await visCount(id)) === 0, `${w}: no bare «${id}»`);
  // the access stays a pill when the address has a code or a note
  // (crm review: never cut) — the whole note in lines, the shared AccessNote
  if (prop?.accessNotes) h.expect((await tid("visit-access-head").innerText()).replace(/\s+/g, " ").includes(prop.accessNotes.trim().replace(/\s+/g, " ")), `${w}: the access note is whole`);
  await h.shot("visit");

  // the row opens the client
  await tid("visit-contact").click();
  await p.waitForURL((u) => u.pathname === `/client/${cust.id}`, { timeout: 8000 });
};
