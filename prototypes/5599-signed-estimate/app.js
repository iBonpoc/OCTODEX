import { computeCustomOption, optionProfit, fmtUsd, wholePct } from "@octo/estimating-engine";
import { icons } from "ICONS";
const Q = new URLSearchParams(location.search);
if (Q.has("light")) document.documentElement.dataset.theme = "light";
if (Q.get("k")) { document.documentElement.style.setProperty("--k", Q.get("k")); document.documentElement.classList.toggle("big-text", +Q.get("k") >= 1.2); }
const $ = (s) => document.querySelector(s), root = $("#r"), tbox = $("#t");
const I = (n, c = "") => `<svg class="i ${c}" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[n]}"/></svg>`;
const E = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const $$ = (c) => (c < 0 ? "−" + fmtUsd(-c).replace(/[−-]/, "") : fmtUsd(c));
// a name breaks only at its « · » and never leaves the dot at the start of a row
const nm = (s) => E(s).replace(/ · /g, "\u00a0· ").replace(/(\S) (with|of) /g, "$1 $2\u00a0");
const day = (iso) => { const [y, m, d] = iso.split("-").map(Number); return `${"Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[m - 1]} ${d}, ${y}`; };
const cnt = (x, a, b, c) => `${x}\u00a0${x % 10 === 1 && x % 100 !== 11 ? a : x % 10 > 1 && x % 10 < 5 && (x % 100 < 10 || x % 100 > 20) ? b : c}`;
const TODAY = "2026-12-31", LINK = "https://example.com/p/est-0005";
const CLIENTS = [["Linda Alvarez", "2207 Ocean Park Blvd, Santa Monica", "(555) 010-0142", "linda@example.com"], ["Robert Chen", "418 Pier Ave, Santa Monica", "(555) 010-0177", "robert@example.com"], ["Maria Gomez", "95 Rose Ave, Venice", "(555) 010-0193", "maria@example.com"]];
let WHO, ADDR, TEL, MAIL, INI;
const setWho = (i = 0) => { [WHO, ADDR, TEL, MAIL] = CLIENTS[i]; INI = WHO.split(" ").map((w) => w[0]).join(""); };

let n = 0;
const L = (name, group, unit, qty, price, cost, x = {}) => ({ id: "l" + ++n, name, group, unit, quantity: String(qty), unitPriceCents: price, ...(cost === null ? {} : { unitCostCents: cost }), sectionId: "s1", ...x });
const M = "material", W = "labor";
let S = {
  st: Q.get("st") || "signed", edit: false, signedData: null, agreed: null, edData: null, cos: [], invs: [], depFix: null, coSee: null, coSign: false, scr: Q.get("scr") || "est", editing: false, open: null, fold: {}, sheet: null, ui: {}, memo: {}, catalog: [], saved: false, back: 0, old: false, client: 0, opened: null, docv: "new", queued: null,
  sentAt: "12/29", seen: "12/30", signedAt: "2026-12-30", sig: null, job: null, paid: null, co: [], gone: false,
  secs: [{ id: "s1", name: "Gutters" }], title: "New gutters and downspouts", notes: "Please keep the driveway clear on the day of the work.",
  role: "owner", coTax: true, taxMode: "normal", vars: null, cur: null, brief: false, everSent: false, signer: null, decline: null, pick: {}, msg: null, force: false, dir: "Gutters", visits: 0, chosen: null, canSign: true, ext: null, pubValid: null, coDraft: null, coOpen: null, justSigned: false,
  terms: "The deposit is due at signing, the balance when the work is done. Extra work is agreed in writing before it starts.", valid: "2027-01-15", drawK: "plan",
  disc: undefined, tax: undefined, dep: { kind: "pct", bps: 1000 },
  lines: [
    L("Gutter · 5″ · K-Style · Aluminum · 0.027″ · White", M, "ft", 271, 204, 185),
    L("Downspout · 2×3 · Corrugated Square · Aluminum · White", M, "ft", 60, 336, 190, { description: "6 lengths of 10 ft, one per drop, painted to match the trim" }),
    L("Elbow A · 2×3 · Corrugated · Aluminum · White", M, "ea", 18, 364, 140),
    L("Downspout Strap · 2×3 · Aluminum · White", M, "ea", 18, 230, 60),
    L("Hidden Hanger with Screw · 5″ · Aluminum", M, "ea", 142, 86, 31),
    L("Outlet · 2×3 · Aluminum", M, "ea", 6, 257, 90),
    L("Outside Miter · 5″ · Aluminum · White", M, "ea", 7, 1480, 620),
    L("Inside Miter · 5″ · Aluminum · White", M, "ea", 1, 1480, 620),
    L("End Cap · 5″ · Aluminum · White", M, "ea", 2, 410, 150),
    L("Gutter Sealant", M, "ea", 3, 849, 620),
    L("Drip Edge Flashing · Aluminum · White", M, "ft", 240, 210, 95),
    L("Removal of old gutters", W, "ea", 1, 35000, 0, { description: "Old gutters and downspouts taken down and hauled away" }),
    L("Gutter installation · 1st story", W, "ft", 271, 500, 0),
    L("Flashing installation", W, "ft", 240, 175, 0),
    L("Corner cutting", W, "ea", 8, 1500, 0),
    L("Downspout installation · 1st story", W, "ft", 60, 500, 0),
    // the owner writes his expenses himself: none stand in an estimate by default (?exp=1 is for the tests)
    ...(Q.get("exp") ? [L("Зарплата", W, "ea", 1, 0, 80000, { hidden: true }), L("Реклама", "service", "ea", 1, 0, 25000, { hidden: true }), L("Амортизация", "service", "ea", 1, 0, 7500, { hidden: true })] : []),
  ],
  tpls: [{ name: "Чистка gutters", lines: [L("Gutter cleaning", W, "ft", 150, 150, null), L("Downspout cleaning", W, "ea", 4, 2500, null)] }],
};

[S.lines, ...S.tpls.map((x) => x.lines)].forEach((a) => a.forEach((l) => { if (l.unitPriceCents) l.src = "drawing"; }));
const DRAWN = JSON.stringify(S.lines.slice(0, 16)), SIGNER = "Alex Rivera";
/* ---- money: only the engine counts ---- */
const away = (l) => !!l.hidden; // the client does not see the name; an expense is a line like any other
const mine = (l) => !l.src && !l.unitPriceCents && l.unitCostCents > 0;
const blank = (l) => l.fresh && !l.name.trim() && !l.unitPriceCents && l.unitCostCents === undefined;
const real = () => S.lines.filter((l) => !blank(l));
const forE = (l) => ({ ...l, quantity: l.quantity || "0", sectionId: undefined });
const GROUPS = { service: true, labor: true, material: true }, TAX_PPM = 102500;
const NOSET = { discount: null, tax: { enabled: false, rateBps: 0, ratePpm: 0, groups: GROUPS }, deposit: { kind: "none" } };
const money1 = (l, cents) => computeCustomOption({ id: "x", name: "", lines: [{ ...forE(l), id: "x", clientVisible: true, optional: false, unitPriceCents: cents }] }, NOSET).subtotal;
const ext = (l) => money1(l, mine(l) ? l.unitCostCents ?? 0 : l.unitPriceCents);
const costOf = (l) => money1(l, l.unitCostCents ?? 0);
// «7.63%» made from $250.00 keeps the $250.00 until the sum under it changes
const eff = (d, base) => (d?.as === "pct" && d.base !== base ? { kind: "pct", bps: d.bps } : d);
const calc = (lines = deal()) => {
  const o = { id: "o", name: "", lines: lines.map(forE) }, sub = computeCustomOption(o, NOSET).subtotal, d = eff(S.disc, sub);
  const discount = d ? (d.kind === "pct" ? { kind: "pct", value: d.bps / 10000 } : { kind: "fixed", cents: d.cents }) : null;
  const groups = S.taxMode === "partial" ? { service: false, labor: false, material: true } : GROUPS;
  const tax = S.tax && S.taxMode !== "exempt" ? { enabled: true, rateBps: Math.round(S.tax.ppm / 100), ratePpm: S.tax.ppm, groups } : NOSET.tax;
  const total = computeCustomOption(o, { ...NOSET, discount, tax }).total, dep = S.st === "signed" && S.depFix !== null ? { kind: "fixed", cents: S.depFix } : eff(S.dep, total) || { kind: "none" }; // signed: the deposit is billed, a change does not move it
  const set = { discount, tax, deposit: dep.kind === "fixed" ? { kind: "fixed", cents: dep.cents } : dep };
  return { t: computeCustomOption(o, set), p: optionProfit(o, set).whole };
};
/* ---- variants (Good / Better / Best): S.lines is the one on the screen ---- */
const curVar = () => S.vars?.find((v) => v.id === S.cur);
const sync = () => { const v = curVar(); if (v) v.lines = S.lines; };
const varLines = (v) => (v.id === S.cur ? S.lines : v.lines).filter((l) => !blank(l));
const pickVar = (id) => { sync(); S.cur = id; S.lines = curVar().lines; S.open = null; };
const tech = () => S.role === "tech";
// after the client's signature the money is the chosen option's, whichever tab is open
const won = () => ((S.st === "signed" || S.st === "countersign") && S.vars?.find((v) => v.id === S.chosen)) || null;
const deal = () => { const v = won(); return v ? varLines(v) : real(); };
// the term the client holds: a new one counts only once it is sent
const expired = () => S.st === "sent" && (S.pubValid ?? S.valid) < TODAY;
const pct = (a, b) => { const x = wholePct(a, b); return x === null ? "" : ` (${x.replace("-", "−")}%)`; };
const pctWord = (d, base, cents) => { if (!d || (d.as || d.kind) !== "pct") return ""; return ` ${Math.round((base * d.bps) / 10000) === cents ? "" : "≈"}${d.bps / 100}%`; };
const sumOf = (ls) => ls.filter((l) => !l.optional && !blank(l)).reduce((a, l) => a + ext(l), 0);

/* ---- what is saved, what the client has ---- */
const KEYS = ["lines", "secs", "title", "notes", "terms", "valid", "disc", "dep", "drawK", "tax", "client", "vars", "taxMode", "dir"];
const data = () => { sync(); return JSON.stringify(KEYS.map((k) => (k === "lines" ? (S.vars ? null : real()) : k === "vars" ? S.vars && S.vars.map((v) => ({ ...v, lines: v.lines.filter((l) => !blank(l)) })) : S[k] ?? null))); };
const setData = (s) => { JSON.parse(s).forEach((v, i) => { if (!(KEYS[i] === "lines" && v === null)) S[KEYS[i]] = v ?? undefined; }); if (S.vars) { if (!curVar()) S.cur = S.vars[0].id; S.lines = curVar().lines; } S.open = null; S.ui = {}; };
const sent = (ls) => ls.filter((l) => !blank(l) && !(mine(l) && l.hidden)).map((l) => [l.name, l.group, l.unit, l.quantity, l.unitPriceCents, !!l.optional, l.sectionId, !!l.hidden]);
const forClient = () => (sync(), JSON.stringify([S.vars ? S.vars.map((v) => [v.name, !!v.rec, sent(v.lines)]) : sent(S.lines), S.secs, S.title, S.notes, S.terms, S.valid, S.disc ?? 0, S.dep ?? 0, S.drawK, S.tax ?? 0, S.client, S.taxMode]));
const publish = () => { S.pubValid = S.valid; S.pub = forClient(); S.pubData = data(); S.pubTotal = calc().t.total; S.everSent = true; };
const dirty = () => S.st === "sent" && S.pub !== forClient();
// a sent estimate is edited as a draft is: the client reads the former version until the changes are sent
// a signed one is edited only after «Внести изменения», and only the option the client chose
const locked = () => tech() || !(S.st === "draft" || S.st === "sent" || (S.st === "signed" && S.edit && (!S.vars || curVar() === won())));
/* ---- a signed estimate: three snapshots. signedData — the document, never written again; agreed — what is in force; edData — edits not sent yet ---- */
const LN = KEYS.indexOf("lines"), VR = KEYS.indexOf("vars");
const inData = (v) => (v[LN] ? [v, LN] : [v[VR].find((x) => x.id === S.chosen), "lines"]);
const linesIn = (d) => { const [o, k] = inData(JSON.parse(d)); return o[k]; };
const within = (d, fn) => {
  sync(); const ks = [...KEYS, "cur", "open", "ui"], keep = ks.map((k) => S[k]);
  JSON.parse(d).forEach((v, i) => { if (!(i === LN && v === null)) S[KEYS[i]] = v ?? undefined; });
  if (S.vars) { S.cur = S.chosen; S.lines = curVar().lines; }
  try { return fn(); } finally { ks.forEach((k, i) => { S[k] = keep[i]; }); }
};
// what the client would agree to: an expense of the owner's own is not in it, whatever is done to it
const changes = (a, b) => {
  const sees = (d) => linesIn(d).filter((l) => !mine(l) && !l.optional), A = sees(a), B = sees(b), rows = [], tx = (x) => (x || "").trim();
  for (const l of A) {
    const m = B.find((x) => x.id === l.id);
    if (!m) rows.push({ k: "out", l, cents: -ext(l) });
    else if (tx(m.name) !== tx(l.name) || m.unit !== l.unit) rows.push({ k: "out", l, cents: -ext(l) }, { k: "in", l: m, cents: ext(m) });
    else if (parseFloat(m.quantity || 0) !== parseFloat(l.quantity || 0) || m.unitPriceCents !== l.unitPriceCents) rows.push({ k: "mod", l: m, was: l, cents: ext(m) - ext(l) });
    else if (tx(m.description) !== tx(l.description)) rows.push({ k: "text", l: m, cents: 0 });
  }
  for (const m of B) if (!A.some((l) => l.id === m.id)) rows.push({ k: "in", l: m, cents: ext(m) });
  const x = within(a, () => calc().t), y = within(b, () => calc().t), disc = x.discount - y.discount, tax = y.tax - x.tax;
  return { rows, disc, tax, was: x.total, now: y.total, cents: y.total - x.total, changed: !!(rows.length || disc || tax) };
};
const waiting = () => S.cos.find((c) => c.st === "sent");
const edits = () => changes(S.agreed, data());
// costs, expenses and what is hidden belong to the company: they go into what is in force at once
const withOwn = (to, now) => {
  if (!changes(to, now).changed) return now;
  const v = JSON.parse(to), [o, k] = inData(v), cur = linesIn(now), had = o[k];
  o[k] = had.flatMap((p) => {
    const c = cur.find((x) => x.id === p.id);
    if (mine(p)) return !c ? [] : mine(c) ? [c] : [p];
    if (!c || mine(c)) return [p];
    const q = { ...p }; for (const f of ["unitCostCents", "hidden"]) if (c[f] === undefined) delete q[f]; else q[f] = c[f]; return [q];
  }).concat(cur.filter((c) => mine(c) && !had.some((p) => p.id === c.id)));
  return JSON.stringify(v);
};
const ownNow = () => { const now = data(), w = waiting(); S.agreed = withOwn(S.agreed, now); if (w) w.to = withOwn(w.to, now); };
const show = (d) => { setData(d); if (S.vars) pickVar(S.chosen); };
const seal = () => { S.depFix = null; S.depFix = calc().t.deposit; S.signedData = S.agreed = data(); S.edData = null; S.cos = []; S.edit = false; S.invs = S.depFix ? [{ no: "INV-0105", cents: S.depFix, kind: "dep" }] : []; };
const enter = () => { show(S.edData ?? waiting()?.to ?? S.agreed); S.edit = true; };
const exitEdit = () => { if (!S.edit) return; prune(); ownNow(); const now = data(), w = waiting(); const was = w && changes(w.to, now).changed, diff = changes(S.agreed, now).changed;
  S.edData = diff && (!w || was) ? now : null; S.edit = false;
  // put back as it was: what the client still has to sign is taken from them
  if (w && !diff) { const all = JSON.stringify(S); S.cos = S.cos.filter((c) => c !== w); say("Изменение отозвано: вы вернули всё как было", () => { S = JSON.parse(all); if (S.vars) S.lines = curVar().lines; show(S.agreed); }); }
  show(S.agreed); };
const billed = () => S.invs.reduce((a, i) => a + i.cents, 0);
// the lowest the total may go: what the client has paid, the deposit with it (the founder, 01.01.2027)
const got = () => (S.paid?.cents ?? 0) + S.invs.reduce((a, i) => a + (i.kind === "fin" && i.paid ? i.cents : 0), 0);
const pm = (c) => (c > 0 ? "+" : "") + $$(c);
/* autosave: every change is written at once, a closed page comes back as it was */
const STORE = "gorix-co-v1|" + (Q.get("st") || "");
let resetting = false, restored = false;
try { const x = JSON.parse(localStorage.getItem(STORE)); if (x?.S?.lines) { S = x.S; n = x.n; S.sheet = null; if (S.vars) S.lines = curVar().lines; restored = true; } } catch { /* a private window or a broken record: start anew */ }
// the sample facts of a status: who was sent what and when
const stage = (k) => {
  const st = k === "expired" ? "sent" : k;
  Object.assign(S, { st, editing: false, job: null, visits: 0, paid: null, sig: null, co: [], gone: false, signer: null, consent: false, pick: {}, msg: null, force: false, everSent: st !== "draft", valid: k === "expired" ? "2026-12-28" : "2027-01-15", sentAt: k === "expired" ? "12/13" : "12/24", seen: k === "expired" ? "12/15" : "12/26", signedAt: "2026-12-30", decline: k === "declined" ? "Дорого, берём другого подрядчика" : null, ext: null, coDraft: null, justSigned: false, pubValid: null, coSigner: null });
  if (S.vars) { S.chosen = (S.vars.find((v) => v.rec) || S.vars[0]).id; if (k === "signed" || k === "countersign") pickVar(S.chosen); }
};
const BOOT = !restored;
if (!restored) { if (S.st !== "draft") { stage(S.st); if (Q.get("st") === "sent") { S.sentAt = "12/29"; S.seen = "12/30"; } } S.base = data(); if (S.st !== "draft") publish(); }
if (S.scr === "est") S.opened = data(); // «как было при открытии»: a new snapshot at each open
const save = () => { if (resetting) return; sync(); try { localStorage.setItem(STORE, JSON.stringify({ n, S: { ...S, sheet: null } })); } catch { /* no storage: the prototype still works */ } };
// «Сохранено» stands in the header from the first change
let last = data();
const touched = () => { if (S.st === "signed" && S.edit && !S.open) ownNow(); // a line counts once it is folded, not at each letter
  const d = data(); if (d !== last) { last = d; S.saved = true; const e = $("#saved"); if (e) e.hidden = false; } save(); };
const prune = () => { S.lines = S.lines.filter((l) => !blank(l)); if (S.open && !S.lines.some((l) => l.id === S.open)) S.open = null; };

/* ---- toast: its own node, so it never takes the cursor out of a field ---- */
let toast = null, tt = 0;
const say = (m, fn, word = "Вернуть") => { toast = fn && { fn }; clearTimeout(tt); tbox.innerHTML = `<div class="toast" role="status"><span>${m}</span>${fn ? `<button type="button" data-a="toast">${word}</button>` : ""}</div>`; tt = setTimeout(hush, 5000); lay(); };
// the toast stands over the bar, whatever its height
const lay = () => { const t = $(".toast"), b = $("#bar"); if (t) t.style.bottom = (b?.offsetHeight ?? 60) + 12 + "px"; };
const hush = () => { toast = null; tbox.innerHTML = ""; };
const snap = () => { sync(); const c = JSON.stringify(S); return () => { S = JSON.parse(c); if (S.vars) S.lines = curVar().lines; S.sheet = null; }; };

/* ---- one line ---- */
const locale = (l, c) => `${$$(c)}${/^(ea)?$/.test(l.unit) ? "" : "/" + E(l.unit)}`;
const formula = (l) => `${locale(l, mine(l) ? l.unitCostCents ?? 0 : l.unitPriceCents)} × ${E(l.quantity || "0")} ${E(l.unit)}`;
const zeroed = (l) => noPrice(l) && !!l.src; // what the client reads as $0.00
const noPrice = (l) => !mine(l) && !l.unitPriceCents && !l.hidden;
// a wage written as an expense covers the labor lines with no cost of their own
const wage = () => deal().some((l) => mine(l) && l.group === W && l.unitCostCents > 0);
const eye = () => `<span class="eye">${I("eyeOff")}</span>`;
const profitLine = (l) => {
  if (blank(l)) return "";
  if (mine(l)) return !l.hidden ? "" : `<span class="pf hid">${I("eyeOff")}Скрыто от клиента</span>`;
  if (noPrice(l)) return !l.src ? "" : `<span class="pf warn money">${I("alert")}Нет цены</span>`;
  if (l.optional) return `<span class="pf">На выбор клиента, пока не в сумме</span>`;
  if (!l.unitCostCents) return "";
  const p = ext(l) - costOf(l);
  return p < 0 ? `<span class="pf warn money">${I("alert")}Убыток ${$$(-p)}${pct(-p, ext(l))}</span>` : `<span class="pf money">${I("eyeOff")}Прибыль ${$$(p)}${pct(p, ext(l))}</span>`;
};
// the sum of a line on the right: an expense is a minus
const sumWord = (l) => (mine(l) ? (l.unitCostCents === undefined ? "—" : $$(-costOf(l))) : noPrice(l) ? "—" : $$(ext(l)));
const groupSum = (ls) => { const seen = ls.filter((l) => !mine(l)), own = ls.filter((l) => mine(l) && !blank(l)); return !seen.length && own.length ? [$$(-own.reduce((a, l) => a + costOf(l), 0)), true] : [$$(sumOf(seen)), false]; };
// a hidden line stays in the total; the folded line says so quietly, the same swipe shows it again
// right under the sum's line, in one row with the profit when both fit
// the marks of the app: the drawing says another number; the catalogue has another price
const off = (l) => l.drawn && parseFloat(l.quantity) !== l.drawn, stale = (l) => l.newPrice && l.newPrice !== l.unitPriceCents;
const marks = (l) => (tech() ? "" : `${off(l) ? `<span class="pf warn">${I("alert")}По чертежу ${l.drawn} ft, в смете ${E(l.quantity || "0")}</span>` : ""}${stale(l) ? `<span class="pf warn">${I("alert")}Цена изменилась: ${$$(l.unitPriceCents)} → ${$$(l.newPrice)}</span>` : ""}`);
const under_ = (l) => marks(l) + (l.hidden && !mine(l) ? `<span class="meta"><span class="hidrow"><span class="pf hid">${I("eyeOff")}Скрыто от клиента</span></span>${profitLine(l)}</span>` : profitLine(l));
// the handle of a line, as in the app: six dots at the right of the name's row
const grab = (l) => `<button type="button" class="grab" data-drag="${l.id}" aria-label="Переместить позицию">${I("grip")}</button>`;
// what the line says under its name: two lines of it here, all of it in the open line and in the client's document
const desc = (l) => (l.description?.trim() ? `<span class="ds">${E(l.description.trim())}</span>` : "");
const face = (l) => {
  const go = locked() ? `hint:${l.id}` : `open:${l.id}`, name = nm(l.name || "Без названия");
  const sum = sumWord(l);
  if (tech()) return `<button type="button" class="f" data-a="${go}"><span class="nm">${name}</span>${desc(l)}<span class="fm"><span class="q">${E(l.quantity || "0")} ${E(l.unit)}</span></span>${l.optional ? `<span class="pf">На выбор клиента</span>` : ""}</button>`;
  if (S.brief) return `<button type="button" class="f" data-a="${go}"><span class="one"><span class="nm">${name}</span><span class="s">${sum}</span></span></button>`;
  return `<button type="button" class="f" data-a="${go}"><span class="nm">${name}</span>${desc(l)}<span class="fm${mine(l) ? " own" : ""}"><span class="q">${formula(l)}</span><span class="s">${sum}</span></span>${under_(l)}</button>`;
};
const money = (c) => (c === undefined || c === null ? "" : (c / 100).toFixed(2));
const field = (lab, k, v, x = "") => `<label class="fd"><span>${lab}</span><input data-f="${k}" value="${E(v)}" inputmode="decimal" autocomplete="off" ${x}></label>`;
const pick = (lab, attr, opts, v) => `<label class="fd sel"><span>${lab}</span><select ${attr}>${opts.map(([k, w]) => `<option value="${k}"${k === v ? " selected" : ""}>${w}</option>`).join("")}</select>${I("chevronDown")}</label>`;
const priceOf = (l) => money(l.unitPriceCents || undefined);
const UNITS = ["ea", "LF", "ft", "sq ft", "hr", "day", "lot"], ownUnit = (l) => l.own || !UNITS.includes(l.unit);
// every line has one form, a hidden expense too
const opened = (l) => {
  const m = mine(l);
  return `<div class="ln open" data-l="${l.id}">
  <div class="oh"><button type="button" class="fold" data-a="close">${I("chevronUp")}<span>Свернуть</span></button><button type="button" class="sq eyeb" data-a="see:${l.id}" aria-label="${away(l) ? "Показать клиенту" : "Скрыть от клиента"}">${I(away(l) ? "eyeOff" : "eye")}</button><button type="button" class="sq" data-a="del:${l.id}" aria-label="Удалить позицию">${I("trash")}</button>${grab(l)}</div>
  <label class="fd"><span>Название</span><textarea data-f="name" rows="1">${nm(l.name)}</textarea></label>
  <label class="fd txt"><span>Описание для клиента</span><textarea data-f="description" rows="1">${E(l.description || "")}</textarea></label>
  <div class="r3">${field("Цена, $", "price", priceOf(l))}${pick("Единица", 'data-f="unit"', [...UNITS.map((u) => [u, u]), ["*", "Своя…"]], ownUnit(l) ? "*" : l.unit)}${field("Кол-во", "qty", l.quantity)}</div>
  ${ownUnit(l) ? `<label class="fd"><span>Своя единица</span><input data-f="unit2" value="${E(l.unit)}" maxlength="8" autocomplete="off" placeholder="roll, box"></label>` : ""}
  <div class="res"><span class="cap calc" data-r="f">${formula(l)}</span><span class="b sum" data-r="s">${m ? sumWord(l) : $$(ext(l))}</span></div>
  <div class="r2">${field("Ваш расход, $", "cost", money(l.unitCostCents))}${pick("Группа", 'data-f="group"', [["material", "Материалы"], ["labor", "Работа"], ["service", "Другое"]], l.group)}</div>
  <div class="res nt" data-r="p">${profitLine(l)}</div>${marks(l)}${stale(l) ? pair(btn(`keepprice:${l.id}`, `Оставить ${$$(l.unitPriceCents)}`), btn(`takeprice:${l.id}`, `Взять ${$$(l.newPrice)}`)) : ""}
  <div class="tgs"${m || l.hidden || S.st === "signed" ? " hidden" : ""}><button type="button" class="tg" role="switch" aria-checked="${!!l.optional}" data-a="optl:${l.id}"><span class="n">На выбор клиента<span class="cap">Клиент сам решит, добавить или нет</span></span><i></i></button></div>${l.hidden && !m ? `<div class="cap">Скрыто от клиента: названия он не увидит, цена остаётся в «Итого»</div>` : ""}</div>`;
};
const GN = { m: ["Материалы", M, "Materials", "materials"], w: ["Работа", W, "Labor", "labor"], o: ["Другое", "service", "Other", "services"] };
const letter = (l) => (l.group === M ? "m" : l.group === W ? "w" : "o");
const secList = () => (S.lines.some((l) => l.sectionId === "") ? [{ id: "", name: "Без раздела" }] : []).concat(S.secs);
const groups = (sid) => Object.keys(GN).map((k) => [k, GN[k][0], S.lines.filter((l) => l.sectionId === sid && letter(l) === k)]).filter((g) => g[2].length);
const lineBox = (l) => (S.open === l.id && !locked() ? opened(l) : `<div class="ln${l.optional ? " quiet" : ""}${locked() ? "" : " g"}" data-l="${l.id}"><div class="sl">${face(l)}${locked() ? "" : grab(l)}</div></div>`);
const group = (key, title, ls, rest, inSec) => {
  const fold = S.fold[key], [sum, own] = groupSum(ls);
  const more = locked() ? "" : `<div class="gadd"><button type="button" data-a="newin:${key}">${I("plus")}Позиция</button><button type="button" data-a="sheet:cat:${key}">${I("catalog")}Каталог</button></div>`;
  return `<section class="gr${inSec ? " in" : ""}" data-g="${key}"><button type="button" class="gh" data-a="fold:${key}" aria-expanded="${!fold}"><span class="t">${title}${fold ? ` · ${ls.length}` : ""}${I(fold ? "chevronDown" : "chevronUp")}</span>${tech() ? "" : `<span class="s${own ? " own" : ""}">${sum}</span>`}</button>${fold ? "" : ls.map(lineBox).join("") + (rest ? `<div class="ln quiet"><div class="f"><span class="nm">Other ${GN[key.slice(-1)][3]}</span></div></div>` : "") + more}</section>`;
};

/* ---- the two money blocks ---- */
const NAME = { disc: "Скидка", tax: "Налог", dep: "Депозит" };
const modeOf = (id) => S.ui[id] || (S[id] ? S[id].as || S[id].kind : "pct");
const rate = () => S.tax.ppm / 10000;
// one line, nothing opens: the word, the two squares (or the tax's switch), the value, the sum; an empty field or 0 is «none»
const modeRow = (id, base, val) => {
  const name = NAME[id], set = S[id], sum = !set || !val ? "—" : (id === "disc" ? "−" : "") + $$(val);
  const exempt = id === "tax" && S.taxMode === "exempt", part = id === "tax" && S.taxMode === "partial";
  if (id === "tax" && !set && !S.coTax && !exempt) return ""; // the company does not charge it: no row
  const note = exempt ? `<span class="cap note">Клиент без налога: налог с продаж на эту смету не начисляется.</span>` : part && set ? `<span class="cap note">Налог только на часть позиций (старая настройка)</span>${locked() || S.st === "signed" ? "" : `<button type="button" class="btn note" data-a="taxwhole">Считать на всю сумму…</button>`}` : "";
  if (locked() || (S.st === "signed" && id !== "disc")) {
    if (!set || exempt) return note && `<div class="row"><span class="n">${name}</span><span class="v">—</span></div>${note}`;
    return `<div class="row"><span class="n" data-r="${id}l">${name}${id === "tax" ? ` ${rate()}%` : id === "dep" && S.st === "signed" ? "" : pctWord(set, base, val)}</span><span class="v" data-r="${id}">${sum}</span></div>`;
  }
  const err = `<span class="cap bad er" data-r="${id}e" role="alert"></span>`, v = `<span class="v" data-r="${id}">${sum}</span>`;
  if (id === "tax") return `<div class="mr" data-mr="tax"><span class="w">${name}</span><span class="md"><button type="button" class="swt" role="switch" aria-checked="${!!set && !exempt}"${exempt ? " disabled" : ""} aria-label="Налог" data-a="taxsw"><i></i></button></span><span class="fv">${!set || exempt ? "" : part ? `<span class="ro">${rate()}%</span>` : `<input data-t="tax" inputmode="decimal" autocomplete="off" value="${rate()}" aria-label="Ставка налога, проценты"><em>%</em>`}</span>${exempt ? `<span class="v" data-r="tax">—</span>` : v}${err}${note}</div>`;
  const m = modeOf(id), b = (k, w, label) => `<button type="button" aria-pressed="${m === k}" aria-label="${name}: ${label}" data-a="mode:${id}:${k}">${w}</button>`;
  return `<div class="mr" data-mr="${id}"><span class="w">${name}</span><span class="md" role="group" aria-label="${name}: в чём считать">${b("pct", "%", "проценты")}${b("fixed", "$", "доллары")}</span><span class="fv"><input data-t="${id}" inputmode="decimal" autocomplete="off" value="${set ? (m === "pct" ? set.bps / 100 : money(val)) : ""}" aria-label="${name}, ${m === "pct" ? "проценты" : "доллары"}"></span>${v}${err}</div>`;
};
const pay = (t) => {
  if (!deal().length || tech()) return `<i id="pay" hidden></i>`;
  const R = (a, v, r, c = "") => `<div class="row ${c}"><span class="n">${a}</span><span class="v"${r ? ` data-r="${r}"` : ""}>${v}</span></div>`;
  const last = S.paid ? R(`Депозит получен ${S.paid.date}, ${S.paid.how}`, "−" + $$(S.paid.cents)) + (got() > S.paid.cents ? R("Оплачено по счёту", "−" + $$(got() - S.paid.cents)) : "") + R("Осталось получить", $$(t.total - got())) : S.dep ? R("Остаток после работы", $$(t.total - t.deposit), "left") : "";
  return `<section class="card tot" id="pay"><div class="th"><span>Клиент платит</span></div>
  ${R("Сумма позиций", $$(t.subtotal), "sub")}${modeRow("disc", t.subtotal, t.discount)}${modeRow("tax", 0, t.tax)}
  ${R("Итого", $$(t.total), "total", "sum")}
  ${S.paid ? "" : modeRow("dep", t.total, t.deposit)}${last}${deal().some((l) => l.optional) ? R("Если клиент включит всё на выбор — итог", $$(calc(deal().map((l) => ({ ...l, optional: false }))).t.total), "", "ifall") : ""}</section>`;
};
const own = (p) => {
  if (!deal().length || tech()) return `<i id="own" hidden></i>`;
  const miss = p.missing.filter((id) => !(deal().find((l) => l.id === id)?.group === W && wage())), bad = p.profitCents < 0;
  const r = (a, g) => { const c = p.costs.filter((x) => x.group === g).reduce((q, x) => q + x.costCents, 0); return c ? `<div class="row"><span class="n">${a}</span><span class="v">−${$$(c)}</span></div>` : ""; };
  return `<section class="card tot" id="own"><div class="th">${I("eyeOff")}<span>Только для вас</span><button type="button" class="help" data-a="sheet:own" aria-label="Как считается прибыль"><span>?</span></button></div>
  <div class="row"><span class="n">Выручка</span><span class="v">${$$(p.revenueCents)}</span></div>
  ${r("Материалы", M)}${r("Работа и зарплата", W)}${r("Другие расходы", "service")}
  <div class="row sum${bad ? " bad" : ""}"><span class="n">${bad ? "Убыток" : "Прибыль"}</span><span class="v">${miss.length ? (bad ? "от " : "до ") : ""}${$$(Math.abs(p.profitCents))}${miss.length ? "" : pct(Math.abs(p.profitCents), p.revenueCents)}</span></div>
  ${miss.length ? `<button type="button" class="row tap miss" data-a="${locked() ? "hint" : "fill"}:${miss[0]}"><span class="n">Не вписан расход: ${cnt(miss.length, "позиция", "позиции", "позиций")}</span></button>` : ""}</section>`;
};

/* ---- the estimate ---- */
// every date of the screen has one look: 12/30, the year only when it is another one
const sh = (iso) => `${+iso.slice(5, 7)}/${+iso.slice(8)}${iso.slice(0, 4) === TODAY.slice(0, 4) ? "" : "/" + iso.slice(2, 4)}`;
const status = () => expired() ? ["calendar", "Истекла", ""] : ({ draft: ["draft", "Черновик", ""], sent: ["send", `Отправлена ${S.sentAt}`, "info"], countersign: ["signature", "Ждёт вашей подписи", "warn"], signed: ["check", "Подписана", "ok"], declined: ["close", "Отклонена", "bad"] })[S.st];
const sentDays = () => days(TODAY) - days(`2026-${S.sentAt.replace(/^(\d+)\/(\d+)$/, (m, a, b) => `${a.padStart(2, "0")}-${b.padStart(2, "0")}`)}`);
const signer = () => S.signer || WHO;
const me = () => (tech() ? "Mike Reyes" : SIGNER);
const pair = (a, b) => `<div class="pr in">${a}${b}</div>`;
const btn = (act, word, c = "") => `<button type="button" class="big sec2 ${c}" data-a="${act}">${word}</button>`;
const signedPlate = (card, line) => {
  const sum = within(S.signedData, () => calc().t.total), t = within(S.agreed, () => calc().t), w = waiting(), last = S.cos[S.cos.length - 1];
  const title = line(`Подписана ${sh(S.signedAt)} · ${$$(sum)}`, "b") + (S.cos.some((c) => c.st === "agreed") ? line(`С изменениями заказа ${$$(t.total)}`, "b") : "");
  const keeps = `До согласия клиента действует ${$$(t.total)}`;
  const sentLine = w && line(`${I("send")}<span>На согласии с ${w.at}: <span class="nb">${pm(w.c.cents)}</span></span>`, "chip info");
  if (S.edit) { const c = changes(w ? w.to : S.agreed, data()); return card(title + (sentLine || "") + line(keeps, "cap"), c.changed ? btn("coback0", "Отменить правки") : ""); }
  const c = S.edData && changes(S.agreed, S.edData);
  const now = w ? sentLine : last?.st === "declined" ? line(`${I("close")}<span>Клиент отказался ${last.on}${last.why ? `: ${E(last.why)}` : ""}</span>`, "chip bad") : "";
  const mine_ = c ? line(`${w ? "Новые правки" : "Правки"} не отправлены: <span class="nb">${pm(c.cents)}</span>`) : "";
  const due_ = `<div id="due">К получению <b>${$$(due(t))}</b> · <span class="nb">оплачено ${got() ? $$(got()) : "$0"}</span></div>`;
  const bill_ = S.invs.filter((i) => i.kind === "fin").map((i) => line(`Счёт ${i.no} ${i.paid ? "оплачен" : "выставлен"} · <span class="nb">${$$(i.cents)}</span>`)).join("");
  return card(title + due_ + bill_ + now + mine_ + (w || c ? line(keeps, "cap") : ""), w ? pair(btn("coedit", "Внести изменения"), btn("sheet:coremind", "Напомнить")) : btn("coedit", "Внести изменения"));
};
// one plate for every status: the colour and the sign stay in the header, here is the matter and what to press
const strip = () => {
  if (tech()) return "";
  const card = (body, btns = "") => `<div class="card state" id="strip">${body}${btns}</div>`, line = (x, c = "") => `<div class="${c}">${x}</div>`;
  const back = btn("revoke", "Отозвать");
  if (S.st === "sent" && dirty()) return card(line(`Клиент видит прежнюю версию на ${$$(S.pubTotal)}`), pair(btn("sheet:discard", "Отменить правки"), expired() ? "" : back));
  if (expired()) return card(line(`Действовала до ${sh(S.pubValid ?? S.valid)}: клиент подписать уже не может`));
  if (S.st === "sent") return card(line(`${sentDays() >= 3 ? `Без ответа ${cnt(sentDays(), "день", "дня", "дней")} · ` : ""}${S.seen ? `Клиент открыл ${S.seen}` : "Клиент ещё не открывал"} · действует до ${sh(S.valid)}`) + line("Смету можно менять. Клиент увидит правки, когда вы их отправите", "cap"), back);
  const d = calc().t;
  if (S.st === "countersign") return card(line(`${E(signer())}: подпись ${sh(S.signedAt)}`) + line(`${won() ? `${E(won().name)} · ` : ""}итог ${$$(d.total)} · депозит ${$$(d.deposit)}`, "cap"), pair(btn("sheet:reopen", "Изменить"), btn("sheet:decline", "Отказать")));
  if (S.st === "signed") return signedPlate(card, line);
  if (S.st === "declined") return card(line(`Причина: ${E(S.decline || "не указана")}`));
  return "";
};
const mainBtn = () => {
  const none = !real().some((l) => !mine(l));
  if (S.st === "draft") return ["Отправить", "send", none];
  if (S.st === "sent") return dirty() ? ["Отправить изменения", "send", none || !dirty()] : expired() ? ["Отправить снова", "extend:15"] : ["Напомнить", "sheet:remind"];
  if (S.st === "countersign") return ["Подписать договор", "sheet:countersign"];
  if (S.st === "declined") return ["Изменить", "revise"];
  if (waiting()) return yes();
  return S.job ? ["Открыть работу", "openjob"] : ["Запланировать", "sheet:job"];
};
// a technician with the right to sign: the client on the spot (a sent one), or the company's side of a client-signed one
const techSigns = () => S.canSign && ((S.st === "sent" && !expired() && !dirty() && ready()) || S.st === "countersign");
// a company that takes a signature only: no spoken «yes»
const yes = () => (S.signOnly ? ["Подписать сейчас", "cosignnow"] : ["Клиент согласился", "coagree"]);
const coBar = () => {
  const c = edits(), w = waiting(), again = w && !changes(w.to, data()).changed, low = c.changed && c.now < got();
  const f = (a, v, x = "") => `<div class="${x}"><span class="cap">${a}</span><span class="b">${v}</span></div>`;
  return `<div class="bar co" id="bar"><div class="c1"><button type="button" class="add" data-a="sheet:add" aria-label="Добавить">${I("plus", "m")}</button><div class="dif">${f("Было", $$(c.was))}${f("Стало", $$(c.now))}${f("Разница", c.cents ? pm(c.cents) : "$0.00", "r")}</div></div>${low
    ? `<div class="low" role="alert">${I("alert")}<span>Клиент уже оплатил ${$$(got())}: итог не может быть меньше</span></div><button type="button" class="big sec2" data-a="openbill">Открыть счёт</button>`
    : `<div class="c2"><button type="button" class="big sec2" data-a="${yes()[1]}"${c.changed ? "" : " disabled"}>${yes()[0]}</button><button type="button" class="big pri" data-a="cosend"${c.changed && !again ? "" : " disabled"}>Отправить на согласие</button></div>`}</div>`;
};
const bar = (t) => {
  if (tech()) return `<div class="bar" id="bar"><div class="sm"><span class="cap">${S.st === "draft" ? "Отправит офис" : "Смету меняет офис"}</span></div>${techSigns() ? `<button type="button" class="big pri" data-a="signat">Подписать</button>` : ""}</div>`;
  if (S.st === "signed" && S.edit) return coBar();
  const b = mainBtn(), none = !real().some((l) => !mine(l)); return `<div class="bar" id="bar">${locked() ? "" : `<button type="button" class="add" data-a="sheet:add" aria-label="Добавить">${I("plus", "m")}</button>`}<div class="sm">${none ? `<span class="cap">Чтобы отправить, добавьте позицию</span>` : `<span class="cap">Итого</span><span class="b">${$$(t.total)}</span>`}</div><button type="button" class="big pri" data-a="${b[1]}"${b[2] ? " disabled" : ""}>${b[0]}</button></div>`;
};
const head = (title, sub, back, right = "<span class='sq gap'></span>") => `<header class="hd"><button type="button" class="sq" data-a="${back}" aria-label="Назад">${I("chevronLeft", "m")}</button><div class="c"><b>${title}</b>${sub}</div>${right}</header>`;
const who = () => `<div class="card who"><button type="button" data-a="client" class="n"><span class="av">${INI}</span><span><span class="b">${WHO}</span><span class="cap">${ADDR.replace(/, (.*)$/, (m, c) => ", " + c.replace(/ /g, "\u00a0"))}</span><span class="link">Карточка клиента</span></span></button><button type="button" class="sq" data-a="sheet:call" aria-label="Позвонить">${I("phone")}</button><button type="button" class="sq" data-a="sheet:sms" aria-label="Написать SMS">${I("message")}</button></div>`;
/* a row of a list: the sign, the word, the number; no arrow */
const rec = (a, ic, w, c, tone = "") => `<button type="button" data-a="${a}">${I(ic, "m")}<span class="n">${w}<span class="cap ${tone}">${c}</span></span></button>`;
const DIRS = ["Gutters", "Roofing", "Pressure washing"];
// the texts the company keeps for its documents: the first of the terms stands in every new estimate by itself
const TX = { notes: ["Примечания", "Примечание", [["Двор и парковка", "Please keep the driveway clear on the day of the work."], ["Собаки и калитка", "Please keep pets inside and leave the side gate unlocked."], ["Электричество", "We need access to a working outdoor outlet."]]], terms: ["Условия", "Условия", [["Основные условия", "The deposit is due at signing, the balance when the work is done. Extra work is agreed in writing before it starts."], ["Без депозита", "No deposit. Full payment is due the day the work is done."], ["Гарантия 5 лет", "Labor is covered by a 5-year warranty. Materials are covered by the manufacturer."]]] };
const texts = (k) => ((S.txt ??= {})[k] ??= TX[k][2].map(([name, text]) => ({ name, text })));
const dirs = () => (S.dirs ??= [...DIRS]);
const list = (title, rows, id) => `<section class="card lst"${id ? ` id="${id}"` : ""}><div class="th">${title}</div>${rows}</section>`;
/* a signed estimate: what is still owed, the invoices, the job and its visits */
const due = (t) => t.total - got();
const workBlock = () => {
  if (S.st !== "signed" || S.edit) return "";
  if (!S.visits) return waiting() && !tech() ? list("Работа", rec("sheet:job", "calendar", "Запланировать", "Даты ещё нет"), "work") : "";
  return `<section class="card lst" id="work"><div class="th">Выезды в плане</div>${rec("sheet:job", "calendar", S.job, "Gutters · Mike R.")}${S.visits > 1 ? rec("sheet:job", "calendar", "1/29/27, 9:00 AM", "Gutters · Mike R.") : ""}${tech() ? "" : `<button type="button" class="acc" data-a="visit">${I("plus", "m")}<span class="n">Ещё один выезд</span></button>`}</section>`;
};
const invoices = () => {
  if (S.st !== "signed" || tech() || S.edit) return "";
  const t = calc().t, rest = t.total - billed();
  return list("Счета по договору", `${S.invs.map((i) => (i.kind === "dep" ? rec("invoice", "receipt", `Депозит · ${$$(i.cents)}`, S.paid ? `${i.no} · Оплачен ${S.paid.date}` : `${i.no} · Ждёт оплаты`, S.paid ? "ok" : "") : rec("openbill", "receipt", `Остаток · ${$$(i.cents)}`, `${i.no} · ${i.paid ? "Оплачен 12/31" : "Ждёт оплаты"}`, i.paid ? "ok" : ""))).join("")}${S.paid || !S.depFix ? "" : `<button type="button" class="acc" data-a="sheet:paid">${I("dollar", "m")}<span class="n">Записать депозит</span></button>`}${rest > 0 ? `<button type="button" class="acc" data-a="sheet:bill">${I("plus", "m")}<span class="n">Выставить счёт<span class="cap">Осталось выставить ${$$(rest)}</span></span></button>` : ""}`, "inv");
};
const coWord = (c) => (c.st === "sent" ? ["send", `На согласии с ${c.at}`, "info"] : c.st === "agreed" ? ["check", `${c.via === "signed" ? "Клиент подписал" : "Согласовано устно"} ${c.on}`, "ok"] : ["close", `Отклонено ${c.on}`, "bad"]);
const coBlock = () => (S.st !== "signed" || S.edit || !S.cos.length ? "" : list("Изменения заказа", S.cos.map((c) => { const [ic, w, tone] = coWord(c); return tech() ? rec("hint:co", ic, `№${c.no}`, w, tone) : `<button type="button" data-a="sheet:coview:${c.id}">${I(ic, "m")}<span class="n">Изменение заказа №${c.no}<span class="cap ${tone}">${w}</span></span><span class="b">${pm(c.c.cents)}</span></button>`; }).join(""), "cos"));
// the job and the invoices have blocks of their own above: not said twice
const links = () => {
  const meas = rec("measure", "ruler", "Замер дома", "271 ft gutter, 6 downspouts · 12/28");
  const dir = tech() || S.st === "signed" || S.st === "countersign" ? rec("hint:dir", "tag", "Направление", E(S.dir)) : rec("sheet:dir", "tag", "Направление", E(S.dir));
  return list("Замер и направление", meas + dir, "links");
};
/* Good / Better / Best: tabs over the lines, as in the app */
const varsBlock = () => {
  if (!S.vars) return "";
  const w = won(), mark = (v) => (w ? (v === w ? `<span class="vr">${I("check")}Выбран</span>` : "") : v.rec ? `<span class="vr">${I("star")}Рекомендуем</span>` : "");
  return `<section class="vars" id="vars"><div class="vh"><span class="t">Варианты для клиента</span><button type="button" class="help" data-a="sheet:varhelp" aria-label="Как работают варианты"><span>?</span></button>${locked() ? "" : `<button type="button" class="sq dots" data-a="sheet:var" aria-label="Вариант «${E(curVar().name)}»">${I("more", "m")}</button>`}</div><div class="vtabs" role="group" aria-label="Варианты">${S.vars.map((v) => `<button type="button" aria-pressed="${v.id === S.cur}" data-a="var:${v.id}"><span class="vn">${E(v.name)}</span>${tech() ? "" : `<span class="vs">${$$(calc(varLines(v)).t.total)}</span>`}${mark(v)}</button>`).join("")}</div>${w && curVar() !== w ? `<div class="cap other"><b>Клиент не выбрал</b> этот вариант: только смотреть. Деньги — по «${E(w.name)}»</div>` : ""}</section>`;
};
const DRAW = { plan: "Схема на белом", photo: "На фото дома", none: "Без чертежа" };
const cut = (s) => E(s || "Не заполнено");
const days = (iso) => Math.round((Date.parse(iso) - Date.parse(TODAY)) / 864e5);
const inDays = (d) => new Date(Date.parse(TODAY) + d * 864e5).toISOString().slice(0, 10);
const validWord = () => `${sh(S.valid)} · ${cnt(days(S.valid), "день", "дня", "дней")}`;
const estimate = () => {
  const { t, p } = calc(), lk = locked(), s = status(), multi = secList().length > 1;
  const secHead = (x) => {
    const sum = tech() ? "" : `<span class="b">${$$(sumOf(S.lines.filter((l) => l.sectionId === x.id && !mine(l))))}</span>`, fold = S.fold["sec" + x.id], count = S.lines.filter((l) => l.sectionId === x.id && !blank(l)).length;
    return `<div class="sec"><button type="button" class="st0" data-a="fold:sec${x.id}" aria-expanded="${!fold}"><span class="n">${E(x.name)}${fold ? ` · ${count}` : ""}</span>${I(fold ? "chevronDown" : "chevronUp")}</button>${sum}${lk || !x.id ? "" : `<button type="button" class="sq dots" data-a="sheet:sec:${x.id}" aria-label="Действия с разделом «${E(x.name)}»">${I("more", "m")}</button>`}</div>`;
  };
  // a technician sees neither expenses nor hidden lines: these go as one «Other» row, as the client reads them
  const shown = (ls) => (tech() ? ls.filter((l) => !mine(l) && !l.hidden) : ls), other = (ls) => tech() && ls.some((l) => l.hidden && !mine(l));
  const lines = secList().map((x) => { const g = groups(x.id).filter(([, , ls]) => shown(ls).length || other(ls)), fold = multi && S.fold["sec" + x.id]; return `${multi ? secHead(x) : ""}${fold ? "" : g.map(([k, ti, ls]) => group(x.id + k, ti, shown(ls), other(ls), multi)).join("")}${multi && !g.length && !fold ? `<div class="cap none">В разделе пока нет позиций</div>` : ""}`; }).join("");
  const empty = S.lines.length ? "" : `<div class="card void"><div class="b">Позиций пока нет</div><div class="cap">Добавьте первую: впишите сами, возьмите из каталога или шаблона</div><button type="button" class="btn" data-a="sheet:add">Добавить</button></div>`;
  const dr = (k, w, v) => `<button type="button" data-a="${lk || S.st === "signed" ? "hint:doc" : "sheet:" + k}">${I({ title: "doc", draw: "eye", notes: "note", terms: "checklist", valid: "calendar" }[k], "m")}<span class="n">${w}<span class="cap${/^(title|notes|terms)$/.test(k) ? " full" : ""}">${v}</span></span></button>`;
  const more = tech() ? undefined : `<button type="button" class="sq" data-a="sheet:more" aria-label="Ещё">${I("more", "m")}</button>`;
  return `${head("Смета EST-0005", `<span class="st ${s[2]}">${I(s[0])}<span>${s[1]}</span><span id="saved"${S.saved ? "" : " hidden"}>· Сохранено</span></span>`, "leave", more)}
  <main><div class="cA">${strip()}${who()}${coBlock()}${workBlock()}</div>
  <div class="cB">${varsBlock()}${empty || lines}</div>
  <div class="cC">${pay(t)}${own(p)}${invoices(t)}
  ${tech() ? "" : list("Документ клиента", `${dr("title", "Название", cut(S.title))}${dr("draw", "Чертёж для клиента", DRAW[S.drawK])}${dr("notes", "Примечания", cut(S.notes))}${dr("terms", "Условия", cut(S.terms))}${dr("valid", "Действует до", validWord())}`)}${links()}</div></main>${bar(t)}`;
};

/* ---- the drawing the client gets: outline, whole feet, D1…, corners as dots ---- */
const drawing = (photo, words = ["Garage", "Gutter layout"], mini = false) => {
  const C = photo ? { g: "#4FC3FF", d: "#7CE08A", k: "#E2C15E", ink: "#FFFFFF" } : { g: "#0B6290", d: "#1F5A12", k: "#E2C15E", ink: "#15161A" };
  const u = 4, X = 40, Y = 36, P = (x, y) => [X + x * u, Y + y * u], H0 = Y + 90 * u + 6;
  const H = [[0, 0], [60, 0], [60, 44], [34, 44], [34, 32], [0, 32]], G = [[37, 60], [37, 81], [58, 81], [58, 60]];
  const path = (a, z) => "M" + a.map((q) => P(...q).join(" ")).join("L") + (z ? "Z" : "");
  const halo = photo ? ` stroke="#15161A" stroke-width="3.5" stroke-linejoin="round" paint-order="stroke"` : "";
  const T = (x, y, s, a = "middle", o = "") => { const [px, py] = P(x, y); return `<text x="${px + (a === "start" ? 9 : a === "end" ? -9 : 0)}" y="${py}" text-anchor="${a}" ${o}${halo}>${s}</text>`; };
  const dot = ([x, y]) => { const [a, b] = P(x, y); return `<circle cx="${a}" cy="${b}" r="4.5" fill="${C.k}" stroke="#15161A" stroke-width="1.5"/>`; };
  const D = (i, x, y, tx, ty, a) => { const [p, q] = P(x, y), [r, s] = P(tx ?? x, ty ?? y); return `<rect x="${p - 5}" y="${q - 5}" width="10" height="10" rx="1.5" fill="${C.d}" stroke="${photo ? "#15161A" : "#fff"}" stroke-width="1.5"/>${mini ? "" : `<text x="${r}" y="${s}" text-anchor="${a}" fill="${C.d}"${halo}>D${i}</text>`}`; };
  const L2 = (a, b) => `M${P(...a).join(" ")}L${P(...b).join(" ")}`, poly = (f, ...a) => `<path d="${path(a, 1)}" fill="${f}"/>`;
  // a stand-in for the aerial photo: lawn, driveway, trees, shaded roof slopes
  const ground = photo ? `<rect width="326" height="${H0}" rx="4" fill="#4F6B45"/><path d="M0 0h326v14H0z" fill="#5B774F"/>${poly("#9A9A94", [36, 44], [59, 44], [59, 90], [36, 90])}${[[6, 44, 15], [16, 58, 19], [4, 74, 17], [-5, 10, 10], [67, 56, 13]].map(([x, y, r]) => { const [a, b] = P(x, y); return `<circle cx="${a + 3}" cy="${b + 4}" r="${r}" fill="#2F4429"/><circle cx="${a}" cy="${b}" r="${r}" fill="#3F5C36"/>`; }).join("")}
   ${poly("#7F7770", [0, 0], [60, 0], [44, 16], [16, 16])}${poly("#6A635D", [0, 0], [16, 16], [0, 32])}${poly("#5E5852", [0, 32], [16, 16], [44, 16], [47, 19], [34, 32])}${poly("#746C66", [60, 0], [60, 44], [47, 31], [47, 19], [44, 16])}${poly("#665F59", [34, 32], [47, 19], [47, 31], [34, 44])}${poly("#544E49", [34, 44], [47, 31], [60, 44])}${poly("#6F6761", [37, 60], [47.5, 60], [47.5, 81], [37, 81])}${poly("#5B554F", [47.5, 60], [58, 60], [58, 81], [47.5, 81])}<path d="${L2([16, 16], [44, 16])}${L2([47, 19], [47, 31])}${L2([47.5, 60], [47.5, 81])}" stroke="#948B83" stroke-width="1.5"/>` : `<path d="${path(H, 1)}" fill="#F1F2F4"/><path d="${path(G, 1)}" fill="#F1F2F4"/>`;
  return `<svg class="dr" viewBox="${mini && !photo ? "26 26 254 348" : `0 0 326 ${H0}`}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${words[1]}" font-family="Inter,system-ui,sans-serif" font-size="13" font-weight="600" fill="${C.ink}">${ground}
  <path d="${path(H, 1)}${path(G)}" fill="none" stroke="${C.g}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>
  ${[...H, G[1], G[2]].map(dot).join("")}
  ${mini ? [D(1, 0, 5), D(2, 0, 27), D(3, 60, 5), D(4, 60, 38), D(5, 37, 76), D(6, 58, 76)].join("") : `${T(30, -4, "60 ft")}${T(60, 23, "44 ft", "start")}${T(48, 49.5, "26 ft")}${T(34, 39, "12 ft", "end")}${T(17, 37.5, "34 ft")}${T(0, 17, "32 ft", "end", `transform="rotate(-90 ${P(0, 16).join(" ")}) translate(18 -8)"`)}${T(37, 71.5, "21 ft", "end")}${T(47.5, 86.5, "21 ft")}${T(58, 71.5, "21 ft", "start")}${T(47.5, 68, words[0])}${D(1, 0, 5, 2.6, 6, "start")}${D(2, 0, 27, 2.6, 28, "start")}${D(3, 60, 5, 57.4, 6, "end")}${D(4, 60, 38, 57.4, 39, "end")}${D(5, 37, 76, 39.6, 77, "start")}${D(6, 58, 76, 55.4, 77, "end")}`}</svg>`;
};
const qtyOf = (re) => real().filter((l) => !mine(l) && !l.optional && l.group === M && re.test(l.name)).reduce((a, l) => a + (parseFloat(l.quantity) || 0), 0);
const legend = (photo, w, g, o, i) => {
  const lg = (svg, a, b, v) => `<div class="lg"><svg viewBox="0 0 28 20">${svg}</svg><div class="n"><span class="b">${a}</span><div class="m">${b}</div></div><span class="v">${v}</span></div>`;
  return `${lg(`<path d="M2 10h24" stroke="${photo ? "#1E8FCB" : "#0B6290"}" stroke-width="4" stroke-linecap="round"/>`, "Gutter", w[0], g + " ft")}${lg(`<rect x="9" y="5" width="10" height="10" rx="1.5" fill="${photo ? "#3FA850" : "#1F5A12"}"/>`, w[1], w[2], "6")}${lg(`<circle cx="14" cy="10" r="4.5" fill="#E2C15E" stroke="#15161A" stroke-width="1.5"/>`, w[3], w[4](o, i), o + i)}`;
};
const page2 = () => {
  if (S.drawK === "none") return "";
  const g = qtyOf(/^Gutter ·/), d = qtyOf(/^Downspout ·/), o = qtyOf(/^Outside/), i = qtyOf(/^Inside/), ph = S.drawK === "photo";
  const match = g === 271 && d === 60 && o === 7 && i === 1; // #5555: the page says it only when the drawing and the lines agree
  return `<h2>Your gutter layout</h2>${drawing(ph)}
  ${legend(ph, ["5″ K-Style, aluminum, white", "Downspouts, D1–D6", "2×3 corrugated, aluminum, white", "Corners", (a, b) => `${a} outside, ${b} inside`], 271, 7, 1)}
  <div class="lg"><div class="n m">${match ? `<span class="b ink">Only the marked edges are included.</span> ` : ""}Lengths are approximate, measured from a photo.</div></div>`;
};
const ready = () => real().some((l) => !mine(l)) && !gap() && !real().some(noPrice);
const clientDoc = () => {
  // with unsent edits the owner switches between what the client has and the new version
  if (S.scr === "doc" && S.st === "sent" && dirty() && S.docv === "pub") { const now = data(), o = S.open, u = S.ui; setData(S.pubData); const h = docBody(); setData(now); S.open = o; S.ui = u; return h; }
  if (S.st === "signed" && S.signedData) return within(S.signedData, docBody); // the document as signed, whatever changed since
  return docBody();
};
const docBody = () => {
  const signedDoc = S.st === "signed" || S.st === "countersign", keep = S.cur;
  if (S.vars && !signedDoc && S.docVar && S.docVar !== S.cur) pickVar(S.docVar);
  if (won()) pickVar(S.chosen);
  const pdf = S.scr === "pdf", unsent = S.st === "sent" && (S.docv === "pub" && S.scr === "doc" ? true : dirty()), old = unsent && S.docv === "pub" && S.scr === "doc";
  const signable = !signedDoc && !pdf && !unsent && ready() && (tech() ? techSigns() : S.st === "draft" || (S.st === "sent" && !expired()));
  const picked = (l) => signable && l.optional && S.pick[l.id];
  const { t } = calc(real().map((l) => (picked(l) ? { ...l, optional: false } : l)));
  const D = (l) => { const d = l.description?.trim(), open = !!S.docOpen?.[l.id] || pdf; return `<div class="d"><${d && !pdf ? `button type="button" data-a="more:${l.id}" aria-expanded="${open}"` : "div"} class="dh"><span class="nm">${nm(l.name || "Item")}</span>${d && !pdf ? I(open ? "chevronUp" : "chevronDown") : ""}</${d && !pdf ? "button" : "div"}>${d ? `<div class="m${open ? "" : " clip"}">${E(d)}</div>` : ""}<div class="fm"><span class="q">${formula(l)}</span><span class="s">${$$(ext(l))}</span></div>${l.optional ? (signable ? `<button type="button" class="opt" role="switch" aria-checked="${!!S.pick[l.id]}" data-a="dpick:${l.id}"><span>Optional extra · add +${$$(ext(l))}</span><i></i></button>` : `<div class="m">Your choice, not in the total yet</div>`) : ""}</div>`; };
  const R = (a, v, c = "") => `<div class="row ${c}"><span class="n">${a}</span><span class="v">${v}</span></div>`;
  const word = (d, base, c) => { const w = pctWord(d, base, c); return w.includes("≈") ? "" : w; };
  const sub = pdf ? "Файл для клиента" : S.st === "signed" ? "Подписанный документ" : signedDoc ? "Подпись клиента есть, ждёт вашей" : old ? "То, что у клиента сейчас" : unsent ? "Новая версия, клиент её ещё не видел" : "Без ваших расходов и прибыли";
  const choose = S.vars && !signedDoc ? `<h2>Choose an option</h2><div class="ch" role="radiogroup" aria-label="Choose an option">${S.vars.map((v) => `<button type="button" role="radio" aria-checked="${v.id === S.cur}" data-a="dvar:${v.id}"><i></i><span class="n">${E(v.name)}${v.rec ? `<span class="m">Recommended</span>` : ""}</span><span class="v">${$$(calc(varLines(v)).t.total)}</span></button>`).join("")}</div>` : S.vars ? `<h2>Option: ${E(curVar().name)}</h2>` : "";
  const body = secList().map((x) => { const g = groups(x.id).map(([k, ti, ls]) => { const c = ls.filter((l) => !blank(l) && !(mine(l) && l.hidden)).map((l) => (mine(l) ? { ...l, src: "own", unitCostCents: undefined } : l)); return [k, c.filter((l) => !l.hidden), sumOf(c.filter((l) => l.hidden)), sumOf(c.map((l) => (picked(l) ? { ...l, optional: false } : l)))]; }).filter((q) => q[1].length || q[2]); return `${x.id && secList().length > 1 && g.length ? `<h2 class="sh2">${E(x.name)}</h2>` : ""}${g.map(([k, ls, rest, total]) => `<h2>${GN[k][2]}</h2>${ls.map(D).join("")}${rest ? `<div class="d rest"><div class="fm"><span class="nm">Other ${GN[k][3]}</span><span class="s">${$$(rest)}</span></div></div>` : ""}<div class="sub"><span>${GN[k][2]} subtotal</span><b>${$$(total)}</b></div>`).join("")}`; }).join("");
  const by_ = signedDoc ? `<h2 id="sign">Signed</h2>${S.sig ? `<img class="sig" alt="Signature" src="${S.sig}">` : ""}<div>${E(signer())}, ${day(S.signedAt)}</div>${S.st === "signed" ? `<div class="m">For Your Company LLC: ${E(S.coSigner || SIGNER)}, ${day(S.signedAt)}</div>` : `<div class="m">Waiting for Your Company LLC to sign.</div>${tech() && S.canSign && !S.justSigned ? `<button type="button" class="big pri cs" data-a="sheet:countersign" lang="ru">Подписать договор</button>` : ""}`}` : "";
  const form = !signable ? "" : `<h2 id="sign">Signature</h2><div>By signing, you accept this estimate for ${$$(t.total)}${t.deposit ? `, deposit ${$$(t.deposit)}` : ""}.</div>
    <button type="button" class="opt consent" role="switch" aria-checked="${!!S.consent}" data-a="consent"><span><b>I agree to sign electronically and receive my copy electronically (E-SIGN)</b><span class="m">This consent is for this document only. You can sign on paper instead or ask Your Company LLC for a paper copy.</span></span><i></i></button>
    ${S.consent ? `<label class="pfd"><span>Your name</span><input id="sname" value="${E(S.sname ?? WHO)}" autocomplete="off"></label><div class="m">Enter your name and sign</div><canvas class="pad" aria-label="Sign here"></canvas><div class="sg"><button type="button" class="big cl" data-a="wipe">Clear</button><button type="button" class="big pri" data-a="signed" id="signb" disabled>Approve and sign</button></div>` : `<div class="m">Turn on the consent to see the signature field</div>`}`;
  const h = `${head(pdf ? "EST-0005.pdf" : "Как видит клиент", `<span class="st">${sub}</span>`, "est")}${unsent && !pdf ? `<div class="vsw"><div class="seg" role="group" aria-label="Какая версия">${[["pub", "Сейчас у клиента"], ["new", "Новая"]].map(([k, w]) => `<button type="button" aria-pressed="${S.docv === k}" data-a="docv:${k}">${w}</button>`).join("")}</div></div>` : ""}
  <article class="doc" lang="en"><div class="hd2"><div class="b">Your Company LLC<div class="m">CSLB #000000</div></div><div class="m r">EST-0005<br>${day(S.st === "draft" || S.sentAt === "12/31" ? TODAY : "2026-12-29")}</div></div>
  <h1>${E(S.title)}</h1><div class="m">${WHO}, ${ADDR}</div>
  ${choose}${body}
  <h2>You pay</h2>${t.discount || S.tax ? R("Subtotal", $$(t.subtotal)) : ""}${t.discount ? R("Discount" + word(S.disc, t.subtotal, t.discount), "−" + $$(t.discount)) : ""}${S.tax && S.taxMode !== "exempt" ? R(`Sales tax ${rate()}%`, $$(t.tax)) : ""}${R("Total", $$(t.total), "sum")}${S.paid && !signedDoc ? R("Deposit received", "−" + $$(S.paid.cents)) + R("Balance when the work is done", $$(t.total - S.paid.cents)) : t.deposit ? R(`Deposit${word(S.dep, t.total, t.deposit)} at signing`, $$(t.deposit)) + R("Balance when the work is done", $$(t.total - t.deposit)) : ""}
  <h2>Valid until</h2><div>${day(S.ext ? inDays(+S.ext) : S.valid)}</div>${S.notes ? `<h2>Notes</h2><div class="pre">${E(S.notes)}</div>` : ""}${S.terms ? `<h2>Terms</h2><div class="pre">${E(S.terms)}</div>` : ""}
  ${page2()}${by_}${form}</article>${S.justSigned && S.scr === "doc" ? `<div class="bar" id="done"><div class="sm"><span class="b">Подпись получена</span><span class="cap">Можно забрать телефон у клиента</span></div><button type="button" class="big pri" data-a="done">Готово</button></div>` : ""}`;
  if (S.cur !== keep) pickVar(keep);
  return h;
};
const measure = () => `${head("Замер", `<span class="st">12/28, по фото</span>`, "est")}<article class="doc"><h1>Gutters</h1><div class="m">${ADDR}</div>${drawing(false, ["Гараж", "Замер"])}${legend(false, ["5″ K-Style, aluminum, white", "Downspouts, D1–D6", "2×3 corrugated, вместе 60 ft", "Углы", (a, b) => `Внешних ${a}, внутренних ${b}`], 271, 7, 1)}</article>`;
/* the client's side of a change: what comes off and on, the former and the new total */
const draftCo = () => { const w = waiting(); return { id: null, no: w ? w.no : S.cos.length + 1, st: "draft", from: S.agreed, to: data(), c: edits() }; };
const seenCo = () => S.cos.find((c) => c.id === S.coSee) ?? draftCo();
const coRows = (c) => { const shown = c.rows.filter((r) => !r.l.hidden), rest = {}; c.rows.filter((r) => r.l.hidden).forEach((r) => { rest[r.l.group] = (rest[r.l.group] || 0) + r.cents; }); return [shown, Object.entries(rest)]; };
const coDoc = () => {
  const co = seenCo(), c = co.c, page = S.scr === "cpage", [rows, rest] = coRows(c), before = S.cos.some((x) => x.st === "agreed" && x.no < co.no);
  const R = (a, v, x = "") => `<div class="row ${x}"><span class="n">${a}</span><span class="v">${v}</span></div>`;
  const W = { out: "Removed", in: "Added", mod: "Changed", text: "Description changed" };
  const row = (r) => `<div class="d"><div class="dh"><span class="nm">${nm(r.l.name || "Item")}</span></div>${r.k !== "out" && r.l.description?.trim() && r.k !== "mod" ? `<div class="m">${E(r.l.description.trim())}</div>` : ""}<div class="fm"><span class="q">${W[r.k]}${r.k === "text" ? "" : ` · ${r.k === "mod" ? `${formula(r.was)}<br>now ${formula(r.l)}` : formula(r.l)}`}</span><span class="s">${pm(r.cents)}</span></div></div>`;
  const other = { material: "materials", labor: "labor", service: "services" };
  const signable = (page && co.st === "sent") || (S.coSign && co.st !== "agreed");
  const sign = co.st === "agreed" ? `<h2 id="sign">${co.via === "signed" ? "Signed" : "Agreed verbally"}</h2>${co.sig ? `<img class="sig" alt="Signature" src="${co.sig}">` : ""}<div>${co.via === "signed" ? `${E(co.name)}, ${day("2026-12-31")}` : `${day("2026-12-31")}, recorded by Your Company LLC`}</div>` : co.st === "declined" ? `<h2 id="sign">Declined</h2><div>${E(WHO)}, ${day("2026-12-31")}${co.why && co.by === "client" ? `<div class="m">${E(co.why)}</div>` : ""}</div>` : !signable ? "" : `<h2 id="sign">Signature</h2><div>By signing, you accept this change. Your new total is ${$$(c.now)}.</div>
    <button type="button" class="opt consent" role="switch" aria-checked="${!!S.consent}" data-a="consent"><span><b>I agree to sign electronically and receive my copy electronically (E-SIGN)</b><span class="m">This consent is for this document only. You can sign on paper instead or ask Your Company LLC for a paper copy.</span></span><i></i></button>
    ${S.consent ? `<label class="pfd"><span>Your name</span><input id="sname" value="${E(S.sname ?? WHO)}" autocomplete="off"></label><div class="m">Enter your name and sign</div><canvas class="pad" aria-label="Sign here"></canvas><div class="sg"><button type="button" class="big cl" data-a="wipe">Clear</button><button type="button" class="big pri" data-a="cosigned" id="signb" disabled>Approve and sign</button></div>` : `<div class="m">Turn on the consent to see the signature field</div>`}
    ${page ? `<button type="button" class="big cl dec" data-a="sheet:codecline:client">Decline this change</button>` : ""}`;
  const sub = page ? "По ссылке из сообщения" : co.st === "draft" ? "Клиент ещё не видел" : coWord(co)[1];
  return `${head(page ? "Экран клиента" : co.st === "draft" ? "Как увидит клиент" : "Как видит клиент", `<span class="st">${sub}</span>`, "coback")}<article class="doc" lang="en"><div class="hd2"><div class="b">Your Company LLC<div class="m">CSLB #000000</div></div><div class="m r">EST-0005<br>${day(TODAY)}</div></div>
  <h1>Change order #${co.no}</h1><div class="m">To estimate EST-0005, signed ${day(S.signedAt)}</div><div class="m">${WHO}, ${ADDR}</div>
  <h2>What changes</h2>${rows.map(row).join("")}${rest.map(([g, v]) => `<div class="d rest"><div class="fm"><span class="nm">Other ${other[g]}</span><span class="s">${pm(v)}</span></div></div>`).join("")}
  <h2>Your total</h2>${R(before ? "Total before this change" : "Signed total", $$(c.was))}${c.disc || c.tax ? R("Lines", pm(c.cents - c.disc - c.tax)) : R("This change", pm(c.cents))}${c.disc ? R("Discount", pm(c.disc)) : ""}${c.tax ? R("Sales tax", pm(c.tax)) : ""}${R("New total", $$(c.now), "sum")}${got() > (S.paid?.cents ?? 0) ? R("Paid", "−" + $$(got())) : S.paid ? R("Deposit received", "−" + $$(S.paid.cents)) : S.depFix ? R("Deposit", "−" + $$(S.depFix)) : ""}${R("Balance when the work is done", $$(c.now - (got() || (S.depFix ?? 0))))}
  <div class="m same">Everything else in the signed estimate stays the same.</div>${sign}</article>`;
};
const client = () => {
  const s = status(), { t } = calc(), [street, ...city] = ADDR.split(", ");
  const contact = (icon, a, b, act) => `<button type="button" data-a="${act}">${I(icon, "m")}<span class="n">${a}<span class="cap">${b}</span></span></button>`;
  const owed = S.st === "signed" ? due(t) : 0;
  return `<header class="hd"><button type="button" class="sq" data-a="openest" aria-label="Назад к смете">${I("chevronLeft", "m")}</button><div class="c"><b>Клиент</b></div><button type="button" class="sq" data-a="mock" aria-label="Изменить клиента">${I("pencil", "m")}</button></header><main id="cl">
  <div class="card cli"><span class="av">${INI}</span><b>${WHO}</b><span class="cap">Клиент · ${city.join(", ")}</span><div class="cb"><button type="button" class="big sec2" data-a="sheet:call">${I("phone")}Позвонить</button><button type="button" class="big sec2" data-a="sheet:sms">${I("message")}SMS</button></div></div>
  <section class="card lst">${contact("phone", TEL, "Телефон", "sheet:call")}${contact("mail", MAIL, "Email", "mailto")}${contact("pin", street, city.join(", "), "map")}${tech() ? "" : contact("dollar", `Должен ${$$(owed)}`, `Оплачено ${$$(S.st === "signed" ? got() : 0)}`, "mock")}</section>
  <section class="gr"><div class="gh"><span class="t">Сметы</span></div>${S.gone ? `<div class="card void"><div class="b">Смет пока нет</div><div class="cap">Создайте смету для этого клиента</div><button type="button" class="btn" data-a="newest">Новая смета</button></div>` : `<div class="ln"><button type="button" class="f" data-a="openest"><span class="one"><span class="nm">${E(S.title || "Без названия")}</span>${tech() ? "" : `<span class="s">${$$(t.total)}</span>`}</span><span class="pf ${s[2]}">${I(s[0])}EST-0005 · ${s[1]}${dirty() ? " · есть неотправленные правки" : ""}</span></button></div>`}</section></main>`;
};

/* ---- windows ---- */
// a menu row: the icon, the word, no arrow
const row = (a, ic, w, c, bad, dim, on) => `<button type="button" data-a="${a}" class="${bad ? "bad" : ""}${dim ? " dim" : ""}"${on === undefined ? "" : ` aria-pressed="${on}"`}>${I(ic, "m")}<span class="n">${w}${c ? `<span class="cap">${c}</span>` : ""}</span>${on ? I("check", "m") : ""}</button>`;
const lst = (...a) => `<div class="lst">${a.filter(Boolean).join("")}</div>`;
const form = (body, act, word = "Сохранить") => `<div class="fr">${body}<button type="button" class="big pri" data-a="${act}">${word}</button></div>`;
const inp = (lab, k, v, x = "") => `<label class="fd"><span>${lab}</span><input data-v="${k}" value="${E(v)}" autocomplete="off" ${x}></label>`;
const area = (lab, k, v) => `<label class="fd txt"><span>${lab}</span><textarea data-v="${k}" rows="4">${E(v)}</textarea></label>`;
const liveArea = (lab, k) => `<div class="fr">${area(lab, k, S[k]).replace("data-v=", "data-live=")}</div>`;
const CAT = [["Splash Block", "$18.50 за 1 ea", () => L("Splash Block", M, "ea", 6, 1850, 700)], ["Gutter Guard · 5″", "$6.00 за 1 ft", () => L("Gutter Guard · 5″ · Aluminum", M, "ft", 271, 600, 240)], ["Аренда подъёмника", "Ваш расход, $180.00", () => L("Аренда подъёмника", "service", "ea", 1, 0, 18000)]];
const why = () => (S.st === "signed" || S.st === "countersign" ? "signed" : S.st !== "draft" || S.everSent ? "sent" : null);
const sendText = (t) => `Your Company LLC: estimate for ${WHO}, ${$$(t.total)}. ${S.vars ? "Open, choose an option and sign" : "Open and sign"}: ${LINK}`;
const coText = () => { const c = edits(); return `Your Company LLC: a change to your order, ${pm(c.cents)}. New total ${$$(c.now)}. Open and sign: ${LINK}`; };
const coList = (c) => { const W = { out: "Убрано", in: "Добавлено", mod: "Изменено", text: "Новое описание" }, r = (a, v, x = "") => `<div class="row ${x}"><span class="n">${a}</span><span class="v">${v}</span></div>`; return `<div class="kv chg">${c.rows.map((q) => r(`<span class="cap">${W[q.k]}</span>${nm(q.l.name || "Без названия")}${q.k === "mod" ? `<span class="cap">${q.was.unitPriceCents === q.l.unitPriceCents ? `${E(q.was.quantity)} → ${E(q.l.quantity)} ${E(q.l.unit)}` : `${formula(q.was)} → ${formula(q.l)}`}</span>` : ""}`, pm(q.cents))).join("")}${c.disc ? r("Скидка", pm(c.disc)) : ""}${c.tax ? r("Налог", pm(c.tax)) : ""}${r("Было", $$(c.was), "first")}${r("Стало", $$(c.now))}${r("Разница", pm(c.cents), "sum")}</div>`; };
const msgBox = (text) => `<div class="fr msg"><label class="fd txt"><span>Сообщение клиенту</span><textarea data-v="msg"${S.sheet === "send" ? ' data-live="msg"' : ""} rows="3">${E(S.sheet === "send" ? S.msg ?? text : text)}</textarea></label></div>`;
// the two ways of the phone; without a network they are pale and say why
const ways = (a, link) => {
  const off = !navigator.onLine, why = "Нет сети — отправить нельзя";
  return lst(row(`${a}:SMS`, "message", `SMS · ${TEL}`, off ? why : "Откроется в «Сообщениях»", false, off), row(`${a}:Email`, "mail", `Email · ${MAIL}`, off ? why : "Откроется «Почта»", false, off), link && row("copy", "link", "Скопировать ссылку", off ? why : S.sheet === "cosend" ? "Изменение станет отправленным" : "Смета станет отправленной", false, off));
};
const catalog = () => [...CAT, ...S.catalog.map((c) => [c.name, `${$$(c.unitPriceCents)} за 1 ${E(c.unit)}`, () => ({ ...c, id: "l" + ++n, sectionId: undefined })])];
const sheets = () => {
  const { t, p } = calc(), lk = locked(), [k, id] = S.sheet.split(":"), clean = !dirty(), out = S.st === "sent";
  switch (k) {
    case "own": return ["Как считается прибыль", `<p><b>Выручка</b> — сколько платит клиент после скидки, без налога.</p><p><b>Материалы</b>, <b>Работа и зарплата</b>, <b>Другие расходы</b> — то, что вы вписали в «Ваш расход».</p><p>Остаток — ваша <b>прибыль</b>. В скобках её доля от выручки.</p><p><b>Расход отдельной строкой</b>: обычная позиция, где вписан «Ваш расход», а цены нет. Он сразу вычитается из прибыли, в «Итого» его нет. Чтобы клиент не видел строку, скройте её.</p><p><b>Скрытая позиция</b> остаётся в «Итого», прибыль не меняется. Клиент не видит названия: все скрытые в группе идут одной строкой «Other».</p><p>Если где-то расход не вписан, прибыль показана как «до»: на самом деле она меньше. Если зарплата записана расходом в группе «Работа», отдельный расход у работ не нужен.</p><p>Этот блок видите только вы.</p>`];
    case "more": if (S.st === "signed") { const c = S.edit && edits().changed; return ["Смета EST-0005", lst(
      c && row("colook", "eye", "Как увидит клиент"), c && !S.signOnly && edits().now >= got() && row("cosignnow", "signature", "Подписать изменение сейчас"),
      row("doc", "doc", "Подписанный документ"), !S.edit && waiting() && S.visits && row("openjob", "hammer", "Открыть работу"), !S.edit && row("copy", "link", "Копировать ссылку"), row("brief", "layers", "Позиции подробно", "", false, false, !S.brief), row("pdf", "receipt", "PDF"), row("sheet:tpl", "template", "Сохранить как шаблон"), row("sheet:help", "help", "Помощь"), !S.edit && row("trash", "trash", "Удалить", "Клиент подписал", false, true))]; }
    { const block = why(); return ["Смета EST-0005", lst(
      row("doc", "eye", "Как видит клиент"), (S.st === "draft" || (out && !expired())) && clean && row("signnow", "signature", "Подписать сейчас"), out && clean && !expired() && row("copy", "link", "Копировать ссылку"),
      data() !== S.opened && row("asopened", "undo", "Вернуть как было при открытии"), restored && S.st === "draft" && data() !== S.base && row("restart", "refresh", "Начать заново", "Продолжен черновик: вернуть, как было до него"), S.st === "draft" && row("sheet:client", "users", "Сменить клиента"),
      row("brief", "layers", "Позиции подробно", "", false, false, !S.brief), row("pdf", "doc", "PDF"), row("sheet:tpl", "template", "Сохранить как шаблон"), row("sheet:help", "help", "Помощь"),
      out && expired() && row("revoke", "unlink", "Отозвать ссылку", "", true), row("trash", "trash", "Удалить", block ? (block === "signed" ? "Клиент подписал" : "Уже отправляли клиенту") : "", !block, !!block))]; }
    case "help": return ["Помощь: смета", `<p><b>Где я.</b> Одна смета клиента: позиции, деньги и то, что получит клиент.</p><p><b>Для чего.</b> Посчитать работу, отправить на подпись и довести до оплаты.</p><p><b>Что делать.</b> Добавьте позиции через «＋», проверьте «Итого» и прибыль, нажмите «Отправить».</p><p><b>Где настроить.</b> Налог, депозит по умолчанию и условия — в настройках компании. <b>Связано:</b> замер внизу сметы, лид в карточке клиента.</p>`];
    case "blocked": { const signedNow = why() === "signed"; return ["Удалить нельзя", `<p>${signedNow ? "Клиент подписал — смету нужно хранить." : "Смету уже отправляли клиенту — удалить нельзя."}${signedNow ? (S.st === "signed" ? " Если работа отменяется — отмените работу." : " Если не нужна — откажите клиенту.") : out ? " Если не нужна — отзовите ссылку: клиент её уже не подпишет." : ""}</p>${S.st === "signed" ? form("", "openjob", "Открыть работу") : S.st === "countersign" ? form("", "sheet:decline", "Отказать") : out ? `<div class="fr">${btn("revoke", "Отозвать ссылку")}</div>` : ""}`]; }
    case "client": return ["Сменить клиента", lst(...CLIENTS.map((c, i) => row(`client2:${i}`, i === S.client ? "check" : "user", c[0], c[1])))];
    case "discard": return ["Отменить все правки после отправки?", `<p>Смета станет такой, какой её видит клиент. Ваши расходы останутся.</p><div class="pr"><button type="button" class="big sec2" data-a="shut">Отмена</button><button type="button" class="big red" data-a="discard">Отменить правки</button></div>`];
    case "add": return ["Добавить", lst(row("new", "plus", "Новая позиция"), row("sheet:cat", "catalog", "Из каталога"), row("sheet:tpls", "template", "Из шаблона"), S.st !== "signed" && row("sheet:sec", "sections", "Раздел", "Вторая работа в той же смете"), S.st !== "signed" && row("addvar", "copy", "Добавить вариант", S.vars ? `Копия варианта «${E(curVar().name)}»` : "Клиент выберет один из двух или трёх", false, S.vars?.length >= 3))];
    case "cat": return ["Из каталога", lst(...catalog().map((c, i) => row(`cat:${i}${id ? ":" + id : ""}`, "catalog", E(c[0]), c[1])))];
    case "start": return ["С чего начать?", lst(row("fromdraw", "ruler", "Из замера", "12/28, по фото: позиции и количества"), row("sheet:tpls", "template", "Из шаблона", "Позиции из сохранённой сметы"), row("sheet:cat", "catalog", "Из каталога", "Готовые позиции с ценами"), row("shut", "plus", "Пустая смета", "Позиции добавите сами"))];
    case "var": { const v = curVar(); return [`Вариант «${E(v.name)}»`, lst(row("recommend", "star", v.rec ? `Не рекомендовать «${E(v.name)}»` : `Рекомендовать «${E(v.name)}»`), row("sheet:varname", "pencil", `Переименовать «${E(v.name)}»`), row("delvar", "trash", `Удалить «${E(v.name)}»`, "", true))]; }
    case "varname": return ["Название варианта", form(inp("Название варианта", "v", curVar().name), "savevar", "Готово")];
    case "varhelp": return ["Как работают варианты", `<p>Клиент видит два или три варианта одной работы и выбирает один. Итог, депозит и прибыль считаются по каждому отдельно.</p><p><b>Добавить вариант</b> — в «＋»: копия того, что на экране, её меняют как хотят.</p><p><b>Рекомендуем</b> — клиент увидит эту пометку на своём языке.</p>`];
    case "linked": { const rows = linkedRows(+id); return ["Изменить и elbow, outlet, крепёж?", `<p>Downspout в этой позиции: ${id}, на чертеже: 6. Чертёж не изменится. Если меняли только длину — «Оставить».</p><div class="kv">${rows.map((r) => `<div class="row"><span class="n">${nm(r.l.name)}</span><span class="v">${r.from} → ${r.to} ${E(r.l.unit)}</span></div>`).join("")}</div>${pair(btn("shut", "Оставить"), `<button type="button" class="big pri" data-a="linked:${id}">Изменить</button>`)}`]; }
    case "dir": return ["Направление", lst(...[...dirs(), "Без направления"].map((d) => row(`dir:${d}`, d === S.dir ? "check" : "tag", E(d))), row("sheet:newdir", "plus", "Новое направление"))];
    case "newdir": return ["Новое направление", form(inp("Название", "v", "", 'maxlength="40" placeholder="Например, Siding"'), "adddir", "Добавить")];
    case "countersign": return ["Подписать договор", `<p>${won() ? `${E(won().name)} · ` : ""}итог <b>${$$(t.total)}</b> · депозит <b>${$$(t.deposit)}</b></p><p>Вы подписываете своим именем: ${me()}, от имени Your Company LLC.</p><div class="fr">${btn("countersign:saved", "Подписать сохранённой подписью")}<div class="cap">Или нарисуйте новую — она станет вашей сохранённой</div><canvas class="pad own" aria-label="Ваша подпись за компанию"></canvas>${pair(btn("wipe", "Стереть"), `<button type="button" class="big pri" data-a="countersign:drawn" id="signb" disabled>Подписать</button>`)}</div>`];
    case "reopen": return ["Изменить подписанное клиентом", `<p>Смета вернётся в черновик. Подпись клиента останется в истории; новую версию клиент подпишет заново.</p>` + form(inp("Причина, для команды", "v", ""), "reopen", "Вернуть в черновик")];
    case "decline": return ["Отказать", `<p>Клиент увидит, что компания отклонила смету. Лид не меняется.</p>` + form(inp("Причина", "v", ""), "decline", "Отказать")];
    case "rep": return ["Заменить на", lst(...catalog().map((c, i) => row(`repl:${id}:${i}`, "catalog", E(c[0]), c[1])))];
    case "tpls": return ["Из шаблона", lst(...S.tpls.map((x, i) => row(`tpl:${i}`, "template", E(x.name), cnt(x.lines.length, "позиция", "позиции", "позиций"))))];
    case "tpl": return ["Сохранить как шаблон", form(inp("Название шаблона", "v", S.title), "savetpl", "Сохранить шаблон")];
    case "line": { const l = by(id); return [nm(l.name || "Позиция"), lst(row(`sheet:rep:${id}`, "repeat", "Заменить"), row(`dup:${id}`, "copy", "Копия"), (away(l) ? row(`show:${id}`, "eye", "Показать клиенту") : row(`hide:${id}`, "eyeOff", "Скрыть от клиента")), row(`sheet:move:${id}`, "grip", "Переместить"), row(`tocat:${id}`, "catalog", "В каталог"), l.src && row(`incatalog:${id}`, "catalog", "Открыть в каталоге"), row(`del:${id}`, "trash", "Удалить", "", true))]; }
    case "move": return ["Переместить", lst(row(`move:${id}:-1`, "chevronUp", "Выше"), row(`move:${id}:1`, "chevronDown", "Ниже"), ...S.secs.filter((x) => x.id !== by(id).sectionId).map((x) => row(`tosec:${id}:${x.id}`, "sections", `В раздел «${E(x.name)}»`)), S.secs.length > 1 && by(id).sectionId && row(`tosec:${id}:`, "sections", "Без раздела"))];
    case "sec": { const x = S.secs.find((q) => q.id === id); return x ? ["Раздел", `<div class="fr">${inp("Название", "v", x.name).replace("data-v=", `data-live="sec:${id}" data-v=`)}</div>` + lst(S.secs.length > 1 && row(`movesec:${id}:-1`, "chevronUp", "Выше"), S.secs.length > 1 && row(`movesec:${id}:1`, "chevronDown", "Ниже"), S.secs.length > 1 && row(`delsec:${id}`, "trash", "Удалить раздел", "Позиции останутся в смете", true))] : ["Новый раздел", form(inp("Название", "v", ""), "savesec:", "Добавить раздел")]; }
    case "title": return ["Название", `<div class="fr">${inp("Название", "v", S.title).replace("data-v=", 'data-live="title" data-v=')}</div>`];
    case "notes": case "terms": { const ts = texts(k); return [TX[k][0], liveArea("Увидит клиент", k) + (ts.length ? `<div class="gt">Шаблоны</div>` : "") + `<div class="lst txl">${ts.map((x, i) => `<div class="tx"><button type="button" data-a="puttxt:${k}:${i}">${I("template", "m")}<span class="n">${E(x.name)}<span class="cap two">${E(x.text)}</span></span></button><button type="button" class="sq dots" data-a="sheet:txt:${k}-${i}" aria-label="Изменить шаблон «${E(x.name)}»">${I("more", "m")}</button></div>`).join("")}${row(`keeptxt:${k}`, "plus", "Сохранить как шаблон", "Этот текст пригодится в других сметах")}</div>`]; }
    case "keep": return ["Сохранить как шаблон", `<p class="txp">${E(S[id].trim())}</p>` + form(inp("Название шаблона", "v", ""), `savetxt:${id}`, "Сохранить шаблон")];
    case "txt": { const [w, i] = id.split("-"), x = texts(w)[+i]; return ["Шаблон", form(inp("Название", "v", x.name) + area("Текст", "w", x.text), `edittxt:${w}:${i}`) + lst(row(`deltxt:${w}:${i}`, "trash", "Удалить шаблон", "В сметах текст останется", true))]; }
    case "valid": return ["Действует до", `<div class="fr"><div class="days" role="group" aria-label="Сколько дней действует">${[7, 15, 30, 60].map((d) => `<button type="button" aria-pressed="${days(S.valid) === d}" data-a="days:${d}">${cnt(d, "день", "дня", "дней")}</button>`).join("")}</div><div class="r2"><label class="fd"><span>Дней</span><input data-live="ndays" inputmode="numeric" maxlength="3" value="${days(S.valid)}"></label><label class="fd"><span>Дата</span><input type="date" data-live="valid" value="${S.valid}" min="${TODAY}"></label></div></div>`];
    case "draw": return ["Чертёж для клиента", `<div class="tiles" role="radiogroup" aria-label="Чертёж для клиента">${[["photo", "На фото"], ["plan", "На белом"], ["none", "Без чертежа"]].map(([q, w]) => `<button type="button" role="radio" aria-checked="${S.drawK === q}" data-a="drawk:${q}"><span class="pic">${q === "none" ? `<span class="nop">${"<i></i>".repeat(5)}</span>` : drawing(q === "photo", undefined, true)}</span><span class="w">${S.drawK === q ? I("check") : ""}${w}</span></button>`).join("")}</div>
      <div class="ex"><div class="cap">${S.drawK === "none" ? "Страницы с чертежом не будет. Клиент увидит только позиции и цены" : "Так увидит клиент"}</div><article class="doc" lang="en">${S.drawK === "none" ? `${real().filter((l) => !mine(l) && !l.hidden).slice(0, 3).map((l) => `<div class="lg"><div class="n">${nm(l.name || "Item")}</div><span class="v">${$$(ext(l))}</span></div>`).join("")}<div class="lg"><div class="n m">…</div></div><div class="lg"><div class="n b">Total</div><span class="v">${$$(t.total)}</span></div>` : page2()}</article></div>`];
    case "send": {
      const ch = S.st !== "draft", zero = real().filter(zeroed).map((l) => nm(l.name || "Без названия")), held = zero.length && !S.force;
      const warn = (b) => `<div class="warnbox" role="alert">${I("alert")}<div>${b}</div></div>`, quiet = (b) => `<p class="cap quietp">${b}</p>`;
      const till = S.ext ? inDays(+S.ext) : S.valid < TODAY ? inDays(15) : null;
      return [expired() && !dirty() ? "Отправить снова" : ch ? "Отправить изменения" : "Отправить клиенту", `<p class="cap">${WHO} · клиент получит на английском</p><p>Клиент получит документ на <b>${$$(t.total)}</b>${t.deposit ? `, депозит <b>${$$(t.deposit)}</b>` : ""}${till ? `, новый срок <b>до ${sh(till)}</b>` : ""}.</p>${p.profitCents < 0 ? warn(`Смета в убыток: после ваших расходов не хватает ${$$(-p.profitCents)}`) : ""}${zero.length && !held ? quiet(`Клиент увидит $0.00: ${zero.join(", ")}`) : ""}${held ? warn(`Клиент увидит $0.00: ${zero.join(", ")}. Впишите цену или количество 0.`) + pair(btn("fixzero", "Изменить"), btn("force", "Отправить так")) : `${msgBox(sendText(t))}${lst(row("look", "eye", "Как увидит клиент"))}<div class="gt">Отправить</div>${ways("sent", !ch)}`}`];
    }
    case "cosend": return ["Отправить на согласие", `<p class="cap">${WHO} · клиент получит на английском</p>${coList(edits())}${msgBox(coText())}${lst(row("colook", "eye", "Как увидит клиент"))}<div class="gt">Отправить</div>${ways("sent", true)}`];
    case "coview": { const c = S.cos.find((x) => x.id === id), [ic, w, tone] = coWord(c); return [`Изменение заказа №${c.no}`, `<p class="chip ${tone}">${I(ic)}<span>${w}${c.why ? `: ${E(c.why)}` : ""}</span></p>${coList(c.c)}${lst(row(`cosee:${id}`, "eye", "Как видит клиент"), c.st === "sent" && row("sheet:codecline", "close", "Клиент отказался"), c.st === "sent" && row("corevoke", "unlink", "Отозвать", "Правки останутся у вас"))}`]; }
    case "codecline": return id ? ["Decline this change", form(inp("Reason (optional)", "v", ""), "codecline:client", "Decline")] : ["Клиент отказался", form(inp("Причина, если сказал", "v", ""), "codecline:me", "Записать отказ")];
    case "coremind": return ["Напомнить об изменении", ways("reminded")];
    case "bill": {
      const w = waiting(), last = S.cos[S.cos.length - 1], said = last?.st === "declined" && S.edData && !changes(last.to, S.edData).changed, c = w ? w.c : S.edData && !said ? changes(S.agreed, S.edData) : null, rest = t.total - billed(), r = (a, v, x = "") => `<div class="row ${x}"><span class="n">${a}</span><span class="v">${v}</span></div>`;
      return ["Выставить счёт", `${c ? `<div class="warnbox" role="alert">${I("alert")}<div>Клиент ещё не согласовал изменение <span class="nb">${pm(c.cents)}</span>. В счёт оно не войдёт${c.cents < 0 ? ": после согласия счёт уменьшится сам" : ""}</div></div>` : ""}<div class="kv">${r("Согласованная сумма", $$(t.total))}${billed() ? r("Уже выставлено", "−" + $$(billed())) : ""}${r("Счёт", $$(rest), "sum")}</div>${c ? pair(btn("coedit", "К изменениям"), `<button type="button" class="big pri" data-a="bill">Выставить</button>`) : form("", "bill", "Выставить счёт")}`];
    }
    // a stand-in for the phone's Messages or Mail: nothing is sent until «Отправить» there
    case "app": {
      const sms = id === "SMS", text = S.appKind === "co" ? coText() : S.appKind === "remind" ? `Your Company LLC: a reminder about your estimate: ${LINK}` : S.appKind === "coremind" ? `Your Company LLC: a reminder about the change to your order: ${LINK}` : S.msg ?? sendText(t);
      return [sms ? "Откроются «Сообщения»" : "Откроется «Почта»", `<p class="cap">Кому: ${sms ? TEL : MAIL}</p><p class="letter">${E(text)}</p>${pair(btn("shut", "Отмена"), `<button type="button" class="big pri" data-a="deliver:${id}">Отправить</button>`)}`];
    }
    case "check": return ["Проверьте перед подписью", `<p>Клиент увидит $0.00: ${real().filter(zeroed).map((l) => nm(l.name || "Без названия")).join(", ")}</p>${pair(btn("fixzero", "Изменить"), btn("signat", "Подписать так"))}`];
    case "remind": return ["Напомнить о смете", ways("reminded")];
    case "leave": return ["Клиент не видел ваших правок", lst(row("send", "send", "Отправить изменения"), row("keep", "check", "Оставить у себя", "Клиент продолжит видеть прежнюю версию"), row("drop", "undo", "Отменить правки", "", true))];
    case "call": return [WHO, `<div class="fr"><a class="big pri" href="tel:+15550100142" data-a="called">Позвонить ${TEL}</a></div>`];
    case "sms": return [`SMS, ${WHO}`, form(area("Сообщение", "v", ""), "smssent", "Отправить")];
    case "job": return [S.job ? "Перенести работу" : "Запланировать работу", form(`<div class="r2">${inp("Дата", "v", S.jobD || "2027-01-05", `type="date" min="${TODAY}"`)}${inp("Время", "w", S.jobT || "09:00", 'type="time"')}</div>`, "savejob", S.job ? "Перенести" : "Запланировать")];
    case "paid": return ["Записать депозит", form(`<div class="r2">${inp("Сумма, $", "w", money(t.deposit), 'inputmode="decimal" data-n="2"')}${pick("Способ", 'data-v="k"', [["Zelle", "Zelle"], ["чек", "Чек"], ["наличные", "Наличные"], ["карта", "Карта"]], "Zelle")}</div>${inp("Дата", "v", TODAY, `type="date" max="${TODAY}"`)}`, "savepaid", "Записать")];
  }
};

/* ---- drawing the page ---- */
// the panel of the prototype: every state of the estimate, folded into one button
const coNow = () => (S.st !== "signed" ? "" : S.edit ? "edit" : waiting() ? "sent" : S.invs.some((i) => i.kind === "fin" && i.paid) ? "paid" : S.invs.some((i) => i.kind === "fin") ? "billed" : { agreed: "agreed", declined: "declined" }[S.cos[S.cos.length - 1]?.st] || "signed");
const switches = () => {
  if (Q.has("bare") || S.scr !== "est") return "";
  const seg = (label, a, opts, v) => `<div class="pg"><span>${label}</span><div class="chips" role="group" aria-label="${label}">${opts.map(([k, w]) => `<button type="button" aria-pressed="${v === k}" data-a="${a}:${k}">${w}</button>`).join("")}</div></div>`;
  return `<div class="sw"><button type="button" class="btn" data-a="panel" aria-expanded="${!!S.panel}">Состояния</button></div>${S.panel ? `<div class="panel">${seg("Подписанная смета", "co", [["signed", "Подписана"], ["edit", "Вношу изменения"], ["sent", "На согласии"], ["agreed", "Клиент согласился"], ["declined", "Клиент отказался"], ["billed", "Счёт выставлен"], ["paid", "Счёт оплачен"]], coNow())}<button type="button" class="btn" data-a="cpage"${waiting() ? "" : " disabled"}>Экран клиента${waiting() ? "" : ": когда отправлено на согласие"}</button>${seg("Кто смотрит", "role", [["owner", "Владелец"], ["tech", "Мастер"]], S.role)}${seg("Согласие клиента", "signonly", [["off", "Можно устно"], ["on", "Только подпись"]], S.signOnly ? "on" : "off")}${seg("Пример", "demo", [["plain", "Обычная"], ["money", "Скидка и налог"], ["vars", "Три варианта"], ["secs", "Два раздела"]], S.demo || "plain")}<button type="button" class="btn" data-a="reset">Начать прототип заново</button></div>` : ""}`;
};
const draw = () => {
  setWho(S.client);
  S.lines.forEach((l) => { if (l.fresh && !l.groupSet && mine(l) && S.open !== l.id) l.group = "service"; }); // a new line that turned out an expense
  const f = document.activeElement?.dataset?.a, sh = S.sheet && sheets(), scr = { est: estimate, client, doc: clientDoc, pdf: clientDoc, measure, codoc: coDoc, cpage: coDoc }[S.scr];
  document.documentElement.classList.toggle("old", !!S.old);
  const keep = $(".sh")?.scrollTop ?? 0;
  root.innerHTML = `${switches()}<div class="app">${scr()}</div>${sh ? `<div class="scr" data-a="shut"></div><div class="sh" role="dialog" aria-modal="true" aria-label="${sh[0].replace(/"/g, "")}"><header><h2>${sh[0]}</h2><button type="button" data-a="shut" aria-label="Закрыть">${I("close", "m")}</button></header>${sh[1]}</div>` : ""}`;
  document.documentElement.classList.toggle("lockd", !!sh);
  if (sh) $(".sh").scrollTop = keep;
  touched();
  document.querySelectorAll("textarea").forEach(grow); pad(); lay();
  if (f) document.querySelector(`[data-a="${f}"]`)?.focus({ preventScroll: true });
};
const grow = (e) => { if (!e.offsetWidth) return; const min = e.rows > 1 ? 120 : 44; e.style.height = "auto"; e.style.height = Math.max(min, e.scrollHeight + 2) + "px"; };
let drawn = false;
const signState = () => { const b = $("#signb"), n = $("#sname"); if (b) b.disabled = !drawn || (!!n && n.value.trim().length < 2); };
const pad = () => {
  drawn = false; const c = $("canvas.pad"); if (!c) return; const r = c.getBoundingClientRect(), g = c.getContext("2d"); let on = false;
  c.width = r.width * 2; c.height = r.height * 2; g.scale(2, 2); g.lineWidth = 2.2; g.lineCap = g.lineJoin = "round"; g.strokeStyle = "#15161A";
  const at = (e) => { const b = c.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  c.onpointerdown = (e) => { on = true; c.setPointerCapture(e.pointerId); g.beginPath(); g.moveTo(...at(e)); };
  c.onpointermove = (e) => { if (!on) return; g.lineTo(...at(e)); g.stroke(); drawn = true; signState(); }; c.onpointerup = c.onpointercancel = () => { on = false; };
};
const by = (id) => S.lines.find((l) => l.id === id);
const val = (k = "v") => (document.querySelector(`.sh [data-v="${k}"]`)?.value ?? "").trim();
const hdrB = () => $(".hd")?.getBoundingClientRect().bottom ?? 0, barT = () => { const b = $("#bar"); return b && b.offsetHeight ? b.getBoundingClientRect().top : innerHeight; };
// the top row of an open line is never left under the header or behind the bottom bar
const inView = (e, low = barT() - 120) => { if (!e) return; const t = e.getBoundingClientRect().top; scrollBy(0, t - Math.max(hdrB() + 8, Math.min(t, low))); };
// folding keeps the line where the eyes are
const collapse = () => {
  const e = $(".ln.open"); if (!e) { S.open = null; return; }
  document.activeElement?.blur?.(); const r = e.getBoundingClientRect(), id = e.dataset.l; prune(); S.open = null; draw();
  const c = $(`.ln[data-l="${id}"]`); if (!c) return;
  if (r.bottom <= hdrB()) scrollBy(0, c.offsetHeight - r.height);
  else if (r.top < innerHeight) { scrollBy(0, c.getBoundingClientRect().top - r.top); inView(c, barT() - c.offsetHeight - 8); }
};
const focus = (sel) => { draw(); const f = document.querySelector(sel); if (f) { f.scrollIntoView({ block: "center" }); f.focus({ preventScroll: true }); inView(f.closest(".ln"), innerHeight); } return true; };
const top = () => { draw(); scrollTo(0, 0); return true; };
// a catalog line without a price is a forgotten price, unless the entry itself is an expense
const isExp = (l) => !l.unitPriceCents && l.unitCostCents > 0 && !l.src;
const add = (...ls) => { prune(); S.lines.push(...ls); S.sheet = null; S.fold = {}; S.open = ls[0].id; return focus(".ln.open textarea"); };
const lastSec = () => S.secs[S.secs.length - 1].id;
const gap = () => { for (const l of real()) { if (!mine(l) && (!l.name.trim() || !parseFloat(l.quantity))) return !l.name.trim() ? [l, "name", "Впишите название позиции"] : [l, "qty", "Впишите количество"]; } for (const l of real()) { if (mine(l)) continue; if (!l.name.trim()) return [l, "name", "Впишите название позиции"]; if (noPrice(l)) return [l, "price", l.src ? "Впишите цену, и смету можно отправить" : "Впишите цену или свой расход"]; if (!mine(l) && !parseFloat(l.quantity)) return [l, "qty", "Впишите количество"]; } };
const linkedRows = (drops) => [[/^Elbow A/, 3], [/^Downspout Strap/, 3], [/^Outlet/, 1]].flatMap(([re, k]) => { const l = real().find((x) => re.test(x.name)), from = l && parseFloat(l.quantity); return l && from !== drops * k ? [{ l, from, to: drops * k }] : []; });
const gate = (next) => { prune(); const g = gap(); if (g && g[1] !== "price") { S.open = g[0].id; S.fold = {}; S.sheet = null; S.editing = S.st !== "draft"; say(g[2]); return focus(`.ln.open [data-f="${g[1]}"]`); } hush(); const [k, a] = next.split(":"); if (k === "sheet") { S.sheet = a; return; } return act[k](); };
const need = (k, m) => { const f = document.querySelector(`.sh [data-v="${k}"]`), b = f.closest(".fd"); f.closest(".sh").querySelectorAll(".er").forEach((x) => x.remove()); b.classList.add("err"); (b.closest(".r2") || b).insertAdjacentHTML("afterend", `<div class="cap bad er" role="alert">${m}</div>`); f.focus(); return true; };
const cents = (s) => Math.round(parseFloat(s) * 100) || 0;
const revert = () => {
  const cur = S.lines, was = JSON.parse(S.pubData), now = (id) => cur.find((l) => l.id === id);
  setData(S.pubData);
  const kept = was[0].flatMap((p) => { const c = now(p.id); if (mine(p) && p.hidden) return c ? [{ ...c, hidden: true }] : []; const q = { ...p }; if (c && mine(c) === mine(p)) { if (c.unitCostCents === undefined) delete q.unitCostCents; else q.unitCostCents = c.unitCostCents; } return [q]; });
  const added = cur.filter((c) => mine(c) && c.hidden && !was[0].some((p) => p.id === c.id));
  S.lines = [...kept, ...added.map((l) => (l.sectionId === "" || S.secs.some((x) => x.id === l.sectionId) ? l : { ...l, sectionId: S.secs[0].id }))];
};
const mark = () => { S.wasSent = S.st !== "draft"; if (S.ext) S.valid = inDays(+S.ext); else if (S.valid < TODAY) S.valid = inDays(15); S.ext = null; S.msg = null; S.force = false; S.everSent = true; S.st = "sent"; S.sentAt = "12/31"; S.seen = null; S.editing = false; S.open = S.sheet = null; publish(); S.base = data(); };
const putCo = (x) => { const w = waiting(), co = { ...draftCo(), id: w?.id ?? "c" + ++n, at: "12/31", ...x }; if (w) Object.assign(w, co); else S.cos.push(co); S.edit = false; S.edData = null; return S.cos.find((c) => c.id === co.id); };
const pushCo = (via) => { const u = snap(); putCo({ st: "sent" }); S.sheet = null; S.scr = "est"; show(S.agreed); draw(); scrollTo(0, 0); say(`Отправлено на согласие: ${via}`, u); return true; };
// as the app does it today: an unpaid invoice of the balance goes up or down with the change; a paid one is not touched, more work is a new invoice
const rebill = (d) => {
  const f = S.invs.find((i) => i.kind === "fin" && !i.paid), paid = S.invs.some((i) => i.kind === "fin" && i.paid);
  if (f) { f.cents = Math.max(0, f.cents + d); if (!f.cents) { S.invs = S.invs.filter((i) => i !== f); return `. Счёт ${f.no} снят`; } return `. Счёт ${f.no} теперь ${$$(f.cents)}`; }
  if (paid && d > 0) { S.invs.push({ no: "INV-0113", cents: d, kind: "fin" }); return `. Новый счёт INV-0113 на ${$$(d)}`; }
  return "";
};
// the client's yes: the change is in force, the signed document stays as it is, an unpaid invoice of the balance grows with it
const agreeCo = (co, via, x = {}) => { Object.assign(co, x, { st: "agreed", via, on: "12/31" }); const later = S.edit ? null : S.edData; S.agreed = co.to; S.edit = false; S.edData = later && changes(S.agreed, later).changed ? later : null; const bill = rebill(co.c.cents); show(S.agreed); return bill; };
const lowCo = (c) => c.now < got();
const act = {
  st: (k) => { prune(); stage(k); S.saved = false; S.opened = null; S.open = S.sheet = null; S.scr = "est"; hush(); if (S.st !== "draft") publish(); if (S.st === "signed") seal(); S.base = data(); S.opened = data(); },
  panel: () => { S.panel = !S.panel; },
  role: (k) => { prune(); S.role = k; S.open = null; },
  sign: (k) => { S.canSign = k !== "off"; },
  cotax: (k) => { S.coTax = k !== "off"; S.taxMode = k === "exempt" || k === "partial" ? k : "normal"; if (k === "off" || k === "exempt") S.tax = undefined; else if (k === "partial" && !S.tax) S.tax = { ppm: TAX_PPM }; },
  demo: (k) => {
    if (k === "new") { S.demo = k; return act.newest(); }
    const base = JSON.parse(DRAWN); S.disc = S.tax = undefined; S.dep = { kind: "pct", bps: 1000 }; S.depFix = null; S.edit = false; S.edData = null;
    S.demo = k; S.vars = null; S.cur = null; S.docVar = null; S.pick = {}; S.open = null; S.fold = {};
    S.secs = [{ id: "s1", name: "Gutters" }]; S.lines = base.filter((l) => l.sectionId === "s1");
    if (k === "vars") {
      const copy = () => S.lines.map((l) => ({ ...l, id: "l" + ++n })), guard = () => L("Gutter Guard · 5″ · Aluminum", M, "ft", 271, 600, 240, { src: "catalog" });
      const better = [...copy(), guard()], best = [...copy().map((l) => (/^Gutter ·/.test(l.name) ? { ...l, unitPriceCents: 1250, unitCostCents: 780, name: "Gutter · 6″ · K-Style · Copper look · 0.032″" } : l)), guard()];
      S.vars = [{ id: "v1", name: "Good", lines: S.lines }, { id: "v2", name: "Better", rec: true, lines: better }, { id: "v3", name: "Best", lines: best }]; S.cur = "v1"; S.chosen = "v2";
    }
    S.lines.forEach((l) => { if (l.drawn) l.quantity = String(l.drawn); delete l.drawn; delete l.newPrice; });
    if (k === "marks") { const g = S.lines.find((l) => /^Gutter ·/.test(l.name)), h = S.lines.find((l) => /^Hidden Hanger/.test(l.name)); if (g) Object.assign(g, { drawn: 271, quantity: "238" }); if (h) h.newPrice = 96; }
    if (k === "secs") { S.secs.push({ id: "s2", name: "Fascia repair" }); S.lines = [...S.lines, L("Fascia board · 2×6", M, "ft", 40, 900, 420, { sectionId: "s2", src: "catalog" }), L("Fascia replacement", W, "ft", 40, 700, null, { sectionId: "s2", src: "catalog" })]; }
    if (k === "money") { S.disc = { kind: "pct", bps: 500 }; S.tax = { ppm: TAX_PPM }; }
    if (S.st === "signed") act.co("signed", true);
  },
  // the states to look at: each is made by the same steps a person takes
  co: (k, ready) => {
    if (!ready) { S.st = "draft"; act.demo(S.demo || "plain"); }
    act.st("signed"); S.paid = { cents: S.depFix, how: "Zelle", date: "12/30" }; S.jobD = "2027-01-28"; S.jobT = "09:00"; S.job = "1/28/27, 9:00 AM"; S.visits = 1; S.ui = {};
    if (k === "signed") return;
    if (k === "billed" || k === "paid") { S.invs.push({ no: "INV-0112", cents: calc().t.total - billed(), kind: "fin", ...(k === "paid" ? { paid: true } : {}) }); return; }
    enter(); S.lines = S.lines.filter((l) => !/^Flashing|Flashing ·/.test(l.name)); touched();
    if (k === "edit") return;
    const co = putCo({ st: "sent" }); show(S.agreed);
    if (k === "agreed") agreeCo(co, "verbal");
    if (k === "declined") { Object.assign(co, { st: "declined", on: "12/31", why: "Хочу оставить flashing" }); S.edData = co.to; }
  },
  signonly: (k) => { S.signOnly = k === "on"; },
  coedit: () => { hush(); S.sheet = null; enter(); return top(); },
  coback0: () => { const u = snap(), w = waiting(); show(withOwn(w ? w.to : S.agreed, data())); say("Правки отменены", u); },
  cosend: () => { const g = gap(); if (g && (g[1] !== "price" || g[0].src)) { S.open = g[0].id; S.fold = {}; say(g[2]); return focus(`.ln.open [data-f="${g[1]}"]`); } prune(); hush(); S.msg = null; S.sheet = "cosend"; },
  coagree: () => {
    const g = S.edit && gap(); if (g && (g[1] !== "price" || g[0].src)) { S.open = g[0].id; S.fold = {}; say(g[2]); return focus(`.ln.open [data-f="${g[1]}"]`); }
    prune(); const c = S.edit ? edits() : waiting().c;
    if (lowCo(c)) { say(`Клиент уже оплатил ${$$(got())}: итог не может быть меньше`, () => act.openbill(), "Открыть счёт"); return; }
    const u = snap(), co = S.edit ? putCo({ st: "sent" }) : waiting(); bill = agreeCo(co, "verbal"); draw(); scrollTo(0, 0); say(`Изменение заказа №${co.no} согласовано. Новая сумма ${$$(c.now)}${bill}`, u); return true;
  },
  cosee: (id) => { S.coSee = id; S.coSign = false; S.back2 = S.sheet; S.sheet = null; S.scr = "codoc"; return top(); },
  cosignnow: () => { const g = S.edit && gap(); if (g && (g[1] !== "price" || g[0].src)) { S.sheet = null; S.open = g[0].id; return focus(`.ln.open [data-f="${g[1]}"]`); } prune(); S.coSee = S.edit ? null : waiting()?.id ?? null; S.coSign = true; S.consent = false; S.sname = null; S.back2 = null; S.sheet = null; S.scr = "codoc"; draw(); $("#sign").scrollIntoView({ block: "start" }); return true; },
  cpage: () => { const w = waiting(); if (!w) return; exitEdit(); S.coSee = w.id; S.coSign = false; S.consent = false; S.sname = null; S.back2 = null; S.scr = "cpage"; return top(); },
  cosigned: () => {
    const name = $("#sname").value.trim(); if (!drawn || name.length < 2 || !S.consent) return true;
    const sig = $("canvas.pad").toDataURL(), co = S.cos.find((c) => c.id === S.coSee) ?? putCo({ st: "sent" });
    S.coSee = co.id; agreeCo(co, "signed", { sig, name }); S.coSign = false; draw(); $("#sign").scrollIntoView({ block: "center" }); return true;
  },
  codecline: (who) => { const co = waiting(), why = val(), u = snap(); Object.assign(co, { st: "declined", on: "12/31", why, by: who }); S.edData ??= co.to; S.sheet = null; if (who === "client") return; S.scr = "est"; draw(); scrollTo(0, 0); say("Отказ клиента записан", u); return true; },
  corevoke: () => { const u = snap(), co = waiting(); S.edData ??= co.to; if (!changes(S.agreed, S.edData).changed) S.edData = null; S.cos = S.cos.filter((c) => c !== co); S.sheet = null; say("Отозвано: клиент по ссылке изменение не откроет", u); return top(); },
  bill: () => { const u = snap(), c = calc().t.total - billed(); S.invs.push({ no: "INV-0112", cents: c, kind: "fin" }); S.sheet = null; say(`Счёт INV-0112 на ${$$(c)}`, u); },
  openbill: () => { say(`В приложении откроется счёт ${S.invs[S.invs.length - 1].no}`); },
  toast: () => { const f = toast?.fn; hush(); f?.(); }, shut: () => shut(), sheet: (k, id) => { hush(); if (k === "add") prune(); if (k === "title") S.was = S.title; S.sheet = id ? `${k}:${id}` : k; draw(); const f = $(".sh [data-v]"); if (f && !/date/.test(f.type)) f.focus(); return true; },
  open: (id) => { prune(); S.open = id; }, close: () => { collapse(); return true; }, fold: (k) => { S.fold[k] = !S.fold[k]; },
  hint: (id) => { if (tech()) say("Смету меняет офис"); else if (S.st === "signed") { if (id === "doc" || id === "dir") say("Подписано вместе со сметой"); else if (S.vars && curVar() !== won()) say("Клиент не выбрал этот вариант"); else say("Смета подписана", () => { enter(); if (by(id)) { S.open = id; draw(); inView($(`.ln[data-l="${id}"]`)); } }, "Внести изменения"); } else say(S.st === "countersign" ? "Клиент уже подписал. Чтобы изменить, нажмите «Изменить»" : S.st === "declined" ? "Чтобы изменить, нажмите «Изменить»" : "Чтобы изменить, нажмите «Изменить»"); },
  // hiding is not a discount: the price stays in the total, only the name goes from the client's document
  see: (id) => {
    const l = by(id), was = calc().t.total, u = snap();
    if (l.hidden) { delete l.hidden; say("Клиент снова видит", u); return; }
    const opt = l.optional; l.hidden = true; l.optional = false; const d = calc().t.total - was;
    say(opt ? `Скрыто. «На выбор клиента» выключено: скрытое клиент выбрать не может. Теперь в «Итого»${d ? ": +" + $$(d) : ""}` : "Скрыто от клиента", u);
  },
  hide: (id) => { S.sheet = null; act.see(id); },
  show: (id) => { S.sheet = null; act.see(id); },
  optl: (id) => { const l = by(id); if (mine(l) || l.hidden) return; l.optional = !l.optional; },
  del: (id) => { const u = snap(), l = by(id), b = blank(l); S.lines = S.lines.filter((x) => x !== l); S.open = S.sheet = null; if (!b) say("Удалено", u); },
  dup: (id) => { const l = by(id), c = { ...l, id: "l" + ++n }; S.lines.splice(S.lines.indexOf(l) + 1, 0, c); S.open = c.id; S.sheet = null; say("Копия добавлена", () => { S.lines = S.lines.filter((x) => x.id !== c.id); S.open = null; }); },
  repl: (id, i) => { const u = snap(), l = by(id), { id: _, quantity, sectionId, ...from } = catalog()[i][2](); const c = { id: l.id, quantity: l.quantity, sectionId: l.sectionId, ...from }; if (isExp(c)) c.hidden = true; else c.src = "catalog"; if (l.optional && !mine(c)) c.optional = true; if (l.hidden) c.hidden = true; S.lines.splice(S.lines.indexOf(l), 1, c); S.sheet = null; say("Позиция заменена", u); },
  tocat: (id) => { const u = snap(), l = by(id); S.sheet = null; if (catalog().some((c) => c[0] === l.name)) { say("Уже есть в каталоге"); return; } const { id: _, sectionId, optional, hidden, fresh, groupSet, ...item } = l; S.catalog.push(item); say("Добавлено в каталог", u); },
  move: (id, d) => { const u = snap(), l = by(id), peers = S.lines.filter((x) => x.sectionId === l.sectionId && x.group === l.group), j = peers.indexOf(l) + +d; S.sheet = null; if (j < 0 || j >= peers.length) { say(+d < 0 ? "Позиция уже первая в группе" : "Позиция уже последняя в группе"); return; } const a = S.lines.indexOf(l), b = S.lines.indexOf(peers[j]); [S.lines[a], S.lines[b]] = [S.lines[b], S.lines[a]]; say("Порядок изменён", u); },
  tosec: (id, sec) => { const u = snap(); by(id).sectionId = sec; S.sheet = null; say("Позиция перенесена", u); },
  mode: (id, k) => {
    const { t } = calc(); if (k === modeOf(id)) return true; prune();
    const d = S[id], c = id === "disc" ? t.discount : t.deposit, base = id === "disc" ? t.subtotal : t.total;
    S.ui[id] = k;
    if (d && k !== (d.as || d.kind)) { if (k === "fixed") S[id] = { kind: "fixed", cents: c }; else { const bps = Math.round((c / base) * 10000); S[id] = Math.round((base * bps) / 10000) === c ? { kind: "pct", bps } : { kind: "fixed", cents: c, as: "pct", bps, base }; } }
    draw(); if (!S[id]) document.querySelector(`[data-t="${id}"]`)?.focus({ preventScroll: true }); return true;
  },
  taxsw: () => { prune(); S.tax = S.tax ? undefined : { ppm: S.memo.tax ?? TAX_PPM }; },
  fill: (id) => { S.open = id; S.fold = {}; return focus('.ln.open [data-f="cost"]'); },
  send: () => { S.force = false; return gate("sheet:send"); },
  signnow: () => gate(real().some(zeroed) ? "sheet:check" : "signat"),
  signat: () => { S.sheet = null; S.scr = "doc"; S.consent = false; S.sname = null; S.docVar = S.cur; draw(); $("#sign").scrollIntoView({ block: "start" }); return true; },
  force: () => { S.force = true; },
  fixzero: () => { const l = real().find(zeroed); S.sheet = null; if (!l) return; S.open = l.id; S.fold = {}; S.editing = S.st !== "draft"; say("Впишите цену"); return focus('.ln.open [data-f="price"]'); },
  look: () => { S.sheet = null; S.fromSend = true; S.docv = "new"; S.scr = "doc"; return top(); },
  // the phone's window first: «Отправлена» only after its own «Отправить»; no network — nothing changes
  sent: (via) => { if (!navigator.onLine) return true; // the row is pale and says why
     S.appKind = S.sheet === "cosend" ? "co" : "send"; S.sheet = "app:" + via; },
  reminded: (via) => { if (!navigator.onLine) return true;
     S.appKind = S.sheet?.startsWith("coremind") ? "coremind" : "remind"; S.sheet = "app:" + via; },
  deliver: (via) => {
    if (!navigator.onLine) { say("Нет сети: ничего не отправлено"); return; }
    if (S.appKind === "co") return pushCo(via);
    if (S.appKind !== "send") { S.sheet = null; say(`Напоминание отправлено: ${via}`); return; }
    mark(); say(`${S.wasSent ? "Изменения отправлены" : "Смета отправлена"}: ${via}`); return top();
  },
  colook: () => { S.back2 = S.sheet === "cosend" ? "cosend" : null; S.coSee = null; S.coSign = false; S.sheet = null; S.scr = "codoc"; return top(); },
  coback: () => { S.scr = "est"; S.coSign = false; S.sheet = S.back2; S.back2 = null; return top(); },
  takeprice: (id) => { const u = snap(), l = by(id); l.unitPriceCents = l.newPrice; delete l.newPrice; say("Взята новая цена", u); },
  keepprice: (id) => { const u = snap(); delete by(id).newPrice; say("Оставлена ваша цена", u); },
  incatalog: () => { S.sheet = null; say("В приложении откроется эта позиция каталога"); },
  // as in the app: the copied link is a sent estimate, and «Вернуть» takes it back
  copy: () => {
    if (!navigator.onLine && S.st === "draft") { say("Нет сети: ссылку не создать, смета остаётся черновиком"); return; }
    const co = S.sheet === "cosend";
    const ok = () => {
      if (co) { pushCo("ссылка"); draw(); return; }
      if (S.st !== "draft") { say("Ссылка скопирована"); return; }
      const u = snap(); mark(); draw(); say("Ссылка скопирована. Смета отмечена отправленной", u);
    };
    const old = () => { const x = document.createElement("textarea"); x.value = LINK; document.body.append(x); x.select(); const r = document.execCommand("copy"); x.remove(); r ? ok() : say(`Не скопировалось. Ссылка: ${LINK}`); };
    if (!co) S.sheet = null; navigator.clipboard?.writeText ? navigator.clipboard.writeText(LINK).then(ok, old) : old();
  },
  // at once, with «Вернуть»: no question
  revoke: () => { const u = snap(); S.st = "draft"; S.editing = false; S.sheet = null; if (S.valid < TODAY) S.valid = inDays(15); S.base = data(); say("Смета отозвана: по ссылке клиент её больше не откроет", u); return top(); },
  extend: (d) => { S.force = false; S.sheet = null; S.ext = d; const res = gate("sheet:send"); if (S.sheet !== "send") S.ext = null; return res; },
  countersign: () => { const u = snap(); S.coSigner = me(); S.scr = "est"; S.st = "signed"; S.job = null; S.visits = 0; S.sheet = null; publish(); seal(); say("Договор подписан. Работа ждёт даты", u); return top(); },
  reopen: () => { const u = snap(); S.st = "draft"; S.editing = false; S.sig = null; S.sheet = null; S.base = data(); say("Смета снова черновик. Измените и отправьте заново", u); return top(); },
  decline: () => { if (!val()) return need("v", "Впишите причину"); const v = val(), u = snap(); S.st = "declined"; S.decline = v; S.editing = false; S.sheet = null; say("Смета отклонена", u); return top(); },
  revise: () => { const u = snap(); S.st = "draft"; S.decline = null; S.valid = inDays(15); S.base = data(); say("Смета снова черновик", u); return top(); },
  openjob: () => { S.sheet = null; say("В приложении откроется работа JOB-0007"); },
  lead: () => { say("В приложении откроется лид L-0012"); },
  invoice: () => { say("В приложении откроется счёт INV-0105"); },
  visit: () => { const u = snap(); S.visits = 2; say("Ещё один выезд: в приложении откроется выбор даты", u); },
  dir: (d) => { const u = snap(); S.sheet = null; if (d !== S.dir) { S.dir = d; say("Направление изменено", u); } },
  brief: () => { S.brief = !S.brief; S.sheet = null; S.open = null; },
  trash: () => { if (why()) { S.sheet = "blocked"; return; } return act.gone(); },
  restart: () => { const u = snap(); S.sheet = null; setData(S.base); say("Черновик вернулся к тому, что был", u); },
  taxwhole: () => { const u = snap(); S.taxMode = "normal"; say("Налог считается на всю сумму", u); },
  var: (id) => { prune(); pickVar(id); S.docVar = null; },
  addvar: () => {
    if (S.vars?.length >= 3) { say("Не больше трёх вариантов"); return; }
    prune(); const u = snap(); if (!S.vars) { S.vars = [{ id: "v1", name: "Good", lines: S.lines }]; S.cur = "v1"; } sync();
    const name = ["Good", "Better", "Best"].find((w) => !S.vars.some((v) => v.name === w)) || "Option", v = { id: "v" + ++n, name, lines: S.lines.map((l) => ({ ...l, id: "l" + ++n })) };
    S.vars.push(v); pickVar(v.id); S.sheet = null; say(`Добавлен вариант «${name}»: копия`, u); return top();
  },
  recommend: () => { const v = curVar(), on = !v.rec; S.vars.forEach((x) => { x.rec = x === v && on; }); S.sheet = null; say(on ? `Клиент увидит «${v.name}» с пометкой «рекомендуем»` : "Пометка «рекомендуем» снята"); },
  savevar: () => { if (!val()) return need("v", "Впишите название"); if (S.vars.some((v) => v.id !== S.cur && v.name.toLowerCase() === val().toLowerCase())) return need("v", `Вариант «${val()}» уже есть`); curVar().name = val(); S.sheet = null; },
  delvar: () => { sync(); const u = snap(); S.vars = S.vars.filter((v) => v.id !== S.cur); S.cur = S.vars[0].id; S.lines = S.vars[0].lines; if (S.vars.length === 1) { S.vars = null; S.cur = null; } S.docVar = null; S.open = S.sheet = null; say("Вариант удалён", u); },
  movesec: (id, d) => { const i = S.secs.findIndex((x) => x.id === id), j = i + +d; if (j < 0 || j >= S.secs.length) { say(+d < 0 ? "Раздел уже первый" : "Раздел уже последний"); return; } const u = snap(); [S.secs[i], S.secs[j]] = [S.secs[j], S.secs[i]]; S.sheet = null; say("Порядок изменён", u); },
  newin: (key) => add(L("", GN[key.slice(-1)][1], "ea", 1, 0, null, { sectionId: key.slice(0, -1), fresh: true, groupSet: true })),
  fromdraw: () => { const ls = JSON.parse(DRAWN).map((l) => ({ ...l, id: "l" + ++n, sectionId: lastSec() })); S.lines = ls; S.sheet = null; S.drawK = "plan"; say(`Из замера: ${cnt(ls.length, "позиция", "позиции", "позиций")}`, () => { S.lines = []; }); return top(); },
  linked: (drops) => { const u = snap(), rows = linkedRows(+drops); rows.forEach((r) => { r.l.quantity = String(r.to); }); S.sheet = null; say(`Изменено позиций: ${rows.length}`, u); },
  more: (id) => { S.docOpen = { ...S.docOpen, [id]: !S.docOpen?.[id] }; },
  dvar: (id) => { S.docVar = id; S.pick = {}; },
  dpick: (id) => { S.pick = { ...S.pick, [id]: !S.pick[id] }; },
  consent: () => { S.consent = !S.consent; },
  
  // only what the client has goes back; the owner's own expenses and costs stay
  discard: () => { const u = snap(); revert(); S.editing = false; S.sheet = S.open = null; S.scr = "est"; say("Правки отменены", u); },
  leave: () => {
    prune(); S.open = null;
    if (S.st === "signed" && S.edit) { exitEdit(); return top(); } // kept by itself: the plate says what waits
    if (dirty() && S.kept !== forClient()) { S.sheet = "leave"; return; }
    if (S.st !== "draft" && !dirty()) S.pubData = data(); // only the owner's own expenses changed: the client's document is the same
    S.editing = false; S.named = false; S.scr = "client"; S.back = 0; return top();
  },
  // the name opens the client's card; «‹ Смета» brings back to the same place
  client: () => { exitEdit(); prune(); S.named = true; S.back = scrollY; S.sheet = null; S.scr = "client"; return top(); },
  docv: (k) => { S.docv = k; },
  mock: () => { say("В приложении откроется настоящая карточка"); },
  client2: (i) => { const u = snap(); S.sheet = null; if (+i !== S.client) { S.client = +i; say(`Клиент: ${CLIENTS[+i][0]}`, u); } },
  asopened: () => { const u = snap(); S.sheet = null; setData(S.opened); say("Вернули как было при открытии", u); },
  mailto: () => { say(`Откроется почта: ${MAIL}`); }, map: () => { say("Откроются карты с этим адресом"); },
  text: (k) => { const y = scrollY; S.old = k === "old"; draw(); scrollTo(0, y); return true; },
  reset: () => { resetting = true; try { localStorage.removeItem(STORE); } catch { /* nothing to remove */ } location.reload(); return true; },
  keep: () => { S.kept = forClient(); S.sheet = null; S.base = data(); S.scr = "client"; say("Правки сохранены, клиент их не видит"); return top(); },
  drop: () => { S.sheet = "discard"; },
  gone: () => { const u = snap(); S.gone = true; S.sheet = null; S.scr = "client"; say("Смета удалена", u); return top(); },
  openest: () => { if (!S.named) S.opened = data(); S.named = false; S.scr = "est"; draw(); scrollTo(0, S.back || 0); return true; },
  newest: () => { Object.assign(S, { vars: null, cur: null, everSent: false, taxMode: "normal", co: [], job: null, paid: null, sig: null, editing: false, sheet: "start", gone: false, st: "draft", scr: "est", lines: [], secs: [{ id: "s1", name: "Gutters" }], disc: undefined, tax: undefined, ui: {}, memo: {}, dep: { kind: "pct", bps: 1000 }, title: "New estimate", notes: "", drawK: "none", valid: inDays(15), open: null, saved: false, back: 0 }); S.base = data(); S.opened = data(); return top(); },
  est: () => { S.justSigned = false; S.scr = "est"; if (S.fromSend) { S.fromSend = false; S.sheet = "send"; } return top(); }, doc: () => { prune(); S.sheet = null; S.docv = "new"; S.scr = "doc"; return top(); }, pdf: () => { prune(); S.sheet = null; S.scr = "pdf"; return top(); }, measure: () => { S.sheet = null; S.scr = "measure"; return top(); },
  new: () => add(L("", W, "ea", 1, 0, null, { sectionId: lastSec(), fresh: true })),
  cat: (i, key) => { const c = { ...catalog()[i][2](), sectionId: key ? key.slice(0, -1) : lastSec() }; if (key) { c.group = GN[key.slice(-1)][1]; c.groupSet = true; } if (isExp(c)) c.hidden = true; else c.src = "catalog"; return add(c); },
  tpl: (i) => { const ls = S.tpls[i].lines.map((l) => ({ ...l, id: "l" + ++n, sectionId: lastSec() })), ids = ls.map((l) => l.id); say(`Добавлено: ${cnt(ls.length, "позиция", "позиции", "позиций")}`, () => { S.lines = S.lines.filter((l) => !ids.includes(l.id)); S.open = null; }); return add(...ls); },
  // a note is one more sentence, the terms are one text: the first is added, the second takes the place; both can be taken back
  puttxt: (k, i) => {
    const x = texts(k)[+i], was = S[k], t = was.trim();
    if (t.includes(x.text)) { say("Этот текст уже есть"); return; }
    S[k] = k === "notes" && t ? `${t}\n${x.text}` : x.text;
    say(k === "notes" ? "Добавлено в примечания" : `Условия: «${x.name}»`, () => { S[k] = was; });
  },
  keeptxt: (k) => { if (!S[k].trim()) { say("Сначала впишите текст"); return; } if (texts(k).some((x) => x.text === S[k].trim())) { say("Такой шаблон уже есть"); return; } S.sheet = "keep:" + k; },
  savetxt: (k) => { if (!val()) return need("v", "Впишите название шаблона"); texts(k).push({ name: val(), text: S[k].trim() }); S.sheet = k; say("Шаблон сохранён"); },
  edittxt: (k, i) => { if (!val()) return need("v", "Впишите название шаблона"); if (!val("w")) return need("w", "Впишите текст"); texts(k)[+i] = { name: val(), text: val("w") }; S.sheet = k; say("Шаблон изменён"); },
  deltxt: (k, i) => { const [x] = texts(k).splice(+i, 1); S.sheet = k; say("Шаблон удалён", () => { texts(k).splice(+i, 0, x); }); },
  adddir: () => { const v = val(); if (!v) return need("v", "Впишите название направления"); const d = dirs().find((x) => x.toLowerCase() === v.toLowerCase()); if (d) { S.dir = d; S.sheet = null; say(`Выбрано: ${d}`); return; } const u = snap(); dirs().push(v); S.dir = v; S.sheet = null; say(`Добавлено и выбрано: ${v}`, u); },
  savetpl: () => { if (!val()) return need("v", "Впишите название шаблона"); S.tpls.push({ name: val(), lines: JSON.parse(JSON.stringify(real())) }); S.sheet = null; say("Шаблон сохранён. Он в «＋ → Из шаблона»"); },
  savesec: (id) => { if (!val()) return need("v", "Впишите название раздела"); const v = val(); S.sheet = null; if (id) { S.secs.find((x) => x.id === id).name = v; return; } const s = "s" + ++n; S.secs.push({ id: s, name: v }); return act.new(); },
  delsec: (id) => { const u = snap(), i = S.secs.findIndex((x) => x.id === id), to = S.secs[i ? i - 1 : 1].id; S.lines.forEach((l) => { if (l.sectionId === id) l.sectionId = to; }); S.secs.splice(i, 1); S.sheet = null; say("Раздел удалён, позиции остались", u); },
  days: (d) => { S.valid = inDays(+d); }, drawk: (k) => { S.drawK = k; },
  called: () => { setTimeout(() => { S.sheet = null; draw(); }, 50); return true; }, smssent: () => { if (!val()) return need("v", "Напишите сообщение"); S.sheet = null; say("SMS отправлено"); },
  savejob: () => { if (!val() || !val("w")) return need(val() ? "w" : "v", "Выберите дату и время"); const u = snap(), [h, m] = val("w").split(":").map(Number); S.jobD = val(); S.jobT = val("w"); S.job = `${sh(S.jobD)}, ${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; S.sheet = null; S.visits = Math.max(1, S.visits); say("Работа в расписании", u); return top(); },
  savepaid: () => { const c = cents(val("w")); if (!c) return need("w", "Впишите сумму"); if (c > calc().t.total) return need("w", "Больше суммы сметы"); if (!val()) return need("v", "Выберите дату"); const u = snap(); S.paid = { cents: c, how: val("k"), date: `${+val().slice(5, 7)}/${+val().slice(8)}` }; S.sheet = null; draw(); $("#pay").scrollIntoView({ block: "center" }); say("Депозит записан", u); return true; },
  wipe: () => { const c = $("canvas.pad"); c.getContext("2d").clearRect(0, 0, c.width, c.height); drawn = false; $("#signb").disabled = true; return true; },
  signed: () => {
    const name = $("#sname").value.trim(); if (!drawn || name.length < 2 || !S.consent) return true;
    S.sig = $("canvas.pad").toDataURL(); S.signer = name; if (S.vars && S.docVar) pickVar(S.docVar);
    S.lines.forEach((l) => { if (l.optional && S.pick[l.id]) l.optional = false; }); S.pick = {};
    S.st = "countersign"; if (S.vars) S.chosen = S.cur; S.signedAt = TODAY; if (S.sentAt !== "12/29") S.sentAt = "12/31"; S.editing = false; publish(); S.base = data(); S.justSigned = true; hush(); draw(); $("#sign").scrollIntoView({ block: "center" }); return true; },
  done: () => { S.justSigned = false; S.scr = "est"; return top(); },
};
const shut = () => {
  if (S.sheet === "title" && !S.title.trim()) S.title = S.was;
  if (/^(send|cosend|app)/.test(S.sheet || "")) { S.ext = null; }
  S.sheet = null;
};
const press = (b) => {
  const [k, ...a] = b.dataset.a.split(":"), y = b.getBoundingClientRect().top, key = b.dataset.a;
  if (act[k](...a) === true) return;
  draw(); // what was pressed stays under the finger
  if (/^(open|fold|mode|see|optl|hint)$/.test(k)) { const e = document.querySelector(k === "open" ? `[data-l="${a[0]}"]` : `[data-a="${key}"]`); if (e) scrollBy(0, e.getBoundingClientRect().top - y); if (k === "open") inView(e); }
};
document.addEventListener("click", (e) => {
  const b = e.target.closest?.("[data-a]"); if (b) return press(b);
  if (S.open && !S.sheet && !e.target.closest?.(".ln,.card,.mr,.toast,.sh,.bar,.hd,.sw,button,input,textarea,select,label,a")) collapse();
});

/* ---- the drag: by the handle only, finger or mouse ---- */
let dg = null;
const docY = (e) => { let y = 0; for (; e; e = e.offsetParent) y += e.offsetTop; return y; };
const lift = () => {
  const id = dg.id; let c = $(`.ln[data-l="${id}"]`); const was = c.getBoundingClientRect().top;
  document.activeElement?.blur?.(); if (S.open) { prune(); S.open = null; draw(); c = $(`.ln[data-l="${id}"]`); if (!c) { dg = null; return; } scrollBy(0, c.getBoundingClientRect().top - was); }
  hush();
  const r = c.getBoundingClientRect(), ph = document.createElement("div"); ph.className = c.className + " ph"; ph.style.height = r.height + "px";
  c.before(ph); $(".app").append(c); c.classList.add("lift"); Object.assign(c.style, { left: r.left + "px", width: r.width + "px", top: r.top + "px" });
  Object.assign(dg, { on: true, c, ph, off: dg.y0 - r.top, start: ph.closest("[data-g]").dataset.g + "|" + nextOf(ph) });
  document.documentElement.setPointerCapture?.(dg.pid); document.documentElement.classList.add("drag"); run();
};
const nextOf = (el) => { let x = el.nextElementSibling; while (x && !x.dataset.l) x = x.nextElementSibling; return x?.dataset.l ?? ""; };
const place = () => {
  const { c, ph } = dg; c.style.top = dg.y - dg.off + "px";
  const mid = dg.y - dg.off + c.offsetHeight / 2 + scrollY, centre = (e) => docY(e) + e.offsetHeight / 2;
  const gs = [...document.querySelectorAll(".gr[data-g]")];
  let g = gs[0]; for (const x of gs) if (centre(x.querySelector(".gh")) < mid) g = x;
  const before = [...g.querySelectorAll(".ln[data-l]:not(.ph)")].find((e) => centre(e) > mid) ?? g.querySelector(".gadd");
  if (ph.parentElement === g && (before?.dataset.l ? nextOf(ph) === before.dataset.l : !nextOf(ph))) return;
  const all = [...document.querySelectorAll("main .ln:not(.ph), main .gh, main .card")], old = all.map(docY);
  g.insertBefore(ph, before); ph.hidden = !!S.fold[g.dataset.g];
  all.forEach((e, i) => { const d = old[i] - docY(e); if (!d) return; e.style.transition = "none"; e.style.transform = `translateY(${d}px)`; e.offsetHeight; e.style.transition = "transform var(--dur-base) var(--ease-out)"; e.style.transform = ""; });
};
const run = () => {
  if (!dg?.on) return;
  const edge = 72, up = hdrB() + edge - dg.y, down = dg.y - (barT() - edge);
  // near an edge, and only when carried toward it
  const v = up > 0 && dg.y < dg.y0 ? -Math.min(up, edge) / 5 : down > 0 && dg.y > dg.y0 ? Math.min(down, edge) / 5 : 0;
  if (v) { scrollBy(0, Math.sign(v) * Math.ceil(Math.abs(v))); place(); }
  dg.raf = requestAnimationFrame(run);
};
const drop = (ok) => {
  const d = dg; dg = null; if (!d?.on) return;
  cancelAnimationFrame(d.raf); document.documentElement.classList.remove("drag");
  const g = d.ph.closest("[data-g]").dataset.g, next = nextOf(d.ph), top = d.ph.hidden ? null : d.ph.getBoundingClientRect().top;
  if (!ok || g + "|" + next === d.start) { draw(); return; }
  const u = snap(), l = by(d.id), in_ = (x) => x.sectionId + letter(x) === g;
  S.lines = S.lines.filter((x) => x !== l);
  l.sectionId = g.slice(0, -1); l.group = GN[g.slice(-1)][1];
  const at = next ? S.lines.findIndex((x) => x.id === next) : S.lines.reduce((a, x, i) => (in_(x) ? i + 1 : a), S.lines.length);
  S.lines.splice(at, 0, l); draw();
  const c = $(`.ln[data-l="${d.id}"]`); if (c) { c.classList.add("flash"); if (top !== null) scrollBy(0, c.getBoundingClientRect().top - top); }
  say("Порядок изменён", u);
};
root.addEventListener("pointerdown", (e) => {
  const h = e.target.closest?.("[data-drag]"); if (!h || dg || e.button) return;
  e.preventDefault(); dg = { id: h.dataset.drag, pid: e.pointerId, y0: e.clientY, y: e.clientY };
});
// the touch on the handle is ours alone: no gesture of the browser is left to swallow the next tap
root.addEventListener("touchstart", (e) => { if (e.target.closest?.("[data-drag]")) e.preventDefault(); }, { passive: false });
addEventListener("pointermove", (e) => {
  if (!dg || e.pointerId !== dg.pid) return; dg.y = e.clientY;
  if (!dg.on) { if (Math.abs(dg.y - dg.y0) < 4) return; lift(); }
  if (dg?.on) place();
});
addEventListener("pointerup", (e) => { if (dg && e.pointerId === dg.pid) drop(true); });
addEventListener("pointercancel", (e) => { if (dg && e.pointerId === dg.pid) drop(false); });
addEventListener("contextmenu", (e) => { if (dg || e.target.closest?.("[data-drag]")) e.preventDefault(); });

/* ---- typing: only the figures change, the field keeps the cursor ---- */
const live = () => {
  setWho(S.client);
  const { t, p } = calc(), box = document.createElement("div"), swap = (id, h) => { const el = $("#" + id); if (!el) return; box.innerHTML = h; el.replaceWith(box.firstElementChild); };
  swap("own", own(p)); swap("bar", bar(t)); if ($("#strip")) swap("strip", strip());
  const o = $("#pay"); if (o?.contains(document.activeElement)) { box.innerHTML = pay(t); o.querySelectorAll("[data-r]").forEach((x) => { if (/e$/.test(x.dataset.r)) return; const y = box.querySelector(`[data-r="${x.dataset.r}"]`); if (y) x.textContent = y.textContent; }); // the remainder comes and goes with the deposit while its field is being typed
    const rest = (el) => el.querySelector('[data-r="left"]')?.closest(".row"), had = rest(o), has = rest(box); if (had && !has) had.remove(); else if (!had && has) o.append(has); } else swap("pay", pay(t));
  document.querySelectorAll(".gh[data-a] .s").forEach((x) => { const k = x.parentElement.dataset.a.split(":")[1], ls = groups(k.slice(0, -1)).find((g) => g[0] === k.slice(-1))?.[2]; if (ls) x.textContent = groupSum(ls)[0]; });
  touched();
  typing(!!document.activeElement?.matches("input,textarea"));
};
// digits and one point only: «abc» does not get into a figure
const figure = (x, dec) => {
  let v = x.value.replace(/[$\s]/g, ""); v = /^\d{1,3}(,\d{3})+(\.\d*)?$/.test(v) ? v.replace(/,/g, "") : v.includes(".") ? v : v.replace(",", ".");
  const old = x.dataset.p ?? x.defaultValue; if (!new RegExp(`^\\d{0,7}(\\.\\d{0,${dec}})?$`).test(v)) { x.value = old; return false; }
  if (v !== x.value) x.value = v; x.dataset.p = v; return true;
};
root.addEventListener("input", (e) => {
  const x = e.target; if (x.id === "sname") { S.sname = x.value; return signState(); } if (x.closest(".sh .fd.err")) { x.closest(".fd").classList.remove("err"); $(".sh .er")?.remove(); }
  if (x.dataset.n) return void figure(x, +x.dataset.n);
  if (x.dataset.live) {
    const [k, id] = x.dataset.live.split(":"), v = x.value.trim();
    if (x.tagName === "TEXTAREA") { grow(x); S[k] = x.value; }
    else if (k === "sec") { if (v) S.secs.find((q) => q.id === id).name = v; }
    else if (k === "valid" || k === "ndays") {
      if (k === "ndays") { x.value = x.value.replace(/\D/g, ""); if (!+x.value) return; S.valid = inDays(+x.value); $('.sh [data-live="valid"]').value = S.valid; }
      else { if (!v || v < TODAY) return; S.valid = v; $('.sh [data-live="ndays"]').value = days(v); }
      document.querySelectorAll(".days button").forEach((b) => b.setAttribute("aria-pressed", days(S.valid) === +b.dataset.a.split(":")[1]));
    }
    else S[k] = x.value;
    return touched();
  }
  if (x.closest(".sh")) { if (x.tagName === "TEXTAREA") grow(x); return; }
  if (x.dataset.t) {
    const d = x.dataset.t;
    if (!figure(x, d === "tax" ? 4 : 2)) return;
    const { t } = calc(), base = d === "disc" ? t.subtotal : t.total, v = Math.round((parseFloat(x.value) || 0) * (d === "tax" ? 10000 : 100)), p = d === "tax" || modeOf(d) === "pct", over = d === "tax" ? v > 1000000 : p ? v > 10000 : v > base;
    document.querySelector(`[data-r="${d}e"]`).textContent = over ? (p ? "Не больше 100 %" : `Не больше ${$$(base)}`) : ""; if (over) return;
    if (d === "tax") { S.tax = { ppm: v }; if (v) S.memo.tax = v; }
    else { S.ui[d] = p ? "pct" : "fixed"; S[d] = v ? (p ? { kind: "pct", bps: v } : { kind: "fixed", cents: v }) : undefined; }
    return live();
  }
  const l = by(x.closest("[data-l]")?.dataset.l), f = x.dataset.f; if (!l) return;
  if (f === "cost" && /[-−–]/.test(x.value)) x.value = x.value.replace(/[-−–]/g, "");
  if (/price|cost|qty/.test(f) && !figure(x, f === "qty" ? 3 : 2)) return;
  const c100 = () => Math.round(parseFloat(x.value) * 100), empty = !x.value || x.value === ".";
  if (f === "description") { l.description = x.value; grow(x); }
  else if (f === "name") { l.name = x.value.replace(/\u00a0/g, " "); grow(x); }
  if (f === "price") {
    l.unitPriceCents = empty ? 0 : c100();
  }
  if (f === "cost") { if (empty) delete l.unitCostCents; else l.unitCostCents = c100(); }
  if (f === "qty" && parseFloat(x.value)) x.dataset.was = x.value;
  if (f === "qty") l.quantity = empty ? "" : x.value.replace(/\.$/, "");
  if (f === "unit") { l.own = x.value === "*"; l.unit = l.own ? "" : x.value; draw(); if (l.own) document.querySelector('.ln.open [data-f="unit2"]').focus(); return; }
  if (f === "unit2") { l.unit = x.value.trim(); l.own = true; }
  if (f === "group") { l.group = x.value; l.groupSet = true; return draw(); }
  const c = x.closest(".ln"); c.querySelector('[data-r="f"]').innerHTML = formula(l); c.querySelector('[data-r="s"]').textContent = mine(l) ? sumWord(l) : $$(ext(l)); c.querySelector('[data-r="p"]').innerHTML = profitLine(l); c.querySelector(".tgs").hidden = mine(l) || !!l.hidden || S.st === "signed"; { const e = c.querySelector(".eyeb"); e.setAttribute("aria-label", away(l) ? "Показать клиенту" : "Скрыть от клиента"); e.innerHTML = I(away(l) ? "eyeOff" : "eye"); }
  live();
});
root.addEventListener("change", (e) => {
  if (e.target.dataset.live === "valid") return void draw();
  const x = e.target, l = x.dataset.f === "qty" && by(x.closest("[data-l]")?.dataset.l), q = l && parseFloat(l.quantity);
  if (!l || !q || l.unit !== "ft" || !/^Downspout ·/.test(l.name)) return;
  const drops = Math.max(1, Math.round(q / 10)), elbow = real().find((y) => /^Elbow A/.test(y.name));
  if (elbow && drops !== parseFloat(elbow.quantity) / 3) setTimeout(() => { if (S.sheet) return; S.sheet = "linked:" + drops; draw(); });
});
// Enter goes on: name, description, price, quantity, cost, then the next line
addEventListener("keydown", (e) => {
  const x = e.target; if (e.key !== "Enter" || e.shiftKey || !x.matches?.(".ln.open [data-f]") || x.dataset.f === "description") return;
  e.preventDefault(); const go = (f) => $(`.ln.open [data-f="${f}"]`)?.focus();
  const next = { name: "description", price: "qty", unit2: "qty", qty: "cost" }[x.dataset.f]; if (next) return void go(next);
  if (x.dataset.f !== "cost") return;
  const all = [...document.querySelectorAll(".ln[data-l]")], after = all[all.indexOf(x.closest(".ln")) + 1];
  if (!after) return void collapse(); const id = after.dataset.l; prune(); S.open = id; draw(); inView($(`.ln[data-l="${id}"]`), 140); go("price");
});
// the keys are up: nothing covers the field (#5484)
const typing = (on) => document.querySelectorAll(".bar").forEach((b) => b.classList.toggle("typing", on && matchMedia("(pointer:coarse)").matches));
root.addEventListener("focusin", (e) => { if (/INPUT|TEXTAREA/.test(e.target.tagName)) { typing(true); if (e.target.dataset.f || e.target.dataset.t) { if (e.target.dataset.f === "qty") e.target.dataset.was = e.target.value || e.target.dataset.was || ""; if (e.target.tagName === "INPUT" && e.target.value) setTimeout(() => e.target.select?.()); } } });
root.addEventListener("focusout", (e) => { typing(false); const x = e.target; if (x.dataset.f === "qty" && !parseFloat(x.value) && x.dataset.was && x.isConnected) { x.value = x.dataset.was; x.dispatchEvent(new Event("input", { bubbles: true })); } });
addEventListener("keydown", (e) => { if (e.key === "Escape") { if (dg) drop(false); else if (S.sheet) { shut(); draw(); } else if (S.open) collapse(); } if (e.key === "Enter" && e.target.matches?.("input[data-v]")) $(".sh .fr .pri")?.click(); });
/* ---- swipes of a line, as in the app: left «Заменить» «Удалить», right «Скрыть»/«Показать»; one open; a hold opens the menu ---- */
const BW = 80; // component.swipeAction.w
/* ---- one tooltip for every button that is a sign without a word: its words are the aria-label ---- */
const tip = document.body.appendChild(Object.assign(document.createElement("div"), { id: "tip", hidden: true }));
tip.setAttribute("role", "tooltip");
let tipT = 0, tipFor = null, tipEat = null, tipAt = null;
const signBtn = (e) => { const b = e.target.closest?.("button[aria-label]"); return b && !b.getAttribute("role") && /^\??$/.test(b.textContent.trim()) ? b : null; };
const tipOff = () => { clearTimeout(tipT); tipT = 0; tipFor = null; tip.hidden = true; };
const tipShow = (b) => {
  if (!b.isConnected) return;
  tip.textContent = b.getAttribute("aria-label"); tip.hidden = false; tip.style.left = tip.style.top = "0px";
  const r = b.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, vw = document.documentElement.clientWidth, above = r.top - h - 8;
  tip.style.left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, vw - w - 8)) + "px";
  tip.style.top = (above >= 8 ? above : r.bottom + 8) + "px";
};
const tipAfter = (b, ms, then) => { tipOff(); tipFor = b; tipT = setTimeout(() => { tipShow(b); then?.(); }, ms); };
addEventListener("pointerover", (e) => { if (e.pointerType !== "mouse") return; const b = signBtn(e); if (b && b !== tipFor) tipAfter(b, 400); }, true);
addEventListener("pointerout", (e) => { if (e.pointerType === "mouse" && tipFor && !tipFor.contains(e.relatedTarget)) tipOff(); }, true);
addEventListener("focusin", (e) => { const b = signBtn(e); if (b && b.matches(":focus-visible")) tipAfter(b, 400); }, true);
addEventListener("focusout", tipOff, true);
addEventListener("keydown", (e) => { if (e.key === "Escape") tipOff(); }, true);
// a finger: holding a sign says its name and does nothing else; the handle keeps its own hold, which is the drag
addEventListener("pointerdown", (e) => {
  tipOff(); tipEat = null;
  const b = signBtn(e); if (!b || e.pointerType === "mouse" || b.classList.contains("grab")) return;
  tipAt = [e.clientX, e.clientY]; tipAfter(b, 500, () => { tipEat = b; });
}, true);
addEventListener("pointermove", (e) => { if (e.pointerType !== "mouse" && tipFor && tipAt && Math.hypot(e.clientX - tipAt[0], e.clientY - tipAt[1]) > 10) tipOff(); }, true);
addEventListener("pointerup", (e) => { if (e.pointerType !== "mouse") tipOff(); }, true);
addEventListener("pointercancel", tipOff, true);
addEventListener("click", (e) => { const b = signBtn(e); if (tipEat && b === tipEat) { e.preventDefault(); e.stopImmediatePropagation(); } tipEat = null; if (!tip.hidden || tipT) tipOff(); }, true);
addEventListener("contextmenu", (e) => { if (signBtn(e) && (tipFor || tipEat)) e.preventDefault(); }, true);
addEventListener("scroll", tipOff, { passive: true, capture: true });
let sw = null, openSw = null, hold = 0, eat = 0;
const under = (ln) => {
  if (ln.querySelector(".under")) return;
  const id = ln.dataset.l, l = by(id), b = (a, ic, w, c = "") => `<button type="button" class="${c}" data-a="${a}">${I(ic, "m")}<span>${w}</span></button>`;
  const left = away(l) ? b(`show:${id}`, "eye", "Показать") : b(`hide:${id}`, "eyeOff", "Скрыть");
  ln.insertAdjacentHTML("afterbegin", `<div class="under"><div class="ul">${left}</div><div class="ur">${b(`sheet:rep:${id}`, "repeat", "Заменить")}${b(`del:${id}`, "trash", "Удалить", "red")}</div></div>`);
};
const slide = (ln, x, anim = true) => {
  const e = ln.querySelector(".sl"); e.style.transition = anim ? "transform var(--dur-base) var(--ease-out)" : "none"; e.style.transform = x ? `translateX(${x}px)` : "";
  ln.classList.toggle("sr", x > 0); ln.classList.toggle("sl-l", x < 0); ln.classList.toggle("swiping", !!x);
};
const closeSw = () => { const c = openSw; openSw = null; if (!c?.ln.isConnected) return; slide(c.ln, 0); };
const lineMenu = (id) => { eat = Date.now() + 700; closeSw(); hush(); S.sheet = "line:" + id; draw(); };
addEventListener("pointerdown", () => { eat = 0; }, true); // a new touch is a new intention
root.addEventListener("pointerdown", (e) => {
  const sl = e.target.closest?.(".ln.g .sl, .ln.open .oh .fold"); if (!sl || e.button || e.target.closest("[data-drag]")) return;
  const ln = sl.closest(".ln"), id = ln.dataset.l;
  clearTimeout(hold); hold = setTimeout(() => { sw = null; lineMenu(id); }, 500);
  // the left edge belongs to the system «back»
  if (!ln.classList.contains("g") || e.clientX < 24) { sw = { pid: e.pointerId, x: e.clientX, y: e.clientY, none: true }; return; }
  sw = { ln, id, pid: e.pointerId, x: e.clientX, y: e.clientY, from: openSw?.ln === ln ? openSw.x : 0, on: false };
});
addEventListener("pointermove", (e) => {
  if (!sw || e.pointerId !== sw.pid) return;
  const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
  if (!sw.on) {
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
    clearTimeout(hold);
    if (sw.none || Math.abs(dy) >= Math.abs(dx)) { sw = null; return; }
    sw.on = true; if (openSw && openSw.ln !== sw.ln) closeSw(); under(sw.ln); sw.ln.setPointerCapture?.(sw.pid);
  }
  const w = sw.ln.offsetWidth, lb = sw.ln.querySelector(".ul").offsetWidth; let x = sw.from + dx; x = Math.max(-2 * BW, Math.min(x, lb ? w * .9 : 0));
  sw.now = x; sw.lb = lb; sw.armed = !!lb && x > w * .6; // hiding changes no money, so a full swipe does it
  sw.ln.classList.toggle("armed", sw.armed); slide(sw.ln, x, false);
});
const endSw = (e, ok) => {
  clearTimeout(hold); if (!sw || e.pointerId !== sw.pid) return; const c = sw; sw = null; if (!c.on) return;
  eat = Date.now() + 350;
  if (ok && c.armed) { openSw = null; const l = by(c.id); act[away(l) ? "show" : "hide"](c.id); draw(); return; }
  const x = !ok ? 0 : c.now > c.lb / 2 && c.from >= 0 ? c.lb : c.now < -BW / 2 && c.from <= 0 ? -2 * BW : 0;
  slide(c.ln, x); openSw = x ? { ln: c.ln, x } : null;
};
addEventListener("pointerup", (e) => endSw(e, true)); addEventListener("pointercancel", (e) => endSw(e, false));
// the click that follows a swipe or a hold is the finger leaving; a tap on an open row closes it
addEventListener("click", (e) => {
  if (e.detail && Date.now() < eat) { eat = 0; e.stopPropagation(); e.preventDefault(); return; }
  if (openSw && !e.target.closest?.(".under button")) { const same = openSw.ln.contains(e.target); closeSw(); if (same) { e.stopPropagation(); e.preventDefault(); } }
}, true);
addEventListener("contextmenu", (e) => { const ln = !dg && e.target.closest?.(".ln.g, .ln.open .oh"); if (!ln || e.target.closest("[data-drag]")) return; e.preventDefault(); clearTimeout(hold); if (!S.sheet) lineMenu(ln.closest(".ln").dataset.l); });
addEventListener("scroll", () => { clearTimeout(hold); if (openSw && !sw) closeSw(); S.y = S.scr === "est" ? scrollY : S.y; }, { passive: true });
addEventListener("pagehide", save); addEventListener("visibilitychange", save);
// the gesture is shown once: the first line moves left, back, right, back
const hint = () => {
  try { if (localStorage.getItem("gorix-est-hint")) return; } catch { return; }
  if ((Q.has("bare") && !Q.has("hint")) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  setTimeout(() => {
    const ln = $(".ln.g"); if (!ln || S.sheet || openSw || sw) return;
    const r = ln.getBoundingClientRect(); if (r.top < 0 || r.bottom > innerHeight) return;
    try { localStorage.setItem("gorix-est-hint", "1"); } catch { return; }
    under(ln); say("Смахните строку: влево заменить или удалить, вправо скрыть");
    [-2 * BW, 0, BW, 0].forEach((x, i) => setTimeout(() => { if (ln.isConnected && !sw) slide(ln, x); }, i * 700));
  }, 600);
};

if (BOOT && S.st === "signed") act.co(Q.get("co") || "signed");
addEventListener("online", () => draw()); addEventListener("offline", () => draw());
setWho(S.client);
draw();
if (restored && S.y) scrollTo(0, S.y);
window.__S = () => S;
