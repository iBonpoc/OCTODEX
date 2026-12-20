/**
 * #4260 «Наряд» (features/workOrderPdf.ts): the job's PDF for the crew — no money of any kind for any role (no sums, no unit price,
 * no cost, no margin, no totals), the gate code only by `canSeeGateCode`, the client's phone only to a role that sees the job,
 * the team's notes (pinned first), never another person's private note.
 */
import { print } from "@octo/design-tokens";
import { describe, expect, it, vi } from "vitest";

// docPdf pulls the portal (and through it the phone's modules): stubbed, as test/invoicePdfParts.test.ts
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { makeSeed } from "../src/data/seed";
import type { DB, Role } from "../src/data/types";
import { workOrderData, workOrderHtml } from "../src/features/workOrderPdf";

const ROLES: Role[] = ["director", "dispatcher", "sales", "tech"];
type Company = Parameters<typeof workOrderHtml>[1];
const company = { name: "Demo Co", phone: "", address: "", contacts: [], licenses: [] } as unknown as Company;
const who = (d: DB, role: Role) => ({ role, mode: "demo" as const, me: d.me });

function seed(): DB {
  const d = makeSeed();
  d.properties = d.properties.map((p) => (p.id === "p1" ? { ...p, gateCode: "4512", accessNotes: "Small dog in the backyard" } : p));
  d.notes = [
    ...d.notes,
    { id: "n-team", subjectType: "job", subjectId: "j1", body: "Shut the water at the main first", visibility: "team", pinned: false, authorId: d.me, at: "2026-12-01T10:00:00Z" },
    { id: "n-pin", subjectType: "job", subjectId: "j1", body: "Park on the street", visibility: "team", pinned: true, authorId: d.me, at: "2026-12-02T10:00:00Z" },
    { id: "n-priv", subjectType: "job", subjectId: "j1", body: "Owes us from last year", visibility: "private", pinned: false, authorId: "m-ivan", at: "2026-12-03T10:00:00Z" },
  ];
  return d;
}

describe("workOrderData / workOrderHtml (#4260)", () => {
  it("no money for any role: no $, no sum, no unit price, no cost, no margin of the job's lines or its estimate", () => {
    const d = seed();
    for (const jobId of ["j1", "j2", "j4"]) {
      const job = d.jobs.find((j) => j.id === jobId)!;
      const est = job.estimateId ? d.estimates.find((e) => e.id === job.estimateId) : undefined;
      const lines = (d.jobLines ?? []).filter((l) => l.jobId === jobId);
      for (const role of ROLES) {
        const w = workOrderData(d, jobId, who(d, role));
        if (!w) continue; // a tech not on this job sees nothing at all (tested below)
        const html = workOrderHtml(w, company, { lang: "en" });
        expect(html, `${jobId} ${role}`).not.toMatch(/\$/);
        expect(JSON.stringify(w)).not.toMatch(/Cents|price|cost|margin/i);
        const money = [job.amountCents, est?.totalCents, est?.depositCents, ...lines.flatMap((l) => [l.unitPriceCents, l.totalCents]), ...(est?.lines ?? []).map((l) => l.totalCents)]
          .filter((c): c is number => !!c)
          .map((c) => (c / 100).toFixed(2));
        for (const m of money) expect(html, `${jobId} ${role}: ${m}`).not.toContain(m);
      }
    }
  });
  it("the lines are there by name and quantity: the job's own, or the estimate's taken lines (no optional one)", () => {
    const d = seed();
    const own = workOrderData(d, "j2", who(d, "director"))!;
    expect(own.lines.map((l) => l.name)).toEqual((d.jobLines ?? []).filter((l) => l.jobId === "j2").sort((a, b) => a.position - b.position).map((l) => l.name));
    // the unit beside the quantity (design review #4260): a job line's from its catalog item
    for (const l of own.lines) expect(l.unit, l.name).toBeTruthy();
    expect(workOrderHtml(own, company, { lang: "en" })).toMatch(new RegExp(`${own.lines[0]!.qty} ${own.lines[0]!.unit}`));
    const e5 = d.estimates.find((e) => e.id === "e5")!;
    d.estimates = d.estimates.map((e) => (e.id === "e5" ? { ...e, lines: [{ name: "Vanity", qty: "1", totalCents: 90000 }, { name: "Heated floor", qty: "1", totalCents: 50000, optional: true }] } : e));
    d.jobLines = (d.jobLines ?? []).filter((l) => l.jobId !== "j1");
    expect(e5).toBeTruthy();
    expect(workOrderData(d, "j1", who(d, "director"))!.lines).toEqual([{ name: "Vanity", qty: "1" }]);
  });
  it("the gate code: the office always; a tech only on a visit there today or tomorrow — else «on the visit day»", () => {
    const d = seed();
    expect(workOrderData(d, "j1", who(d, "director"))).toMatchObject({ gate: "4512", gateLater: false, access: "Small dog in the backyard" });
    // the demo's tech (me) has V1 at this house today
    expect(workOrderData(d, "j1", who(d, "tech"))).toMatchObject({ gate: "4512", gateLater: false });
    // his visits moved a week ahead: the code is not his yet
    const later = new Date(Date.now() + 7 * 86_400_000).toISOString();
    d.visits = d.visits.map((v) => (v.jobId === "j1" || v.propertyId === "p1" ? { ...v, start: later } : v));
    const w = workOrderData(d, "j1", who(d, "tech"))!;
    expect(w.gate).toBeUndefined();
    expect(w.gateLater).toBe(true);
    expect(workOrderHtml(w, company, { lang: "en" })).not.toContain("4512");
  });
  it("a tech not on the job gets nothing (canSeeJob)", () => {
    const d = seed();
    d.visits = d.visits.map((v) => (v.jobId === "j2" ? { ...v, techId: "m-ivan", assigneeIds: ["m-ivan"] } : v));
    expect(workOrderData(d, "j2", who(d, "tech"))).toBeNull();
  });
  it("the contact: the job's client with the phone, for every role that sees the job", () => {
    const d = seed();
    const c1 = d.customers.find((c) => c.id === "c1")!;
    for (const role of ROLES) expect(workOrderData(d, "j1", who(d, role))?.contact).toEqual({ name: c1.name, phone: c1.phone });
  });
  it("the team's notes, pinned first; another person's private note never", () => {
    const d = seed();
    const w = workOrderData(d, "j1", who(d, "director"))!;
    expect(w.notes.slice(0, 2)).toEqual(["Park on the street", "Shut the water at the main first"]);
    expect(w.notes.join(" ")).not.toContain("Owes us");
    expect(workOrderHtml(w, company, { lang: "ru" })).toContain("Наряд");
  });
  it("the checklist of the next visit, in the paper", () => {
    const d = seed();
    d.visits = d.visits.map((v) => (v.id === "v1" ? { ...v, checklist: [{ id: "c1", label: "Photos before", done: true }, { id: "c2", label: "Test for leaks", done: false }] } : v));
    const html = workOrderHtml(workOrderData(d, "j1", who(d, "director"))!, company, { lang: "en" });
    // #4295: ticked by pen — a drawn box before each item (#4852 PR4: v7, the done one with its mark)
    expect(html).toMatch(/<h2>Checklist<\/h2><table class="t flush"><colgroup><col class="c"><col><\/colgroup><tbody><tr><td><span class="box"><svg[^>]*><path[^>]*><\/svg><\/span><\/td><td>Photos before<\/td><\/tr><tr><td><span class="box"><\/span><\/td><td>Test for leaks/s);
  });
});

describe("«Наряд» of one visit (#4295)", () => {
  it("from a visit — that visit's window, crew and checklist, not the job's next open one", () => {
    const d = seed();
    d.visits = d.visits.map((v) => (v.id === "v7" ? { ...v, assigneeIds: ["m-ivan"], checklist: [{ id: "x", label: "Second day: downspouts", done: false }] } : v));
    const v7 = d.visits.find((v) => v.id === "v7")!;
    const w = workOrderData(d, "j1", { ...who(d, "director"), visitId: "v7" })!;
    expect(w.when?.start).toBe(v7.start);
    expect(w.checklist.map((i) => i.label)).toEqual(["Second day: downspouts"]);
    expect(w.crew).toHaveLength(1);
    // its day in the title: two visits' papers do not read the same
    expect(workOrderHtml(w, company, { lang: "en" })).toMatch(/<title>Work order JOB-0001 · \d\d\/\d\d\/\d{4}<\/title>/);
    // without a visit — the job's next open one (v1), as before
    expect(workOrderData(d, "j1", who(d, "director"))!.when?.start).toBe(d.visits.find((v) => v.id === "v1")!.start);
  });
  it("another job's visit is not taken (the job's next one stays)", () => {
    const d = seed();
    const w = workOrderData(d, "j1", { ...who(d, "director"), visitId: "v2" })!;
    expect(w.when?.start).toBe(d.visits.find((v) => v.id === "v1")!.start);
  });
  it("the same rights by visit: no money for any role; the gate code by canSeeGateCode; a tech not on the job — nothing", () => {
    const d = seed();
    for (const role of ROLES) {
      const w = workOrderData(d, "j1", { ...who(d, role), visitId: "v7" });
      if (!w) continue;
      expect(workOrderHtml(w, company, { lang: "en" }), role).not.toMatch(/\$/);
      expect(JSON.stringify(w)).not.toMatch(/Cents|price|cost|margin/i);
    }
    const later = new Date(Date.now() + 7 * 86_400_000).toISOString();
    d.visits = d.visits.map((v) => (v.jobId === "j1" || v.propertyId === "p1" ? { ...v, start: later } : v));
    const tech = workOrderData(d, "j1", { ...who(d, "tech"), visitId: "v7" })!;
    expect(tech.gate).toBeUndefined();
    expect(tech.gateLater).toBe(true);
    d.visits = d.visits.map((v) => (v.jobId === "j2" ? { ...v, techId: "m-ivan", assigneeIds: ["m-ivan"] } : v));
    const v2 = d.visits.find((v) => v.jobId === "j2")!;
    expect(workOrderData(d, "j2", { ...who(d, "tech"), visitId: v2.id })).toBeNull();
  });
  it("the head says the office's phone, not the first «on documents» contact; the paper ends with two signatures: the crew's «done» and the client's «accepted» (#4319)", () => {
    const d = seed();
    d.company = { ...d.company!, phone: "(555) 777-0000" };
    const w = workOrderData(d, "j1", who(d, "director"))!;
    expect(w.office).toBe("(555) 777-0000");
    const owner = { ...company, phone: "(555) 111-2222", contacts: [{ name: "Owner", phone: "(555) 111-2222" }] } as unknown as Company;
    const html = workOrderHtml(w, owner, { lang: "en" });
    expect(html).toContain("(555) 777-0000");
    expect(html).not.toContain("(555) 111-2222");
    expect(html).toMatch(/class="sigs".*Crew — work completed.*Client — work accepted/s);
    expect(workOrderHtml(w, owner, { lang: "ru" })).toContain("Клиент — работа принята");
    expect(html).toContain(`<h2>Contact</h2>`);
    expect(html).toContain(`Office: <a href="tel:+15557770000">(555) 777-0000</a>`); // the office's line on the first blocks, not only in the head
    // no office phone on file — the head as before
    d.company = { ...d.company!, phone: "" };
    expect(workOrderHtml(workOrderData(d, "j1", who(d, "director"))!, owner, { lang: "en" })).toContain("(555) 111-2222");
  });
  it("#4852 PR4: the work family — black on white, the same text size as every v7 document (the crew reads 10.5 pt, not a smaller one)", () => {
    const d = seed();
    const html = workOrderHtml(workOrderData(d, "j2", who(d, "director"))!, company, { lang: "en" });
    expect(html).toContain(`font-size: ${print.doc.fontPt.body}pt;`);
    expect(html).toContain(".logo { filter: grayscale(100%); }");
  });
  it("#4319: the document blocks — job / address / contact cards, work and materials apart, a box on every line, no money", () => {
    const w = {
      number: "J-0007", title: "Gutters", address: "1 Elm St, Austin", access: "Side gate", gate: "1234", gateLater: false,
      contact: { name: "Kim", phone: "(555) 000-1111" }, office: "(555) 777-0000", crew: ["Alex"], checklist: [], notes: ["Park on the street"],
      lines: [
        { name: "Install gutter", qty: "40", unit: "ft", description: "front side" },
        { name: "5\" K aluminum", qty: "40", unit: "ft", material: true },
      ],
    };
    const html = workOrderHtml(w, company, { lang: "en" });
    // review PR4: the job's name in the key block; «Address» is the place only
    expect(html).toContain(`<div class="due"><b>Gutters</b></div>`);
    expect(html).toMatch(/<h2>Address<\/h2><a href="https:\/\/www\.google\.com\/maps/);
    expect(html).toContain(`Gate code: <b>1234</b>`); // the gate code on the first blocks
    expect(html).toMatch(/<h2>Work to do<\/h2><table class="t flush">.*<thead><tr><th><\/th><th>Item<\/th><th class="n">Qty<\/th><\/tr><\/thead><tbody><tr><td><span class="box"><\/span><\/td><td>Install gutter<div class="d">front side<\/div><\/td><td class="n">40 ft<\/td>/s);
    expect(html).toMatch(/<h2>Materials<\/h2><table class="t flush">.*5&quot; K aluminum/s);
    expect(html.indexOf("Install gutter")).toBeLessThan(html.indexOf("<h2>Materials</h2>"));
    expect(html).not.toMatch(/\$\d/);
    expect(html).toContain(`<h2>Notes</h2><div class="txt">Park on the street</div>`);
  });
  it("#4319: a material is told by the catalog item's kind (a job's line) and by the estimate line's group", () => {
    const d = seed();
    const item = d.catalog.find((c) => c.kind === "material")!;
    d.jobLines = [{ id: "jl1", jobId: "j1", position: 0, name: item.name, catalogItemId: item.id, quantity: "2", unitPriceCents: 100, taxable: false, totalCents: 200 }];
    expect(workOrderData(d, "j1", who(d, "director"))!.lines).toEqual([expect.objectContaining({ name: item.name, material: true })]);
  });
  it("#4384: the paper — drawn boxes (no ☐ glyph), the date on its own line, the signatures kept with the last section, the client's phone not broken", () => {
    const w = {
      title: "Gutters", address: "1 Main St", gateLater: false, notes: ["Park on the street"], crew: [],
      contact: { name: "Kim", phone: "555-0142" },
      checklist: [{ label: "Photos before", done: true }],
      lines: [{ name: "Install gutter", qty: "40", unit: "ft" }],
    };
    const html = workOrderHtml(w, company, { lang: "en" });
    expect(html).not.toMatch(/[☐☑]/);
    expect(html).toContain('<span class="box">');
    // review PR4: a name to read under each signature
    expect(html.match(/print name and sign/g)).toHaveLength(2);
    // the crew's and the client's signature, each with its own date line
    expect(html.match(/<div class="sig">/g)).toHaveLength(2);
    // the last section (the notes) and the signatures are in one keep-together end
    expect(html).toMatch(/<div class="end"><section class="block"><h2>Notes<\/h2><div class="txt">Park on the street<\/div><\/section><section class="block"><h2>Sign-off<\/h2><div class="sigs">/);
    // without notes the checklist goes with the signatures
    expect(workOrderHtml({ ...w, notes: [] }, company, { lang: "en" })).toMatch(/<div class="end"><section class="block"><h2>Checklist<\/h2>.*<div class="sigs">/s);
    // with notes the checklist is its own block that never splits (a heading and one item are never left alone on a page)
    expect(html).toMatch(/<section class="block"><h2>Checklist<\/h2><table class="t flush">.*<\/table><\/section>/s);
    expect(html).toMatch(/\.block \{[^}]*break-inside: avoid/);
    // the client's phone is a link that never breaks («555-/0142» is not torn)
    expect(html).toContain(`<a href="tel:5550142">555-0142</a>`);
    expect(html).toContain('a[href^="tel:"] { white-space: nowrap; }');
  });
  it("#4384: an estimate line of the «material» group is a thing to bring, not work", () => {
    const d = seed();
    const est = d.estimates[0]!;
    d.jobs.find((j) => j.id === "j1")!.estimateId = est.id;
    d.jobLines = [];
    const base = est.lines![0]!;
    est.lines = [{ ...base, name: "Hangers", optional: false }, { ...base, name: "Install", optional: false }];
    est.doc = { ...(est.doc ?? ({} as never)), options: [{ id: "o1", name: "A", lines: [{ name: "Hangers", group: "material" }, { name: "Install", group: "labor" }] }] } as never;
    const lines = workOrderData(d, "j1", who(d, "director"))!.lines;
    expect(lines.find((l) => l.name === "Hangers")?.material).toBe(true);
    expect(lines.find((l) => l.name === "Install")?.material).toBeUndefined();
  });
});

describe("#4852 PR4 (DS §19.2б п.5): a work document has no colour — black on white, the light-grey key block only", () => {
  const colours = (html: string) => new Set(html.match(/#[0-9A-Fa-f]{6}\b|#[0-9A-Fa-f]{3}\b|rgba?\([^)]*\)/g) ?? []);
  const allowed = [print.doc.work.ink, print.doc.work.tint, print.doc.work.fill, print.paper];
  it("the work order with the company's brand colour: none of it on the paper", () => {
    const d = seed();
    const html = workOrderHtml(workOrderData(d, "j1", who(d, "director"))!, { ...company, color: "#1F4E79" } as unknown as Company, { lang: "en" });
    for (const c of colours(html)) expect(allowed, c).toContain(c.toUpperCase() === c ? c : c.toUpperCase());
    expect(html).not.toContain("#1F4E79");
  });
});

describe("#4852 PR4 review: the work order's key block", () => {
  const base = { title: "Gutter replacement, front and back, 2-story house with the porch", address: "1 Main St", gateLater: false, notes: [], crew: ["Ryan"], checklist: [], lines: [] };
  it("a visit with its window: the weekday and the date, the job's name and the window as lines — the long name never the 22 pt figure", () => {
    const html = workOrderHtml({ ...base, when: { start: "2026-12-22T16:00:00Z", minutes: 120, allDay: false } }, company, { lang: "en" });
    expect(html).toMatch(/When<\/div><div class="fig">Tue, 12\/22\/2026<\/div>/);
    expect(html).toContain(`<div class="due"><b>${base.title}</b></div>`);
    expect(html).toContain("8:00 AM–10:00 AM");
  });
  it("all day — no window; not scheduled — «Not scheduled», the name still a line", () => {
    const all = workOrderHtml({ ...base, when: { start: "2026-12-22T08:00:00Z", minutes: 1440, allDay: true } }, company, { lang: "en" });
    expect(all).not.toMatch(/AM–|PM–/);
    const none = workOrderHtml(base, company, { lang: "en" });
    expect(none).toMatch(/When<\/div><div class="fig">Not scheduled<\/div>/);
    expect(none).not.toContain(`<div class="fig">${base.title}`);
  });
});

describe("#4901: the work order in the crew's language (rule 7: to the crew — the worker's language)", () => {
  it("the first of the visit's crew whose language is known; none known — no language (the maker's then)", () => {
    const d = seed();
    d.members = d.members.map((m) => (m.id === "m-ivan" ? { ...m, language: undefined } : m.id === "m-dima" ? { ...m, language: "es" } : m));
    d.visits = d.visits.map((v) => (v.id === "v7" ? { ...v, techId: null, assigneeIds: ["m-ivan", "m-dima"] } : v));
    expect(workOrderData(d, "j1", { ...who(d, "director"), visitId: "v7" })!.language).toBe("es");
    d.visits = d.visits.map((v) => (v.id === "v7" ? { ...v, techId: null, assigneeIds: ["m-ivan"] } : v));
    expect(workOrderData(d, "j1", { ...who(d, "director"), visitId: "v7" })!.language).toBeUndefined();
  });
  it("two with different languages: the visit's lead tech first, then the crew as listed — the same paper every time", () => {
    const d = seed();
    d.members = d.members.map((m) => (m.id === "m-ivan" ? { ...m, language: "ru" } : m.id === "m-dima" ? { ...m, language: "es" } : m));
    d.visits = d.visits.map((v) => (v.id === "v7" ? { ...v, techId: "m-ivan", assigneeIds: ["m-dima", "m-ivan"] } : v));
    expect(workOrderData(d, "j1", { ...who(d, "director"), visitId: "v7" })!.language).toBe("ru");
    d.visits = d.visits.map((v) => (v.id === "v7" ? { ...v, techId: null, assigneeIds: ["m-dima", "m-ivan"] } : v));
    expect(workOrderData(d, "j1", { ...who(d, "director"), visitId: "v7" })!.language).toBe("es");
  });
  it("a crew in Spanish — the paper is in Spanish", () => {
    const d = seed();
    d.visits = d.visits.map((v) => (v.id === "v7" ? { ...v, techId: "m-dima", assigneeIds: ["m-dima"] } : v));
    const w = workOrderData(d, "j1", { ...who(d, "director"), visitId: "v7" })!;
    expect(w.language).toBe("es");
    const html = workOrderHtml(w, company, { lang: w.language! });
    expect(html).toContain('lang="es"');
    expect(html).toContain("Orden de trabajo");
    expect(html).not.toContain("Work order");
  });
});
