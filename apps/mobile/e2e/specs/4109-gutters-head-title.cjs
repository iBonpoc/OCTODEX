/**
 * e2e 4109 — #4095 (founder, #4092: «там должен быть… или адрес, или имя клиента. Если нет ни адреса, ни имени… кнопка привязать к
 * лиду или к клиенту»; spec 33 П45, DS §19а). Every view.
 * - С5 not linked: the button «Привязать» at 390 and 820, «Привязать к лиду или клиенту» where it fits (1280); read aloud whole;
 * - С2 linked to a client's address with only a city: the city (#4083);
 * - С3 the address loses its city too (no street, no city): the client's name — never an empty pin (it was an empty pin before #4095).
 * Finds things by testID; waits on what it checks.
 */
const { skipLength, enableGutters } = require("../gutters.cjs");
const DB_KEY = "octo.db.v5";
const CITY = "Pasadena, CA";

exports.run = async (h) => {
  const p = h.page;
  const desk = h.layout.width >= 1280; // the side panel at 820 leaves the header too narrow for the whole words
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const shows = async (loc, text, what) => {
    const ok = await loc.filter({ hasText: text }).first().waitFor({ timeout: 6000 }).then(() => true, () => false);
    h.expect(ok, `${what} (${JSON.stringify(await loc.allInnerTexts())})`);
  };
  const raw = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k) || "null"), DB_KEY);

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });
  // a client with one property: only the city
  const r0 = await raw();
  const d0 = r0.db;
  const client = d0.customers.find((c) => c.name && d0.properties.filter((q) => q.customerId === c.id).length === 1);
  const place = d0.properties.find((q) => q.customerId === client.id);
  Object.assign(place, { address: "", city: CITY, place: { city: "Pasadena", state: "CA" } });
  delete place.unit;
  await h.seed(DB_KEY, r0);

  // a draft — not linked: the button
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.4;
  await p.mouse.move(b.x + b.width * 0.2, y);
  await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(b.x + b.width * (0.2 + (0.4 * i) / 8), y);
  await p.mouse.up();
  await skipLength(p);
  await tid("draw-to-lead").waitFor({ timeout: 6000 });
  const btn = tid("draw-to-lead").getByRole("button");
  const words = (await btn.innerText()).trim();
  h.expect(desk ? words === "Привязать к лиду или клиенту" : words === "Привязать", `С5 the button's words at ${h.layout.width}: «${words}»`);
  h.expect((await btn.getAttribute("aria-label")) === "Привязать к лиду или клиенту", `С5 read aloud whole («${await btn.getAttribute("aria-label")}»)`);
  await h.shot("not-linked");

  // linked to the client's city-only address: the city
  await btn.click();
  await tid("link-sheet").waitFor({ timeout: 5000 });
  await tid("link-tabs").getByRole("tab").nth(1).click();
  await tid("link-search").locator("input").fill(client.name);
  await tid(`link-client-${client.id}`).waitFor({ timeout: 3000 });
  await tid(`link-client-${client.id}`).getByRole("button").click();
  await shows(tid("draw-place"), CITY, "С2 the header shows the city");
  const mid = new URL(p.url()).searchParams.get("m");
  await p.waitForFunction(([k, id, pid]) => (JSON.parse(localStorage.getItem(k) || "null")?.db?.moduleData?.gutters?.measurements || []).some((m) => m.id === id && m.propertyId === pid), [DB_KEY, mid, place.id], { timeout: 5000 });
  const url = p.url();

  // the address loses its city too: the client's name, not an empty pin
  await h.go("/today"); // the canvas writes its state on leaving
  const r1 = await raw();
  const q = r1.db.properties.find((x) => x.id === place.id);
  Object.assign(q, { address: "", city: "", place: { city: "" } });
  await h.seed(DB_KEY, r1);
  await p.goto(url);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await shows(tid("draw-place"), client.name, "С3 no street, no city: the header names the client");
  // design review #4095 п.6: the name button's words are never empty (the empty pin was a button without words)
  for (const id of ["draw-place", "draw-lead", "draw-to-lead"]) for (const t of await tid(id).allInnerTexts()) h.expect(t.trim().length > 0, `${id}: never empty words`);
  h.expect((await tid("draw-place").innerText()).trim() === client.name, `С3 the name, nothing else («${(await tid("draw-place").innerText()).trim()}»)`);
  await h.shot("client-name");
};
