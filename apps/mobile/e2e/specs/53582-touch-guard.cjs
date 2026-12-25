/**
 * e2e 53582 (#5358) — the guard: no screen holds `touch-action: none` on a WIDE element inside a scroll — a finger that starts on it cannot
 * scroll the page (the phone's browser; a mouse and a wheel do not see it, so no other spec did). The usual way in: a
 * `GestureDetector` of react-native-gesture-handler, whose web default is `none` — say `touchAction` in the gesture's config
 * (`@/ui/dragTouch` `webTouch`). The exceptions are named below, each a place where the finger's movement IS the thing's.
 */
exports.moduleDemo = "on";
/** testIDs (their start) whose own finger movement is the point: a drawing's canvas, a signature, the tape */
const EXCEPT = ["draw-surface", "draw-grip", "plan-handle", "signature-pad", "sig-full", "tape"];
/** narrower than this, a thumb scrolls beside it (a handle «≡», a grip) */
const WIDE = 60;

exports.run = async (h) => {
  const p = h.page;
  await h.go("/today");
  const db = await h.db();
  const g = db.moduleData?.gutters ?? {};
  const id = (list, ok = () => true) => (list ?? []).find(ok)?.id;
  const draft = id(db.estimates, (e) => e.status === "draft");
  const routes = [
    "/today", "/triage", "/more", "/leads", "/messages", "/plan", "/visits", "/clients", "/inbox", "/notifications", "/search", "/help",
    "/jobs", "/job/new", "/job/schedule", `/job/${id(db.jobs)}`,
    "/estimates", "/estimate/new?customerId=c2&propertyId=p2", `/estimate/new?id=${draft}`, `/estimate/${id(db.estimates)}`, "/estimate/templates",
    "/invoice", `/invoice/${id(db.invoices)}`, "/payments", "/money", "/finance", "/reports", "/calls", "/tasks", "/team",
    "/lead/new", `/lead/${id(db.leads)}`, `/visit/${id(db.visits)}`, `/client/${id(db.customers)}`, `/client/edit?id=${id(db.customers)}`,
    `/client/files/${id(db.customers)}`, "/client/import", "/client/imports", `/property/${id(db.properties)}`,
    "/catalog", `/catalog/${id(db.catalog)}`, "/suppliers", `/suppliers/${id(db.suppliers)}`, "/purchase-orders", "/expense/new",
    "/company", "/company/profile", "/company/documents", "/company/contacts", "/company/modules", "/company/modules/gutters",
    "/company/checklists", "/company/leads", "/company/payments", "/company/intake", "/company/schedule",
    "/settings", "/settings/profile", "/settings/delete-account", "/settings/design-system",
    ...["base", "spacing", "motion", "buttons", "selectors", "windows", "notices", "choice", "fields", "rows", "haptics", "brand", "icons", "parts"].map((s) => `/settings/design-system/${s}`),
    "/module/gutters/list", "/module/gutters/view?m=gm-demo-1", "/module/gutters/prices",
  ].filter((r) => !r.includes("undefined"));
  h.expect(!!g.measurements && routes.length > 60, `the routes are there (${routes.length})`);

  /** the wide «none» elements that stand inside a scroll, on what is seen now */
  const held = () => p.evaluate(({ EXCEPT, WIDE }) => {
    const scrolls = (e) => /auto|scroll/.test(getComputedStyle(e).overflowY + getComputedStyle(e).overflowX);
    return [...document.querySelectorAll("*")]
      .filter((e) => getComputedStyle(e).touchAction === "none" && e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > WIDE)
      .filter((e) => {
        for (let x = e; x && x !== document.body; x = x.parentElement) if (scrolls(x)) return true;
        return false;
      })
      .filter((e) => {
        for (let x = e; x; x = x.parentElement) if (EXCEPT.some((s) => (x.getAttribute("data-testid") || "").startsWith(s))) return false;
        return !EXCEPT.some((s) => e.querySelector(`[data-testid^="${s}"]`));
      })
      .map((e) => `${e.getAttribute("data-testid") || e.closest("[data-testid]")?.getAttribute("data-testid") || e.tagName} ${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}`)
      .slice(0, 4);
  }, { EXCEPT, WIDE });

  const bad = [];
  for (const r of routes) {
    await h.go(r);
    const found = await held();
    if (found.length) bad.push(`${r}: ${found.join(", ")}`);
  }
  h.expect(!bad.length, `touch-action: none on a wide element inside a scroll:\n${bad.join("\n")}`);
};
