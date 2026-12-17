/**
 * #4529 (crm review #4498): the first estimate of a new lead moves it to «На связи» (`replied`) — the lead talked to is no longer
 * «Новый» in the list, the tab's count and the reports. Both sides of the handoff S5 → lead: the estimate saved from the lead, and
 * the lead after it — status, one history line «new → replied» with who, the first reply set; the lead's step is the estimate
 * («Отправить смету»), and its row in «Лиды» has no «Нет следующего шага». The server does the same (db T713–T726).
 * (A drawn Gutters measurement: unit:leadWork — the canvas is not driven here.)
 */
const { objSection } = require("../objectScreen.cjs");

exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  // «＋ Позиция» settles in the builder's first frames (#4455, CHECKS §9 №11): press it once it stood still for 10 frames
  const addStands = () => p.waitForFunction(() => new Promise((r) => {
    let prev = null;
    let still = 0;
    const f = () => {
      const b = [...document.querySelectorAll('[data-testid="est-add-new"]')].map((e) => e.getBoundingClientRect()).find((x) => x.height > 0);
      const k = b ? `${b.x},${b.y},${b.width},${b.height}` : null;
      still = k && k === prev ? still + 1 : 0;
      prev = k;
      still >= 10 ? r(true) : requestAnimationFrame(f);
    };
    f();
  }), null, { timeout: 8000 });

  await h.go("/today");
  const db0 = await h.db();
  const lead = db0.leads.find((l) => l.status === "new" && !l.snoozedUntil && !db0.estimates.some((e) => e.leadId === l.id));
  h.expect(!!lead, "a new lead without an estimate in the demo");
  h.expect(!db0.activities.some((a) => a.subjectId === lead.id && a.kind === "status"), "no status line on it yet");

  // before: a new lead, «Ответить» first
  await h.go(`/lead/${lead.id}`);
  await tid("lead-screen").waitFor({ timeout: 8000 });

  // a draft from the lead («Готово», not sent)
  await objSection(p, "lead-screen", "estimates");
  await tid("lead-new-estimate").click();
  await p.waitForURL(/\/estimate\/new/, { timeout: 8000 });
  await addStands();
  await line.addCustom(h, "Downspout repair", "240");
  await line.save(h);
  await p.waitForFunction((id) => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db.estimates.some((e) => e.leadId === id && e.status === "draft"), lead.id, { timeout: 8000 });

  // after: «На связи», the first reply, one history line «new → replied» by me, made by the estimate
  const db1 = await h.db();
  const l1 = db1.leads.find((l) => l.id === lead.id);
  h.expect(l1.status === "replied", `the lead is «replied» now: ${l1.status}`);
  h.expect(!!l1.firstResponseAt, "the first reply is set");
  const lines = db1.activities.filter((a) => a.subjectId === lead.id && a.kind === "status");
  h.expect(lines.length === 1 && lines[0].meta?.from === "new" && lines[0].meta?.to === "replied" && lines[0].meta?.via === "estimate" && lines[0].actorId === db1.me,
    `one history line «new → replied» by me: ${JSON.stringify(lines)}`);

  // the lead's step is the estimate, not «Ответить»
  await h.go(`/lead/${lead.id}`);
  await tid("lead-next-send").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("lead-next-reply").locator("visible=true").count()) === 0, "no «Ответить» on a lead we already made an estimate for");
  await h.shot("lead-work-started");

  // «Лиды»: its row has no «Нет следующего шага»
  await h.go("/leads");
  const row = tid(`lead-row-${lead.id}`);
  await row.waitFor({ timeout: 8000 });
  const text = await row.innerText();
  h.expect(!/Нет следующего шага/.test(text), `the row has no «Нет следующего шага»: ${text}`);
};
