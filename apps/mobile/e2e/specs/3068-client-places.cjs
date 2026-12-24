/**
 * e2e 3068 — the client's places (#3068; #5105: «Объекты» are «Адреса» of the header's «⌄» (#5124), what a place holds is on its own screen).
 * Every view. The spec puts its own client (h.seed, CHECKS §9 №10/№12) — it depends on no demo client:
 * T3068 Whitfield, two places — «Home» (gate code 1975, a team note of the place, a job, a visit ahead) and «Rental» (a tenant with a
 * mobile, a job), a billing address.
 * A) the overview has no addresses; «⌄»: both places under «Адреса», each with its route and its gate code, «＋ Адрес» below;
 * B) «Home» — a tap opens the place: the gate code, the way in, its job; «Rental» — its people with the tenant;
 * C) the billing address is in the header's panel; an old address `?tab=places` opens the overview.
 * Finds things by testID; waits on what it checks.
 */
const DB_KEY = "octo.db.v5";
const C = "c3068";
const HOME = "p3068a";
const RENTAL = "p3068b";
const TENANT = "pp-3068-3";
const NOTE = "n3068";

/** the spec's own client, put into the demo's record (the ids are the spec's, never the demo's) */
function withClient(raw, now) {
  const db = raw.db;
  const day = 86400000;
  db.customers.push({
    id: C, number: "CLT-3068", name: "T3068 Whitfield", firstName: "T3068", lastName: "Whitfield", phone: "(626) 555-3068", sourceId: "src-referral",
    status: "active", balanceCents: 0, billing: { line1: "PO Box 4410", city: "Arcadia", state: "CA", zip: "91066" },
    people: [
      { id: "pp-3068-1", name: "T3068 Whitfield", role: "main", language: "en", phones: [{ number: "(626) 555-3068", label: "mobile", primary: true }], emails: [] },
      { id: TENANT, name: "Luis Ortega", role: "tenant", language: "es", phones: [{ number: "(626) 555-3069", label: "mobile", primary: true }], emails: [] },
    ],
  });
  db.properties.push(
    { id: HOME, customerId: C, address: "742 Fairview Ave", city: "Arcadia, CA 91007", place: { city: "Arcadia", state: "CA", zip: "91007" }, stories: 2,
      label: "Home", kind: "single_family", accessNotes: "Side gate on the left. Friendly dog — Max.", gateCode: "1975" },
    { id: RENTAL, customerId: C, address: "1815 S Myrtle Ave", unit: "Unit B", city: "Monrovia, CA 91016", place: { city: "Monrovia", state: "CA", zip: "91016" }, stories: 1,
      label: "Rental", kind: "multi_family", accessNotes: "Call the tenant 30 min before.", contactIds: [TENANT] },
  );
  db.jobs.push(
    { id: "j3068a", number: "JOB-3068", customerId: C, propertyId: HOME, jobTypeId: "jt-install", title: "Interior painting, 3 rooms", status: "scheduled", amountCents: 0 },
    { id: "j3068b", number: "JOB-3069", customerId: C, propertyId: RENTAL, jobTypeId: "jt-repair", title: "Drywall + outlets in the rental", status: "in_progress", amountCents: 0 },
  );
  db.visits.push({ id: "v3068", jobId: "j3068a", techId: "m-alex", assigneeIds: ["m-alex"], start: new Date(now + 2 * day).toISOString(), durationMin: 120,
    step: "scheduled", scope: ["Paint the living room"], checklist: [], photos: [], amountDueCents: 0 });
  db.notes = [...(db.notes ?? []), { id: NOTE, subjectType: "property", subjectId: HOME, body: "Front fascia board soft near the right corner.",
    visibility: "team", pinned: false, authorId: "m-alex", at: new Date(now - 5 * day).toISOString() }];
  return raw;
}

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();
  const S = "client-screen";

  await h.go("/");
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db, DB_KEY, { timeout: 8000 });
  // the page's clock (the run sets it to the company's noon), not this process's
  const now = await p.evaluate(() => Date.now());
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  await h.seed(DB_KEY, withClient(raw, now));

  // A) the overview
  await h.go(`/client/${C}`);
  await tid("client-ahead").waitFor({ timeout: 8000 });
  h.expect((await count("client-places")) === 0, "no addresses on «Обзор»");
  await tid("client-header-toggle").click();
  await tid("client-addresses").waitFor({ timeout: 5000 });
  const places = await tid("client-addresses").innerText();
  h.expect(/1975/.test(places), "the gate code is not lost");
  h.expect(/742 Fairview Ave/.test(places) && /Home/.test(places) && /1815 S Myrtle Ave/.test(places), `both places under «Адреса» (${places.slice(0, 160)})`);
  h.expect((await count(`client-address-route-${HOME}`)) === 1 && (await count(`client-address-route-${RENTAL}`)) === 1, "each with its route");
  h.expect((await count("client-add-property")) === 1, "«＋ Адрес» for the office");
  await h.shot("places");

  // C) the billing address, an old link
  await tid("client-for-invoices").waitFor({ timeout: 5000 });
  h.expect(/PO Box 4410/.test(await tid("client-for-invoices").innerText()), "the billing address is in the header's panel");
  await h.go(`/client/${C}?tab=places`);
  await tid("client-ahead").waitFor({ timeout: 8000 });

  // B) what a place holds — on its screen, a tap away
  await tid("client-header-toggle").click();
  await tid(`client-address-${HOME}`).click();
  await p.waitForURL(new RegExp(`/property/${HOME}`), { timeout: 8000 });
  await tid("property-screen").waitFor({ timeout: 8000 });
  const home = await tid("property-screen").innerText();
  h.expect(/1975/.test(home) && /Friendly dog/.test(home) && /Interior painting/.test(home), `the gate code, the way in and the job of the place (${home.slice(0, 200)})`);
  await h.go(`/property/${RENTAL}?s=people`);
  await h.expectText(/Luis Ortega/, "the tenant among the people of the place");
  await h.expectText(/\(626\) 555-3069/, "with the phone");
};
