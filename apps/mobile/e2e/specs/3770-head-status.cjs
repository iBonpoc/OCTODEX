const { objMore } = require("../objectScreen.cjs");
const { settle } = require("../settle.cjs");
/**
 * #3770 (the founder 03.12, answer to #3774, variant A: «статусы покрасит надо везде . В работах я вообще не увидел статус»):
 * the status under the name (`HeadStatus`) is the status's icon and word in the status's tone (`status[x].text`, as the record's
 * badge in a list) — never the grey `mut`; no plate. On the client, the job (both looks), the estimate and the invoice.
 * The job says its status under the name and not a second time in «Сейчас». By testID; waits on what it checks.
 */
/** `status[x].text` and `mut` per theme (packages/design-tokens) */
const TONE = {
  // #4589 (founder 17.12, #4586): the brighter status tones (iOS system colours); neutral and mut unchanged
  // #4694 (founder 18.12 «статусы ярче»): the words' tones again
  dark: { ok: "rgb(50, 215, 75)", info: "rgb(95, 171, 255)", warn: "rgb(255, 159, 10)", bad: "rgb(255, 129, 122)", neutral: "rgb(185, 188, 196)", mut: "rgb(179, 182, 190)" },
  light: { ok: "rgb(0, 101, 41)", info: "rgb(0, 66, 226)", warn: "rgb(141, 64, 0)", bad: "rgb(177, 0, 17)", neutral: "rgb(62, 65, 71)", mut: "rgb(66, 69, 75)" },
};

exports.run = async (h) => {
  const p = h.page;
  const tone = TONE[h.layout.theme];
  const statusTones = Object.entries(tone).filter(([k]) => k !== "mut").map(([, v]) => v);
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  /** the word's colour and the plate behind the status line */
  const look = (id) =>
    vis(id).evaluate((el) => {
      const word = [...el.querySelectorAll("div[dir], span, div")].find((n) => n.children.length === 0 && n.textContent.trim().length > 1) || el;
      return { text: el.innerText.trim(), color: getComputedStyle(word).color, plate: getComputedStyle(el).backgroundColor };
    });
  const check = async (id, want, where) => {
    await vis(id).waitFor({ timeout: 8000 });
    const s = await look(id);
    h.expect(s.text.length > 0, `${where}: the status has its word`);
    h.expect(statusTones.includes(s.color) && s.color !== tone.mut, `${where}: the status word «${s.text}» is in a status tone, not grey (${s.color})`);
    if (want) h.expect(s.color === tone[want], `${where}: «${s.text}» is ${want} (${s.color}, want ${tone[want]})`);
    h.expect(/rgba\(0, 0, 0, 0\)|transparent/.test(s.plate), `${where}: no plate (${s.plate})`);
  };

  await h.go("/client/c1");
  await check("client-header-status", null, "client");
  await settle(p);
  await h.shot("client");

  // the job: the status under the name (j1 «Запланирована» — neutral), not in «Сейчас»
  await h.go("/job/j1");
  await check("job-head-status", "neutral", "job");
  await vis("job-now").waitFor({ timeout: 8000 });
  h.expect(!/Запланирована/.test(await vis("job-now").innerText()), "job: «Сейчас» does not repeat the status");
  await settle(p);
  await h.shot("job");
  // the job's second look («⋯ → Вид: линия работы») keeps the status under the name — it had none before
  await objMore(p, "job-screen", "job-look-line");
  await check("job-head-status", "neutral", "job, line look");
  await objMore(p, "job-screen", "job-look-line"); // one item: a second press turns the line look off
  // DS §12.13.0 part 2 (#4015 PR 6): the status and one fact of what next — one line under the name, the separator after the status
  const [st, fact] = await Promise.all([vis("job-head-status").boundingBox(), vis("job-screen-subtitle-text").boundingBox()]);
  h.expect(st && fact && Math.abs(st.y - fact.y) <= 2 && fact.x > st.x + st.width, `job: the fact stands right of the status on its line (${JSON.stringify([st, fact])})`);
  // a done job (j4 «Выполнена») — ok
  await h.go("/job/j4");
  await check("job-head-status", "ok", "done job");
  await settle(p);
  await h.shot("job-done");

  // the estimate e2 «Отправлена» (info) and the invoice i1 overdue (bad)
  await h.go("/estimate/e2");
  await check("estimate-head-status", "info", "estimate");
  await settle(p);
  await h.shot("estimate");
  await h.go("/invoice/i1");
  await check("invoice-head-status", "bad", "invoice");
  await settle(p);
  await h.shot("invoice");
};
