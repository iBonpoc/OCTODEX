/**
 * e2e 5381 — the editor's state line stays in its column (review of #5431: the status icon stood over «×» and «Демо» went under «⋯»).
 * ДАНО смета у клиента, изменена после отправки, с правками на телефоне — два самых длинных состояния, RU / EN / ES, телефон
 * КОГДА открыт редактор ТОГДА всё нарисованное в строке состояния (значок и слова) стоит между «×» и «⋯», слово статуса и «изменена
 * после отправки» видны целиком, а часть, которой не хватило места, не нарисована вовсе — не обрубком.
 * Red before: the icon began left of the «×» button's right edge.
 */
const DB = "octo.db.v5";
const PHONE = /на телефоне|on this phone|en el teléfono/;

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  if (h.layout.width >= 820) return; // the wide editor has no state line: its head is the pinned bar
  const type = async (what) => {
    await tid("ue-title").waitFor({ timeout: 8000 });
    await tid("ue-title").locator("input, textarea").first().fill(what);
    await p.waitForFunction((re) => new RegExp(re).test([...document.querySelectorAll('[data-testid="screen-head"]')].find((x) => x.offsetParent)?.textContent ?? ""), PHONE.source, { timeout: 5000 });
  };
  const look = () =>
    tid("demo-badge").evaluate((box) => {
      const head = [...document.querySelectorAll('[data-testid="screen-head"]')].find((x) => x.offsetParent);
      const b = box.getBoundingClientRect();
      const mid = (b.left + b.right) / 2;
      const buttons = [...head.querySelectorAll('[role="button"], button')].filter((n) => !box.contains(n) && n !== box && n.getClientRects().length).map((n) => n.getBoundingClientRect());
      const left = Math.max(0, ...buttons.filter((r) => r.right <= mid).map((r) => r.right));
      const right = Math.min(window.innerWidth, ...buttons.filter((r) => r.left >= mid).map((r) => r.left));
      // what is drawn: on the box's one line (a part with no room is on a line below it, cut away)
      const drawn = [...box.querySelectorAll("*")].filter((n) => n.tagName === "svg" || [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())).map((n) => ({ n, r: n.getBoundingClientRect() })).filter((x) => x.r.height > 0 && x.r.top < b.bottom - 2);
      return {
        left, right, box: [Math.round(b.left), Math.round(b.right), Math.round(b.height)], head: Math.round(head.getBoundingClientRect().height),
        out: drawn.filter((x) => x.r.left < left - 0.5 || x.r.right > right + 0.5).map((x) => `${x.n.tagName === "svg" ? "icon" : x.n.textContent} ${Math.round(x.r.left)}…${Math.round(x.r.right)}`),
        cut: drawn.filter((x) => x.n.tagName !== "svg" && x.n.clientWidth > 0 && x.n.scrollWidth > x.n.clientWidth + 1).map((x) => x.n.textContent),
        icon: drawn.some((x) => x.n.tagName === "svg"),
        said: drawn.filter((x) => x.n.tagName !== "svg").map((x) => x.n.textContent).join(""),
        label: box.getAttribute("aria-label") ?? box.querySelector("[aria-label]")?.getAttribute("aria-label") ?? "",
      };
    });
  const check = async (lang, name, must) => {
    const s = await look();
    h.expect(s.out.length === 0 && s.box[0] >= s.left - 0.5 && s.box[1] <= s.right + 0.5, `${lang} ${name}: the state line is between «×» and «⋯» (${Math.round(s.left)}…${Math.round(s.right)}; the line ${s.box[0]}…${s.box[1]}; out: ${s.out.join(", ") || "—"})`);
    h.expect(s.icon && must.every((re) => re.test(s.said)) && !s.cut.some((x) => must.slice(0, 1).some((re) => re.test(x))) && s.cut.every((x) => x.replace(/[\s·]/g, "").length >= 4), `${lang} ${name}: the icon and the words that must be read are drawn whole, a cut part is no stub («${s.said}»; col ${Math.round(s.left)}…${Math.round(s.right)} line ${s.box}; cut: ${s.cut.join(", ") || "—"})`);
    h.expect(must.every((re) => re.test(s.label)) && PHONE.test(s.label), `${lang} ${name}: a screen reader hears the whole line (${s.label})`);
    return s;
  };
  const heights = new Set();
  for (const lang of ["ru", "en", "es"]) {
    await h.seed("octo.lang.v1", lang);
    // «Отправлена · изменена после отправки · на телефоне»: at the client, saved after it went, edits on the phone
    await h.go("/estimate/e6");
    // (the edits of the language before are not this one's: no «изменена на другом устройстве»)
    const raw = await p.evaluate((k) => { localStorage.removeItem("octo.drafts.v1.demo"); return JSON.parse(localStorage.getItem(k)); }, DB);
    const e6 = raw.db.estimates.find((e) => e.id === "e6");
    const now = new Date().toISOString();
    raw.db.estimates = raw.db.estimates.map((e) => (e.id === "e6" ? { ...e, status: "sent", sentAt: e6.sentAt ?? e6.lastSentAt ?? new Date(Date.now() - 3600e3).toISOString(), savedAt: now, doc: { ...e.doc, savedAt: now } } : e));
    await h.seed(DB, raw);
    await h.go("/estimate/new?id=e6");
    await type(`Sent ${lang}`);
    const sent = await check(lang, "sent, changed after sending", [/Отправлена · изменена после отправки|Sent · changed after sending|Enviad[oa] · /i]);
    // (room for a readable piece of the next part — it is drawn, cut with «…»: the English line is the short one)
    if (lang === "en") h.expect(/on this/.test(sent.said), `en: the part that has room is drawn («${sent.said}»)`);
    heights.add(sent.head);
    await h.shot(`sent-${lang}`);
    // «Изменена после отправки · на телефоне»: taken back to a draft by «Готово», then edited again
    await tid("ue-save").click();
    await p.waitForFunction(() => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.estimates ?? []).find((e) => e.id === "e6")?.status === "draft", null, { timeout: 8000 });
    await h.go("/estimate/new?id=e6");
    await type(`Draft ${lang}`);
    const draft = await check(lang, "a draft changed after sending", [/Изменена после отправки|Changed after sending|Cambiad[oa] tras el envío/i, PHONE]);
    heights.add(draft.head);
    await h.shot(`draft-${lang}`);
  }
  h.expect(heights.size === 1, `the header is as high whatever the state says (${[...heights].join(", ")})`);
};
