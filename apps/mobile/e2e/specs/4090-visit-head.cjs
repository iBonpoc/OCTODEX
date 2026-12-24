/**
 * e2e 4090 — the visit on the one head, every view, by testID. v1, the director (#5105): one status in the line over the name, the
 * day and the people under it; Call · Text · Route in the bar (a phone) or the client's row (wider); the access whole, never cut.
 */
exports.run = async (h) => {
  const p = h.page;
  const w = h.layout.width;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const visCount = (id) => p.getByTestId(id).locator("visible=true").count();

  await h.go("/visit/v1");
  await tid("visit-screen").waitFor({ timeout: 8000 });
  await tid(w === 390 ? "visit-bar" : "visit-contact").waitFor({ timeout: 8000 });
  const db = await h.db();
  const v = db.visits.find((x) => x.id === "v1");
  const prop = db.properties.find((x) => x.id === v.propertyId);
  const job = db.jobs.find((j) => j.id === v.jobId);
  const cust = db.customers.find((c) => c.id === (job?.customerId ?? prop?.customerId));
  h.expect(!!cust, "v1 has a client (the check is not blind)");

  // one status, in the line over the name; the day and the people under it (#5105)
  h.expect((await visCount("visit-head-status")) === 1 && (await visCount("visit-status")) === 0, `${w}: one status — the head's line, no pill`);
  const sub = (await tid("visit-screen-subtitle").innerText()).replace(/\n/g, " ");
  h.expect(sub.includes(cust.name), `${w}: the client under the name (${sub})`);
  // Call · Text · Route: the bar on a phone, the client's row on a wide screen — never both
  h.expect((await visCount("visit-contact")) === (w === 390 ? 0 : 1) && (await visCount("visit-bar")) === (w === 390 ? 1 : 0), `${w}: the bar or the row`);
  if (cust.phone) for (const k of ["call", "sms"]) h.expect((await visCount(`visit-contact-${k}`)) === 1, `${w}: «${k}»`);
  h.expect((await visCount("visit-contact-map")) === 1, `${w}: the route`);
  for (const id of ["visit-call", "visit-act-message", "visit-route"]) h.expect((await visCount(id)) === 0, `${w}: no bare «${id}»`);
  // the access stays a pill when the address has a code or a note
  // (crm review: never cut) — the whole note in lines, the shared AccessNote
  if (prop?.accessNotes) h.expect((await tid("visit-access-head").innerText()).replace(/\s+/g, " ").includes(prop.accessNotes.trim().replace(/\s+/g, " ")), `${w}: the access note is whole`);
  await h.shot("visit");

  // the row opens the client (a wide screen)
  if (w === 390) return;
  await tid("visit-contact").click();
  await p.waitForURL((u) => u.pathname === `/client/${cust.id}`, { timeout: 8000 });
};
