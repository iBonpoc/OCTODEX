/**
 * e2e 5644 — «Числа в кружке рядом со словом» (#5644, founder 01.01, DS А1п). Every view:
 * - the tabs of a lead, a client and a job: «История» is the last one; a number is a circle 18 high on the word's line,
 *   «Обзор» has none and there is no «0»;
 * - the filter chips of «Лиды» and «Клиенты»: the same circle beside the word, the radio is named «слово N».
 */
/** what each tab / chip of the row shows: its words, the number's circle (height) and whether the two share a line */
const look = (loc) =>
  loc.evaluateAll((els) =>
    els.map((el) => {
      const leaves = [...el.querySelectorAll("*")].filter((n) => !n.children.length && n.textContent.trim());
      const num = leaves.find((n) => /^\d+\+?$/.test(n.textContent.trim()));
      const word = leaves.find((n) => n !== num);
      const mid = (n) => { const b = n.getBoundingClientRect(); return b.top + b.height / 2; };
      return {
        id: el.getAttribute("data-testid"),
        name: el.getAttribute("aria-label"),
        word: word?.textContent.trim() ?? "",
        n: num?.textContent.trim() ?? null,
        h: num ? Math.round(num.parentElement.getBoundingClientRect().height) : null,
        line: num && word ? Math.abs(mid(num) - mid(word)) <= 3 : true,
      };
    }),
  );

const circles = (h, where, items) => {
  for (const it of items) {
    h.expect(it.n !== "0", `${where}: no «0» on «${it.word}»`);
    if (it.n === null) continue;
    h.expect(it.h === 18, `${where}: the circle of «${it.word}» is 18 high (${it.h})`);
    h.expect(it.line, `${where}: «${it.word}» and its number are on one line`);
  }
};

exports.run = async (h) => {
  const p = h.page;
  await h.go("/today");
  await h.seed("octo.role.v1", "director");
  await h.go("/today");
  await p.waitForFunction(() => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.leads ?? []).length > 0, null, { timeout: 8000 });
  const db = await h.db();
  const lead = db.leads.find((l) => db.estimates.some((e) => e.leadId === l.id));
  const client = db.customers.find((c) => db.jobs.some((j) => j.customerId === c.id));
  const job = db.jobs.find((j) => db.visits.some((v) => v.jobId === j.id));
  h.expect(lead && client && job, "the demo has a lead with an estimate, a client with a job, a job with a visit");

  for (const [where, route] of [["lead", `/lead/${lead.id}`], ["client", `/client/${client.id}`], ["job", `/job/${job.id}`]]) {
    await h.go(route);
    const tabs = p.locator('[data-testid$="-sections"]').locator("visible=true").first();
    await tabs.waitFor({ timeout: 10000 });
    const items = await look(tabs.getByRole("tab"));
    h.expect(items.length >= 3, `${where}: tabs are there (${items.length})`);
    h.expect(/-history$|-log$/.test(items[items.length - 1].id), `${where}: «История» is last (${items.map((x) => x.word).join()})`);
    h.expect(items[0].n === null, `${where}: no number on «Обзор»`);
    h.expect(items.some((x) => x.n !== null), `${where}: some tab says how many are inside`);
    circles(h, where, items);
    // the row says it has more: the last tab is on the screen, or some word or number runs under the fade at the edge (#5644)
    const hint = await tabs.getByRole("tab").evaluateAll((els) => {
      const inside = els.map((el) => {
        const r = [...el.querySelectorAll("*")].filter((n) => !n.children.length && n.textContent.trim()).map((n) => n.getBoundingClientRect());
        return { left: Math.min(...r.map((x) => x.left)), right: Math.max(...r.map((x) => x.right)) };
      });
      const mark = innerWidth - 16;
      return els[els.length - 1].getBoundingClientRect().right <= innerWidth + 0.5 || inside.some((w) => w.left < mark && w.right > mark);
    });
    h.expect(hint, `${where}: the row does not end in a clean edge`);
    await h.shot(`${where}-tabs`);
  }

  for (const list of ["leads", "clients"]) {
    await h.go(`/${list}`);
    const strip = p.getByTestId(`${list}-chips`).locator("visible=true").first();
    await strip.waitFor({ timeout: 10000 });
    const items = await look(strip.getByRole("radio"));
    h.expect(items[0].n !== null, `${list}: «Все» says how many`);
    h.expect(items[0].name === `${items[0].word} ${items[0].n}`, `${list}: the chip is named «слово N» (${items[0].name})`);
    circles(h, list, items);
    await h.shot(`${list}-chips`);
  }
};
