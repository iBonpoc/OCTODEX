const { objSection } = require("../objectScreen.cjs");
/**
 * e2e 3068 — the client's «Объекты» (#3068, founder 27.11: «заходить в объекты и видеть объект 1, объект 2… адрес, по нему какие-то
 * комментарии, доступы на объекте, имена, работы… адрес для счетов тоже туда же»; #3075 the person on site one tap away). Every view.
 * The spec puts its own client (h.seed, CHECKS §9 №10/№12) — it depends on no demo client (leader 01.12: not on #3102):
 * T3068 Whitfield, two places — «Home» (gate code 1975, a team note of the place, a job, a visit ahead) and «Rental» (a tenant with a
 * mobile, a job), a billing address.
 * A) the overview has no «Важно знать» any more; «Впереди» is its first group;
 * B) «Home» — the address, the gate code with «Доступ · …», the note of the place («Заметка · …»), its jobs; «Rental» — its person with
 *    «Позвонить» and «SMS»; «Адрес для счетов» and «Добавить объект» below;
 * C) a person on site with no phone: no call, no SMS on the row;
 * D) a client with ONE place still has «Объекты» (its gate code would be nowhere else).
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
  h.expect((await count("client-top-group")) === 0, "no «Важно знать» on the overview");
  h.expect((await count("client-access")) === 0, "no gate code on the overview");

  // B) «Объекты»
  await objSection(p, S, "places");
  await tid("client-places").waitFor({ timeout: 5000 });
  const home = tid(`client-property-${HOME}`);
  await home.waitFor({ timeout: 5000 });
  const homeText = await home.innerText();
  h.expect(/Home/.test(homeText), `the place is titled by its label (${homeText.slice(0, 80)})`);
  h.expect(!/Объект 1/.test(homeText), "no number beside a label");
  h.expect(/Код ворот 1975/.test(await tid(`client-property-gate-${HOME}`).innerText()), "the office sees the gate code on its place");
  h.expect(/Доступ ·/.test(await tid(`client-property-gate-${HOME}`).innerText()), "the way in says its kind");
  h.expect(/Заметка ·/.test(await tid(`client-property-note-${NOTE}`).innerText()), "the place's note is on its card, its kind said");
  h.expect((await p.locator('[data-testid^="client-property-job-"]').locator("visible=true").count()) >= 2, "the jobs of the places are rows");
  await tid(`client-property-person-${TENANT}`).waitFor({ timeout: 5000 });
  h.expect((await count(`client-property-call-${TENANT}`)) === 1, "a person with a phone — «Позвонить» on the row (#3075)");
  h.expect((await count(`client-property-sms-${TENANT}`)) === 1, "a mobile — «SMS» on the row (#3075)");
  h.expect(/PO Box 4410/.test(await tid("client-billing").innerText()), "the billing address is in «Объекты»");
  h.expect((await count("client-add-property")) === 1, "«Добавить объект» for the office");
  await h.shot("places");

  // C) the same person without a phone: no actions (the state is put for the next load, h.seed — CHECKS §9 №10)
  const state = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  state.db.customers = state.db.customers.map((c) => (c.id === C ? { ...c, people: (c.people ?? []).map((x) => (x.id === TENANT ? { ...x, phones: [] } : x)) } : c));
  await h.seed(DB_KEY, state);
  await h.go(`/client/${C}?tab=places`);
  await tid(`client-property-person-${TENANT}`).waitFor({ timeout: 8000 });
  h.expect((await count(`client-property-call-${TENANT}`)) === 0, "no phone — no «Позвонить»");
  h.expect((await count(`client-property-sms-${TENANT}`)) === 0, "no phone — no «SMS»");

  // D) a client with exactly one place keeps «Объекты»
  const db = await h.db();
  const one = db.customers.find((c) => db.properties.filter((x) => x.customerId === c.id).length === 1 && !c.archivedAt);
  h.expect(!!one, "the demo has a client with one place");
  await h.go(`/client/${one.id}`);
  await tid(`${S}-sections-places`).waitFor({ timeout: 8000 });
};
