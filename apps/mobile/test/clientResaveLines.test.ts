/**
 * #4601 часть C: the words «Изменили на другом телефоне» on the card of a refused client edit — field by field (with what this phone
 * meant) or person by person; RU / EN / ES all have them; the screens show them and «Сохранить мои» calls the store's resave.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { conflictLines, valueWords } from "../src/features/client/clientResaveLines";
import { ru } from "../src/i18n/ru";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";

const fill = (s: string, p?: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(p?.[k] ?? `{${k}}`));
const t = (k: keyof typeof ru, p?: Record<string, string | number>) => fill(ru[k], p);
const db = { sources: [{ id: "src-google", name: "Google", kind: "online" }] } as never;
const src = (p: string) => readFileSync(join(__dirname, "..", "src", p), "utf8");

describe("#4601 C: what the other phone changed, in words", () => {
  it("a field: its name, the server's value, mine", () => {
    const lines = conflictLines({ k: "fields", changes: [{ field: "name", was: "Ann Lee", theirs: "Ann Leigh", mine: "Anne Lee" }] }, db, t);
    expect(lines).toEqual(["Имя полностью: Ann Leigh (у вас — Anne Lee)"]);
  });
  it("values as words: empty, yes / no, a source by its name, an address on one line", () => {
    expect(valueWords("companyName", "", db, t)).toBe("пусто");
    expect(valueWords("taxExempt", true, db, t)).toBe("да");
    expect(valueWords("sourceId", "src-google", db, t)).toBe("Google");
    expect(valueWords("billing", { line1: "1420 Oak Grove Ave", city: "Pasadena", state: "CA", zip: "91103" }, db, t)).toBe("1420 Oak Grove Ave, Pasadena, CA 91103");
  });
  it("people: added, removed, changed — each its own line, nothing for an empty kind; what «Сохранить мои» drops is said before the tap", () => {
    const lines = conflictLines({ k: "people", changes: { added: ["Tom Lee"], removed: [], changed: ["Ann Lee", "Bo Kim"] } }, db, t);
    expect(lines).toEqual(["Добавили: Tom Lee", "Изменили: Ann Lee, Bo Kim", "«Сохранить мои» уберёт их правки: Tom Lee, Ann Lee, Bo Kim"]);
    // only removed by them: my list puts them back — nothing of theirs is dropped, no warning
    expect(conflictLines({ k: "people", changes: { added: [], removed: ["Tom Lee"], changed: [] } }, db, t)).toEqual(["Убрали: Tom Lee"]);
  });
  it("offline: the toast says the edit waits in the queue (rule 6); the reset of a kept client edit says «Сбросить правки»", () => {
    expect(src("features/client/ClientResave.tsx")).toMatch(/online \? t\("client\.rej\.keptMine"\) : t\("offline\.queued"\)/);
    expect(src("features/StuckOps.tsx")).toMatch(/const kept = !!\(r\.estimateEdit \|\| r\.clientEdit\);/);
    expect(src("features/StuckOps.tsx")).toMatch(/kept \? "est\.rej\.choice\.reset"/);
    expect(src("app/(tabs)/triage.tsx")).toMatch(/!!rej\?\.clientEdit/);
    // with «Сохранить мои» the hint says «save yours over it or reset» (not «make your edits again»); without it — as before
    expect(src("features/StuckOps.tsx")).toMatch(/resave\.button \? "client\.rej\.changedMeanwhileWhyResave"/);
    expect(src("app/(tabs)/triage.tsx")).toMatch(/resave\.button \? "client\.rej\.changedMeanwhileWhyResave"/);
  });
  it("RU / EN / ES have every key of the block", () => {
    const keys = Object.keys(ru).filter((k) => k.startsWith("client.rej.") && !k.startsWith("client.rej.changedMeanwhile"));
    expect(keys.length).toBeGreaterThanOrEqual(18);
    for (const k of keys) {
      expect((en as Record<string, string>)[k], k).toBeTruthy();
      expect((es as Record<string, string>)[k], k).toBeTruthy();
    }
  });
  it("the card in «Профиль и аккаунт» and «Разобрать» show the lines and «Сохранить мои» (store.resaveRejectedClient)", () => {
    expect(src("features/client/ClientResave.tsx")).toMatch(/resaveRejectedClient\(r\.id\)/);
    expect(src("features/StuckOps.tsx")).toMatch(/useClientResave\(r\)/);
    expect(src("app/(tabs)/triage.tsx")).toMatch(/useClientResave\(/);
  });
});
