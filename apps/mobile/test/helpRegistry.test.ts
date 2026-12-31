/**
 * #890 (решение основателя 11.11.2026 §8.8 п.4, DS Б7): «?» у каждого экрана — через ОДИН реестр (src/features/help/helpRegistry.ts).
 * Сторож: каждый файл-маршрут src/app есть в реестре (со «?», «не нужна, потому что…») либо в HELP_TODO — списке без «?», который ТОЛЬКО
 * сокращается (как LISTCARD_LEFT); новый экран без «?» — красный. Тексты — на трёх языках, ссылки — на существующие маршруты.
 */
import { canOpen } from "../src/nav/roles";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { HELP, HELP_LEGACY, HELP_TODO, SCREEN_HELP, canReach, resolveHelp, type HelpId } from "../src/features/help/helpRegistry";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";
import { ru } from "../src/i18n/ru";

const ROOT = join(__dirname, "..");
const APP = join(ROOT, "src", "app");
const rel = (p: string) => relative(ROOT, p).split(sep).join("/");
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

/** маршруты-экраны: файлы src/app без _layout и +not-found, путь от src/app */
const ROUTES = walk(APP).filter((f) => f.endsWith(".tsx") && !/(_layout|\+not-found)\.tsx$/.test(f)).map((f) => relative(APP, f).split(sep).join("/")).sort();
const HELP_CALL = /useHelp\(([^)]*)\)/g;
const idsIn = (src: string): string[] => [...src.matchAll(HELP_CALL)].flatMap((m) => [...m[1].matchAll(/"([A-Za-z]+)"/g)].map((x) => x[1]));
const HELP_MARK = /\bhelp=|useHelp\(/; // «?» экрана — проп `help` у Screen (HelpButton у отдельного значка — не «?» экрана)

/** маршруты без записи: ни в реестре, ни в списке долга (чистая: сторож гоняет её на настоящих данных и на урезанных) */
export function unaccounted(routes: readonly string[], reg: Record<string, unknown>, todo: readonly string[]): string[] {
  const inReg = new Set(Object.keys(reg));
  const inTodo = new Set(todo);
  return routes.filter((r) => !inReg.has(r) && !inTodo.has(r));
}

/** ссылки «?», что не ведут на существующий маршрут (чистая) */
export function brokenLinks(reg: Record<string, { to?: { href: unknown } }>, routes: readonly string[]): string[] {
  return Object.entries(reg).filter(([, e]) => e.to && !routeExists(String(e.to.href), routes)).map(([id]) => id);
}

/** адрес → существует ли такой маршрут (по дереву src/app): [id] — любой сегмент, (tabs) — без сегмента, index — корень папки */
export function routeExists(href: string, routes: readonly string[] = ROUTES): boolean {
  const path = href.split("?")[0].split("#")[0].replace(/^\/+|\/+$/g, "");
  const segs = path ? path.split("/") : [];
  return routes.some((r) => {
    const parts = r.replace(/\.tsx$/, "").split("/").filter((p) => !/^\(.+\)$/.test(p));
    if (parts[parts.length - 1] === "index") parts.pop();
    if (parts.length !== segs.length) return false;
    return parts.every((p, i) => /^\[.+\]$/.test(p) || p === segs[i]);
  });
}

describe("«?» реестр (#890): каждый экран учтён, список без «?» только сокращается", () => {
  it("маршрутов-экранов столько, сколько в дереве (78 на 20.12.2026)", () => expect(ROUTES.length).toBeGreaterThan(70));

  it("каждый файл-маршрут — ровно в одном месте: SCREEN_HELP или HELP_TODO (новый экран без «?» — красный)", () => {
    const inReg = new Set(Object.keys(SCREEN_HELP));
    const todo = new Set(HELP_TODO);
    const missing = unaccounted(ROUTES, SCREEN_HELP, HELP_TODO);
    expect(missing, `экран без «?» и без записи: добавь useHelp(...) и строку в SCREEN_HELP (или «не нужна» с причиной): ${missing.join(", ")}`).toEqual([]);
    const both = ROUTES.filter((r) => inReg.has(r) && todo.has(r));
    expect(both, `маршрут и в SCREEN_HELP, и в HELP_TODO — убери из HELP_TODO: ${both.join(", ")}`).toEqual([]);
    const stale = [...inReg, ...todo].filter((r) => !ROUTES.includes(r));
    expect(stale, `записи про несуществующие файлы: ${stale.join(", ")}`).toEqual([]);
    expect(new Set(HELP_TODO).size, "в HELP_TODO есть повторы").toBe(HELP_TODO.length);
  });

  it("HELP_TODO только сокращается: не длиннее 12 (25.12.2026, #5280 PR 4), и в нём нет экрана, у которого «?» уже есть", () => {
    expect(HELP_TODO.length).toBeLessThanOrEqual(12);
    const has = HELP_TODO.filter((r) => HELP_MARK.test(read(`src/app/${r}`)));
    expect(has, `у этих экранов «?» уже есть — переведи в SCREEN_HELP и убери из HELP_TODO: ${has.join(", ")}`).toEqual([]);
  });

  it("«не нужна» — только с причиной, и в файле правда нет «?» (иначе запись устарела)", () => {
    for (const [r, rule] of Object.entries(SCREEN_HELP)) {
      if (!("notNeeded" in rule)) continue;
      expect(rule.notNeeded.trim().length, r).toBeGreaterThanOrEqual(15);
      const src = read(`src/app/${r}`);
      expect(/\bhelp=|useHelp\(/.test(src), `${r}: «не нужна», но «?» уже есть — перенеси в ids`).toBe(false);
    }
  });

  it("экран со «?» из реестра: useHelp(...) стоит ровно в его файлах и называет ровно его id", () => {
    for (const [r, rule] of Object.entries(SCREEN_HELP)) {
      if (!("ids" in rule)) continue;
      const files = rule.at ?? [`src/app/${r}`];
      const used = new Set(files.flatMap((f) => idsIn(read(f))));
      expect([...used].sort(), r).toEqual([...rule.ids].sort());
      for (const id of rule.ids) expect(id in HELP, `${r}: id «${id}» не в реестре`).toBe(true);
      // результат useHelp попал в <Screen help={…}>, а рядом нет «?» вручную
      for (const f of files) {
        const src = read(f);
        expect(/help=\{(help|[^{}]*\? help : undefined|useHelp\([^}]*\))\}/.test(src), `${f}: useHelp вызван, но не передан в help={…}`).toBe(true);
        expect(/help=\{t\(/.test(src), `${f}: рядом «?» вручную help={t(…)} — оставь один, из реестра`).toBe(false);
      }
    }
  });

  it("нигде в src нет useHelp(...) вне файлов, записанных в SCREEN_HELP (и вне самого реестра)", () => {
    const allowed = new Set(Object.entries(SCREEN_HELP).flatMap(([r, rule]) => ("ids" in rule ? rule.at ?? [`src/app/${r}`] : [])));
    const users = walk(join(ROOT, "src")).filter((f) => /\.tsx?$/.test(f) && !/help\/(helpRegistry|useHelp)\.ts$/.test(f)).map(rel).filter((f) => HELP_CALL.test(read(f)) && (HELP_CALL.lastIndex = 0, true));
    HELP_CALL.lastIndex = 0;
    expect(users.filter((f) => !allowed.has(f)), "useHelp(...) в файле, которого нет в SCREEN_HELP — запиши экран").toEqual([]);
  });

  it("«?» вручную (help=… не из реестра) — только в HELP_LEGACY, и этот список только сокращается", () => {
    expect(HELP_LEGACY.length).toBe(0);
    for (const f of HELP_LEGACY) expect(/\bhelp=/.test(read(f)) && !/useHelp\(/.test(read(f)), `${f}: уже на реестре или без «?» — убери из HELP_LEGACY`).toBe(true);
    // legacy-записи SCREEN_HELP обязаны быть в HELP_LEGACY
    for (const [r, rule] of Object.entries(SCREEN_HELP)) if ("legacy" in rule) expect(HELP_LEGACY, r).toContain(rule.at?.[0] ?? `src/app/${r}`);
  });
});

describe("«?» реестр (#890): тексты на трёх языках, ссылки на существующие маршруты", () => {
  const tr = (d: Record<string, string>) => (k: string) => d[k];
  const ids = Object.keys(HELP) as HelpId[];
  it.each(ids)("«%s»: текст есть на RU, EN и ES", (id) => {
    const e = HELP[id] as { body: string; tech?: string; to?: { label: string }; also?: { label: string } };
    const keys = [e.body, ...(e.tech ? [e.tech] : []), ...(e.to && !e.also ? [e.to.label] : [])];
    // two ways stand in one row — one word each («Лиды», «Сметы», #5432)
    if (e.to && e.also) for (const x of [e.to, e.also]) for (const d of [ru, en, es]) expect(String((d as Record<string, string>)[x.label] ?? "").trim().length, x.label).toBeGreaterThan(2);
    for (const [lang, d] of [["ru", ru], ["en", en], ["es", es]] as const) for (const k of keys) expect(String((d as Record<string, string>)[k] ?? "").trim().length, `${lang}: ${k}`).toBeGreaterThan(5);
  });
  it("каждая ссылка «?» ведёт на существующий маршрут", () => {
    for (const id of ids) {
      const e = HELP[id] as { to?: { href: string } };
      if (e.to) expect(routeExists(String(e.to.href)), `«${id}»: ${String(e.to.href)}`).toBe(true);
    }
  });
  it("routeExists: корень папки, динамический сегмент, группа (tabs), несуществующее", () => {
    expect(routeExists("/catalog")).toBe(true);
    expect(routeExists("/job/j1")).toBe(true);
    expect(routeExists("/jobs?f=done")).toBe(true);
    expect(routeExists("/triage")).toBe(true);
    expect(routeExists("/no-such-screen")).toBe(false);
    expect(routeExists("/job/j1/extra")).toBe(false);
  });
  it("resolveHelp отдаёт текст на языке; со ссылкой — {body, to}", () => {
    expect(resolveHelp("estimateSignature", tr(ru as Record<string, string>) as never)).toBe(ru["est.sig.help"]);
    expect(resolveHelp("estimateSignature", tr(es as Record<string, string>) as never)).toBe(es["est.sig.help"]);
  });
  it("красный до правки: сторож ловит экран без записи и битую ссылку (фикстуры на чистых функциях сторожа)", () => {
    const { "jobs.tsx": _jobs, ...withoutJobs } = SCREEN_HELP;
    expect(unaccounted(ROUTES, withoutJobs, HELP_TODO)).toEqual(["jobs.tsx"]);
    expect(unaccounted([...ROUTES, "brand-new.tsx"], SCREEN_HELP, HELP_TODO)).toEqual(["brand-new.tsx"]);
    expect(unaccounted(ROUTES, SCREEN_HELP, HELP_TODO)).toEqual([]);
    expect(brokenLinks({ ok: { to: { href: "/catalog" } }, bad: { to: { href: "/no-such-screen" } }, plain: {} }, ROUTES)).toEqual(["bad"]);
    expect(brokenLinks(HELP as never, ROUTES)).toEqual([]);
  });
  it("ссылка «?» не ведёт туда, куда роль не пускает (мастер и продавец — без настроек компании)", () => {
    const bad: string[] = [];
    for (const [id, e] of Object.entries(HELP) as [string, { to?: { href: unknown } }][]) {
      if (!e.to) continue;
      const out = resolveHelp(id as never, tr(ru as Record<string, string>) as never, HELP, (href) => canOpen("tech", href)) as unknown;
      if (typeof out !== "string" && !canOpen("tech", String(e.to.href))) bad.push(id);
    }
    expect(bad).toEqual([]);
    expect(typeof resolveHelp("leads", tr(ru as Record<string, string>) as never, HELP, (href) => canOpen("tech", href))).toBe("string");
    expect(typeof resolveHelp("leads", tr(ru as Record<string, string>) as never, HELP, (href) => canOpen("director", href))).toBe("object");
  });
  it("карточки: мастеру нет ссылки в настройки и «Деньги» (lead, invoice), офису — есть", () => {
    const t = tr(ru as Record<string, string>) as never;
    for (const id of ["lead", "invoice"] as const) {
      // canReach — the app's own rule (useHelp): the list of invoices is open by route, closed to a tech by the screen
      expect(typeof resolveHelp(id, t, HELP, (href) => canReach("tech", href)), `${id} / tech`).toBe("string");
      expect(typeof resolveHelp(id, t, HELP, (href) => canOpen("director", href)), `${id} / director`).toBe("object");
    }
  });
  it("#5151: «?» экранов ведёт туда, где это настраивается или идёт дальше, и только роль, которой туда можно", () => {
    const t = tr(ru as Record<string, string>) as never;
    const href = (id: HelpId, role: "tech" | "dispatcher" | "director" | "sales") => {
      const out = resolveHelp(id, t, HELP, (h) => canOpen(role, h));
      return typeof out === "string" ? null : String(out.to.href);
    };
    const want: [HelpId, string, ("tech" | "dispatcher" | "director" | "sales")[]][] = [
      ["jobs", "/plan", ["tech", "dispatcher", "director", "sales"]],
      ["team", "/plan", ["director"]],
      ["money", "/invoice", ["dispatcher", "director", "sales"]],
      ["catalog", "/company/documents", ["dispatcher", "director"]],
      ["purchaseOrders", "/jobs", ["dispatcher", "director"]],
      ["suppliers", "/catalog", ["dispatcher", "director"]],
      ["reports", "/invoice", ["dispatcher", "director"]],
      ["company", "/company/profile", ["dispatcher", "director"]],
      ["companyPayments", "/payments", ["dispatcher", "director"]],
      ["triage", "/plan", ["dispatcher", "director", "sales"]],
      ["calls", "/messages?view=threads&from=more", ["tech", "dispatcher", "director", "sales"]],
      ["messages", "/messages?view=calls&from=more", ["tech", "dispatcher", "director", "sales"]],
    ];
    // `want` names the roles that reach the screen with the «?»; the catalog is open to all, its link — only where allowed
    for (const [id, to, roles] of want) for (const role of roles) expect([id, role, href(id, role)]).toEqual([id, role, to]);
    for (const role of ["tech", "sales"] as const) expect(href("catalog", role), role).toBeNull();
  });
  it("resolveHelp со ссылкой отдаёт {body, to} на языке (синтетическая запись)", () => {
    const reg = { x: { body: "jobs.help", to: { href: "/catalog", label: "cmk.help.toCatalog" } } } as never;
    const out = resolveHelp("x" as never, tr(ru as Record<string, string>) as never, reg) as { body: string; to: { href: string; label: string } };
    expect(out.body).toBe(ru["jobs.help"]);
    expect(out.to).toEqual({ href: "/catalog", label: ru["cmk.help.toCatalog" as keyof typeof ru] });
  });
});

describe("«?» по роли (#5280): мастеру не обещают того, чего он не видит", () => {
  // прибыль, расходы, суммы, цены и наценка — ни на одном языке (#5146, #1042)
  const WORDS: Record<string, RegExp> = {
    ru: /прибыл|расход|сумм|наценк|марж|закупк|цен[аыеу]|деньг|денег/i,
    en: /profit|expense|amount|total|markup|margin|price|money|\bcost/i,
    es: /ganancia|beneficio|gasto|importe|monto|margen|precio|dinero|costo/i,
  };
  // свой расход мастер вводит и видит сам: слово «расход» и его сумма там законны
  const OWN: Record<string, RegExp> = { expense: /расход|сумм|expense|amount|gasto|importe|monto/gi, expenseNew: /расход|сумм|expense|amount|gasto|importe|monto/gi, job: /расход по чеку|receipt expenses?|gastos con recibo|«Деньги»|“Money”|«Dinero»/gi }; // названия вкладки и кнопки
  // «?» экранов, куда мастер не попадает: закрытый маршрут — из routeRoles; остальное названо поимённо
  const closedByScreen: HelpId[] = [
    "moneyInvoices", // /invoice показывает мастеру «Нет доступа» (canSeeInvoiceList)
    "catalogItem", // карточка позиции мастеру — «Нет доступа» (canEditCatalog), без «?»
    "clientImport", "clientImports", // мастеру пустой экран без «?» (canImportClients)
    "creditNote", // мастеру «Возврат не найден» без «?»
  ];
  const companyBlocks: HelpId[] = ["coNewEstimates", "coPayment", "coPayWays"]; // блоки внутри /company
  const path = (route: string) => `/${route.replace(/\.tsx$/, "").split("/").filter((p) => !/^\(.+\)$/.test(p) && p !== "index").join("/")}`;
  const open = new Set<HelpId>(
    Object.entries(SCREEN_HELP).flatMap(([route, rule]) => ("ids" in rule && canOpen("tech", path(route)) ? [...rule.ids] : [])),
  );
  for (const id of [...closedByScreen, ...companyBlocks]) open.delete(id);
  const dicts = { ru, en, es } as unknown as Record<string, Record<string, string>>;

  it("список экранов мастера не пуст и без закрытых ему", () => {
    for (const id of ["jobs", "job", "visit", "catalog", "clients", "expense"] as const) expect(open.has(id), id).toBe(true);
    for (const id of ["money", "team", "reports", "triage", "home", "moneyPayments"] as const) expect(open.has(id), id).toBe(false);
  });

  it.each(["ru", "en", "es"])("%s: в «?» мастера нет слов о прибыли, расходах и суммах", (lang) => {
    const t = ((k: string) => dicts[lang]![k]) as never;
    const bad: string[] = [];
    for (const id of open) {
      const out = resolveHelp(id, t, HELP, (h) => canOpen("tech", h), true);
      let body = typeof out === "string" ? out : out.body;
      if (OWN[id]) body = body.replace(OWN[id]!, "");
      const hit = body.match(WORDS[lang]!);
      if (hit) bad.push(`${id}: «${hit[0]}»`);
    }
    expect(bad).toEqual([]);
  });

  it("ссылка «?» не ведёт мастера на «Нет доступа» (список счетов), офису — ведёт", () => {
    const t = ((k: string) => (ru as Record<string, string>)[k]) as never;
    for (const id of open) {
      const out = resolveHelp(id, t, HELP, (h) => canReach("tech", h), true);
      if (typeof out !== "string") expect(String(out.to.href), id).not.toBe("/invoice");
    }
    expect(typeof resolveHelp("moneyEstimates", t, HELP, (h) => canReach("director", h))).toBe("object");
  });

  it("офису — прежний полный текст, мастеру — свой", () => {
    const t = ((k: string) => (ru as Record<string, string>)[k]) as never;
    const body = (tech: boolean) => {
      const out = resolveHelp("jobs", t, HELP, () => true, tech);
      return typeof out === "string" ? out : out.body;
    };
    expect(body(false)).toBe(ru["jobs.help"]);
    expect(body(true)).not.toBe(ru["jobs.help"]);
  });
});

describe("«?» понятна с первого раза (#5280, основатель 24.12: «должны быть понятны», DS Б7)", () => {
  const dicts = { ru, en, es } as unknown as Record<string, Record<string, string>>;
  const inReg = Object.values(HELP).flatMap((e) => [e.body, ...((e as { tech?: string }).tech ? [(e as { tech?: string }).tech!] : [])]);
  // the «?» of windows and single blocks (#5280 PR 6) stand outside the registry — by their keys, the same rule
  const keys = [...new Set([...inReg, ...Object.keys(ru).filter((k) => /^c5280\.(?!to\.)|^mod\.gutters\.help\.waste$/.test(k))])];

  it.each(["ru", "en", "es"])("%s: без стрелок, не больше 4 предложений и одного абзаца", (lang) => {
    const bad: string[] = [];
    for (const k of keys) {
      const text = dicts[lang]![k]!;
      // a full stop inside «…» (a button's own «…») is not the end of a sentence
      const sentences = text.replace(/«[^»]*»|“[^”]*”/g, "x").split(/[.!?…]+(?:\s|$)/).filter(Boolean).length;
      if (/→(?![^«“]*[»”])/.test(text)) bad.push(`${k}: стрелка`);
      if (sentences > 4) bad.push(`${k}: ${sentences} предложений`);
      if (text.includes("\n")) bad.push(`${k}: абзацы`);
    }
    expect(bad).toEqual([]);
  });
});
