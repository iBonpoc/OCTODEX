/**
 * #5151 (founder 23.12.2026, verbatim: «мы не делаем никаких кастомных экранов, мы все делаем глобально, никаких кастомных токенов …
 * исключение, если какое-то надо, то только с моего одобрения … должны быть проверки на это все»; CLAUDE.md rule 29, DS §8.0).
 *
 * Every exception list of the view guards is frozen here. What stood in them on 23.12.2026 is OLD DEBT (`dsExceptions.json` → `debt`):
 * it may only shrink. A new exception — a new line in any of those lists — is red until `approved` names it with a reason and the
 * number of the task that holds the founder's «да». A `// ds-allow` in the app must carry its reason and that number too.
 * After an exception is removed: `GEN=1 npx vitest run test/dsExceptions.test.ts` rewrites the debt (it never adds).
 * `rules` (#5151, the inventory of 02.01.2027) — what stands in those lists and is no debt: nothing there is to be fixed (the look
 * inside a shared component, the places of the brand …). Each row says why. A new row, or a bigger one, only with the founder's
 * «да», as in `approved`: his words in `founder`, and `RULES_MAX` raised with it. Debt and rules are counted apart.
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { baseRef } from "./gitBase";

const APP = join(__dirname, "..");
const DS = join(APP, "../../design/gorix-ds/GORIX-DS.md");
const FILE = join(__dirname, "dsExceptions.json");

/** the guards of the view and their lists of exceptions */
const LISTS: Record<string, string[]> = {
  "designSystem.test.ts": ["RULE29_MODAL", "RULE29_STYLED_PRESS", "UI_OWN_STYLED_PRESS", "PENDING", "LISTCARD_LEFT", "ALLOWED", "SUBMIT_ROWS", "RULE2_PLACES", "DEBT", "BUTTON_COLUMNS_LEFT"],
  "choiceControls.test.ts": ["CHECKED_ALLOWED", "CHECKED_LEGACY", "TOGGLE_LEGACY", "PLACES"],
  "brandGuard.test.ts": ["PLACES"],
  "chipsLabel.test.ts": ["NOWRAP_CHOICE", "LEGACY_MAX"],
  "nestedRadius.test.ts": ["FIXED_LEFT", "ALLOWED", "MODULE_LEFT"],
  "radiusRoles.test.ts": ["NOT_YET", "BY_NAME"],
  "templateOnly.test.ts": ["EXEMPT", "NOT_YET"],
  "filterGuard.test.ts": ["EXCEPTIONS", "NO_FILTER"],
  "helpButton.test.ts": ["LEGACY_CORNER"],
  "ownTop.test.ts": ["OWN_TOP_ALLOWED"],
  "oneAccent.test.ts": ["DEBT"],
  "solutionNear.test.ts": ["NO_ACTION", "HELP_NO_LINK"],
};
/** a list with such a name in those files is an exception list: it must stand in `LISTS` */
const LOOKS_LIKE_A_LIST = /(^|_)(ALLOWED|LEFT|LEGACY|EXEMPT|DEBT|PENDING|EXCEPTIONS|PLACES)($|_)|^(NOT_YET|NO_[A-Z]+)$/;
const WHITELIST = "e2e/layoutWhitelist.json";
/** the debt of 23.12.2026: lower it with the debt, never raise it — a new exception goes to `approved` */
const DEBT_MAX = 192;
/** the rules of 02.01.2027; raised only with the founder's «да» */
const RULES_MAX = 102;

/** #5571: a file whose code was taken out of another one as it was — its exceptions are the old ones at a new address. Together the two never
 *  have more than the first had: a move, never a way to add one */
const MOVED_FROM: Record<string, string> = {
  "features/estimate/EstimateBuilder.tsx": "app/estimate/new.tsx",
};

type Counts = Record<string, Record<string, number>>;
interface Approved { list: string; key: string; count?: number; reason: string; task: number }
interface Rule { list: string; key: string; count: number; reason: string; task: number; founder?: string }

/** how many exceptions one entry of a list allows */
function weight(v: ts.Expression): number {
  if (ts.isNumericLiteral(v)) return Number(v.text);
  if (ts.isArrayLiteralExpression(v)) return v.elements.reduce((s, e) => s + weight(e), 0);
  if (ts.isObjectLiteralExpression(v)) {
    const n = v.properties.find((p) => ts.isPropertyAssignment(p) && (p.name.getText() === "n" || p.name.getText() === "count"));
    return n && ts.isPropertyAssignment(n) ? weight(n.initializer) : 1;
  }
  return 1;
}

function add(into: Record<string, number>, key: string, n: number) {
  if (n > 0) into[key] = (into[key] ?? 0) + n;
}

function entries(init: ts.Expression, into: Record<string, number>): void {
  if (ts.isAsExpression(init) || ts.isSatisfiesExpression(init)) return entries(init.expression, into);
  if (ts.isNewExpression(init)) return init.arguments?.[0] ? entries(init.arguments[0], into) : undefined;
  if (ts.isNumericLiteral(init)) return add(into, "max", Number(init.text));
  if (ts.isArrayLiteralExpression(init)) {
    for (const e of init.elements) add(into, ts.isStringLiteralLike(e) ? e.text : e.getText().replace(/\s+/g, " "), 1);
    return;
  }
  if (ts.isObjectLiteralExpression(init)) {
    for (const p of init.properties) {
      if (!ts.isPropertyAssignment(p)) throw new Error(`an exception list is written out line by line, not «${p.getText()}»`);
      add(into, ts.isStringLiteralLike(p.name) ? p.name.text : p.name.getText(), weight(p.initializer));
    }
    return;
  }
  throw new Error(`an exception list is written out line by line, not «${init.getText().slice(0, 60)}»`);
}

function read(): { now: Counts; unlisted: string[] } {
  const now: Counts = {};
  const unlisted: string[] = [];
  for (const [file, names] of Object.entries(LISTS)) {
    const src = ts.createSourceFile(file, readFileSync(join(__dirname, file), "utf8"), ts.ScriptTarget.Latest, true);
    const found = new Set<string>();
    const walk = (n: ts.Node) => {
      if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) {
        const name = n.name.text;
        if (names.includes(name)) {
          found.add(name);
          entries(n.initializer, (now[`${file}:${name}`] ??= {}));
        } else if (LOOKS_LIKE_A_LIST.test(name)) unlisted.push(`${file}:${name}`);
      }
      ts.forEachChild(n, walk);
    };
    walk(src);
    // a line added after the declaration would not be seen: the list is written where it stands, nowhere else
    for (const name of names) if (new RegExp(`\\b${name}(\\[[^\\]]*\\]\\s*=[^=]|\\.(add|push|set|unshift|splice)\\()`).test(src.text)) unlisted.push(`${file}:${name} is changed after it is declared`);
    for (const name of names) if (!found.has(name)) unlisted.push(`${file}:${name} is gone — take it out of LISTS`);
  }
  const white = JSON.parse(readFileSync(join(APP, WHITELIST), "utf8")) as { kind: string; testId: string }[];
  const w = (now[WHITELIST] = {} as Record<string, number>);
  for (const e of white) add(w, `${e.kind} ${e.testId}`, 1);
  return { now, unlisted };
}

const saved = () => JSON.parse(readFileSync(FILE, "utf8")) as { debt: Counts; approved: Approved[]; rules: Rule[] };
const size = (c: Counts) => Object.values(c).reduce((s, l) => s + Object.values(l).reduce((a, b) => a + b, 0), 0);
const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sources(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));

describe("#5151: an exception of the view only with the founder's «да»", () => {
  const { now, unlisted } = read();
  if (process.env.GEN) {
    const { debt, approved, rules } = saved();
    const next: Counts = {};
    for (const [list, keys] of Object.entries(debt))
      for (const [key, n] of Object.entries(keys)) {
        const left = (now[list]?.[key] ?? 0) - [...approved, ...rules].filter((a) => a.list === list && a.key === key).reduce((s, a) => s + (a.count ?? 1), 0);
        if (left > 0) (next[list] ??= {})[key] = Math.min(n, left);
      }
    writeFileSync(FILE, `${JSON.stringify({ debt: next, approved, rules }, null, 2)}\n`);
  }
  const { debt, approved, rules } = saved();
  /** what the founder and the rules hold of a line — apart from the debt */
  const held = (list: string, key: string) => [...approved, ...rules].filter((a) => a.list === list && a.key === key).reduce((s, a) => s + (a.count ?? 1), 0);
  const allowed = (list: string, key: string) => (debt[list]?.[key] ?? 0) + held(list, key);

  it("every list of exceptions of these guards is watched", () => {
    expect(unlisted).toEqual([]);
  });

  it("no new exception without an approval (reason and task in dsExceptions.json → approved)", () => {
    const bad = Object.entries(now).flatMap(([list, keys]) =>
      Object.entries(keys).filter(([key, n]) => n > allowed(list, key)).map(([key, n]) => `${list} «${key}»: ${n}, approved ${allowed(list, key)}`),
    );
    expect(bad, "a new exception needs the founder's «да»: add it to «approved» with the reason and the task number (CLAUDE.md rule 29)").toEqual([]);
  });

  it("an approval names its reason and its task", () => {
    expect(approved.filter((a) => !a.reason?.trim() || !Number.isInteger(a.task) || a.task <= 0)).toEqual([]);
  });

  it("the old debt only shrinks", () => {
    const stale = Object.entries(debt).flatMap(([list, keys]) =>
      Object.entries(keys).filter(([key, n]) => (now[list]?.[key] ?? 0) - held(list, key) < n).map(([key, n]) => `${list} «${key}»: ${(now[list]?.[key] ?? 0) - held(list, key)} < ${n}`),
    );
    expect(stale, "removed an exception — GEN=1 npx vitest run test/dsExceptions.test.ts, and lower DEBT_MAX").toEqual([]);
    expect(size(debt), "the debt and DEBT_MAX go down together").toBe(DEBT_MAX);
  });

  it("the rules: each row names its reason and task, is still in its list, and their number does not move by itself", () => {
    expect(rules.filter((r) => !r.reason?.trim() || !Number.isInteger(r.task) || r.task <= 0 || !Number.isInteger(r.count) || r.count <= 0)).toEqual([]);
    expect(rules.filter((r) => (now[r.list]?.[r.key] ?? 0) < r.count).map((r) => `${r.list} «${r.key}»`), "gone from its list — take the row out of «rules» and lower RULES_MAX").toEqual([]);
    expect(rules.reduce((s, r) => s + r.count, 0), "a new row of «rules» needs the founder's «да»").toBe(RULES_MAX);
  });

  it("a `ds-allow` carries its reason and task — `// ds-allow: <why> (#N)` — and stands in `approved` (list «ds-allow», key — the file)", () => {
    const bad = sources(join(APP, "src")).flatMap((f) => {
      const file = relative(APP, f).split("\\").join("/");
      const lines = readFileSync(f, "utf8").split("\n").filter((l) => l.includes("ds-allow"));
      const unsigned = lines.filter((l) => !/ds-allow: \S.*\(#\d+\)/.test(l)).length;
      return unsigned || lines.length > allowed("ds-allow", file) ? [`${file}: ${lines.length} ds-allow, ${unsigned} unsigned, approved ${allowed("ds-allow", file)}`] : [];
    });
    expect(bad).toEqual([]);
  });

  it("the debt never gains a line against the base (a swap of one for another is an exception too)", () => {
    const ref = baseRef(APP); // CI has no origin/main: the PR's base (#5402)
    if (!ref) return; // not a PR and no history: DEBT_MAX holds
    let base: { debt: Counts; rules?: Rule[] };
    try {
      base = JSON.parse(execFileSync("git", ["show", `${ref}:apps/mobile/test/dsExceptions.json`], { cwd: APP, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
    } catch {
      return; // the file is new: DEBT_MAX holds
    }
    // (a file moved already in the base stands there under its own name)
    const atHome = (list: string, keys: Record<string, number>) => {
      const out: Record<string, number> = {};
      for (const [key, n] of Object.entries(keys)) add(out, base.debt[list]?.[key] === undefined ? MOVED_FROM[key] ?? key : key, n);
      return out;
    };
    const grown = Object.entries(debt).flatMap(([list, keys]) => Object.entries(atHome(list, keys)).filter(([key, n]) => n > (base.debt[list]?.[key] ?? 0)).map(([key]) => `${list} «${key}»`));
    expect(grown).toEqual([]);
    if (!base.rules) return; // the section is new: RULES_MAX holds
    const sum = (rows: Rule[], r: Rule) => rows.filter((x) => x.list === r.list && x.key === r.key).reduce((s, x) => s + x.count, 0);
    // grown → NEW words of the founder: the ones that stood there before do not cover the new places
    const said = (r: Rule) => base.rules!.some((x) => x.list === r.list && x.key === r.key && x.founder === r.founder);
    const grownRules = rules.filter((r) => sum(rules, r) > sum(base.rules!, r));
    const unsigned = grownRules.filter((r) => !rules.some((x) => x.list === r.list && x.key === r.key && x.founder?.trim() && !said(x))).map((r) => `${r.list} «${r.key}»`);
    expect(unsigned, "a rule that is new or grew carries the founder's words in `founder`").toEqual([]);
  });

  it("every exception written in DS §8.0 names a task", () => {
    const table = readFileSync(DS, "utf8").split(/^### 8\.0\./m)[1]!.split(/^### /m)[0]!;
    const rows = table.split("\n").filter((l) => l.startsWith("|") && !/^\|\s*(-+|Экран или элемент)/.test(l));
    expect(rows.filter((r) => !/#\d+/.test(r.split("|")[3] ?? ""))).toEqual([]);
  });
});
