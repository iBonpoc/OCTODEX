import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ESIGN_VERSION } from "../src/data/esign";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";
import { ru } from "../src/i18n/ru";

/**
 * #5330: the server keeps WHICH E-SIGN consent the client saw — the text from its own list (app.esign_consents, migration
 * 20261226330000), by the version and the language the phone names. So the words on the screen are the words of the list's last
 * version: other words here are a new version there (a new migration with new rows), never a change of the old one.
 */
const DIR = join(__dirname, "../../../supabase/migrations");
const ROW = /\(\s*'(\d{4}-\d{2}-\d{2})',\s*'(en|es|ru)',\s*'((?:[^']|'')*)',\s*'((?:[^']|'')*)',\s*'((?:[^']|'')*)'\)/g;
const un = (x: string) => x.replace(/''/g, "'");

const consentRows = (sql: string) =>
  [...sql.matchAll(/insert into app\.esign_consents[^;]*?values([\s\S]*?\));/g)].flatMap((m) =>
    [...m[1]!.matchAll(ROW)].map((r) => ({ version: r[1]!, lang: r[2]!, words: [un(r[3]!), un(r[4]!), un(r[5]!)] })),
  );

describe("unit:esignConsent — the consent on the screen is the last version of the server's list (#5330)", () => {
  const rows = readdirSync(DIR).filter((f) => f.endsWith(".sql")).flatMap((f) => consentRows(readFileSync(join(DIR, f), "utf8")));
  const last = rows.map((r) => r.version).sort().at(-1);

  it("a version has all three languages", () => {
    for (const v of new Set(rows.map((r) => r.version))) expect(rows.filter((r) => r.version === v).map((r) => r.lang).sort(), v).toEqual(["en", "es", "ru"]);
    expect(last).toBeDefined();
  });

  it("the version the phone names is the last one of the list", () => {
    expect(ESIGN_VERSION).toBe(last);
  });

  it.each([["en", en], ["es", es], ["ru", ru]] as const)("%s: the words are the same to the letter — changed here, a new version is needed there", (lang, d) => {
    const w = d as Record<string, string>;
    expect(rows.find((r) => r.version === last && r.lang === lang)?.words).toEqual([w["portal.consent"], w["portal.consentNote"], w["portal.consentNoteUs"]]);
  });
});
