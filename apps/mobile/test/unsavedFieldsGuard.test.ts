/**
 * #5671 (rule 5): what is typed is never dropped silently. A sheet or a screen with a field asks first — `dirty` on `Sheet` /
 * `EditorScreen`, or `useLeaveGuard` — or stands below with the reason why there is nothing to lose. A list of exceptions only
 * shrinks. No React here: the sources are read as text.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..", "src");
/** what a person types into (a switch or a choice that applies at once is not here) */
const FIELD = /<(TextField|TextInput|MoneyField|PctField|QtyField|NumberField|DateField|MarkupInput|VisitFormFields|SourceForm)\b(?![^<]*?type="search")/;

/** sheets: «file · the title as written» → why closing loses nothing */
const SHEETS: Record<string, string> = {
  "features/SimulatedCheckout.tsx · t(\"pay.checkout\")": "the demo's stand-in for the payment page: nothing real is typed",
  "features/estimate/NotesTermsView.tsx · open === \"terms\" ? t(\"est.nt.terms\") : t(\"est.nt.notes\")": "every way of closing saves the text (`onClose={done}`)",
};
/** screens (`app/**`): file → why «назад» loses nothing, or what is not done yet */
const SCREENS: Record<string, string> = {
  "app/auth/sign-in.tsx": "before sign-in: an email and a password, nothing of the company's",
  "app/auth/trade.tsx": "the first run's root: no «назад»",
  "app/settings/delete-account.tsx": "the word typed to confirm a deletion",
  "app/job/[id].tsx": "#5671 not taken: the note composer (a message being written, not a form) — asked of the lead",
  "app/f/[token].tsx": "#5671 not taken: the client's public form — the question would be in the app's language, not the client's (rule 7)",
};

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") ? [p] : [];
  });

/** the end of the JSX tag that opens at `from`: the first «>» outside braces */
const tagEnd = (s: string, from: number): number => {
  for (let i = from, depth = 0; i < s.length; i++) {
    if (s[i] === "{") depth++;
    else if (s[i] === "}") depth--;
    else if (s[i] === ">" && depth === 0) return i;
  }
  return s.length;
};

interface Found {
  key: string;
  guarded: boolean;
  /** the source without the sheet */
  from: number;
  to: number;
}
const sheetsOf = (file: string, s: string): Found[] =>
  [...s.matchAll(/<Sheet\b(?!Scroll|Footer|Head)/g)].map((m) => {
    const end = tagEnd(s, m.index + m[0].length);
    const tag = s.slice(m.index, end + 1);
    const to = tag.endsWith("/>") ? end + 1 : s.indexOf("</Sheet>", end);
    const title = /\btitle=\{?([^\n]{0,90}?)\}?(?=\s+\w+=|>|\}\n|\n)/.exec(tag)?.[1] ?? "";
    return { key: `${file} · ${title}`, guarded: !FIELD.test(s.slice(m.index, to)) || (/\bdirty=/.test(tag) && !/\bdirty=\{false\}/.test(tag)), from: m.index, to };
  });

const all = files(SRC)
  .map((p) => ({ file: relative(SRC, p).replace(/\\/g, "/"), s: readFileSync(p, "utf8") }))
  .filter((f) => !f.file.startsWith("ui/") && !f.file.startsWith("features/showcase/"));

describe("#5671: a form with fields asks before it drops what is typed", () => {
  it("every sheet with a field has `dirty`", () => {
    const bare = all.flatMap((f) => sheetsOf(f.file, f.s).filter((x) => !x.guarded).map((x) => x.key));
    expect(bare.filter((k) => !(k in SHEETS))).toEqual([]);
    expect(Object.keys(SHEETS).filter((k) => !bare.includes(k)), "an exception that is not needed any more").toEqual([]);
  });

  it("every screen with a field has `dirty` or `useLeaveGuard`", () => {
    const bare = all
      .filter((f) => f.file.startsWith("app/"))
      .filter((f) => {
        const own = sheetsOf(f.file, f.s).reduceRight((s, x) => s.slice(0, x.from) + s.slice(x.to), f.s);
        const guarded = /\buseLeaveGuard\(/.test(f.s) || (/<EditorScreen\b/.test(f.s) && /\bdirty=\{(?!false\})/.test(own));
        return FIELD.test(own) && !guarded;
      })
      .map((f) => f.file);
    expect(bare.filter((k) => !(k in SCREENS))).toEqual([]);
    expect(Object.keys(SCREENS).filter((k) => !bare.includes(k)), "an exception that is not needed any more").toEqual([]);
  });

  it("no `EditorScreen` with a field says `dirty={false}`", () => {
    expect(all.filter((f) => /<EditorScreen\b[^\n]*\bdirty=\{false\}/.test(f.s) && FIELD.test(f.s)).map((f) => f.file)).toEqual([]);
  });

  it("the guard sees a bare sheet", () => {
    expect(sheetsOf("x.tsx", '<Sheet visible title="a"><TextField /></Sheet>')[0]!.guarded).toBe(false);
    expect(sheetsOf("x.tsx", '<Sheet visible title="a" dirty={false}><MoneyField /></Sheet>')[0]!.guarded).toBe(false);
    expect(sheetsOf("x.tsx", '<Sheet visible title="a" dirty={d}><TextField /></Sheet>')[0]!.guarded).toBe(true);
    expect(sheetsOf("x.tsx", '<Sheet visible title="a"><TextField type="search" /></Sheet>')[0]!.guarded).toBe(true);
  });
});
