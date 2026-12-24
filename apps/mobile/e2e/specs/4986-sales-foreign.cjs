/**
 * e2e 4986 — #4986 PR-3 (founder 20.12, #2116/#2121): a salesman sees another person's estimate and job without money and does not
 * change, send or sign them. The cloud marks such records `moneyHidden` (#5004); the demo gets the marks by hand: e6 (a sent estimate
 * with a deposit) and j3 (a job with its own lines). Their sums read «—» (never $0), no «Отправить / Напомнить», «Изменить», PDF,
 * deposit or signature; the job's lines have no «＋ Позиция»; the estimates list shows «—»; the salesman's own estimate keeps its sum.
 */
const DB_KEY = "octo.db.v5";
exports.run = async (h) => {
  const p = h.page;
  await h.go("/estimates");
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  const e6 = raw.db.estimates.find((x) => x.id === "e6");
  h.expect(!!e6 && raw.db.jobs.some((j) => j.id === "j3"), "the demo has e6 and j3");
  // as the cloud gives them (#5004): the sums of another person's deal are not there (0)
  const zero = (l) => ({ ...l, unitPriceCents: 0, totalCents: 0 });
  raw.db.estimates = raw.db.estimates.map((x) =>
    x.id === "e6"
      ? { ...x, moneyHidden: true, totalCents: 0, depositCents: 0, doc: x.doc ? { ...x.doc, options: x.doc.options.map((o) => ({ ...o, lines: o.lines.map(zero) })) } : x.doc }
      : x,
  );
  raw.db.jobs = raw.db.jobs.map((j) => (j.id === "j3" ? { ...j, moneyHidden: true, amountCents: 0 } : j));
  raw.db.jobLines = (raw.db.jobLines ?? []).map((l) => (l.jobId === "j3" ? zero(l) : l));
  // the visit of that job is under way (the client signs next); lead l3 is another salesman's (#4994)
  raw.db.visits = raw.db.visits.map((v) => (v.id === "v3" ? { ...v, step: "working" } : v));
  const ownLead = raw.db.leads.find((l) => l.id !== "l3" && !l.archivedAt && !["won", "lost", "declined"].includes(l.status))?.id;
  h.expect(!!ownLead, "the demo has another open lead");
  raw.db.leads = raw.db.leads.map((l) => (l.id === "l3" ? { ...l, assigneeId: "m-ivan", createdBy: "m-ivan" } : l.id === ownLead ? { ...l, assigneeId: raw.db.me } : l));
  await h.seed(DB_KEY, raw);
  await h.seed("octo.role.v1", "sales");

  // the estimate: «—», the note why, no step or action that changes, sends, signs or prints it
  await h.go("/estimate/e6");
  const note = p.getByTestId("est-foreign").locator("visible=true").first();
  await note.waitFor({ timeout: 8000 });
  h.expect(/другого продавца/.test(await note.innerText()), "the note: another salesperson's deal, sums hidden, who may change it");
  const body = await p.locator("body").innerText();
  h.expect(!/\$\d/.test(body), "no sum at all on another person's estimate — never $0");
  for (const id of ["est-send", "est-act-edit", "est-act-pdf", "est-act-client", "onsite-sign", "est-deposit-method", "est-countersign-main"])
    h.expect((await p.getByTestId(id).locator("visible=true").count()) === 0, `no ${id} on another person's estimate`);
  await h.shot("estimate");

  // the job: its lines without prices, no «＋ Позиция»
  await h.go("/job/j3");
  await p.getByTestId("job-screen").locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("job-lines-add").locator("visible=true").count()) === 0, "no «＋ Позиция» on another person's job");
  h.expect(!/\$\d/.test(await p.locator("body").innerText()), "no sum on another person's job");
  h.expect((await p.getByTestId("job-foreign").locator("visible=true").count()) === 1, "the job says why: another salesperson's deal");
  h.expect((await p.getByRole("tab", { name: "Счета", exact: true }).locator("visible=true").count()) === 0, "no «Счета» tab on another person's job (never «К оплате $0»)");
  await h.shot("job");

  // the visit of another person's job: no «Завершить» / signature (the store would refuse it) — the note says who takes it
  await h.go("/visit/v3");
  await p.getByTestId("visit-foreign").locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("visit-main-finish").locator("visible=true").count()) === 0, "no «Завершить» on another person's visit");
  h.expect((await p.getByTestId("visit-signature").locator("visible=true").count()) === 0, "no signature pad there");
  await h.shot("visit");

  // #4994: another salesman's lead — «Что нужно» has no budget field
  await h.go("/lead/l3");
  await p.getByTestId("lead-request-row").locator("visible=true").first().click();
  await p.getByTestId("lead-when-field-button").locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("lead-budget").locator("visible=true").count()) === 0, "no budget field on another salesman's lead");
  // the other way round: his own lead (assigned to him) keeps the field — the check above is not blind
  await h.go(`/lead/${ownLead}`);
  await p.getByTestId("lead-request-row").locator("visible=true").first().click();
  await p.getByTestId("lead-budget").locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect(true, "his own lead: the budget field is there");

  // the list: e6 reads «Скрыта» (design review: a word, not a bare «—»); an estimate of his own keeps its sum
  await h.go("/estimates");
  const row = p.getByTestId("est-row-e6").locator("visible=true").first();
  await row.waitFor({ timeout: 8000 });
  const txt = await row.innerText();
  h.expect(/Скрыта/.test(txt) && !/\$/.test(txt), `the list row of e6: «Скрыта», no $ (${txt.replace(/\s+/g, " ")})`);
  const other = p.locator('[data-testid^="est-row-"]:visible').filter({ hasText: "$" });
  h.expect((await other.count()) > 0, "his own estimates keep their sums");
  await h.shot("list");
};
