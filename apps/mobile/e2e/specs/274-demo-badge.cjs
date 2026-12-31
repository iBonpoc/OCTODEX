/**
 * The «Демо» plate (#1183 п.1, DS §13; v2 — a plate under the title, not a strip), every view: in the demo every root screen says that the data is made up and lives on
 * this phone only; a tap goes to sign-in, where the strip is not shown. (In the cloud it is never shown — the unit test
 * test/demoBadge.test.ts holds the rule; the strip reads the store's mode.)
 */
exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  for (const path of ["/today", "/clients", "/leads"]) {
    await h.go(path);
    await vis("demo-badge").waitFor({ timeout: 5000 });
    // DS: a small «Демо» plate under the title; what it means is its button's name (VoiceOver), the tap opens sign-in
    const text = await vis("demo-badge").innerText();
    const name = (await vis("demo-badge").getByRole("button").first().getAttribute("aria-label")) ?? "";
    h.expect(/^Демо$/.test(text.trim()) && /Демо · данные только на этом устройстве/.test(name), `${path}: the plate says it (${text.replace(/\n/g, " ")} | ${name})`);
  }
  // #5562: an inner screen («‹ Откуда») says nothing of it — not the plate, not the dot
  if (h.layout.width === 390) {
    await h.go("/company/schedule");
    await vis("hdr-back").waitFor({ timeout: 5000 });
    h.expect(!(await p.getByTestId("demo-badge").locator("visible=true").count()) && !(await p.getByTestId("demo-dot").locator("visible=true").count()), "an inner screen: no «Демо» beside «‹»");
  }
  await h.go("/today");
  await vis("demo-badge").getByRole("button").first().click();
  await p.waitForURL(/\/auth\/sign-in/, { timeout: 5000 });
  await p.getByTestId("demo-badge").waitFor({ state: "detached", timeout: 5000 });
  h.expect((await p.getByTestId("demo-badge").count()) === 0, "sign-in: no strip");
};
