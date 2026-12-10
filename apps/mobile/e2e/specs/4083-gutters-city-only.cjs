/**
 * e2e 4083 — #2325 (аудит №2, 20.11.2026): у клиента, у которого вместо улицы указан только город, шапка холста Gutters была
 * пустой — одна булавка без текста. Every view.
 * - a client's only property loses its street (the city stays: «Pasadena, CA»);
 * - a draft → «Привязать» → «Клиенты»: the client's row names its place by the city;
 * - linked: the canvas header (`draw-place`) shows «Pasadena, CA», the toast too; the store has the property.
 * Finds things by testID; waits on what it checks.
 */
const { skipLength, enableGutters } = require("../gutters.cjs");
const DB_KEY = "octo.db.v5";
const CITY = "Pasadena, CA";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  // waits on what it checks (no fixed sleeps): the element with that text, or the stored measurement
  const shows = async (loc, text, what) => {
    const ok = await loc.filter({ hasText: text }).first().waitFor({ timeout: 6000 }).then(() => true, () => false);
    h.expect(ok, `${what} (${JSON.stringify(await loc.allInnerTexts())})`);
  };
  const raw = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k) || "null"), DB_KEY);

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });
  // the client with one property: no street, only the city (seeded for the next load, CHECKS §9 №10)
  const r0 = await raw();
  const d0 = r0.db;
  const client = d0.customers.find((c) => d0.properties.filter((q) => q.customerId === c.id).length === 1);
  const place = d0.properties.find((q) => q.customerId === client.id);
  Object.assign(place, { address: "", city: CITY, place: { city: "Pasadena", state: "CA" } });
  delete place.unit;
  await h.seed(DB_KEY, r0);

  // a draft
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
  const mid = new URL(p.url()).searchParams.get("m");

  // «Привязать» → «Клиенты»: the client's place is named by its city
  await tid("draw-to-lead").getByRole("button").click();
  await tid("link-sheet").waitFor({ timeout: 5000 });
  await tid("link-tabs").getByRole("tab").nth(1).click();
  await tid("link-search").locator("input").fill(client.name);
  await tid(`link-client-${client.id}`).waitFor({ timeout: 3000 });
  await shows(tid(`link-client-${client.id}`), CITY, "the client's row names the place by its city");
  await h.shot("link-client");
  await tid(`link-client-${client.id}`).getByRole("button").click();

  // the canvas header: the city, never an empty pin
  await shows(tid("draw-place"), CITY, "the canvas header shows the city");
  await shows(tid("toast-text"), `${client.name} · ${CITY}`, "the toast names the place by its city");
  const stored = await p.waitForFunction(([k, id, pid]) => (JSON.parse(localStorage.getItem(k) || "null")?.db?.moduleData?.gutters?.measurements || []).some((m) => m.id === id && m.propertyId === pid), [DB_KEY, mid, place.id], { timeout: 5000 }).then(() => true, () => false);
  h.expect(stored, "the store: the client's property");
  await h.shot("header");
};
