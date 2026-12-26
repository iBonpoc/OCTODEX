/**
 * DS §13.2 and Б7, rule 33 of CLAUDE.md (founder 13.12.2026, #4341): a warning, an error, «нет …» — what is wrong, what to do
 * and a button exactly to where it is fixed; a «?» — where I am · what for · what to do · links «Где настроить» / «Связано».
 * The guard:
 * - a `Banner` / `StatusNote` of tone `warn` or `bad` with no `action` — only in the files listed, the list only shrinks
 *   (StatusNote has no action yet — #4344; the places — the inventory of #4341);
 * - a screen's «?» (`help=` on `Screen` / `ListScreen` …) with no link (`to:`) — only in the files listed, only shrinks (#4345).
 * An `info` / `ok` note is information, not trouble: it needs no button.
 */
import { HELP } from "../src/features/help/helpRegistry";
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(__dirname, "..", "src");
const files: string[] = [];
const walk = (d: string) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.tsx$/.test(f)) files.push(p);
  }
};
walk(ROOT);
// the components themselves and the showcase's samples are not places of the app
const app = files.filter((p) => !/\/src\/ui\/|\/features\/showcase\//.test(p));

/** the JSX element from `<` to its closing `>` (props in braces may hold `>`) */
function element(src: string, at: number): string {
  let depth = 0;
  for (let j = at; j < src.length; j++) {
    const ch = src[j];
    if (ch === "{") depth++;
    else if (ch === "}") depth--;
    else if (depth === 0 && ch === ">") return src.slice(at, j + 1);
  }
  return src.slice(at);
}
const elements = (src: string, tag: RegExp) => [...src.matchAll(tag)].map((m) => element(src, m.index!));

/** warn / bad notes with no way out */
const noAction = (src: string) =>
  elements(src, /<(Banner|StatusNote)\b/g).filter((el) => /\btone=(?:"(warn|bad)"|\{[^}]*\b(warn|bad)\b)/.test(el) && !/\baction=/.test(el)).length;
/** a screen's «?» with no link */
// `help={help}` with `const help = useHelp("id")` is a registry entry: it has a link when the entry has `to` (guarded by helpRegistry.test)
const helpNoLink = (src: string) =>
  elements(src, /<\w*Screen\b/g).filter((el) => {
    if (!/\bhelp=/.test(el) || /\bto:/.test(el)) return false;
    // a screen with a «?» on one of its steps only: `help={step ? help : undefined}`
    if (!/\bhelp=\{(?:[^{}]*\? )?help(?: : undefined)?\}/.test(el)) return true;
    // every id the call may pick (`useHelp(calls ? "calls" : "messages")`) must have it
    const ids = [...(/const help = useHelp\(([^)]*)\)/.exec(src)?.[1] ?? "").matchAll(/"(\w+)"/g)].map((m) => m[1]);
    return !(ids.length && ids.every((id) => (HELP as Record<string, { to?: unknown }>)[id]?.to));
  }).length;

const count = (fn: (src: string) => number) => {
  const out: Record<string, number> = {};
  for (const p of app) {
    const n = fn(readFileSync(p, "utf8"));
    if (n) out[relative(ROOT, p)] = n;
  }
  return out;
};

/** #4341 inventory, 13.12.2026 — only shrinks (the `StatusNote` places wait for its `action`, #4344) */
const NO_ACTION: Record<string, number> = {
  // #5146: under a folded estimate line — the way out is the line itself: a press opens it at its empty price / cost
  "features/estimate/LineProfit.tsx": 2,
  // #5475: nowhere to write it yet — a signed estimate is locked with its costs; «Внести расход» here did not clear it (leaves with the next step of #5474)
  "features/job/CostUnknownNote.tsx": 1,
  // #5151 (вариант А): the way out is already on the screen — the reasons are in dsExceptions.json → approved
  "app/estimate/new.tsx": 1,
  "app/f/[token].tsx": 1,
  "features/estimate/NotesTermsView.tsx": 1,
  "features/estimate/TotalsBreakdown.tsx": 1,
  "app/(tabs)/plan.tsx": 1,
  "app/auth/company.tsx": 1,
  "app/auth/invite.tsx": 3,
  "app/auth/sign-in.tsx": 1,
  "app/auth/terms.tsx": 1,
  "app/auth/trade.tsx": 2,
  "app/catalog/[id].tsx": 1,
  "app/company/[section].tsx": 1,
  "app/help.tsx": 1,
  "app/job/[id].tsx": 1,
  "app/purchase-order/[id].tsx": 1,
  "app/team.tsx": 1,
  "app/visit/[id].tsx": 1,
  "features/EstimateCard.tsx": 3,
  "features/PhotoStrip.tsx": 3,
  "features/PlanParts.tsx": 1,
  "features/QuickPriceSheet.tsx": 2,
  "features/ServiceCategoryPicker.tsx": 2,
  "features/StripeCheckout.tsx": 1,
  "features/UpdateBar.tsx": 1,
  "features/VisitForm.tsx": 1,
  "features/comms/MessageSheet.tsx": 2,
  "features/lead/SourcePicker.tsx": 1,
  "features/payments/PaySheet.tsx": 1,
};
/** #4341 inventory: screen «?» still words only — only shrinks (`help` with links, #4345).
 *  «Моя подпись» is left: an estimate-zone screen (#5151 п.3 keeps off the estimate's files in this pass) */
const HELP_NO_LINK: Record<string, number> = {
  "app/estimate/signature.tsx": 1,
};

describe("the way out next to the trouble (DS §13.2, rule 33, #4341)", () => {
  it("a warn / bad Banner or StatusNote without an action — no new place", () => {
    const now = count(noAction);
    for (const [f, n] of Object.entries(now)) expect([f, n]).toEqual([f, Math.min(n, NO_ACTION[f] ?? 0)]);
  });
  it("the list only shrinks: a place fixed leaves the list", () => {
    const now = count(noAction);
    for (const [f, n] of Object.entries(NO_ACTION)) expect([f, now[f] ?? 0]).toEqual([f, n]);
  });
});

describe("a screen's «?» leads where it is set (DS Б7, rule 33, #4341)", () => {
  it("a screen «?» without a link — no new place", () => {
    const now = count(helpNoLink);
    for (const [f, n] of Object.entries(now)) expect([f, n]).toEqual([f, Math.min(n, HELP_NO_LINK[f] ?? 0)]);
  });
  it("the list only shrinks", () => {
    const now = count(helpNoLink);
    for (const [f, n] of Object.entries(HELP_NO_LINK)) expect([f, now[f] ?? 0]).toEqual([f, n]);
  });
  it("the counting sees what it must (a sample)", () => {
    expect(noAction(`<Banner tone="warn" title="x" />`)).toBe(1);
    expect(noAction(`<Banner tone="warn" title="x" action={{ label: "Fix", onPress: f }} />`)).toBe(0);
    expect(noAction(`<StatusNote tone={bad ? "bad" : "info"}>x</StatusNote>`)).toBe(1);
    expect(noAction(`<StatusNote tone="info">x</StatusNote>`)).toBe(0);
    expect(helpNoLink(`<Screen title="A" help={t("a")}>`)).toBe(1);
    expect(helpNoLink(`<ListScreen help={{ body: t("a"), to: [{ href: "/company" }] }}>`)).toBe(0);
    expect(helpNoLink(`const help = useHelp(x ? "calls" : "messages"); <Screen help={help}>`)).toBe(0);
    expect(helpNoLink(`const help = useHelp("calls"); <Screen help={x ? help : undefined}>`)).toBe(0);
    expect(helpNoLink(`const help = useHelp(x ? "calls" : "estimateSignature"); <Screen help={help}>`)).toBe(1);
  });
});
