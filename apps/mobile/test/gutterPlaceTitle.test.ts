/**
 * #2325 (аудит №2, 20.11.2026): у клиента, у которого вместо улицы указан только город, шапка холста Gutters была пустой —
 * одна булавка без текста (`label={addr.address}`). Место объекта в модуле подписывается так же, как во всём приложении:
 * `propertyTitle` / `propertyHead` (src/features/properties.ts) — улица, а без улицы — город. Та же подпись в окне
 * «Привязать замер» (строка адреса, подпись мест у клиента, тост).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { propertyHead, propertyTitle } from "../src/features/properties";
import type { Property } from "../src/data/types";

const DRAW = join(__dirname, "..", "src", "modules", "gutters", "draw");
const src = (f: string) => readFileSync(join(DRAW, f), "utf8");
const cityOnly = { id: "p1", customerId: "c1", address: "", city: "Pasadena, CA", stories: 1 } as Property;

describe("#2325 the place of a measurement — the one place line of the app", () => {
  it("a property with only a city is named by its city, nothing under it", () => {
    expect(propertyTitle(cityOnly)).toBe("Pasadena, CA");
    expect(propertyHead(cityOnly)).toEqual({ title: "Pasadena, CA", subtitle: undefined });
  });

  it("the canvas header names the place by propertyTitle, not by the bare street", () => {
    // since #4095 the header's name is one rule, `draw/headTitle.ts` (spec 33 П45): the place by propertyTitle, never the bare street
    const s = src("DrawScreen.tsx");
    expect(s).toMatch(/headTitle\(\{ lead, place: addr/);
    expect(s).not.toMatch(/label=\{addr\.address\}/);
    const h = src("headTitle.ts");
    expect(h).toMatch(/propertyTitle\(d\.place\)/);
    expect(h).not.toMatch(/place\.address\b/);
  });

  it("«Привязать замер»: the address rows, the client's places and the toast — the same line", () => {
    const s = src("LinkSheet.tsx");
    expect(s).not.toMatch(/\bp\.address\b/);
    // #5511: the client's places are one list for «Привязать» and «Новый замер»
    expect(s).toMatch(/<AddressRows /);
    const rows = src("../../../features/client/AddressRows.tsx");
    expect(rows).not.toMatch(/\bp\.address\b/);
    expect(rows).toMatch(/<ListRow title=\{propertyTitle\(p\)[^\n]* subtitle=\{townOf\(p\)\}/);
    expect(s).toMatch(/places\.map\(propertyTitle\)/);
  });
});
