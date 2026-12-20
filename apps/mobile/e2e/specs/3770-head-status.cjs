const { objMore, objHead } = require("../objectScreen.cjs");
const { settle } = require("../settle.cjs");
/**
 * #3770 (the founder 03.12, answer to #3774, variant A: «статусы покрасит надо везде . В работах я вообще не увидел статус»):
 * the head's status (`HeadStatus`; #4822: in the kind line over the name) is the status's icon and word in the status's tone
 * (`status[x].text`, as the record's badge in a list) — never the grey `mut`; no plate. #4822 (design review): the `neutral` word is
 * `ink` semibold — beside the grey «Работа · JOB-0002» a grey word read as one grey line. On the client, the job (both looks), the
 * estimate and the invoice. The job says its status once, not a second time in «Сейчас». By testID; waits on what it checks.
 */
/** `status[x].text` and `mut` per theme (packages/design-tokens) */
const TONE = {
  // #4589 (founder 17.12, #4586): the brighter status tones (iOS system colours); neutral and mut unchanged
  // #4694 (founder 18.12 «статусы ярче»): the words' tones again
  // #4822: the neutral WORD is `ink` (its icon keeps `status.neutral`)
  dark: { ok: "rgb(50, 215, 75)", info: "rgb(95, 171, 255)", warn: "rgb(255, 159, 10)", bad: "rgb(255, 129, 122)", neutral: "rgb(238, 239, 241)", mut: "rgb(179, 182, 190)" },
  light: { ok: "rgb(0, 101, 41)", info: "rgb(0, 66, 226)", warn: "rgb(141, 64, 0)", bad: "rgb(177, 0, 17)", neutral: "rgb(23, 24, 27)", mut: "rgb(66, 69, 75)" },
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

  // the job: the status in the kind line (j1 «Запланирована» — neutral), not in «Сейчас»
  await h.go("/job/j1");
  await check("job-head-status", "neutral", "job");
  await vis("job-now").waitFor({ timeout: 8000 });
  h.expect(!/Запланирована/.test(await vis("job-now").innerText()), "job: «Сейчас» does not repeat the status");
  await settle(p);
  await h.shot("job");
  // the job's second look («⋯ → Вид: линия работы») keeps the head's status — it had none before
  await objMore(p, "job-screen", "job-look-line");
  await check("job-head-status", "neutral", "job, line look");
  await objMore(p, "job-screen", "job-look-line"); // one item: a second press turns the line look off
  // DS §12.13.0 part 2 (#4015 PR 6; #4822): «Работа · JOB-… · ◷ Запланирована» over the name, the one fact of what next under it
  const hd = await objHead(p, "job-screen", "job-head");
  h.expect(hd.row && hd.sep && hd.above && !hd.statusUnder, `job: the status after «·» in the kind line over the name (${JSON.stringify(hd)})`);
  h.expect(!!hd.fact && hd.factUnder && !/Запланирована/.test(hd.fact), `job: the fact under the name, without the status (${JSON.stringify(hd)})`);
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
