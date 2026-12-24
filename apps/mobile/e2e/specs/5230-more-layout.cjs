/**
 * e2e 5230 — four layout errors of the «Ещё» section (#5230), every view:
 * - «Компания → Люди»: the status chips do not squeeze a person's phone and email (no word is torn in two);
 * - a phone, the Gutters module on: «Ещё» → «Календарь» has «‹ Ещё» in the header, not the avatar;
 * - 820: the ☰ drawer has the same sections of the modules as the side rail;
 * - the hints of «Модули» and of «Компания → Лиды» wrap whole, nothing is cut.
 * The problems are collected and thrown together, so one run shows all of them.
 */
const { todayKey } = require("../companyTime.cjs");

exports.moduleDemo = "example-off";

const PHONE = "(626) 555-0142";
const EMAIL = "office@example.com";

exports.run = async (h) => {
  const p = h.page;
  const w = h.layout.width;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const bad = [];
  const need = (cond, msg) => { if (!cond) bad.push(msg); };
  // texts under the testID that are cut: a box with hidden overflow that holds more than it shows
  const cut = (id) =>
    tid(id).evaluate((root) =>
      [...root.querySelectorAll('[dir="auto"]')]
        .filter((e) => getComputedStyle(e).overflow === "hidden" && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1))
        .map((e) => e.textContent),
    );

  // 1. the person's card, on the narrowest phones too
  await h.go("/company/contacts");
  await tid("co-contact-add").click();
  await tid("co-contact-edit").waitFor({ timeout: 5000 });
  const inputs = tid("co-contact-edit").locator("input");
  await inputs.nth(0).fill("Person 5230");
  await inputs.nth(2).fill(PHONE);
  await inputs.nth(3).fill(EMAIL);
  const primary = tid("co-contact-edit").getByRole("switch").first();
  if ((await primary.getAttribute("aria-checked")) !== "true") await primary.click();
  await tid("co-contact-save").click();
  await tid("co-contact-edit").waitFor({ state: "hidden", timeout: 5000 });
  const card = p.getByRole("button", { name: "Person 5230" }).locator("visible=true").first();
  await card.waitFor({ timeout: 5000 });
  for (const width of w === 390 ? [375, 390] : [w]) {
    await p.setViewportSize({ width, height: p.viewportSize().height });
    await card.scrollIntoViewIfNeeded();
    const torn = await card.evaluate((root, words) => {
      const out = [];
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        for (const word of words) {
          const at = n.textContent.indexOf(word);
          if (at < 0) continue;
          const range = document.createRange();
          range.setStart(n, at);
          range.setEnd(n, at + word.length);
          if (new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1) out.push(word);
        }
      }
      return out;
    }, [PHONE, EMAIL]);
    need(torn.length === 0, `contacts @${width}: torn in two: ${torn.join(", ")}`);
  }
  await h.shot("contacts");

  // 4a. «Модули»
  await h.go("/company/modules");
  await tid("modules-list").waitFor({ timeout: 8000 });
  await h.shot("modules");
  const cutModules = await cut("modules-list");
  need(cutModules.length === 0, `modules: cut: ${cutModules.join(" | ")}`);

  // 4b. «Компания → Лиды»
  await h.go("/company/leads");
  await tid("intake-entry").waitFor({ timeout: 8000 });
  await tid("intake-entry").scrollIntoViewIfNeeded();
  await h.shot("leads");
  const cutLeads = await cut("intake-entry");
  need(cutLeads.length === 0, `company leads: cut: ${cutLeads.join(" | ")}`);

  if (w < 820) {
    // 2. «Ещё» → «Календарь»
    await h.go("/more");
    await tid("more-plan").click();
    await p.waitForURL(/\/plan\?.*from=more/, { timeout: 5000 });
    await tid("screen-head").waitFor({ timeout: 5000 });
    // the strip stands on today's week before the picture
    await p.getByTestId(`plan-strip-${todayKey()}`).locator("visible=true").first().waitFor({ timeout: 5000 });
    await p.waitForFunction((id) => [...document.querySelectorAll(`[data-testid="${id}"]`)].some((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth; }), `plan-strip-${todayKey()}`);
    await h.shot("calendar");
    // the plates that are on top: the screen of «Ещё» stays mounted under the calendar with its own
    const demos = await p.getByTestId("demo-badge").evaluateAll((els) =>
      els.filter((e) => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }).length);
    need(demos === 1, `calendar from «Ещё»: ${demos} «Демо» plates, not one`);
    const back = await p.getByTestId("back-more").locator("visible=true").count();
    need(back === 1, "calendar from «Ещё»: no «‹ Ещё»");
    need((await p.getByTestId("hdr-avatar").locator("visible=true").count()) === 0, "calendar from «Ещё»: the avatar in the header");
    if (back === 1) {
      await tid("back-more").click();
      await p.waitForURL(/\/more$/, { timeout: 5000 });
    }
  } else if (w === 820) {
    // 3. the drawer and the rail show the same modules' sections
    await h.go("/today");
    const rail = await p.locator('[data-testid^="side-module-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid").slice("side-".length)));
    need(rail.length > 0, "the rail has a module's section");
    await tid("side-toggle").click();
    await tid("menu-drawer").waitFor({ timeout: 5000 });
    const drawer = await tid("menu-drawer").locator('[data-testid^="menu-module-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid").slice("menu-".length)));
    // the picture of the drawer arrived, not on its way in
    await p.waitForFunction(() => {
      const d = document.querySelector('[data-testid="menu-drawer"]');
      if (!d || d.getBoundingClientRect().left !== 0) return false;
      for (let a = d; a; a = a.parentElement) if (Number(getComputedStyle(a).opacity) < 1) return false;
      return true;
    });
    await h.shot("drawer");
    need(drawer.join() === rail.join(), `the drawer's modules [${drawer}] ≠ the rail's [${rail}]`);
    if (drawer.length) {
      await tid(`menu-${drawer[0]}`).click();
      await p.waitForURL(/\/module\/gutters\//, { timeout: 5000 });
    }
  }

  h.expect(bad.length === 0, bad.join("; "));
};
