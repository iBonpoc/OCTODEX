/**
 * e2e 5381 — the editor's state line is read whole (founder 25.12: «Изменена после отправки · сохранено … 1:10 AM» ended in «…»).
 * RU / EN / ES with the phone's bigger text (DS §4.3): nothing of the line is cut and it stays inside the header row. Red before:
 * one line with «…».
 */
const { useFontScale } = require("../fontScale.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  if (h.layout.width >= 820) return; // the wide editor has no state line: its head is the pinned bar
  await useFontScale(p, 1.25);
  await require("../estimateLine.cjs").open(h, "e6");
  await tid("ue-title").waitFor({ timeout: 8000 });
  await tid("ue-title").locator("input, textarea").first().fill("Carpet, railing, bulb, haul-away · 5381");
  await require("../estimateLine.cjs").save(h);
  await p.waitForFunction(() => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.estimates ?? []).find((e) => e.id === "e6")?.status === "draft", null, { timeout: 8000 });
  for (const lang of ["ru", "en", "es"]) {
    await h.seed("octo.lang.v1", lang);
    await require("../estimateLine.cjs").open(h, "e6");
    await tid("demo-badge").waitFor({ timeout: 8000 });
    const cut = await tid("demo-badge").evaluate((el) => {
      const texts = [el, ...el.querySelectorAll("*")].filter((n) => [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()));
      const bar = document.querySelector('[data-testid="screen-title"]').getBoundingClientRect();
      const box = el.getBoundingClientRect();
      const head = document.querySelector('[data-testid="screen-head"]').getBoundingClientRect();
      return { said: el.innerText, over: texts.some((n) => n.clientHeight && (n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1)), top: bar.top, bottom: box.bottom, head: head.bottom, side: texts.every((n) => { const r = n.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth; }) };
    });
    h.expect(cut.side, `${lang}: the state line stays on the screen (${cut.said})`);
    h.expect(!cut.over, `${lang}: the state line is read whole (${cut.said})`);
    h.expect(cut.top >= 0 && cut.bottom <= cut.head + 1, `${lang}: title and state stay inside the header (${Math.round(cut.top)}…${Math.round(cut.bottom)} of ${Math.round(cut.head)})`);
    await h.shot(`state-${lang}`);
  }
};
