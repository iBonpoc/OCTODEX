/**
 * e2e 5105 (review of the client card, 23.12): every view.
 * A) «⌄»: the gate code whole on its own line, the way-in note under it (director and tech), the spouse's phone whole;
 *    the «⌄» is read «Contacts and addresses»; B) the money card says «Total $…» for a job with no estimate (RU, ES too);
 * C) the card opens the job (David Kim: one tap), «To pay» names it;
 * D) «Маршрут» with two addresses: the nearest visit's one; none — asks which.
 */
const DB_KEY = "octo.db.v5";
const C = "c5105r";
const HOME = "p5105r-a";
const RENT = "p5105r-b";
const SPOUSE = "pp-5105r-2";

function withClient(raw, now, visit) {
  const db = raw.db;
  const day = 86400000;
  db.customers = db.customers.filter((c) => c.id !== C);
  db.properties = db.properties.filter((p) => p.customerId !== C);
  db.visits = db.visits.filter((v) => v.id !== "v5105r");
  db.jobs = db.jobs.filter((j) => j.customerId !== C);
  db.customers.push({
    id: C, number: "CLT-5105", name: "T5105 Review", phone: "(626) 555-0142", sourceId: "src-referral", status: "active", balanceCents: 0,
    people: [
      { id: "pp-5105r-1", name: "T5105 Review", role: "main", language: "en", phones: [{ number: "(626) 555-0142", label: "mobile", primary: true }], emails: [] },
      { id: SPOUSE, name: "Thomas Alexander Review", role: "spouse", language: "en", phones: [{ number: "(626) 555-0144", label: "mobile", primary: true }], emails: [] },
    ],
  });
  db.properties.push(
    { id: HOME, customerId: C, address: "742 Fairview Ave", city: "Arcadia, CA 91007", label: "Home", accessNotes: "Friendly dog in the yard, call 30 minutes ahead.", gateCode: "48210937" },
    { id: RENT, customerId: C, address: "1815 S Myrtle Ave", city: "Monrovia, CA 91016", label: "Rental", gateCode: "4821" },
  );
  db.jobs.push({ id: "j5105r", number: "JOB-5105", customerId: C, propertyId: RENT, jobTypeId: "jt-repair", title: "Drywall in the rental", status: "scheduled", amountCents: 42000 });
  if (visit) db.visits.push({ id: "v5105r", jobId: "j5105r", techId: "m-alex", assigneeIds: ["m-alex"], start: new Date(now + day).toISOString(), durationMin: 120, step: "scheduled", scope: [], checklist: [], photos: [], amountDueCents: 0 });
  return raw;
}

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();
  // no text inside is cut with «…»
  const cut = (id) => tid(id).evaluate((root) => [root, ...root.querySelectorAll("*")].filter((e) => getComputedStyle(e).textOverflow === "ellipsis" && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)).map((e) => e.textContent));
  const seed = async (visit) => {
    const now = await p.evaluate(() => Date.now());
    const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
    await h.seed(DB_KEY, withClient(raw, now, visit));
  };
  const spyOpen = () => p.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; }; });
  const opened = () => p.evaluate(() => decodeURIComponent((window.__opened || []).join(" ")));
  // the «Маршрут» of the phone's bar, or of the person's row from 820
  const route = async () => {
    await spyOpen();
    await tid((await count("client-contact-map")) ? "client-contact-map" : "client-contact-route").click();
  };

  await h.go("/");
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db, DB_KEY, { timeout: 8000 });
  await seed(true);

  // A) the director's «⌄»
  await h.go(`/client/${C}`);
  await tid("client-header-toggle").waitFor({ timeout: 8000 });
  const said = await tid("client-header-toggle").getAttribute("aria-label");
  h.expect(said === "Контакты и адреса", `«⌄» says what it opens: ${said}`);
  await tid("client-header-toggle").click();
  await tid("client-addresses").waitFor({ timeout: 5000 });
  const places = await tid("client-addresses").innerText();
  h.expect(/48210937/.test(places) && /4821(?!0)/.test(places), `both gate codes: ${places}`);
  h.expect(/Friendly dog in the yard, call 30 minutes ahead\./.test(places), `the way-in note: ${places}`);
  h.expect((await cut(`client-address-${HOME}`)).length === 0, `nothing cut in the address row: ${await cut(`client-address-${HOME}`)}`);
  const people = await tid("client-people").innerText();
  h.expect(people.includes("(626) 555-0144"), `the spouse's phone: ${people}`);
  h.expect((await cut(`client-person-${SPOUSE}`)).every((t) => !t.includes("555")), `the spouse's phone whole: ${await cut(`client-person-${SPOUSE}`)}`);
  await h.shot("panel");

  // D) a visit ahead at «Rental»: «Маршрут» takes its address
  await require("../objectScreen.cjs").closeClientInfo(p);
  await route();
  h.expect(/1815 S Myrtle Ave/.test(await opened()), `the route to the nearest visit: ${await opened()}`);

  // D) no visit ahead: it asks which
  await seed(false);
  await h.go(`/client/${C}`);
  await tid("client-sum").or(tid("client-header-toggle")).first().waitFor({ timeout: 8000 });
  await route();
  await tid("client-route-pick").waitFor({ timeout: 5000 });
  h.expect((await opened()) === "", `nothing opened before the choice: ${await opened()}`);
  await h.shot("ask");
  await tid(`client-route-pick-${HOME}`).click();
  h.expect(/742 Fairview Ave/.test(await opened()), `the chosen one: ${await opened()}`);

  // A) the tech: the same note; the code by his rights
  await seed(true);
  await h.seed("octo.role.v1", "tech");
  await h.go(`/client/${C}`);
  await tid("client-header-toggle").click();
  await tid("client-addresses").waitFor({ timeout: 5000 });
  const his = await tid("client-addresses").innerText();
  h.expect(/Friendly dog/.test(his), `the tech reads the note: ${his}`);
  h.expect(!/48210937/.test(his), `no code of a place with no visit of his: ${his}`);
  h.expect((await cut(`client-address-${HOME}`)).length === 0, "nothing cut for the tech");
  await h.seed("octo.role.v1", "director");

  // B) a job with no estimate: «Сумма $420»
  for (const [lang, word] of [["ru", /Сумма \$420/], ["es", /Total \$420/], ["en", /Total \$420/]]) {
    await h.seed("octo.lang.v1", lang);
    await h.go("/client/c3");
    await tid("client-sum").waitFor({ timeout: 8000 });
    const sum = await tid("client-sum").innerText();
    h.expect(word.test(sum), `${lang}: ${sum}`);
    await h.shot(`sum-${lang}`);
  }
  await h.seed("octo.lang.v1", "ru");

  // C) David Kim: «К оплате» names the job, one tap into it
  await h.go("/client/c2");
  await tid("client-sum").waitFor({ timeout: 8000 });
  h.expect(/Kitchen faucet \+ garbage disposal · к оплате/.test(await tid("client-sum").innerText()), `the job is named: ${await tid("client-sum").innerText()}`);
  await h.shot("due");
  await tid("client-sum-open").click();
  await tid("job-screen").waitFor({ timeout: 8000 });
  h.expect(/\/job\/j2/.test(p.url()), p.url());
};
